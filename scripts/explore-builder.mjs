#!/usr/bin/env node
// Community Explorer catalog and modular orchestrator around scripts/morphe.mjs.
// Targets curated non-root apps across official and active Morphe community
// patch repositories, always publishing separately from production auto-release.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { externalPatchAppConfigs, javaCommand } from "./morphe.mjs";
import { shardAutoBatches } from "./discover-community.mjs";
import { javacCommand } from "./reddit-dex-fix.mjs";

export { shardAutoBatches };

const __filename = fileURLToPath(import.meta.url);
const root = resolve(dirname(__filename), "..");

// Curated Community Explorer Showcase (~35 functional non-root apps across 14 upstream repos)
export const EXPLORE_SPECS = [
  // Batch 1: hush-meta (Meta ecosystem with side-by-side clone packages enabled)
  {
    id: "messenger",
    label: "Messenger (Hush Clone)",
    batch: "hush-meta",
    category: "Social & Messaging",
    packageName: "com.facebook.orca",
    patchesRepo: "SysAdminDoc/HushMessenger",
    apkmirrorOrg: "facebook-2",
    apkmirrorRepo: "messenger",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "facebook-messenger",
    clonedPackageName: "com.facebook.orca.hush",
    clonedAppName: "Messenger Clone",
    microgRequired: false,
    notes: "Cloned side-by-side (`com.facebook.orca.hush`); restore screens enabled.",
    optionOverrides: {
      enable: [
        "Clone install under another package name",
        "Restore screens on re-signed builds",
        "Skip passkey sign-in",
      ],
      options: {
        "Clone install under another package name": {
          cloneAppName: "Messenger Clone",
          packageName: "com.facebook.orca.hush",
          cloneFacebookPackage: "com.facebook.katana.hush",
        },
      },
    },
  },
  {
    id: "facebook",
    label: "Facebook (Hush Clone)",
    batch: "hush-meta",
    category: "Social & Messaging",
    packageName: "com.facebook.katana",
    patchesRepo: "SysAdminDoc/HushFacebook",
    apkmirrorOrg: "facebook-2",
    apkmirrorRepo: "facebook",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "facebook",
    forceOnDeliveryCodeMismatch: true,
    clonedPackageName: "com.facebook.katana.hush",
    clonedAppName: "Facebook Clone",
    microgRequired: false,
    notes: "Cloned side-by-side (`com.facebook.katana.hush`) with AMOLED dark & screen restore.",
    optionOverrides: {
      enable: [
        "Clone install under another package name",
        "AMOLED black theme",
        "Restore screens on re-signed builds",
      ],
      options: {
        "Clone install under another package name": {
          cloneAppName: "Facebook Clone",
          packageName: "com.facebook.katana.hush",
        },
      },
    },
  },
  {
    id: "instagram",
    label: "Instagram (HushGram Clone)",
    batch: "hush-meta",
    category: "Social & Messaging",
    packageName: "com.instagram.android",
    patchesRepo: "SysAdminDoc/HushGram",
    apkmirrorOrg: "instagram",
    apkmirrorRepo: "instagram-instagram",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "instagram",
    clonedPackageName: "com.instagram.android.hush",
    clonedAppName: "Instagram Clone",
    microgRequired: false,
    notes: "Installs next to stock Instagram (`com.instagram.android.hush`) with HushGram badge.",
    optionOverrides: {
      enable: [
        "Install next to Instagram",
        "Restore trust on re-signed builds",
        "Run without Play services",
        "Pure black dark mode",
      ],
      options: {
        "Install next to Instagram": {
          packageName: "com.instagram.android.hush",
          appName: "Instagram Clone",
          markIcon: true,
        },
      },
    },
  },
  {
    id: "threads",
    label: "Threads (HushThreads Clone)",
    batch: "hush-meta",
    category: "Social & Messaging",
    packageName: "com.instagram.barcelona",
    patchesRepo: "SysAdminDoc/HushThreads",
    apkmirrorOrg: "instagram",
    apkmirrorRepo: "threads-an-instagram-app",
    apkmirrorSlug: "threads",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "threads-an-instagram-app",
    clonedPackageName: "com.instagram.barcelona.hushthreads",
    clonedAppName: "HushThreads",
    microgRequired: false,
    notes: "Side-by-side Threads clone (`com.instagram.barcelona.hushthreads`).",
    optionOverrides: {
      enable: [
        "Change package name",
        "Change app name",
        "Restore screens on re-signed builds",
      ],
      options: {
        "Change package name": { packageName: "com.instagram.barcelona.hushthreads" },
        "Change app name": { appName: "HushThreads" },
      },
    },
  },

  // Batch 2: hush-media (HushFeed, HushPinterest, HushTelegram, Twitch, Viber)
  {
    id: "tiktok",
    label: "TikTok (HushFeed)",
    batch: "hush-media",
    category: "Social & Messaging",
    packageName: "com.zhiliaoapp.musically",
    patchesRepo: "SysAdminDoc/HushFeed",
    apkmirrorOrg: "tiktok-pte-ltd",
    apkmirrorRepo: "tik-tok-including-musical-ly",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "tik-tok",
    microgRequired: false,
    notes: "AMOLED dark theme, ad-free feed, watermark-free downloads, login fixes.",
    optionOverrides: {
      enable: ["AMOLED dark theme", "Fix Google login", "Fix Spotify login", "Disable login requirement"],
    },
  },
  {
    id: "pinterest",
    label: "Pinterest (HushPinterest Clone)",
    batch: "hush-media",
    category: "Social & Messaging",
    packageName: "com.pinterest",
    patchesRepo: "SysAdminDoc/HushPinterest",
    apkmirrorOrg: "pinterest",
    apkmirrorRepo: "pinterest-one-destination-for-a-world-of-inspiration",
    apkmirrorSlug: "pinterest",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "pinterest",
    ciSkipReason: "Pinterest 14.46.0 (14468010) is absent on APKPure and Cloudflare/Turnstile-gated on APKMirror and Uptodown.",
    clonedPackageName: "com.pinterest.hushpinterest",
    clonedAppName: "HushPinterest",
    microgRequired: false,
    notes: "Side-by-side Pinterest clone (`com.pinterest.hushpinterest`) with spoofed Google sign-in.",
    optionOverrides: {
      enable: ["Change package name", "Spoof signature for Google sign-in"],
      options: {
        "Change package name": {
          packageName: "com.pinterest.hushpinterest",
          appName: "HushPinterest",
        },
      },
    },
  },
  {
    id: "telegram",
    label: "Telegram (HushTelegram)",
    batch: "hush-media",
    category: "Social & Messaging",
    packageName: "org.telegram.messenger",
    patchesRepo: "SysAdminDoc/HushTelegram",
    apkmirrorOrg: "telegram-fz-llc",
    apkmirrorRepo: "telegram",
    apkmirrorType: "apk",
    apkmirrorDpi: "any",
    uptodownSlug: "telegram",
    microgRequired: false,
    notes: "AMOLED black, Bypass integrity check, anti-delete, faster downloads, ad removal.",
    optionOverrides: {
      enable: ["AMOLED black", "Bypass integrity check", "Hide ads", "Keep deleted messages"],
    },
  },
  {
    id: "twitch",
    label: "Twitch (Hoomans)",
    batch: "hush-media",
    category: "Streaming & Video",
    packageName: "tv.twitch.android.app",
    patchesRepo: "arandomhooman/hoomans-morphe-patches",
    apkmirrorOrg: "twitch-interactive-inc",
    apkmirrorRepo: "twitch",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "twitch",
    microgRequired: false,
    notes: "7TV/BTTV emotes, Play Integrity Fix login, live ad proxy, deleted chat spoiler.",
    optionOverrides: {
      enable: ["7TV and BTTV emotes", "Block live ads", "Fix login", "Fix notifications", "Hide display ads"],
    },
  },
  {
    id: "viber",
    label: "Viber (HXReborn)",
    batch: "hush-media",
    category: "Social & Messaging",
    packageName: "com.viber.voip",
    patchesRepo: "hxreborn/morphe-patches",
    apkmirrorOrg: "viber-media-s-a-r-l",
    apkmirrorRepo: "viber",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "viber",
    microgRequired: false,
    notes: "Spoofed signature, hidden promotions/AI/Rakuten bloat, privacy banner removal.",
    optionOverrides: {
      enable: ["Spoof signature", "Hide More screen items", "Remove typing privacy banner"],
    },
  },

  // Batch 3: social-alt (Discord Venus, X/Twitter Piko, Boost for Reddit)
  {
    id: "discord",
    label: "Discord (Neptune Clone)",
    batch: "social-alt",
    category: "Social & Messaging",
    packageName: "com.discord",
    patchesRepo: "skmedix/Neptune-Patches",
    apkmirrorOrg: "discord-inc",
    apkmirrorRepo: "discord-chat-for-gamers",
    apkmirrorSlug: "discord-talk-chat-hang-out",
    apkpureSlug: "discord-talk-chat-hang-out",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "discord-chat-for-gamers",
    clonedPackageName: "com.discord.neptune",
    clonedAppName: "Discord",
    microgRequired: false,
    notes: "Side-by-side Neptune Discord (`com.discord.neptune`, active continuation of Venus-Patches) on 358.15 - Stable; launcher name stays `Discord`; configure in Settings -> Neptune.",
    optionOverrides: {
      enable: ["Custom branding", "Keep media playing", "Platform spoof"],
      options: {
        "Custom branding": { appName: "Discord", packageName: "com.discord.neptune" },
      },
    },
  },
  {
    id: "x-twitter",
    label: "X / Twitter (Piko)",
    batch: "social-alt",
    category: "Social & Messaging",
    packageName: "com.twitter.android",
    patchesRepo: "crimera/piko",
    apkmirrorOrg: "x-corp",
    apkmirrorRepo: "twitter",
    apkmirrorSlug: "x",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "twitter",
    apkcomboSlug: "x",
    filterIncompatibleVersionPatches: true,
    microgRequired: false,
    notes: "Ad-free timeline, unlocked media downloads, share tracking cleanup, canonical links.",
    optionOverrides: {
      enable: ["NewX: Remove ads", "NewX: Unlock downloads", "NewX: Remove share tracking parameters"],
    },
  },
  {
    id: "sync-for-reddit",
    label: "Sync for Reddit (Patcheddit)",
    batch: "social-alt",
    category: "Social & Messaging",
    packageName: "com.laurencedawson.reddit_sync",
    patchesRepo: "wchill/patcheddit",
    apkmirrorOrg: "laurence-dawson",
    apkmirrorRepo: "sync-for-reddit",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "reddit-sync",
    microgRequired: false,
    notes: "Patcheddit Reddit API + Redgifs + embedded YouTube + toolbar fixes for classic Sync client.",
    optionOverrides: {
      enable: ["Reddit API fixes", "Fix Redgifs API", "Fix embedded YouTube playback", "Fix random subreddit"],
    },
  },

  // Batch 4: google-nav (PixelBoard, microG Maps, Waze, Chrome Morphe)
  {
    id: "pixelboard",
    label: "PixelBoard (Gboard AI/Rambler)",
    batch: "google-nav",
    category: "Keyboard & Navigation",
    packageName: "com.google.android.inputmethod.latin",
    patchesRepo: "Akshayykadam/PixelBoard",
    apkmirrorOrg: "google-inc",
    apkmirrorRepo: "gboard",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "gboard",
    requestedVersion: "18.6.3.1002251336-release-arm64-v8a",
    clonedPackageName: "com.google.android.inputmethod.pixelboard",
    clonedAppName: "PixelBoard",
    microgRequired: false,
    notes: "Installs as PixelBoard alongside stock Gboard; Gemini Rambler + AI Writing Tools + CI cert digest injected.",
    optionOverrides: {
      enable: ["AI Writing Tools", "Add Gboard Signature Bypass", "Advanced Voice Typing", "Package Rename"],
      injectKeystoreSha256Into: { patch: "Package Rename", key: "signing_certificate_sha256" },
      options: {
        "Package Rename": { app_display_name: "PixelBoard" },
      },
    },
  },
  {
    id: "google-maps",
    label: "microG Maps (bearinmindcat)",
    batch: "google-nav",
    category: "Keyboard & Navigation",
    packageName: "com.google.android.apps.maps",
    patchesRepo: "bearinmindcat/morphe-patches",
    apkmirrorOrg: "google-inc",
    apkmirrorRepo: "maps",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "google-maps",
    clonedPackageName: "org.ungoogled.android.apps.maps.microg",
    clonedAppName: "microG Maps",
    microgRequired: true,
    notes: "Side-by-side `org.ungoogled.android.apps.maps.microg`; 120Hz, Black theme, Speed cameras, MicroG-RE.",
    optionOverrides: {
      enable: ["Add microG-RE support", "120 refresh rate", "Black theme", "Hide ads and clutter"],
    },
  },
  {
    id: "waze",
    label: "Waze (De-Waze)",
    batch: "google-nav",
    category: "Keyboard & Navigation",
    packageName: "com.waze",
    patchesRepo: "bearinmindcat/morphe-patches",
    apkmirrorOrg: "waze",
    apkmirrorRepo: "waze-gps-maps-traffic-alerts-live-navigation",
    apkmirrorSlug: "waze",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "waze",
    microgRequired: false,
    notes: "De-Waze branding, full black map skin, enlarged speedometer & speed camera alerts.",
    optionOverrides: {
      enable: ["Change app name", "Full black", "Bigger speedometer", "Speed camera alerts"],
    },
  },
  {
    id: "chrome",
    label: "Chrome Morphe",
    batch: "google-nav",
    category: "Browsers",
    packageName: "com.android.chrome",
    patchesRepo: "matthewclso/chrome-morphe",
    apkmirrorOrg: "google-inc",
    apkmirrorRepo: "chrome",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "google-chrome",
    ciSkipReason: "Chrome 153.0.8010.53 (801005304 arm64-v8a) is unavailable on APKPure (only 32-bit armeabi-v7a 801005300) and Cloudflare-gated on APKMirror.",
    clonedPackageName: "com.android.chrome.morphe",
    clonedAppName: "Chrome Morphe",
    microgRequired: true,
    notes: "Installs alongside stock Chrome with true bottom address bar, black mode, and MicroG sign-in.",
    optionOverrides: {
      enable: ["Chrome customization", "MicroG sign-in", "Separate Chrome Morphe installation"],
    },
  },

  // Batch 5: browsers-launchers (Brave, Firefox, Smart Launcher, Niagara Launcher)
  {
    id: "brave",
    label: "Brave Browser (Heval)",
    batch: "browsers-launchers",
    category: "Browsers",
    packageName: "com.brave.browser",
    patchesRepo: "heval99/Heval-Morphe-Patches",
    apkmirrorOrg: "brave-software",
    apkmirrorRepo: "brave-browser",
    apkmirrorSlug: "brave-private-web-browser-vpn",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "brave-browser",
    microgRequired: false,
    notes: "AMOLED black theme, telemetry & Brave News stripped, tracking URL cleanup, max refresh rate.",
    optionOverrides: {
      enable: [
        "AMOLED black theme",
        "Disable ads",
        "Disable telemetry",
        "Force max refresh rate",
        "Hide promotional prompts",
        "Strip tracking parameters",
        "Turn off Brave News",
      ],
    },
  },
  {
    id: "firefox",
    label: "Firefox (Heval)",
    batch: "browsers-launchers",
    category: "Browsers",
    packageName: "org.mozilla.firefox",
    patchesRepo: "heval99/Heval-Morphe-Patches",
    apkmirrorOrg: "mozilla",
    apkmirrorRepo: "firefox",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "firefox",
    microgRequired: false,
    notes: "Telemetry disabled, `about:config` unlocked, promo prompts stripped.",
    optionOverrides: {
      enable: ["Disable telemetry", "Enable about:config", "Hide promotional prompts"],
    },
  },
  {
    id: "smart-launcher",
    label: "Smart Launcher (Heval)",
    batch: "browsers-launchers",
    category: "Launchers & Customization",
    packageName: "ginlemon.flowerfree",
    patchesRepo: "heval99/Heval-Morphe-Patches",
    apkmirrorOrg: "smart-launcher-team",
    apkmirrorRepo: "smart-launcher",
    apkmirrorType: "apk",
    apkmirrorDpi: "any",
    uptodownSlug: "smart-launcher",
    microgRequired: false,
    notes: "Pro features unlocked with spoofed startup signature & promo cleanup.",
    optionOverrides: {
      enable: ["Enable Premium", "Spoof signature", "Hide promotions", "Disable telemetry"],
    },
  },
  {
    id: "niagara-launcher",
    label: "Niagara Launcher (Heval)",
    batch: "browsers-launchers",
    category: "Launchers & Customization",
    packageName: "bitpit.launcher",
    patchesRepo: "heval99/Heval-Morphe-Patches",
    apkmirrorOrg: "peter-huber",
    apkmirrorRepo: "niagara-launcher",
    apkmirrorType: "apk",
    apkmirrorDpi: "any",
    uptodownSlug: "niagara-launcher",
    microgRequired: false,
    notes: "Niagara Pro unlocked, 7-day trial skipped, expanded widget stack.",
    optionOverrides: {
      enable: ["Enable Premium", "Disable telemetry", "Raise widget stack limit"],
    },
  },

  // Batch 6: media-reading (Spotify, SoundCloud, ReadEra, Shazam, SofaScore, FotMob)
  {
    id: "spotify",
    label: "Spotify (Spicetify + Pablobaro)",
    batch: "media-reading",
    category: "Music, Reading & Sports",
    packageName: "com.spotify.music",
    patchesRepo: "mangothecat07/morphe-merged-patches",
    apkmirrorOrg: "spotify-ab",
    apkmirrorRepo: "spotify-music-podcasts",
    apkmirrorSlug: "spotify-music-and-podcasts",
    apkpureSlug: "spotify-music-and-podcasts",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "spotify",
    microgRequired: false,
    notes: "Targets 9.2.4.2644: Spicetify + Pablobaro ad-break blocking, audio ad mute, video/playlist/popup/home ad hiding, themes & extensions.",
    optionOverrides: {
      enable: [
        "Block popup ads",
        "Disable ad breaks",
        "Hide Home and Browse ads",
        "Hide Premium tab",
        "Hide ad sections",
        "Hide ad views",
        "Hide context menu upsells",
        "Hide player ad cards",
        "Hide playlist ads",
        "Hide video ads",
        "Mute audio ads",
        "Spicetify extensions",
        "Theme colors",
      ],
    },
  },
  {
    id: "soundcloud",
    label: "SoundCloud (Kondratjev)",
    batch: "media-reading",
    category: "Music, Reading & Sports",
    packageName: "com.soundcloud.android",
    patchesRepo: "kondratjev/morphe-patches",
    apkmirrorOrg: "soundcloud",
    apkmirrorRepo: "soundcloud-soundcloud",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "soundcloud",
    microgRequired: false,
    notes: "SoundCloud Go enabled, device limit ignored, analytics & consent popup stripped.",
    optionOverrides: {
      enable: ["Enable SoundCloud Go", "Ignore device limit", "Disable analytics", "Disable consent popup"],
    },
  },
  {
    id: "readera",
    label: "ReadEra (HXReborn)",
    batch: "media-reading",
    category: "Music, Reading & Sports",
    packageName: "org.readera",
    patchesRepo: "hxreborn/morphe-patches",
    apkmirrorOrg: "readera",
    apkmirrorRepo: "readera",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "readera",
    microgRequired: false,
    notes: "27 patches: Premium library modes, custom fonts, AMOLED theme, background TTS.",
    optionOverrides: {},
  },
  {
    id: "shazam",
    label: "Shazam (Heval)",
    batch: "media-reading",
    category: "Music, Reading & Sports",
    packageName: "com.shazam.android",
    patchesRepo: "heval99/Heval-Morphe-Patches",
    apkmirrorOrg: "apple-inc",
    apkmirrorRepo: "shazam",
    apkmirrorSlug: "shazam-find-music-concerts",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "shazam",
    microgRequired: false,
    notes: "Spoofed signature, ad & nag cleanup.",
    optionOverrides: {
      enable: ["Spoof signature"],
    },
  },
  {
    id: "sofascore",
    label: "SofaScore (Heval)",
    batch: "media-reading",
    category: "Music, Reading & Sports",
    packageName: "com.sofascore.results",
    patchesRepo: "heval99/Heval-Morphe-Patches",
    apkmirrorOrg: "sofascore",
    apkmirrorRepo: "soccer-scores-and-sports-livescore-sofascore",
    apkmirrorSlug: "sofascore-live-sports-scores",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "sofascore-live-score",
    microgRequired: false,
    notes: "AMOLED black, ads/betting/telemetry removed, Premium enabled, spoofed signature.",
    optionOverrides: {
      enable: ["AMOLED black", "Disable ads", "Disable telemetry", "Enable Premium", "Spoof signature"],
    },
  },
  {
    id: "fotmob",
    label: "FotMob (Heval)",
    batch: "media-reading",
    category: "Music, Reading & Sports",
    packageName: "com.mobilefootie.wc2010",
    patchesRepo: "heval99/Heval-Morphe-Patches",
    apkmirrorOrg: "fotmob-as",
    apkmirrorRepo: "fotmob",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "fotmob",
    microgRequired: false,
    notes: "FotMob+ unlocked, AMOLED black, spoiler-free mode & promo cleanup.",
    optionOverrides: {
      enable: ["AMOLED black", "Disable ads", "Enable FotMob+", "Spoof signature"],
    },
  },

  // Batch 7: creative-learning (Lightroom, Photoshop Express, Duolingo, CamScanner, Strava)
  {
    id: "lightroom",
    label: "Adobe Lightroom (MightyMichs)",
    batch: "creative-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.adobe.lrmobile",
    patchesRepo: "mich111discord/MightyMichs-Patches",
    apkmirrorOrg: "adobe",
    apkmirrorRepo: "lightroom",
    apkmirrorSlug: "lightroom-photo-editor-video",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "adobe-photoshop-lightroom",
    microgRequired: false,
    notes: "Offline Lightroom Premium tools/exports unlocked with Play installer & force-update bypasses.",
    optionOverrides: {
      enable: ["Bypass Play installer / integrity check", "Bypass force update (Lightroom)", "Unlock Lightroom Premium"],
    },
  },
  {
    id: "photoshop-express",
    label: "Adobe Photoshop Express (MightyMichs)",
    batch: "creative-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.adobe.psmobile",
    patchesRepo: "mich111discord/MightyMichs-Patches",
    apkmirrorOrg: "adobe",
    apkmirrorRepo: "photoshop-express",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "adobe-photoshop-express",
    microgRequired: false,
    notes: "Photoshop Express Premium tools & filters unlocked.",
    optionOverrides: {
      enable: ["Unlock Photoshop Express Premium"],
    },
  },
  {
    id: "duolingo",
    label: "Duolingo (Kazexor)",
    batch: "creative-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.duolingo",
    patchesRepo: "k4z3x0r/kazexor-patches",
    apkmirrorOrg: "duolingo",
    apkmirrorRepo: "duolingo-duolingo",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "duolingo",
    microgRequired: false,
    notes: "Super + Max unlocked with OLED mode, Pomodoro Studio, and ad/telemetry shields via Kazexor Patches.",
    optionOverrides: {},
  },
  {
    id: "camscanner",
    label: "CamScanner (Heval)",
    batch: "creative-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.intsig.camscanner",
    patchesRepo: "heval99/Heval-Morphe-Patches",
    apkmirrorOrg: "intsig-pte",
    apkmirrorRepo: "camscanner-phone-pdf-creator",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "camscanner",
    microgRequired: false,
    notes: "VIP unlocked, PDF watermark removed, cloud sync & piracy dialog fixed.",
    optionOverrides: {
      enable: ["Disable ads", "Enable Premium", "Fix cloud sync", "Hide piracy warning", "Remove PDF watermark"],
    },
  },
  {
    id: "strava",
    label: "Strava (De-Vanced)",
    batch: "creative-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.strava",
    patchesRepo: "RookieEnough/De-Vanced",
    apkmirrorOrg: "strava-inc",
    apkmirrorRepo: "strava-running-and-cycling-gps",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "strava-run-and-cycling-tracking",
    microgRequired: false,
    notes: "Password login enabled, route/activity export, upsells hidden, subscription features unlocked.",
    optionOverrides: {
      enable: ["Enable password login", "Hide distractions", "Unlock subscription features"],
    },
  },

  // Batch 8: privacy-tools (Proton VPN, Proton Mail, TradingView, MacroDroid, BeReal)
  {
    id: "google-photos-aurora",
    label: "Google Photos Aurora (Kazexor Clone)",
    batch: "privacy-tools",
    category: "Privacy & Power Tools",
    packageName: "com.google.android.apps.photos",
    patchesRepo: "k4z3x0r/kazexor-patches",
    apkmirrorOrg: "google-inc",
    apkmirrorRepo: "photos",
    apkmirrorSlug: "google-photos",
    apkpureSlug: "google-photos",
    apkmirrorType: "bundle",
    apkmirrorDpi: "120-640dpi",
    uptodownSlug: "google-photos",
    clonedPackageName: "com.google.android.apps.photos.aurora",
    clonedAppName: "Photos Aurora",
    microgRequired: true,
    notes: "Side-by-side Photos Aurora (`com.google.android.apps.photos.aurora`) with dynamic Original Quality (Pixel XL) / Pixel 5 toggle, Flag Lab, AI Model Manager & Toolkit; configure in Aurora X0R Hub.",
    optionOverrides: {
      enable: ["Install beside stock Photos (Clone)", "Custom app name & launcher icons", "Spoof Pixel device profile"],
      options: {
        "Install beside stock Photos (Clone)": { clonePackageName: "com.google.android.apps.photos.aurora" },
        "Custom app name & launcher icons": { appName: "Photos Aurora" },
        "Spoof Pixel device profile": { deviceProfile: "auto" },
      },
    },
  },
  {
    id: "proton-vpn",
    label: "Proton VPN (HXReborn)",
    batch: "privacy-tools",
    category: "Privacy & Power Tools",
    packageName: "ch.protonvpn.android",
    patchesRepo: "hxreborn/morphe-patches",
    apkmirrorOrg: "proton-technologies-ag",
    apkmirrorRepo: "protonvpn-secure-and-free-vpn",
    apkmirrorSlug: "proton-vpn-fast-secure-vpn",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "protonvpn",
    microgRequired: false,
    notes: "NetShield, split tunneling, custom DNS, server change delay removal, AMOLED theme.",
    optionOverrides: {
      enable: ["AMOLED dark theme", "Unlock NetShield", "Unlock split tunneling", "Unlock custom DNS", "Remove server change delay"],
    },
  },
  {
    id: "proton-mail",
    label: "Proton Mail (HXReborn)",
    batch: "privacy-tools",
    category: "Privacy & Power Tools",
    packageName: "ch.protonmail.android",
    patchesRepo: "hxreborn/morphe-patches",
    apkmirrorOrg: "proton-technologies-ag",
    apkmirrorRepo: "protonmail-encrypted-email",
    apkmirrorSlug: "proton-mail-encrypted-email",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "protonmail",
    microgRequired: false,
    notes: "AMOLED dark theme, promo banners hidden, 'Sent from' signature stripped.",
    optionOverrides: {
      enable: ["AMOLED dark theme", "Remove 'Sent from' signature"],
    },
  },
  {
    id: "tradingview",
    label: "TradingView (HXReborn)",
    batch: "privacy-tools",
    category: "Privacy & Power Tools",
    packageName: "com.tradingview.tradingviewapp",
    patchesRepo: "hxreborn/morphe-patches",
    apkmirrorOrg: "tradingview-inc",
    apkmirrorRepo: "tradingview-track-all-markets",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "tradingview",
    microgRequired: false,
    notes: "Multi-chart layouts, bar replay, custom chart types, ad/promo cleanup, web Google sign-in.",
    optionOverrides: {
      enable: ["Fix Google sign-in", "Hide ads", "Hide upgrade promotions", "Unlock chart features"],
    },
  },
  {
    id: "macrodroid",
    label: "MacroDroid (RushiforAI)",
    batch: "privacy-tools",
    category: "Privacy & Power Tools",
    packageName: "com.arlosoft.macrodroid",
    patchesRepo: "rushiforai/morphe-patches",
    apkmirrorOrg: "arlosoft",
    apkmirrorRepo: "macrodroid-device-automation-2",
    apkmirrorSlug: "macrodroid-device-automation",
    apkmirrorType: "apk",
    apkmirrorDpi: "any",
    uptodownSlug: "macrodroid",
    microgRequired: false,
    notes: "MacroDroid Pro unlocked.",
    optionOverrides: {
      enable: ["Unlock Pro"],
    },
  },
  {
    id: "bereal",
    label: "BeReal (HXReborn)",
    batch: "privacy-tools",
    category: "Social & Messaging",
    packageName: "com.bereal.ft",
    patchesRepo: "hxreborn/morphe-patches",
    apkmirrorOrg: "voodoo",
    apkmirrorRepo: "bereal-your-friends-for-real",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "bereal",
    microgRequired: false,
    notes: "22 privacy & memory-backup patches for BeReal.",
    optionOverrides: {},
  },

  // Batch 9: jofslash-social (JoFSlash social, media, shopping & entertainment)
  {
    id: "9gag",
    label: "9GAG (JoFSlash)",
    batch: "jofslash-social",
    category: "Social & Messaging",
    packageName: "com.ninegag.android.app",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "9gag",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "9gag",
    microgRequired: true,
    notes: "JoFSlash patches (4): ad/tracking cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "bandcamp",
    label: "Bandcamp (JoFSlash)",
    batch: "jofslash-social",
    category: "Music, Reading & Sports",
    packageName: "com.bandcamp.android",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "bandcamp",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "bandcamp",
    microgRequired: false,
    notes: "JoFSlash patches (2): tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "booking",
    label: "Booking.com (JoFSlash)",
    batch: "jofslash-social",
    category: "Privacy & Power Tools",
    packageName: "com.booking",
    patchesRepo: "JoFSlash/morphe-patches",
    apkmirrorOrg: "booking-com-hotel-reservations",
    apkmirrorRepo: "booking-com-hotel-reservations",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "booking-com",
    microgRequired: true,
    notes: "JoFSlash patches (25): price compare/watch, crossed-out check, review red flags, sponsored/urgency removal, MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "imdb",
    label: "IMDb (JoFSlash)",
    batch: "jofslash-social",
    category: "Streaming & Video",
    packageName: "com.imdb.mobile",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "imdb-movies-tv",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "imdb",
    microgRequired: true,
    notes: "JoFSlash patches (6): ad/promo/tracking cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "indeed",
    label: "Indeed (JoFSlash)",
    batch: "jofslash-social",
    category: "Privacy & Power Tools",
    packageName: "com.indeed.android.jobsearch",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "indeed",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "indeed",
    microgRequired: true,
    notes: "JoFSlash patches (4): tracking & permission cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "mcpedl",
    label: "MCPEDL (JoFSlash)",
    batch: "jofslash-social",
    category: "Music, Reading & Sports",
    packageName: "com.overwolf.mcpedl",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "mcpedl",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "mcpedl",
    microgRequired: false,
    notes: "JoFSlash patches (3): ad/tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "photoroom",
    label: "Photoroom (JoFSlash)",
    batch: "jofslash-social",
    category: "Creative, AI & Fitness",
    packageName: "com.photoroom.app",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "photoroom",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "photoroom",
    microgRequired: true,
    notes: "JoFSlash patches (5): ad/tracking cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "quora",
    label: "Quora (JoFSlash Clone)",
    batch: "jofslash-social",
    category: "Social & Messaging",
    packageName: "com.quora.android",
    patchesRepo: "JoFSlash/morphe-patches",
    apkmirrorOrg: "quora-inc",
    apkmirrorRepo: "quora",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "quora",
    clonedPackageName: "com.quora.android.clone",
    clonedAppName: "Quora Clone",
    microgRequired: true,
    notes: "JoFSlash patches (83): side-by-side Quora Clone (`com.quora.android.clone`) with ad/AI/Quora+/tracking filters, bookmarks, AMOLED & MicroG-RE.",
    optionOverrides: {
      enable: ["Clone app"],
    },
  },
  {
    id: "simkl",
    label: "Simkl Lists (JoFSlash)",
    batch: "jofslash-social",
    category: "Streaming & Video",
    packageName: "com.simkl.lists",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "simkl",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "simkl-lists",
    microgRequired: false,
    notes: "JoFSlash patches (2): tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "steam",
    label: "Steam (JoFSlash Clone)",
    batch: "jofslash-social",
    category: "Social & Messaging",
    packageName: "com.valvesoftware.android.steam.community",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "steam",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "steam",
    clonedPackageName: "com.valvesoftware.android.steam.community.clone",
    clonedAppName: "Steam Clone",
    microgRequired: false,
    notes: "JoFSlash patches (13): side-by-side Steam Clone (`com.valvesoftware.android.steam.community.clone`, keeps Steam Guard in official app) with SteamDB/PCGW/HLTB links, black theme & no autoplay.",
    optionOverrides: {
      enable: ["Clone app"],
    },
  },
  {
    id: "steam-chat",
    label: "Steam Chat (JoFSlash Clone)",
    batch: "jofslash-social",
    category: "Social & Messaging",
    packageName: "com.valvesoftware.android.steam.friendsui",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "steam-chat",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "steam-chat",
    clonedPackageName: "com.valvesoftware.android.steam.friendsui.clone",
    clonedAppName: "Steam Chat Clone",
    microgRequired: false,
    notes: "JoFSlash patches (5): side-by-side Steam Chat Clone (`com.valvesoftware.android.steam.friendsui.clone`) with black theme & privacy cleanup.",
    optionOverrides: {
      enable: ["Clone app"],
    },
  },
  {
    id: "vsco",
    label: "VSCO (JoFSlash)",
    batch: "jofslash-social",
    category: "Creative, AI & Fitness",
    packageName: "com.vsco.cam",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "vsco",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "vsco",
    microgRequired: true,
    notes: "JoFSlash patches (5): tracking & promo cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "yalla-shoot",
    label: "Yalla Shoot (JoFSlash)",
    batch: "jofslash-social",
    category: "Music, Reading & Sports",
    packageName: "com.yallagroup.yallashoot",
    patchesRepo: "JoFSlash/morphe-patches",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "yalla-shoot",
    microgRequired: false,
    notes: "JoFSlash patches (3): ad, tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "youtube-kids",
    label: "YouTube Kids (JoFSlash)",
    batch: "jofslash-social",
    category: "Streaming & Video",
    packageName: "com.google.android.apps.youtube.kids",
    patchesRepo: "JoFSlash/morphe-patches",
    apkmirrorOrg: "google-inc",
    apkmirrorRepo: "youtube-kids",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "youtube-kids",
    microgRequired: true,
    notes: "JoFSlash patches (11): ad-free video playback, keyword filter, tracking removal & MicroG-RE support.",
    optionOverrides: {},
  },

  // Batch 10: jofslash-learning (JoFSlash learning, reading, audio & knowledge)
  {
    id: "audible",
    label: "Audible (JoFSlash)",
    batch: "jofslash-learning",
    category: "Music, Reading & Sports",
    packageName: "com.audible.application",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "audible",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "audible",
    microgRequired: false,
    notes: "JoFSlash patches (2): tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "babbel",
    label: "Babbel (JoFSlash)",
    batch: "jofslash-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.babbel.mobile.android.en",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "babbel",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "babbel",
    microgRequired: true,
    notes: "JoFSlash patches (4): tracking & permission cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "beelinguapp",
    label: "Beelinguapp (JoFSlash)",
    batch: "jofslash-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.david.android.languageswitch",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "beelinguapp",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "beelinguapp",
    microgRequired: true,
    notes: "JoFSlash patches (4): tracking & permission cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "busuu",
    label: "Busuu (JoFSlash)",
    batch: "jofslash-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.busuu.android.enc",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "busuu",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "busuu",
    microgRequired: true,
    notes: "JoFSlash patches (5): ad/tracking cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "deepl",
    label: "DeepL (JoFSlash)",
    batch: "jofslash-learning",
    category: "Privacy & Power Tools",
    packageName: "com.deepl.mobiletranslator",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "deepl",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "deepl",
    microgRequired: false,
    notes: "JoFSlash patches (2): tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "hellotalk",
    label: "HelloTalk (JoFSlash)",
    batch: "jofslash-learning",
    category: "Social & Messaging",
    packageName: "com.hellotalk",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "hellotalk",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "hellotalk",
    microgRequired: true,
    notes: "JoFSlash patches (3): tracking & permission cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "kaloricke-tabulky",
    label: "Kalorické Tabulky (JoFSlash)",
    batch: "jofslash-learning",
    category: "Creative, AI & Fitness",
    packageName: "cz.psc.android.kaloricketabulky",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "kalorick%C3%A9-tabulky",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "kaloricke-tabulky",
    microgRequired: true,
    notes: "JoFSlash patches (12): ad/promo removal, Open Food Facts salt/sugar, tracking cleanup & MicroG-RE.",
    optionOverrides: {},
  },
  {
    id: "lingq",
    label: "LingQ (JoFSlash)",
    batch: "jofslash-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.linguist",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "lingq",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "lingq",
    microgRequired: true,
    notes: "JoFSlash patches (4): tracking & permission cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "mimo",
    label: "Mimo (JoFSlash)",
    batch: "jofslash-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.getmimo",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "mimo",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "mimo",
    microgRequired: false,
    notes: "JoFSlash patches (3): ad/tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "obsidian",
    label: "Obsidian (JoFSlash)",
    batch: "jofslash-learning",
    category: "Privacy & Power Tools",
    packageName: "md.obsidian",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "obsidian",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "obsidian",
    microgRequired: false,
    notes: "JoFSlash patches (1): hide rating prompts.",
    optionOverrides: {},
  },
  {
    id: "stats-fm",
    label: "stats.fm (JoFSlash)",
    batch: "jofslash-learning",
    category: "Music, Reading & Sports",
    packageName: "dev.netlob.spotistats",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "stats-fm",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "spotistats-for-spotify",
    microgRequired: false,
    notes: "JoFSlash patches (4): ad/tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "udemy",
    label: "Udemy (JoFSlash)",
    batch: "jofslash-learning",
    category: "Creative, AI & Fitness",
    packageName: "com.udemy.android",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "udemy",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "udemy",
    microgRequired: true,
    notes: "JoFSlash patches (4): tracking & permission cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "wikipedia",
    label: "Wikipedia (JoFSlash)",
    batch: "jofslash-learning",
    category: "Music, Reading & Sports",
    packageName: "org.wikipedia",
    patchesRepo: "JoFSlash/morphe-patches",
    apkmirrorOrg: "wikimedia-foundation",
    apkmirrorRepo: "wikipedia",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "wikipedia",
    microgRequired: false,
    notes: "JoFSlash patches (11): hides donation requests/feature prompts/surveys, blocks tracking & install ID.",
    optionOverrides: {},
  },

  // Batch 11: jofslash-tools (JoFSlash utilities, browsers, cloud & Google apps)
  {
    id: "1dm",
    label: "1DM (JoFSlash)",
    batch: "jofslash-tools",
    category: "Privacy & Power Tools",
    packageName: "idm.internet.download.manager",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "1dm",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "1dm",
    microgRequired: false,
    notes: "JoFSlash patches (2): hides ads & removes ad permissions.",
    optionOverrides: {},
  },
  {
    id: "files-by-google",
    label: "Files by Google (JoFSlash)",
    batch: "jofslash-tools",
    category: "Privacy & Power Tools",
    packageName: "com.google.android.apps.nbu.files",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "files-by-google",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "files-go",
    microgRequired: false,
    notes: "JoFSlash patches (1): block tracking.",
    optionOverrides: {},
  },
  {
    id: "getcontact",
    label: "Getcontact (JoFSlash)",
    batch: "jofslash-tools",
    category: "Privacy & Power Tools",
    packageName: "app.source.getcontact",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "getcontact",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "getcontact",
    microgRequired: false,
    notes: "JoFSlash patches (3): ad/tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "google-drive",
    label: "Google Drive (JoFSlash Clone)",
    batch: "jofslash-tools",
    category: "Privacy & Power Tools",
    packageName: "com.google.android.apps.docs",
    patchesRepo: "JoFSlash/morphe-patches",
    apkmirrorOrg: "google-inc",
    apkmirrorRepo: "drive",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "google-drive",
    clonedPackageName: "app.morphe.android.apps.docs",
    clonedAppName: "Drive Clone",
    microgRequired: true,
    notes: "JoFSlash patches (11): side-by-side Drive Clone (`app.morphe.android.apps.docs`) with Files start tab, Google One/promo cleanup & MicroG-RE.",
    optionOverrides: {},
  },
  {
    id: "google-health",
    label: "Google Health (JoFSlash Clone)",
    batch: "jofslash-tools",
    category: "Creative, AI & Fitness",
    packageName: "com.fitbit.FitbitMobile",
    patchesRepo: "JoFSlash/morphe-patches",
    apkmirrorOrg: "google-inc",
    apkmirrorRepo: "google-health-fitbit",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "fitbit",
    clonedPackageName: "com.fitbit.FitbitMobile.clone",
    clonedAppName: "Health Clone",
    microgRequired: true,
    notes: "JoFSlash patches (12): side-by-side Health Clone (`com.fitbit.FitbitMobile.clone`) with MicroG-RE, Shop devices/surveys/prompts disabled.",
    optionOverrides: {
      enable: ["Clone app"],
    },
  },
  {
    id: "kmplayer",
    label: "KMPlayer (JoFSlash)",
    batch: "jofslash-tools",
    category: "Streaming & Video",
    packageName: "com.kmplayer",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "kmplayer",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "kmplayer",
    microgRequired: false,
    notes: "JoFSlash patches (2): ad/tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "memento",
    label: "Memento Database (JoFSlash)",
    batch: "jofslash-tools",
    category: "Privacy & Power Tools",
    packageName: "com.luckydroid.droidbase",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "memento",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "memento-database",
    microgRequired: false,
    notes: "JoFSlash patches (2): tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "pikpak",
    label: "PikPak (JoFSlash)",
    batch: "jofslash-tools",
    category: "Privacy & Power Tools",
    packageName: "com.pikcloud.pikpak",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "pikpak",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "pikpak",
    microgRequired: true,
    notes: "JoFSlash patches (5): ad/tracking cleanup with MicroG-RE sign-in.",
    optionOverrides: {},
  },
  {
    id: "soul-browser",
    label: "Soul Browser (JoFSlash)",
    batch: "jofslash-tools",
    category: "Browsers",
    packageName: "com.mycompany.app.soulbrowser",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "soul-browser",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "soul-browser",
    microgRequired: false,
    notes: "JoFSlash patches (3): dark mode web fix, tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "stremio",
    label: "Stremio (JoFSlash)",
    batch: "jofslash-tools",
    category: "Streaming & Video",
    packageName: "com.stremio.one",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "stremio",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "stremio",
    microgRequired: false,
    notes: "JoFSlash patches (2): block tracking & remove unneeded permissions.",
    optionOverrides: {},
  },
  {
    id: "tapo",
    label: "Tapo (JoFSlash)",
    batch: "jofslash-tools",
    category: "Privacy & Power Tools",
    packageName: "com.tplink.iot",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "tapo",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "tapo",
    microgRequired: false,
    notes: "JoFSlash patches (2): tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "tdm",
    label: "TDM (JoFSlash)",
    batch: "jofslash-tools",
    category: "Privacy & Power Tools",
    packageName: "com.tdm.manager",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "tdm",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "tdm-download-manager",
    microgRequired: false,
    notes: "JoFSlash patches (3): ad/tracking & permission cleanup.",
    optionOverrides: {},
  },
  {
    id: "thecryptoapp",
    label: "The Crypto App (JoFSlash)",
    batch: "jofslash-tools",
    category: "Privacy & Power Tools",
    packageName: "com.crypter.cryptocyrrency",
    patchesRepo: "JoFSlash/morphe-patches",
    apkmirrorOrg: "trustswap-inc",
    apkmirrorRepo: "cryptocurrency-bitcoin-altcoin-price",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "the-crypto-app",
    microgRequired: false,
    notes: "JoFSlash patches (3): hides ads, local custom price alerts & PairIP license bypass.",
    optionOverrides: {},
  },
  {
    id: "yahoo-mail",
    label: "Yahoo Mail (JoFSlash)",
    batch: "jofslash-tools",
    category: "Social & Messaging",
    packageName: "com.yahoo.mobile.client.android.mail",
    patchesRepo: "JoFSlash/morphe-patches",
    apkpureSlug: "yahoo-mail",
    apkmirrorType: "bundle",
    apkmirrorDpi: "any",
    uptodownSlug: "yahoo-mail",
    microgRequired: false,
    notes: "JoFSlash patches (4): ad/tracking & permission cleanup.",
    optionOverrides: {},
  },
];

