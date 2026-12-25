// Single source of truth for release-page formatting, official app URLs,
// preset detection, MicroG-RE direct download links, and Track A metadata.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(__dirname, "../..");
export const DEFAULT_REPO = "shovon05/MorfMotion";
export const CATALOG_SITE_URL = "https://shovon05.github.io/MorfMotion/";
export const TRACK_A_TAG = "auto-release";
export const TRACK_B_TAG = "explore-release";

// Verified HTTP 200 official pages for packages not listed on Google Play.
export const OFFICIAL_APP_URLS = {
  "app.revanced.android.gms": "https://github.com/MorpheApp/MicroG-RE",
  "sksa.aa.customapps": "https://github.com/shmykelsa/AAAD",
  "com.domobile.applockwatcher": "https://www.domobile.com/applock",
  "shareit.premium": "https://www.ushareit.com",
  "com.laurencedawson.reddit_sync": "https://github.com/laurencedawson/sync-for-reddit",
  "com.uptodown": "https://uptodown-android.en.uptodown.com/android",
};

export const PRESET_FILES = {
  youtube: "YouTube.txt",
  "youtube-music": "Music.txt",
  reddit: "Reddit.txt",
  truecaller: "Truecaller.txt",
  discord: "Discord.json",
};

// Canonical Track A (production favourites) registry, MicroG-RE first.
export const TRACK_A_APPS = [
  {
    id: "microg-re",
    prefix: "microg-re_",
    altPrefix: "microg-",
    label: "MicroG-RE",
    packageName: "app.revanced.android.gms",
    icon: "microg-re",
    patchesRepo: "MorpheApp/MicroG-RE",
    section: "MicroG-RE Companion APK",
    microgRequired: false,
    description: "Official non-root Google Play Services companion required for Google and Truecaller sign-in.",
  },
  {
    id: "youtube",
    prefix: "youtube_",
    label: "YouTube",
    packageName: "com.google.android.youtube",
    icon: "youtube",
    patchesRepo: "MorpheApp/morphe-patches",
    section: "Morphe Build Summary",
    microgRequired: true,
    description: "Ad-free video playback with SponsorBlock, Return YouTube Dislike, and background play.",
  },
  {
    id: "youtube-music",
    prefix: "youtube-music_",
    label: "YouTube Music",
    packageName: "com.google.android.apps.youtube.music",
    icon: "youtube-music",
    patchesRepo: "MorpheApp/morphe-patches",
    section: "Morphe Build Summary",
    microgRequired: true,
    description: "Ad-free music streaming with background playback and audio-quality controls.",
  },
  {
    id: "reddit",
    prefix: "reddit_",
    label: "Reddit",
    packageName: "com.reddit.frontpage",
    icon: "reddit",
    patchesRepo: "MorpheApp/morphe-patches",
    section: "Morphe Build Summary",
    microgRequired: false,
    description: "Ad-free Reddit client with feed cleanup and Play Integrity sign-in compatibility.",
  },
  {
    id: "google-photos",
    prefix: "google-photos_",
    label: "Google Photos",
    packageName: "com.google.android.apps.photos",
    icon: "google-photos",
    patchesRepo: "RookieEnough/De-Vanced",
    section: "De-Vanced Patched Release",
    microgRequired: true,
    description: "Unlimited Storage Saver backup, Magic Editor, and AI photo editing tools.",
  },
  {
    id: "truecaller",
    prefix: "truecaller_",
    label: "Truecaller",
    packageName: "com.truecaller",
    icon: "truecaller",
    patchesRepo: "heval99/Heval-Morphe-Patches",
    section: "Heval Truecaller Patched Release",
    microgRequired: true,
    description: "Caller ID and spam blocking with Premium features and clean UI defaults enabled.",
  },
  {
    id: "inshot",
    prefix: "inshot_",
    label: "InShot",
    packageName: "com.camerasideas.instashot",
    icon: "inshot",
    patchesRepo: "mich111discord/MightyMichs-Patches",
    section: "MightyMichs InShot Patched Release",
    microgRequired: false,
    description: "Video and photo editor with offline Pro filters, watermark removal, and HD export.",
  },
];

