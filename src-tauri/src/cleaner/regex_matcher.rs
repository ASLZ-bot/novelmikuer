use fancy_regex::Regex;

use crate::error::{AppError, AppResult};

pub struct CompiledRegexRule {
    pub name: String,
    pub regex: Regex,
    pub replacement: String,
}

impl CompiledRegexRule {
    pub fn new(
        name: impl Into<String>,
        pattern: &str,
        replacement: impl Into<String>,
    ) -> AppResult<Self> {
        let name_str = name.into();
        let compiled = Regex::new(pattern).map_err(|e| {
            AppError::Regex(format!("规则 [{}] 正则表达式编译失败: {}", name_str, e))
        })?;

        Ok(Self {
            name: name_str,
            regex: compiled,
            replacement: replacement.into(),
        })
    }

    /// 应用普通正则替换到输入文本
    pub fn apply(&self, input: &str) -> AppResult<String> {
        // fancy-regex 的 replace_all 支持 $1 / $2 格式捕获组引用
        // 如果 replacement 中含有 Java/Python 风格的 \1，先转换为 $1
        let normalized_replacement = convert_backreferences(&self.replacement);
        let result = self
            .regex
            .replace_all(input, normalized_replacement.as_str());

        Ok(result.into_owned())
    }

    /// 正则遍历匹配项并执行 JS 回调替换
    pub fn apply_js<F>(&self, input: &str, mut js_eval: F) -> AppResult<String>
    where
        F: FnMut(&str) -> AppResult<String>,
    {
        let mut output = String::with_capacity(input.len());
        let mut last_end = 0;

        for m_res in self.regex.find_iter(input) {
            let m = m_res.map_err(|e| {
                AppError::Regex(format!("规则 [{}] 正则匹配出错: {}", self.name, e))
            })?;
            output.push_str(&input[last_end..m.start()]);
            let replaced = js_eval(m.as_str())?;
            output.push_str(&replaced);
            last_end = m.end();
        }
        output.push_str(&input[last_end..]);
        Ok(output)
    }
}

/// 将 Java/Python 风格的反向引用 \1, \2 转换为 fancy-regex 接受的标准 $1, $2
/// 同时安全保留转义的双反斜杠 \\1
fn convert_backreferences(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();

    while let Some(c) = chars.next() {
        if c == '\\' {
            if let Some(&next_c) = chars.peek() {
                if next_c == '\\' {
                    // 转义的双反斜杠：成对消耗并原样输出，避免后续数字被误识别为捕获组
                    out.push('\\');
                    out.push('\\');
                    chars.next();
                    continue;
                } else if next_c.is_ascii_digit() {
                    out.push('$');
                    out.push(next_c);
                    chars.next();
                    continue;
                }
            }
        }
        out.push(c);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_fancy_regex_lookaround() {
        // 测试零宽断言（标准 regex crate 不支持）
        let rule = CompiledRegexRule::new("断言测试", r"(?<=【)广告(?=】)", "正文").unwrap();
        let result = rule.apply("这是【广告】内容").unwrap();
        assert_eq!(result, "这是【正文】内容");
    }

    #[test]
    fn test_dotall_mode() {
        // 测试 (?s) 跨行匹配
        let rule = CompiledRegexRule::new("跨行测试", r"(?s)<ad>.*?</ad>", "").unwrap();
        let input = "前文\n<ad>\n广告第一行\n广告第二行\n</ad>\n后文";
        let result = rule.apply(input).unwrap();
        assert_eq!(result, "前文\n\n后文");
    }

    #[test]
    fn test_backreference_conversion() {
        let rule =
            CompiledRegexRule::new("反向引用", r"(\d{3})-(\d{4})", r"区号:$1 电话:$2").unwrap();
        let result = rule.apply("联系: 021-8888").unwrap();
        assert_eq!(result, "联系: 区号:021 电话:8888");
    }

    #[test]
    fn test_escaped_backreference() {
        assert_eq!(convert_backreferences(r"\1"), "$1");
        assert_eq!(convert_backreferences(r"\\1"), r"\\1");
        assert_eq!(convert_backreferences(r"\\\1"), r"\\$1");
    }
}
