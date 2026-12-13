# Contributing to Space

Thank you for your interest in contributing to **Space**!

## Development Setup

1. Ensure you have **Rust** (stable) and **Node.js 22+** installed.
2. Copy `.env.example` to `.env` and add your Telegram credentials from [my.telegram.org](https://my.telegram.org).
3. Install frontend dependencies and build:
   ```bash
   cd frontend
   npm ci
   npm run build
   cd ..
   ```

## Checks Before Opening a Pull Request

Run the same checks executed by [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

```bash
# Frontend lint and build
cd frontend
npm run lint
npm run build
cd ..

# Rust tests (desktop + headless server features)
cargo test
cargo test --no-default-features
```

## Guidelines

- Keep desktop (`tauri`) and headless (`--no-default-features`) feature gates compiling cleanly.
- Never commit `.env`, `*.session*`, `*.sqlite*`, or compiled binaries.
- Preserve compatibility with existing `FLYTE_METADATA_V1` Saved Messages snapshots unless a migration path is provided.
- Update [README.md](README.md) or [CHANGELOG.md](CHANGELOG.md) when adding environment variables, endpoints, or user-facing features.
