# Space

[![CI](https://github.com/ArmanX-Labs/space/actions/workflows/ci.yml/badge.svg)](https://github.com/ArmanX-Labs/space/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ArmanX-Labs/space)](https://github.com/ArmanX-Labs/space/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Space** (`com.space.app`) is a cross-platform personal cloud storage system powered by Telegram MTProto (`grammers`) and your Telegram **Saved Messages**. It pairs a Rust backend (`axum` + SQLite VFS + optional `tauri` desktop shell) with a Liquid Glass React UI that runs across **macOS, Windows, Linux, Web/PWA, Android, and iOS**.

---

## Key Features

- **Unlimited Telegram Saved Messages Storage**: Files are uploaded directly via MTProto 2.0 to your Telegram Saved Messages. Files up to `1,900 MiB` are stored as a single original Telegram document; files larger than `1,900 MiB` are automatically split into `parts:<id1>,<id2>,...` and streamed back seamlessly as a single file.
- **Resumable Chunked HTTP Uploads**: Web and mobile clients split uploads into `16 MiB` HTTP chunks (`init` -> `chunk` -> `complete` -> `status` / `abort`) to handle large transfers reliably through proxies and mobile connections.
- **Cross-Device Snapshot Sync**: Virtual filesystem metadata (folders, renames, moves, trash, and part references) is persisted locally in SQLite (`libsql-rusqlite`) and synced via versioned `FLYTE_METADATA_V1` snapshots in Saved Messages using Last-Write-Wins (LWW) conflict resolution.
- **Inline Previews & Range Streaming**:
  - **PDF**: Client-side canvas rendering via `pdfjs-dist` across Desktop, Web, Android, and iOS.
  - **Video & Audio**: HTTP `Range` byte-streaming for scrubbing and instant playback.
  - **Images & Text/Code**: Inline lightbox previews and syntax/text inspection.
- **Grid & List Thumbnails**: Automatically generates and caches file thumbnails locally and via `/api/thumbnail/{id}` (desktop IPC `prepare_thumbnail` / `save_thumbnail`) so you can browse visually without downloading full files.
- **Full Trash Lifecycle**: Soft-delete to Trash, restore items to their original paths, permanently delete individual items (removing associated Telegram messages), or empty Trash.
- **Automatic LRU Cache Pruning**: Configurable `CACHE_MAX_GB` disk budget automatically prunes the least-recently-used local cached files while keeping active workspace storage bounded.
- **Unified Native & Headless Targets**:
  - **Desktop App** (`tauri`): macOS (`.dmg` / `.app`), Windows (`.msi` / `.exe`), Linux (`.AppImage` / `.deb`).
  - **Headless Server** (`--no-default-features` / `SERVER_ONLY=1`): Minimal Rust binary without GTK/WebKit dependencies, containerized with Caddy for automatic HTTPS.
  - **Mobile Apps** (`@capacitor/core` 8): Android APK and iOS IPA with configurable backend URL (defaults to `https://space.armanx.online` in Capacitor builds).

---

## Architecture Overview

```text
+-------------------------------------------------------------------+
|                         Frontend Clients                          |
|  React 19 + Vite 8 + Framer Motion + pdfjs-dist                   |
|  - Desktop WebView (Tauri IPC commands)                           |
|  - Web / PWA & Capacitor 8 (Android / iOS) over HTTPS REST API    |
+---------------------------------+---------------------------------+
                                  |
             Tauri IPC            |           HTTPS / REST + Range
          (local mode)            |              (server mode)
                                  v
+-------------------------------------------------------------------+
|                         Rust Core (src/)                          |
|  - Axum HTTP Server (server.rs) / Tauri Shell (desktop.rs)        |
|  - Virtual Filesystem & SQLite Store (vfs/db.rs, filesystem.rs)   |
|  - LWW Metadata Sync Engine (sync/engine.rs)                      |
|  - LRU Disk Cache & Thumbnail Cache                               |
|  - Telegram MTProto Client & Chunk Streamer (provider/telegram.rs)|
+---------------------------------+---------------------------------+
                                  |
                           MTProto 2.0 (TLS)
                                  v
+-------------------------------------------------------------------+
|                     Telegram Saved Messages                       |
|  - File payloads (single documents or multi-part `parts:...`)     |
|  - Synced VFS metadata snapshots (`FLYTE_METADATA_V1`)            |
+-------------------------------------------------------------------+
```

### Repository Structure

```text
.
├── Cargo.toml                  # Rust crate (`mycloud`) with `desktop` vs headless feature flags
├── tauri.conf.json             # Tauri desktop config (`Space`, `com.space.app`)
├── Dockerfile                  # Multi-stage build (Node 22 frontend + Rust headless + Debian slim)
├── docker-compose.yml          # Space server + Caddy reverse proxy stack
├── Caddyfile                   # Automatic HTTPS proxy (`{$FLYTE_DOMAIN::80}` -> `flyte:3000`)
├── src/
│   ├── main.rs                 # Entrypoint: headless server vs Tauri desktop startup
│   ├── config.rs               # Environment/path resolution and MTProto API credential loading
│   ├── server.rs               # Axum REST endpoints, chunked upload, range streaming, thumbnails
│   ├── desktop.rs              # Tauri IPC command handlers
│   ├── provider/telegram.rs    # MTProto auth, Saved Messages peer lookup, upload/download/chunking
│   ├── sync/engine.rs          # LWW snapshot serialization (`FLYTE_METADATA_V1`) and merge
│   └── vfs/
│       ├── node.rs             # File/folder node model & part metadata
│       ├── db.rs               # SQLite persistence (`libsql-rusqlite`)
│       └── filesystem.rs       # High-level VFS operations & trash management
├── frontend/
│   ├── package.json            # React 19, Vite 8, Capacitor 8, pdfjs-dist, oxlint
│   ├── capacitor.config.json   # Capacitor mobile app config (`com.space.app`, `Space`)
│   └── src/
│       ├── App.jsx             # Main Liquid Glass file manager UI
│       ├── Login.jsx           # Phone/OTP/2FA Telegram login + server URL setup
│       ├── api.js              # Unified transport layer (Tauri IPC + REST/Capacitor)
│       ├── PdfPreview.jsx      # Inline PDF.js canvas viewer
│       ├── FileThumbnail.jsx   # Grid/list thumbnail renderer
│       └── thumbnail.js        # Client-side thumbnail generation & caching
├── deploy/
│   ├── macos/README.md         # Mac mini launchd + Cloudflare Tunnel guide
│   └── oracle-vps/README.md    # Oracle Always-Free ARM VPS + Docker + Caddy guide
└── .github/workflows/
    ├── ci.yml                  # Frontend lint/build + Rust desktop & headless tests
    ├── android.yml             # Android APK workflow
    ├── ios.yml                 # Unsigned iOS IPA workflow
    └── release.yml             # Multi-platform release pipeline triggered on `v*` tags
```

---

## How Storage, Chunking & Sync Work

1. **Uploading Files**:
   - **Desktop (`tauri`)**: Reads the local file directly via `upload_physical_file`.
   - **Web & Mobile**: Uploads via `POST /api/upload/init`, `16 MiB` slices to `POST /api/upload/chunk`, then `POST /api/upload/complete`, polling `GET /api/upload/status?jobId=...`.
   - **Telegram Part Splitting**: Files up to `1,900 MiB` become a single Saved Messages document. Files exceeding `1,900 MiB` are split into `1,900 MiB` MTProto parts and indexed in VFS as `parts:<id1>,<id2>,...`. During download or `Range` streaming, the backend transparently maps byte offsets across Telegram parts.
2. **Metadata & Cross-Device Sync**:
   - Your folder tree, timestamps, and Trash state live in SQLite (`vfs.db`).
   - Triggering a sync (`POST /api/sync` or desktop `sync_now`) pushes and pulls the `FLYTE_METADATA_V1` snapshot in Saved Messages using Last-Write-Wins merging so desktops, browsers, and phones converge on the same filesystem tree.
3. **Cache Management**:
   - Downloaded previews and thumbnails are cached under `DATA_DIR`.
   - When `CACHE_MAX_GB` is greater than `0`, Space automatically prunes oldest accessed cache entries once usage exceeds the configured limit.

---

## Prerequisites

- **Telegram API Credentials**: Obtain an `api_id` and `api_hash` from [my.telegram.org](https://my.telegram.org).
- **Local Development**:
  - [Rust](https://rustup.rs/) toolchain (stable)
  - [Node.js 22+](https://nodejs.org/) and `npm`
  - Platform toolchains for native targets (Xcode for macOS/iOS, Android Studio / SDK for Android, Tauri OS prerequisites for Linux/Windows).
- **Self-Hosting**: Docker & Docker Compose v2.

---

## Quick Start (Local Development)

### 1. Configure Environment Variables

Create a `.env` file in the repository root (never commit `.env` or your `.session` files):

```env
TELEGRAM_API_ID=<your_api_id>
TELEGRAM_API_HASH=<your_api_hash>
PORT=3000
DATA_DIR=./data
CACHE_MAX_GB=50
```

### 2. Build Frontend Assets

```bash
cd frontend
npm ci
npm run build
cd ..
```

### 3. Run Locally

- **Desktop App (Tauri)**:
  ```bash
  cd frontend
  npm run dev &
  cd ..
  cargo run
  ```
- **Headless Web Server (no desktop GUI dependencies)**:
  ```bash
  SERVER_ONLY=1 PORT=3000 FRONTEND_DIST=frontend/dist cargo run --no-default-features
  ```
  Then open `http://localhost:3000` in your browser.

---

## Mobile Development (Android & iOS)

Capacitor builds wrap `frontend/dist` into native Android and iOS apps (`appId: com.space.app`).

```bash
cd frontend
npm ci
# Optionally override the default backend URL baked into the bundle:
# VITE_BACKEND_URL=https://<your_domain> npm run build
npm run build
npx cap sync
```

- **Android**: Open `frontend/android` in Android Studio or build with Gradle (`./gradlew assembleDebug` / `assembleRelease`).
- **iOS**: Open `frontend/ios/App/App.xcworkspace` in Xcode on macOS to sign and install to your iPhone/iPad, or use the unsigned `.ipa` produced by GitHub Actions and sideload it (e.g., AltStore / Sideloadly).

> **Note**: In remote/mobile mode, tap the server configuration option on the login screen to point the app to your own deployed Space HTTPS URL if you are not using the default `https://space.armanx.online`.

---

## Production Self-Hosting (Docker + Caddy HTTPS)

The provided [`Dockerfile`](Dockerfile) and [`docker-compose.yml`](docker-compose.yml) build the headless Rust server (`--no-default-features`) alongside Caddy 2 for automatic Let's Encrypt TLS certificates.

1. Point an `A` DNS record for your domain (for example `space.example.com`) to your server's public IP, and open ports `80` and `443` in your firewall/security group.
2. Clone the repository on your server and create `.env`:
   ```env
   TELEGRAM_API_ID=<your_api_id>
   TELEGRAM_API_HASH=<your_api_hash>
   FLYTE_DOMAIN=space.example.com
   CACHE_MAX_GB=18
   ```
3. Start the stack:
   ```bash
   docker compose up -d --build
   ```
4. Verify health:
   ```bash
   curl https://space.example.com/api/health
   ```

### Additional Deployment Guides

- **Oracle Cloud Always-Free ARM VPS**: See [`deploy/oracle-vps/README.md`](deploy/oracle-vps/README.md).
- **Mac mini + Cloudflare Tunnel (`launchd`)**: See [`deploy/macos/README.md`](deploy/macos/README.md).

---

## Configuration Reference

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `TELEGRAM_API_ID` | *Required* (or compile-time `DEFAULT_TELEGRAM_API_ID`) | Your Telegram application `api_id` from `my.telegram.org`. |
| `TELEGRAM_API_HASH` | *Required* (or compile-time `DEFAULT_TELEGRAM_API_HASH`) | Your Telegram application `api_hash` from `my.telegram.org`. |
| `SERVER_ONLY` | Unset (desktop mode) | Set to `1` / `true` to launch the headless Axum server instead of the Tauri window. |
| `PORT` | `3000` | HTTP listen port for the Axum backend. |
| `DATA_DIR` | `./data` (headless) or OS app data `com.space.app` (desktop) | Directory storing SQLite `vfs.db`, Telegram session file, downloaded cache, and thumbnails. |
| `FRONTEND_DIST` | `frontend/dist` | Path to built Vite static assets served by the web backend. |
| `CACHE_MAX_GB` | `18` (`SERVER_ONLY` / Docker) or `50` (desktop) | Maximum local cache size in GiB before LRU cleanup runs (`0` disables pruning). |
| `FLYTE_DOMAIN` | `:80` | Domain name used by Caddy in [`Caddyfile`](Caddyfile) for automatic HTTPS provisioning. |
| `VITE_BACKEND_URL` | `https://space.armanx.online` (Capacitor) | Optional build-time default backend URL embedded into the frontend bundle. |

---

## API & Desktop IPC Reference

### REST API (`src/server.rs`)

| Category | Endpoints |
| :--- | :--- |
| **Health** | `GET /api/health` |
| **Auth** | `GET /api/auth/status`, `POST /api/auth/send_code`, `POST /api/auth/sign_in`, `POST /api/auth/check_password`, `POST /api/auth/logout` |
| **Filesystem** | `GET /api/list?path=...`, `GET /api/folders`, `POST /api/create_folder`, `POST /api/rename`, `POST /api/move`, `POST /api/delete`, `POST /api/sync` |
| **Trash** | `GET /api/trash`, `POST /api/trash/restore`, `POST /api/trash/delete`, `POST /api/trash/empty` |
| **Uploads** | `POST /api/upload`, `POST /api/upload/init`, `POST /api/upload/chunk?uploadId=...&offset=...`, `POST /api/upload/complete`, `GET /api/upload/status?jobId=...`, `DELETE /api/upload/abort?uploadId=...` |
| **Downloads & Media** | `GET /api/download?id=...&name=...&inline=...&token=...`, `GET /api/file/{id}/{name}?inline=...&token=...` |
| **Thumbnails** | `GET /api/thumbnail/{id}?name=...&token=...`, `POST /api/thumbnail/{id}` |

### Tauri Desktop IPC Commands (`src/desktop.rs`)

- **Auth**: `auth_status`, `auth_send_code`, `auth_sign_in`, `auth_check_password`, `auth_logout`
- **VFS & Sync**: `list_directory`, `create_folder`, `delete_item`, `rename_item`, `move_item`, `list_folders`, `sync_now`
- **Trash**: `list_trash`, `restore_item`, `delete_permanently`, `empty_trash`
- **Files & Previews**: `upload_physical_file`, `prepare_thumbnail`, `save_thumbnail`, `prepare_file_preview`, `read_text_preview`, `save_file_copy`, `open_file`

---

## CI/CD & Building Releases

- **[`.github/workflows/ci.yml`](.github/workflows/ci.yml)**: Runs `npm run lint` (`oxlint`), `npm run build`, `cargo test`, and `cargo test --no-default-features` on pushes/PRs to `main`.
- **[`.github/workflows/android.yml`](.github/workflows/android.yml)**: Builds Android APK artifacts.
- **[`.github/workflows/ios.yml`](.github/workflows/ios.yml)**: Builds unsigned iOS `.ipa` artifacts on macOS runners.
- **[`.github/workflows/release.yml`](.github/workflows/release.yml)**: Pushing a `v*` tag (e.g. `git tag v0.4.0 && git push origin v0.4.0`) triggers a unified GitHub Release containing:
  - Desktop installers for **macOS**, **Ubuntu 22.04**, and **Windows**
  - **`Space.apk`** (Android)
  - **`Space.ipa`** (unsigned iOS)

To bake Telegram API credentials into CI/release builds, set `TELEGRAM_API_ID` and `TELEGRAM_API_HASH` (or `DEFAULT_TELEGRAM_API_ID` / `DEFAULT_TELEGRAM_API_HASH` if referenced by your workflow secrets) in **Repository Settings -> Secrets and variables -> Actions**.

---

## Security & Privacy Notes

- **Telegram Credentials**: For public forks or multi-user deployments, configure your own `TELEGRAM_API_ID` and `TELEGRAM_API_HASH` from `my.telegram.org` rather than sharing personal API keys.
- **Session Persistence**: Your Telegram MTProto `.session` file grants access to your Telegram account. Keep `DATA_DIR` private and back it up securely; never commit `.session` or `.env` files to Git.
- **Transport Encryption**: Always expose remote web/mobile backends behind HTTPS (handled automatically by Caddy when `FLYTE_DOMAIN` is set to your domain).

---

## Contributing, Changelog & License

- See [`CONTRIBUTING.md`](CONTRIBUTING.md) for local setup and PR checks.
- See [`SECURITY.md`](SECURITY.md) for vulnerability reporting and session protection guidelines.
- See [`CHANGELOG.md`](CHANGELOG.md) for version history.
- Released under the [MIT License](LICENSE).
