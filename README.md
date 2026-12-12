<div align="center">

# MorfMotion

**Automated Non-Root Android Binary Patching & Dual-Track Release Pipeline (`arm64-v8a`)**  
Zero-touch CI/CD orchestration combining upstream Morphe & community patch bundles, deterministic ELF/DEX post-patch instrumentation, multi-mirror APK acquisition, and reproducible private-key release signing.

[![Bi-Monthly Stable Sync & Builder](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/sync-and-build.yml)
[![Community Builds (Track B - Monthly)](https://github.com/shovon05/MorfMotion/actions/workflows/explore-build.yml/badge.svg)](https://github.com/shovon05/MorfMotion/actions/workflows/explore-build.yml)
[![Track A: My Favourites](https://img.shields.io/github/v/release/shovon05/MorfMotion?label=Track%20A%20(Favourites)&color=2563eb)](https://github.com/shovon05/MorfMotion/releases/tag/auto-release)
[![Track B: Community Builds](https://img.shields.io/badge/Track%20B-Community%20Builds-7c3aed)](https://github.com/shovon05/MorfMotion/releases/tag/explore-release)

[Track A: My Favourites (`auto-release`)](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) · [Track B: Community Builds (`explore-release`)](https://github.com/shovon05/MorfMotion/releases/tag/explore-release) · [Workflow Runs](https://github.com/shovon05/MorfMotion/actions)

</div>

---

## Overview

**MorfMotion** is an automated, non-root Android patching pipeline built around **two strictly isolated release tracks**, unified `appname_version.apk` artifact naming, private-keystore v2/v3 signing, and automated upstream change detection:

- **Track A — My Favourites ([`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release)):** Runs **twice per month** (15th & last day of the month, `23:50 Asia/Dhaka`) with pinned stable patches, custom ELF/DEX post-processors, and regression verification before publishing.
- **Track B — Community Builds ([`explore-release`](https://github.com/shovon05/MorfMotion/releases/tag/explore-release)):** Runs **once per month** on the **last day of the month at 2:00 PM `Asia/Dhaka` (`08:00 UTC`)**, auto-discovering Morphe community patch updates/apps, stripping non-English/non-Bangla (`en`/`bn`) language splits, verifying v2/v3 signatures, and updating only changed targets.

---

## Track A: My Favourites (`auto-release`)

All Track A builds target **`arm64-v8a`**, require **no root**, keep their exact curated patches and ELF/DEX fixes intact, and are signed with our private keystore:

| Icon | App name | Version | Patch version | Short description |
| :---: | :--- | :--- | :--- | :--- |
| <img src="assets/icons/google-photos.png" width="32" height="32" alt="Google Photos" /> | **Google Photos** | `7.92.0.977185651` | [RookieEnough/De-Vanced `v1.6.6`](https://github.com/RookieEnough/De-Vanced/releases/tag/v1.6.6) | Unlimited Storage Saver backup, Magic Editor & AI photo tools. |
| <img src="assets/icons/inshot.png" width="32" height="32" alt="InShot" /> | **InShot** | `2.243.1555` | [mich111discord/MightyMichs-Patches `v1.19.0`](https://github.com/mich111discord/MightyMichs-Patches/releases/tag/v1.19.0) | All-in-one video & photo editor with Pro filters, effects, and HD export. |
| <img src="assets/icons/microg-re.png" width="32" height="32" alt="MicroG-RE" /> | **MicroG-RE** | `v7.4.0` | [MorpheApp/MicroG-RE `official`](https://github.com/MorpheApp/MicroG-RE/releases) | Official non-root Google Play Services companion APK for patched Google apps. |
| <img src="assets/icons/reddit.png" width="32" height="32" alt="Reddit" /> | **Reddit** | `2026.40.0` | [MorpheApp/morphe-patches `v2.5.0`](https://github.com/MorpheApp/morphe-patches/releases/tag/v2.5.0) | Ad-free Reddit client with clean feed & privacy enhancements. |
| <img src="assets/icons/truecaller.png" width="32" height="32" alt="Truecaller" /> | **Truecaller** | `26.46.7` | [heval99/Heval-Morphe-Patches `v3.3.0`](https://github.com/heval99/Heval-Morphe-Patches/releases/tag/v3.3.0) | Caller ID & spam blocker with Premium features unlocked. |
| <img src="assets/icons/youtube.png" width="32" height="32" alt="YouTube" /> | **YouTube** | `21.35.448` | [MorpheApp/morphe-patches `v2.5.0`](https://github.com/MorpheApp/morphe-patches/releases/tag/v2.5.0) | Ad-free YouTube with SponsorBlock, Return YouTube Dislike & background play. |
| <img src="assets/icons/youtube-music.png" width="32" height="32" alt="YouTube Music" /> | **YouTube Music** | `9.35.54` | [MorpheApp/morphe-patches `v2.5.0`](https://github.com/MorpheApp/morphe-patches/releases/tag/v2.5.0) | Ad-free YouTube Music streaming with background playback & high-quality audio. |

✅ These apps are tested, safe to use, and fully functional.

> [!TIP]
> **First-Time Installation:** Install `microg-re_*.apk` from [`auto-release`](https://github.com/shovon05/MorfMotion/releases/tag/auto-release) before signing in to **YouTube**, **YouTube Music**, **Google Photos**, **Truecaller**, or **microG Maps**.

### Post-Patch Binary & Bytecode Instrumentation (Track A)

- **Reddit ([`scripts/reddit-dex-fix.mjs`](scripts/reddit-dex-fix.mjs)):** Disables duplicate universal patches (`--di=<index>`) and enforces `Change installer source` (`com.android.vending`) + `Spoof signature` for Play Integrity login compatibility *(username/email + password sign-in)*.
- **Truecaller ([`scripts/truecaller-fix.mjs`](scripts/truecaller-fix.mjs)):** Applies `GmsCore support`, `Spoof signature`, `Enable Premium`, ad/upsell removal, and DEX preference defaults (`truecaller.hide_profile_premium_banner`, `truecaller.disable_who_viewed_me`).
- **InShot ([`scripts/inshot-fix.mjs`](scripts/inshot-fix.mjs)):** Pairs `Unlock Premium` + `Fix video engine on re-sign` with ELF32/ELF64 PLT patching across `libisvideoengine.so` (`arm64-v8a` & `armeabi-v7a`) to neutralize re-sign `kill(getpid(), 9)` traps.

---

## Track B: Community Builds (`explore-release`)

Monthly community builds across active Morphe repositories (**`arm64-v8a`**, **English & Bangla `en`/`bn` locales kept**, private keystore signed, verified before release, and excluded automatically if any build or verification fails):

| Icon | App name | Version | Patch version | Short description |
| :---: | :--- | :--- | :--- | :--- |
| <img src="assets/icons/lightroom.png" width="32" height="32" alt="Adobe Lightroom" /> | **Adobe Lightroom (MightyMichs)** | `12.0.11` | [mich111discord/MightyMichs-Patches `v1.21.0`](https://github.com/mich111discord/MightyMichs-Patches/releases/tag/v1.21.0) | RAW photo editor with Lightroom Premium tools & presets unlocked. |
| <img src="assets/icons/photoshop-express.png" width="32" height="32" alt="Adobe Photoshop Express" /> | **Adobe Photoshop Express (MightyMichs)** | `18.5.45` | [mich111discord/MightyMichs-Patches `v1.21.0`](https://github.com/mich111discord/MightyMichs-Patches/releases/tag/v1.21.0) | Quick photo retouching, collage & Photoshop Express Premium filters. |
| <img src="assets/icons/bereal.png" width="32" height="32" alt="BeReal" /> | **BeReal (HXReborn)** | `3.101.1` | [hxreborn/morphe-patches `v1.102.0`](https://github.com/hxreborn/morphe-patches/releases/tag/v1.102.0) | Social photo sharing with gallery upload, memory backups & ad removal. |
| <img src="assets/icons/brave.png" width="32" height="32" alt="Brave Browser" /> | **Brave Browser (Heval)** | `1.100.59` | [heval99/Heval-Morphe-Patches `v3.3.0`](https://github.com/heval99/Heval-Morphe-Patches/releases/tag/v3.3.0) | Privacy-focused browser with Brave Rewards/VPN/AI clutter stripped. |
| <img src="assets/icons/camscanner.png" width="32" height="32" alt="CamScanner" /> | **CamScanner (Heval)** | `7.29.6.2611250000` | [heval99/Heval-Morphe-Patches `v3.3.0`](https://github.com/heval99/Heval-Morphe-Patches/releases/tag/v3.3.0) | Document & PDF scanner with Premium OCR and watermark removal. |
| <img src="assets/icons/discord.png" width="32" height="32" alt="Discord" /> | **Discord (Venus Clone)** | `351.11 - Stable` | [VenusIsJaded/Venus-Patches `v1.21.1`](https://github.com/VenusIsJaded/Venus-Patches/releases/tag/v1.21.1) | Side-by-side cloned Discord client (`com.discord.venus`) with voice download & UX tweaks. |
| <img src="assets/icons/facebook.png" width="32" height="32" alt="Facebook" /> | **Facebook (Hush Clone)** | `589.0.0.103.55` | [SysAdminDoc/HushFacebook `v0.27.0`](https://github.com/SysAdminDoc/HushFacebook/releases/tag/v0.27.0) | Side-by-side Facebook clone (`com.facebook.katana.hush`) with AMOLED theme & ad blocking. |
| <img src="assets/icons/firefox.png" width="32" height="32" alt="Firefox" /> | **Firefox (Heval)** | `161.0.1` | [heval99/Heval-Morphe-Patches `v3.3.0`](https://github.com/heval99/Heval-Morphe-Patches/releases/tag/v3.3.0) | Open-source mobile browser with telemetry, sponsored tiles & Pocket promos removed. |
| <img src="assets/icons/fotmob.png" width="32" height="32" alt="FotMob" /> | **FotMob (Heval)** | `243.18582.20261126` | [heval99/Heval-Morphe-Patches `v3.3.0`](https://github.com/heval99/Heval-Morphe-Patches/releases/tag/v3.3.0) | Live football scores, fixtures & stats with FotMob+ and AMOLED black. |
| <img src="assets/icons/instagram.png" width="32" height="32" alt="Instagram" /> | **Instagram (HushGram Clone)** | `457.0.0.55.73` | [SysAdminDoc/HushGram `v0.0.24`](https://github.com/SysAdminDoc/HushGram/releases/tag/v0.0.24) | Side-by-side Instagram clone (`com.instagram.android.hush`) with media & story downloads. |
| <img src="assets/icons/macrodroid.png" width="32" height="32" alt="MacroDroid" /> | **MacroDroid (RushiforAI)** | `5.66.9` | [rushiforai/morphe-patches `v1.23.1`](https://github.com/rushiforai/morphe-patches/releases/tag/v1.23.1) | Android device automation suite with Pro features unlocked. |
| <img src="assets/icons/messenger.png" width="32" height="32" alt="Messenger" /> | **Messenger (Hush Clone)** | `588.1.0.66.98` | [SysAdminDoc/HushMessenger `v0.32.0`](https://github.com/SysAdminDoc/HushMessenger/releases/tag/v0.32.0) | Side-by-side Messenger clone (`com.facebook.orca.hush`) with privacy & ad controls. |
| <img src="assets/icons/google-maps.png" width="32" height="32" alt="microG Maps" /> | **microG Maps (bearinmindcat)** | `26.44.06.1006895251` | [bearinmindcat/morphe-patches `v2.10.4`](https://github.com/bearinmindcat/morphe-patches/releases/tag/v2.10.4) | Side-by-side navigation clone (`org.ungoogled.android.apps.maps.microg`) with 120Hz & MicroG-RE. |
| <img src="assets/icons/niagara-launcher.png" width="32" height="32" alt="Niagara Launcher" /> | **Niagara Launcher (Heval)** | `1.16.40` | [heval99/Heval-Morphe-Patches `v3.3.0`](https://github.com/heval99/Heval-Morphe-Patches/releases/tag/v3.3.0) | Minimalist one-hand Android launcher with Niagara Pro unlocked. |
| <img src="assets/icons/pixelboard.png" width="32" height="32" alt="PixelBoard" /> | **PixelBoard (Gboard AI/Rambler)** | `18.6.3.1002251336-release-arm64-v8a` | [Akshayykadam/PixelBoard `1.4.1`](https://github.com/Akshayykadam/PixelBoard/releases/tag/1.4.1) | Side-by-side Gboard clone with AI Writing Tools, Rambler Voice & signature bypass. |
| <img src="assets/icons/proton-mail.png" width="32" height="32" alt="Proton Mail" /> | **Proton Mail (HXReborn)** | `7.12.13` | [hxreborn/morphe-patches `v1.102.0`](https://github.com/hxreborn/morphe-patches/releases/tag/v1.102.0) | Encrypted email client with AMOLED theme, unlimited accounts & swipe switching. |
| <img src="assets/icons/proton-vpn.png" width="32" height="32" alt="Proton VPN" /> | **Proton VPN (HXReborn)** | `5.22.3.0` | [hxreborn/morphe-patches `v1.102.0`](https://github.com/hxreborn/morphe-patches/releases/tag/v1.102.0) | Privacy VPN client with custom DNS, split tunneling & NetShield unlocked. |
| <img src="assets/icons/readera.png" width="32" height="32" alt="ReadEra" /> | **ReadEra (HXReborn)** | `26.11.06+2360` | [hxreborn/morphe-patches `v1.102.0`](https://github.com/hxreborn/morphe-patches/releases/tag/v1.102.0) | Offline EPUB/PDF ebook reader with Premium themes, TTS controls & library modes. |
| <img src="assets/icons/shazam.png" width="32" height="32" alt="Shazam" /> | **Shazam (Heval)** | `17.2.0-261126` | [heval99/Heval-Morphe-Patches `v3.3.0`](https://github.com/heval99/Heval-Morphe-Patches/releases/tag/v3.3.0) | Music recognition app with telemetry disabled & Morphe YouTube opening. |
| <img src="assets/icons/smart-launcher.png" width="32" height="32" alt="Smart Launcher" /> | **Smart Launcher (Heval)** | `6.6 build 029` | [heval99/Heval-Morphe-Patches `v3.3.0`](https://github.com/heval99/Heval-Morphe-Patches/releases/tag/v3.3.0) | Customizable smart Android home launcher with Pro features enabled. |
| <img src="assets/icons/sofascore.png" width="32" height="32" alt="SofaScore" /> | **SofaScore (Heval)** | `26.11.23` | [heval99/Heval-Morphe-Patches `v3.3.0`](https://github.com/heval99/Heval-Morphe-Patches/releases/tag/v3.3.0) | Multi-sport live scores & analytics with Premium & AMOLED black enabled. |
| <img src="assets/icons/soundcloud.png" width="32" height="32" alt="SoundCloud" /> | **SoundCloud (Kondratjev)** | `2026.12.04-release` | [kondratjev/morphe-patches `v1.30.0`](https://github.com/kondratjev/morphe-patches/releases/tag/v1.30.0) | Music streaming client with SoundCloud Go enabled & telemetry stripped. |
| <img src="assets/icons/strava.png" width="32" height="32" alt="Strava" /> | **Strava (De-Vanced)** | `477.14` | [RookieEnough/De-Vanced `v1.6.6`](https://github.com/RookieEnough/De-Vanced/releases/tag/v1.6.6) | GPS fitness & activity tracker with subscription tools & route export unlocked. |
| <img src="assets/icons/sync-for-reddit.png" width="32" height="32" alt="Sync for Reddit" /> | **Sync for Reddit (Patcheddit)** | `v23.06.30-13:39` | [wchill/patcheddit `v2.6.1`](https://github.com/wchill/patcheddit/releases/tag/v2.6.1) | Third-party Reddit client with Reddit API fix & media download patches. |
| <img src="assets/icons/telegram.png" width="32" height="32" alt="Telegram" /> | **Telegram (HushTelegram)** | `13.4.4` | [SysAdminDoc/HushTelegram `v0.0.28`](https://github.com/SysAdminDoc/HushTelegram/releases/tag/v0.0.28) | Cloud messaging app with faster downloads & privacy enhancements. |
| <img src="assets/icons/threads.png" width="32" height="32" alt="Threads" /> | **Threads (HushThreads Clone)** | `457.0.0.57.74` | [SysAdminDoc/HushThreads `v0.0.19`](https://github.com/SysAdminDoc/HushThreads/releases/tag/v0.0.19) | Side-by-side Threads clone (`com.instagram.barcelona.hushthreads`) with screen restore. |
| <img src="assets/icons/tiktok.png" width="32" height="32" alt="TikTok" /> | **TikTok (HushFeed)** | `48.1.3` | [SysAdminDoc/HushFeed `v0.87.0`](https://github.com/SysAdminDoc/HushFeed/releases/tag/v0.87.0) | Short-video feed with watermark-free downloads & ad/nag removal. |
| <img src="assets/icons/tradingview.png" width="32" height="32" alt="TradingView" /> | **TradingView (HXReborn)** | `1.20.87.2.1002610` | [hxreborn/morphe-patches `v1.102.0`](https://github.com/hxreborn/morphe-patches/releases/tag/v1.102.0) | Market charting & alerts with ads removed & chart features unlocked. |
| <img src="assets/icons/twitch.png" width="32" height="32" alt="Twitch" /> | **Twitch (Hoomans)** | `30.7.2` | [arandomhooman/hoomans-morphe-patches `v1.53.0`](https://github.com/arandomhooman/hoomans-morphe-patches/releases/tag/v1.53.0) | Livestream viewer with 7TV/BTTV emotes, ad blocking & auto channel points. |
| <img src="assets/icons/viber.png" width="32" height="32" alt="Viber" /> | **Viber (HXReborn)** | `29.6.0.0` | [hxreborn/morphe-patches `v1.102.0`](https://github.com/hxreborn/morphe-patches/releases/tag/v1.102.0) | Messaging & VoIP app with Viber Plus features & promo removal. |
| <img src="assets/icons/waze.png" width="32" height="32" alt="Waze" /> | **Waze (De-Waze)** | `5.27.5.0` | [bearinmindcat/morphe-patches `v2.10.4`](https://github.com/bearinmindcat/morphe-patches/releases/tag/v2.10.4) | Community GPS navigation with full black map, speed cameras & ad blocking. |
| <img src="assets/icons/x-twitter.png" width="32" height="32" alt="X / Twitter" /> | **X / Twitter (Piko)** | `12.48.1-prod.01` | [crimera/piko `v3.12.0`](https://github.com/crimera/piko/releases/tag/v3.12.0) | Social timeline client with media downloads & verification-badge filtering. |

⚠️ Community builds are not equally tested. Use at your own risk.

---

## Dual-Track Automation & Signing Architecture

```mermaid
flowchart LR
    A["Track A: 15th & Month-End<br/>23:50 Asia/Dhaka"] --> B["Schedule Guard +<br/>check-and-update-configs"]
    B -->|Upstream changed| C["Build Track A<br/>+ ELF/DEX Fixes + Verify"]
    C --> D["Publish auto-release<br/>(appname_version.apk)"]

    E["Track B: Month-End<br/>2:00 PM Asia/Dhaka"] --> F["Schedule Guard +<br/>discover-community.mjs"]
    F -->|New patch or new app| G["Strip non-EN/BN locales<br/>Build + Sign + Verify"]
    G --> H["Publish explore-release<br/>(appname_version.apk)"]
```

- **Auto-Discovery & Incremental Updates:** [`scripts/discover-community.mjs`](scripts/discover-community.mjs) monitors community Morphe repositories, registers newly supported packages into `config/community-discovered.json`, and skips unchanged Track B targets unless upstream tags/versions changed or assets are missing.
- **Locale Stripping (Track B):** [`scripts/apk_utils.py`](scripts/apk_utils.py) removes non-English/non-Bangla (`en`, `bn`) split APKs before bundle merging while preserving `arm64-v8a` native libraries.
- **Strict Private Keystore Signing:** Both Track A and Track B enforce `REQUIRE_KEYSTORE=1` on CI, sign with `KEYSTORE_B64`, and validate APK Signature Scheme v2/v3 + exact `KEYSTORE_CERT_SHA256` before publishing.

### Local Verification

```bash
npm run check          # Static syntax, JSON schema, workflow refs & unit tests
npm run status         # Inspect Track A & Track B release status
npm run explore -- list
```
