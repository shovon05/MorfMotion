#!/usr/bin/env node
// Records the last verified-good favourite builds into
// config/stable-favs.json. Called from builder workflows only after a
// successful, verified build+publish, so the registry always points at
// a combination known to work. morphe.mjs uses it as a fallback APK
// version candidate when the currently recommended version cannot be
// downloaded from any mirror.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FAV_IDS = new Set(["youtube", "youtube-music", "reddit", "google-photos", "truecaller", "inshot"]);
const stablePath = join(root, "config", "stable-favs.json");

function readJsonSafe(path, fallback = null) {
  try {
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;
  } catch {
    return fallback;
  }
}

const stable = readJsonSafe(stablePath, { apps: {} }) || { apps: {} };
stable.apps = stable.apps && typeof stable.apps === "object" ? stable.apps : {};
const updated = [];

const patchesMeta = readJsonSafe(join(root, ".cache", "tools", "patches.json"), {}) || {};
const outputDir = join(root, "output");
if (existsSync(outputDir)) {
  for (const file of readdirSync(outputDir).sort()) {
    if (!file.endsWith("-result.json")) continue;
    const res = readJsonSafe(join(outputDir, file), {});
    const id = String(res?.baseApp || res?.app || "").replace(/-arm64-v8a$/i, "");
    if (!FAV_IDS.has(id) || res?.success === false || !res?.packageVersion || !res?.artifactName) continue;
    stable.apps[id] = {
      appVersion: String(res.packageVersion),
      patchesRepo: String(patchesMeta.repo || res.patchesRepo || ""),
      patchesTag: String(patchesMeta.tag || ""),
      artifact: String(res.artifactName),
    };
    updated.push(id);
  }
}

const microgIdx = process.argv.indexOf("--microg");
if (microgIdx !== -1 && process.argv[microgIdx + 1] && process.argv[microgIdx + 2]) {
  const tag = String(process.argv[microgIdx + 1]);
  const artifact = String(process.argv[microgIdx + 2]);
  stable.apps["microg-re"] = {
    appVersion: tag.replace(/^v/i, ""),
    patchesRepo: "MorpheApp/MicroG-RE",
    patchesTag: tag,
    artifact,
  };
  updated.push("microg-re");
}

if (!updated.length) {
  console.log("record-stable: no verified builds found in output/, registry unchanged.");
  process.exit(0);
}

stable.recordedAt = new Date().toISOString().slice(0, 10);
writeFileSync(stablePath, `${JSON.stringify(stable, null, 2)}\n`);
console.log(`record-stable: updated ${updated.join(", ")}`);
