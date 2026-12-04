<div align="center">

# MorfMotion

**Personal automated Android APK patcher & release pipeline (`arm64-v8a` · Stable)**  
Built for my own daily driver setup so I never have to patch APKs manually.

[![15-Day Stable Sync & Builder](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml)
[![Latest Release](https://img.shields.io/github/v/release/shovon05/MorfMotion?label=auto-release&color=blue)](https://github.com/shovon05/MorfMotion/releases/tag/auto-release)
[![Arch](https://img.shields.io/badge/arch-arm64--v8a%20only-059669)](#target-apps--sources)
[![Channel](https://img.shields.io/badge/channel-stable%20only-7c3aed)](#how-it-works)

[Download Latest APKs](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) · [Workflow Runs](https://github.com/shovon05/MorfMotion/actions) · [Report an Issue](https://github.com/shovon05/MorfMotion/issues)

</div>

---

## About This Repo

I maintain **MorfMotion** primarily for **personal use**—to keep the Android apps I actually use updated on **stable** releases, patched with my own preferences, signed with my own key, and bundled alongside **MicroG-RE** in a single GitHub Release (with root module support ready whenever needed).

- **Need the APKs?** Grab the pre-built `arm64-v8a` releases from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release).
- **Spotted a bug or broken patch?** Open an [Issue](https://github.com/shovon05/MorfMotion/issues) or submit a pull request.
- **Want your own setup?** Fork the repo, add your keystore secrets, and adjust the JSON files in `config/`.

---

## Target Apps & Sources

The currently configured **non-root `arm64-v8a`** APKs (plus **MicroG-RE**) track **stable** releases and **stable** `morphe-cli`:

| App | Package Name | Stock / Upstream Source | Patch Source (Stable Only) | MicroG-RE Required |
| :--- | :--- | :--- | :--- | :---: |
| **YouTube** | `com.google.android.youtube` | **APKMirror** (`google-inc/youtube`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Yes |
| **YouTube Music** | `com.google.android.apps.youtube.music` | **APKMirror** (`google-inc/youtube-music`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Yes |
| **Reddit** | `com.reddit.frontpage` | **APKMirror** (`redditinc/reddit`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | No |
| **Google Photos** | `com.google.android.apps.photos` | **APKMirror** (`google-inc/google-photos`, `arm64-v8a`)* | [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced) | Yes |
| **MicroG-RE** *(Companion)* | `app.revanced.android.gms` | [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE/releases) (`icon-arm64-v8a`) | Official prebuilt stable APK | — |

> *Fallback chain if APKMirror fails: `apkmirror` → `apkpure` → `uptodown` → `divxland`. Stock APK versions are pinned automatically to each patch bundle's **recommended** compatible version (`APK_VERSION_SOURCE=recommended`).

> [!NOTE]
> **Kept Lite & Safe:** Builds pass `--striplibs arm64-v8a` to `morphe-cli` so unused 32-bit/x86 native libraries are stripped automatically, and MicroG-RE uses the smaller `arm64-v8a` build. App resource tables (`resources.arsc`) are kept intact rather than aggressively stripped so all languages and app features work reliably without crashes.

> [!TIP]
> **First-Time Setup:** Install `microg-*-icon-arm64-v8a.apk` from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) before signing in to **YouTube**, **YouTube Music**, or **Google Photos**.

---

## How It Works

The orchestrator workflow ([`sync-and-build.yml`](.github/workflows/sync-and-build.yml)) runs every **15 days** (`0 0 1,16 * *` — 1st and 16th of each month at `00:00 UTC`):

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
4. **Combined release:** Publishes all built APKs + `MicroG-RE` together with artifact sizes and collapsible SHA-256 checksums under [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release).

---

## Local CLI & Commands

Requires **Node.js ≥ 20**, **Java 21**, and **Python 3** (`pip install -r requirements.txt`).

| Command | Description |
| :--- | :--- |
| `npm run status` | Show tracked versions, per-app enabled/disabled patch counts, cache, and build outputs |
| `npm run check` | Run offline syntax, Python compile, JSON schema, template, workflow, and release-helper checks |
| `npm run versions` | Query Morphe tools + compatible stock versions for Morphe targets |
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
│   │   └── restore-morphe-keystore.sh  # Restores PKCS12/JKS/BKS keystore for morphe-cli
│   └── workflows/
│       ├── sync-and-build.yml          # 15-day stable sync orchestrator (+ MicroG-RE sync)
│       ├── build.yml                   # Morphe builder (YouTube, YouTube Music, Reddit)
│       └── build-devanced.yml          # De-Vanced builder (Google Photos)
├── config/
│   ├── patch-versions.json             # Tracked stable patch, APK & MicroG-RE versions
│   ├── morphe/                         # Patch options & root module template (Morphe apps)
│   └── devanced/                       # Patch options & root module template (Google Photos)
├── scripts/
│   ├── morphe.mjs                      # Core downloader, patcher, ABI stripper & root packager
│   ├── devanced-builder.mjs            # De-Vanced wrapper around morphe.mjs
│   ├── builder-common.mjs              # Shared CLI wrapper & release-notes helpers
│   ├── check.mjs                       # Offline validation & hygiene test suite (`npm run check`)
│   ├── status.mjs                      # Project status dashboard (`npm run status`)
│   ├── apkmirror_download.py           # APKMirror downloader
│   ├── apkpure_api_download.py         # APKPure API downloader
│   └── apkpure_download.py             # APKPure web fallback downloader
├── package.json
└── requirements.txt
```

---

## Customizing & Extending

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
