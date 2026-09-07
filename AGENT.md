# AGENT.md

## 项目概览
- **项目**：桌面端网络小说文本清洗与脱敏工具，支持加载开源阅读 3.0 (Legado) 替换净化规则。
- **技术栈**：Rust + Tauri v2 + TypeScript + Vite。
- **运行时**：Rust 1.75+ 原生环境，嵌入式 QuickJS（rquickjs），Node 18+ 或 Bun（前端开发与构建）。
- **包管理器**：`cargo`（后端），`bun`（前端）。
- **关键目录**：`src-tauri/`（Rust 清洗引擎、IPC、文件编解码），`src/`（前端 UI 与交互面板）。

## 设置命令
- **安装依赖**：`bun install`
- **启动开发服务器**：`bun run tauri dev`
- **构建**：`bun run tauri build`
- **节省token**：`rtk`
## 测试命令
- **运行全部测试**：`cargo test --manifest-path src-tauri/Cargo.toml`
- **运行聚焦测试**：`cargo test --manifest-path src-tauri/Cargo.toml <test_name> -- --nocapture`
- **运行 lint/typecheck**：`cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings && cargo fmt --manifest-path src-tauri/Cargo.toml -- --check && bun run typecheck && bun run lint`
- **已知测试限制**：`rquickjs` 单测依赖本地 C/C++ 构建工具链（MSVC 或 GCC）；涉及 Rayon 多线程的测试需避免共享同一个 QuickJS Context。

## 项目结构
- `src-tauri/src/main.rs`：Tauri 应用程序入口、插件注册与 IPC 命令分发。
- `src-tauri/src/commands/`：前端可调用的 Tauri IPC 命令，仅接收文件路径与规则配置。
- `src-tauri/src/cleaner/engine.rs`：基于 Rayon 的多文件与多章节并行清洗管线。
- `src-tauri/src/cleaner/rules.rs`：阅读 3.0 `ReplaceRule` JSON 数据结构定义与 serde 反序列化。
- `src-tauri/src/cleaner/regex_matcher.rs`：基于 `fancy-regex` 的 PCRE/Java 兼容正则清洗执行器。
- `src-tauri/src/cleaner/js_runtime.rs`：基于 `rquickjs` 的沙箱化 JS 脚本执行上下文与超时控制。
- `src-tauri/src/encoding/`：基于 `chardetng` 编码检测与 `encoding_rs` 转码为 UTF-8 的 I/O 流。
- `src-tauri/src/error.rs`：基于 `thiserror` 定义的强类型错误枚举。
- `src/`：前端用户界面（规则管理、文件选择与进度看板）。

## 代码风格
- **IPC 传输约定**：大文本（>1MB）必须由 Rust 后端直接读写文件流，IPC 仅允许传递文件绝对路径与配置对象；任务进度必须通过 `app.emit("progress", ...)` 异步广播。
- **Rust 错误处理**：禁止在生产路径对 `Result` 或 `Option` 使用 `unwrap()` 或 `expect()`；所有 IPC 命令返回 `Result<T, AppError>`。
- **JS 引擎隔离**：`rquickjs::Context` 严禁跨线程传递；Rayon 内部每个并行任务必须独立实例化 Context。
- **正则预编译**：批量执行前必须在初始化阶段完成 `fancy_regex::Regex::new()`，严禁在遍历文本行内重复编译。

## Git 工作流
- **分支命名**：`feat/<name>`、`fix/<name>`、`refactor/<name>`。
- **提交策略**：遵循 Conventional Commits（`feat:`、`fix:`、`perf:`、`refactor:`、`test:`、`chore:`），保持原子提交，严禁在单一 commit 中混入无关的格式重排。
- **PR 摘要格式**：
  - **变更意图**：1-2 句话阐述为什么改动。
  - **影响模块**：列出受影响的模块（如 `cleaner::js_runtime`）。
  - **验证依据**：附带新增或通过的测试名称与命令。
- **必需检查**：`cargo test` 全绿、`cargo clippy` 零警告、`cargo fmt` 无变动、前端 `typecheck` 通过。

## 边界
- **不要编辑**：`src-tauri/Cargo.lock`、`pnpm-lock.yaml`（除非显式增加/更新依赖）；自动生成的文件（如 `dist/`、`src-tauri/target/`）。
- **修改前先询问**：修改阅读 3.0 规则 JSON Schema 定义；升级或引入新的外部 Crate/NPM 包；调整 `rquickjs` 的沙箱白名单。
- **永远不要提交**：未通过静态检查的代码；本地测试小说文本（`*.txt`、`*.epub`）；调试生成的日志或中间 dump 文件。

## 安全说明
- **文件覆写防护**：默认输出为 `[源文件名]_cleaned.txt`，禁止就地覆写（In-place overwrite），除非命令接收到显式确认标志。
- **JS 沙箱隔离**：`rquickjs` 运行上下文必须禁用系统 API（禁止暴露 OS、网络、文件 I/O 绑定），并设置单章执行超时（2000ms），防御恶意死循环脚本。
- **正则拒绝服务（ReDoS）防护**：捕获 `fancy-regex` 编译异常与执行回溯超限，防止恶意或低效正则冻结工作线程。

## 完成定义
- **测试已运行**：已执行 `cargo test` 且全部通过，新增清洗功能或逻辑必须包含对应单测。
- **Lint/typecheck 已运行**：已执行 `cargo clippy -- -D warnings` 与 `pnpm typecheck`，退出码为 0。
- **摘要已准备**：PR/变更记录中已写明变动范围、架构影响及性能评估。
- **以下内容需要人工评审**：对阅读 3.0 规则语法的兼容性变更；涉及多线程或原生沙箱生命周期的改动；任何涉及文件破坏性写入的操作逻辑。