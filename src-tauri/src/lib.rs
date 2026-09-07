pub mod cleaner;
pub mod commands;
pub mod encoding;
pub mod error;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::parse_rules_command,
            commands::test_rules_command,
            commands::clean_file_command,
        ])
        .run(tauri::generate_context!())
        .expect("运行 NovelMikuer 桌面应用时发生异常");
}
