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
        root: null,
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

  const rootOutputDir = join(root, "output/root");
  if (fs.existsSync(rootOutputDir)) {
    fs.readdirSync(rootOutputDir).sort().forEach((file) => {
      if (file.endsWith("-result.json")) {
        try {
          const res = JSON.parse(fs.readFileSync(join(rootOutputDir, file), "utf8"));
          const appObj = getApp(res.app || res.id, res.label);
          if (res.packageVersion) appObj.version = res.packageVersion;
          appObj.root = res;
        } catch {}
      }
    });
  }

  const rootMetaPath = join(root, "output/root-modules/root-modules.json");
  if (fs.existsSync(rootMetaPath)) {
    try {
      const rootMeta = JSON.parse(fs.readFileSync(rootMetaPath, "utf8"));
      (rootMeta.targets || []).forEach((target) => {
        const appObj = getApp(target.id, target.label);
        if (target.version) appObj.version = target.version;
        appObj.root = {
          ...(appObj.root || {}),
          success: true,
          output: target.module,
          artifactName: basename(target.module),
        };
      });
    } catch {}
  }

  const patchLines = [];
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
    }
  } else if (patchesRepo) {
    const repoKey = patchesRepo.toLowerCase().includes("de-vanced")
      ? patchVersionsConfig.devanced
      : patchVersionsConfig.morphe;
    let patchesTag = process.env.PATCHES_VERSION || repoKey || "latest";
    let patchesUrl = patchesTag && !["latest", "stable"].includes(patchesTag.toLowerCase())
      ? `https://github.com/${patchesRepo}/releases/tag/${encodeURIComponent(patchesTag)}`
      : `https://github.com/${patchesRepo}/releases`;
    try {
      const patchesMeta = JSON.parse(fs.readFileSync(join(root, ".cache/tools/patches.json"), "utf8"));
      if (metaMatchesRepo(patchesMeta, patchesRepo)) {
        patchesTag = patchesMeta.tag || patchesTag;
        patchesUrl = patchesMeta.url || `https://github.com/${patchesRepo}/releases/tag/${encodeURIComponent(patchesTag)}`;
      }
    } catch {}
    patchLines.push(`- **Patches**: [${patchesRepo} \`${patchesTag}\`](${patchesUrl})`);
  }

  let cliVersion = process.env.MORPHE_CLI_VERSION || "latest";
  try {
    const cliMeta = JSON.parse(fs.readFileSync(join(root, ".cache/tools/morphe-cli.json"), "utf8"));
    cliVersion = cliMeta.tag || cliVersion;
  } catch {}

  const lines = [
    `## ${heading}`,
    "",
    ...patchLines,
    `- **Morphe CLI**: \`${cliVersion}\``,
    `- **Architecture**: \`arm64-v8a\``,
    `- **Built**: ${new Date().toUTCString()}`,
    "",
  ];

  const appKeys = Object.keys(apps).sort();
  if (appKeys.length === 0) {
    lines.push("_No artifacts were built._");
    lines.push("");
    console.log(lines.join("\n"));
    return;
  }

  lines.push("| App | Version | Variant | Artifact | Size | Patches | Status |");
  lines.push("| :--- | :--- | :--- | :--- | ---: | :---: | :--- |");

  let totalApplied = 0;
  let totalFailed = 0;
  const checksums = [];

  for (const key of appKeys) {
    const app = apps[key];

    const recordVariant = (entry, variantLabel) => {
      const applied = patchesFrom(entry.appliedPatches).length;
      const failed = failedPatchesFrom(entry.failedPatches).length;
      totalApplied += applied;
      totalFailed += failed;

      const resolvedOutput = entry.output ? (entry.output.startsWith("/") ? entry.output : join(root, entry.output)) : "";
      const fileExists = resolvedOutput ? fs.existsSync(resolvedOutput) : false;
      const ok = entry.success !== false && (applied > 0 || variantLabel === "Root Module") && (!resolvedOutput || fileExists);
      const artifact = entry.artifactName || (resolvedOutput ? basename(resolvedOutput) : "N/A");
      const stats = ok ? fileStats(resolvedOutput) : null;
      if (stats) checksums.push({ artifact, sizeMb: stats.sizeMb, sha256: stats.sha256 });

      const status = ok
        ? "✅ Ready"
        : `❌ ${entry.error || (applied === 0 ? "0 patches applied" : "Artifact missing")}`;
      const patchCell = variantLabel === "Root Module" && applied === 0 && failed === 0
        ? "—"
        : `✅ ${applied} / ❌ ${failed}`;

      lines.push(
        `| **${app.label}** | \`${app.version}\` | ${variantLabel} | \`${artifact}\` | ${stats?.sizeMb || "—"} | ${patchCell} | ${status} |`,
      );
    };

    if (app.standard) recordVariant(app.standard, "Standard APK");
    if (app.root) recordVariant(app.root, "Root Module");
  }

  lines.push("");
  lines.push(`**Patch Totals**: ✅ ${totalApplied} Succeeded · ❌ ${totalFailed} Failed`);

  if (checksums.length) {
    lines.push("");
    lines.push("<details><summary>🔐 SHA-256 Checksums</summary>");
    lines.push("");
    lines.push("| Artifact | Size | SHA-256 |");
    lines.push("| :--- | ---: | :--- |");
    for (const c of checksums) {
      lines.push(`| \`${c.artifact}\` | ${c.sizeMb} | \`${c.sha256}\` |`);
    }
    lines.push("");
    lines.push("</details>");
  }

  lines.push("");
  console.log(lines.join("\n"));
}

function patchesFrom(patches) {
  return Array.isArray(patches)
    ? patches.map(patchName).filter(Boolean)
    : [];
}

function failedPatchesFrom(patches) {
  return Array.isArray(patches)
    ? patches.map((entry) => ({
        name: patchName(entry?.name || entry?.patch || entry),
        reason: firstReasonLine(entry?.error || entry?.reason),
      })).filter((entry) => entry.name)
    : [];
}

function patchName(patch) {
  if (typeof patch === "string") return patch;
  if (patch?.name) return patch.name;
  if (Number.isInteger(patch?.index)) return `#${patch.index}`;
  return "";
}

function firstReasonLine(reason) {
  return String(reason || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) || "";
}
