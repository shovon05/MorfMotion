#!/usr/bin/env node
// Aggregates batch outputs for Track B (Community Builds) and publishes them
// strictly to `explore-release` (never modifying `auto-release`).

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function cleanShortDescription(record) {
  const raw = String(record.shortDescription || record.notes || '').trim();
  if (!raw) return 'Patched community non-root Android app.';
  return raw.replace(/\|/g, '/');
}

export function buildExploreReleaseNotes({
  manifests = [],
  certSha256 = '',
  builtAt = new Date().toUTCString(),
  repoSlug = process.env.GITHUB_REPOSITORY || 'shovon05/MorfMotion',
} = {}) {
  const byId = new Map();
  for (const manifest of manifests) {
    for (const r of manifest?.records || []) {
      if (r?.id) byId.set(r.id, r);
    }
  }
  const records = [...byId.values()];
  const ready = records
    .filter((r) => r.status === 'ready')
    .sort((a, b) => String(a.label || a.id).localeCompare(String(b.label || b.id)));
  const failed = records
    .filter((r) => r.status !== 'ready')
    .sort((a, b) => String(a.label || a.id).localeCompare(String(b.label || b.id)));

  const lines = [];
  lines.push('# MorfMotion — Community Builds (Track B)');
  lines.push('');
  lines.push('> ⚠️ **Caution — community builds:** These patched apps come from third-party community repositories and are **not equally tested** like the Track A favourites. Use at your own risk, and expect occasional breakage when upstream apps or patches change.');
  lines.push('> 📦 **Monthly Community Release Track:** Automated monthly builds across Morphe community patch repositories, kept completely separate from Track A (**My Favourites** on `auto-release`). Stripped to English & Bangla (`en`, `bn`) locales where split-packaged.');
  lines.push('');
  lines.push(`- **Apps Ready**: **${ready.length}**${failed.length ? ` (⚠️ ${failed.length} excluded/skipped — see build notes below)` : ''}`);
  lines.push('- **Architecture & Locales**: `arm64-v8a` · English & Bangla (`en`, `bn`) locales kept');
  if (certSha256) {
    lines.push(`- **Signing Cert (SHA-256)**: \`${certSha256}\``);
  }
  lines.push(`- **Built**: ${builtAt}`);
  lines.push('- **MicroG-RE Note**: Install `MicroG-RE` from [`auto-release`](../releases/tag/auto-release) if signing in with Google inside `microG Maps` or other Google-auth community builds.');
  lines.push('');

  if (ready.length) {
    lines.push('| Icon | App name | Version | Patch version | Short description |');
    lines.push('| :---: | :--- | :--- | :--- | :--- |');
    for (const item of ready) {
      const iconHtml = existsSync(join('assets', 'icons', `${item.id}.png`))
        ? `<img src="https://cdn.jsdelivr.net/gh/${repoSlug}@main/assets/icons/${item.id}.png" width="32" height="32" alt="${item.label}" />`
        : '📱';
      const patchLink = `[${item.patchesRepo} \`${item.patchesTag}\`](${item.patchesUrl})`;
      const pkg = item.effectivePackageName || item.packageName;
      lines.push(
        `| ${iconHtml} | **${item.label}**${pkg ? `<br><code>${pkg}</code>` : ''} | \`${item.appVersion}\` | ${patchLink} | ${cleanShortDescription(item)} |`,
      );
    }
    lines.push('');
    lines.push('⚠️ Community builds are not equally tested. Use at your own risk.');
    lines.push('');
  }

  if (failed.length) {
    lines.push('<details><summary>⚠️ Excluded / Skipped Targets (' + failed.length + ')</summary>');
    lines.push('');
    lines.push('| App | Repo | Reason |');
    lines.push('| :--- | :--- | :--- |');
    for (const item of failed) {
      const failedPkg = item.effectivePackageName || item.packageName;
      lines.push(`| **${item.label}**${failedPkg ? `<br><code>${failedPkg}</code>` : ''} | ${item.patchesRepo} | ${item.error || 'Build or verification failed'} |`);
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
    for (const item of [...ready].sort((a, b) => String(a.artifactName).localeCompare(String(b.artifactName)))) {
      lines.push(`| \`${item.artifactName}\` | ${item.sizeMb || '—'} | \`${item.sha256 || '—'}\` |`);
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
    throw new Error('Refusing to publish Community Track B builds onto production auto-release!');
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
    throw new Error(`No Community APKs or manifests found inside ${artifactsDir}`);
  }

  const certSha256 = manifests.map((m) => m.certSha256).find(Boolean) || process.env.KEYSTORE_CERT_SHA256 || '';
  const notes = buildExploreReleaseNotes({ manifests, certSha256, repoSlug: repo || 'shovon05/MorfMotion' });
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
  const title = `MorfMotion Community Builds (${releaseDate} #${runNum})`;
  const filesToUpload = [...apkFiles.values()].sort();
  const rebuiltIds = manifests
    .flatMap((m) => m?.records || [])
    .filter((r) => r.status === 'ready' && r.id)
    .map((r) => r.id.toLowerCase());

  const existingJson = gh(['release', 'view', releaseTag, ...repoArgs, '--json', 'assets'], { allowFailure: true });
  if (existingJson !== null) {
    const existing = JSON.parse(existingJson);
    const oldAssets = (existing.assets || []).map((a) => a.name).filter(Boolean);
    for (const oldAsset of oldAssets) {
      const low = oldAsset.toLowerCase();
      const shouldReplace = rebuiltIds.some((id) => low.startsWith(`${id}_`) || low.startsWith(`${id}-`));
      if (shouldReplace) {
        console.log(`Replacing previous community asset: ${oldAsset}`);
        gh(['release', 'delete-asset', releaseTag, ...repoArgs, oldAsset, '--yes'], { allowFailure: true });
      }
    }
    gh(['release', 'edit', releaseTag, ...repoArgs, '--title', title, '--notes-file', notesPath, '--prerelease']);
    gh(['release', 'upload', releaseTag, ...repoArgs, ...filesToUpload, '--clobber']);
  } else {
    gh(['release', 'create', releaseTag, ...repoArgs, ...filesToUpload, '--title', title, '--notes-file', notesPath, '--prerelease']);
  }

  console.log(`Published ${filesToUpload.length} community APK(s) to prerelease "${releaseTag}".`);
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  main();
}
