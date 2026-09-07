# NovelMikuer

桌面端网络小说文本高精度清洗与脱敏工具，深度兼容「开源阅读 3.0 (Legado)」替换净化规则。

## 技术特性

- **跨语言高性能架构**：基于 Rust + Tauri v2 开发，包体小巧，内存占用极低。
- **开源阅读 3.0 原生兼容**：无缝解析与执行 Legado 净化 JSON 规则（支持普通正则、零宽断言与 `@js:` / `<js>` 脚本块）。
- **嵌入式 JS 沙箱**：后端内置 QuickJS 引擎（`rquickjs`），多核线程安全隔离，内置内存与单任务超时熔断防护。
- **全兼容中文编码识别**：集成 Mozilla `chardetng` 与 `encoding_rs`，自动精准识别 GBK、GB2312、GB18030 及各类 UTF-8/UTF-16 文本。
- **多核并行加速**：基于 `rayon` 的多线程并行清洗流水线，百万字长篇秒级净化。

## 开发与构建

### 运行环境
- Rust 1.75+ (MSVC 工具链)
- Node.js 18+ 与 pnpm 8+

### 快速开始

```bash
# 1. 安装前端依赖
pnpm install

# 2. 启动本地桌面开发环境
pnpm tauri dev

# 3. 运行全量单元与集成测试
cargo test --manifest-path src-tauri/Cargo.toml

# 4. 构建发布安装包
pnpm tauri build
```

## 项目结构

```text
NovelMikuer/
├── src-tauri/                     # Rust 后端核心
│   ├── src/
│   │   ├── main.rs                # Tauri 桌面启动入口
│   │   ├── commands/              # Tauri IPC 暴露的系统级命令
│   │   ├── cleaner/               # 多核并行清洗流水线与 QuickJS 沙箱
│   │   ├── encoding/              # chardetng 自动转码
│   │   └── error.rs               # 强类型错误定义 (thiserror)
│   └── tauri.conf.json
├── src/                           # 前端用户界面 (React + TypeScript + Vite)
│   ├── components/                # 规则管理、清洗调度与差异比对看板
│   └── App.tsx
├── legado_clean.js                # 开源阅读 3.0 纯 JS 清洗脚本
├── legado_replace_rule.json       # 开源阅读 3.0 替换净化一键导入规则
├── legacy_backup.zip              # 原 Python 原型及历史制品归档压缩包
├── AGENT.md                       # AI Coding Agent 架构与准则规范
└── package.json
```

## 许可

[MIT License](LICENSE)
