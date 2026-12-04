<div align="center">

# MorfMotion

**Personal automated Android APK patcher & root-module pipeline (`arm64-v8a` · Latest Compatible)**  
Built for my own daily driver setup so I never have to patch APKs manually.

[![15-Day Stable Sync & Builder](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml)
[![Latest Release](https://img.shields.io/github/v/release/shovon05/MorfMotion?label=auto-release&color=blue)](https://github.com/shovon05/MorfMotion/releases/tag/auto-release)
[![Arch](https://img.shields.io/badge/arch-arm64--v8a%20only-059669)](#target-apps--sources)
[![Variants](https://img.shields.io/badge/variants-APK%20%2B%20Root%20Module-7c3aed)](#how-it-works)

[Download Latest Releases](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) · [Workflow Runs](https://github.com/shovon05/MorfMotion/actions) · [Report an Issue](https://github.com/shovon05/MorfMotion/issues)

</div>

---

## About This Repo

I maintain **MorfMotion** primarily for **personal use**—to keep the Android apps I actually use updated on **latest patch-compatible** releases (both **non-root APKs** and **Magisk/KernelSU root modules**), signed with my own key, and bundled alongside **MicroG-RE** in a single GitHub Release.

- **Need the builds?** Grab the pre-built `arm64-v8a` APKs and `*-root-module.zip` Magisk/KernelSU modules from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release).
- **Spotted a bug or broken patch?** Open an [Issue](https://github.com/shovon05/MorfMotion/issues) or submit a pull request.
- **Want your own setup?** Fork the repo, add your keystore secrets, and adjust the JSON files in `config/`.

---

## Target Apps & Sources

The currently configured **`arm64-v8a`** targets build both **non-root patched APKs** and **Magisk/KernelSU root modules** (`*-root-module.zip`), plus **MicroG-RE** companion APK:

| App | Package Name | Stock / Upstream Source | Patch Source (Stable Only) | MicroG-RE Required |
| :--- | :--- | :--- | :--- | :---: |
| **YouTube** | `com.google.android.youtube` | **APKMirror** (`google-inc/youtube`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Non-root only |
| **YouTube Music** | `com.google.android.apps.youtube.music` | **APKMirror** (`google-inc/youtube-music`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Non-root only |
| **Reddit** | `com.reddit.frontpage` | **APKMirror** (`redditinc/reddit`, `arm64-v8a`)* | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | No |
| **Google Photos** | `com.google.android.apps.photos` | **APKMirror** (`google-inc/google-photos`, `arm64-v8a`)* | [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced) | Non-root only |
| **MicroG-RE** *(Companion)* | `app.revanced.android.gms` | [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE/releases) (`icon-arm64-v8a`) | Official prebuilt stable APK | — |

> *Fallback chain if APKMirror fails: `apkmirror` → `apkpure` → `uptodown` → `divxland`. Runs include the latest experimental patch-compatible targets (`MORPHE_INCLUDE_EXPERIMENTAL_TARGETS=1`) and check for newer Google Photos APKs every 15 days.

> [!NOTE]
> **Reddit Sign-In (Root vs Non-Root):**
> - **Rooted devices (Recommended for Google SSO / Play Integrity):** Flash `reddit-*-root-module.zip` in Magisk / KernelSU / APatch. It registers the stock Play-signed package and bind-mounts the patched APK over it so Reddit sign-in works natively.
> - **Non-Root APK (`reddit-*-patched.apk`):** MorfMotion automatically disables the conflicting universal `Spoof signature` patch (`--di=...`) while keeping Reddit's own signature/installer fix enabled. Sign in using **username/email + password** (Google SSO is blocked by Play Integrity on non-root patched APKs).

> [!TIP]
> **First-Time Non-Root Setup:** Install `microg-*-icon-arm64-v8a.apk` from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) before signing in to non-root **YouTube**, **YouTube Music**, or **Google Photos**.

---

## How It Works

The orchestrator workflow ([`sync-and-build.yml`](.github/workflows/sync-and-build.yml)) runs every **15 days** (`50 17 1,16 * *` — **23:50 BST / 17:50 UTC** on the 1st and 16th of each month):

```mermaid
flowchart LR
    A["15-Day Cron (1st & 16th, 23:50 BST)<br/>or Manual Dispatch"] --> B["Check Upstream Releases & Latest APKs<br/>(Morphe, De-Vanced, Google Photos, MicroG-RE)"]
    B -->|No update & assets complete| C["Skip Run"]
    B -->|Update found / Forced| D["Refresh config/*-options.json<br/>& Commit to main"]
    D --> E["Download Latest Compatible arm64-v8a APKs,<br/>Patch APKs & Package Root Modules"]
    E --> F["Sign & Update Release: auto-release<br/>(APKs + Root Modules + MicroG-RE)"]
```

1. **Stable patch + APK check:** Queries GitHub's `/releases/latest` for `MorpheApp/morphe-patches`, `RookieEnough/De-Vanced`, and `MorpheApp/MicroG-RE`, plus checks for newer `Google Photos` APKs and verifies all APKs & `*-root-module.zip` files exist on `auto-release`.
2. **Skip when unchanged:** If nothing updated and all release assets exist, the workflow skips cleanly.
3. **Sync, patch & package (`arm64-v8a`):** Updates `config/` options, downloads latest patch-compatible `arm64-v8a` stock APKs, patches non-root APKs (`--striplibs arm64-v8a` + duplicate universal patch guard), packages Magisk/KernelSU root modules, and syncs `MicroG-RE`.
4. **Combined release:** Publishes all APKs, root modules, and `MicroG-RE` together with artifact sizes and collapsible SHA-256 checksums under [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release).

---

## Local CLI & Commands

Requires **Node.js ≥ 20**, **Java 21**, and **Python 3** (`pip install -r requirements.txt`).

| Command | Description |
| :--- | :--- |
| `npm run status` | Show tracked versions, per-app enabled/disabled patch counts, cache, and build outputs |
| `npm run check` | Run offline syntax, Python compile, JSON schema, template, workflow, and unit checks |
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
│       ├── sync-and-build.yml          # 15-day sync orchestrator (23:50 BST, + MicroG-RE sync)
│       ├── build.yml                   # Morphe builder (YouTube, YouTube Music, Reddit)
│       └── build-devanced.yml          # De-Vanced builder (Google Photos)
├── config/
│   ├── patch-versions.json             # Tracked patch, APK & MicroG-RE versions
│   ├── morphe/                         # Patch options & root module template (Morphe apps)
│   └── devanced/                       # Patch options & root module template (Google Photos)
├── scripts/
│   ├── morphe.mjs                      # Core downloader, patcher, ABI stripper & root packager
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
