#!/usr/bin/env node
// Generates docs/index.html — the public catalog website (GitHub Pages).
// Data comes from the live GitHub releases (assets) joined with local
// configs (app labels/packages/descriptions, presets, stable registry),
// so the site always reflects what is actually downloadable right now.
// Re-run by .github/workflows/update-site.yml after every publish.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = process.env.SITE_REPO || process.env.GITHUB_REPOSITORY || "shovon05/MorfMotion";
const AUTO_TAG = process.env.AUTO_TAG || "auto-release";
const EXPLORE_TAG = process.env.EXPLORE_TAG || "explore-release";
const MICROG_LATEST_URL = "https://github.com/MorpheApp/MicroG-RE/releases/latest";

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function readJsonSafe(path, fallback = null) {
  try {
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;
  } catch {
    return fallback;
  }
}

function ghRelease(tag) {
  const out = execFileSync("gh", ["api", `repos/${REPO}/releases/tags/${tag}`], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(out);
}

function parseAssetVersion(assetName, id) {
  const lower = assetName.toLowerCase();
  for (const sep of ["_", "-"]) {
    if (lower.startsWith(`${id}${sep}`)) {
      return assetName.slice(id.length + 1).replace(/\.apk$/i, "").replace(/-(patched|icon-arm64-v8a|arm64-v8a)$/i, "");
    }
  }
  return "";
}

function findAsset(assets, id) {
  const lowerId = String(id).toLowerCase();
  return assets.find((a) => a.name.toLowerCase().startsWith(`${lowerId}_`) || a.name.toLowerCase().startsWith(`${lowerId}-`)) || null;
}

function fmtDate(value) {
  const d = value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function fmtSize(bytes) {
  if (!bytes) return "";
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

const PRESET_FILES = { youtube: "YouTube.txt", "youtube-music": "Music.txt", reddit: "Reddit.txt" };
const presetsDir = join(root, "presets");
const presetFiles = existsSync(presetsDir) ? readdirSync(presetsDir) : [];
function presetFor(id) {
  const mapped = PRESET_FILES[id];
  if (mapped && presetFiles.includes(mapped)) return mapped;
  return presetFiles.find((f) => f.toLowerCase() === `${String(id).toLowerCase()}.txt`) || null;
}

const FAV_DESCRIPTIONS = {
  youtube: "Ad-free YouTube with SponsorBlock, Return YouTube Dislike & background play.",
  "youtube-music": "Ad-free YouTube Music streaming with background playback & high-quality audio.",
  reddit: "Ad-free Reddit client with clean feed & privacy enhancements.",
  "google-photos": "Unlimited Storage Saver backup, Magic Editor & AI photo tools.",
  truecaller: "Caller ID & spam blocker with Premium features unlocked.",
  inshot: "All-in-one video & photo editor with Pro filters, effects, and HD export.",
  "microg-re": "Official MicroG for patched Google apps — sign-in, Drive backup and push notifications, without Google Play Services.",
};
const MICROG_REQUIRED = new Set(["youtube", "youtube-music", "google-photos", "truecaller"]);
const PATCH_SOURCES = {
  morphe: "MorpheApp/morphe-patches",
  devanced: "RookieEnough/De-Vanced",
  heval: "heval99/Heval-Morphe-Patches",
  mightymich: "mich111discord/MightyMichs-Patches",
  microg: "MorpheApp/MicroG-RE",
};
const FAV_PATCH_KEY = {
  youtube: "morphe",
  "youtube-music": "morphe",
  reddit: "morphe",
  "google-photos": "devanced",
  truecaller: "heval",
  inshot: "mightymich",
  "microg-re": "microg",
};

async function collectFavourites(autoAssets) {
  const stable = readJsonSafe(join(root, "config", "stable-favs.json"), { apps: {} }) || { apps: {} };
  const patchVersions = readJsonSafe(join(root, "config", "patch-versions.json"), {}) || {};
  const favs = [];

  const morpheMod = await import(pathToFileURL(join(root, "scripts", "morphe.mjs")).href);
  for (const [id, cfg] of Object.entries(morpheMod.morpheAppConfigs || {})) {
    favs.push({ id: String(cfg.baseId || id).replace(/-arm64-v8a$/i, ""), label: cfg.label || id, pkg: cfg.packageName });
  }
  for (const builderFile of ["devanced-builder.mjs", "heval-builder.mjs", "mightymich-builder.mjs"]) {
    const mod = await import(pathToFileURL(join(root, "scripts", builderFile)).href);
    for (const [id, cfg] of Object.entries(mod.appConfigs || {})) {
      favs.push({ id: String(cfg.baseId || id), label: cfg.label || id, pkg: cfg.packageName });
    }
  }
  favs.push({ id: "microg-re", label: "MicroG-RE", pkg: "app.revanced.android.gms" });

  return favs
    .map((fav) => {
      const asset = findAsset(autoAssets, fav.id);
      if (!asset) return null;
      const stableEntry = stable.apps?.[fav.id] || {};
      const patchKey = FAV_PATCH_KEY[fav.id] || "morphe";
      const patchRepo = stableEntry.patchesRepo || PATCH_SOURCES[patchKey] || "";
      const patchTag = stableEntry.patchesTag
        || (patchKey === "microg" ? patchVersions.microg_re : patchVersions[patchKey === "morphe" ? "morphe" : patchKey]) || "";
      return {
        id: fav.id,
        label: fav.label.replace(/\s*\(arm64-v8a\)$/i, ""),
        pkg: fav.pkg || "",
        icon: fav.id,
        version: parseAssetVersion(asset.name, fav.id),
        patchRepo,
        patchTag: String(patchTag),
        built: fmtDate(asset.updated_at),
        size: fmtSize(asset.size),
        downloadUrl: asset.browser_download_url,
        preset: presetFor(fav.id),
        microgRequired: MICROG_REQUIRED.has(fav.id),
        desc: FAV_DESCRIPTIONS[fav.id] || "Patched non-root Android app.",
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.label.localeCompare(b.label));
}

async function collectCommunity(exploreAssets) {
  const exploreMod = await import(pathToFileURL(join(root, "scripts", "explore-builder.mjs")).href);
  const state = readJsonSafe(join(root, "config", "community-state.json"), { targets: {} }) || { targets: {} };
  const entries = [];
  for (const spec of exploreMod.allExploreSpecs()) {
    const asset = findAsset(exploreAssets, spec.id);
    if (!asset) continue;
    const tag = state.targets?.[spec.id]?.patchesTag || "";
    const shortNotes = String(spec.notes || "Patched community non-root Android app.")
      .replace(/\|/g, "/")
      .trim()
      .slice(0, 160);
    entries.push({
      id: spec.id,
      label: spec.label,
      pkg: spec.clonedPackageName || spec.packageName || "",
      icon: existsSync(join(root, "assets", "icons", `${spec.id}.png`)) ? spec.id : null,
      version: parseAssetVersion(asset.name, spec.id),
      patchRepo: spec.patchesRepo,
      patchTag: tag,
      built: fmtDate(asset.updated_at),
      size: fmtSize(asset.size),
      downloadUrl: asset.browser_download_url,
      preset: presetFor(spec.id),
      microgRequired: Boolean(spec.microgRequired),
      desc: shortNotes,
    });
  }
  return entries.sort((a, b) => a.label.localeCompare(b.label));
}

function rowHtml(entry) {
  const iconHtml = entry.icon
    ? `<img class="app-icon" src="https://cdn.jsdelivr.net/gh/${REPO}@main/assets/icons/${entry.icon}.png" width="48" height="48" alt="${esc(entry.label)} icon" loading="lazy">`
    : `<span class="app-icon app-icon-fallback" aria-hidden="true">📱</span>`;
  const presetHtml = entry.preset
    ? `<a class="preset-btn" href="https://github.com/${REPO}/blob/main/presets/${encodeURIComponent(entry.preset)}">📋 ${esc(entry.preset.replace(/\.txt$/i, ""))} preset</a>`
    : "";
  const microgHtml = entry.microgRequired
    ? `<div class="microg-note"><a href="${MICROG_LATEST_URL}">Requires microG – Download here</a></div>`
    : "";
  const patchText = entry.patchTag && !["stable", "latest"].includes(entry.patchTag.toLowerCase())
    ? `<a href="https://github.com/${entry.patchRepo}/releases/tag/${encodeURIComponent(entry.patchTag)}">${esc(entry.patchRepo)} <code>${esc(entry.patchTag)}</code></a>`
    : `<a href="https://github.com/${entry.patchRepo}/releases">${esc(entry.patchRepo)}</a>`;
  const meta = [
    entry.version ? `v${esc(entry.version)}` : "",
    entry.built ? `Built ${esc(entry.built)}` : "",
    entry.size,
  ].filter(Boolean).join(" · ");
  return `<li class="app-row" data-search="${esc(`${entry.label} ${entry.pkg} ${entry.patchRepo}`.toLowerCase())}">
    <div class="app-main">
      <div class="app-head">${iconHtml}<div class="app-titles"><h3>${esc(entry.label)}</h3><code>${esc(entry.pkg)}</code>${microgHtml}</div><div class="app-actions">${presetHtml}<a class="download-btn" href="${esc(entry.downloadUrl)}">Download APK</a></div></div>
      <p class="app-desc">${esc(entry.desc)}</p>
      <p class="app-meta">${patchText}${meta ? ` · ${meta}` : ""}</p>
    </div>
  </li>`;
}

function buildHtml({ favourites, community, generatedAt }) {
  const favRows = favourites.map(rowHtml).join("\n");
  const comRows = community.map(rowHtml).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MorfMotion — Patched Apps Catalog</title>
<meta name="description" content="Non-root patched Android apps (YouTube, YouTube Music, Reddit, Google Photos, Truecaller, InShot) plus a community showcase — built automatically, one tap to download.">
<style>
:root{--bg:#0b1220;--panel:#111c2e;--panel2:#16233a;--text:#e6edf3;--muted:#8b98a5;--accent:#7c6cff;--green:#22c55e;--line:#22314d;--amber:#f59e0b}
@media (prefers-color-scheme:light){:root{--bg:#f4f6fa;--panel:#ffffff;--panel2:#eef1f6;--text:#1f2937;--muted:#64748b;--line:#d9e0ea}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:920px;margin:0 auto;padding:0 16px 64px}
header.top{position:sticky;top:0;background:var(--bg);border-bottom:1px solid var(--line);z-index:5}
.top-in{max-width:920px;margin:0 auto;padding:12px 16px;display:flex;gap:12px;align-items:center}
.wordmark{font-weight:800;font-size:20px;letter-spacing:-.02em;color:var(--text);text-decoration:none}
.wordmark span{color:var(--accent)}
.top-in input{flex:1;max-width:340px;margin-left:auto;padding:9px 12px;border-radius:999px;border:1px solid var(--line);background:var(--panel);color:var(--text);font-size:15px}
.top-in input:focus-visible,.download-btn:focus-visible,.preset-btn:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.hero{padding:36px 0 8px}
.hero h1{font-size:clamp(28px,6vw,44px);line-height:1.08;margin:0 0 10px;letter-spacing:-.03em}
.hero p{color:var(--muted);max-width:62ch;margin:0 0 14px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}
.chip{background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:4px 12px;font-size:13px;color:var(--muted)}
.chip strong{color:var(--text)}
section{margin-top:36px}
section h2{font-size:24px;margin:0 0 4px;letter-spacing:-.02em}
section .lede{color:var(--muted);margin:0 0 16px;max-width:68ch}
.caution{border-left:4px solid var(--amber);background:var(--panel);border-radius:0 10px 10px 0;padding:12px 16px;margin:0 0 16px}
.caution strong{color:var(--amber)}
ul.apps{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.app-row{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.app-head{display:flex;gap:12px;align-items:flex-start}
.app-icon{width:48px;height:48px;border-radius:12px;flex:none}
.app-icon-fallback{display:grid;place-items:center;background:var(--panel2);font-size:24px}
.app-titles{flex:1;min-width:0}
.app-titles h3{margin:0;font-size:17px}
.app-titles code{font-size:13px;color:var(--muted);overflow-wrap:anywhere}
.microg-note{font-size:12px;margin-top:2px}
.microg-note a{color:var(--accent)}
.app-actions{display:flex;flex-direction:column;gap:8px;align-items:stretch;flex:none}
.download-btn{background:var(--green);color:#06210f;font-weight:700;text-decoration:none;border-radius:999px;padding:9px 16px;font-size:14px;text-align:center;white-space:nowrap}
.preset-btn{border:1px solid var(--line);color:var(--text);text-decoration:none;border-radius:999px;padding:6px 12px;font-size:13px;text-align:center;background:var(--panel2)}
.app-desc{margin:8px 0 4px;color:var(--text)}
.app-meta{margin:0;color:var(--muted);font-size:13px}
.app-meta a{color:var(--accent)}
.app-meta code{font-size:12px}
.how{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}
.how div{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.how h3{margin:0 0 6px;font-size:15px}
.how p{margin:0;color:var(--muted);font-size:14px}
footer{margin-top:48px;color:var(--muted);font-size:13px;border-top:1px solid var(--line);padding-top:16px}
footer a{color:var(--accent)}
.empty{display:none;color:var(--muted);padding:16px 0}
@media (max-width:560px){.app-head{flex-wrap:wrap}.app-actions{flex-direction:row;width:100%}.download-btn{flex:1}}
</style>
</head>
<body>
<header class="top"><div class="top-in">
<a class="wordmark" href="./">Morf<span>Motion</span></a>
<input id="search" type="search" placeholder="Search apps…" aria-label="Search apps">
</div></header>
<main class="wrap">
<div class="hero">
<h1>Patched apps, built by automation.</h1>
<p>Non-root Android apps patched with Morphe and community patch bundles — rebuilt automatically when new patches or app versions appear, verified before publishing, and one tap away below. No searching around, no manual steps.</p>
<div class="chips">
<span class="chip"><strong>${favourites.length}</strong> favourites</span>
<span class="chip"><strong>${community.length}</strong> community apps</span>
<span class="chip">Catalog updated <strong>${esc(generatedAt)}</strong></span>
<span class="chip">arm64-v8a · no root</span>
</div>
</div>

<section aria-labelledby="fav-h">
<h2 id="fav-h">My Favourites</h2>
<p class="lede">The apps I use every day — strictly verified builds. If a new build doesn’t pass verification, the previous working build stays here.</p>
<ul class="apps" id="fav-list">
${favRows}
</ul>
<p class="empty" data-empty-for="fav-list">No favourites match your search.</p>
</section>

<section aria-labelledby="com-h">
<h2 id="com-h">Community Showcase</h2>
<div class="caution"><strong>Caution — community builds:</strong> these come from third-party community patch repos and are not equally tested. Use at your own risk; some apps may disappear from this list when their mirrors stop offering a compatible build.</div>
<ul class="apps" id="com-list">
${comRows}
</ul>
<p class="empty" data-empty-for="com-list">No community apps match your search.</p>
</section>

<section aria-labelledby="how-h">
<h2 id="how-h">How it works</h2>
<div class="how">
<div><h3>1. Check on schedule</h3><p>On the 15th and at month-end (Dhaka time), the pipeline checks upstream patch releases and recommended app versions.</p></div>
<div><h3>2. Build &amp; verify</h3><p>Apps are downloaded from mirror fallbacks, patched, signature-verified, and ABI-checked. Failures are never published.</p></div>
<div><h3>3. Publish here</h3><p>Verified APKs land in GitHub releases and this catalog updates itself — icons, versions, presets and download links included.</p></div>
</div>
</section>

<footer>
Built automatically by <a href="https://github.com/${REPO}">MorfMotion on GitHub</a> ·
<a href="https://github.com/${REPO}/releases/tag/${AUTO_TAG}">Favourites release</a> ·
<a href="https://github.com/${REPO}/releases/tag/${EXPLORE_TAG}">Community release</a> ·
<a href="${MICROG_LATEST_URL}">MicroG-RE (latest stable)</a><br>
Community builds are third-party patched apps — not equally tested. Favourites are the recommended track.
</footer>
</main>
<script>
const input = document.getElementById('search');
input.addEventListener('input', () => {
  const q = input.value.trim().toLowerCase();
  for (const listId of ['fav-list', 'com-list']) {
    const list = document.getElementById(listId);
    let visible = 0;
    for (const row of list.children) {
      const show = !q || row.dataset.search.includes(q);
      row.style.display = show ? '' : 'none';
      if (show) visible++;
    }
    document.querySelector('[data-empty-for="' + listId + '"]').style.display = visible ? 'none' : 'block';
  }
});
</script>
</body>
</html>
`;
}

async function main() {
  const [autoRelease, exploreRelease] = [ghRelease(AUTO_TAG), ghRelease(EXPLORE_TAG)];
  const autoAssets = autoRelease.assets || [];
  const exploreAssets = exploreRelease.assets || [];
  const favourites = await collectFavourites(autoAssets);
  const community = await collectCommunity(exploreAssets);
  if (!favourites.length) throw new Error("build-site: no favourite assets found on auto-release; refusing to publish an empty catalog");
  const generatedAt = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const html = buildHtml({ favourites, community, generatedAt });
  const docsDir = join(root, "docs");
  mkdirSync(docsDir, { recursive: true });
  writeFileSync(join(docsDir, "index.html"), html);
  const nojekyll = join(docsDir, ".nojekyll");
  if (!existsSync(nojekyll)) writeFileSync(nojekyll, "");
  console.log(`build-site: ${favourites.length} favourites, ${community.length} community apps -> docs/index.html`);
}

main().catch((err) => {
  console.error(err?.stack || err?.message || String(err));
  process.exit(1);
});
