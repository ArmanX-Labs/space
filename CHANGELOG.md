# Changelog

All notable changes to **Space** are documented in this file.

## [Unreleased]

### Added
- Comprehensive project documentation in [README.md](README.md)
- Open-source repository files (`LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, GitHub Issue & PR templates)
- Updated `.env.example` with `CACHE_MAX_GB` and `FLYTE_DOMAIN`

## [0.4.0]

### Added
- **Grid & List Thumbnails**: Automatic thumbnail generation and caching (`GET/POST /api/thumbnail/{id}`, Tauri `prepare_thumbnail` / `save_thumbnail`) for faster visual browsing
- **Inline PDF Preview**: Client-side PDF canvas rendering via `pdfjs-dist` across Desktop, Web, Android, and iOS
- **Extension-Preserving Downloads**: `/api/file/{id}/{name}` endpoint preserving original filenames and extensions on mobile and iOS downloads
- **Unified Space Branding**: Rebranded desktop, web, and mobile targets to **Space** (`com.space.app`) with Liquid Glass UI styling and dark splash screens

### Fixed
- Resolved Saved Messages peer lookup (`client.get_me().await?.to_ref().await?`) so desktop document previews no longer fail with "Message not found in Saved Messages"

## [0.3.0]

### Added
- **>1,900 MiB Multi-Part Storage**: Large files are automatically split into Telegram MTProto document parts (`parts:<id1>,<id2>,...`) and streamed seamlessly on download or `Range` playback
- **16 MiB Resumable HTTP Chunked Uploads**: Added `/api/upload/init`, `/api/upload/chunk`, `/api/upload/complete`, `/api/upload/status`, and `/api/upload/abort`
- **Automatic LRU Cache Pruning**: Added configurable `CACHE_MAX_GB` cache eviction to bound local disk usage
