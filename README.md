<div align="center">

# MorfMotion

**Zero-Touch Non-Root Android Binary Patching & Automated Release Pipeline**

`arm64-v8a` · **Stable Recommended Builds** · **ELF/DEX Post-Processing** · **Cryptographically Verified**

[![Bi-Monthly Stable Sync & Builder](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml)
[![Community Explorer](https://github.com/shovon05/MorfMotion/actions/workflows/explore-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/explore-build.yml)
[![CI Verification](https://github.com/shovon05/MorfMotion/actions/workflows/ci.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/ci.yml)
[![Latest Release](https://img.shields.io/github/v/release/shovon05/MorfMotion?label=auto-release&color=2563eb)](https://github.com/shovon05/MorfMotion/releases/tag/auto-release)
[![Arch](https://img.shields.io/badge/ABI-arm64--v8a%20only-059669)](#production-targets)
[![Policy](https://img.shields.io/badge/policy-stable%20recommended%20only-1d4ed8)](#automation-pipeline)

[Latest Signed APKs (`auto-release`)](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) ·
[Community Builds (`explore-release`)](https://github.com/shovon05/MorfMotion/releases/tag/explore-release) ·
[Obtainium OTA Updates](#obtainium-auto-updates) ·
[Workflow Runs](https://github.com/shovon05/MorfMotion/actions)

</div>

<details>
<summary><strong>📑 Table of Contents</strong></summary>

- [Overview & Architecture](#overview--architecture)
- [Production Targets](#production-targets)
- [Obtainium Auto-Updates](#obtainium-auto-updates)
- [Automation Pipeline](#automation-pipeline)
- [Community Explorer Showcase](#community-explorer-showcase)
- [Local CLI & Verification](#local-cli--verification)
- [Repository Layout](#repository-layout)
- [Extending & Security Model](#extending--security-model)
- [Acknowledgments](#acknowledgments)

</details>

---

## Overview & Architecture

**MorfMotion** is an automated, declarative Android reverse-engineering and CI/CD release pipeline. It monitors upstream patch ecosystems, resolves exact recommended stock APKs across six fallback sources, verifies developer signing certificates before patching, applies curated non-root patches plus deterministic ELF/DEX post-processors, signs outputs with an ephemeral private keystore, and publishes verified artifacts alongside official **MicroG-RE**.

| Pillar | Implementation |
| :--- | :--- |
| **Multi-Ecosystem Orchestration** | Unified runner ([`scripts/morphe.mjs`](scripts/morphe.mjs)) and adapters ([`scripts/builder-common.mjs`](scripts/builder-common.mjs)) coordinating **Morphe**, **De-Vanced**, **Heval**, **MightyMichs**, and **MicroG-RE** via reusable workflows. |
| **Deterministic ELF/DEX Post-Fixers** | Native ELF32/ELF64 PLT patching ([`inshot-fix.mjs`](scripts/inshot-fix.mjs)), Dalvik Play Integrity normalization & duplicate universal suppression ([`reddit-dex-fix.mjs`](scripts/reddit-dex-fix.mjs)), and `Registry.encoded()` default rewriting ([`truecaller-fix.mjs`](scripts/truecaller-fix.mjs)). |
| **6-Source APK Acquisition** | Cascading resolver (`APKMirror` → `APKPure` / catalog API → `Uptodown` → `DivxLand` → `APKCombo` → `Google Play` exact-`versionCode` delivery) with ABI/manifest checks and fresh-original retry on cached fingerprint mismatches. |
| **End-to-End Supply-Chain Verification** | Pre-patch developer certificate pinning ([`config/apk-signers.json`](config/apk-signers.json), [`scripts/apk-signer.mjs`](scripts/apk-signer.mjs)) across base + split APKs, pre-flight CLI↔`.mpp` JVM linkage probe ([`scripts/compat-probe.mjs`](scripts/compat-probe.mjs)), SHA-256 tool/asset verification, and `ApkVerifier` v2/v3 output checks. |

---

## Production Targets

All **Track A** production artifacts target **`arm64-v8a`**, require **no root access**, and pin exclusively to **stable patch bundles** and **non-experimental recommended APK versions**:

| App | Upstream APK Source\* | Patch Ecosystem (Stable Only) | MicroG-RE |
| :--- | :--- | :--- | :---: |
| <img src="assets/icons/youtube.png" width="32" height="32" alt="YouTube" /><br>**YouTube**<br><code>com.google.android.youtube</code> | **APKMirror** (`google-inc/youtube`) | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Required |
| <img src="assets/icons/youtube-music.png" width="32" height="32" alt="YouTube Music" /><br>**YouTube Music**<br><code>com.google.android.apps.youtube.music</code> | **APKMirror** (`google-inc/youtube-music`) | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | Required |
| <img src="assets/icons/reddit.png" width="32" height="32" alt="Reddit" /><br>**Reddit**<br><code>com.reddit.frontpage</code> | **APKMirror** (`redditinc/reddit`) | [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches) | — |
| <img src="assets/icons/google-photos.png" width="32" height="32" alt="Google Photos" /><br>**Google Photos**<br><code>com.google.android.apps.photos</code> | **APKMirror** (`google-inc/google-photos`) | [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced) | Required |
| <img src="assets/icons/truecaller.png" width="32" height="32" alt="Truecaller" /><br>**Truecaller**<br><code>com.truecaller</code> | **APKMirror** (`true-software-scandinavia-ab/truecaller-caller-id-block`) | [heval99/Heval-Morphe-Patches](https://github.com/heval99/Heval-Morphe-Patches) | Required |
| <img src="assets/icons/inshot.png" width="32" height="32" alt="InShot" /><br>**InShot**<br><code>com.camerasideas.instashot</code> | **APKMirror** (`inshot-inc/inshot-video-editor-photo-editor`) | [mich111discord/MightyMichs-Patches](https://github.com/mich111discord/MightyMichs-Patches) | — |
| <img src="assets/icons/microg-re.png" width="32" height="32" alt="MicroG-RE" /><br>**MicroG-RE** *(Companion)*<br><code>app.revanced.android.gms</code> | [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE/releases) (`icon-arm64-v8a`) | Official prebuilt stable APK (`SHA-256` verified) | — |

> \*Automatic fallback acquisition chain if primary mirror fails: `apkmirror` → `apkpure` → `uptodown` → `divxland` → `apkcombo` → `googleplay`.

<details>
<summary><strong>🔬 Post-Patch Binary & Bytecode Instrumentation Details</strong></summary>

- **Reddit ([`scripts/reddit-dex-fix.mjs`](scripts/reddit-dex-fix.mjs)):** Suppresses conflicting duplicate universal patches (`--di=<index>`), enforces `Change installer source` (`com.android.vending`) + `Spoof signature` for Play Integrity sign-in compatibility *(sign in with username/email + password; Google SSO remains gated on non-root builds)*.
- **Truecaller ([`scripts/truecaller-fix.mjs`](scripts/truecaller-fix.mjs)):** Enables `GmsCore support`, `Spoof signature`, `Enable Premium`, ad/promotion removal, and anti-upsell patches while rewriting `Registry.encoded()` defaults in DEX so `truecaller.hide_profile_premium_banner` and `truecaller.disable_who_viewed_me` ship enabled out of the box (user-toggleable under **Settings → Patch settings**). Uses **MicroG-RE** for Google sign-in, Drive backup, and FCM; initial phone OTP remains subject to server-side Play Integrity.
- **InShot ([`scripts/inshot-fix.mjs`](scripts/inshot-fix.mjs)):** Pairs `Unlock Premium` and `Fix video engine on re-sign` with deterministic ELF32/ELF64 PLT disassembly across `arm64-v8a` and `armeabi-v7a` `libisvideoengine.so` to neutralize `kill(getpid(), 9)` tamper traps and force `true` on the Pro entitlement check (`y0.u()Z`). Offline Pro editing, filters, HD export, watermark removal, and ad removal work normally; cloud AI endpoints remain server-verified.

</details>

---

## Obtainium Auto-Updates

> [!TIP]
> **First-Time Installation:** Install **MicroG-RE** first from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) (or via the Obtainium link below) before signing in to **YouTube**, **YouTube Music**, **Google Photos**, or **Truecaller**.

Track [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) directly in [Obtainium](https://obtainium.imranr.dev/) (`npm run obtainium` regenerates this table):

| App | Package | Asset Filter | Obtainium |
| :--- | :--- | :--- | :---: |
| **YouTube** | `com.google.android.youtube` | `^youtube_.*\.apk$` | [Add to Obtainium](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.google.android.youtube%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2Fshovon05%2FMorfMotion%2Freleases%22%2C%22author%22%3A%22shovon05%22%2C%22name%22%3A%22YouTube%20(MorfMotion)%22%2C%22preferredApkIndex%22%3A0%2C%22additionalSettings%22%3A%22%7B%5C%22includePrereleases%5C%22%3Afalse%2C%5C%22fallbackToOlderReleases%5C%22%3Atrue%2C%5C%22filterReleaseTitlesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22filterReleaseNotesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22verifyLatestTag%5C%22%3Afalse%2C%5C%22sortMethodChoice%5C%22%3A%5C%22date%5C%22%2C%5C%22useLatestAssetDateAsReleaseDate%5C%22%3Afalse%2C%5C%22releaseTitleAsVersion%5C%22%3Afalse%2C%5C%22trackOnly%5C%22%3Afalse%2C%5C%22versionExtractionRegEx%5C%22%3A%5C%22(%5C%5C%5C%5Cd%2B(%3F%3A%5C%5C%5C%5C.%5C%5C%5C%5Cd%2B)%2B)%5C%22%2C%5C%22matchGroupToUse%5C%22%3A%5C%22%241%5C%22%2C%5C%22versionDetection%5C%22%3Atrue%2C%5C%22releaseDateAsVersion%5C%22%3Afalse%2C%5C%22useVersionCodeAsOSVersion%5C%22%3Afalse%2C%5C%22apkFilterRegEx%5C%22%3A%5C%22%5Eyoutube_.*%5C%5C%5C%5C.apk%24%5C%22%2C%5C%22invertAPKFilter%5C%22%3Afalse%2C%5C%22autoApkFilterByArch%5C%22%3Afalse%2C%5C%22appName%5C%22%3A%5C%22YouTube%20(MorfMotion)%5C%22%2C%5C%22appAuthor%5C%22%3A%5C%22shovon05%5C%22%2C%5C%22shizukuPretendToBeGooglePlay%5C%22%3Afalse%2C%5C%22allowInsecure%5C%22%3Afalse%2C%5C%22exemptFromBackgroundUpdates%5C%22%3Afalse%2C%5C%22skipUpdateNotifications%5C%22%3Afalse%2C%5C%22about%5C%22%3A%5C%22Tracked%20from%20shovon05%2FMorfMotion%20(auto-release)%5C%22%2C%5C%22refreshBeforeDownload%5C%22%3Afalse%2C%5C%22includeZips%5C%22%3Afalse%2C%5C%22zippedApkFilterRegEx%5C%22%3A%5C%22%5C%22%7D%22%7D) |
| **YouTube Music** | `com.google.android.apps.youtube.music` | `^youtube-music_.*\.apk$` | [Add to Obtainium](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.google.android.apps.youtube.music%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2Fshovon05%2FMorfMotion%2Freleases%22%2C%22author%22%3A%22shovon05%22%2C%22name%22%3A%22YouTube%20Music%20(MorfMotion)%22%2C%22preferredApkIndex%22%3A0%2C%22additionalSettings%22%3A%22%7B%5C%22includePrereleases%5C%22%3Afalse%2C%5C%22fallbackToOlderReleases%5C%22%3Atrue%2C%5C%22filterReleaseTitlesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22filterReleaseNotesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22verifyLatestTag%5C%22%3Afalse%2C%5C%22sortMethodChoice%5C%22%3A%5C%22date%5C%22%2C%5C%22useLatestAssetDateAsReleaseDate%5C%22%3Afalse%2C%5C%22releaseTitleAsVersion%5C%22%3Afalse%2C%5C%22trackOnly%5C%22%3Afalse%2C%5C%22versionExtractionRegEx%5C%22%3A%5C%22(%5C%5C%5C%5Cd%2B(%3F%3A%5C%5C%5C%5C.%5C%5C%5C%5Cd%2B)%2B)%5C%22%2C%5C%22matchGroupToUse%5C%22%3A%5C%22%241%5C%22%2C%5C%22versionDetection%5C%22%3Atrue%2C%5C%22releaseDateAsVersion%5C%22%3Afalse%2C%5C%22useVersionCodeAsOSVersion%5C%22%3Afalse%2C%5C%22apkFilterRegEx%5C%22%3A%5C%22%5Eyoutube-music_.*%5C%5C%5C%5C.apk%24%5C%22%2C%5C%22invertAPKFilter%5C%22%3Afalse%2C%5C%22autoApkFilterByArch%5C%22%3Afalse%2C%5C%22appName%5C%22%3A%5C%22YouTube%20Music%20(MorfMotion)%5C%22%2C%5C%22appAuthor%5C%22%3A%5C%22shovon05%5C%22%2C%5C%22shizukuPretendToBeGooglePlay%5C%22%3Afalse%2C%5C%22allowInsecure%5C%22%3Afalse%2C%5C%22exemptFromBackgroundUpdates%5C%22%3Afalse%2C%5C%22skipUpdateNotifications%5C%22%3Afalse%2C%5C%22about%5C%22%3A%5C%22Tracked%20from%20shovon05%2FMorfMotion%20(auto-release)%5C%22%2C%5C%22refreshBeforeDownload%5C%22%3Afalse%2C%5C%22includeZips%5C%22%3Afalse%2C%5C%22zippedApkFilterRegEx%5C%22%3A%5C%22%5C%22%7D%22%7D) |
| **Reddit** | `com.reddit.frontpage` | `^reddit_.*\.apk$` | [Add to Obtainium](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.reddit.frontpage%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2Fshovon05%2FMorfMotion%2Freleases%22%2C%22author%22%3A%22shovon05%22%2C%22name%22%3A%22Reddit%20(MorfMotion)%22%2C%22preferredApkIndex%22%3A0%2C%22additionalSettings%22%3A%22%7B%5C%22includePrereleases%5C%22%3Afalse%2C%5C%22fallbackToOlderReleases%5C%22%3Atrue%2C%5C%22filterReleaseTitlesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22filterReleaseNotesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22verifyLatestTag%5C%22%3Afalse%2C%5C%22sortMethodChoice%5C%22%3A%5C%22date%5C%22%2C%5C%22useLatestAssetDateAsReleaseDate%5C%22%3Afalse%2C%5C%22releaseTitleAsVersion%5C%22%3Afalse%2C%5C%22trackOnly%5C%22%3Afalse%2C%5C%22versionExtractionRegEx%5C%22%3A%5C%22(%5C%5C%5C%5Cd%2B(%3F%3A%5C%5C%5C%5C.%5C%5C%5C%5Cd%2B)%2B)%5C%22%2C%5C%22matchGroupToUse%5C%22%3A%5C%22%241%5C%22%2C%5C%22versionDetection%5C%22%3Atrue%2C%5C%22releaseDateAsVersion%5C%22%3Afalse%2C%5C%22useVersionCodeAsOSVersion%5C%22%3Afalse%2C%5C%22apkFilterRegEx%5C%22%3A%5C%22%5Ereddit_.*%5C%5C%5C%5C.apk%24%5C%22%2C%5C%22invertAPKFilter%5C%22%3Afalse%2C%5C%22autoApkFilterByArch%5C%22%3Afalse%2C%5C%22appName%5C%22%3A%5C%22Reddit%20(MorfMotion)%5C%22%2C%5C%22appAuthor%5C%22%3A%22shovon05%5C%22%2C%5C%22shizukuPretendToBeGooglePlay%5C%22%3Afalse%2C%5C%22allowInsecure%5C%22%3Afalse%2C%5C%22exemptFromBackgroundUpdates%5C%22%3Afalse%2C%5C%22skipUpdateNotifications%5C%22%3Afalse%2C%5C%22about%5C%22%3A%5C%22Tracked%20from%20shovon05%2FMorfMotion%20(auto-release)%5C%22%2C%5C%22refreshBeforeDownload%5C%22%3Afalse%2C%5C%22includeZips%5C%22%3Afalse%2C%5C%22zippedApkFilterRegEx%5C%22%3A%5C%22%5C%22%7D%22%7D) |
| **Google Photos** | `com.google.android.apps.photos` | `^google-photos_.*\.apk$` | [Add to Obtainium](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.google.android.apps.photos%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2Fshovon05%2FMorfMotion%2Freleases%22%2C%22author%22%3A%22shovon05%22%2C%22name%22%3A%22Google%20Photos%20(MorfMotion)%22%2C%22preferredApkIndex%22%3A0%2C%22additionalSettings%22%3A%22%7B%5C%22includePrereleases%5C%22%3Afalse%2C%5C%22fallbackToOlderReleases%5C%22%3Atrue%2C%5C%22filterReleaseTitlesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22filterReleaseNotesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22verifyLatestTag%5C%22%3Afalse%2C%5C%22sortMethodChoice%5C%22%3A%5C%22date%5C%22%2C%5C%22useLatestAssetDateAsReleaseDate%5C%22%3Afalse%2C%5C%22releaseTitleAsVersion%5C%22%3Afalse%2C%5C%22trackOnly%5C%22%3Afalse%2C%5C%22versionExtractionRegEx%5C%22%3A%5C%22(%5C%5C%5C%5Cd%2B(%3F%3A%5C%5C%5C%5C.%5C%5C%5C%5Cd%2B)%2B)%5C%22%2C%5C%22matchGroupToUse%5C%22%3A%5C%22%241%5C%22%2C%5C%22versionDetection%5C%22%3Atrue%2C%5C%22releaseDateAsVersion%5C%22%3Afalse%2C%5C%22useVersionCodeAsOSVersion%5C%22%3Afalse%2C%5C%22apkFilterRegEx%5C%22%3A%5C%22%5Egoogle-photos_.*%5C%5C%5C%5C.apk%24%5C%22%2C%5C%22invertAPKFilter%5C%22%3Afalse%2C%5C%22autoApkFilterByArch%5C%22%3Afalse%2C%5C%22appName%5C%22%3A%5C%22Google%20Photos%20(MorfMotion)%5C%22%2C%5C%22appAuthor%5C%22%3A%5C%22shovon05%5C%22%2C%5C%22shizukuPretendToBeGooglePlay%5C%22%3Afalse%2C%5C%22allowInsecure%5C%22%3Afalse%2C%5C%22exemptFromBackgroundUpdates%5C%22%3Afalse%2C%5C%22skipUpdateNotifications%5C%22%3Afalse%2C%5C%22about%5C%22%3A%5C%22Tracked%20from%20shovon05%2FMorfMotion%20(auto-release)%5C%22%2C%5C%22refreshBeforeDownload%5C%22%3Afalse%2C%5C%22includeZips%5C%22%3Afalse%2C%5C%22zippedApkFilterRegEx%5C%22%3A%5C%22%5C%22%7D%22%7D) |
| **Truecaller** | `com.truecaller` | `^truecaller_.*\.apk$` | [Add to Obtainium](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.truecaller%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2Fshovon05%2FMorfMotion%2Freleases%22%2C%22author%22%3A%22shovon05%22%2C%22name%22%3A%22Truecaller%20(MorfMotion)%22%2C%22preferredApkIndex%22%3A0%2C%22additionalSettings%22%3A%22%7B%5C%22includePrereleases%5C%22%3Afalse%2C%5C%22fallbackToOlderReleases%5C%22%3Atrue%2C%5C%22filterReleaseTitlesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22filterReleaseNotesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22verifyLatestTag%5C%22%3Afalse%2C%5C%22sortMethodChoice%5C%22%3A%5C%22date%5C%22%2C%5C%22useLatestAssetDateAsReleaseDate%5C%22%3Afalse%2C%5C%22releaseTitleAsVersion%5C%22%3Afalse%2C%5C%22trackOnly%5C%22%3Afalse%2C%5C%22versionExtractionRegEx%5C%22%3A%5C%22(%5C%5C%5C%5Cd%2B(%3F%3A%5C%5C%5C%5C.%5C%5C%5C%5Cd%2B)%2B)%5C%22%2C%5C%22matchGroupToUse%5C%22%3A%5C%22%241%5C%22%2C%5C%22versionDetection%5C%22%3Atrue%2C%5C%22releaseDateAsVersion%5C%22%3Afalse%2C%5C%22useVersionCodeAsOSVersion%5C%22%3Afalse%2C%5C%22apkFilterRegEx%5C%22%3A%5C%22%5Etruecaller_.*%5C%5C%5C%5C.apk%24%5C%22%2C%5C%22invertAPKFilter%5C%22%3Afalse%2C%5C%22autoApkFilterByArch%5C%22%3Afalse%2C%5C%22appName%5C%22%3A%5C%22Truecaller%20(MorfMotion)%5C%22%2C%5C%22appAuthor%5C%22%3A%5C%22shovon05%5C%22%2C%5C%22shizukuPretendToBeGooglePlay%5C%22%3Afalse%2C%5C%22allowInsecure%5C%22%3Afalse%2C%5C%22exemptFromBackgroundUpdates%5C%22%3Afalse%2C%5C%22skipUpdateNotifications%5C%22%3Afalse%2C%5C%22about%5C%22%3A%5C%22Tracked%20from%20shovon05%2FMorfMotion%20(auto-release)%5C%22%2C%5C%22refreshBeforeDownload%5C%22%3Afalse%2C%5C%22includeZips%5C%22%3Afalse%2C%5C%22zippedApkFilterRegEx%5C%22%3A%5C%22%5C%22%7D%22%7D) |
| **InShot** | `com.camerasideas.instashot` | `^inshot_.*\.apk$` | [Add to Obtainium](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.camerasideas.instashot%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2Fshovon05%2FMorfMotion%2Freleases%22%2C%22author%22%3A%22shovon05%22%2C%22name%22%3A%22InShot%20(MorfMotion)%22%2C%22preferredApkIndex%22%3A0%2C%22additionalSettings%22%3A%22%7B%5C%22includePrereleases%5C%22%3Afalse%2C%5C%22fallbackToOlderReleases%5C%22%3Atrue%2C%5C%22filterReleaseTitlesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22filterReleaseNotesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22verifyLatestTag%5C%22%3Afalse%2C%5C%22sortMethodChoice%5C%22%3A%5C%22date%5C%22%2C%5C%22useLatestAssetDateAsReleaseDate%5C%22%3Afalse%2C%5C%22releaseTitleAsVersion%5C%22%3Afalse%2C%5C%22trackOnly%5C%22%3Afalse%2C%5C%22versionExtractionRegEx%5C%22%3A%5C%22(%5C%5C%5C%5Cd%2B(%3F%3A%5C%5C%5C%5C.%5C%5C%5C%5Cd%2B)%2B)%5C%22%2C%5C%22matchGroupToUse%5C%22%3A%5C%22%241%5C%22%2C%5C%22versionDetection%5C%22%3Atrue%2C%5C%22releaseDateAsVersion%5C%22%3Afalse%2C%5C%22useVersionCodeAsOSVersion%5C%22%3Afalse%2C%5C%22apkFilterRegEx%5C%22%3A%5C%22%5Einshot_.*%5C%5C%5C%5C.apk%24%5C%22%2C%5C%22invertAPKFilter%5C%22%3Afalse%2C%5C%22autoApkFilterByArch%5C%22%3Afalse%2C%5C%22appName%5C%22%3A%5C%22InShot%20(MorfMotion)%5C%22%2C%5C%22appAuthor%5C%22%3A%5C%22shovon05%5C%22%2C%5C%22shizukuPretendToBeGooglePlay%5C%22%3Afalse%2C%5C%22allowInsecure%5C%22%3Afalse%2C%5C%22exemptFromBackgroundUpdates%5C%22%3Afalse%2C%5C%22skipUpdateNotifications%5C%22%3Afalse%2C%5C%22about%5C%22%3A%5C%22Tracked%20from%20shovon05%2FMorfMotion%20(auto-release)%5C%22%2C%5C%22refreshBeforeDownload%5C%22%3Afalse%2C%5C%22includeZips%5C%22%3Afalse%2C%5C%22zippedApkFilterRegEx%5C%22%3A%5C%22%5C%22%7D%22%7D) |
| **MicroG-RE** | `app.revanced.android.gms` | `^microg-re_.*\.apk$` | [Add to Obtainium](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22app.revanced.android.gms%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2Fshovon05%2FMorfMotion%2Freleases%22%2C%22author%22%3A%22shovon05%22%2C%22name%22%3A%22MicroG-RE%20(MorfMotion)%22%2C%22preferredApkIndex%22%3A0%2C%22additionalSettings%22%3A%22%7B%5C%22includePrereleases%5C%22%3Afalse%2C%5C%22fallbackToOlderReleases%5C%22%3Atrue%2C%5C%22filterReleaseTitlesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22filterReleaseNotesByRegEx%5C%22%3A%5C%22%5C%22%2C%5C%22verifyLatestTag%5C%22%3Afalse%2C%5C%22sortMethodChoice%5C%22%3A%5C%22date%5C%22%2C%5C%22useLatestAssetDateAsReleaseDate%5C%22%3Afalse%2C%5C%22releaseTitleAsVersion%5C%22%3Afalse%2C%5C%22trackOnly%5C%22%3Afalse%2C%5C%22versionExtractionRegEx%5C%22%3A%5C%22(%5C%5C%5C%5Cd%2B(%3F%3A%5C%5C%5C%5C.%5C%5C%5C%5Cd%2B)%2B)%5C%22%2C%5C%22matchGroupToUse%5C%22%3A%5C%22%241%5C%22%2C%5C%22versionDetection%5C%22%3Atrue%2C%5C%22releaseDateAsVersion%5C%22%3Afalse%2C%5C%22useVersionCodeAsOSVersion%5C%22%3Afalse%2C%5C%22apkFilterRegEx%5C%22%3A%5C%22%5Emicrog-re_.*%5C%5C%5C%5C.apk%24%5C%22%2C%5C%22invertAPKFilter%5C%22%3Afalse%2C%5C%22autoApkFilterByArch%5C%22%3Afalse%2C%5C%22appName%5C%22%3A%5C%22MicroG-RE%20(MorfMotion)%5C%22%2C%5C%22appAuthor%5C%22%3A%5C%22shovon05%5C%22%2C%5C%22shizukuPretendToBeGooglePlay%5C%22%3Afalse%2C%5C%22allowInsecure%5C%22%3Afalse%2C%5C%22exemptFromBackgroundUpdates%5C%22%3Afalse%2C%5C%22skipUpdateNotifications%5C%22%3Afalse%2C%5C%22about%5C%22%3A%5C%22Tracked%20from%20shovon05%2FMorfMotion%20(auto-release)%5C%22%2C%5C%22refreshBeforeDownload%5C%22%3Afalse%2C%5C%22includeZips%5C%22%3Afalse%2C%5C%22zippedApkFilterRegEx%5C%22%3A%5C%22%5C%22%7D%22%7D) |

---

## Automation Pipeline

| Track | Release Tag | Schedule (`Asia/Dhaka`) | Watchdog & Guard |
| :--- | :--- | :--- | :--- |
| **My Favourites** (Track A) | [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) | **15th & last calendar day, 23:50** (`17:50 UTC`) | [`schedule-guard.mjs`](.github/scripts/schedule-guard.mjs) · [`schedule-watchdog.yml`](.github/workflows/schedule-watchdog.yml) |
| **Community Explorer** (Track B) | [`explore-release`](https://github.com/shovon05/MorfMotion/releases/tag/explore-release) | **Last calendar day, 14:00** (`08:00 UTC`) | [`schedule-guard.mjs`](.github/scripts/schedule-guard.mjs) · [`schedule-watchdog.yml`](.github/workflows/schedule-watchdog.yml) |

```mermaid
flowchart LR
    A["Cron / Watchdog / Dispatch"] --> B["Asia/Dhaka Schedule Guard"]
    B -->|Non-target day| C["Exit Cleanly"]
    B -->|Due or Manual| D["Check Upstream Stable Releases & Live Assets"]
    D -->|Up-to-date| C
    D -->|Updated / Missing| E["Sync config/*-options.json & Probe CLI Compat"]
    E --> F["Acquire Stock APKs (6 Mirrors) & Verify Developer Signer"]
    F --> G["Patch + ELF/DEX Fix + Private-Key Sign & ApkVerifier"]
    G --> H["Atomic Publish: auto-release / explore-release"]
```

1. **Idempotent Change Detection:** Queries GitHub `/releases/latest` (non-draft, non-prerelease) and cross-checks `config/patch-versions.json` plus live release assets. Only builders with upstream updates or missing assets run.
2. **Pre-Flight Compatibility & Developer Signer Verification:** Runs [`compat-probe.mjs`](scripts/compat-probe.mjs) immediately after downloading `morphe-cli` and `.mpp` bundles, then verifies downloaded stock APKs (base + all splits) against [`config/apk-signers.json`](config/apk-signers.json) before patching.
3. **Self-Healing Retries & Atomic Publishing:** Retries cached fingerprint mismatches against a fresh download, strips unused ABIs (`--striplibs arm64-v8a`), runs ELF/DEX post-processors, cryptographically verifies every output via `ApkVerifier`, and atomically merges release sections via [`.github/scripts/publish-release.mjs`](.github/scripts/publish-release.mjs) before pruning stale versions.

---

## Community Explorer Showcase

> [!CAUTION]
> **Community builds are experimental.** They come from third-party community patch repositories and may break when upstream apps or patches change. Track A (`auto-release`) remains the curated, verified production track.

[`explore-build.yml`](.github/workflows/explore-build.yml) publishes an isolated prerelease ([`explore-release`](https://github.com/shovon05/MorfMotion/releases/tag/explore-release)) spanning **36 curated apps across 21 upstream patch repositories** plus auto-discovered packages from [awesome-morphe](https://github.com/nvbangg/awesome-morphe) ([`scripts/discover-community.mjs`](scripts/discover-community.mjs)):

- **Zero Track A Interference:** Isolated state (`config/community-state.json`, `config/community-discovered.json`), separate schedule, and hard package exclusion for Track A apps.
- **Side-by-Side Co-Existence:** Supported Meta, Google, and chat targets (`HushMessenger`, `HushFacebook`, `HushGram`, `HushThreads`, `HushPinterest`, `Venus Discord`, `PixelBoard`, `microG Maps`, `Chrome Morphe`) ship with clone package names so stock installs remain intact.
- **Real Diagnostics & Incremental Preserving:** Existing live rows are preserved across incremental updates, while failed targets surface exact download/patch errors inside the collapsible `Excluded / Skipped Targets` section.

---

## Local CLI & Verification

Requires **Node.js 22 in CI** (≥ 20 locally), **Java 21+**, and **Python 3.12** (`pip install -r requirements.txt`; `apkpure==0.3.0` requires Python ≥ 3.12).

| Command | Purpose |
| :--- | :--- |
| `npm run status` | Inspect tracked upstream versions, per-app enabled/disabled patch counts, cache, and build outputs |
| `npm run check` | Run offline verification suite (`.mjs` syntax, Python compile, JSON schema, signer registry, YAML/cron guard, unit tests) |
| `npm run compat` | Probe `morphe-cli` ↔ `.mpp` JVM linkage compatibility before downloading APKs |
| `npm run obtainium` | Generate Obtainium deep links (`--json` for raw configs) for Track A `auto-release` APKs |
| `npm run versions` | Query Morphe CLI, patch repos, and stable recommended APK versions |
| `npm run options` | Regenerate `config/morphe/*-options.json` using current patch bundles |
| `npm run build` | Build Morphe targets (`youtube`, `youtube-music`, `reddit`) into `output/` |
| `npm run photos` | Build Google Photos via De-Vanced (`scripts/devanced-builder.mjs`) |
| `npm run truecaller` | Build Truecaller via Heval (`scripts/heval-builder.mjs`) |
| `npm run inshot` | Build InShot via MightyMichs (`scripts/mightymich-builder.mjs`) |
| `npm run explore -- list` | List all curated & auto-discovered Community Explorer targets |

---

## Repository Layout

```text
.
├── .github/
│   ├── scripts/
│   │   ├── list-patches.mjs            # Renders per-package GitHub Step Summary tables
│   │   ├── publish-explore-release.mjs # Aggregates & publishes prerelease `explore-release`
│   │   ├── publish-release.mjs         # Atomic GitHub Release merger & stale-asset pruner
│   │   ├── release-notes.mjs           # Generates Markdown build tables & SHA-256 checksums
│   │   ├── restore-morphe-keystore.sh  # Restores & normalizes PKCS12/JKS/BKS keystores to .bks
│   │   └── schedule-guard.mjs          # Enforces 15th & month-end Asia/Dhaka schedule window
│   └── workflows/
│       ├── sync-and-build.yml          # Bi-monthly stable orchestrator (Track A)
│       ├── explore-build.yml           # Monthly Community Explorer matrix (Track B)
│       ├── schedule-watchdog.yml       # 3-hourly missed-schedule recovery dispatcher
│       ├── ci.yml                      # Push/PR offline validation (`npm run check` + `shellcheck`)
│       ├── build.yml                   # Morphe builder (YouTube, YouTube Music, Reddit)
│       ├── build-devanced.yml          # De-Vanced builder (Google Photos)
│       ├── build-heval.yml             # Heval builder (Truecaller)
│       └── build-mightymich.yml        # MightyMichs builder (InShot)
├── assets/icons/                       # App icons shown in GitHub Release tables (192×192 PNG)
├── config/
│   ├── apk-signers.json                # Pinned SHA-256 developer certificates for stock APKs
│   ├── patch-versions.json             # Persisted upstream release state (Track A)
│   ├── stable-favs.json                # Last verified-good Track A APK reference versions
│   ├── community-state.json            # Track B incremental build state (auto-maintained)
│   ├── community-discovered.json       # Auto-discovered Track B targets (auto-maintained)
│   └── {morphe,devanced,heval,mightymich}/
├── presets/                            # Personal in-app settings export presets (.txt)
├── scripts/
│   ├── morphe.mjs                      # Core orchestrator, 6-source downloader, patcher & ABI stripper
│   ├── builder-common.mjs              # Shared CLI delegation & release-notes engine
│   ├── explore-builder.mjs             # Community Explorer orchestrator (`explore-release`)
│   ├── discover-community.mjs          # Auto-discovers awesome-morphe patch repos & new apps
│   ├── apk-signer.mjs                  # Stock APK & split-bundle developer certificate verifier
│   ├── compat-probe.mjs                # Pre-flight CLI ↔ patcher JVM linkage compatibility probe
│   ├── obtainium.mjs                   # Obtainium OTA deep-link & JSON config generator
│   ├── schedule-watchdog.mjs           # Missed-schedule evaluation & dispatch planner
│   ├── check.mjs                       # Offline validation & unit test suite
│   ├── status.mjs                      # CLI workspace & target inspection dashboard
│   ├── {reddit-dex,truecaller,inshot}-fix.mjs
│   └── {apk_utils,apkmirror_download,apkpure_api_download,apkpure_download,apkcombo_download,googleplay_download}.py
├── package.json
└── requirements.txt
```

---

## Extending & Security Model

### Adding New App Targets
1. **Built-in Morphe targets:** Register the app in `morpheAppConfigs` inside [`scripts/morphe.mjs`](scripts/morphe.mjs) and run `node scripts/morphe.mjs options --target <id>`.
2. **External Morphe-compatible repos:** Add a `scripts/<name>-builder.mjs` adapter using `externalPatchAppConfigs(...)` and [`scripts/builder-common.mjs`](scripts/builder-common.mjs).
3. **Community apps:** Any `.mpp`-shipping repo listed in [awesome-morphe](https://github.com/nvbangg/awesome-morphe) is automatically discovered into Track B on the next run.

### Private Signing Keystore Secrets
Signing credentials stay strictly isolated inside **GitHub Actions Encrypted Secrets** (enforced offline by `scripts/check.mjs` and `.gitignore`):

| Secret | Required | Description |
| :--- | :---: | :--- |
| `KEYSTORE_B64` | Yes | Base64-encoded `PKCS12`, `JKS`, or `BKS` keystore (`base64 -i morphe.keystore \| tr -d '\n'`) |
| `KEYSTORE_ALIAS` | Recommended | Key entry alias (auto-resolved when a single key entry exists) |
| `KEYSTORE_ENTRY_PASSWORD` | Yes | Key entry password |
| `KEYSTORE_PASSWORD` | Optional | Container password (can be omitted for passwordless BKS stores) |

---

## Acknowledgments

- Upstream automation foundation: [mistu01/Morph](https://github.com/mistu01/Morph)
- Patching CLI & core patches: [MorpheApp/morphe-cli](https://github.com/MorpheApp/morphe-cli) & [MorpheApp/morphe-patches](https://github.com/MorpheApp/morphe-patches)
- Non-root GMS companion: [MorpheApp/MicroG-RE](https://github.com/MorpheApp/MicroG-RE)
- Third-party patch suites: [RookieEnough/De-Vanced](https://github.com/RookieEnough/De-Vanced), [heval99/Heval-Morphe-Patches](https://github.com/heval99/Heval-Morphe-Patches), and [mich111discord/MightyMichs-Patches](https://github.com/mich111discord/MightyMichs-Patches)
