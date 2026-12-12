#!/usr/bin/env node
// Quick local status overview of MorfMotion tracked versions, app configs, patch counts, and workspace artifacts.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function readJson(relPath) {
  const fullPath = join(root, relPath);
  if (!existsSync(fullPath)) return null;
  try {
    return JSON.parse(readFileSync(fullPath, 'utf8'));
  } catch {
    return null;
  }
}

function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function summarizeOptions(relPath) {
  const parsed = readJson(relPath);
  if (!parsed) return null;
  const bundles = Array.isArray(parsed) ? parsed : [parsed];
  const merged = Object.assign({}, ...bundles.map((b) => b?.patches || {}));
  let enabled = 0;
  let disabled = 0;
  for (const entry of Object.values(merged)) {
    if (entry?.enabled === false) disabled += 1;
    else enabled += 1;
  }
  return { enabled, disabled, total: enabled + disabled };
}

function pad(str, width) {
  const s = String(str);
  return s.length >= width ? s : s + ' '.repeat(width - s.length);
}

const versions = readJson('config/patch-versions.json') || {};

console.log('MorfMotion Project Status');
console.log('=========================');
console.log(`Morphe Patches : ${versions.morphe || 'unset'}`);
console.log(`De-Vanced      : ${versions.devanced || 'unset'} (Google Photos APK: ${versions.devanced_google_photos_apk || 'recommended'})`);
console.log(`Heval Patches  : ${versions.heval || 'unset'}`);
console.log(`MightyMichs    : ${versions.mightymich || 'unset'}`);
console.log(`MicroG-RE      : ${versions.microg_re || 'unset'}`);
console.log(`Last Synced    : ${versions.updated_at || 'never'}`);
console.log('');

// Dynamically discover apps across morphe.mjs and *-builder.mjs
const apps = [];
const morpheMod = await import(pathToFileURL(join(root, 'scripts/morphe.mjs')).href);
for (const [id, cfg] of Object.entries(morpheMod.morpheAppConfigs || {})) {
  apps.push({
    id,
    label: cfg.label || id,
    packageName: cfg.packageName,
    builder: 'morphe',
    optionsPath: `config/morphe/${cfg.baseId || id}-options.json`,
  });
}

for (const file of readdirSync(join(root, 'scripts')).sort()) {
  if (!file.endsWith('-builder.mjs') || file === 'explore-builder.mjs') continue;
  const builderName = file.replace(/-builder\.mjs$/, '');
  const mod = await import(pathToFileURL(join(root, 'scripts', file)).href);
  for (const [id, cfg] of Object.entries(mod.appConfigs || {})) {
    apps.push({
      id,
      label: cfg.label || id,
      packageName: cfg.packageName,
      builder: builderName,
      optionsPath: `config/${builderName}/${cfg.baseId || id}-options.json`,
    });
  }
}

apps.push({
  id: 'microg-re',
  label: 'MicroG-RE (Companion)',
  packageName: 'app.revanced.android.gms',
  builder: 'upstream-apk',
  optionsPath: null,
});

const rows = apps.map((app) => {
  let patches = 'Prebuilt APK';
  if (app.optionsPath) {
    const stats = summarizeOptions(app.optionsPath);
    patches = stats ? `${stats.enabled} on / ${stats.disabled} off (${stats.total})` : `missing (${app.optionsPath})`;
  }
  return {
    target: app.id,
    builder: app.builder,
    packageName: app.packageName,
    patches,
  };
});

const wTarget = Math.max('Target'.length, ...rows.map((r) => r.target.length)) + 2;
const wBuilder = Math.max('Builder'.length, ...rows.map((r) => r.builder.length)) + 2;
const wPackage = Math.max('Package Name'.length, ...rows.map((r) => r.packageName.length)) + 2;

console.log('Configured Targets');
console.log('------------------');
const header = `${pad('Target', wTarget)}${pad('Builder', wBuilder)}${pad('Package Name', wPackage)}Patches (On / Off)`;
console.log(header);
console.log('-'.repeat(header.length + 4));

for (const row of rows) {
  console.log(`${pad(row.target, wTarget)}${pad(row.builder, wBuilder)}${pad(row.packageName, wPackage)}${row.patches}`);
}

const exploreMod = await import(pathToFileURL(join(root, 'scripts/explore-builder.mjs')).href).catch(() => null);
if (exploreMod?.EXPLORE_SPECS?.length) {
  const specs = exploreMod.EXPLORE_SPECS;
  const repos = new Set(specs.map((s) => s.patchesRepo));
  console.log('');
  console.log(`Community Explorer Pack (explore-release) : ${specs.length} curated apps across ${repos.size} repos / ${exploreMod.EXPLORE_BATCHES.length} batches`);
  console.log(`Run locally: npm run explore -- list`);
}

// Local workspace artifacts & cache
console.log('');
console.log('Local Workspace');
console.log('---------------');

const cliMeta = readJson('.cache/tools/morphe-cli.json');
const patchesMeta = readJson('.cache/tools/patches.json');
const patchesList = readJson('.cache/tools/patches-list.json');
console.log(`Cached CLI     : ${cliMeta?.tag || (existsSync(join(root, '.cache/tools/morphe-cli.jar')) ? 'present' : 'not cached')}`);
console.log(
  `Cached Patches : ${patchesMeta?.tag || (existsSync(join(root, '.cache/tools/patches.mpp')) ? 'present' : 'not cached')}` +
    (patchesList?.patches ? ` (${patchesList.patches.length} indexed patches)` : ''),
);

const outputDir = join(root, 'output');
const builtFiles = existsSync(outputDir)
  ? readdirSync(outputDir)
      .filter((f) => f.endsWith('.apk') || f.endsWith('.zip'))
      .sort()
  : [];

if (builtFiles.length) {
  console.log('Output Files   :');
  for (const file of builtFiles) {
    const size = formatSize(statSync(join(outputDir, file)).size);
    console.log(`  - output/${file} (${size})`);
  }
} else {
  console.log('Output Files   : none');
}
