use serde::{Deserialize, Serialize};
use std::cell::RefCell;

use crate::cleaner::js_runtime::JsRuleExecutor;
use crate::cleaner::regex_matcher::CompiledRegexRule;
use crate::cleaner::rules::ReplaceRule;
use crate::error::AppResult;

thread_local! {
    /// 每个工作线程独享一个独立的 QuickJS Runtime/Context，严格禁止跨线程共享
    static THREAD_JS_EXECUTOR: RefCell<Option<JsRuleExecutor>> = const { RefCell::new(None) };
}

/// 执行单线程内获取或创建本地 QuickJS 执行器
fn with_thread_js_executor<F, R>(f: F) -> AppResult<R>
where
    F: FnOnce(&JsRuleExecutor) -> AppResult<R>,
{
    THREAD_JS_EXECUTOR.with(|cell| {
        let mut opt = cell.borrow_mut();
        if opt.is_none() {
            *opt = Some(JsRuleExecutor::new()?);
        }
        let executor = opt.as_ref().unwrap();
        f(executor)
    })
}

/// 预处理与编译后的可执行规则单元
pub enum ExecutableRule {
    /// 纯文本字面量替换（is_regex == false）
    Literal {
        pattern: String,
        replacement: String,
    },
    /// 正则标准替换（is_regex == true, 非 JS 脚本）
    Regex(CompiledRegexRule),
    /// 正则匹配结合 JS 沙箱求值（is_regex == true, 包含 @js: 或 <js> 脚本）
    RegexJs {
        matcher: CompiledRegexRule,
        code: String,
        timeout_ms: u64,
    },
}

/// 清洗执行流水线引擎
pub struct CleaningEngine {
    rules: Vec<ExecutableRule>,
}

/// 清洗统计明细与摘要
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CleaningSummary {
    pub original_chars: usize,
    pub cleaned_chars: usize,
    pub removed_chars: usize,
    pub total_lines: usize,
    pub modified_lines: usize,
    pub elapsed_ms: u64,
}

/// 单处清洗差异明细（供前端核对与复审）
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DiffRecord {
    pub line_number: usize,
    pub original: String,
    pub cleaned: String,
}

impl CleaningEngine {
    /// 根据传入的阅读 3.0 规则列表编译并初始化清洗引擎
    pub fn new(rules: &[ReplaceRule]) -> AppResult<Self> {
        let mut compiled_rules = Vec::new();

        for r in rules {
            if !r.is_enabled {
                continue;
            }

            if r.is_js_rule() {
                if let Some(code) = r.extract_js_code() {
                    let matcher = CompiledRegexRule::new(&r.name, &r.pattern, "")?;
                    compiled_rules.push(ExecutableRule::RegexJs {
                        matcher,
                        code: code.to_string(),
                        timeout_ms: r.get_valid_timeout_ms(),
                    });
                }
            } else if r.is_regex {
                let matcher = CompiledRegexRule::new(&r.name, &r.pattern, &r.replacement)?;
                compiled_rules.push(ExecutableRule::Regex(matcher));
            } else {
                // 纯文本字面量替换：保留字符原生含义，不转义为正则
                compiled_rules.push(ExecutableRule::Literal {
                    pattern: r.pattern.clone(),
                    replacement: r.replacement.clone(),
                });
            }
        }

        Ok(Self {
            rules: compiled_rules,
        })
    }

    /// 获取已启用的规则总数
    pub fn rules_count(&self) -> usize {
        self.rules.len()
    }

    /// 对输入文本块应用全部已编译规则（支持跨行、零宽断言与正则+JS逐项替换）
    pub fn clean_text_block(&self, text: &str) -> AppResult<String> {
        let mut current = text.to_string();

        for rule in &self.rules {
            match rule {
                ExecutableRule::Literal {
                    pattern,
                    replacement,
                } => {
                    current = current.replace(pattern, replacement);
                }
                ExecutableRule::Regex(matcher) => {
                    current = matcher.apply(&current)?;
                }
                ExecutableRule::RegexJs {
                    matcher,
                    code,
                    timeout_ms,
                } => {
                    current = with_thread_js_executor(|executor| {
                        matcher.apply_js(&current, |matched| {
                            executor.execute(code, matched, *timeout_ms)
                        })
                    })?;
                }
            }
        }

        Ok(current)
    }

