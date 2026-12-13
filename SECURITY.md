# Security Policy

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report them privately via **GitHub Security Advisories** (`Security -> Advisories -> Report a vulnerability` on the repository) and include:

- Affected component (Axum server, Tauri desktop shell, VFS/SQLite layer, MTProto client, or frontend/Capacitor app)
- Steps to reproduce or proof of concept
- Potential impact (e.g., session exposure, path traversal, auth bypass)

## Operational Security for Self-Hosters

- **Protect `DATA_DIR` & `.session` files**: Your Telegram MTProto `.session` file provides authenticated access to your Telegram account. Keep `DATA_DIR` private with strict filesystem permissions and never commit `.session` or `.env` files.
- **Use Your Own API Keys**: Obtain your own `TELEGRAM_API_ID` and `TELEGRAM_API_HASH` from [my.telegram.org](https://my.telegram.org) and keep them in `.env` or GitHub Actions Secrets.
- **Enforce HTTPS**: When hosting the backend remotely for Web or Mobile clients, always serve it behind TLS/HTTPS (configured automatically when `FLYTE_DOMAIN` is set in Caddy).
