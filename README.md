<div align="center">

<img src="src/assets/logo.png" width="96" height="96" alt="NovelMikuer Logo" />

# NovelMikuer

[English](README.md) | [简体中文](README_zh.md)

</div>

A local desktop tool for batch replacing and cleaning novel text, compatible with open-source Legado replacement and cleaning rules.

## Features

- **Rule Replacement**: Supports plain text, regular expressions, and JavaScript script rules.
- **Scope & Execution Order**: Runs rules in configured order, supports scoping rules to specific book or file names, and includes per-rule execution timeout protection.
- **Rule Management**: Imports rules from clipboard, network URLs, or local files, with built-in instant trial testing.

## Development & Build

### Prerequisites
- Bun or Node.js
- Rust
- Tauri v2 system dependencies

### Common Commands

```bash
# Install dependencies
bun install

# Start development environment
bun run tauri dev

# Run tests and type checking
cargo test --manifest-path src-tauri/Cargo.toml
bun run typecheck

# Build application package
bun run tauri build
```

## License

This project is licensed under the [MIT](LICENSE) License.
