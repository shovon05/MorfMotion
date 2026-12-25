<div align="center">

# MorfMotion

**Automated Non-Root Android Binary Patching & Verified Release Pipeline**

`arm64-v8a` · **Stable Recommended Targets** · **Developer-Cert Pinned** · **Private-Key Signed**

[![Bi-Monthly Stable Sync & Builder](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml)
[![Community Builds](https://github.com/shovon05/MorfMotion/actions/workflows/explore-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/explore-build.yml)
[![CI Verification](https://github.com/shovon05/MorfMotion/actions/workflows/ci.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/ci.yml)

[Searchable App Catalog](https://shovon05.github.io/MorfMotion/) ·
[Favourites Release (`auto-release`)](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) ·
[Community Release (`explore-release`)](https://github.com/shovon05/MorfMotion/releases/tag/explore-release) ·
[Workflows](https://github.com/shovon05/MorfMotion/actions)

</div>

---

## Overview

**MorfMotion** is a declarative, zero-touch CI/CD pipeline that tracks upstream Android patch ecosystems, acquires exact recommended stock APKs across six fallback mirrors, verifies original developer signing certificates prior to patching, applies curated non-root patches plus deterministic ELF/DEX post-processors, re-signs artifacts with an ephemeral private keystore, and publishes cryptographically verified releases.

All builds target **`arm64-v8a`**, require **no root access**, and pin exclusively to **stable patch bundles** and **non-experimental recommended APK versions**.

---

## Where to Download

MorfMotion maintains two isolated release channels and one searchable web catalog generated from live release metadata (`docs/catalog.json`):

| Surface | Purpose |
| :--- | :--- |
| [**Searchable Web Catalog**](https://shovon05.github.io/MorfMotion/) | Instant search and filtering across every Favourite and Community build, with direct APK links, official app pages, presets, and MicroG-RE links. |
| [**`auto-release`**](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) | Production Track A builds: YouTube, YouTube Music, Reddit, Google Photos, Truecaller, InShot, and official MicroG-RE. |
| [**`explore-release`**](https://github.com/shovon05/MorfMotion/releases/tag/explore-release) | Experimental Track B builds covering curated community suites (including Neptune Discord with launcher name `Discord`, Google Photos Aurora, Hush Meta, Spotify, and Piko X/Twitter) plus auto-discovered `awesome-morphe` targets. |

> **First-time setup:** Install **MicroG-RE** from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) before signing in to apps marked *Requires MicroG-RE*. Optional in-app configuration exports are maintained under [`presets/`](presets/) (`YouTube.txt`, `Music.txt`, `Reddit.txt`, `Truecaller.txt`, `Discord.json`), and Track A apps support automated OTA tracking via `npm run obtainium`.

---

## Architecture

```mermaid
flowchart LR
    A["Schedule / Watchdog / Dispatch"] --> B["Asia/Dhaka Schedule Guard"]
    B -->|Non-target day| C["Exit Cleanly"]
    B -->|Due or Manual| D["Resolve Upstream Releases & Live Assets"]
    D -->|Up to date| C
    D -->|Updated or Missing| E["Sync Options & Probe CLI Linkage"]
    E --> F["Acquire Stock APKs (6 Mirrors) & Verify Cert"]
    F --> G["Patch + ELF/DEX Fix + Sign & ApkVerifier"]
    G --> H["Atomic Publish & Refresh Web Catalog"]
```

| Pillar | Implementation |
| :--- | :--- |
| **Multi-Ecosystem Orchestration** | Unified runner ([`scripts/morphe.mjs`](scripts/morphe.mjs)) and shared wrapper ([`scripts/builder-common.mjs`](scripts/builder-common.mjs)) coordinating **Morphe**, **De-Vanced**, **Heval**, **MightyMichs**, and **MicroG-RE** through reusable workflows. |
| **Deterministic ELF/DEX Post-Fixers** | Native ELF32/ELF64 PLT patching ([`inshot-fix.mjs`](scripts/inshot-fix.mjs)), Dalvik Play Integrity normalization & duplicate suppression ([`reddit-dex-fix.mjs`](scripts/reddit-dex-fix.mjs)), and `Registry.encoded()` default rewriting ([`truecaller-fix.mjs`](scripts/truecaller-fix.mjs)). |
| **6-Source APK Acquisition** | Cascading resolver (`APKMirror` → `APKPure` / catalog API → `Uptodown` → `DivxLand` → `APKCombo` → `Google Play` exact-`versionCode` delivery) with strict version validation and fresh-download retry on fingerprint mismatches. |
| **Supply-Chain Verification** | Pre-patch developer certificate pinning ([`config/apk-signers.json`](config/apk-signers.json), [`scripts/apk-signer.mjs`](scripts/apk-signer.mjs)) across base and split APKs, JVM linkage probe ([`scripts/compat-probe.mjs`](scripts/compat-probe.mjs)), SHA-256 verification, and `ApkVerifier` checks. |
| **Unified Release & Catalog Engine** | Shared metadata and formatting module ([`.github/scripts/catalog-meta.mjs`](.github/scripts/catalog-meta.mjs)) powering `auto-release`, `explore-release`, `EXPLORE_CATALOG.md`, and the GitHub Pages catalog ([`docs/index.html`](docs/index.html)). |

---

## Release Tracks & Automation

| Track | Tag | Schedule (`Asia/Dhaka`) | Ecosystems |
| :--- | :--- | :--- | :--- |
| **Track A — Favourites** | [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) | 15th & last calendar day, `23:50` (`17:50 UTC`) | `MorpheApp/morphe-patches`, `RookieEnough/De-Vanced`, `heval99/Heval-Morphe-Patches`, `mich111discord/MightyMichs-Patches`, `MorpheApp/MicroG-RE` |
| **Track B — Community** | [`explore-release`](https://github.com/shovon05/MorfMotion/releases/tag/explore-release) | Last calendar day, `14:00` (`08:00 UTC`) | Curated third-party `.mpp` repos + auto-discovered [`awesome-morphe`](https://github.com/nvbangg/awesome-morphe) targets sharded into bounded batches |

- **Idempotent State Tracking:** Track A compares upstream `/releases/latest` against `config/patch-versions.json` and live release assets; Track B tracks per-target state in `config/community-state.json` and `config/community-discovered.json` with hard package exclusion for Track A apps.
- **Schedule Reliability:** [`schedule-guard.mjs`](.github/scripts/schedule-guard.mjs) resolves month-end boundaries in `Asia/Dhaka`, and [`schedule-watchdog.yml`](.github/workflows/schedule-watchdog.yml) recovers delayed or missed cron triggers every 3 hours.
- **Atomic Publishing:** Assets are uploaded before release notes are edited, stale assets are pruned only after successful upload, and Track B publishes only when every matrix batch succeeds.
- **Side-by-Side Co-Existence:** Supported clone builds (`Hush*`, `Neptune Discord` with launcher name `Discord`, `Photos Aurora`, `PixelBoard`, `microG Maps`, `Chrome Morphe`) use distinct package names so stock installs remain intact.

---

## Binary Instrumentation Notes

- **Reddit ([`scripts/reddit-dex-fix.mjs`](scripts/reddit-dex-fix.mjs)):** Suppresses conflicting universal duplicate patches and enforces `Change installer source` (`com.android.vending`) + `Spoof signature` for Play Integrity compatibility *(username/email sign-in works; Google SSO remains gated on non-root builds)*.
- **Truecaller ([`scripts/truecaller-fix.mjs`](scripts/truecaller-fix.mjs)):** Rewrites `Registry.encoded()` defaults in DEX so every required clean-UI and anti-upsell toggle ships enabled on fresh installs while remaining user-toggleable under **Settings → Patch settings**. Requires **MicroG-RE** for Google sign-in, Drive backup, and FCM; initial phone OTP remains subject to server-side Play Integrity.
- **InShot ([`scripts/inshot-fix.mjs`](scripts/inshot-fix.mjs)):** Performs deterministic ELF32/ELF64 PLT disassembly across `arm64-v8a` and `armeabi-v7a` `libisvideoengine.so` to neutralize `kill(getpid(), 9)` tamper checks and unlock offline Pro editing, filters, watermark removal, and HD export *(cloud AI endpoints remain server-verified)*.

---

## Local CLI & Verification

Requires **Node.js 22** in CI (≥ 20 locally), **Java 21+**, and **Python 3.12** (`pip install -r requirements.txt`).

| Command | Purpose |
| :--- | :--- |
| `npm run status` | Inspect tracked upstream versions, patch counts, cache, and outputs |
| `npm run check` | Run offline verification suite (syntax, Python compile, JSON schema, signer registry, workflows, unit tests) |
| `npm run catalog` | Regenerate `docs/catalog.json` from live GitHub releases (`gh`) |
| `npm run obtainium` | Generate Obtainium OTA deep links (`--json` for raw configs) for Track A apps |
| `npm run compat` | Probe `morphe-cli` ↔ `.mpp` JVM linkage compatibility |
| `npm run versions` | Query Morphe CLI, patch bundles, and recommended APK versions |
| `npm run options` | Regenerate `config/morphe/*-options.json` |
| `npm run build` | Build Morphe targets (`youtube`, `youtube-music`, `reddit`) |
| `npm run photos` / `truecaller` / `inshot` | Build Google Photos, Truecaller, or InShot locally |
| `npm run explore -- list` | List all curated and auto-discovered Track B targets |

---

## Repository Layout

```text
.
├── .github/
│   ├── scripts/
│   │   ├── build-catalog-site.mjs      # Generates docs/catalog.json for GitHub Pages
│   │   ├── catalog-meta.mjs            # Canonical release rows, official URLs, presets & MicroG links
│   │   ├── list-patches.mjs            # GitHub Step Summary patch table renderer
│   │   ├── publish-explore-release.mjs # Aggregates & publishes prerelease `explore-release`
│   │   ├── publish-release.mjs         # Unified single-table publisher for `auto-release`
│   │   ├── release-notes.mjs           # Generates Track A Morphe build notes
│   │   ├── restore-morphe-keystore.sh  # Restores & normalizes PKCS12/JKS/BKS keystores
│   │   └── schedule-guard.mjs          # Asia/Dhaka bi-monthly & month-end schedule guard
│   └── workflows/
│       ├── sync-and-build.yml          # Track A orchestrator
│       ├── explore-build.yml           # Track B sharded matrix builder
│       ├── schedule-watchdog.yml       # Missed-schedule recovery dispatcher
│       ├── ci.yml                      # Push/PR verification (`npm run check` + `shellcheck`)
│       └── build{,-devanced,-heval,-mightymich}.yml
├── assets/icons/                       # Extracted launcher icons
├── config/                             # Pinned signers, version state & patch options
├── docs/                               # GitHub Pages searchable catalog (`index.html`, `catalog.json`)
├── presets/                            # Personal in-app settings exports (.txt / .json)
├── scripts/                            # Core orchestrator, builders, downloaders & ELF/DEX fixers
├── package.json
└── requirements.txt
```

---

## Extending & Security Model

- **Adding Targets:** Register built-in Morphe targets in `scripts/morphe.mjs`, external repos via a `scripts/<name>-builder.mjs` adapter over `scripts/builder-common.mjs`, or let `scripts/discover-community.mjs` auto-discover `.mpp`-shipping repos from `awesome-morphe`.
- **Signing Secrets:** Credentials remain strictly inside **GitHub Actions Encrypted Secrets** (enforced by `scripts/check.mjs` and `.gitignore`): `KEYSTORE_B64` (required), `KEYSTORE_ENTRY_PASSWORD` (required), `KEYSTORE_ALIAS` (recommended), and `KEYSTORE_PASSWORD` (optional for passwordless BKS stores).

---

## Acknowledgments

- Automation foundation: [mistu01/Morph](https://github.com/mistu01/Morph)
- Core CLI, patches & GMS companion: [MorpheApp/morphe-cli](https://github.com/MorpheApp/morphe-cli), [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches), [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE)
- Patch suites: [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced), [heval99/Heval-Morphe-Patches](https://github.com/heval99/Heval-Morphe-Patches), [mich111discord/MightyMichs-Patches](https://github.com/mich111discord/MightyMichs-Patches), [skmedix/Neptune-Patches](https://github.com/skmedix/Neptune-Patches), [k4z3x0r/kazexor-patches](https://github.com/k4z3x0r/kazexor-patches), and [JoFSlash/morphe-patches](https://github.com/JoFSlash/morphe-patches)