export const TRACK_A_BY_ID = Object.fromEntries(TRACK_A_APPS.map((a) => [a.id, a]));
export const TRACK_A_ORDER = Object.fromEntries(TRACK_A_APPS.map((a, i) => [a.id, i]));

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function cleanTableText(value) {
  return String(value ?? "").replace(/\|/g, "/").replace(/\r?\n/g, " ").trim();
}

export function fmtUtcDate(value) {
  if (value === null || value === undefined || value === "") return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function normalizeAppId(rawId) {
  return String(rawId || "").trim().toLowerCase().replace(/-arm64-v8a$/i, "");
}

export function officialAppUrl(packageName) {
  const pkg = String(packageName || "").trim();
  if (!pkg || pkg === "—") return "";
  if (OFFICIAL_APP_URLS[pkg]) return OFFICIAL_APP_URLS[pkg];
  return `https://play.google.com/store/apps/details?id=${encodeURIComponent(pkg)}`;
}

export function resolvePresetFile(appId, presetsDir = join(REPO_ROOT, "presets")) {
  const id = normalizeAppId(appId);
  if (!id || !existsSync(presetsDir)) return null;
  const mapped = PRESET_FILES[id];
  if (mapped && existsSync(join(presetsDir, mapped))) return mapped;
  const files = readdirSync(presetsDir);
  return files.find((f) => {
    const low = f.toLowerCase();
    return low === `${id}.txt` || low === `${id}.json`;
  }) || null;
}

export function presetBlobUrl(appId, repo = DEFAULT_REPO, presetsDir = join(REPO_ROOT, "presets")) {
  const file = resolvePresetFile(appId, presetsDir);
  if (!file) return null;
  return {
    file,
    label: file.replace(/\.(txt|json)$/i, ""),
    url: `https://github.com/${repo}/blob/main/presets/${encodeURIComponent(file)}`,
  };
}

function readJsonSafe(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

export function resolveMicrogArtifactName({ trackAAssets = [], root = REPO_ROOT } = {}) {
  const live = (trackAAssets || [])
    .filter((name) => /^microg[-_].*\.apk$/i.test(String(name)))
    .sort();
  if (live.length) return live[live.length - 1];

  const stableFavs = readJsonSafe(join(root, "config/stable-favs.json"));
  const stableArtifact = stableFavs?.apps?.["microg-re"]?.artifact;
  if (stableArtifact && /\.apk$/i.test(stableArtifact)) return stableArtifact;

  const patchVersions = readJsonSafe(join(root, "config/patch-versions.json"));
  const ver = String(patchVersions?.microg_re || "").replace(/^v/i, "").trim();
  if (ver) return `microg-re_${ver}.apk`;

  return "";
}

export function microgDirectDownloadUrl({ repo = DEFAULT_REPO, trackAAssets = [], root = REPO_ROOT } = {}) {
  const artifact = resolveMicrogArtifactName({ trackAAssets, root });
  if (artifact) {
    return `https://github.com/${repo}/releases/download/${TRACK_A_TAG}/${encodeURIComponent(artifact)}`;
  }
  return `https://github.com/${repo}/releases/tag/${TRACK_A_TAG}`;
}

export function iconAssetPath(appId, root = REPO_ROOT) {
  const id = normalizeAppId(appId);
  if (!id) return "";
  const rel = `assets/icons/${id}.png`;
  return existsSync(join(root, rel)) ? rel : "";
}

export function iconCdnUrl(appId, repo = DEFAULT_REPO, root = REPO_ROOT) {
  const rel = iconAssetPath(appId, root);
  return rel ? `https://cdn.jsdelivr.net/gh/${repo}@main/${rel}` : "";
}

export function cleanAppDescription(raw, { appliedCount } = {}) {
  const text = cleanTableText(raw);
  const autoMatch = text.match(/^Auto-discovered from [^\s(]+ \((?:[^,]+,\s*)?(\d+)\s+patch\(es\)\)\.?$/i);
  if (autoMatch) {
    const count = typeof appliedCount === "number" && appliedCount > 0 ? appliedCount : Number(autoMatch[1]);
    return count === 1 ? "Community patch (1 patch)." : `Community patch (${count} patches).`;
  }
  if (!text) {
    if (typeof appliedCount === "number" && appliedCount > 0) {
      return appliedCount === 1 ? "Community patch (1 patch)." : `Community patch (${appliedCount} patches).`;
    }
    return "Patched non-root Android APK.";
  }
  return text;
}

export function formatPatchTagLink(patchesRepo, patchesTag, patchesUrl) {
  const repoName = String(patchesRepo || "").trim() || "upstream";
  const tag = String(patchesTag || "stable").trim();
  const url = patchesUrl
    || (tag && !["latest", "stable"].includes(tag.toLowerCase())
      ? `https://github.com/${repoName}/releases/tag/${encodeURIComponent(tag)}`
      : `https://github.com/${repoName}/releases`);
  return `[${repoName} \`${tag}\`](${url})`;
}

export function formatAppRowHtml({
  id,
  label,
  packageName,
  effectivePackageName,
  version,
  patchesRepo,
  patchesTag,
  patchesUrl,
  appliedCount,
  failedCount,
  patchNote,
  builtAt,
  downloadUrl,
  description,
  microgRequired = false,
  microgUrl = "",
  repo = DEFAULT_REPO,
  root = REPO_ROOT,
  iconSize = 36,
  statusSuffix = "",
}) {
  const normId = normalizeAppId(id);
  const displayPkg = effectivePackageName || packageName || "";
  const origPkg = packageName || effectivePackageName || "";
  const officialUrl = officialAppUrl(origPkg);
  const preset = presetBlobUrl(normId, repo, join(root, "presets"));
  const iconSrc = iconCdnUrl(normId, repo, root);
  const safeLabel = escapeHtml(label || normId || "App");
  const safeVersion = escapeHtml(version || "—");

  const iconHtml = iconSrc
    ? `<img src="${iconSrc}" width="${iconSize}" height="${iconSize}" alt="${safeLabel}" />`
    : "📱";

  // Column 1: Icon → App Name → Package Name → Version
  const appCellParts = [iconHtml, `<strong>${safeLabel}</strong>`];
  if (displayPkg) appCellParts.push(`<code>${escapeHtml(displayPkg)}</code>`);
  appCellParts.push(`<code>${safeVersion}</code>`);
  const appCell = appCellParts.join("<br>");

  // Column 2: Patch repo/tag, counts (or note), build date (omitted if unknown)
  const patchParts = [formatPatchTagLink(patchesRepo, patchesTag, patchesUrl)];
  if (patchNote) {
    patchParts.push(escapeHtml(patchNote));
  } else if (typeof appliedCount === "number") {
    patchParts.push(`✅ ${appliedCount} / ❌ ${failedCount ?? 0}`);
  }
  const dateStr = fmtUtcDate(builtAt);
  if (dateStr) patchParts.push(`Built ${dateStr}`);
  const patchCell = patchParts.join("<br>");

  // Column 3: Direct APK Download + Official App Page
  const linkParts = [];
  if (downloadUrl) linkParts.push(`[⬇️ Download APK](${downloadUrl})`);
  if (officialUrl) linkParts.push(`[Official Page](${officialUrl})`);
  const linksCell = linkParts.length ? linkParts.join("<br>") : "—";

  // Column 4: Short description + Preset + MicroG-RE direct download
  const descParts = [`${cleanAppDescription(description, { appliedCount })}${statusSuffix}`];
  const extras = [];
  if (preset) extras.push(`<a href="${preset.url}">📋 ${escapeHtml(preset.label)} Preset</a>`);
  if (microgRequired && microgUrl) {
    extras.push(`<a href="${microgUrl}">Requires MicroG-RE (Download APK)</a>`);
  }
  if (extras.length) descParts.push(`<sub>${extras.join(" · ")}</sub>`);
  const descCell = descParts.join("<br>");

  return `| ${appCell} | ${patchCell} | ${linksCell} | ${descCell} |`;
}

// Ultra-compact 4-column Markdown row used for large auto-discovered Track B
// tables so 300+ apps stay under GitHub's 125,000-character release body cap.
export function formatCompactAppRow({
  id,
  label,
  packageName,
  effectivePackageName,
  version,
  patchesRepo,
  patchesTag,
  patchesUrl,
  appliedCount,
  failedCount,
  downloadUrl,
  description,
  microgRequired = false,
  microgUrl = "",
  repo = DEFAULT_REPO,
  root = REPO_ROOT,
}) {
  const normId = normalizeAppId(id);
  const displayPkg = effectivePackageName || packageName || "";
  const origPkg = packageName || effectivePackageName || "";
  const officialUrl = officialAppUrl(origPkg);
  const preset = presetBlobUrl(normId, repo, join(root, "presets"));

  const appParts = [`**${cleanTableText(label)}**`];
  if (displayPkg) appParts.push(`\`${displayPkg}\``);
  appParts.push(`\`${version || "—"}\``);
  const appCell = appParts.join("<br>");

  const patchCell = formatPatchTagLink(patchesRepo, patchesTag, patchesUrl)
    + (typeof appliedCount === "number" ? `<br>✅ ${appliedCount}/❌ ${failedCount ?? 0}` : "");

  const linkParts = [];
  if (downloadUrl) linkParts.push(`[APK](${downloadUrl})`);
  if (officialUrl) linkParts.push(`[Official](${officialUrl})`);
  const linksCell = linkParts.length ? linkParts.join(" · ") : "—";

  const extras = [];
  if (preset) extras.push(`[Preset](${preset.url})`);
  if (microgRequired && microgUrl) extras.push(`[MicroG-RE](${microgUrl})`);
  const descBase = cleanAppDescription(description, { appliedCount });
  const descCell = extras.length ? `${descBase} · ${extras.join(" · ")}` : descBase;

  return `| ${appCell} | ${patchCell} | ${linksCell} | ${descCell} |`;
}

export const RELEASE_TABLE_HEADER = [
  "| App | Patch | Links | Description |",
  "| :--- | :--- | :--- | :--- |",
];

export const COMMUNITY_TABLE_HEADER = [
  "| App | Version | Patch | Download |",
  "| :--- | :--- | :--- | :--- |",
];

// Strip repo/clone suffixes like "(Hush Clone)" or "(JoFSlash)" so the
// simplified community table shows the clean official app name.
export function cleanOfficialAppName(rawLabel) {
  return cleanTableText(rawLabel)
    .replace(/\s*\([^)]*\)\s*$/, "")
    .trim() || cleanTableText(rawLabel);
}

// Simplified 4-column Markdown row for Community Builds (explore-release):
// Official App Name + package name | App Version | Patch Name + Version | Direct Download Link.
export function formatSimplifiedCommunityRow({
  label,
  packageName,
  effectivePackageName,
  version,
  patchesRepo,
  patchesTag,
  patchesUrl,
  downloadUrl,
}) {
  const displayName = cleanOfficialAppName(label);
  const displayPkg = effectivePackageName || packageName || "";
  const appCell = displayPkg
    ? `**${displayName}**<br>\`${displayPkg}\``
    : `**${displayName}**`;
  const verCell = `\`${version || "—"}\``;
  const patchCell = formatPatchTagLink(patchesRepo, patchesTag, patchesUrl);
  const downloadCell = downloadUrl ? `[Download APK](${downloadUrl})` : "—";
  return `| ${appCell} | ${verCell} | ${patchCell} | ${downloadCell} |`;
}

// Embed/extract lossless per-app JSON metadata inside HTML comments so
// incremental Track A single-builder updates can merge into ONE single table
// without losing sibling rows or duplicating sections.
const META_COMMENT_RE = /<!--\s*MORFMOTION_RECORDS:([\s\S]*?)\s*-->/;

export function encodeRecordsComment(records) {
  const safe = JSON.stringify(records).replace(/-->/g, "--\\u003e");
  return `<!-- MORFMOTION_RECORDS:${safe} -->`;
}

export function decodeRecordsComment(body) {
  const m = String(body || "").match(META_COMMENT_RE);
  if (!m) return null;
  try {
    const parsed = JSON.parse(m[1]);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function findTrackAMetaByAsset(assetName) {
  const lower = String(assetName || "").toLowerCase();
  for (const app of TRACK_A_APPS) {
    const prefix = lower.startsWith(app.prefix)
      ? app.prefix
      : app.altPrefix && lower.startsWith(app.altPrefix)
        ? app.altPrefix
        : null;
    if (prefix) {
      const version = String(assetName)
        .slice(prefix.length)
        .replace(/\.apk$/i, "")
        .replace(/-(patched|icon-arm64-v8a|arm64-v8a)$/i, "");
      return { ...app, asset: assetName, version: version || "unknown" };
    }
  }
  return null;
}