function loadDiscoveredSpecs() {
  const file = join(root, "config/community-discovered.json");
  if (!existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(parsed?.targets) ? parsed.targets : [];
  } catch {
    return [];
  }
}

export function allExploreSpecs() {
  // Re-reads discovered specs on every call so targets persisted moments
  // ago in the same run (auto-discovery) resolve immediately.
  const base = [...EXPLORE_SPECS];
  const seenIds = new Set(base.map((s) => s.id));
  const seenPkgs = new Set(base.map((s) => s.packageName));
  for (const extra of loadDiscoveredSpecs()) {
    if (!extra?.id || !extra?.patchesRepo || !/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(String(extra.packageName || ""))) continue;
    if (seenIds.has(extra.id) || seenPkgs.has(extra.packageName)) continue;
    seenIds.add(extra.id);
    seenPkgs.add(extra.packageName);
    base.push(extra);
  }
  return shardAutoBatches(base);
}

const ALL_EXPLORE_SPECS = allExploreSpecs();

export const EXPLORE_BATCHES = [...new Set(ALL_EXPLORE_SPECS.map((spec) => spec.batch))];
export const exploreCatalog = Object.fromEntries(ALL_EXPLORE_SPECS.map((spec) => [spec.id, spec]));

export const appConfigs = externalPatchAppConfigs(
  ALL_EXPLORE_SPECS.map((spec) => [
    spec.id,
    spec.label,
    spec.packageName,
    {
      apkmirrorOrg: spec.apkmirrorOrg,
      apkmirrorRepo: spec.apkmirrorRepo,
      apkmirrorSlug: spec.apkmirrorSlug || "",
      apkpureSlug: spec.apkpureSlug || "",
      apkmirrorType: spec.apkmirrorType || "bundle",
      apkmirrorAllowTypeFallback: true,
      apkmirrorArch: "arm64-v8a",
      apkmirrorFallbackArch: "universal",
      apkmirrorDpi: spec.apkmirrorDpi || "any",
      uptodownSlug: spec.uptodownSlug || spec.id,
      divxlandSlug: spec.divxlandSlug || spec.id,
      apkcomboSlug: spec.apkcomboSlug || spec.apkpureSlug || spec.uptodownSlug || spec.id,
      filterIncompatibleVersionPatches: Boolean(spec.filterIncompatibleVersionPatches),
      patchedPackageName: spec.clonedPackageName || "",
    },
  ]),
);

