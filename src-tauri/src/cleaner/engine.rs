use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::cell::RefCell;

use crate::cleaner::js_runtime::JsRuleExecutor;
use crate::cleaner::regex_matcher::CompiledRegexRule;
use crate::cleaner::rules::ReplaceRule;
use crate::error::{AppError, AppResult};

thread_local! {
    /// 每个 Rayon 工作线程独享一个独立的 QuickJS Runtime/Context，严格禁止跨线程共享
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
    Regex(CompiledRegexRule),
    Js { name: String, code: String },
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
                    compiled_rules.push(ExecutableRule::Js {
                        name: r.name.clone(),
                        code: code.to_string(),
                    });
                }
            } else if r.is_regex {
                let matcher = CompiledRegexRule::new(&r.name, &r.pattern, &r.replacement)?;
                compiled_rules.push(ExecutableRule::Regex(matcher));
            } else {
                // 纯文本字面值替换，转义为普通正则
                let escaped_pattern = escape_regex_literal(&r.pattern);
                let matcher = CompiledRegexRule::new(&r.name, &escaped_pattern, &r.replacement)?;
                compiled_rules.push(ExecutableRule::Regex(matcher));
            }
        }

        Ok(Self {
            rules: compiled_rules,
        })
    }

    /// 对单行或单段落应用全部已编译规则
    pub fn clean_text_block(&self, text: &str) -> AppResult<String> {
        let mut current = text.to_string();

        for rule in &self.rules {
            match rule {
                ExecutableRule::Regex(matcher) => {
                    current = matcher.apply(&current)?;
                }
                ExecutableRule::Js { code, .. } => {
                    current = with_thread_js_executor(|executor| executor.execute(code, &current))?;
                }
            }
        }

        Ok(current)
    }

    /// 使用 Rayon 多核并行清洗整本小说文本，并生成详细比对记录与统计报告
    pub fn clean_novel_multithreaded(
        &self,
        full_text: &str,
    ) -> AppResult<(String, CleaningSummary, Vec<DiffRecord>)> {
        let start_time = std::time::Instant::now();
        let lines: Vec<&str> = full_text.split('\n').collect();
        let total_lines = lines.len();

        // 利用 Rayon 进行多核并行行级清洗
        let cleaned_lines: Result<Vec<String>, AppError> = lines
            .par_iter()
            .map(|&line| {
                let trimmed = line.trim_end_matches('\r');
                if trimmed.is_empty() {
                    Ok(trimmed.to_string())
                } else {
                    self.clean_text_block(trimmed)
                }
            })
            .collect();

        let cleaned_lines = cleaned_lines?;

        // 收集变更统计与差异记录（限制最多回传 200 条典型差异，防止海量 IPC 拥堵）
        let mut modified_lines = 0;
        let mut diff_records = Vec::new();
        let mut final_output_lines = Vec::with_capacity(total_lines);

        for (idx, (orig_line, cleaned_line)) in lines.iter().zip(cleaned_lines.iter()).enumerate() {
            let orig_trimmed = orig_line.trim_end_matches('\r');
            if orig_trimmed != cleaned_line {
                modified_lines += 1;
                if diff_records.len() < 200 {
                    diff_records.push(DiffRecord {
                        line_number: idx + 1,
                        original: orig_trimmed.to_string(),
                        cleaned: cleaned_line.clone(),
                    });
                }
            }
            final_output_lines.push(cleaned_line.as_str());
        }

        let cleaned_full_text = final_output_lines.join("\n");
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

/// 转义正则特殊字符
fn escape_regex_literal(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for c in s.chars() {
        match c {
            '\\' | '.' | '+' | '*' | '?' | '(' | ')' | '|' | '[' | ']' | '{' | '}' | '^' | '$' => {
                out.push('\\');
                out.push(c);
            }
            _ => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_engine_pipeline() {
        let rules = vec![
            ReplaceRule {
                id: None,
                name: "正则清除方括号广告".into(),
                group: None,
                pattern: r"【.*?广告.*?】".into(),
                replacement: "".into(),
                is_regex: true,
                is_enabled: true,
                scope: None,
                order: None,
            },
            ReplaceRule {
                id: None,
                name: "JS二次修剪".into(),
                group: None,
                pattern: ".*".into(),
                replacement: "@js:\nresult.trim()".into(),
                is_regex: true,
                is_enabled: true,
                scope: None,
                order: None,
            },
        ];

        let engine = CleaningEngine::new(&rules).unwrap();
        let input = "第一章 序幕 【恶性群号广告】  \n第二章 开启";
        let (cleaned, summary, diffs) = engine.clean_novel_multithreaded(input).unwrap();

        assert_eq!(cleaned, "第一章 序幕\n第二章 开启");
        assert_eq!(summary.modified_lines, 1);
        assert_eq!(diffs.len(), 1);
        assert_eq!(diffs[0].line_number, 1);
    }

    #[test]
    fn test_legado_replace_rule_integration() {
        // 读取由项目中生成的真实 Legado 替换规则
        let rule_json = include_str!("../../../legado_replace_rule.json");
        let rules = crate::cleaner::rules::parse_rules(rule_json).expect("解析规则失败");
        assert_eq!(rules.len(), 1);

        let engine = CleaningEngine::new(&rules).expect("编译引擎失败");
        let raw_line = "西尔莎压根就没理她，只镏八（九）屋扒澪肆零伍是打量着手掌心的羽毛。";
        let expected = "西尔莎压根就没理她，只是打量着手掌心的羽毛。";

        let (cleaned, summary, _) = engine.clean_novel_multithreaded(raw_line).unwrap();
        assert_eq!(cleaned.trim(), expected);
        assert_eq!(summary.modified_lines, 1);
    }
}
