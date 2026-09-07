use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};

use crate::cleaner::engine::{CleaningEngine, CleaningSummary, DiffRecord};
use crate::cleaner::rules::{self, ReplaceRule};
use crate::encoding;
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProgressPayload {
    pub stage: String,
    pub message: String,
    pub percent: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleaningResponse {
    pub input_path: String,
    pub output_path: String,
    pub detected_encoding: String,
    pub summary: CleaningSummary,
    pub diffs: Vec<DiffRecord>,
}

/// 解析并校验阅读 3.0 替换规则 JSON
#[tauri::command]
pub fn parse_rules_command(json_str: String) -> Result<Vec<ReplaceRule>, String> {
    rules::parse_rules(&json_str).map_err(|e| e.to_string())
}

/// 在前端测试输入小样上快速试运行规则
#[tauri::command]
pub fn test_rules_command(rules: Vec<ReplaceRule>, sample_text: String) -> Result<String, String> {
    let engine = CleaningEngine::new(&rules).map_err(|e| e.to_string())?;
    engine
        .clean_text_block(&sample_text)
        .map_err(|e| e.to_string())
}

/// 执行完整文件多核清洗任务
#[tauri::command]
pub async fn clean_file_command(
    app: AppHandle,
    input_path: String,
    rules: Vec<ReplaceRule>,
    custom_output_path: Option<String>,
    overwrite: bool,
) -> Result<CleaningResponse, String> {
    clean_file_internal(app, input_path, rules, custom_output_path, overwrite)
        .map_err(|e| e.to_string())
}

fn clean_file_internal(
    app: AppHandle,
    input_path_str: String,
    rules: Vec<ReplaceRule>,
    custom_output_path: Option<String>,
    overwrite: bool,
) -> AppResult<CleaningResponse> {
    let input_path = PathBuf::from(&input_path_str);
    if !input_path.exists() || !input_path.is_file() {
        return Err(AppError::InvalidInput(format!(
            "输入文件不存在: {}",
            input_path_str
        )));
    }

    // 确定落地输出路径
    let output_path = match custom_output_path {
        Some(custom) if !custom.trim().is_empty() => PathBuf::from(custom),
        _ => generate_default_output_path(&input_path)?,
    };

    // 边界安全校验：若输出与源路径一致，严格要求 overwrite == true
    if input_path == output_path && !overwrite {
        return Err(AppError::InvalidInput(
            "安全防护拦截：默认禁止就地覆盖源文件，请指定不同输出路径或显式确认覆写参数".into(),
        ));
    }

    // 1. 发送进度：读取文件与编码识别
    let _ = app.emit(
        "progress",
        ProgressPayload {
            stage: "reading".into(),
            message: format!("正在读取并识别文件编码: {}", input_path.display()),
            percent: 20,
        },
    );

    let (content, detected_encoding) = encoding::read_novel_file(&input_path)?;

    // 2. 发送进度：编译规则并启动多核并行流水线
    let _ = app.emit(
        "progress",
        ProgressPayload {
            stage: "cleaning".into(),
            message: format!(
                "已识别编码 [{}]，启动多核并发清洗流水线...",
                detected_encoding
            ),
            percent: 50,
        },
    );

    let engine = CleaningEngine::new(&rules)?;
    let (cleaned_text, summary, diffs) = engine.clean_novel_multithreaded(&content)?;

    // 3. 发送进度：文件落地写入
    let _ = app.emit(
        "progress",
        ProgressPayload {
            stage: "writing".into(),
            message: format!("清洗完成，正在写入输出文件: {}", output_path.display()),
            percent: 85,
        },
    );

    encoding::write_novel_file(&output_path, &cleaned_text)?;

    // 4. 完成事件
    let _ = app.emit(
        "progress",
        ProgressPayload {
            stage: "finished".into(),
            message: format!(
                "处理完成！耗时 {}ms，剔除广告字符数: {}",
                summary.elapsed_ms, summary.removed_chars
            ),
            percent: 100,
        },
    );

    Ok(CleaningResponse {
        input_path: input_path_str,
        output_path: output_path.to_string_lossy().to_string(),
        detected_encoding: detected_encoding.to_string(),
        summary,
        diffs,
    })
}

/// 根据源文件路径生成标准输出路径 `[源路径]_cleaned.txt`
fn generate_default_output_path(input_path: &Path) -> AppResult<PathBuf> {
    let parent = input_path.parent().unwrap_or_else(|| Path::new("."));
    let stem = input_path
        .file_stem()
        .and_then(|s| s.to_str())
        .ok_or_else(|| AppError::InvalidInput("无效的文件名".into()))?;
    let ext = input_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("txt");

    let new_file_name = format!("{}_cleaned.{}", stem, ext);
    Ok(parent.join(new_file_name))
}