function parseCliArgs(argv) {
  const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "list";
  const rest = argv[0] && !argv[0].startsWith("-") ? argv.slice(1) : argv;
  const targets = [];
  let batch = "";
  let json = false;
  let extra = [];

  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === "--") {
      extra = rest.slice(i + 1);
      break;
    }
    if ((arg === "--target" || arg === "--targets") && rest[i + 1]) {
      targets.push(...rest[++i].split(/[,\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean));
    } else if (arg === "--batch" && rest[i + 1]) {
      batch = rest[++i].trim().toLowerCase();
    } else if (arg === "--json") {
      json = true;
    } else {
      extra.push(arg);
    }
  }
  return { command, targets, batch, json, extra };
}

export function resolveSelectedSpecs({ targets = [], batch = "" } = {}) {
  let pool = allExploreSpecs();
  if (batch && batch !== "all") {
    pool = pool.filter((spec) => spec.batch === batch);
    if (!pool.length) {
      const batches = [...new Set(allExploreSpecs().map((s) => s.batch))];
      throw new Error(`Unknown explore batch "${batch}". Valid batches: ${batches.join(", ")}`);
    }
  }
  if (!targets.length || targets.includes("all")) {
    return pool;
  }
  const byId = new Map(pool.map((spec) => [spec.id, spec]));
  const poolBatches = new Set(pool.map((spec) => spec.batch));
  // When a batch filter is active, batch jobs receive the global changed
  // list; tokens belonging to other batches are intersected out, while
  // genuinely unknown tokens still error.
  const allSpecs = batch && batch !== "all" ? allExploreSpecs() : pool;
  const allIds = new Set(allSpecs.map((s) => s.id));
  const allBatches = new Set(allSpecs.map((s) => s.batch));
  const selected = [];
  for (const token of targets) {
    if (poolBatches.has(token)) {
      selected.push(...pool.filter((spec) => spec.batch === token));
      continue;
    }
    const found = byId.get(token);
    if (!found) {
      if (allIds.has(token) || allBatches.has(token)) continue;
      throw new Error(`Unknown explore target "${token}". Valid targets: ${pool.map((s) => s.id).join(", ")}`);
    }
    selected.push(found);
  }
  const seen = new Set();
  return selected.filter((spec) => (seen.has(spec.id) ? false : (seen.add(spec.id), true)));
}

