use fancy_regex::Regex;
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

fn default_true() -> bool {
    true
}

fn default_timeout() -> u64 {
    3000
}

/// 开源阅读 3.0 (Legado) 标准替换净化规则结构定义
/// 深度兼容 3.0 原生格式及 2.0 / 网络订阅导出的旧版字段
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ReplaceRule {
    #[serde(default)]
    pub id: Option<serde_json::Value>,

    /// 规则名称（兼容 2.0 字段 replaceSummary）
    #[serde(default, alias = "replaceSummary")]
    pub name: String,

    #[serde(default)]
    pub group: Option<String>,

    /// 匹配规则（正则表达式或纯文本，兼容 2.0 字段 regex）
    #[serde(default, alias = "regex")]
    pub pattern: String,

    /// 替换内容（可包含普通反向引用、@js: 脚本或 <js> 脚本块）
    #[serde(default)]
    pub replacement: String,

    /// 是否启用正则匹配
    #[serde(rename = "isRegex", default = "default_true")]
    pub is_regex: bool,

    /// 是否开启本条规则（兼容 2.0 字段 enable / enabled）
    #[serde(
        rename = "isEnabled",
        default = "default_true",
        alias = "enable",
        alias = "enabled"
    )]
    pub is_enabled: bool,

    /// 作用范围（可选，指定书名或书源匹配，兼容 2.0 字段 useTo）
    #[serde(default, alias = "useTo")]
    pub scope: Option<String>,

    /// 是否作用于标题（默认 false）
    #[serde(rename = "scopeTitle", default)]
    pub scope_title: bool,

    /// 是否作用于正文（默认 true）
    #[serde(rename = "scopeContent", default = "default_true")]
    pub scope_content: bool,

    /// 排除范围
    #[serde(rename = "excludeScope", default)]
    pub exclude_scope: Option<String>,

    /// 规则单次执行超时限制（毫秒，默认 3000ms，兼容 timeout 别名）
    #[serde(
        rename = "timeoutMillisecond",
        default = "default_timeout",
        alias = "timeout"
    )]
    pub timeout_millisecond: u64,

    /// 规则优先级排序（兼容 serialNumber / sortOrder 别名）
    #[serde(default, alias = "serialNumber", alias = "sortOrder")]
    pub order: Option<i32>,
}

impl Default for ReplaceRule {
    fn default() -> Self {
        Self {
            id: None,
            name: String::new(),
            group: None,
            pattern: String::new(),
            replacement: String::new(),
            is_regex: true,
            is_enabled: true,
            scope: None,
            scope_title: false,
            scope_content: true,
            exclude_scope: None,
            timeout_millisecond: 3000,
            order: None,
        }
    }
}

impl ReplaceRule {
    /// 校验规则是否合法（参照 Legado 官方 ReplaceRule.isValid 实现）
    pub fn is_valid(&self) -> bool {
        let trimmed_pat = self.pattern.trim();
        if trimmed_pat.is_empty() {
            return false;
        }

        if self.is_regex {
            // Pattern 以未转义的 '|' 结尾会导致空匹配死循环
            if trimmed_pat.ends_with('|') && !trimmed_pat.ends_with(r"\|") {
                return false;
            }

            // 预编译校验正则表达式语法是否合法
            if Regex::new(&self.pattern).is_err() {
                return false;
            }
        }

        true
    }

    /// 获取有效的超时限制毫秒数（最小 500ms，缺省 3000ms）
    pub fn get_valid_timeout_ms(&self) -> u64 {
        if self.timeout_millisecond == 0 {
            3000
        } else {
            self.timeout_millisecond.max(500)
        }
    }

    /// 判断本规则是否包含 JavaScript 执行逻辑
    pub fn is_js_rule(&self) -> bool {
        let trimmed = self.replacement.trim();
        trimmed.starts_with("@js:") || (trimmed.starts_with("<js>") && trimmed.ends_with("</js>"))
    }

