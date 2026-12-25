#!/usr/bin/env node
// Auto-discovers Morphe community patch repos and newly supported apps,
// and computes incremental build plans so Track B only rebuilds changed targets.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

export const STATE_FILE = join(root, "config/community-state.json");
export const DISCOVERED_FILE = join(root, "config/community-discovered.json");
export const MAX_AUTO_BATCH_SIZE = 20;

// Deterministically shard oversized `community-auto-<owner>` batches into
// bounded slices so no single runner exceeds timeout-minutes or hogs concurrency.
export function shardAutoBatches(specs = [], maxPerBatch = MAX_AUTO_BATCH_SIZE) {
  const limit = Math.max(1, Number(maxPerBatch) || MAX_AUTO_BATCH_SIZE);
  const autoGroups = new Map();
  const baseBySpecIndex = new Map();

  specs.forEach((spec, idx) => {
    const m = String(spec?.batch || "").match(/^(community-auto-[a-z0-9_]+?)(?:-\d+)?$/i);
    if (!m) return;
    const base = m[1].toLowerCase();
    baseBySpecIndex.set(idx, base);
    if (!autoGroups.has(base)) autoGroups.set(base, []);
    autoGroups.get(base).push(spec);
  });

  const assignedBatchById = new Map();
  for (const [base, group] of autoGroups.entries()) {
    if (group.length <= limit) {
      for (const spec of group) assignedBatchById.set(spec.id, base);
      continue;
    }
    const sorted = [...group].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    sorted.forEach((spec, idx) => {
      const shard = Math.floor(idx / limit) + 1;
      assignedBatchById.set(spec.id, `${base}-${shard}`);
    });
  }

  return specs.map((spec, idx) => {
    if (!baseBySpecIndex.has(idx)) return spec;
    const nextBatch = assignedBatchById.get(spec.id);
    return nextBatch && spec.batch !== nextBatch ? { ...spec, batch: nextBatch } : spec;
  });
}

// Track A (My Favourites) packages are strictly isolated and never touched by Track B discovery.
export const TRACK_A_PACKAGES = new Set([
  "com.google.android.youtube",
  "com.google.android.apps.youtube.music",
  "com.reddit.frontpage",
  "com.google.android.apps.photos",
  "com.truecaller",
  "com.camerasideas.instashot",
  "app.revanced.android.gms",
]);

