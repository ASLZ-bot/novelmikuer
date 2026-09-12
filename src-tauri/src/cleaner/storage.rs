use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_opener::OpenerExt;

use crate::cleaner::rules::{parse_rules, ReplaceRule};
use crate::error::{AppError, AppResult};

const DEFAULT_RULE_JSON: &str = include_str!("../../../rules/legado_replace_rule.json");

/// 获取跨平台规则存储目录 (rules/)
/// 优先级：
/// 1. 当前工作目录下的 rules/ (开发环境或便携式运行环境)
/// 2. 可执行文件同级目录下的 rules/
/// 3. 系统标准应用配置目录 (Windows: %APPDATA%/NovelMikuer/rules, macOS: ~/Library/Application Support/NovelMikuer/rules)
pub fn resolve_rules_dir(app: &AppHandle) -> AppResult<PathBuf> {
    // 1. 如果当前工作目录为 src-tauri（开发或单测环境），优先检查项目根目录的 rules/
    let cwd = std::env::current_dir().unwrap_or_default();
    if cwd.file_name().is_some_and(|n| n == "src-tauri") {
        let parent_rules = cwd.parent().unwrap_or(&cwd).join("rules");
        if parent_rules.is_dir() {
            return Ok(parent_rules);
        }
    }

    // 2. 尝试当前工作目录或便携模式同级 rules/
    let local_rules = PathBuf::from("rules");
    if local_rules.is_dir() {
        return Ok(local_rules);
    }

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let exe_rules = exe_dir.join("rules");
            if exe_rules.is_dir() {
                return Ok(exe_rules);
            }
        }
    }

    // 3. 尝试在当前工作目录创建 rules/
    if fs::create_dir_all(&local_rules).is_ok() {
        return Ok(local_rules);
    }

    // 4. 回退到操作系统标准 AppData 路径
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Io(std::io::Error::new(std::io::ErrorKind::NotFound, e)))?;
    let fallback_rules = app_data.join("rules");
    fs::create_dir_all(&fallback_rules).map_err(AppError::Io)?;

    Ok(fallback_rules)
}

/// 确保目录内至少存在默认规则文件
pub fn ensure_default_rule_exists(dir: &Path) -> AppResult<()> {
    let default_file = dir.join("legado_replace_rule.json");
    if !default_file.exists() {
        // 如果整个目录没有任何 .json，写入默认规则
        let has_any_json = fs::read_dir(dir)
            .map_err(AppError::Io)?
            .filter_map(|e| e.ok())
            .any(|e| e.path().extension().is_some_and(|ext| ext == "json"));

        if !has_any_json {
            fs::write(&default_file, DEFAULT_RULE_JSON).map_err(AppError::Io)?;
        }
    }
    Ok(())
}

/// 扫描指定目录下的全部 *.json 规则并合并、排序
pub fn load_all_rules(dir: &Path) -> AppResult<Vec<ReplaceRule>> {
    ensure_default_rule_exists(dir)?;

    let mut rules = Vec::new();
    let entries = fs::read_dir(dir).map_err(AppError::Io)?;

    let mut json_paths = Vec::new();
    for entry in entries.filter_map(|e| e.ok()) {
        let path = entry.path();
        if path.is_file() && path.extension().is_some_and(|ext| ext == "json") {
            json_paths.push(path);
        }
    }

    // 稳定排序文件名
    json_paths.sort();

    for path in json_paths {
        if let Ok(content) = fs::read_to_string(&path) {
            if let Ok(parsed) = parse_rules(&content) {
                for r in parsed {
                    if r.is_valid() {
                        rules.push(r);
                    }
                }
            }
        }
    }

    // 按 order 升序排序（数字越小越先执行，未指定排末尾）
    rules.sort_by_key(|r| r.order.unwrap_or(i32::MAX));
    Ok(rules)
}

