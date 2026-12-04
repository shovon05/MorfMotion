<div align="center">

# MorTomation

**Personal automated Android APK patcher & release pipeline**  
Built for my own daily driver setup so I never have to patch APKs manually.

[![Daily Patch Sync & Builder](https://github.com/shovon05/MorTomation/actions/workflows/daily-sync-and-build.yml/badge.svg)](https://github.com/shovon05/MorTomation/actions/workflows/daily-sync-and-build.yml)
[![Latest Release](https://img.shields.io/github/v/release/shovon05/MorTomation?label=auto-release&color=blue)](https://github.com/shovon05/MorTomation/releases/tag/auto-release)
[![Morphe Patches](https://img.shields.io/badge/patches-Morphe%20%2B%20De--Vanced-7c3aed)](https://github.com/MorpheApp/morphe-patches)

[Download Latest APKs](https://github.com/shovon05/MorTomation/releases/tag/auto-release) · [Workflow Runs](https://github.com/shovon05/MorTomation/actions) · [Report an Issue](https://github.com/shovon05/MorTomation/issues)

</div>

---

## About This Repo

I maintain **MorTomation** primarily for **personal use**—to keep the few Android apps I actually use automatically updated, patched with my own preferences, signed with my own key, and ready to install from a single GitHub Release.

- **Need the APKs?** Feel free to grab the pre-built releases from [`auto-release`](https://github.com/shovon05/MorTomation/releases/tag/auto-release).
- **Spotted a bug or broken patch?** Open an [Issue](https://github.com/shovon05/MorTomation/issues) or submit a pull request—I will check it and fix things when I get time.
- **Want your own setup?** Fork the repo, drop in your own keystore secrets, and tweak the JSON files in `config/`.

---

## Target Apps

Only these four non-root APKs (`arm64-v8a` / universal) are built:

| App | Package Name | Patch Source | Config File | Requires MicroG-RE |
| :--- | :--- | :--- | :--- | :---: |
| **YouTube** | `com.google.android.youtube` | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | [`youtube-options.json`](config/morphe/youtube-options.json) | Yes |
| **YouTube Music** | `com.google.android.apps.youtube.music` | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | [`youtube-music-options.json`](config/morphe/youtube-music-options.json) | Yes |
| **Reddit** | `com.reddit.frontpage` | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | [`reddit-options.json`](config/morphe/reddit-options.json) | No |
| **Google Photos** | `com.google.android.apps.photos` | [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced) | [`google-photos-options.json`](config/devanced/google-photos-options.json) | Yes |

> [!NOTE]
> **MicroG-RE / GmsCore:** YouTube, YouTube Music, and Google Photos are built as non-root APKs with GmsCore support, so make sure **MicroG-RE** (or compatible GmsCore) is installed on your device before logging in.

---

## How It Works

A single scheduled workflow ([`daily-sync-and-build.yml`](.github/workflows/daily-sync-and-build.yml)) runs every day at `00:00 UTC` (and can be triggered manually anytime):

```mermaid
flowchart LR
    A["Daily Cron (00:00 UTC)<br/>or Manual Dispatch"] --> B["Check Upstream Releases<br/>(Morphe, De-Vanced, Photos APK)"]
    B -->|No Changes| C["Skip Build"]
    B -->|Update Found / Forced| D["Refresh config/*-options.json<br/>& Commit to main"]
    D --> E["Build & Sign Morphe APKs<br/>(YouTube, YT Music, Reddit)"]
    E --> F["Build & Sign De-Vanced APK<br/>(Google Photos)"]
    F --> G["Publish / Update<br/>GitHub Release: auto-release"]
```

1. **Detects updates:** Checks `MorpheApp/morphe-patches`, `RookieEnough/De-Vanced`, and Google Photos releases against [`config/patch-versions.json`](config/patch-versions.json).
2. **Syncs options:** Runs `options --refresh-tools` when needed while preserving existing patch selections and auto-commits changes in `config/`.
3. **Signs consistently:** Restores the signing keystore from GitHub Actions Secrets via [`restore-morphe-keystore.sh`](.github/scripts/restore-morphe-keystore.sh) so in-place APK updates work without uninstalling.
4. **Publishes together:** Uploads all 4 patched APKs and a combined build summary to the [`auto-release`](https://github.com/shovon05/MorTomation/releases/tag/auto-release) tag.

---

## Repository Structure

```text
.
├── .github/
│   ├── scripts/
│   │   ├── list-patches.mjs            # Generates step summary of enabled/disabled patches
│   │   └── restore-morphe-keystore.sh  # Restores PKCS12/JKS/BKS keystore for morphe-cli
│   └── workflows/
│       ├── daily-sync-and-build.yml    # Daily sync orchestrator (schedule + manual trigger)
│       ├── build.yml                   # Morphe builder (YouTube, YouTube Music, Reddit)
│       └── build-devanced.yml          # De-Vanced builder (Google Photos)
├── config/
│   ├── patch-versions.json             # Tracked upstream patch & APK versions
│   ├── morphe/                         # Patch options for YouTube, YT Music, Reddit
│   └── devanced/                       # Patch options for Google Photos
├── scripts/
│   ├── morphe.mjs                      # Core downloader, patcher, and release helper
│   ├── devanced-builder.mjs            # De-Vanced wrapper around morphe.mjs
│   ├── builder-common.mjs              # Shared CLI/release-notes helpers
│   ├── apkmirror_download.py           # APKMirror downloader
│   ├── apkpure_api_download.py         # APKPure API downloader
│   └── apkpure_download.py             # APKPure web fallback downloader
├── package.json
└── requirements.txt
```

---

## Customizing & Forking

### Customizing Patches
Toggle `"enabled": true` / `false` inside:
- [`config/morphe/youtube-options.json`](config/morphe/youtube-options.json)
- [`config/morphe/youtube-music-options.json`](config/morphe/youtube-music-options.json)
- [`config/morphe/reddit-options.json`](config/morphe/reddit-options.json)
- [`config/devanced/google-photos-options.json`](config/devanced/google-photos-options.json)

For a one-off run without editing files, open **Actions → Morphe APK Builder** (or **Build De-Vanced Google Photos APK**) → **Run workflow**, and pass patch names in `include_patches`.

### Running Your Own Fork
1. Fork this repository and go to **Settings → Actions → General** → set **Workflow permissions** to **Read and write permissions**.
2. Add your signing keystore under **Settings → Secrets and variables → Actions**:

| Secret | Required | Description |
| :--- | :---: | :--- |
| `KEYSTORE_B64` | Yes | Base64-encoded keystore (`PKCS12`, `JKS`, or `BKS` — e.g. `base64 -i my.keystore \| tr -d '\n'`) |
| `KEYSTORE_ALIAS` | Recommended | Key alias inside the keystore (auto-detected if there is only one key entry) |
| `KEYSTORE_ENTRY_PASSWORD` | Yes | Key entry password |
| `KEYSTORE_PASSWORD` | Optional | Keystore container password (can be omitted for BKS keystores without a store password) |

> `APK_KEYSTORE_*` secret names are also accepted as fallbacks.

3. Trigger **Actions → Daily Patch Sync & Builder → Run workflow** with `force_run: true` for the initial release.

---

## Credits

- Upstream automation foundation: [mistu01/Morph](https://github.com/mistu01/Morph)
- Patching CLI & official patches: [MorpheApp/morphe-cli](https://github.com/MorpheApp/morphe-cli) & [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches)
- Google Photos patches: [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced)