function readJsonSafe(path, fallback = null) {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

function githubHeaders() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "MorfMotion-Community-Discovery",
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: githubHeaders(), signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { "User-Agent": "MorfMotion-Community-Discovery" }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

export function slugifyAppId(packageName, fallback = "app") {
  const tail = String(packageName || fallback)
    .split(".")
    .filter((seg) => !["com", "org", "net", "io", "android", "app", "mobile"].includes(seg.toLowerCase()))
    .slice(-2)
    .join("-");
  const clean = (tail || fallback).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return clean || "community-app";
}

export function extractPatchReposFromAwesomeSources(
  sourcesJson,
  reposJson,
  { minStars = 15, maxRepos = 120 } = {},
) {
  if (!sourcesJson || typeof sourcesJson !== "object" || !reposJson || typeof reposJson !== "object") {
    return [];
  }
  const byRepo = new Map();
  for (const [url, meta] of Object.entries(sourcesJson)) {
    if (meta?.disabled) continue;
    if (typeof url !== "string" || !url.startsWith("https://github.com/")) continue;
    const id = meta?.id;
    const entry = id ? reposJson[id] : null;
    const repo = String(entry?.repo || "").replace(/\.git$/i, "").trim();
    if (!repo || !repo.includes("/")) continue;
    const low = repo.toLowerCase();
    const name = low.split("/")[1] || "";
    if (
      low.startsWith("morpheapp/")
      || low.includes("awesome-morphe")
      || /morphe-(cli|manager|api|sdk|website|docs)$/.test(name)
      || /(^|-)revanced-patches/.test(name)
      || ["website", "docs", "homebrew-tap"].includes(name)
    ) continue;
    const stars = Number(entry?.stars || 0);
    if (stars < minStars) continue;
    const prev = byRepo.get(repo);
    if (!prev || stars > prev) byRepo.set(repo, stars);
  }
  return [...byRepo.entries()]
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
    .slice(0, Math.max(1, maxRepos))
    .map(([repo]) => repo);
}

export function extractPatchReposFromAwesomeReadme(markdown) {
  // The awesome-morphe list is the approval source: accept every repo it
  // links (official Morphe tooling excluded). Whether a repo really ships
  // patches is verified downstream by requiring a .mpp release asset.
  const repos = new Set();
  const re = /https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/g;
  let m;
  while ((m = re.exec(String(markdown || ""))) !== null) {
    const repo = m[1].replace(/\.git$/i, "");
    const low = repo.toLowerCase();
    const name = low.split("/")[1] || "";
    if (
      low.startsWith("morpheapp/")
      || low.includes("awesome-morphe")
      || /morphe-(cli|manager|api|sdk|website|docs)$/.test(name)
      || ["website", "docs", "homebrew-tap"].includes(name)
    ) continue;
    repos.add(repo);
  }
  return [...repos].sort();
}

const PACKAGE_ID_RE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;

export function isValidPackageId(value) {
  return typeof value === "string" && PACKAGE_ID_RE.test(value);
}

export function parsePackagesFromPatchListJson(payload) {
  const list = Array.isArray(payload) ? payload : Array.isArray(payload?.patches) ? payload.patches : [];
  const counts = new Map();
  for (const patch of list) {
    const cp = patch?.compatiblePackages;
    if (!cp) continue;
    if (Array.isArray(cp)) {
      for (const item of cp) {
        // Entries carry both packageName (the real ID) and name (display
        // label, e.g. "Eyecon"). Prefer packageName, and only accept
        // values that actually look like package IDs.
        const candidate = typeof item === "string" ? item : (item?.packageName || item?.name);
        if (isValidPackageId(candidate)) counts.set(candidate, (counts.get(candidate) || 0) + 1);
      }
    } else if (typeof cp === "object") {
      for (const name of Object.keys(cp)) {
        if (isValidPackageId(name)) counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
  }
  return counts;
}

export async function discoverCommunityUpdates({
  specs = [],
  existingAssets = [],
  force = false,
  enableRemoteDiscovery = true,
} = {}) {
  const state = readJsonSafe(STATE_FILE, { repos: {}, targets: {} }) || { repos: {}, targets: {} };
  const discovered = readJsonSafe(DISCOVERED_FILE, { targets: [] }) || { targets: [] };

  const knownRepos = new Set(specs.map((s) => s.patchesRepo));
  const knownPackages = new Set(specs.map((s) => s.packageName));

  if (enableRemoteDiscovery) {
    // Primary source: awesome-morphe structured registry (data/sources.json + data/repos.json).
    // README.md no longer lists individual patch bundles.
    try {
      const [sourcesJson, reposJson] = await Promise.all([
        fetchJson("https://raw.githubusercontent.com/nvbangg/awesome-morphe/main/data/sources.json"),
        fetchJson("https://raw.githubusercontent.com/nvbangg/awesome-morphe/main/data/repos.json"),
      ]);
      for (const repo of extractPatchReposFromAwesomeSources(sourcesJson, reposJson)) {
        knownRepos.add(repo);
      }
    } catch {
      // Non-fatal: fall back to README.md links and already-known repositories.
    }
    try {
      const readme = await fetchText("https://raw.githubusercontent.com/nvbangg/awesome-morphe/main/README.md");
      for (const repo of extractPatchReposFromAwesomeReadme(readme)) {
        knownRepos.add(repo);
      }
    } catch {
      // Non-fatal: continue with already-known community repositories.
    }
  }

  const latestByRepo = {};
  const changedRepos = new Set();
  const newlyDiscovered = [];

  for (const repo of [...knownRepos].sort()) {
    let rel;
    try {
      rel = await fetchJson(`https://api.github.com/repos/${repo}/releases/latest`);
    } catch {
      continue;
    }
    if (!rel || rel.draft || rel.prerelease) continue;
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const mppAsset = assets.find((a) => /\.mpp$/i.test(a.name || ""));
    if (!mppAsset) continue;

    const tag = String(rel.tag_name || "");
    latestByRepo[repo] = { tag, url: rel.html_url || `https://github.com/${repo}/releases`, checkedAt: new Date().toISOString() };
    if (state.repos?.[repo]?.tag !== tag) {
      changedRepos.add(repo);
    }

    // Auto-detect newly added packages inside patch bundles when patches-list JSON is published.
    const listAsset = assets.find((a) => /patches-list.*\.json$/i.test(a.name || "") || a.name === "patches.json");
    if (listAsset?.browser_download_url && changedRepos.has(repo)) {
      try {
        const listPayload = await fetchJson(listAsset.browser_download_url);
        const pkgCounts = parsePackagesFromPatchListJson(listPayload);
        for (const [pkg, count] of pkgCounts.entries()) {
          if (count < 1 || TRACK_A_PACKAGES.has(pkg) || knownPackages.has(pkg)) continue;
          if (discovered.targets.some((t) => t.packageName === pkg)) continue;
          const id = slugifyAppId(pkg);
          if (specs.some((s) => s.id === id) || newlyDiscovered.some((s) => s.id === id)) {
            console.warn(`discover: slug collision for ${pkg} (id "${id}"); skipping duplicate slug.`);
            continue;
          }
          knownPackages.add(pkg);
          newlyDiscovered.push({
            id,
            label: `${id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} (${repo.split("/")[0]})`,
            batch: `community-auto-${repo.split("/")[0].toLowerCase()}`,
            category: "Auto-Discovered Community",
            packageName: pkg,
            patchesRepo: repo,
            apkmirrorType: "bundle",
            apkmirrorDpi: "any",
            microgRequired: false,
            notes: `Auto-discovered from ${repo} (${tag}, ${count} patch(es)).`,
            optionOverrides: {},
            autoDiscovered: true,
          });
        }
      } catch {
        // Non-fatal: some bundles omit patches-list.json; existing specs still build via morphe-cli.
      }
    }
  }

  const assetSet = new Set(existingAssets.map((a) => String(a).toLowerCase()));
  const changedTargets = [];
  const reasons = {};
  // Bound how many brand-new auto-discovered apps enter the build queue in
  // one run. The rest stay queued (no state recorded yet) for later runs,
  // so a repo adding hundreds of apps cannot stall monthly publishing.
  const MAX_NEW_AUTO_PER_RUN = 24;
  let newAutoQueued = 0;

  for (const spec of [...specs, ...newlyDiscovered]) {
    if (spec.ciSkipReason) continue;
    const targetState = state.targets?.[spec.id];
    const repoTag = latestByRepo[spec.patchesRepo]?.tag || "";
    const hasLiveAsset = targetState?.artifactName
      ? assetSet.has(String(targetState.artifactName).toLowerCase())
      : [...assetSet].some((a) => a.startsWith(`${spec.id}_`) || a.startsWith(`${spec.id}-`));
    const isNewAutoTarget = !targetState && !!spec.autoDiscovered;

    if (force) {
      changedTargets.push(spec.id);
      reasons[spec.id] = "forced run";
    } else if (isNewAutoTarget && newAutoQueued >= MAX_NEW_AUTO_PER_RUN) {
      reasons[spec.id] = "queued for a later run (auto-discovery rollout cap)";
    } else if (!targetState) {
      changedTargets.push(spec.id);
      reasons[spec.id] = "new target";
      if (isNewAutoTarget) newAutoQueued += 1;
    } else if (repoTag && targetState.patchesTag !== repoTag) {
      changedTargets.push(spec.id);
      reasons[spec.id] = `patch update ${targetState.patchesTag || "none"} -> ${repoTag}`;
    } else if (!hasLiveAsset) {
      changedTargets.push(spec.id);
      reasons[spec.id] = "release asset missing";
    }
  }

  const allSpecs = shardAutoBatches([...specs, ...newlyDiscovered]);
  const changedSet = new Set(changedTargets);
  const changedBatches = [...new Set(allSpecs.filter((s) => changedSet.has(s.id)).map((s) => s.batch))];

  return {
    shouldBuild: changedTargets.length > 0,
    changedTargets,
    changedBatches,
    newlyDiscovered: shardAutoBatches(allSpecs).filter((s) => newlyDiscovered.some((n) => n.id === s.id)),
    latestByRepo,
    reasons,
  };
}

export function saveDiscoveryState({ manifests = [], latestByRepo = {}, newlyDiscovered = [] } = {}) {
  mkdirSync(dirname(STATE_FILE), { recursive: true });
  const prevState = readJsonSafe(STATE_FILE, { repos: {}, targets: {} }) || { repos: {}, targets: {} };
  const nextRepos = { ...(prevState.repos || {}), ...latestByRepo };
  const nextTargets = { ...(prevState.targets || {}) };

  for (const m of manifests) {
    for (const r of m?.records || []) {
      if (!r?.id) continue;
      nextTargets[r.id] = {
        patchesRepo: r.patchesRepo,
        patchesTag: r.patchesTag,
        packageName: r.packageName,
        appVersion: r.appVersion,
        artifactName: r.artifactName,
        status: r.status,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  writeFileSync(
    STATE_FILE,
    `${JSON.stringify({ updatedAt: new Date().toISOString(), repos: nextRepos, targets: nextTargets }, null, 2)}\n`,
  );

  if (newlyDiscovered.length) {
    const prevDiscovered = readJsonSafe(DISCOVERED_FILE, { targets: [] }) || { targets: [] };
    const existingIds = new Set((prevDiscovered.targets || []).map((t) => t.id));
    const merged = [...(prevDiscovered.targets || []), ...newlyDiscovered.filter((t) => !existingIds.has(t.id))];
    writeFileSync(DISCOVERED_FILE, `${JSON.stringify({ targets: merged }, null, 2)}\n`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || "plan";
  const force = args.includes("--force");
  const jsonFlag = args.includes("--json");
  const tagIdx = args.indexOf("--tag");
  const tag = tagIdx !== -1 && args[tagIdx + 1] ? args[tagIdx + 1] : "explore-release";

  const { allExploreSpecs } = await import("./explore-builder.mjs");

  let existingAssets = [];
  try {
    const raw = execFileSync("gh", ["release", "view", tag, "--json", "assets", "--jq", ".assets[].name"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    existingAssets = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } catch {
    existingAssets = [];
  }

  if (cmd === "plan") {
    const plan = await discoverCommunityUpdates({
      specs: allExploreSpecs(),
      existingAssets,
      force,
    });
    saveDiscoveryState({ newlyDiscovered: plan.newlyDiscovered, latestByRepo: plan.latestByRepo });
    if (jsonFlag) {
      console.log(JSON.stringify(plan, null, 2));
    } else {
      console.log(`Track B update check: shouldBuild=${plan.shouldBuild}, changedTargets=${plan.changedTargets.length}, newlyDiscovered=${plan.newlyDiscovered.length}`);
      for (const id of plan.changedTargets) {
        console.log(`  - ${id}: ${plan.reasons[id]}`);
      }
    }
    return;
  }

  throw new Error(`Unsupported command: ${cmd}`);
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  main().catch((err) => {
    console.error(err?.stack || err?.message || String(err));
    process.exit(1);
  });
}
