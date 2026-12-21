#!/usr/bin/env node
// Synchronizes live Track A (`auto-release`) and featured Track B (`explore-release`)
// direct APK download links, presets, and Obtainium deep links inside README.md.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TRACK_A_OBTAINIUM_APPS, buildObtainiumRedirectUrl } from "../../scripts/obtainium.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");

export const FAVS_START = "<!-- FAVS_TABLE_START -->";
export const FAVS_END = "<!-- FAVS_TABLE_END -->";
export const PICKS_START = "<!-- PICKS_TABLE_START -->";
export const PICKS_END = "<!-- PICKS_TABLE_END -->";

const TRACK_A_SPECS = [
  {
    key: "microg-re",
    pkg: "app.revanced.android.gms",
    label: "MicroG-RE",
    subNote: "Step 1: Install first for Google/Truecaller sign-in",
    icon: "microg-re",
    prefix: "microg-re_",
    patchesRepo: "MorpheApp/MicroG-RE",
    inAppPreset: null,
    buildConfig: null,
  },
  {
    key: "youtube",
    pkg: "com.google.android.youtube",
    label: "YouTube",
    subNote: "Requires MicroG-RE",
    icon: "youtube",
    prefix: "youtube_",
    patchesRepo: "MorpheApp/morphe-patches",
    inAppPreset: "presets/YouTube.txt",
    buildConfig: "config/morphe/youtube-options.json",
  },
  {
    key: "youtube-music",
    pkg: "com.google.android.apps.youtube.music",
    label: "YouTube Music",
    subNote: "Requires MicroG-RE",
    icon: "youtube-music",
    prefix: "youtube-music_",
    patchesRepo: "MorpheApp/morphe-patches",
    inAppPreset: "presets/Music.txt",
    buildConfig: "config/morphe/youtube-music-options.json",
  },
  {
    key: "reddit",
    pkg: "com.reddit.frontpage",
    label: "Reddit",
    subNote: "Sign in via email/username",
    icon: "reddit",
    prefix: "reddit_",
    patchesRepo: "MorpheApp/morphe-patches",
    inAppPreset: "presets/Reddit.txt",
    buildConfig: "config/morphe/reddit-options.json",
  },
  {
    key: "google-photos",
    pkg: "com.google.android.apps.photos",
    label: "Google Photos",
    subNote: "Requires MicroG-RE",
    icon: "google-photos",
    prefix: "google-photos_",
    patchesRepo: "RookieEnough/De-Vanced",
    inAppPreset: null,
    buildConfig: "config/devanced/google-photos-options.json",
  },
  {
    key: "truecaller",
    pkg: "com.truecaller",
    label: "Truecaller",
    subNote: "Requires MicroG-RE",
    icon: "truecaller",
    prefix: "truecaller_",
    patchesRepo: "heval99/Heval-Morphe-Patches",
    inAppPreset: null,
    buildConfig: "config/heval/truecaller-options.json",
  },
  {
    key: "inshot",
    pkg: "com.camerasideas.instashot",
    label: "InShot",
    subNote: "Offline Pro + ELF fix",
    icon: "inshot",
    prefix: "inshot_",
    patchesRepo: "mich111discord/MightyMichs-Patches",
    inAppPreset: null,
    buildConfig: "config/mightymich/inshot-options.json",
  },
];

const FEATURED_PICKS = [
  {
    key: "discord",
    label: "Discord (Neptune Clone)",
    pkg: "com.discord.neptune",
    icon: "discord",
    prefix: "discord_",
    patchesRepo: "skmedix/Neptune-Patches",
    inAppPreset: "presets/Discord.json",
    presetNote: "App name: Discord · In-app: Settings → Neptune",
  },
  {
    key: "google-photos-aurora",
    label: "Google Photos Aurora",
    pkg: "com.google.android.apps.photos.aurora",
    icon: "google-photos",
    prefix: "google-photos-aurora_",
    patchesRepo: "k4z3x0r/kazexor-patches",
    presetNote: "In-app: Aurora X0R Hub (Original Quality + AI + Flag Lab)",
  },
  {
    key: "spotify",
    label: "Spotify (Spicetify)",
    pkg: "com.spotify.music",
    icon: "spotify",
    prefix: "spotify_",
    patchesRepo: "spicetify/morphe-patches",
    presetNote: "In-app: Spicetify extensions & themes",
  },
  {
    key: "x-twitter",
    label: "X / Twitter (Piko)",
    pkg: "com.twitter.android",
    icon: "x-twitter",
    prefix: "x-twitter_",
    patchesRepo: "crimera/piko",
    presetNote: "In-app: Settings → Piko",
  },
];

function validApkName(name) {
  const s = String(name || "").trim();
  return s && s !== "—" && /\.apk$/i.test(s) ? s : "";
}

function findMatchingAsset(assets, prefix) {
  const lowPrefix = prefix.toLowerCase();
  const candidates = (assets || [])
    .filter((name) => String(name).toLowerCase().startsWith(lowPrefix) && /\.apk$/i.test(String(name)))
    .sort();
  return candidates[0] || "";
}

function versionFromAssetName(assetName, prefix) {
  if (!assetName) return "";
  return String(assetName)
    .slice(prefix.length)
    .replace(/\.apk$/i, "")
    .replace(/---/g, " - ");
}