    /// 清洗整本小说文本，并生成详细比对记录与统计报告
    pub fn clean_novel_multithreaded(
        &self,
        full_text: &str,
    ) -> AppResult<(String, CleaningSummary, Vec<DiffRecord>)> {
        let start_time = std::time::Instant::now();

        // 原生保留换行与跨行上下文执行整文清洗
        let cleaned_full_text = self.clean_text_block(full_text)?;

        let orig_lines: Vec<&str> = full_text
            .split('\n')
            .map(|l| l.trim_end_matches('\r'))
            .collect();
        let cleaned_lines: Vec<&str> = cleaned_full_text
            .split('\n')
            .map(|l| l.trim_end_matches('\r'))
            .collect();
        let total_lines = orig_lines.len();

        let mut i = 0;
        let mut j = 0;
        let mut modified_lines = 0;
        let mut diff_records = Vec::new();

        while i < orig_lines.len() || j < cleaned_lines.len() {
            let orig = orig_lines.get(i).copied();
            let cleaned = cleaned_lines.get(j).copied();

            if orig.is_some() && orig == cleaned {
                i += 1;
                j += 1;
                continue;
            }

            // 当发生差异时，采用滑动窗口寻找最近的对齐锚点（避免增删行导致的级联错位）
            const MAX_LOOKAHEAD: usize = 20;
            let mut best_anchor = None;
            let max_oi = (i + MAX_LOOKAHEAD).min(orig_lines.len());
            let max_cj = (j + MAX_LOOKAHEAD).min(cleaned_lines.len());

            'search: for sum_dist in 1..=(MAX_LOOKAHEAD * 2) {
                for di in 0..=sum_dist {
                    let dj = sum_dist - di;
                    let oi = i + di;
                    let cj = j + dj;
                    if oi < max_oi && cj < max_cj && orig_lines[oi] == cleaned_lines[cj] {
                        best_anchor = Some((di, dj));
                        break 'search;
                    }
                }
            }

            match best_anchor {
                Some((di, dj)) => {
                    let count = di.max(dj);
                    modified_lines += count;
                    for k in 0..count {
                        if diff_records.len() < 200 {
                            let orig_txt = if k < di { orig_lines[i + k] } else { "" };
                            let clean_txt = if k < dj { cleaned_lines[j + k] } else { "" };
                            diff_records.push(DiffRecord {
                                line_number: i + k + 1,
                                original: orig_txt.to_string(),
                                cleaned: clean_txt.to_string(),
                            });
                        }
                    }
                    i += di;
                    j += dj;
                }
                None => {
                    // 未在窗口内找到对齐锚点，记录当前单行差异并前移
                    modified_lines += 1;
                    if diff_records.len() < 200 {
                        diff_records.push(DiffRecord {
                            line_number: i + 1,
                            original: orig.unwrap_or("").to_string(),
                            cleaned: cleaned.unwrap_or("").to_string(),
                        });
                    }
                    if orig.is_some() {
                        i += 1;
                    }
                    if cleaned.is_some() {
                        j += 1;
                    }
                }
            }
        }

        let original_chars = full_text.chars().count();
        let cleaned_chars = cleaned_full_text.chars().count();
        let removed_chars = original_chars.saturating_sub(cleaned_chars);
        let elapsed_ms = start_time.elapsed().as_millis() as u64;

        let summary = CleaningSummary {
            original_chars,
            cleaned_chars,
            removed_chars,
            total_lines,
            modified_lines,
            elapsed_ms,
        };

        Ok((cleaned_full_text, summary, diff_records))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_literal_replacement_with_dollar_sign() {
        // 测试纯文本模式下字面量含有 $1 的安全替换
        let rules = vec![ReplaceRule {
            name: "商品标价".into(),
            pattern: "PRICE".into(),
            replacement: "$100".into(),
            is_regex: false,
            is_enabled: true,
            ..Default::default()
        }];

        let engine = CleaningEngine::new(&rules).unwrap();
        let res = engine.clean_text_block("价格为 PRICE 元").unwrap();
        assert_eq!(res, "价格为 $100 元");
    }

    #[test]
    fn test_regex_multiline_and_lookaround() {
        // 测试跨行正则匹配
        let rules = vec![ReplaceRule {
            name: "跨行广告块".into(),
            pattern: r"(?s)<ad>[\s\S]*?</ad>".into(),
            replacement: "".into(),
            is_regex: true,
            is_enabled: true,
            ..Default::default()
        }];

        let engine = CleaningEngine::new(&rules).unwrap();
        let input = "第一行\n<ad>\n广告1\n广告2\n</ad>\n第二行";
        let res = engine.clean_text_block(input).unwrap();
        assert_eq!(res, "第一行\n\n第二行");
    }

    #[test]
    fn test_regex_js_matched_item_evaluation() {
        // 测试对命中正则项逐个调用 JS 脚本求值替换
        let rules = vec![ReplaceRule {
            name: "电话转星号".into(),
            pattern: r"\d{4}".into(),
            replacement: "@js:\n'[' + result + ']'".into(),
            is_regex: true,
            is_enabled: true,
            ..Default::default()
        }];

        let engine = CleaningEngine::new(&rules).unwrap();
        let input = "年份是 2026 和 2027 年";
        let res = engine.clean_text_block(input).unwrap();
        assert_eq!(res, "年份是 [2026] 和 [2027] 年");
    }

