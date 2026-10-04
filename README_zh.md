<div align="center">

<img src="src/assets/logo.png" width="96" height="96" alt="NovelMikuer Logo" />

# NovelMikuer

[English](README.md) | [简体中文](README_zh.md)

</div>

用于批量替换小说文本的本地桌面工具，兼容开源阅读 3.0 (Legado) 替换净化规则。

## 功能特性

- **规则替换**：支持纯文本、正则表达式及 JavaScript 脚本规则。
- **作用域与顺序**：支持按规则顺序执行，可限定生效书名或文件名，具备单条规则超时保护。
- **规则管理**：支持从剪贴板、网络链接或本地文件导入规则，提供即时试运行。

## 开发与构建

### 运行环境
- Bun 或 Node.js
- Rust
- Tauri v2 系统依赖

### 常用命令

```bash
# 安装依赖
bun install

# 启动开发环境
bun run tauri dev

# 运行测试与类型检查
cargo test --manifest-path src-tauri/Cargo.toml
bun run typecheck

# 打包构建
bun run tauri build
```

## 许可证

本项目采用 [MIT](LICENSE) 许可证。