export function normalizeHexDigest64(digest) {
  const clean = String(digest || "").replace(/[^0-9A-Fa-f]/g, "");
  return /^[0-9A-Fa-f]{64}$/.test(clean) ? clean.toUpperCase() : "";
}

export function applyExploreOptionOverrides(rawBundles, spec, { certSha256 = "" } = {}) {
  const bundles = Array.isArray(rawBundles) ? rawBundles : [rawBundles];
  const consolidated = {};
  let baseMeta = {};
  for (const b of bundles) {
    if (!baseMeta || !Object.keys(baseMeta).length) baseMeta = b?.meta || {};
    Object.assign(consolidated, b?.patches || {});
  }

  const overrides = spec.optionOverrides || {};
  const byLowerName = new Map(Object.keys(consolidated).map((k) => [k.toLowerCase(), k]));

  for (const name of overrides.enable || []) {
    const key = byLowerName.get(name.toLowerCase()) || name;
    consolidated[key] ||= { enabled: true, options: {} };
    consolidated[key].enabled = true;
  }

  for (const name of overrides.disable || []) {
    const key = byLowerName.get(name.toLowerCase()) || name;
    consolidated[key] ||= { enabled: false, options: {} };
    consolidated[key].enabled = false;
  }

  for (const [patchName, optMap] of Object.entries(overrides.options || {})) {
    const key = byLowerName.get(patchName.toLowerCase()) || patchName;
    consolidated[key] ||= { enabled: true, options: {} };
    consolidated[key].options = { ...(consolidated[key].options || {}), ...optMap };
  }

  if (overrides.injectKeystoreSha256Into && certSha256) {
    const hex64 = normalizeHexDigest64(certSha256);
    if (hex64) {
      const { patch, key: optKey } = overrides.injectKeystoreSha256Into;
      const targetKey = byLowerName.get(patch.toLowerCase()) || patch;
      consolidated[targetKey] ||= { enabled: true, options: {} };
      consolidated[targetKey].options = { ...(consolidated[targetKey].options || {}), [optKey]: hex64 };
    }
  }

  // Preserve exact meta schema expected by morphe-cli's strict JSON decoder.
  return [
    {
      meta: baseMeta,
      patches: consolidated,
    },
  ];
}

