use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use std::path::Path;

use crate::cleaner::js_runtime::{JsRuleExecutor, ScriptMetadata};
use crate::cleaner::regex_matcher::CompiledRegexRule;
use crate::cleaner::rules::ReplaceRule;
use crate::error::AppResult;

thread_local! {
    /// 每个工作线程使用线程本地的 QuickJS Runtime/Context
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

/// 书籍与文件元数据，供规则上下文及作用域过滤使用
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct BookMetadata {
    pub name: String,
    pub author: String,
    pub origin_name: String,
}

impl BookMetadata {
    pub fn new(
        name: impl Into<String>,
        author: impl Into<String>,
        origin_name: impl Into<String>,
    ) -> Self {
        Self {
            name: name.into(),
            author: author.into(),
            origin_name: origin_name.into(),
        }
    }

    /// 从文件路径智能推断书名与作者
    /// 支持匹配：《书名》作者：xxx.txt 或纯文件名
    pub fn from_file_path(path: &Path) -> Self {
        let file_name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string();
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(&file_name)
            .to_string();

        let mut book_name = String::new();
        let mut author = String::new();

        // 尝试提取书名号中的书名 《...》
        if let Some(start) = stem.find('《') {
            let after_start = &stem[start + '《'.len_utf8()..];
            if let Some(end) = after_start.find('》') {
                let name_part = &after_start[..end];
                if !name_part.trim().is_empty() {
                    book_name = name_part.trim().to_string();
                }
            }
        }

        static AUTHOR_RE: std::sync::LazyLock<fancy_regex::Regex> =
            std::sync::LazyLock::new(|| {
                fancy_regex::Regex::new(r"(?:作者|by)[：:\s]+([^\s_()（）]+)").unwrap()
            });
        static STRIP_RE: std::sync::LazyLock<fancy_regex::Regex> = std::sync::LazyLock::new(|| {
            fancy_regex::Regex::new(r"(?:[_\s-]*)(?:作者|by)[：:\s]+[^\s_()（）]+(?:[_\s-]*)")
                .unwrap()
        });

        if let Ok(Some(caps)) = AUTHOR_RE.captures(&stem) {
            if let Some(m) = caps.get(1) {
                author = m.as_str().trim().to_string();
            }
        }

        if book_name.is_empty() {
            if !author.is_empty() {
                let stripped = STRIP_RE.replace(&stem, "");
                book_name = stripped.trim().to_string();
            }
            if book_name.is_empty() {
                book_name = stem.clone();
            }
        }

        Self {
            name: book_name,
            author,
            origin_name: file_name,
        }
    }

    pub fn to_script_metadata(&self) -> ScriptMetadata {
        ScriptMetadata {
            book_name: self.name.clone(),
            book_author: self.author.clone(),
            book_origin_name: self.origin_name.clone(),
        }
    }
}

/// 检查规则作用域是否与当前书籍/文件匹配
/// 兼容 Legado 规范：支持以逗号/分号分隔的多项匹配，以及 @ 开头的正则表达式匹配
pub fn is_scope_matching(scope_str: Option<&str>, book_name: &str, file_name: &str) -> bool {
    let Some(s) = scope_str else { return true };
    let s = s.trim();
    if s.is_empty() {
        return true;
    }

    for item in s.split(&[',', ';', '，', '；'][..]) {
        let item = item.trim();
        if item.is_empty() {
            continue;
        }
        if item == book_name || item == file_name {
            return true;
        }
        if let Some(pattern) = item.strip_prefix('@') {
            if let Ok(re) = fancy_regex::Regex::new(pattern) {
                if let Ok(true) = re.is_match(book_name) {
                    return true;
                }
                if let Ok(true) = re.is_match(file_name) {
                    return true;
                }
            }
        }
    }
    false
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

/// 包含作用域限定的编译规则项
pub struct CompiledRuleItem {
    pub rule: ExecutableRule,
    pub scope: Option<String>,
    pub exclude_scope: Option<String>,
}

/// 清洗执行流水线引擎
pub struct CleaningEngine {
    rules: Vec<CompiledRuleItem>,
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

            let exec_rule = if r.is_js_rule() {
                if let Some(code) = r.extract_js_code() {
                    let matcher = CompiledRegexRule::new(&r.name, &r.pattern, "")?;
                    ExecutableRule::RegexJs {
                        matcher,
                        code: code.to_string(),
                        timeout_ms: r.get_valid_timeout_ms(),
                    }
                } else {
                    continue;
                }
            } else if r.is_regex {
                let matcher = CompiledRegexRule::new(&r.name, &r.pattern, &r.replacement)?;
                ExecutableRule::Regex(matcher)
            } else {
                // 纯文本字面量替换：保留字符原生含义，不转义为正则
                ExecutableRule::Literal {
                    pattern: r.pattern.clone(),
                    replacement: r.replacement.clone(),
                }
            };

            compiled_rules.push(CompiledRuleItem {
                rule: exec_rule,
                scope: r.scope.clone(),
                exclude_scope: r.exclude_scope.clone(),
            });
        }

        Ok(Self {
            rules: compiled_rules,
        })
    }

    /// 获取已启用的规则总数
    pub fn rules_count(&self) -> usize {
        self.rules.len()
    }

    /// 对输入文本块应用全部匹配当前元数据的已编译规则
    pub fn clean_text(&self, text: &str, meta: Option<&BookMetadata>) -> AppResult<String> {
        let mut current = text.to_string();
        let script_meta = meta.map(|m| m.to_script_metadata());

        for item in &self.rules {
            if let Some(m) = meta {
                // 检查生效范围
                if !is_scope_matching(item.scope.as_deref(), &m.name, &m.origin_name) {
                    continue;
                }
                // 检查排除范围
                if let Some(exclude) = item.exclude_scope.as_deref() {
                    if !exclude.trim().is_empty()
                        && is_scope_matching(Some(exclude), &m.name, &m.origin_name)
                    {
                        continue;
                    }
                }
            }

            match &item.rule {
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
                    let s_meta = script_meta.as_ref();
                    current = with_thread_js_executor(|executor| {
                        matcher.apply_js(&current, |matched| {
                            executor.execute_with_context(code, matched, *timeout_ms, s_meta)
                        })
                    })?;
                }
            }
        }

        Ok(current)
    }

    /// 清洗整本小说文本，支持传入书籍与文件元数据
    pub fn clean_novel(
        &self,
        full_text: &str,
        meta: Option<&BookMetadata>,
    ) -> AppResult<(String, CleaningSummary, Vec<DiffRecord>)> {
        let start_time = std::time::Instant::now();

        // 原生保留换行与跨行上下文执行整文清洗
        let cleaned_full_text = self.clean_text(full_text, meta)?;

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
        let res = engine.clean_text("价格为 PRICE 元", None).unwrap();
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
        let res = engine.clean_text(input, None).unwrap();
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
        let res = engine.clean_text(input, None).unwrap();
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
        let res = engine.clean_text(input, None).unwrap();
        assert_eq!(res, "首尾有空格的全文内容");
    }

    #[test]
    fn test_legado_replace_rule_integration() {
        let rule_json = r#"[
            {
                "name": "测试JS防盗净化规则",
                "pattern": "只镏八（九）屋扒澪肆零伍是",
                "replacement": "@js:\n(function(val) { return '只是'; })(result)",
                "isRegex": true,
                "isEnabled": true
            }
        ]"#;
        let rules = crate::cleaner::rules::parse_rules(rule_json).expect("解析规则失败");
        assert_eq!(rules.len(), 1);

        let engine = CleaningEngine::new(&rules).expect("编译引擎失败");
        let raw_line = "西尔莎压根就没理她，只镏八（九）屋扒澪肆零伍是打量着手掌心的羽毛。";
        let expected = "西尔莎压根就没理她，只是打量着手掌心的羽毛。";

        let (cleaned, summary, _) = engine.clean_novel(raw_line, None).unwrap();
        assert_eq!(cleaned.trim(), expected);
        assert_eq!(summary.modified_lines, 1);
    }

    #[test]
    fn test_novel_mikuer_anti_theft_rule_multiline() {
        let rule_json = r#"[
            {
                "name": "防盗文字处理",
                "pattern": "只镏八（九）屋扒澪肆零伍是",
                "replacement": "只是",
                "isRegex": true,
                "isEnabled": true
            },
            {
                "name": "整行广告删除",
                "pattern": "(?m)^.*北境高塔提示您.*$\\r?\\n?",
                "replacement": "",
                "isRegex": true,
                "isEnabled": true
            }
        ]"#;
        let rules = crate::cleaner::rules::parse_rules(rule_json).expect("解析规则失败");
        let engine = CleaningEngine::new(&rules).expect("编译引擎失败");

        let raw_text = "第一章 启程\n西尔莎压根就没理她，只镏八（九）屋扒澪肆零伍是打量着手掌心的羽毛。\n\n北境高塔提示您867837567\n\n她尝了一口草莓冰淇淋，叹道：“真是美味。”\n精灵盟友们在一蹴而就的仪式中获得了胜利。";

        let (cleaned, summary, _) = engine.clean_novel(raw_text, None).unwrap();

        // 验证：
        // 1. 本例中的防盗群号被移除
        assert!(cleaned.contains("西尔莎压根就没理她，只是打量着手掌心的羽毛。"));
        // 2. 整行广告被删除
        assert!(!cleaned.contains("北境高塔提示您867837567"));
        // 3. 本例中的保护词保持不变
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
        let res = engine.clean_text(sample, None);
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
        let (cleaned, summary, diffs) = engine.clean_novel(input, None).unwrap();
        assert_eq!(cleaned, "Line 1\nLine 2\nLine 3\nLine 4\nLine 5");
        // 本例中 AD_LINE 被删除，后续行未计入修改
        assert_eq!(summary.modified_lines, 1);
        assert_eq!(diffs.len(), 1);
        assert_eq!(diffs[0].original, "AD_LINE");
        assert_eq!(diffs[0].cleaned, "");
    }

    #[test]
    fn test_book_metadata_from_file_path() {
        let p1 = Path::new("/path/to/《凡人修仙传》作者：忘语.txt");
        let m1 = BookMetadata::from_file_path(p1);
        assert_eq!(m1.name, "凡人修仙传");
        assert_eq!(m1.author, "忘语");

        let p2 = Path::new("/books/诡秘之主 by 爱潜水的乌贼.txt");
        let m2 = BookMetadata::from_file_path(p2);
        assert_eq!(m2.name, "诡秘之主");
        assert_eq!(m2.author, "爱潜水的乌贼");

        let p3 = Path::new("普通文本.txt");
        let m3 = BookMetadata::from_file_path(p3);
        assert_eq!(m3.name, "普通文本");
        assert_eq!(m3.author, "");
    }

    #[test]
    fn test_rule_scope_filtering() {
        let rules = vec![
            ReplaceRule {
                name: "仅限凡人".into(),
                pattern: "AD1".into(),
                replacement: "CLEANED1".into(),
                scope: Some("凡人修仙传, 仙逆".into()),
                is_regex: false,
                is_enabled: true,
                ..Default::default()
            },
            ReplaceRule {
                name: "排除凡人".into(),
                pattern: "AD2".into(),
                replacement: "CLEANED2".into(),
                exclude_scope: Some("凡人修仙传".into()),
                is_regex: false,
                is_enabled: true,
                ..Default::default()
            },
            ReplaceRule {
                name: "正则匹配".into(),
                pattern: "AD3".into(),
                replacement: "CLEANED3".into(),
                scope: Some("@^斗破.*".into()),
                is_regex: false,
                is_enabled: true,
                ..Default::default()
            },
        ];

        let engine = CleaningEngine::new(&rules).unwrap();

        // 场景 1：凡人修仙传
        let m_fanren = BookMetadata::new("凡人修仙传", "忘语", "test.txt");
        let res1 = engine.clean_text("AD1 AD2 AD3", Some(&m_fanren)).unwrap();
        // 规则 1 生效(CLEANED1)，规则 2 被排除(仍为 AD2)，规则 3 不匹配(仍为 AD3)
        assert_eq!(res1, "CLEANED1 AD2 AD3");

        // 场景 2：斗破苍穹
        let m_doupoc = BookMetadata::new("斗破苍穹", "天蚕土豆", "test.txt");
        let res2 = engine.clean_text("AD1 AD2 AD3", Some(&m_doupoc)).unwrap();
        // 规则 1 不匹配(AD1)，规则 2 未排除(CLEANED2)，规则 3 正则匹配(CLEANED3)
        assert_eq!(res2, "AD1 CLEANED2 CLEANED3");
    }

    #[test]
    fn test_cleaning_with_book_metadata_in_js() {
        let rules = vec![ReplaceRule {
            name: "书名注入".into(),
            pattern: "TITLE".into(),
            replacement: "@js: '[' + book.name + ' - ' + book.author + ']'".into(),
            is_regex: true,
            is_enabled: true,
            ..Default::default()
        }];

        let engine = CleaningEngine::new(&rules).unwrap();
        let meta = BookMetadata::new("遮天", "辰东", "zhetian.txt");
        let res = engine.clean_text("当前作品: TITLE", Some(&meta)).unwrap();
        assert_eq!(res, "当前作品: [遮天 - 辰东]");
    }
}