    /// 提取实际需要执行的 JS 代码主体
    pub fn extract_js_code(&self) -> Option<&str> {
        let trimmed = self.replacement.trim();
        if let Some(stripped) = trimmed.strip_prefix("@js:") {
            Some(stripped.trim())
        } else if trimmed.starts_with("<js>") && trimmed.ends_with("</js>") {
            let inner = &trimmed[4..trimmed.len() - 5];
            Some(inner.trim())
        } else {
            None
        }
    }
}

/// 解析规则 JSON（兼容单个规则对象、规则数组、2.0 遗留字段，并执行合法性过滤与排序）
pub fn parse_rules(json_str: &str) -> AppResult<Vec<ReplaceRule>> {
    let trimmed = json_str.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    let mut rules: Vec<ReplaceRule> = if trimmed.starts_with('[') {
        serde_json::from_str(trimmed)
            .map_err(|e| AppError::RuleParse(format!("规则数组解析失败: {}", e)))?
    } else {
        let single: ReplaceRule = serde_json::from_str(trimmed)
            .map_err(|e| AppError::RuleParse(format!("单条规则解析失败: {}", e)))?;
        vec![single]
    };

    // 过滤不合法的规则
    rules.retain(|r| r.is_valid());

    // 按 order 升序稳定排序（数字越小优先级越高，未定义排在末尾）
    rules.sort_by_key(|r| r.order.unwrap_or(i32::MAX));

    Ok(rules)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_rules_array_and_sorting() {
        let json = r#"[
            {
                "name": "规则B",
                "pattern": "B",
                "replacement": "b",
                "order": 10
            },
            {
                "name": "规则A",
                "pattern": "A",
                "replacement": "a",
                "order": 1
            }
        ]"#;

        let rules = parse_rules(json).expect("解析失败");
        assert_eq!(rules.len(), 2);
        assert_eq!(rules[0].name, "规则A");
        assert_eq!(rules[1].name, "规则B");
    }

    #[test]
    fn test_parse_legacy_2_0_rule() {
        let json = r#"{
            "replaceSummary": "旧版防盗",
            "regex": "群号：\\d+",
            "replacement": "",
            "isRegex": true,
            "enable": true,
            "useTo": "某书",
            "serialNumber": 5
        }"#;

        let rules = parse_rules(json).expect("旧版规则解析失败");
        assert_eq!(rules.len(), 1);
        let rule = &rules[0];
        assert_eq!(rule.name, "旧版防盗");
        assert_eq!(rule.pattern, "群号：\\d+");
        assert!(rule.is_enabled);
        assert_eq!(rule.scope, Some("某书".into()));
        assert_eq!(rule.order, Some(5));
    }

    #[test]
    fn test_invalid_rule_filtering() {
        let json = r#"[
            { "name": "空Pattern", "pattern": "  " },
            { "name": "未转义管道符", "pattern": "abc|" },
            { "name": "转义管道符正常", "pattern": "abc\\|" },
            { "name": "损坏正则", "pattern": "[a-" }
        ]"#;

        let rules = parse_rules(json).expect("解析失败");
        assert_eq!(rules.len(), 1);
        assert_eq!(rules[0].name, "转义管道符正常");
    }

    #[test]
    fn test_js_rule_extraction() {
        let rule1 = ReplaceRule {
            id: None,
            name: "JS1".into(),
            group: None,
            pattern: "(?s).*".into(),
            replacement: "@js:\nresult.trim()".into(),
            is_regex: true,
            is_enabled: true,
            scope: None,
            scope_title: false,
            scope_content: true,
            exclude_scope: None,
            timeout_millisecond: 3000,
            order: None,
        };
        assert!(rule1.is_js_rule());
        assert_eq!(rule1.extract_js_code(), Some("result.trim()"));

        let rule2 = ReplaceRule {
            id: None,
            name: "JS2".into(),
            group: None,
            pattern: ".*".into(),
            replacement: "<js> clean(result); </js>".into(),
            is_regex: true,
            is_enabled: true,
            scope: None,
            scope_title: false,
            scope_content: true,
            exclude_scope: None,
            timeout_millisecond: 3000,
            order: None,
        };
        assert!(rule2.is_js_rule());
        assert_eq!(rule2.extract_js_code(), Some("clean(result);"));
    }
}