function readJsonSafe(filePath, fallback = null) {
  if (!existsSync(filePath)) return fallback;
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

export function renderReadmeSections({
  repo = "shovon05/MorfMotion",
  trackAAssets = [],
  trackBAssets = [],
  stableFavs = readJsonSafe(join(root, "config/stable-favs.json"), { apps: {} }),
  communityState = readJsonSafe(join(root, "config/community-state.json"), { targets: {} }),
} = {}) {
  const obtainiumById = new Map(TRACK_A_OBTAINIUM_APPS.map((a) => [a.id, buildObtainiumRedirectUrl(a, { repo })]));

  const favLines = [
    "| App | Version | Direct Download | Presets & Config | Auto-Update |",
    "| :--- | :---: | :---: | :--- | :---: |",
  ];

  for (const app of TRACK_A_SPECS) {
    const liveAsset = findMatchingAsset(trackAAssets, app.prefix);
    const fallback = stableFavs?.apps?.[app.key] || {};
    const assetName = liveAsset || validApkName(fallback.artifact);
    const version = versionFromAssetName(assetName, app.prefix) || (assetName && fallback.appVersion) || "latest";
    const iconCell = `<img src="assets/icons/${app.icon}.png" width="28" height="28" alt="${app.label}" />`;
    const appCell = `${iconCell} **${app.label}**<br><code>${app.pkg}</code>${app.subNote ? `<br><sub>${app.subNote}</sub>` : ""}`;
    const dlCell = assetName
      ? `[**[⬇️ Download APK]**](https://github.com/${repo}/releases/download/auto-release/${encodeURIComponent(assetName)})`
      : `[Releases](https://github.com/${repo}/releases/tag/auto-release)`;

    const presetParts = [];
    if (app.inAppPreset) presetParts.push(`[📋 In-App Preset](${app.inAppPreset})`);
    if (app.buildConfig) presetParts.push(`[⚙️ Patch Options](${app.buildConfig})`);
    if (!presetParts.length) presetParts.push("Official prebuilt APK");
    const obtUrl = obtainiumById.get(app.pkg);
    const obtCell = obtUrl ? `[📲 Add to Obtainium](${obtUrl})` : "—";

    favLines.push(`| ${appCell} | \`${version}\` | ${dlCell} | ${presetParts.join("<br>")} | ${obtCell} |`);
  }

  const pickLines = [
    "| App | Version | Direct Download | Patch Source & In-App Settings |",
    "| :--- | :---: | :---: | :--- |",
  ];

  for (const pick of FEATURED_PICKS) {
    const liveAsset = findMatchingAsset(trackBAssets, pick.prefix);
    const fallback = communityState?.targets?.[pick.key] || {};
    const assetName = liveAsset || validApkName(fallback.artifactName);
    const version = versionFromAssetName(assetName, pick.prefix) || (assetName && fallback.appVersion) || "pending next build";
    const iconPath = existsSync(join(root, "assets/icons", `${pick.key}.png`))
      ? `assets/icons/${pick.key}.png`
      : `assets/icons/${pick.icon}.png`;
    const iconCell = existsSync(join(root, iconPath))
      ? `<img src="${iconPath}" width="28" height="28" alt="${pick.label}" />`
      : "📱";
    const appCell = `${iconCell} **${pick.label}**<br><code>${pick.pkg}</code>`;
    const dlCell = assetName
      ? `[**[⬇️ Download APK]**](https://github.com/${repo}/releases/download/explore-release/${encodeURIComponent(assetName)})`
      : `[Explorer Release](https://github.com/${repo}/releases/tag/explore-release)`;
    const presetLink = pick.inAppPreset ? `<br>[📋 In-App Preset](${pick.inAppPreset})` : "";
    const repoCell = `[${pick.patchesRepo}](https://github.com/${pick.patchesRepo})${presetLink}<br><sub>${pick.presetNote}</sub>`;

    pickLines.push(`| ${appCell} | \`${version}\` | ${dlCell} | ${repoCell} |`);
  }

  return {
    favsBlock: favLines.join("\n"),
    picksBlock: pickLines.join("\n"),
  };
}

export function patchReadmeBetweenMarkers(readmeText, startMarker, endMarker, innerContent) {
  const sIdx = readmeText.indexOf(startMarker);
  const eIdx = readmeText.indexOf(endMarker);
  if (sIdx === -1 || eIdx === -1 || eIdx < sIdx) {
    throw new Error(`Missing README markers: ${startMarker} .. ${endMarker}`);
  }
  const before = readmeText.slice(0, sIdx + startMarker.length);
  const after = readmeText.slice(eIdx);
  return `${before}\n\n${innerContent.trim()}\n\n${after}`;
}

function queryReleaseAssets(tag, repo) {
  try {
    const args = ["release", "view", tag, ...(repo ? ["--repo", repo] : []), "--json", "assets"];
    const out = execFileSync("gh", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const parsed = JSON.parse(out);
    return (parsed.assets || []).map((a) => a.name).filter(Boolean);
  } catch {
    return [];
  }
}

function main() {
  const args = process.argv.slice(2);
  const fromGh = args.includes("--from-gh");
  const repoIdx = args.indexOf("--repo");
  const repo = (repoIdx !== -1 && args[repoIdx + 1]) || process.env.GITHUB_REPOSITORY || "shovon05/MorfMotion";
  const readmePath = join(root, "README.md");

  const trackAAssets = fromGh ? queryReleaseAssets("auto-release", repo) : [];
  const trackBAssets = fromGh ? queryReleaseAssets("explore-release", repo) : [];

  const { favsBlock, picksBlock } = renderReadmeSections({ repo, trackAAssets, trackBAssets });
  let readme = readFileSync(readmePath, "utf8");
  readme = patchReadmeBetweenMarkers(readme, FAVS_START, FAVS_END, favsBlock);
  readme = patchReadmeBetweenMarkers(readme, PICKS_START, PICKS_END, picksBlock);
  writeFileSync(readmePath, readme);
  console.log(`Updated README.md direct download tables (Track A assets queried: ${trackAAssets.length}, Track B assets queried: ${trackBAssets.length}).`);
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  main();
}
