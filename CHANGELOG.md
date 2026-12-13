# Changelog

All notable changes to **Space** are documented in this file.

## [Unreleased]

## [0.5.1]

### Fixed
- **Inner List Card Scrolling**: Kept the `.file-list` card container and its column header fixed while rows scroll smoothly inside `.file-list-body`
- **Overlaid `+` Action Button**: Overlaid the bottom-right `+` floating action button cleanly over the list card while preserving bottom scroll clearance for row actions

## [0.5.0]

### Added
- **Floating `+` Action Menu**: Replaced top-bar Upload and New Folder buttons with a bottom-right `+` floating action button that opens Upload File, Upload Photo, and New Folder options
- **Automatic Sync**: Metadata now syncs automatically when opening or returning to the app without requiring a manual Sync button click
- **Comprehensive Docs**: Added [README.md](README.md), `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, GitHub Issue & PR templates, and updated `.env.example`

### Fixed
- **List View Scrolling**: Fixed flexbox overflow clipping in `.file-list` so scrolling works reliably on both desktop and mobile
- **Persistent Thumbnails**: Added in-memory LRU thumbnail caching, scroll-container visibility checks, and removed `loading="lazy"` deferral so thumbnails continue rendering after navigating folders and opening files
- **Smoother Animations**: Removed per-card `backdrop-filter` and `popLayout` layout thrashing for fluid 60fps transitions and scrolling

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
