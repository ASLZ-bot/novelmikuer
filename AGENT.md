## 项目与技术栈

* **定位**：兼容 Legado 3.0 规则的小说文本清洗桌面工具。
* **架构**：Tauri v2 + Rust (Rayon, fancy-regex, rquickjs, chardetng, encoding_rs) + React 18 / TS / Vite + Fluent UI v9(@fluentui/react-components)。
* **工具链**：`cargo`（后端/测试）、`bun`（前端/打包）。**执行 `cargo` 与 `git` 命令必须前缀 `rtk`（节约终端 Token）**。

## 常用命令与门禁 (DoD)

* **开发**：`bun run tauri dev`
* **打包**：`bun run tauri build --no-bundle`
* **提交流水线全检**：
```bash
rtk cargo test --manifest-path src-tauri/Cargo.toml && rtk cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings && cargo fmt --manifest-path src-tauri/Cargo.toml -- --check && bun run typecheck

```

## Common Code Quality
New code should stay direct and readable. Prefer early returns, clear branches, and well-named local variables to deep nesting or layered control flow.
Minimize nested function definitions. Use them only when required by a callback API or when keeping the closure local is clearly simpler than adding another symbol.
Avoid adding package-level or module-level helper functions that have only one caller and do not express a stable business concept. Inline that logic at the call site instead.
A separate function is appropriate when it represents reusable behavior, a required interface/framework callback, an exported API, a test fixture, or complex business logic that deserves direct tests.
If a single-use helper is kept, its name must describe a durable domain concept rather than a mechanical step extracted only to shorten the caller.

## 核心架构与编码约束

* **IPC 传输**：严禁跨 IPC 传递 >1MB 文本；仅接收文件路径与配置；进度统一通过 `app.emit("progress", ...)` 广播。
* **错误处理**：禁止在生产代码使用未做防御的 `unwrap()` 或 `expect()`；所有命令统一返回 `Result<T, AppError>`。
* **清洗引擎**：
* `fancy_regex::Regex` 必须预编译，严禁在遍历循环内重复构建。
* `rquickjs::Context` 严禁跨线程共享（每个 Rayon 线程独立持有实例）；禁用系统/网络 API；硬性设定 2000ms 超时。


* **文件安全**：默认写入路径必须为 `[原路径]_cleaned.txt`，未指定 `overwrite: true` 严禁覆写源文件。

## 行为红线与 Git 规范

* **禁止触碰与提交**：锁文件（`Cargo.lock`、`bun.lock`，除非显式改动依赖）、构建物（`dist/`、`target/`）、测试文本（`*.txt`）、编译产物（`*.exe`）。
* **修改前需确认**：变更 Legado 规则 JSON Schema、引入新依赖、调整 QuickJS 沙箱白名单。
* **Git**：分支采用 `feat/<name>` / `fix/<name>`；Commit 严格遵循 Conventional Commits（`feat:`, `fix:`, `perf:` 等）；提交前必须全检零警告。
* **日常调整优先进行热重载，仅通过 bun run typecheck 校验或依赖 Vite HMR；仅在用户明确要求交付打包产物时才编译可执行文件，执行 cargo build --release

