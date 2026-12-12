
<div align="center">

# MorfMotion

**Automated Non-Root Android Binary Patching & Bi-Monthly Release Pipeline (`arm64-v8a` · Always Stable)**  
Zero-touch CI/CD orchestration combining upstream patch bundles, deterministic ELF/DEX post-patch instrumentation, multi-mirror APK acquisition, and reproducible private-key release signing.

[![Bi-Monthly Stable Sync & Builder](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml)
[![Latest Release](https://img.shields.io/github/v/release/shovon05/MorfMotion?label=auto-release&color=2563eb)](https://github.com/shovon05/MorfMotion/releases/tag/auto-release)
[![Arch](https://img.shields.io/badge/ABI-arm64--v8a%20only-059669)](#production-targets)
[![Policy](https://img.shields.io/badge/policy-stable%20recommended%20only-1d4ed8)](#bi-monthly-automation-pipeline)

[Latest Signed APKs](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) · [Workflow Runs](https://github.com/shovon05/MorfMotion/actions) · [Report an Issue](https://github.com/shovon05/MorfMotion/issues)

</div>

---

## Overview

**MorfMotion** is a personal automation and Android reverse-engineering engineering project built to eliminate manual APK patching while maintaining strict stability, security, and binary integrity guarantees.

Rather than relying on brittle manual builds or root modules, MorfMotion operates as a declarative, scheduled CI/CD system that monitors five upstream release feeds twice a month, resolves exact recommended APK builds across four fallback mirrors, applies curated non-root patch suites, runs custom **Java/Node.js ELF and DEX bytecode post-processors**, signs outputs with an ephemeral private keystore, and publishes verified artifacts alongside official **MicroG-RE** into [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release).

### Key Engineering Highlights

- **Multi-Ecosystem Orchestration:** Unified runner ([`scripts/morphe.mjs`](scripts/morphe.mjs)) and plugin-style builder wrappers ([`scripts/builder-common.mjs`](scripts/builder-common.mjs)) coordinating **4 independent patch sources** (`Morphe`, `De-Vanced`, `Heval`, `MightyMichs`) and official `MicroG-RE` through reusable GitHub Actions workflows.
- **Deterministic Post-Patch Binary Remediation:** Custom post-processors resolve re-signing crashes and upstream patch edge cases directly in compiled `.so` libraries and Dalvik `.dex` bytecode before final APK signing:
  - **Native ELF32/ELF64 PLT Patching** ([`scripts/inshot-fix.mjs`](scripts/inshot-fix.mjs)) — Parses ELF headers, section tables, `.rela.plt`/`.rel.plt`, and AArch64 ADRP+ADD / Thumb-2 PLT stubs inside `libisvideoengine.so` (`arm64-v8a` & `armeabi-v7a`) to neutralize signature-tamper `kill(getpid(), 9)` calls and force Pro entitlement continuity.
  - **Dalvik Bytecode & Duplicate-Patch Hardening** ([`scripts/reddit-dex-fix.mjs`](scripts/reddit-dex-fix.mjs), [`scripts/truecaller-fix.mjs`](scripts/truecaller-fix.mjs)) — Normalizes Play Integrity installer checks (`com.android.vending`), suppresses conflicting universal patch indices (`--di=<index>`), rewrites encoded preference defaults (`Registry.encoded()`), and cryptographically validates every re-signed APK via `ApkVerifier`.
- **Resilient APK Acquisition Engine:** Cascading downloader (`APKMirror` → `APKPure` / catalog API → `Uptodown` → `DivxLand`) with exact recommended-version pinning (`apk_fallback_to_latest: false`), ABI/`versionCode` manifest verification, and HTTP retry backoff.
- **Supply-Chain & Keystore Hygiene:** Transient keystore restoration (`PKCS12`/`JKS`/`BKS` → normalized `.bks` with `0600` permissions inside ephemeral `.secrets/`), SHA-256 verification on upstream `MicroG-RE`, and an offline static, schema, YAML, and unit test suite (`npm run check`).

---

## Production Targets

All production artifacts target **`arm64-v8a`**, require **no root access**, and pin exclusively to **stable patch bundles** and **non-experimental recommended APK releases**:

| App | Package Name | Upstream APK Source* | Patch Ecosystem (Stable Only) | MicroG-RE |
| :--- | :--- | :--- | :--- | :---: |
| **YouTube** | `com.google.android.youtube` | **APKMirror** (`google-inc/youtube`) | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Required |
| **YouTube Music** | `com.google.android.apps.youtube.music` | **APKMirror** (`google-inc/youtube-music`) | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Required |
| **Reddit** | `com.reddit.frontpage` | **APKMirror** (`redditinc/reddit`) | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | — |
| **Google Photos** | `com.google.android.apps.photos` | **APKMirror** (`google-inc/google-photos`) | [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced) | Required |
| **Truecaller** | `com.truecaller` | **APKMirror** (`true-software-scandinavia-ab/truecaller-caller-id-block`) | [heval99/Heval-Morphe-Patches](https://github.com/heval99/Heval-Morphe-Patches) | Required |
| **InShot** | `com.camerasideas.instashot` | **APKMirror** (`inshot-inc/inshot-video-editor-photo-editor`) | [mich111discord/MightyMichs-Patches](https://github.com/mich111discord/MightyMichs-Patches) | — |
| **MicroG-RE** *(Companion)* | `app.revanced.android.gms` | [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE/releases) (`icon-arm64-v8a`) | Official prebuilt stable APK (`SHA-256` verified) | — |

> \*Automatic fallback acquisition chain if primary mirror fails: `apkmirror` → `apkpure` → `uptodown` → `divxland`.

### Post-Patch Binary & Bytecode Instrumentation

- **Reddit ([`scripts/reddit-dex-fix.mjs`](scripts/reddit-dex-fix.mjs)):** Disables duplicate universal patches (`--di=<index>`) so package-scoped patches apply cleanly and enforces `Change installer source` (`com.android.vending`) + `Spoof signature` for Play Integrity sign-in compatibility *(sign in with username/email + password; Google SSO remains gated on non-root builds)*.
- **Truecaller ([`scripts/truecaller-fix.mjs`](scripts/truecaller-fix.mjs)):** Enables `GmsCore support`, `Spoof signature`, `Enable Premium`, ad/promotion removal, and anti-upsell UI patches while rewriting `Registry.encoded()` defaults in DEX so `truecaller.hide_profile_premium_banner` and `truecaller.disable_who_viewed_me` ship enabled out of the box (user-toggleable via **Settings → Patch settings**). Uses **MicroG-RE** for Google sign-in, Drive backup, and FCM notifications; initial phone OTP verification remains subject to server-side Play Integrity.
- **InShot ([`scripts/inshot-fix.mjs`](scripts/inshot-fix.mjs)):** Pairs `Unlock Premium` and `Fix video engine on re-sign` with deterministic ELF disassembly across both `arm64-v8a` and `armeabi-v7a` `libisvideoengine.so` libraries to NOP signature-check `kill(getpid(), 9)` traps and return `true` from the Pro entitlement check (`y0.u()Z`). Offline Pro editing, filters, HD export, watermark removal, and ad removal operate normally; cloud-authenticated AI endpoints remain server-verified.

> [!TIP]
> **First-Time Installation:** Install official `microg-*-icon-arm64-v8a.apk` from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) before signing in to **YouTube**, **YouTube Music**, **Google Photos**, or **Truecaller**.

---

## Bi-Monthly Automation Pipeline

The orchestrator ([`sync-and-build.yml`](.github/workflows/sync-and-build.yml)) runs automatically **twice per month** — on the **15th** and the **exact last calendar day of every month** (28th/29th in February, 30th in 30-day months, 31st in 31-day months) at **23:50 BST (`17:50 UTC`)**.

Because standard POSIX cron lacks a portable last-day-of-month specifier, GitHub Actions triggers on candidate days (`50 17 15,28,29,30,31 * *`) and evaluates [`schedule-guard.mjs`](.github/scripts/schedule-guard.mjs) in **`Asia/Dhaka` (`UTC+6`)** with a 3-hour runner queue jitter window before querying any upstream APIs.

```mermaid
flowchart LR
    A["Bi-Monthly Cron: 15th & Last Day<br/>23:50 BST (17:50 UTC) or Dispatch"] --> B["Schedule Window Guard<br/>(Asia/Dhaka & Leap-Year Check)"]
    B -->|Non-target day 28/29/30| C["Exit Early"]
    B -->|15th, Month-End, or Manual| D["Check Upstream Stable Releases<br/>(Morphe, De-Vanced, Heval, MightyMichs, MicroG-RE)"]
    D -->|Up-to-date & all assets present| C
    D -->|New release / missing asset / forced| E["Sync config/*-options.json<br/>& Commit State to main"]
    E --> F["Acquire Recommended arm64-v8a APKs<br/>Patch + ELF/DEX Fix + Private Key Sign"]
    F --> G["Publish Unified Release: auto-release<br/>(Signed APKs, MicroG-RE, SHA-256 Checksums)"]
```

1. **Idempotent Change Detection:** Queries GitHub `/releases/latest` (ignoring drafts and prereleases) and cross-checks `config/patch-versions.json` plus live assets on [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release). Only builders with upstream updates or missing assets execute.
2. **State & Option Sync:** Refreshes `config/*-options.json` via `morphe-cli` while preserving customized preferences, and commits updated manifests back to `main`.
3. **Isolated Reusable Builders:** Executes sequential reusable workflow jobs ([`build.yml`](.github/workflows/build.yml), [`build-devanced.yml`](.github/workflows/build-devanced.yml), [`build-heval.yml`](.github/workflows/build-heval.yml), [`build-mightymich.yml`](.github/workflows/build-mightymich.yml)), stripping unused ABIs (`--striplibs arm64-v8a`).
4. **Atomic Multi-Section Publishing:** Merges each builder's release notes, signing certificate fingerprint, and collapsible SHA-256 table via [`.github/scripts/publish-release.mjs`](.github/scripts/publish-release.mjs) while pruning stale prior versions of rebuilt targets only.

---

## Community Explorer Showcase (`explore-release` — Separate Showcase)

Alongside the strictly curated bi-monthly production apps on `auto-release`, [`explore-build.yml`](.github/workflows/explore-build.yml) provides a **completely isolated on-demand test release** ([`explore-release`](https://github.com/shovon05/MorfMotion/releases/tag/explore-release)) building **36 curated apps across 21 upstream community patch repositories** organized into 8 parallel batches:

- **Zero Production Interference:** `workflow_dispatch` only — never runs on the bi-monthly cron schedule, never alters `config/patch-versions.json`, and never overwrites `auto-release`.
- **Safe Side-by-Side Co-Existence:** Supported Meta, Google, and chat targets (`HushMessenger`, `HushFacebook`, `HushGram`, `HushThreads`, `HushPinterest`, `Venus Discord`, `PixelBoard`, `microG Maps`, `Chrome Morphe`) ship with **clone package names** enabled so your stock apps and daily chats remain intact.
- **Included Community Ecosystems:**
  - **Social & Messaging:** `SysAdminDoc/Hush*` (`Messenger`, `Facebook`, `Instagram`, `Threads`, `TikTok`, `Pinterest`, `Telegram`), `VenusIsJaded/Venus-Patches` (`Discord`), `crimera/piko` (`X / Twitter`), `wchill/patcheddit` (`Sync for Reddit`), `arandomhooman/hoomans-morphe-patches` (`Twitch`), `hxreborn/morphe-patches` (`Viber`, `BeReal`)
  - **Keyboard, Navigation & Browsers:** `Akshayykadam/PixelBoard` (`Gboard AI & Rambler`), `bearinmindcat/morphe-patches` (`microG Maps`, `De-Waze`), `matthewclso/chrome-morphe` (`Chrome Morphe`), `heval99/Heval-Morphe-Patches` (`Brave`, `Firefox`)
  - **Music, Sports, Creative & Power Tools:** `spicetify/morphe-patches` (`Spotify`), `kondratjev/morphe-patches` (`SoundCloud`), `mich111discord/MightyMichs-Patches` (`Lightroom`, `Photoshop Express`, `Duolingo`), `heval99/Heval-Morphe-Patches` (`Shazam`, `SofaScore`, `FotMob`, `CamScanner`, `Smart Launcher`, `Niagara Launcher`), `hxreborn/morphe-patches` (`Proton VPN`, `Proton Mail`, `ReadEra`, `TradingView`), `RookieEnough/De-Vanced` (`Strava`), `rushiforai/morphe-patches` (`MacroDroid`)

*(Production bi-monthly targets stay limited to the 6 core apps + `MicroG-RE` unless explicitly promoted.)*

---

## Local CLI & Verification

Requires **Node.js ≥ 20**, **Java 21**, and **Python 3.12** (`pip install -r requirements.txt`; the pinned `apkpure==0.3.0` requires Python ≥3.12).

| Command | Purpose |
| :--- | :--- |
| `npm run status` | Inspect tracked upstream versions, per-app enabled/disabled patch counts, cache, and build outputs |
| `npm run check` | Run offline verification suite (`.mjs` syntax, Python compile, JSON schema, keystore privacy, YAML/cron guard, unit tests) |
| `npm run versions` | Query Morphe CLI, patch repos, and stable recommended APK versions |
| `npm run options` | Regenerate `config/morphe/*-options.json` using current patch bundles |
| `npm run build` | Build Morphe targets (`youtube`, `youtube-music`, `reddit`) into `output/` |
| `npm run photos` | Build Google Photos via De-Vanced (`scripts/devanced-builder.mjs`) |
| `npm run truecaller` | Build Truecaller via Heval (`scripts/heval-builder.mjs`) |
| `npm run inshot` | Build InShot via MightyMichs (`scripts/mightymich-builder.mjs`) |
| `npm run explore -- list` | List all 36 curated Community Explorer targets across 8 thematic batches |

Builder-level aliases (`npm run devanced`, `npm run heval`, `npm run mightymich`) also accept `--target <id>` so new apps from those repositories can be tested without duplicating scaffolding.

---

## Repository Layout

```text
.
├── .github/
│   ├── scripts/
│   │   ├── list-patches.mjs            # Renders per-package GitHub Step Summary tables
│   │   ├── publish-explore-release.mjs # Aggregates & publishes separate prerelease `explore-release`
│   │   ├── publish-release.mjs         # Atomic GitHub Release merger & stale-asset pruner
│   │   ├── release-notes.mjs           # Generates Markdown build tables & SHA-256 checksums
│   │   ├── restore-morphe-keystore.sh  # Restores & normalizes PKCS12/JKS/BKS keystores to .bks
│   │   └── schedule-guard.mjs          # Enforces 15th & exact last-day-of-month cron gate (Asia/Dhaka)
│   └── workflows/
│       ├── sync-and-build.yml          # Bi-monthly stable orchestrator (15th & month-end, 23:50 BST)
│       ├── explore-build.yml           # On-demand Community Explorer matrix (`explore-release`)
│       ├── build.yml                   # Morphe builder (YouTube, YouTube Music, Reddit)
│       ├── build-devanced.yml          # De-Vanced builder (Google Photos)
│       ├── build-heval.yml             # Heval builder (Truecaller)
│       └── build-mightymich.yml        # MightyMichs builder (InShot)
├── config/
│   ├── patch-versions.json             # Persisted upstream release state
│   ├── morphe/                         # Patch options (YouTube, YouTube Music, Reddit)
│   ├── devanced/                       # Patch options (Google Photos)
│   ├── heval/                          # Patch options (Truecaller)
│   └── mightymich/                     # Patch options (InShot)
├── presets/                            # Personal in-app settings export presets (.txt)
├── scripts/
│   ├── morphe.mjs                      # Core tool manager, multi-mirror downloader, patcher & ABI stripper
│   ├── builder-common.mjs              # Shared CLI delegation & release-notes engine
│   ├── explore-builder.mjs             # Curated 36-app Community Explorer showcase builder (`explore-release`)
│   ├── devanced-builder.mjs            # De-Vanced adapter
│   ├── heval-builder.mjs               # Heval adapter
│   ├── mightymich-builder.mjs          # MightyMichs adapter
│   ├── reddit-dex-fix.mjs              # Reddit Play Integrity & installer spoofing fix
│   ├── truecaller-fix.mjs              # Truecaller HevalControls Registry.encoded() default fix
│   ├── inshot-fix.mjs                  # InShot ELF32/ELF64 libisvideoengine.so & Pro gate fix
│   ├── check.mjs                       # Offline validation & unit test suite
│   ├── status.mjs                      # CLI workspace & target inspection dashboard
│   ├── apkmirror_download.py           # APKMirror variant/bundle resolver & downloader
│   ├── apkpure_api_download.py         # APKPure versionCode-aware catalog downloader
│   └── apkpure_download.py             # APKPure web fallback downloader
├── package.json
└── requirements.txt
```

---

## Extending & Security Model

### Adding New App Targets
1. **Built-in Morphe targets:** Register the app entry in `morpheAppConfigs` inside [`scripts/morphe.mjs`](scripts/morphe.mjs) and run `node scripts/morphe.mjs options --target <id>`.
2. **External Morphe-compatible patch repos:** Add a `scripts/<name>-builder.mjs` adapter using `externalPatchAppConfigs(...)` and [`scripts/builder-common.mjs`](scripts/builder-common.mjs) (modelled after [`scripts/heval-builder.mjs`](scripts/heval-builder.mjs)).
3. Both [`scripts/status.mjs`](scripts/status.mjs) and [`.github/scripts/list-patches.mjs`](.github/scripts/list-patches.mjs) automatically discover registered targets at runtime.

### Private Signing Keystore Setup
Signing credentials stay strictly isolated inside **GitHub Actions Encrypted Secrets** (enforced offline by `scripts/check.mjs` and `.gitignore`):

| Secret | Required | Description |
| :--- | :---: | :--- |
| `KEYSTORE_B64` | Yes | Base64-encoded `PKCS12`, `JKS`, or `BKS` keystore (`base64 -i morphe.keystore \| tr -d '\n'`) |
| `KEYSTORE_ALIAS` | Recommended | Key entry alias (auto-resolved when single key entry exists) |
| `KEYSTORE_ENTRY_PASSWORD` | Yes | Key entry password |
| `KEYSTORE_PASSWORD` | Optional | Container password (can be omitted for passwordless BKS stores) |

---

## Acknowledgments

- Upstream automation foundation: [mistu01/Morph](https://github.com/mistu01/Morph)
- Patching CLI & core patches: [MorpheApp/morphe-cli](https://github.com/MorpheApp/morphe-cli) & [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches)
- Non-root GMS companion: [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE)
- Third-party patch suites: [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced), [heval99/Heval-Morphe-Patches](https://github.com/heval99/Heval-Morphe-Patches), and [mich111discord/MightyMichs-Patches](https://github.com/mich111discord/MightyMichs-Patches)
