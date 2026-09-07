use serde::Serialize;
use thiserror::Error;

#[derive(Error, Debug)]
pub enum AppError {
    #[error("文件 I/O 错误: {0}")]
    Io(#[from] std::io::Error),

    #[error("字符编码错误: {0}")]
    Encoding(String),

    #[error("正则表达式错误: {0}")]
    Regex(String),

    #[error("JavaScript 执行错误: {0}")]
    Js(String),

    #[error("规则解析错误: {0}")]
    RuleParse(String),

    #[error("处理超时: {0}")]
    ExecutionTimeout(String),

    #[error("参数错误: {0}")]
    InvalidInput(String),
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
