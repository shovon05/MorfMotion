// Shared scaffolding for the *-builder.mjs wrappers around scripts/morphe.mjs.
// Builders keep their own appConfigs, target maps, and env defaults; this module
// owns the spawn/validate/release-notes plumbing that every wrapper duplicates.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function builderRoot(importMetaUrl) {
  return resolve(dirname(fileURLToPath(importMetaUrl)), "..");
}

export function isMainScript(importMetaUrl) {
  return Boolean(process.argv[1] && (
    resolve(process.argv[1]) === fileURLToPath(importMetaUrl) ||
    resolve(process.argv[1]) === resolve(fileURLToPath(importMetaUrl))
  ));
}

export function env(name) {
  return process.env[name] || "";
}

export function truthy(value) {
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

export function parseTargets(raw) {
  return String(raw || "")
    .split(/[,\s;.]+/)
    .map((target) => target.trim().toLowerCase())
    .filter(Boolean);
}

const TARGET_VALIDATED_COMMANDS = new Set(["build", "download", "options", "release-check", "release-notes"]);

function supportsTarget(supported, target) {
  return supported instanceof Set
    ? supported.has(target)
    : Object.prototype.hasOwnProperty.call(supported, target);
}

function supportedTargetNames(supported) {
  return supported instanceof Set ? [...supported] : Object.keys(supported);
}

export function validateTargets(command, targets, { supported, family }) {
  if (!TARGET_VALIDATED_COMMANDS.has(command)) return;

  const unknown = targets.filter((target) => !supportsTarget(supported, target));
  if (unknown.length) {
    console.error(`Unsupported ${family} target(s): ${unknown.join(", ")}`);
    console.error(`Supported ${family} targets: ${supportedTargetNames(supported).join(", ")}`);
    process.exit(1);
  }
}

export function defaultPatchArgs({ forcePatch = true, continueOnError = true, optionsUpdate = false } = {}) {
  const args = [];
  if (forcePatch && truthy(env("FORCE_PATCH") || "true")) args.push("--force");
  if (continueOnError && truthy(env("CONTINUE_ON_ERROR") || "true")) args.push("--continue-on-error");
  if (optionsUpdate && truthy(env("OPTIONS_UPDATE") || "true")) args.push("--options-update");
  return args;
}

export function applyDefaultPatchArgs(childEnv, command, options = {}) {
  if (command === "build" && !env("MORPHE_EXTRA_ARGS_JSON")) {
    childEnv.MORPHE_EXTRA_ARGS_JSON = JSON.stringify(defaultPatchArgs(options));
  }
  return childEnv;
}

export function runMorphe({ root, command, args, childEnv, builderName }) {
  const result = spawnSync(
    process.execPath,
    [join(root, "scripts/morphe.mjs"), command, ...args],
    {
      cwd: root,
      env: childEnv,
      stdio: "inherit",
    },
  );

  if (result.error) {
    console.error(`${builderName}-builder failed to start: ${result.error.message}`);
    process.exit(1);
  }

  process.exit(result.status ?? 1);
}

function metaMatchesRepo(meta, repo) {
  if (!meta || !repo) return false;
  if (meta.repo && String(meta.repo).toLowerCase() === String(repo).toLowerCase()) return true;
  if (meta.url && String(meta.url).toLowerCase().includes(`/${String(repo).toLowerCase()}/`)) return true;
  return false;
}

export function generateReleaseNotes({ root, heading, patchesRepo, patchesSources }) {
  const apps = {};

  function getApp(id, label) {
    if (!apps[id]) {
      apps[id] = {
        id,
        label: label || id,
        version: "unknown",
        standard: null,
      };
    }
    return apps[id];
  }

  function fileStats(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
      const sizeMb = `${(fs.statSync(filePath).size / 1048576).toFixed(1)} MB`;
      const sha256 = createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
      return { sizeMb, sha256 };
    } catch {
      return null;
    }
  }

  const outputDir = join(root, "output");
  if (fs.existsSync(outputDir)) {
    fs.readdirSync(outputDir).sort().forEach((file) => {
      if (file.endsWith("-result.json")) {
        try {
          const res = JSON.parse(fs.readFileSync(join(outputDir, file), "utf8"));
          const appObj = getApp(res.app || res.id, res.label);
          if (res.packageVersion) appObj.version = res.packageVersion;
          appObj.standard = res;
        } catch {}
      }
    });
  }

  const patchLines = [];
  const sourceCells = [];
  let patchVersionsConfig = {};
  try {
    patchVersionsConfig = JSON.parse(fs.readFileSync(join(root, "config/patch-versions.json"), "utf8"));
  } catch {}

  if (Array.isArray(patchesSources) && patchesSources.length) {
    for (const source of patchesSources) {
      const metaPath = source.metaFile ? join(root, source.metaFile) : join(root, ".cache/tools/patches.json");
      const hasMeta = fs.existsSync(metaPath);
      if (source.appId && !hasMeta && !apps[source.appId]) {
        continue;
      }
      let tag = source.tag || (source.envVar && process.env[source.envVar]) || (source.configKey && patchVersionsConfig[source.configKey]) || "latest";
      let url = source.url || `https://github.com/${source.repo}/releases`;
      try {
        const patchesMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
        if (!source.repo || metaMatchesRepo(patchesMeta, source.repo)) {
          tag = patchesMeta.tag || tag;
          url = patchesMeta.url || `https://github.com/${source.repo}/releases/tag/${encodeURIComponent(tag)}`;
        }
      } catch {
        if (tag && tag !== "latest") {
          url = `https://github.com/${source.repo}/releases/tag/${encodeURIComponent(tag)}`;
        }
      }
      patchLines.push(`- **${source.label || "Patches"}**: [${source.repo} \`${tag}\`](${url})`);
      sourceCells.push(`[${source.repo} \`${tag}\`](${url})`);
    }
  } else {
    let patchesTag = process.env.PATCHES_VERSION || "stable";
    let patchesUrl = `https://github.com/${patchesRepo}/releases`;
    try {
      const patchesMeta = JSON.parse(fs.readFileSync(join(root, ".cache/tools/patches.json"), "utf8"));
      if (metaMatchesRepo(patchesMeta, patchesRepo)) {
        patchesTag = patchesMeta.tag || patchesTag;
        patchesUrl = patchesMeta.url || `https://github.com/${patchesRepo}/releases/tag/${encodeURIComponent(patchesTag)}`;
      }
    } catch {}
    patchLines.push(`- **Patches**: [${patchesRepo} \`${patchesTag}\`](${patchesUrl})`);
    sourceCells.push(`[${patchesRepo} \`${patchesTag}\`](${patchesUrl})`);
  }

  let cliVersion = process.env.MORPHE_CLI_VERSION || "latest";
  try {
    const cliMeta = JSON.parse(fs.readFileSync(join(root, ".cache/tools/morphe-cli.json"), "utf8"));
    cliVersion = cliMeta.tag || cliVersion;
  } catch {}

  const lines = [];
  lines.push(`## ${heading}`);
  lines.push("");
  lines.push(...patchLines);
  const builtShort = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const cliBuilt = `**CLI**: \`${cliVersion}\` · **Built**: ${builtShort}`;
  if (lines.length > 2) lines[lines.length - 1] += ` · ${cliBuilt}`;
  else lines.push(`- ${cliBuilt}`);
  lines.push("");

  const rows = [];
  let totalSucceeded = 0;
  let totalFailed = 0;
  const checksums = [];

  for (const app of Object.values(apps).sort((a, b) => a.label.localeCompare(b.label))) {
    if (app.standard) {
      const entry = app.standard;
      const applied = Array.isArray(entry.appliedPatches) ? entry.appliedPatches.length : 0;
      const failed = Array.isArray(entry.failedPatches) ? entry.failedPatches.length : 0;
      totalSucceeded += applied;
      totalFailed += failed;

      const resolvedOutput = entry.output ? (entry.output.startsWith("/") ? entry.output : join(root, entry.output)) : "";
      const fileExists = resolvedOutput && fs.existsSync(resolvedOutput);
      const ok = entry.success !== false && applied > 0 && (!resolvedOutput || fileExists);
      const status = ok ? "✅ Ready" : `❌ ${entry.error ? String(entry.error).split(/\r?\n/)[0] : "Failed"}`;
      const artifact = entry.artifactName || (entry.output ? basename(entry.output) : "N/A");
      const stats = ok ? fileStats(resolvedOutput) : null;
      if (stats) {
        checksums.push({ artifact, sha256: stats.sha256, sizeMb: stats.sizeMb });
      }
      // Same icon treatment as .github/scripts/release-notes.mjs: jsDelivr
      // (raw.githubusercontent.com negative-caches 404s), placeholder if absent.
      const iconId = String(entry.baseApp || entry.app || app.id || "app").replace(/-arm64-v8a$/i, "");
      const ghRepo = process.env.GITHUB_REPOSITORY || "shovon05/MorfMotion";
      const iconHtml = fs.existsSync(join(root, "assets", "icons", `${iconId}.png`))
        ? `<img src="https://cdn.jsdelivr.net/gh/${ghRepo}@main/assets/icons/${iconId}.png" width="32" height="32" alt="${app.label}" />`
        : "📱";
      const microgMap = { "google-photos": true, truecaller: true, inshot: false };
      const microgRequired = typeof entry.microgRequired === "boolean" ? entry.microgRequired : Boolean(microgMap[iconId]);
      const releaseTag = process.env.RELEASE_TAG || "auto-release";
      const downloadUrl = ok && artifact !== "N/A"
        ? `https://github.com/${ghRepo}/releases/download/${releaseTag}/${encodeURIComponent(artifact)}`
        : "";
      const presetsDir = join(root, "presets");
      const presetFile = fs.existsSync(presetsDir)
        ? fs.readdirSync(presetsDir).find((f) => f.toLowerCase() === `${iconId.toLowerCase()}.txt`)
        : null;
      const presetHtml = presetFile
        ? ` <a href="https://github.com/${ghRepo}/blob/main/presets/${encodeURIComponent(presetFile)}">📋 ${presetFile.replace(/\.txt$/i, "")} preset</a>`
        : "";
      const microgPart = microgRequired
        ? `<br><sub><a href="https://github.com/MorpheApp/MicroG-RE/releases/latest">Requires microG – Download here</a></sub>`
        : "";
      const iconPart = downloadUrl ? `<a href="${downloadUrl}">${iconHtml}</a>` : iconHtml;
      const namePart = downloadUrl ? `<a href="${downloadUrl}"><strong>${app.label}</strong></a>` : `<strong>${app.label}</strong>`;
      const appCell = `${iconPart}${presetHtml}<br>${namePart}${entry.packageName ? `<br><code>${entry.packageName}</code>` : ""}${microgPart}`;
      const builtDate = new Date(entry.builtAt || Date.now());
      const builtStr = Number.isNaN(builtDate.getTime())
        ? "—"
        : builtDate.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
      const sourceCell = `${[...sourceCells, `✅ ${applied} / ❌ ${failed}<br>Built ${builtStr}`].join("<br>")}`;
      const APP_DESCRIPTIONS = {
        "google-photos": "Unlimited Storage Saver backup, Magic Editor & AI photo tools.",
        truecaller: "Caller ID & spam blocker with Premium features unlocked.",
        inshot: "All-in-one video & photo editor with Pro filters, effects, and HD export.",
      };
      const failNote = ok ? "" : ` *(Build failed: ${entry.error ? String(entry.error).split(/\r?\n/)[0] : "error"})*`;
      const descCell = `${APP_DESCRIPTIONS[iconId] || "Patched non-root Android app."}${failNote}`;
      rows.push(
        `| ${appCell} | ${sourceCell} | \`${app.version}\` | ${descCell} |`,
      );
    }
  }

  if (rows.length) {
    lines.push("| App | Patch | Software Version | Description |");
    lines.push("| :--- | :--- | :--- | :--- |");
    lines.push(...rows);
    lines.push("");
    // Per-row ✅/❌ counts in the table already show patch outcomes; a separate totals line would be redundant.
  } else {
    lines.push("_No artifacts were built._");
  }

  if (checksums.length) {
    lines.push("");
    lines.push("<details><summary>🔐 SHA-256 Checksums</summary>");
    lines.push("");
    lines.push("| Artifact | Size | SHA-256 |");
    lines.push("| :--- | ---: | :--- |");
    checksums.forEach((c) => lines.push(`| \`${c.artifact}\` | ${c.sizeMb} | \`${c.sha256}\` |`));
    lines.push("");
    lines.push("</details>");
  }

  lines.push("");
  fs.writeFileSync(join(root, "release-notes.md"), lines.join("\n"));
}
