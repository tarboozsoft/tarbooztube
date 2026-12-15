# TarboozTube 🍉

A lightweight, account-free, privacy-focused YouTube client inspired by FreeTube, built with **Tauri v2**, **Rust**, and **React + TypeScript**.

Designed to run across **Linux, Windows, macOS, iOS, and Android** with local-first storage, zero Google login, and **no "Likes" system**.

---

## Core Features

- **Account-Free & Local-First:** Subscriptions, saved bookmarks, **Watch Later**, custom local playlists, optional watch history (off by default), and app settings are stored locally on-device (`tarbooztube_store.json` in Tauri's `app_data_dir`, or `localStorage` in standalone browser preview).
- **Subscriptions Feed:** Subscribe by YouTube URL, `@handle`, `UC...` channel ID, or search. Syncing fetches channels concurrently with **per-channel loading/error isolation** so one broken channel never breaks the rest of your feed.
- **Saved Library (No Likes):** Save/bookmark videos, manage **Watch Later**, and create custom local playlists. There is intentionally no Like button or Liked Videos list.
- **Import / Export Portability:** Export full local backups as JSON and import TarboozTube JSON, FreeTube subscription JSON, or YouTube OPML files (`merge` or `replace`).
- **Lightweight Player:** Quality selector, playback speed (`0.5x`–`2x`), Theater mode, Fullscreen, and keyboard shortcuts (`Space`/`K`, `J`/`L`, `ArrowLeft`/`ArrowRight`, `ArrowUp`/`ArrowDown`, `M`, `T`, `F`, `?`).
- **TTL Metadata Cache:** Local cache (`CacheStore` in Rust + `TtlCache` in frontend) keeps feed switching and reopening snappy.
- **Instant Sample Fallback Mode:** Works offline out of the box with sample channels, thumbnails, and playable demo streams so you can test the UI and local storage immediately.

---

## Folder Structure

```text
tarbooztube/
├── .github/workflows/ci.yml   # Lint/test, Desktop matrix (Linux/Win/macOS), Android & iOS CI
├── companion/server.mjs       # Optional zero-dependency self-hosted extractor endpoint
├── src/
│   ├── components/            # Layout, VideoCard, ChannelCard, PlayerView, ShortcutsModal, Toast
│   ├── data/sampleData.ts     # Offline sample channels, videos, and demo streams
│   ├── pages/                 # Feed, Subscriptions, Saved, Search, Settings
│   ├── services/              # storage.ts, extractor.ts, cache.ts, tauriBridge.ts
│   ├── styles/global.css      # Responsive dark / light / AMOLED themes + mobile nav
│   ├── types/models.ts        # Shared TypeScript interfaces
│   └── utils/                 # Channel URL/@handle/ID parser & formatters
├── src-tauri/
│   ├── src/cache/mod.rs       # TTL JSON cache in app_data_dir
│   ├── src/commands/mod.rs    # Tauri IPC commands
│   ├── src/extractor/
│   │   ├── mod.rs             # ExtractorService trait & ExtractorRouter
│   │   ├── desktop.rs         # Desktop yt-dlp subprocess implementation + health/update
│   │   ├── companion.rs       # Shared HTTP companion client (Desktop + Mobile)
│   │   └── mobile.rs          # Mobile sandbox adapter + NativeMobileExtractorAdapter stub
│   └── src/storage/mod.rs     # Atomic local JSON store
└── tests/                     # Vitest unit tests
```

---

## Quick Start (UI & Local Storage Immediately)

You can run and test the UI, local storage, subscriptions, saved/playlists, search, and player **immediately** using Node.js (`>= 20`):

```bash
npm install
npm run dev
```

Open `http://localhost:1420` in your browser. In standalone browser mode, TarboozTube defaults to **Sample Mode** so you can test feeds, playlists, import/export, themes, and the video player right away.

To run the full test & lint suite:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## Desktop Setup (`yt-dlp` Integration)

To run the native desktop app (Linux, Windows, macOS) with real YouTube extraction via `yt-dlp`:

### 1. Prerequisites
- **Rust** (`rustup` stable) & **Tauri v2 system dependencies** (see [Tauri Prerequisites](https://v2.tauri.app/start/prerequisites/)).
- **`yt-dlp`** installed on your `PATH` (or configured manually in **Settings → yt-dlp Binary Path**):
  - **macOS:** `brew install yt-dlp deno`
  - **Linux:** `pipx install yt-dlp` (or distro package) + `deno` or `node`
  - **Windows:** `winget install yt-dlp.yt-dlp` + `winget install DenoLand.Deno` (or Node.js)

> **Why a JS runtime (`deno` or `node`)?** Recent versions of `yt-dlp` use an external JavaScript runtime to solve YouTube player signature challenges. In **Settings → Check Extractor Health**, TarboozTube verifies both `yt-dlp --version` and whether `deno`, `node`, or `bun` is available.

### 2. Run / Build Desktop App

```bash
npm run tauri dev
# or build release installers (.AppImage/.deb, .msi/.exe, .dmg/.app):
npm run tauri build
```

If `yt-dlp` is missing, outdated, or lacks a JS runtime, TarboozTube surfaces structured error messages with hints and provides an **Update yt-dlp** button (`yt-dlp -U`) in **Settings**.

---

## Mobile Setup (iOS & Android Extraction Architecture)

Mobile OS sandboxes (**iOS** and **Android**) restrict spawning arbitrary external CLI binaries like `yt-dlp`. To keep TarboozTube compiling and running cleanly across all 5 platforms without desktop-only `std::process::Command` crashes:

1. **Compile-time separation (`src-tauri/src/extractor/`):**
   - `desktop.rs` is gated behind `#[cfg(not(any(target_os = "android", target_os = "ios")))]`.
   - `mobile.rs` is gated behind `#[cfg(any(target_os = "android", target_os = "ios"))]`.
2. **Self-Hosted Companion Endpoint (`companion/server.mjs`):**
   - Run the included zero-dependency Node companion server on your home machine / NAS / LAN server where `yt-dlp` is installed:
     ```bash
     HOST=0.0.0.0 PORT=8787 TARBOOZTUBE_COMPANION_TOKEN=my-secret node companion/server.mjs
     ```
   - On your phone (or in browser preview), open **Settings → Companion Server URL** (e.g. `http://192.168.1.50:8787`), enter the optional Bearer token, and set **Extractor Mode** to **Auto** or **Self-Hosted Companion Endpoint**.
3. **Native Mobile Adapter Extension Point:**
   - `src-tauri/src/extractor/mobile.rs` defines the `NativeMobileExtractorAdapter` trait so a future native Swift/Kotlin extractor plugin (e.g. NewPipeExtractor on Android or JavaScriptCore on iOS) can be plugged in without changing the UI or storage layers.

### Building Mobile Locally

```bash
# Android
npx tauri android init
npx tauri android build

# iOS (macOS + Xcode required)
npx tauri ios init
npx tauri ios build
```

---

## GitHub Actions CI/CD Workflow

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs automatically on `push` / `pull_request` to `main`/`master` and manual `workflow_dispatch`:

| Job | Runner | What it does |
| --- | --- | --- |
| `lint-and-test` | `ubuntu-22.04` | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `node --check companion/server.mjs`, `cargo fmt --check`, `cargo clippy`, `cargo test` |
| `build-desktop` | `ubuntu-22.04`, `windows-latest`, `macos-latest` | Compiles Tauri v2 bundles (`.deb`/`.AppImage`, `.msi`/`.exe`, `.dmg`/`.app`) and uploads artifacts |
| `build-android` | `ubuntu-22.04` | Installs Java 17 + Android SDK/NDK + Rust Android targets, initializes & builds Android APK |
| `build-ios` | `macos-latest` | Sets up Rust iOS targets, initializes Xcode project, builds signed `.ipa` when secrets exist or unsigned `.app` (`CODE_SIGNING_ALLOWED=NO`) otherwise |

### Optional Signing Secrets for CI
Add these GitHub Repository Secrets when you are ready to distribute signed release builds:
- **macOS / iOS:** `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_PROVISIONING_PROFILE`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`
- **Android:** `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
