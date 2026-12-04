<div align="center">

# MorfMotion

**Personal automated Android APK patcher & release pipeline (`arm64-v8a` · Stable)**  
Built for my own daily driver setup so I never have to patch APKs manually.

[![15-Day Stable Sync & Builder](https://github.com/shovon05/MorfMotion/actions/workflows/daily-sync-and-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/daily-sync-and-build.yml)
[![Latest Release](https://img.shields.io/github/v/release/shovon05/MorfMotion?label=auto-release&color=blue)](https://github.com/shovon05/MorfMotion/releases/tag/auto-release)
[![Arch](https://img.shields.io/badge/arch-arm64--v8a%20only-059669)](#target-apps--sources)
[![Channel](https://img.shields.io/badge/channel-stable%20only-7c3aed)](#how-it-works)

[Download Latest APKs](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) · [Workflow Runs](https://github.com/shovon05/MorfMotion/actions) · [Report an Issue](https://github.com/shovon05/MorfMotion/issues)

</div>

---

## About This Repo

I maintain **MorfMotion** primarily for **personal use**—to keep the few Android apps I actually use updated on **stable** releases, patched with my own preferences, signed with my own key, and bundled alongside **MicroG-RE** in a single GitHub Release.

- **Need the APKs?** Feel free to grab the pre-built `arm64-v8a` releases from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release).
- **Spotted a bug or broken patch?** Open an [Issue](https://github.com/shovon05/MorfMotion/issues) or submit a pull request—I will check it and fix things when I get time.
- **Want your own setup?** Fork the repo, add your keystore secrets, and adjust the JSON files in `config/`.

---

## Target Apps & Sources

Only these four **non-root `arm64-v8a`** APKs (plus **MicroG-RE**) are tracked using **stable** releases and **stable** `morphe-cli`:

| App | Package Name | Stock / Upstream Source | Patch Source (Stable Only) | MicroG-RE Required |
| :--- | :--- | :--- | :--- | :---: |
| **YouTube** | `com.google.android.youtube` | **APKMirror** (`google-inc/youtube`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Yes |
| **YouTube Music** | `com.google.android.apps.youtube.music` | **APKMirror** (`google-inc/youtube-music`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Yes |
| **Reddit** | `com.reddit.frontpage` | **APKMirror** (`redditinc/reddit`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | No |
| **Google Photos** | `com.google.android.apps.photos` | **APKMirror** (`google-inc/google-photos`, `arm64-v8a`)* | [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced) | Yes |
| **MicroG-RE** *(Companion)* | `app.revanced.android.gms` | [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE/releases) (`icon-arm64-v8a`) | Official prebuilt stable APK | — |

> *Fallback chain if APKMirror fails: `apkmirror` → `apkpure` → `uptodown` → `divxland`. Stock APK versions are pinned automatically to each patch bundle's **recommended** compatible version (`APK_VERSION_SOURCE=recommended`).

> [!NOTE]
> **Kept Lite & Safe:** Builds pass `--striplibs arm64-v8a` to `morphe-cli` so unused 32-bit/x86 native libraries are stripped automatically, and MicroG-RE uses the smaller `arm64-v8a` build (~46 MB). App resource tables (`resources.arsc`) are kept intact rather than aggressively stripped so English, Bangla (where included upstream), and all app features keep working reliably without crashes.

> [!TIP]
> **First-Time Setup:** Install `microg-*-icon-arm64-v8a.apk` from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) before signing in to **YouTube**, **YouTube Music**, or **Google Photos**.

---

## How It Works

The orchestrator workflow ([`daily-sync-and-build.yml`](.github/workflows/daily-sync-and-build.yml)) runs every **15 days** (`0 0 1,16 * *` — 1st and 16th of each month at `00:00 UTC`):

```mermaid
flowchart LR
    A["15-Day Cron (1st & 16th, 00:00 UTC)<br/>or Manual Dispatch"] --> B["Check Upstream STABLE Releases<br/>(Morphe, De-Vanced, MicroG-RE)"]
    B -->|No new stable release| C["Skip Run"]
    B -->|New stable release / Forced| D["Refresh config/*-options.json<br/>& Commit to main"]
    D --> E["Download arm64-v8a APKs,<br/>Patch & Strip Unused ABIs"]
    E --> F["Sign with Personal Keystore<br/>& Update Release: auto-release"]
```

1. **Stable-only check:** Queries GitHub's `/releases/latest` (ignoring all `dev`/pre-releases) for `MorpheApp/morphe-patches`, `RookieEnough/De-Vanced`, and `MorpheApp/MicroG-RE`, comparing against [`config/patch-versions.json`](config/patch-versions.json).
2. **Skip when unchanged:** If none of those repos have a new stable release (and `auto-release` already has all APKs), the workflow skips cleanly.
3. **Sync, patch & strip (`arm64-v8a` only):** Updates `config/` options, downloads recommended `arm64-v8a` stock APKs, patches with stable `morphe-cli` (`--striplibs arm64-v8a`), signs with your keystore, and syncs the latest stable `MicroG-RE` (`arm64-v8a`) APK.
4. **Combined release:** Publishes all 4 patched APKs + `MicroG-RE` together under [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release).

---

## Repository Structure

```text
.
├── .github/
│   ├── scripts/
│   │   ├── list-patches.mjs            # Generates step summary of enabled/disabled patches
│   │   └── restore-morphe-keystore.sh  # Restores PKCS12/JKS/BKS keystore for morphe-cli
│   └── workflows/
│       ├── daily-sync-and-build.yml    # 15-day stable sync orchestrator (+ MicroG-RE sync)
│       ├── build.yml                   # Morphe builder (YouTube, YouTube Music, Reddit)
│       └── build-devanced.yml          # De-Vanced builder (Google Photos)
├── config/
│   ├── patch-versions.json             # Tracked stable patch, APK & MicroG-RE versions
│   ├── morphe/                         # Patch options for YouTube, YT Music, Reddit
│   └── devanced/                       # Patch options for Google Photos
├── scripts/
│   ├── morphe.mjs                      # Core downloader, patcher, ABI stripper & release helper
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

3. Trigger **Actions → 15-Day Stable Sync & Builder → Run workflow** with `force_run: true` for the initial release.

---

## Credits

- Upstream automation foundation: [mistu01/Morph](https://github.com/mistu01/Morph)
- Patching CLI & official patches: [MorpheApp/morphe-cli](https://github.com/MorpheApp/morphe-cli) & [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches)
- MicroG-RE: [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE)
- Google Photos patches: [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced)
