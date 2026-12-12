#!/usr/bin/env node
// Aggregates batch outputs for the Community Explorer Showcase and publishes them
// strictly to `explore-release` (never modifying `auto-release`).

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function buildExploreReleaseNotes({ manifests = [], certSha256 = '', builtAt = new Date().toUTCString() } = {}) {
  const records = [];
  for (const manifest of manifests) {
    for (const r of manifest?.records || []) {
      records.push(r);
    }
  }
  const ready = records.filter((r) => r.status === 'ready');
  const failed = records.filter((r) => r.status !== 'ready');

  const byCategory = new Map();
  for (const r of ready) {
    const cat = r.category || 'Other Apps';
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push(r);
  }

  const lines = [];
  lines.push('# MorfMotion — Community Explorer Showcase');
  lines.push('');
  lines.push('> 🧪 **Separate Experimental Release:** Built for testing and exploring wider Morphe community patch bundles without touching the bi-monthly production `auto-release` apps (`YouTube`, `YouTube Music`, `Reddit`, `Google Photos`, `Truecaller`, `InShot`, `MicroG-RE`).');
  lines.push('');
  lines.push(`- **Apps Ready**: **${ready.length}**${failed.length ? ` (⚠️ ${failed.length} skipped/failed — see build notes below)` : ''}`);
  lines.push('- **Architecture**: `arm64-v8a` (ABI-safe stripping; pure-Java/universal libs preserved)');
  if (certSha256) {
    lines.push(`- **Signing Cert (SHA-256)**: \`${certSha256}\``);
  }
  lines.push(`- **Built**: ${builtAt}`);
  lines.push('- **MicroG-RE Note**: Install `MicroG-RE` from [`auto-release`](../releases/tag/auto-release) if signing in with Google inside `microG Maps` or `Chrome Morphe`. Apps cloned (`Hush*`, `Venus`, `PixelBoard`, `Chrome Morphe`) install cleanly side-by-side with stock apps.');
  lines.push('');

  for (const [cat, items] of [...byCategory.entries()]) {
    items.sort((a, b) => a.label.localeCompare(b.label));
    lines.push(`## ${cat}`);
    lines.push('');
    lines.push('| App | Version | Patch Bundle | Package ID | Artifact | Size | Patches |');
    lines.push('| :--- | :--- | :--- | :--- | :--- | ---: | :---: |');
    for (const item of items) {
      const pkgDisplay = item.clonedPackageName || item.effectivePackageName !== item.packageName
        ? `\`${item.effectivePackageName}\` *(clone)*`
        : `\`${item.packageName}\``;
      const patchLink = `[${item.patchesRepo} \`${item.patchesTag}\`](${item.patchesUrl})`;
      lines.push(
        `| **${item.label}** | \`${item.appVersion}\` | ${patchLink} | ${pkgDisplay} | \`${item.artifactName}\` | ${item.sizeMb} | ✅ ${item.appliedCount} / ❌ ${item.failedCount} |`,
      );
    }
    lines.push('');
  }

  if (failed.length) {
    lines.push('<details><summary>⚠️ Skipped / Failed Targets (' + failed.length + ')</summary>');
    lines.push('');
    lines.push('| App | Repo | Error |');
    lines.push('| :--- | :--- | :--- |');
    for (const item of failed) {
      lines.push(`| **${item.label}** | ${item.patchesRepo} | ${item.error || 'Unknown error'} |`);
    }
    lines.push('');
    lines.push('</details>');
    lines.push('');
  }

  if (ready.length) {
    lines.push('<details><summary>🔐 SHA-256 Checksums (' + ready.length + ' APKs)</summary>');
    lines.push('');
    lines.push('| Artifact | Size | SHA-256 |');
    lines.push('| :--- | ---: | :--- |');
    for (const item of [...ready].sort((a, b) => a.artifactName.localeCompare(b.artifactName))) {
      lines.push(`| \`${item.artifactName}\` | ${item.sizeMb} | \`${item.sha256}\` |`);
    }
    lines.push('');
    lines.push('</details>');
    lines.push('');
  }

  return lines.join('\n');
}

function gh(args, { allowFailure = false } = {}) {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    if (allowFailure) return null;
    throw new Error(`gh ${args.join(' ')} failed: ${err.stderr ? String(err.stderr).trim() : err.message}`);
  }
}

function main() {
  const args = process.argv.slice(2);
  let artifactsDir = 'explore-artifacts';
  let releaseTag = 'explore-release';
  let repo = process.env.GITHUB_REPOSITORY || '';
  let dryRun = false;

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--dir' && args[i + 1]) artifactsDir = args[++i];
    else if (args[i] === '--tag' && args[i + 1]) releaseTag = args[++i];
    else if (args[i] === '--repo' && args[i + 1]) repo = args[++i];
    else if (args[i] === '--dry-run') dryRun = true;
  }

  if (releaseTag === 'auto-release') {
    throw new Error('Refusing to publish Explorer builds onto production auto-release!');
  }

  const manifests = [];
  const apkFiles = new Map();

  function walk(dir) {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        if (/^explore-meta-.*\.json$/.test(entry.name)) {
          manifests.push(JSON.parse(readFileSync(full, 'utf8')));
        } else if (entry.name.endsWith('.apk') && statSync(full).size > 0) {
          apkFiles.set(basename(full), full);
        }
      }
    }
  }
  walk(artifactsDir);

  if (!manifests.length || apkFiles.size === 0) {
    throw new Error(`No explorer APKs or manifests found inside ${artifactsDir}`);
  }

  const certSha256 = manifests.map((m) => m.certSha256).find(Boolean) || process.env.KEYSTORE_CERT_SHA256 || '';
  const notes = buildExploreReleaseNotes({ manifests, certSha256 });
  const notesPath = 'explore-release-notes.md';
  writeFileSync(notesPath, notes);

  if (process.env.GITHUB_STEP_SUMMARY) {
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, `${notes}\n`, { flag: 'a' });
  }

  if (dryRun) {
    console.log(`Dry run OK: ${apkFiles.size} APK(s), wrote ${notesPath}`);
    return;
  }

  const repoArgs = repo ? ['--repo', repo] : [];
  const releaseDate = new Date().toISOString().slice(0, 10);
  const runNum = process.env.GITHUB_RUN_NUMBER || 'local';
  const title = `MorfMotion Community Explorer (${releaseDate} #${runNum})`;
  const filesToUpload = [...apkFiles.values()].sort();

  const existingJson = gh(['release', 'view', releaseTag, ...repoArgs, '--json', 'assets'], { allowFailure: true });
  if (existingJson !== null) {
    const existing = JSON.parse(existingJson);
    const oldAssets = (existing.assets || []).map((a) => a.name).filter(Boolean);
    for (const oldAsset of oldAssets) {
      console.log(`Removing previous explore asset: ${oldAsset}`);
      gh(['release', 'delete-asset', releaseTag, ...repoArgs, oldAsset, '--yes'], { allowFailure: true });
    }
    gh(['release', 'edit', releaseTag, ...repoArgs, '--title', title, '--notes-file', notesPath, '--prerelease']);
    gh(['release', 'upload', releaseTag, ...repoArgs, ...filesToUpload, '--clobber']);
  } else {
    gh(['release', 'create', releaseTag, ...repoArgs, ...filesToUpload, '--title', title, '--notes-file', notesPath, '--prerelease']);
  }

  console.log(`Published ${filesToUpload.length} explorer APK(s) to prerelease "${releaseTag}".`);
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  main();
}