function generateOptionsForSpec(spec, optionsFile, { cliJar, patchesMpp }) {
  mkdirSync(dirname(optionsFile), { recursive: true });
  rmSync(optionsFile, { force: true });
  const res = spawnSync(
    javaCommand(),
    [
      "-jar",
      cliJar,
      "options-create",
      "--patches",
      patchesMpp,
      "--out",
      optionsFile,
      "--filter-package-name",
      spec.packageName,
    ],
    { cwd: root, encoding: "utf8" },
  );
  if (res.status !== 0 || !existsSync(optionsFile)) {
    throw new Error(
      `options-create failed for ${spec.label}: ${(res.stderr || res.stdout || "unknown error").trim()}`,
    );
  }
  const parsed = JSON.parse(readFileSync(optionsFile, "utf8"));
  const customized = applyExploreOptionOverrides(parsed, spec, {
    certSha256: process.env.KEYSTORE_CERT_SHA256 || "",
  });
  writeFileSync(optionsFile, `${JSON.stringify(customized, null, 2)}\n`);
}

function childEnvForSpec(spec, optionsFile, { resultFile, outFile }) {
  const prefix = spec.id.replaceAll("-", "_").toUpperCase();
  const env = {
    ...process.env,
    MORPHE_BUILDER: "explore",
    MORPHE_PATCHES_REPO: spec.patchesRepo,
    MORPHE_PATCHES_VERSION: process.env.EXPLORE_PATCHES_VERSION || "stable",
    MORPHE_DISABLE_PACKAGE_RENAME_OPTIONS: "1",
    MORPHE_STRIP_NON_EN_BN_LOCALES: "1",
    MORPHE_EXTRACT_ICON_DIR: "output/icons",
    APK_SOURCE: process.env.APK_SOURCE || "apkmirror,apkpure,uptodown,divxland,apkcombo,googleplay",
    APK_VERSION_SOURCE: process.env.APK_VERSION_SOURCE || "recommended",
    APK_FALLBACK_TO_LATEST: process.env.APK_FALLBACK_TO_LATEST || "false",
    MORPHE_CONTINUE_ON_ERROR: "true",
    [`${prefix}_OPTIONS`]: optionsFile,
    [`${prefix}_RESULT`]: resultFile,
    [`${prefix}_OUT`]: outFile,
  };
  if (spec.requestedVersion && !process.env[`${prefix}_APK_VERSION`]) {
    env[`${prefix}_APK_VERSION`] = spec.requestedVersion;
  }
  if (spec.forceOnDeliveryCodeMismatch) {
    env[`${prefix}_FORCE_ON_DELIVERY_CODE_MISMATCH`] = "1";
  }
  if (spec.filterIncompatibleVersionPatches) {
    env.MORPHE_FILTER_INCOMPATIBLE_PATCHES = "1";
  }
  return env;
}

