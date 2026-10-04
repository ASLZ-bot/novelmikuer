# AGENT

## 门禁与工具
- `cargo` 与 `git` 必须前缀 `rtk`（如 `rtk cargo ...`）。
- 验收命令（快速失败顺序）：
  ```bash
  rtk cargo fmt --manifest-path src-tauri/Cargo.toml -- --check && bun run typecheck && rtk cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings && rtk cargo test --manifest-path src-tauri/Cargo.toml
  ```

## 架构红线
- **IPC 零大文本**：严禁在 IPC 中传输小说全文，只传路径/参数；进度与日志走事件。
- **保护源文件**：未显式指定覆写参数严禁改写原文件。
