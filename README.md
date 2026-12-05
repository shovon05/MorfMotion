<div align="center">

# MorfMotion

**Personal automated Android APK patcher (`arm64-v8a` · Always Stable · Non-Root)**  
Built for my own daily driver setup so I never have to patch APKs manually.

[![15-Day Stable Sync & Builder](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml)
[![Latest Release](https://img.shields.io/github/v/release/shovon05/MorfMotion?label=auto-release&color=blue)](https://github.com/shovon05/MorfMotion/releases/tag/auto-release)
[![Arch](https://img.shields.io/badge/arch-arm64--v8a%20only-059669)](#target-apps--sources)
[![Policy](https://img.shields.io/badge/builds-stable%20recommended%20only-2563eb)](#how-it-works)

[Download Latest Releases](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) · [Workflow Runs](https://github.com/shovon05/MorfMotion/actions) · [Report an Issue](https://github.com/shovon05/MorfMotion/issues)

</div>

---

## About This Repo

I maintain **MorfMotion** primarily for **personal use**—to keep the non-root Android apps I actually use updated strictly on **stable patch releases and stable recommended APKs**, consistently signed with my own private keystore, and bundled alongside the official **MicroG-RE** companion APK in a single GitHub Release.

- **Need the builds?** Grab the pre-built `arm64-v8a` patched APKs and `MicroG-RE` from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release).
- **Spotted a bug or broken patch?** Open an [Issue](https://github.com/shovon05/MorfMotion/issues) or submit a pull request.
- **Want your own setup?** Fork the repo, add your private keystore secrets, and adjust the JSON files in `config/`.

---

## Target Apps & Sources

The currently configured **`arm64-v8a`** pipeline builds **non-root patched APKs** (always using stable patch bundles and non-experimental recommended APK versions) alongside official **MicroG-RE**:

| App | Package Name | Stock / Upstream Source | Patch Source (Stable Only) | MicroG-RE Required |
| :--- | :--- | :--- | :--- | :---: |
| **YouTube** | `com.google.android.youtube` | **APKMirror** (`google-inc/youtube`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Yes |
| **YouTube Music** | `com.google.android.apps.youtube.music` | **APKMirror** (`google-inc/youtube-music`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Yes |
| **Reddit** | `com.reddit.frontpage` | **APKMirror** (`redditinc/reddit`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | No |
| **Google Photos** | `com.google.android.apps.photos` | **APKMirror** (`google-inc/google-photos`, `arm64-v8a`)* | [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced) | Yes |
| **MicroG-RE** *(Companion)* | `app.revanced.android.gms` | [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE/releases) (`icon-arm64-v8a`) | Official prebuilt stable APK | — |

> *Fallback chain if APKMirror fails: `apkmirror` → `apkpure` → `uptodown` → `divxland`. Automated runs always stay on stable non-experimental recommended APK versions (`apk_version_source: recommended`, `apk_fallback_to_latest: false`).

> [!NOTE]
> **Reddit Non-Root Sign-In Fix:** MorfMotion automatically detects duplicate disabled universal patch names (`--di=<index>`) so universal `Spoof signature` is disabled while Reddit's own `Spoof signature` + installer-source patch remains active cleanly. Sign in using **username/email + password** (Google SSO is blocked by Play Integrity on non-root patched APKs).

> [!TIP]
> **First-Time Setup:** Install the official `microg-*-icon-arm64-v8a.apk` from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) before signing in to **YouTube**, **YouTube Music**, or **Google Photos**.

---

## How It Works

The orchestrator workflow ([`sync-and-build.yml`](.github/workflows/sync-and-build.yml)) runs every **15 days** (`50 17 1,16 * *` — **23:50 BST / 17:50 UTC** on the 1st and 16th of each month):

```mermaid
flowchart LR
    A["15-Day Cron (1st & 16th, 23:50 BST)<br/>or Manual Dispatch"] --> B["Check Upstream Stable Releases<br/>(Morphe, De-Vanced, MicroG-RE)"]
    B -->|No update & assets complete| C["Skip Run"]
    B -->|Update found / Forced| D["Refresh config/*-options.json<br/>& Commit to main"]
    D --> E["Download Stable Recommended arm64-v8a APKs<br/>& Patch with Private Keystore"]
    E --> F["Publish Release: auto-release<br/>(Patched APKs + Official MicroG-RE)"]
```

1. **Stable release check:** Queries GitHub's `/releases/latest` (non-draft, non-prerelease) for `MorpheApp/morphe-patches`, `RookieEnough/De-Vanced`, and `MorpheApp/MicroG-RE`, and verifies all required APKs exist on `auto-release`.
2. **Skip when unchanged:** If no upstream stable release changed and all assets exist, the workflow skips cleanly.
3. **Sync & patch (`arm64-v8a`):** Updates `config/` options, restores your private signing keystore into transient `.secrets/` (`0600`), downloads stable recommended `arm64-v8a` stock APKs, patches with `--striplibs arm64-v8a`, and fetches official `MicroG-RE` (`sha256`-verified).
4. **Combined release:** Publishes all signed APKs and `MicroG-RE` together with artifact sizes, signing certificate fingerprint, and collapsible SHA-256 checksums under [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release).

---

## Local CLI & Commands

Requires **Node.js ≥ 20**, **Java 21**, and **Python 3** (`pip install -r requirements.txt`).

| Command | Description |
| :--- | :--- |
| `npm run status` | Show tracked versions, per-app enabled/disabled patch counts, cache, and build outputs |
| `npm run check` | Run offline syntax, Python compile, JSON schema, keystore privacy, workflow, and unit checks |
| `npm run versions` | Query Morphe tools + stable recommended stock versions for Morphe targets |
| `npm run options` | Refresh `config/morphe/*-options.json` using current patch bundles |
| `npm run build` | Download stock APKs, patch, strip unused ABIs, and sign Morphe targets into `output/` |
| `npm run photos` | Build Google Photos using the De-Vanced builder (`scripts/devanced-builder.mjs`) |

---

## Repository Structure

```text
.
├── .github/
│   ├── scripts/
│   │   ├── list-patches.mjs            # Generates per-package step summary tables of patches
│   │   ├── publish-release.mjs         # Shared GitHub Release create/merge/stale-asset publisher
│   │   ├── release-notes.mjs           # Generates Markdown release tables & SHA-256 checksums
│   │   └── restore-morphe-keystore.sh  # Restores private PKCS12/JKS/BKS keystore for morphe-cli
│   └── workflows/
│       ├── sync-and-build.yml          # 15-day stable sync orchestrator (23:50 BST, + MicroG-RE sync)
│       ├── build.yml                   # Morphe builder (YouTube, YouTube Music, Reddit)
│       └── build-devanced.yml          # De-Vanced builder (Google Photos)
├── config/
│   ├── patch-versions.json             # Tracked stable patch, APK & MicroG-RE versions
│   ├── morphe/                         # Patch options (YouTube, YouTube Music, Reddit)
│   └── devanced/                       # Patch options (Google Photos)
├── presets/                            # Personal in-app settings export presets (.txt)
│   ├── Music.txt
│   ├── Reddit.txt
│   └── YouTube.txt
├── scripts/
│   ├── morphe.mjs                      # Core downloader, patcher & ABI stripper
│   ├── devanced-builder.mjs            # De-Vanced wrapper around morphe.mjs
│   ├── builder-common.mjs              # Shared CLI wrapper & release-notes helpers
│   ├── check.mjs                       # Offline validation & unit test suite (`npm run check`)
│   ├── status.mjs                      # Project status dashboard (`npm run status`)
│   ├── apkmirror_download.py           # APKMirror downloader
│   ├── apkpure_api_download.py         # APKPure API downloader
│   └── apkpure_download.py             # APKPure web fallback downloader
├── package.json
└── requirements.txt
```

---

## Customizing & Extending

### Personal In-App Presets
Ready-to-import in-app settings presets are kept in [`presets/`](presets/):
- [`presets/YouTube.txt`](presets/YouTube.txt)
- [`presets/Music.txt`](presets/Music.txt)
- [`presets/Reddit.txt`](presets/Reddit.txt)

### Customizing Patches
Toggle `"enabled": true` / `false` inside:
- [`config/morphe/youtube-options.json`](config/morphe/youtube-options.json)
- [`config/morphe/youtube-music-options.json`](config/morphe/youtube-music-options.json)
- [`config/morphe/reddit-options.json`](config/morphe/reddit-options.json)
- [`config/devanced/google-photos-options.json`](config/devanced/google-photos-options.json)

### Adding More Apps
MorfMotion is structured to scale cleanly beyond the current 4 apps:
1. **Additional Morphe apps:** Add the target to `morpheAppConfigs` (and `defaultTargets` / workflow target lists) in [`scripts/morphe.mjs`](scripts/morphe.mjs), then run `node scripts/morphe.mjs options --target <id>` to generate its `config/morphe/<id>-options.json`.
2. **External Morphe-compatible patch repos:** Create a `scripts/<name>-builder.mjs` exporting `appConfigs` built with `externalPatchAppConfigs(...)` from `scripts/morphe.mjs` and shared scaffolding from [`scripts/builder-common.mjs`](scripts/builder-common.mjs) (see [`scripts/devanced-builder.mjs`](scripts/devanced-builder.mjs) as a template).
3. Both [`npm run status`](scripts/status.mjs) and [`.github/scripts/list-patches.mjs`](.github/scripts/list-patches.mjs) automatically discover targets from `scripts/morphe.mjs` and any `scripts/*-builder.mjs`.

### Private Signing Keystore Setup
All signing material stays strictly in **GitHub Actions Encrypted Secrets** (never committed to git).

| Secret | Required | Description |
| :--- | :---: | :--- |
| `KEYSTORE_B64` | Yes | Base64-encoded keystore (`PKCS12`, `JKS`, or `BKS` — e.g. `base64 -i morphe.keystore \| tr -d '\n'`) |
| `KEYSTORE_ALIAS` | Recommended | Key alias inside the keystore (auto-detected if there is only one key entry) |
| `KEYSTORE_ENTRY_PASSWORD` | Yes | Key entry password |
| `KEYSTORE_PASSWORD` | Optional | Keystore container password (can be omitted for BKS keystores without a store password) |

> `APK_KEYSTORE_*` secret names are also accepted as fallbacks.

---

## Credits

- Upstream automation foundation: [mistu01/Morph](https://github.com/mistu01/Morph)
- Patching CLI & official patches: [MorpheApp/morphe-cli](https://github.com/MorpheApp/morphe-cli) & [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches)
- MicroG-RE: [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE)
- Google Photos patches: [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced)
