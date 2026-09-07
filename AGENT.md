# AGENT.md

> **维护准则（必须严格遵守）**：
> 严控文档膨胀。向本文件新增或修改任何条目时，必须自检：**“该条目是否真的不可或缺？是否能直接改变 Agent 的具体编码或操作行为？”** 若属于常识、泛泛而谈、代码实现片段或无法改变 Agent 行为的描述，**严禁写入**。

## 项目概览
- **定位**：桌面端小说文本高精度清洗工具，兼容「开源阅读 3.0 (Legado)」替换净化规则。
- **技术栈**：Rust (fancy-regex, rquickjs, rayon, chardetng, encoding_rs) + Tauri v2 + React/TS/Vite。
- **工具链**：`cargo`（后端构建与单测），`bun`（前端依赖、脚本与打包）。

## 命令速查
- **安装依赖**：`bun install`
- **开发热重载**：`bun run tauri dev`
- **脱机打包单文件**：`bun run tauri build --no-bundle`
- **运行测试**：`rtk cargo test --manifest-path src-tauri/Cargo.toml`
- **质量全检**：`rtk cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings && cargo fmt --manifest-path src-tauri/Cargo.toml -- --check && bun run typecheck`
- **Token 节省规则**：执行 cargo、git 等命令时，一律前缀 `rtk`（系统已预装，可压缩 90%+ 冗余终端输出）。

## 关键架构与目录
- `src-tauri/src/main.rs`：Tauri 应用程序入口。
- `src-tauri/src/commands/`：IPC 暴露命令（仅接收文件路径，大文件由 Rust 端直接读写流）。
- `src-tauri/src/cleaner/`：Rayon 并行流水线、fancy-regex 正则匹配器、rquickjs 沙箱运行时、Legado 规则反序列化。
- `src-tauri/src/encoding/`：chardetng 编码识别与 encoding_rs 无损转码为 UTF-8。
- `src-tauri/src/error.rs`：基于 thiserror 定义的强类型 AppError。
- `src/`：React 前端（规则管理、文件选择与进度看板、差异比对）。

## 代码风格与核心约定
- **IPC 边界**：禁止跨 IPC 传递 >1MB 文本；前端仅传递文件绝对路径与配置；进度必须通过 `app.emit("progress", ...)` 异步广播。
- **Rust 错误处理**：禁止在生产代码对 `Option` 或 `Result` 使用未经防御的 `unwrap()` 或 `expect()`；所有命令返回 `Result<T, AppError>`。
- **JS 沙箱隔离**：`rquickjs::Context` 严禁跨线程共享（每个 Rayon 工作线程独享独立实例）；禁用所有系统/网络 API；设定 2000ms 超时熔断。
- **正则预编译**：必须在初始化阶段完成 `fancy_regex::Regex::new()`，严禁在遍历行循环内重复编译。

## Git 工作流
- **分支命名**：`feat/<name>`、`fix/<name>`、`refactor/<name>`。
- **提交规范**：严格遵循 Conventional Commits（`feat:`, `fix:`, `perf:`, `refactor:`, `test:`, `chore:`）。
- **提交门禁**：提交前必须通过测试、Clippy、rustfmt 与 TypeScript 类型检查。

## 边界与安全规则
- **不要编辑**：`Cargo.lock`、`bun.lock`（除非显式增删依赖）；`dist/` 与 `target/` 等构建生成物。
- **修改前先询问**：修改阅读 3.0 规则 JSON Schema 定义；引入新的外部 Crate/NPM 依赖；调整 QuickJS 沙箱白名单。
- **文件写入安全**：默认输出路径必须为 `[原路径]_cleaned.txt`，禁止就地覆写源文件，除非传入显式 `overwrite: true`。
- **永远不要提交**：未通过静态检查的代码、测试小说文本（`*.txt`）、调试日志、编译出的二进制（`*.exe`）。

## 完成定义 (Definition of Done)
1. `cargo test` 全部测试通过，新增清洗规则必须附带单测。
2. `cargo clippy --all-targets -- -D warnings` 零警告。
3. `cargo fmt -- --check` 格式校验通过。
4. `bun run typecheck` 零类型错误。