/// 将新导入的规则持久化到 rules/ 目录中
pub fn save_imported_rules(dir: &Path, new_rules: &[ReplaceRule]) -> AppResult<PathBuf> {
    if new_rules.is_empty() {
        return Err(AppError::InvalidInput("无有效规则可存入".into()));
    }

    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();

    let safe_name: String = if new_rules.len() == 1 {
        let raw_name = &new_rules[0].name;
        raw_name
            .chars()
            .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
            .take(20)
            .collect()
    } else {
        format!("batch_{}", new_rules.len())
    };

    let filename = if safe_name.is_empty() {
        format!("rules_{}.json", timestamp)
    } else {
        format!("rules_{}_{}.json", timestamp, safe_name)
    };

    let target_path = dir.join(filename);
    let json_content =
        serde_json::to_string_pretty(new_rules).map_err(|e| AppError::RuleParse(e.to_string()))?;

    fs::write(&target_path, json_content).map_err(AppError::Io)?;
    Ok(target_path)
}

/// 打开规则目录 (Windows Explorer / macOS Finder)
pub fn open_rules_folder(app: &AppHandle, dir: &Path) -> AppResult<()> {
    let path_str = dir.to_string_lossy().to_string();
    app.opener()
        .open_path(path_str, None::<&str>)
        .map_err(|e| AppError::Io(std::io::Error::other(e.to_string())))
}

/// 规则监听与热重载管理器状态包装
pub struct StorageManager {
    pub rules_dir: PathBuf,
    pub last_rules_hash: Arc<Mutex<u64>>,
    // 保持 watcher 生命周期不被 drop
    _debouncer: Option<notify_debouncer_mini::Debouncer<notify::RecommendedWatcher>>,
}

impl StorageManager {
    pub fn new(app: &AppHandle) -> AppResult<Self> {
        let rules_dir = resolve_rules_dir(app)?;
        ensure_default_rule_exists(&rules_dir)?;

        let initial_rules = load_all_rules(&rules_dir)?;
        let initial_hash = calculate_rules_hash(&initial_rules);
        let last_rules_hash = Arc::new(Mutex::new(initial_hash));

        let app_handle = app.clone();
        let watch_dir = rules_dir.clone();
        let hash_clone = Arc::clone(&last_rules_hash);

        // 使用 notify_debouncer_mini: 250ms 防抖，内核级异步唤醒
        let debouncer_res = notify_debouncer_mini::new_debouncer(
            Duration::from_millis(250),
            move |res: notify_debouncer_mini::DebounceEventResult| {
                if let Ok(events) = res {
                    let has_json_event = events.iter().any(|ev| {
                        ev.path
                            .extension()
                            .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
                    });

                    if has_json_event {
                        if let Ok(updated_rules) = load_all_rules(&watch_dir) {
                            let new_hash = calculate_rules_hash(&updated_rules);
                            let mut last_hash = hash_clone.lock().unwrap();
                            if *last_hash != new_hash {
                                *last_hash = new_hash;
                                let _ = app_handle.emit("rules_updated", &updated_rules);
                            }
                        }
                    }
                }
            },
        );

        let mut debouncer_opt = None;
        if let Ok(mut debouncer) = debouncer_res {
            if debouncer
                .watcher()
                .watch(&rules_dir, notify::RecursiveMode::NonRecursive)
                .is_ok()
            {
                debouncer_opt = Some(debouncer);
            }
        }

        Ok(Self {
            rules_dir,
            last_rules_hash,
            _debouncer: debouncer_opt,
        })
    }

    pub fn rules_dir(&self) -> &Path {
        &self.rules_dir
    }

    pub fn load_rules(&self) -> AppResult<Vec<ReplaceRule>> {
        load_all_rules(&self.rules_dir)
    }

    pub fn save_rules(&self, new_rules: &[ReplaceRule]) -> AppResult<PathBuf> {
        let path = save_imported_rules(&self.rules_dir, new_rules)?;
        // 预先更新当前 hash，防止自身写入触发 watcher 时重复推送
        if let Ok(all_rules) = load_all_rules(&self.rules_dir) {
            let new_hash = calculate_rules_hash(&all_rules);
            let mut last_hash = self.last_rules_hash.lock().unwrap();
            *last_hash = new_hash;
        }
        Ok(path)
    }
}

pub fn calculate_rules_hash(rules: &[ReplaceRule]) -> u64 {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};
    let mut hasher = DefaultHasher::new();
    for r in rules {
        r.id.hash(&mut hasher);
        r.name.hash(&mut hasher);
        r.pattern.hash(&mut hasher);
        r.replacement.hash(&mut hasher);
        r.is_enabled.hash(&mut hasher);
        r.is_regex.hash(&mut hasher);
        r.order.hash(&mut hasher);
    }
    hasher.finish()
}

