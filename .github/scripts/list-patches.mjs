import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const listPath = '.cache/tools/patches-list.json';
if (!existsSync(listPath)) {
  console.log('\n> `patches-list.json` not found — tools step may not have run yet.');
  process.exit(0);
}

let patchesData;
try {
  patchesData = JSON.parse(readFileSync(listPath, 'utf8'));
} catch (e) {
  console.log(`\n> Failed to parse \`patches-list.json\`: ${e.message}`);
  process.exit(1);
}

const allPatches = patchesData.patches || [];

function findOptionsFiles(directory) {
  if (!existsSync(directory)) return [];

  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...findOptionsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('-options.json')) {
      files.push(fullPath);
    }
  }
  return files;
}

async function discoverAppPackages() {
  const map = new Map([
    ['youtube', 'com.google.android.youtube'],
    ['youtube-music', 'com.google.android.apps.youtube.music'],
    ['reddit', 'com.reddit.frontpage'],
    ['google-photos', 'com.google.android.apps.photos'],
  ]);

  const scriptFiles = existsSync('scripts')
    ? readdirSync('scripts').filter((f) => f === 'morphe.mjs' || f.endsWith('-builder.mjs'))
    : [];

  for (const file of scriptFiles) {
    try {
      const mod = await import(pathToFileURL(join(process.cwd(), 'scripts', file)).href);
      const configs = mod.appConfigs || mod.morpheAppConfigs || {};
      for (const cfg of Object.values(configs)) {
        if (!cfg?.packageName) continue;
        if (cfg.baseId) map.set(cfg.baseId, cfg.packageName);
        if (cfg.id) map.set(cfg.id, cfg.packageName);
      }
    } catch {
      // Ignore optional builder import errors
    }
  }
  return map;
}

const targetToPackage = await discoverAppPackages();

// Load options overrides keyed by package name (excluding root/ subdirs unless ROOT_BUILD is set).
const overridesByPackage = new Map();
const candidates = findOptionsFiles('config').filter((p) => !p.includes('/root/') && !p.includes('\\root\\'));

for (const filePath of candidates) {
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8'));
    const bundles = Array.isArray(raw) ? raw : [raw];
    const targetSlug = basename(filePath, '-options.json');
    const pkgName = bundles[0]?.meta?.packageName || targetToPackage.get(targetSlug) || targetSlug;

    const mergedPatches = Object.assign({}, ...bundles.map((b) => b?.patches || {}));
    if (!mergedPatches || typeof mergedPatches !== 'object') continue;

    if (!overridesByPackage.has(pkgName)) {
      overridesByPackage.set(pkgName, {});
    }
    const targetOverrides = overridesByPackage.get(pkgName);
    for (const [name, val] of Object.entries(mergedPatches)) {
      if (typeof val?.enabled === 'boolean') {
        targetOverrides[name] = val.enabled;
      }
    }
  } catch {
    // Skip malformed options file
  }
}

// Group patches by compatible package
const appMap = new Map();
for (const patch of allPatches) {
  if (!patch.name) continue;

  const pkgs = patch.compatiblePackages;
  let pkgList = [];
  if (Array.isArray(pkgs)) {
    pkgList = pkgs;
  } else if (pkgs && typeof pkgs === 'object') {
    pkgList = Object.entries(pkgs).map(([packageName, detail]) => ({
      packageName,
      name: detail?.name || packageName,
    }));
  }

  const upstreamDefault = typeof patch.default === 'boolean' ? patch.default : patch.use !== false;

  if (pkgList.length === 0) {
    const pkgName = 'universal';
    if (!appMap.has(pkgName)) {
      appMap.set(pkgName, { appName: 'Universal (All Apps)', patches: [] });
    }
    appMap.get(pkgName).patches.push({
      name: patch.name,
      enabled: upstreamDefault,
    });
  } else {
    for (const pkg of pkgList) {
      if (!pkg.packageName) continue;
      const pkgName = pkg.packageName;
      const pkgOverrides = overridesByPackage.get(pkgName) || {};
      const enabled = Object.hasOwn(pkgOverrides, patch.name)
        ? pkgOverrides[patch.name]
        : upstreamDefault;

      if (!appMap.has(pkgName)) {
        appMap.set(pkgName, { appName: pkg.name || pkgName, patches: [] });
      }
      appMap.get(pkgName).patches.push({ name: patch.name, enabled });
    }
  }
}

const hasOverrides = overridesByPackage.size > 0;
const lines = [];
lines.push('# Available Patches by App');
lines.push('');
lines.push(hasOverrides
  ? '> ℹ️ State reflects per-app options in `config/`. Unlisted patches use their upstream default.'
  : '> ℹ️ No local options files found — showing **default** enabled/disabled from patch source.');
lines.push('> To enable a **disabled** patch for one run, pass its exact name via **`include_patches`**.');
lines.push('');

const sortedApps = [...appMap.entries()].sort((a, b) => {
  if (a[0] === 'universal') return -1;
  if (b[0] === 'universal') return 1;
  return a[1].appName.localeCompare(b[1].appName);
});

for (const [pkgName, { appName, patches }] of sortedApps) {
  patches.sort((a, b) => a.name.localeCompare(b.name));
  const enabled = patches.filter((p) => p.enabled);
  const disabled = patches.filter((p) => !p.enabled);

  lines.push(`## ${appName} (\`${pkgName}\`)`);
  lines.push(`**${enabled.length}** enabled · **${disabled.length}** disabled`);
  lines.push('');

  if (enabled.length) {
    lines.push(`<details><summary>✅ Enabled (${enabled.length})</summary>`);
    lines.push('');
    lines.push('| Patch |');
    lines.push('| :--- |');
    for (const p of enabled) lines.push(`| ${p.name} |`);
    lines.push('');
    lines.push('</details>');
    lines.push('');
  }

  if (disabled.length) {
    lines.push(`<details><summary>❌ Disabled (${disabled.length})</summary>`);
    lines.push('');
    lines.push('| Patch |');
    lines.push('| :--- |');
    for (const p of disabled) lines.push(`| ${p.name} |`);
    lines.push('');
    lines.push('</details>');
    lines.push('');
  }
}

process.stdout.write(lines.join('\n'));
