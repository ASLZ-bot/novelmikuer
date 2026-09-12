use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager};

use crate::cleaner::engine::{CleaningEngine, CleaningSummary, DiffRecord};
use crate::cleaner::rules::{self, ReplaceRule};
use crate::encoding;
use crate::error::{AppError, AppResult};

static ABORT_FLAG: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleaningResponse {
    pub input_path: String,
    pub output_path: String,
    pub detected_encoding: String,
    pub summary: CleaningSummary,
    pub diffs: Vec<DiffRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvedFileInfo {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub size_display: String,
    pub encoding: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchFileProgress {
    pub index: usize,
    pub total: usize,
    pub file_path: String,
    pub file_name: String,
    pub status: String, // "waiting", "cleaning", "completed", "error", "aborted"
    pub error_msg: Option<String>,
    pub summary: Option<CleaningSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogPayload {
    pub timestamp: String,
    pub level: String, // "INFO", "SUCCESS", "WARN", "ERROR"
    pub message: String,
}

fn format_file_size(bytes: u64) -> String {
    const KB: u64 = 1024;
    const MB: u64 = KB * 1024;
    const GB: u64 = MB * 1024;

    if bytes >= GB {
        format!("{:.2} GB", bytes as f64 / GB as f64)
    } else if bytes >= MB {
        format!("{:.2} MB", bytes as f64 / MB as f64)
    } else if bytes >= KB {
        format!("{:.1} KB", bytes as f64 / KB as f64)
    } else {
        format!("{} B", bytes)
    }
}

fn get_now_timestamp() -> String {
    chrono::Local::now().format("%H:%M:%S").to_string()
}


fn collect_text_files(path: &Path, out: &mut Vec<PathBuf>) {
    if path.is_file() {
        if let Some(ext) = path.extension().and_then(|s| s.to_str()) {
            let ext_lower = ext.to_lowercase();
            if ext_lower == "txt" || ext_lower == "text" || ext_lower == "raw" {
                out.push(path.to_path_buf());
            }
        }
    } else if path.is_dir() {
        if let Ok(entries) = std::fs::read_dir(path) {
            for entry in entries.flatten() {
                collect_text_files(&entry.path(), out);
            }
        }
    }
}

/// 解析用户拖入或选择的多个路径（支持包含文件夹递归寻找 .txt）
#[tauri::command]
pub fn resolve_paths_command(paths: Vec<String>) -> Result<Vec<ResolvedFileInfo>, String> {
    let mut files = Vec::new();
    for p in paths {
        let path = PathBuf::from(&p);
        collect_text_files(&path, &mut files);
    }

    files.sort();
    files.dedup();

    let mut result = Vec::new();
    for path in files {
        let name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("unknown.txt")
            .to_string();
        let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        let size_display = format_file_size(size);
        let encoding = crate::encoding::quick_detect_encoding(&path);
        result.push(ResolvedFileInfo {
            path: path.to_string_lossy().to_string(),
            name,
            size,
            size_display,
            encoding,
        });
    }

    Ok(result)
}

/// 中止当前正在进行的批量清洗
#[tauri::command]
pub fn abort_cleaning_command() {
    ABORT_FLAG.store(true, Ordering::SeqCst);
}

/// 读取操作系统剪贴板中的纯文本内容（采用跨平台 arboard 库，安全无 unsafe）
#[tauri::command]
pub fn read_clipboard_text_command() -> Result<String, String> {
    let mut clipboard = arboard::Clipboard::new()
        .map_err(|e| format!("初始化系统剪贴板失败: {}", e))?;
    clipboard
        .get_text()
        .map_err(|e| format!("读取剪贴板文本失败: {}", e))
}


/// 解析并校验阅读 3.0 替换规则 JSON，并自动存入 rules/ 规则目录
#[tauri::command]
pub fn parse_rules_command(app: AppHandle, json_str: String) -> Result<Vec<ReplaceRule>, String> {
    let new_rules = rules::parse_rules(&json_str).map_err(|e| e.to_string())?;
    if new_rules.is_empty() {
        return Err("未识别到有效的规则内容".to_string());
    }

    if let Some(state) =
        app.try_state::<std::sync::Mutex<crate::cleaner::storage::StorageManager>>()
    {
        let storage = state.lock().map_err(|e| e.to_string())?;
        let _ = storage.save_rules(&new_rules).map_err(|e| e.to_string())?;
        storage.load_rules().map_err(|e| e.to_string())
    } else {
        Ok(new_rules)
    }
}

/// 从多个本地文件批量读取并解析阅读 3.0 替换规则 JSON，并自动存入 rules/ 规则目录
#[tauri::command]
pub fn import_rules_from_files_command(
    app: AppHandle,
    paths: Vec<String>,
) -> Result<Vec<ReplaceRule>, String> {
    let mut all_rules = Vec::new();
    let mut errors = Vec::new();

    for path in paths {
        match crate::encoding::read_novel_file(&path) {
            Ok((content, _)) => match rules::parse_rules(&content) {
                Ok(mut file_rules) => all_rules.append(&mut file_rules),
                Err(e) => errors.push(format!("文件 [{}] 解析失败: {}", path, e)),
            },
            Err(e) => errors.push(format!("文件 [{}] 读取失败: {}", path, e)),
        }
    }

    if all_rules.is_empty() && !errors.is_empty() {
        return Err(errors.join("\n"));
    }

    if let Some(state) =
        app.try_state::<std::sync::Mutex<crate::cleaner::storage::StorageManager>>()
    {
        let storage = state.lock().map_err(|e| e.to_string())?;
        let _ = storage.save_rules(&all_rules).map_err(|e| e.to_string())?;
        storage.load_rules().map_err(|e| e.to_string())
    } else {
        Ok(all_rules)
    }
}

/// 获取当前 rules/ 目录下已持久化的全部规则
#[tauri::command]
pub fn get_stored_rules_command(app: AppHandle) -> Result<Vec<ReplaceRule>, String> {
    if let Some(state) =
        app.try_state::<std::sync::Mutex<crate::cleaner::storage::StorageManager>>()
    {
        let storage = state.lock().map_err(|e| e.to_string())?;
        storage.load_rules().map_err(|e| e.to_string())
    } else {
        let dir = crate::cleaner::storage::resolve_rules_dir(&app).map_err(|e| e.to_string())?;
        crate::cleaner::storage::load_all_rules(&dir).map_err(|e| e.to_string())
    }
}

/// 打开系统文件管理器并定位到 rules/ 文件夹 (Windows: Explorer, macOS: Finder)
#[tauri::command]
pub fn open_rules_folder_command(app: AppHandle) -> Result<(), String> {
    let dir = if let Some(state) =
        app.try_state::<std::sync::Mutex<crate::cleaner::storage::StorageManager>>()
    {
        let storage = state.lock().map_err(|e| e.to_string())?;
        storage.rules_dir().to_path_buf()
    } else {
        crate::cleaner::storage::resolve_rules_dir(&app).map_err(|e| e.to_string())?
    };
    crate::cleaner::storage::open_rules_folder(&app, &dir).map_err(|e| e.to_string())
}

/// 从网络 URL 获取、解析并自动持久化规则到 rules/ 目录
#[tauri::command]
pub fn import_rules_from_url_command(
    app: AppHandle,
    url: String,
) -> Result<Vec<ReplaceRule>, String> {
    let new_rules =
        crate::cleaner::storage::fetch_rules_from_url(&url).map_err(|e| e.to_string())?;

    if let Some(state) =
        app.try_state::<std::sync::Mutex<crate::cleaner::storage::StorageManager>>()
    {
        let storage = state.lock().map_err(|e| e.to_string())?;
        let _ = storage.save_rules(&new_rules).map_err(|e| e.to_string())?;
        storage.load_rules().map_err(|e| e.to_string())
    } else {
        Ok(new_rules)
    }
}

/// 在前端测试输入小样上快速试运行规则
#[tauri::command]
pub fn test_rules_command(rules: Vec<ReplaceRule>, sample_text: String) -> Result<String, String> {
    let engine = CleaningEngine::new(&rules).map_err(|e| e.to_string())?;
    engine
        .clean_text_block(&sample_text)
        .map_err(|e| e.to_string())
}

fn process_single_file(
    engine: &CleaningEngine,
    input_path: &Path,
    target_path: &Path,
) -> Result<(String, CleaningSummary, Vec<DiffRecord>), String> {
    let (content, detected_encoding) = encoding::read_novel_file(input_path)
        .map_err(|e| format!("读取编码失败: {}", e))?;
    let (cleaned_text, summary, diffs) = engine
        .clean_novel_multithreaded(&content)
        .map_err(|e| format!("清洗执行失败: {}", e))?;
    encoding::write_novel_file(target_path, &cleaned_text)
        .map_err(|e| format!("写入输出文件失败: {}", e))?;
    Ok((detected_encoding.to_string(), summary, diffs))
}

/// 执行多文件批量多线程清洗任务（基于 Rayon 工业级工作窃取线程池进行多核并发）
#[tauri::command]
pub async fn clean_batch_command(
    app: AppHandle,
    files: Vec<String>,
    rules: Vec<ReplaceRule>,
    overwrite: bool,
    max_threads: Option<usize>,
) -> Result<Vec<CleaningResponse>, String> {
    use rayon::prelude::*;

    ABORT_FLAG.store(false, Ordering::SeqCst);

    if files.is_empty() {
        return Err("未指定待清洗的文件列表".into());
    }

    let engine = CleaningEngine::new(&rules).map_err(|e| e.to_string())?;
    let total = files.len();

    let _ = app.emit(
        "clean_log",
        LogPayload {
            timestamp: get_now_timestamp(),
            level: "INFO".into(),
            message: format!("开始执行批量清洗任务，队列中共有 {} 个文件...", total),
        },
    );
    let _ = app.emit(
        "clean_log",
        LogPayload {
            timestamp: get_now_timestamp(),
            level: "DEBUG".into(),
            message: format!("清洗引擎初始化完成，当前加载并编译 {} 条有效规则", engine.rules_count()),
        },
    );

    // 动态构建或使用用户指定的 Rayon 线程池配置
    let pool = match max_threads {
        Some(threads) if threads > 0 => rayon::ThreadPoolBuilder::new()
            .num_threads(threads)
            .build()
            .ok(),
        _ => None,
    };

    let execute_parallel = || {
        files
            .into_par_iter()
            .enumerate()
            .filter_map(|(idx, file_path_str)| {
                if ABORT_FLAG.load(Ordering::Relaxed) {
                    return None;
                }

                let input_path = PathBuf::from(&file_path_str);
                let file_name = input_path
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("novel.txt")
                    .to_string();

                let output_path = match generate_default_output_path(&input_path) {
                    Ok(p) => p,
                    Err(e) => {
                        let _ = app.emit(
                            "clean_log",
                            LogPayload {
                                timestamp: get_now_timestamp(),
                                level: "ERROR".into(),
                                message: format!("{} 无法生成输出路径: {}", file_name, e),
                            },
                        );
                        let _ = app.emit(
                            "batch_file_progress",
                            BatchFileProgress {
                                index: idx,
                                total,
                                file_path: file_path_str,
                                file_name,
                                status: "error".into(),
                                error_msg: Some(e.to_string()),
                                summary: None,
                            },
                        );
                        return None;
                    }
                };

                let target_path = if overwrite {
                    input_path.clone()
                } else {
                    output_path
                };

                let _ = app.emit(
                    "batch_file_progress",
                    BatchFileProgress {
                        index: idx,
                        total,
                        file_path: file_path_str.clone(),
                        file_name: file_name.clone(),
                        status: "cleaning".into(),
                        error_msg: None,
                        summary: None,
                    },
                );

                let _ = app.emit(
                    "clean_log",
                    LogPayload {
                        timestamp: get_now_timestamp(),
                        level: "INFO".into(),
                        message: format!("正在读取并清洗 [{}/{}]：{}", idx + 1, total, file_name),
                    },
                );

                match process_single_file(&engine, &input_path, &target_path) {
                    Ok((detected_encoding, summary, diffs)) => {
                        let _ = app.emit(
                            "clean_log",
                            LogPayload {
                                timestamp: get_now_timestamp(),
                                level: "SUCCESS".into(),
                                message: format!(
                                    "{} 完成清洗：修改 {} 处，删减 {} 字符，耗时 {}ms",
                                    file_name,
                                    summary.modified_lines,
                                    summary.removed_chars,
                                    summary.elapsed_ms
                                ),
                            },
                        );
                        let _ = app.emit(
                            "batch_file_progress",
                            BatchFileProgress {
                                index: idx,
                                total,
                                file_path: file_path_str.clone(),
                                file_name: file_name.clone(),
                                status: "completed".into(),
                                error_msg: None,
                                summary: Some(summary.clone()),
                            },
                        );
                        Some((
                            idx,
                            CleaningResponse {
                                input_path: file_path_str,
                                output_path: target_path.to_string_lossy().to_string(),
                                detected_encoding,
                                summary,
                                diffs,
                            },
                        ))
                    }
                    Err(err_msg) => {
                        let _ = app.emit(
                            "clean_log",
                            LogPayload {
                                timestamp: get_now_timestamp(),
                                level: "ERROR".into(),
                                message: format!("{} {}", file_name, err_msg),
                            },
                        );
                        let _ = app.emit(
                            "batch_file_progress",
                            BatchFileProgress {
                                index: idx,
                                total,
                                file_path: file_path_str.clone(),
                                file_name: file_name.clone(),
                                status: "error".into(),
                                error_msg: Some(err_msg),
                                summary: None,
                            },
                        );
                        None
                    }
                }
            })
            .collect::<Vec<(usize, CleaningResponse)>>()
    };

    let mut indexed_responses = if let Some(ref p) = pool {
        p.install(execute_parallel)
    } else {
        execute_parallel()
    };

    if ABORT_FLAG.load(Ordering::SeqCst) {
        let _ = app.emit(
            "clean_log",
            LogPayload {
                timestamp: get_now_timestamp(),
                level: "WARN".into(),
                message: "批量清洗任务已被用户手动终止。".into(),
            },
        );
    }

    indexed_responses.sort_by_key(|(idx, _)| *idx);
    let responses: Vec<CleaningResponse> = indexed_responses.into_iter().map(|(_, r)| r).collect();

    let _ = app.emit(
        "clean_log",
        LogPayload {
            timestamp: get_now_timestamp(),
            level: "SUCCESS".into(),
            message: format!(
                "批量任务处理完毕，成功完成 {} 个文件的清洗。",
                responses.len()
            ),
        },
    );

    Ok(responses)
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
