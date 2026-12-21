#!/usr/bin/env node
// Generates docs/catalog.json from live GitHub releases (`auto-release` +
// `explore-release`) and local repo metadata for the searchable web catalog
// served by GitHub Pages (docs/index.html).

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_REPO,
  REPO_ROOT,
  TRACK_A_ORDER,
  TRACK_A_TAG,
  TRACK_B_TAG,
  cleanAppDescription,
  iconCdnUrl,
  microgDirectDownloadUrl,
  officialAppUrl,
  presetBlobUrl,
} from "./catalog-meta.mjs";
import { extractLegacyTrackARecords } from "./publish-release.mjs";
import { parseExistingReadyRows, parseExploreCatalog } from "./publish-explore-release.mjs";
import { EXPLORE_SPECS, allExploreSpecs } from "../../scripts/explore-builder.mjs";

function gh(args, { allowFailure = false } = {}) {
  try {
    return execFileSync("gh", args, { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (err) {
    if (allowFailure) return null;
    throw new Error(`gh ${args.join(" ")} failed: ${err.stderr ? String(err.stderr).trim() : err.message}`);
  }
}

export function buildCatalogData({
  repo = DEFAULT_REPO,
  trackARecords = [],
  trackAAssets = [],
  trackBRecords = [],
  curatedIds = EXPLORE_SPECS.map((s) => s.id),
  specById = new Map(allExploreSpecs().map((s) => [s.id, s])),
  certSha256 = "",
  generatedAt = new Date().toISOString(),
} = {}) {
  const curatedSet = new Set(curatedIds);
  const microgUrl = microgDirectDownloadUrl({ repo, trackAAssets, root: REPO_ROOT });
  const apps = [];

  const sortedA = [...trackARecords].sort((a, b) => {
    const ai = TRACK_A_ORDER[a.id] ?? 99;
    const bi = TRACK_A_ORDER[b.id] ?? 99;
    return ai !== bi ? ai - bi : String(a.label || a.id).localeCompare(String(b.label || b.id));
  });

  for (const r of sortedA) {
    const preset = presetBlobUrl(r.id, repo, join(REPO_ROOT, "presets"));
    const dlUrl = r.artifact && r.artifact !== "N/A"
      ? `https://github.com/${repo}/releases/download/${TRACK_A_TAG}/${encodeURIComponent(r.artifact)}`
      : "";
    apps.push({
      id: r.id,
      track: "favourite",
      category: "Favourites",
      label: r.label,
      packageName: r.packageName,
      originalPackageName: r.packageName,
      version: r.version || "—",
      patchesRepo: r.patchesRepo || "",
      patchesTag: r.patchesTag || "stable",
      patchesUrl: r.patchesUrl || (r.patchesRepo ? `https://github.com/${r.patchesRepo}/releases` : ""),
      patchNote: r.patchNote || "",
      appliedCount: typeof r.appliedCount === "number" ? r.appliedCount : null,
      failedCount: typeof r.failedCount === "number" ? r.failedCount : null,
      builtAt: r.builtAt || null,
      artifact: r.artifact || "",
      sizeMb: r.sizeMb || "",
      sha256: r.sha256 || "",
      downloadUrl: dlUrl,
      officialUrl: officialAppUrl(r.packageName),
      iconUrl: iconCdnUrl(r.id, repo, REPO_ROOT),
      description: cleanAppDescription(r.description, { appliedCount: r.appliedCount }),
      presetUrl: preset?.url || "",
      presetLabel: preset?.label || "",
      microgRequired: Boolean(r.microgRequired),
    });
  }

  for (const r of [...trackBRecords].sort((a, b) => String(a.label || a.id).localeCompare(String(b.label || b.id)))) {
    const spec = specById.get(r.id);
    const isCurated = curatedSet.has(r.id);
    const displayPkg = r.effectivePackageName || r.packageName || "";
    const origPkg = spec?.packageName || r.packageName || displayPkg;
    const preset = presetBlobUrl(r.id, repo, join(REPO_ROOT, "presets"));
    const dlUrl = r.artifactName && r.artifactName !== "—"
      ? `https://github.com/${repo}/releases/download/${TRACK_B_TAG}/${encodeURIComponent(r.artifactName)}`
      : "";
    apps.push({
      id: r.id,
      track: isCurated ? "curated" : "community",
      category: spec?.category || "Community",
      label: r.label,
      packageName: displayPkg,
      originalPackageName: origPkg,
      version: r.appVersion || "—",
      patchesRepo: r.patchesRepo || "",
      patchesTag: r.patchesTag || "stable",
      patchesUrl: r.patchesUrl || (r.patchesRepo ? `https://github.com/${r.patchesRepo}/releases` : ""),
      patchNote: "",
      appliedCount: typeof r.appliedCount === "number" ? r.appliedCount : null,
      failedCount: typeof r.failedCount === "number" ? r.failedCount : null,
      builtAt: r.builtAt || null,
      artifact: r.artifactName || "",
      sizeMb: r.sizeMb || "",
      sha256: r.sha256 || "",
      downloadUrl: dlUrl,
      officialUrl: officialAppUrl(origPkg),
      iconUrl: iconCdnUrl(r.id, repo, REPO_ROOT),
      description: cleanAppDescription(r.notes || spec?.notes || "", { appliedCount: r.appliedCount }),
      presetUrl: preset?.url || "",
      presetLabel: preset?.label || "",
      microgRequired: Boolean(r.microgRequired),
    });
  }

  return {
    repo,
    generatedAt,
    microgUrl,
    certSha256,
    counts: {
      total: apps.length,
      favourite: apps.filter((a) => a.track === "favourite").length,
      curated: apps.filter((a) => a.track === "curated").length,
      community: apps.filter((a) => a.track === "community").length,
      presets: apps.filter((a) => Boolean(a.presetUrl)).length,
      microg: apps.filter((a) => a.microgRequired).length,
    },
    apps,
  };
}

function main() {
  const args = process.argv.slice(2);
  const repoIdx = args.indexOf("--repo");
  const repo = (repoIdx !== -1 && args[repoIdx + 1]) || process.env.GITHUB_REPOSITORY || DEFAULT_REPO;
  const outIdx = args.indexOf("--out");
  const outPath = (outIdx !== -1 && args[outIdx + 1]) || join(REPO_ROOT, "docs/catalog.json");
  const repoArgs = ["--repo", repo];

  const relAJson = gh(["release", "view", TRACK_A_TAG, ...repoArgs, "--json", "body,assets"], { allowFailure: true });
  let trackARecords = [];
  let trackAAssets = [];
  let certSha256 = "";
  if (relAJson) {
    const relA = JSON.parse(relAJson);
    const bodyA = relA.body || "";
    trackAAssets = (relA.assets || []).map((a) => a.name).filter(Boolean);
    const sizeMapA = new Map((relA.assets || []).map((a) => [a.name, `${(a.size / 1048576).toFixed(1)} MB`]));
    const certM = bodyA.match(/Signing Cert(?:ificate)?[^`]*`([0-9A-Fa-f:]{95})`/)
      || bodyA.match(/([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){31})/);
    if (certM) certSha256 = certM[1];
    trackARecords = extractLegacyTrackARecords(bodyA, trackAAssets).map((r) => ({
      ...r,
      sizeMb: r.sizeMb || sizeMapA.get(r.artifact) || "",
    }));
  }

  const relBJson = gh(["release", "view", TRACK_B_TAG, ...repoArgs, "--json", "body,assets"], { allowFailure: true });
  let trackBRecords = [];
  if (relBJson) {
    const relB = JSON.parse(relBJson);
    const assetsB = (relB.assets || []).map((a) => a.name).filter(Boolean);
    const sizeMapB = new Map((relB.assets || []).map((a) => [a.name, `${(a.size / 1048576).toFixed(1)} MB`]));
    const specs = allExploreSpecs();
    let fromCatalog = [];
    if (assetsB.includes("EXPLORE_CATALOG.md")) {
      const tmp = join(REPO_ROOT, ".tmp-catalog-build.md");
      try { unlinkSync(tmp); } catch {}
      const dl = gh(["release", "download", TRACK_B_TAG, ...repoArgs, "-p", "EXPLORE_CATALOG.md", "-O", tmp, "--clobber"], { allowFailure: true });
      if (dl !== null && existsSync(tmp)) {
        fromCatalog = parseExploreCatalog(readFileSync(tmp, "utf8"), specs, assetsB);
      }
      try { unlinkSync(tmp); } catch {}
    }
    const fromBody = parseExistingReadyRows(relB.body || "", specs, assetsB);
    const seen = new Set(fromCatalog.map((r) => r.id));
    trackBRecords = [...fromCatalog, ...fromBody.filter((r) => !seen.has(r.id))].map((r) => ({
      ...r,
      sizeMb: r.sizeMb || sizeMapB.get(r.artifactName) || "",
    }));
  }

  const data = buildCatalogData({ repo, trackARecords, trackAAssets, trackBRecords, certSha256 });
  mkdirSync(join(REPO_ROOT, "docs"), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`Wrote ${outPath} (${data.counts.total} apps: ${data.counts.favourite} fav, ${data.counts.curated} curated, ${data.counts.community} community).`);
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  main();
}