    #[test]
    fn test_whole_document_js_rule() {
        let rules = vec![ReplaceRule {
            name: "全文修剪".into(),
            pattern: "(?s).*".into(),
            replacement: "@js:\nresult.trim()".into(),
            is_regex: true,
            is_enabled: true,
            ..Default::default()
        }];

        let engine = CleaningEngine::new(&rules).unwrap();
        let input = "   首尾有空格的全文内容   ";
        let res = engine.clean_text_block(input).unwrap();
        assert_eq!(res, "首尾有空格的全文内容");
    }

    #[test]
    fn test_legado_replace_rule_integration() {
        // 读取项目中真实阅读 3.0 导出的 rules/legado_replace_rule.json
        let rule_json = include_str!("../../../rules/legado_replace_rule.json");
        let rules = crate::cleaner::rules::parse_rules(rule_json).expect("解析规则失败");
        assert_eq!(rules.len(), 1);

        let engine = CleaningEngine::new(&rules).expect("编译引擎失败");
        let raw_line = "西尔莎压根就没理她，只镏八（九）屋扒澪肆零伍是打量着手掌心的羽毛。";
        let expected = "西尔莎压根就没理她，只是打量着手掌心的羽毛。";

        let (cleaned, summary, _) = engine.clean_novel_multithreaded(raw_line).unwrap();
        assert_eq!(cleaned.trim(), expected);
        assert_eq!(summary.modified_lines, 1);
    }

    #[test]
    fn test_novel_mikuer_anti_theft_rule_multiline() {
        let rule_json = include_str!("../../../rules/legado_replace_rule.json");
        let rules = crate::cleaner::rules::parse_rules(rule_json).expect("解析规则失败");
        let engine = CleaningEngine::new(&rules).expect("编译引擎失败");

        let raw_text = "第一章 启程\n西尔莎压根就没理她，只镏八（九）屋扒澪肆零伍是打量着手掌心的羽毛。\n\n北境高塔提示您867837567\n\n她尝了一口草莓冰淇淋，叹道：“真是美味。”\n精灵盟友们在一蹴而就的仪式中获得了胜利。";

        let (cleaned, summary, _) = engine.clean_novel_multithreaded(raw_text).unwrap();

        // 验证：
        // 1. 变种防盗群号被精确剔除，恢复为正常语句
        assert!(cleaned.contains("西尔莎压根就没理她，只是打量着手掌心的羽毛。"));
        // 2. 整行广告被删除
        assert!(!cleaned.contains("北境高塔提示您867837567"));
        // 3. 保护词（草莓冰淇淋、精灵盟友、一蹴而就）完好保留，零误伤
        assert!(cleaned.contains("草莓冰淇淋"));
        assert!(cleaned.contains("精灵盟友们在一蹴而就的仪式中获得了胜利。"));
        // 4. 统计修改行数
        assert!(summary.modified_lines >= 1);
    }

    #[test]
    fn test_execute_jh_rules_on_sample() {
        let rules = crate::cleaner::storage::fetch_rules_from_url(
            "https://raw.githubusercontent.com/Luoyacheng/yuedu/refs/heads/main/%E8%A7%84%E5%88%99/%E5%87%80%E5%8C%96%E8%A7%84%E5%88%99/jh.json",
        )
        .unwrap();
        let engine = CleaningEngine::new(&rules).unwrap();
        let sample = "西尔莎压根就没理她，只镏八（九）屋扒澪肆零伍是打量着手掌心的羽毛。";
        let res = engine.clean_text_block(sample);
        assert!(res.is_ok(), "清洗执行失败: {:?}", res);
    }

    #[test]
    fn test_line_deletion_alignment_diff() {
        let rules = vec![ReplaceRule {
            name: "删除中间广告行".into(),
            pattern: r"(?m)^AD_LINE\r?\n?".into(),
            replacement: "".into(),
            is_regex: true,
            is_enabled: true,
            ..Default::default()
        }];

        let engine = CleaningEngine::new(&rules).unwrap();
        let input = "Line 1\nLine 2\nAD_LINE\nLine 3\nLine 4\nLine 5";
        let (cleaned, summary, diffs) = engine.clean_novel_multithreaded(input).unwrap();
        assert_eq!(cleaned, "Line 1\nLine 2\nLine 3\nLine 4\nLine 5");
        // AD_LINE 被删除，后续行绝不发生级联误判，修改行数恰好为 1
        assert_eq!(summary.modified_lines, 1);
        assert_eq!(diffs.len(), 1);
        assert_eq!(diffs[0].original, "AD_LINE");
        assert_eq!(diffs[0].cleaned, "");
    }
}
