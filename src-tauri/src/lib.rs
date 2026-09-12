pub mod cleaner;
pub mod commands;
pub mod encoding;
pub mod error;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let storage = cleaner::storage::StorageManager::new(app.handle())?;
            app.manage(std::sync::Mutex::new(storage));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::read_clipboard_text_command,
            commands::parse_rules_command,
            commands::import_rules_from_files_command,
            commands::get_stored_rules_command,
            commands::open_rules_folder_command,
            commands::import_rules_from_url_command,
            commands::test_rules_command,
            commands::resolve_paths_command,
            commands::abort_cleaning_command,
            commands::clean_batch_command,
        ])
        .run(tauri::generate_context!())
        .expect("运行 NovelMikuer 桌面应用时发生异常");
}