/// 将可能包含中文字符或 GitHub Web 页面地址的原始 URL 规范化为合法的 RFC 3986 ASCII Raw URI
pub fn normalize_url(raw_url: &str) -> String {
    let clean = raw_url
        .trim()
        .trim_matches(|c: char| c.is_whitespace() || c == '"' || c == '\'');

    // 智能转换：若用户复制的是 GitHub Web 浏览地址 (github.com/.../blob/...)，自动转为 raw 直链
    let clean_str = if clean.contains("github.com/") && clean.contains("/blob/") {
        clean
            .replace("github.com/", "raw.githubusercontent.com/")
            .replace("/blob/", "/")
    } else {
        clean.to_string()
    };

    let mut normalized = String::with_capacity(clean_str.len() * 2);
    for c in clean_str.chars() {
        if c.is_ascii() && c != ' ' {
            normalized.push(c);
        } else {
            let mut buf = [0u8; 4];
            let bytes = c.encode_utf8(&mut buf).as_bytes();
            for b in bytes {
                use std::fmt::Write;
                let _ = write!(normalized, "%{:02X}", b);
            }
        }
    }
    normalized
}

/// 从网络 URL 获取并解析规则 JSON
pub fn fetch_rules_from_url(url: &str) -> AppResult<Vec<ReplaceRule>> {
    let normalized = normalize_url(url);
    if !normalized.starts_with("http://") && !normalized.starts_with("https://") {
        return Err(AppError::InvalidInput(
            "请输入有效的 http:// 或 https:// 规则链接".into(),
        ));
    }

    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(20)))
        .build()
        .new_agent();

    let mut resp = agent
        .get(&normalized)
        .header("User-Agent", "NovelMikuer/0.1.0")
        .call()
        .map_err(|e| AppError::Io(std::io::Error::other(format!("网络请求失败: {}", e))))?;

    let body_str = resp
        .body_mut()
        .read_to_string()
        .map_err(|e| AppError::Io(std::io::Error::other(format!("读取远程响应失败: {}", e))))?;

    let rules = parse_rules(&body_str)?;
    let valid_rules: Vec<ReplaceRule> = rules.into_iter().filter(|r| r.is_valid()).collect();
    if valid_rules.is_empty() {
        return Err(AppError::RuleParse("远程链接中未识别到有效的规则".into()));
    }

    Ok(valid_rules)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_url() {
        let gh_web = "https://github.com/Luoyacheng/yuedu/blob/main/rules/jh.json";
        assert_eq!(
            normalize_url(gh_web),
            "https://raw.githubusercontent.com/Luoyacheng/yuedu/main/rules/jh.json"
        );

        let chinese = "https://example.com/规则/测试.json";
        let norm = normalize_url(chinese);
        assert!(norm.contains("%E8%A7%84%E5%88%99"));
        assert!(!norm.contains("规则"));
    }

    #[test]
    #[ignore = "requires internet access"]
    fn test_fetch_rules_from_url() {
        let agent = ureq::Agent::config_builder()
            .timeout_global(Some(std::time::Duration::from_secs(15)))
            .build()
            .new_agent();
        let mut resp = agent
            .get("https://raw.githubusercontent.com/Luoyacheng/yuedu/refs/heads/main/%E8%A7%84%E5%88%99/%E5%87%80%E5%8C%96%E8%A7%84%E5%88%99/jh.json")
            .call()
            .expect("网络请求失败");
        let body_str = resp.body_mut().read_to_string().expect("读取响应文本失败");
        assert!(body_str.contains("修正错字"));
        let parsed = parse_rules(&body_str).expect("解析规则失败");
        assert!(!parsed.is_empty());
    }

    #[test]
    #[ignore = "requires internet access"]
    fn test_normalize_and_fetch_raw_chinese_url() {
        let raw = "https://raw.githubusercontent.com/Luoyacheng/yuedu/refs/heads/main/规则/净化规则/jh.json";
        let rules = fetch_rules_from_url(raw).expect("解析未编码中文 URL 规则失败");
        assert!(!rules.is_empty());
    }
}