function runMorpheSync(command, args, env) {
  const res = spawnSync(process.execPath, [join(root, "scripts/morphe.mjs"), command, ...args], {
    cwd: root,
    env,
    stdio: "inherit",
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`morphe.mjs ${command} exited with status ${res.status}`);
  }
}

export function verifyBuiltApks({ cliJar, certSha256 = "", dir = join(root, "output") } = {}) {
  if (!existsSync(dir)) return [];
  const apks = readdirSync(dir)
    .filter((name) => name.endsWith(".apk"))
    .sort()
    .map((name) => join(dir, name));
  if (!apks.length) return [];

  const verifyDir = join(root, ".cache/explore/verifier");
  mkdirSync(verifyDir, { recursive: true });
  const javaSrc = [
    "import com.android.apksig.ApkVerifier;",
    "import java.io.File;",
    "import java.security.MessageDigest;",
    "import java.security.cert.X509Certificate;",
    "import java.util.List;",
    "public final class ExploreApkVerifier {",
    "  public static void main(String[] args) throws Exception {",
    "    String expected = System.getenv(\"EXPECTED_CERT_SHA256\");",
    "    for (String apkPath : args) {",
    "      File apk = new File(apkPath);",
    // Check APK Signature Scheme v2/v3 (Android 7.0+); apps with minSdk < 24 often
    // ship valid v2 signatures without legacy v1 META-INF/MANIFEST.MF.
    "      ApkVerifier.Result res = new ApkVerifier.Builder(apk).setMinCheckedPlatformVersion(24).build().verify();",
    "      if (!res.isVerified() || (!res.isVerifiedUsingV2Scheme() && !res.isVerifiedUsingV3Scheme())) {",
    "        throw new IllegalStateException(\"APK signature verification failed for \" + apk.getName() + \": \" + res.getAllErrors());",
    "      }",
    "      List<X509Certificate> certs = res.getSignerCertificates();",
    "      if (certs.isEmpty()) {",
    "        throw new IllegalStateException(\"No signer certificate found in \" + apk.getName());",
    "      }",
    "      byte[] digest = MessageDigest.getInstance(\"SHA-256\").digest(certs.get(0).getEncoded());",
    "      StringBuilder hex = new StringBuilder();",
    "      for (int i = 0; i < digest.length; i++) {",
    "        if (i > 0) hex.append(':');",
    "        hex.append(String.format(\"%02X\", digest[i]));",
    "      }",
    "      String actual = hex.toString();",
    "      if (expected != null && !expected.isEmpty() && !expected.equalsIgnoreCase(actual)) {",
    "        throw new IllegalStateException(\"Certificate mismatch for \" + apk.getName() + \": got \" + actual + \", expected \" + expected);",
    "      }",
    "      System.out.println(\"Verified \" + apk.getName() + \" (v2=\" + res.isVerifiedUsingV2Scheme() + \", v3=\" + res.isVerifiedUsingV3Scheme() + \", sha256=\" + actual + \")\");",
    "    }",
    "  }",
    "}",
  ].join("\n");

  const srcPath = join(verifyDir, "ExploreApkVerifier.java");
  writeFileSync(srcPath, `${javaSrc}\n`);
  const javaBin = javaCommand();
  const javacBin = javacCommand(javaBin);
  const compile = spawnSync(javacBin, ["-cp", cliJar, "-d", verifyDir, srcPath], { encoding: "utf8" });
  if (compile.status !== 0) {
    throw new Error(`ExploreApkVerifier compilation failed: ${(compile.stderr || compile.stdout || "").trim()}`);
  }
  const classpath = process.platform === "win32" ? `${cliJar};${verifyDir}` : `${cliJar}:${verifyDir}`;
  const run = spawnSync(javaBin, ["-cp", classpath, "ExploreApkVerifier", ...apks], {
    env: { ...process.env, EXPECTED_CERT_SHA256: certSha256 },
    encoding: "utf8",
  });
  if (run.stdout) process.stdout.write(run.stdout);
  if (run.stderr) process.stderr.write(run.stderr);
  if (run.status !== 0) {
    throw new Error(`Explorer APK verification failed with exit ${run.status}`);
  }
  return apks;
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.command === "verify-apks") {
    const cliJar = join(root, ".cache/tools/morphe-cli.jar");
    if (!existsSync(cliJar)) {
      throw new Error("Missing .cache/tools/morphe-cli.jar for APK verification");
    }
    const verified = verifyBuiltApks({ cliJar, certSha256: process.env.KEYSTORE_CERT_SHA256 || "" });
    console.log(`Verified ${verified.length} built Explorer APK(s).`);
    return;
  }
  const selected = resolveSelectedSpecs({ targets: parsed.targets, batch: parsed.batch });

  if (parsed.command === "list") {
    if (parsed.json) {
      const payload = {
        batches: EXPLORE_BATCHES.filter((b) => selected.some((s) => s.batch === b)),
        targets: selected.map((s) => ({
          id: s.id,
          label: s.label,
          batch: s.batch,
          category: s.category,
          packageName: s.packageName,
          patchesRepo: s.patchesRepo,
          clonedPackageName: s.clonedPackageName || "",
          clonedAppName: s.clonedAppName || "",
          microgRequired: Boolean(s.microgRequired),
          notes: s.notes || "",
        })),
      };
      console.log(JSON.stringify(payload, null, 2));
      return;
    }
    console.log(`Community Explorer Catalog (${selected.length} targets across ${new Set(selected.map((s) => s.patchesRepo)).size} repos):`);
    for (const spec of selected) {
      const pkg = spec.clonedPackageName ? `${spec.packageName} -> ${spec.clonedPackageName}` : spec.packageName;
      console.log(`  [${spec.batch}] ${spec.id} | ${spec.label} | ${pkg} | ${spec.patchesRepo}`);
    }
    return;
  }

  if (!["build", "download", "options", "release-check"].includes(parsed.command)) {
    throw new Error(`Unsupported command "${parsed.command}". Valid: list, options, download, build, release-check.`);
  }

  const optionsDir = join(root, ".cache/explore/options");
  mkdirSync(optionsDir, { recursive: true });
  mkdirSync(join(root, "output"), { recursive: true });

  const continueOnError = (process.env.EXPLORE_CONTINUE_ON_ERROR ?? "true").toLowerCase() !== "false";
  const batchRecords = [];
  const failures = [];

  for (const spec of selected) {
    const prefix = spec.id.replaceAll("-", "_").toUpperCase();
    const optionsFile = join(optionsDir, `${spec.id}-options.json`);
    const resultFile = join(root, "output", `${spec.id}-result.json`);
    const outFile = join(root, "output", `${spec.id}-patched.apk`);
    const env = childEnvForSpec(spec, optionsFile, { resultFile, outFile });

    console.log(`\n==================== [${spec.batch}] ${spec.label} (${spec.patchesRepo}) ====================`);
    if (
      parsed.command === "build" &&
      spec.ciSkipReason &&
      process.env.EXPLORE_INCLUDE_KNOWN_UNAVAILABLE !== "1" &&
      !parsed.targets.length &&
      !process.env[`${prefix}_APK`] &&
      !process.env[`${prefix}_APK_URL`]
    ) {
      console.warn(`Skipping ${spec.label}: ${spec.ciSkipReason}`);
      batchRecords.push({
        id: spec.id,
        label: spec.label,
        batch: spec.batch,
        category: spec.category,
        packageName: spec.packageName,
        effectivePackageName: spec.clonedPackageName || spec.packageName,
        clonedAppName: spec.clonedAppName || "",
        patchesRepo: spec.patchesRepo,
        patchesTag: "stable",
        patchesUrl: `https://github.com/${spec.patchesRepo}/releases`,
        appVersion: "—",
        artifactName: "—",
        appliedCount: 0,
        failedCount: 0,
        sizeMb: "—",
        sha256: "",
        microgRequired: Boolean(spec.microgRequired),
        notes: spec.notes || "",
        status: "skipped",
        error: spec.ciSkipReason,
      });
      continue;
    }
    try {
      if (parsed.command === "release-check") {
        runMorpheSync("release-check", ["--target", spec.id], env);
        continue;
      }

      runMorpheSync("tools", [], env);
      const patchesMeta = existsSync(join(root, ".cache/tools/patches.json"))
        ? JSON.parse(readFileSync(join(root, ".cache/tools/patches.json"), "utf8"))
        : {};
      generateOptionsForSpec(spec, optionsFile, {
        cliJar: join(root, ".cache/tools/morphe-cli.jar"),
        patchesMpp: join(root, ".cache/tools/patches.mpp"),
      });

      if (parsed.command === "options") continue;

      if (parsed.command === "download") {
        runMorpheSync("download", ["--target", spec.id], env);
        continue;
      }

      runMorpheSync("build", ["--target", spec.id], env);
      const preCheckRes = existsSync(resultFile) ? JSON.parse(readFileSync(resultFile, "utf8")) : null;
      if (preCheckRes && preCheckRes.success === false) {
        throw new Error(preCheckRes.error || `Build failed for ${spec.label}`);
      }
      runMorpheSync("release-check", ["--target", spec.id], env);

      const resJson = existsSync(resultFile) ? JSON.parse(readFileSync(resultFile, "utf8")) : {};
      const apkPath = resJson.output ? resolve(root, resJson.output) : outFile;
      const sha256 = existsSync(apkPath) ? createHash("sha256").update(readFileSync(apkPath)).digest("hex") : "";
      const sizeBytes = existsSync(apkPath) ? statSync(apkPath).size : 0;

      batchRecords.push({
        id: spec.id,
        label: spec.label,
        batch: spec.batch,
        category: spec.category,
        packageName: spec.packageName,
        effectivePackageName: spec.clonedPackageName || spec.packageName,
        clonedAppName: spec.clonedAppName || "",
        patchesRepo: spec.patchesRepo,
        patchesTag: patchesMeta.tag || "stable",
        patchesUrl: patchesMeta.url || `https://github.com/${spec.patchesRepo}/releases`,
        appVersion: resJson.packageVersion || "unknown",
        artifactName: resJson.artifactName || basename(apkPath),
        appliedCount: Array.isArray(resJson.appliedPatches) ? resJson.appliedPatches.length : 0,
        failedCount: Array.isArray(resJson.failedPatches) ? resJson.failedPatches.length : 0,
        sizeMb: sizeBytes ? `${(sizeBytes / 1048576).toFixed(1)} MB` : "—",
        sha256,
        microgRequired: Boolean(spec.microgRequired),
        notes: spec.notes || "",
        status: "ready",
      });
    } catch (err) {
      const msg = String(err?.message || err).split(/\r?\n/)[0];
      failures.push({ id: spec.id, label: spec.label, reason: msg });
      batchRecords.push({
        id: spec.id,
        label: spec.label,
        batch: spec.batch,
        category: spec.category,
        packageName: spec.packageName,
        effectivePackageName: spec.clonedPackageName || spec.packageName,
        clonedAppName: spec.clonedAppName || "",
        patchesRepo: spec.patchesRepo,
        patchesTag: "stable",
        patchesUrl: `https://github.com/${spec.patchesRepo}/releases`,
        appVersion: "—",
        artifactName: "—",
        appliedCount: 0,
        failedCount: 0,
        sizeMb: "—",
        sha256: "",
        microgRequired: Boolean(spec.microgRequired),
        notes: spec.notes || "",
        status: "failed",
        error: msg,
      });
      console.error(`warning: explorer target ${spec.id} failed: ${msg}`);
      if (!continueOnError) throw err;
    }
  }

  if (parsed.command === "build") {
    const manifestName = parsed.batch ? `explore-meta-${parsed.batch}.json` : "explore-meta-all.json";
    writeFileSync(
      join(root, "output", manifestName),
      `${JSON.stringify(
        {
          batch: parsed.batch || "all",
          certSha256: process.env.KEYSTORE_CERT_SHA256 || "",
          builtAt: new Date().toISOString(),
          records: batchRecords,
        },
        null,
        2,
      )}\n`,
    );
    const succeeded = batchRecords.filter((r) => r.status === "ready").length;
    console.log(`\nExplore build finished: ${succeeded}/${batchRecords.length} ready.`);
    if (succeeded === 0) {
      // Per-target failures (download/ABI/upstream) are recorded above and
      // surface in the release Excluded table; failing the whole batch job
      // would block publishing for every other app this run. Genuine infra
      // breakage still fails downstream: publish refuses zero uploaded APKs.
      console.warn(
        `warning: all ${batchRecords.length} explorer target(s) in selection failed ` +
        `(${failures.map((f) => `${f.id}: ${f.reason}`).join("; ")}); ` +
        `recording exclusions for publish merge instead of failing the batch.`,
      );
    }
  }
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  main().catch((err) => {
    console.error(`\nerror: ${err.message}`);
    process.exit(1);
  });
}
