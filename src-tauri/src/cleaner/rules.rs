use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

fn default_true() -> bool {
    true
}

/// 开源阅读 3.0 (Legado) 标准替换净化规则结构定义
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ReplaceRule {
    #[serde(default)]
    pub id: Option<serde_json::Value>,

    #[serde(default)]
    pub name: String,

    #[serde(default)]
    pub group: Option<String>,

    /// 匹配规则（正则表达式或纯文本）
    pub pattern: String,

    /// 替换内容（可包含普通反向引用、@js: 脚本或 <js> 脚本块）
    #[serde(default)]
    pub replacement: String,

    /// 是否启用正则匹配
    #[serde(rename = "isRegex", default = "default_true")]
    pub is_regex: bool,

    /// 是否开启本条规则
    #[serde(rename = "isEnabled", default = "default_true")]
    pub is_enabled: bool,

    /// 作用范围（可选，指定书名或书源匹配）
    #[serde(default)]
    pub scope: Option<String>,

    /// 规则优先级排序
    #[serde(default)]
    pub order: Option<i32>,
}

impl ReplaceRule {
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

/// 解析规则 JSON（兼容单个规则对象与规则数组两种格式）
pub fn parse_rules(json_str: &str) -> AppResult<Vec<ReplaceRule>> {
    let trimmed = json_str.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    if trimmed.starts_with('[') {
        serde_json::from_str::<Vec<ReplaceRule>>(trimmed)
            .map_err(|e| AppError::RuleParse(format!("规则数组解析失败: {}", e)))
    } else {
        let single = serde_json::from_str::<ReplaceRule>(trimmed)
            .map_err(|e| AppError::RuleParse(format!("单条规则解析失败: {}", e)))?;
        Ok(vec![single])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_rules_array() {
        let json = r#"[
            {
                "name": "测试规则1",
                "pattern": "(?s).*",
                "replacement": "@js:\nresult.toUpperCase()",
                "isRegex": true,
                "isEnabled": true
            },
            {
                "name": "普通正则替换",
                "pattern": "群号：\\d+",
                "replacement": "",
                "isRegex": true,
                "isEnabled": false
            }
        ]"#;

        let rules = parse_rules(json).expect("解析失败");
        assert_eq!(rules.len(), 2);
        assert!(rules[0].is_js_rule());
        assert_eq!(rules[0].extract_js_code(), Some("result.toUpperCase()"));
        assert!(!rules[1].is_js_rule());
        assert!(!rules[1].is_enabled);
    }

    #[test]
    fn test_parse_single_rule() {
        let json = r#"{
            "name": "单条JS规则",
            "pattern": ".*",
            "replacement": "<js> clean(result); </js>"
        }"#;

        let rules = parse_rules(json).expect("单条规则解析失败");
        assert_eq!(rules.len(), 1);
        assert!(rules[0].is_js_rule());
        assert_eq!(rules[0].extract_js_code(), Some("clean(result);"));
    }
}
