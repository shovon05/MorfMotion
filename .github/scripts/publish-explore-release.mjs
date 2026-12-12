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

export function parseExistingReadyRows(body, specs = [], existingAssets = []) {
  const byLabel = new Map();
  for (const s of specs) {
    if (s?.label) byLabel.set(s.label, s);
    if (s?.clonedAppName) byLabel.set(s.clonedAppName, s);
  }
  const assetById = new Map();
  for (const a of existingAssets) {
    const m = String(a).match(/^([a-z0-9-]+)[-_]/i);
    if (m) assetById.set(m[1].toLowerCase(), a);
  }
  const records = [];
  for (const line of String(body || '').split('\n')) {
    if (!line.startsWith('|')) continue;
    const labelM = line.match(/\*\*([^*]+)\*\*/);
    if (!labelM) continue;
    const spec = byLabel.get(labelM[1]);
    if (!spec || records.some((r) => r.id === spec.id)) continue;
    // Only preserve rows whose APK still exists on the release; stale rows
    // for removed/unavailable apps must not resurrect as unlinked rows.
    if (!assetById.has(String(spec.id).toLowerCase())) continue;
    const links = [...line.matchAll(/\[([^\]]+)\]\((https?:[^)]+)\)/g)];
    const patchLink = links.find((l) => /`[^`]+`/.test(l[1]) && !l[2].includes('/releases/download/'));
    const versionM = line.match(/\|\s*`([^`]+)`/);
    const cells = line.split('|');
    const desc = (cells[cells.length - 2] || '').trim();
    const tagM = patchLink?.[1]?.match(/`([^`]+)`/);
    records.push({
      id: spec.id,
      label: spec.label,
      packageName: spec.packageName,
      effectivePackageName: spec.clonedPackageName || spec.packageName,
      patchesRepo: spec.patchesRepo,
      patchesTag: tagM ? tagM[1] : 'stable',
      patchesUrl: patchLink ? patchLink[2] : `https://github.com/${spec.patchesRepo}/releases`,
      appVersion: versionM ? versionM[1] : '—',
      artifactName: assetById.get(String(spec.id).toLowerCase()) || '—',
      appliedCount: undefined,
      failedCount: undefined,
      microgRequired: Boolean(spec.microgRequired),
      notes: desc,
      status: 'ready',
      builtAt: null,
    });
  }
  return records;
}

export function buildExploreReleaseNotes({
  manifests = [],
  existingRecords = [],
  certSha256 = '',
  builtAt = new Date().toUTCString(),
  repoSlug = process.env.GITHUB_REPOSITORY || 'shovon05/MorfMotion',
  tag = 'explore-release',
} = {}) {
  const byId = new Map();
  for (const manifest of manifests) {
    for (const r of manifest?.records || []) {
      if (r?.id) byId.set(r.id, r.builtAt ? r : { ...r, builtAt: manifest.builtAt });
    }
  }
  // Preserve rows for apps not rebuilt in this run (incremental publishing
  // must never truncate the release table). If this run's rebuild failed
  // but the previous APK is still live, keep that working row (noted).
  for (const r of existingRecords) {
    if (!r?.id) continue;
    const current = byId.get(r.id);
    if (!current) {
      byId.set(r.id, r);
    } else if (current.status !== 'ready') {
      byId.set(r.id, { ...r, notes: `${r.notes || ''} ⚠️ Latest rebuild failed — showing last working build.`.trim() });
    }
  }
  const fmtDate = (value) => {
    if (value === null) return '—';
    const d = value ? new Date(value) : new Date(builtAt);
    return Number.isNaN(d.getTime())
      ? '—'
      : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  };
  const presetLinkFor = (id) => {
    if (!existsSync('presets')) return '';
    const file = readdirSync('presets').find((f) => f.toLowerCase() === `${String(id).toLowerCase()}.txt`);
    return file
      ? ` <a href="https://github.com/${repoSlug}/blob/main/presets/${encodeURIComponent(file)}">📋 ${file.replace(/\.txt$/i, '')} preset</a>`
      : '';
  };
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
    lines.push('| App | Patch | Software Version | Description |');
    lines.push('| :--- | :--- | :--- | :--- |');
    for (const item of ready) {
      const iconHtml = existsSync(join('assets', 'icons', `${item.id}.png`))
        ? `<img src="https://cdn.jsdelivr.net/gh/${repoSlug}@main/assets/icons/${item.id}.png" width="32" height="32" alt="${item.label}" />`
        : '📱';
      const patchLink = `[${item.patchesRepo} \`${item.patchesTag}\`](${item.patchesUrl})`;
      const pkg = item.effectivePackageName || item.packageName;
      const downloadUrl = item.artifactName && item.artifactName !== '—'
        ? `https://github.com/${repoSlug}/releases/download/${tag}/${encodeURIComponent(item.artifactName)}`
        : '';
      const iconPart = downloadUrl ? `<a href="${downloadUrl}">${iconHtml}</a>` : iconHtml;
      const namePart = downloadUrl ? `<a href="${downloadUrl}"><strong>${item.label}</strong></a>` : `<strong>${item.label}</strong>`;
      const microgPart = item.microgRequired
        ? '<br><sub><a href="https://github.com/MorpheApp/MicroG-RE/releases/latest">Requires microG – Download here</a></sub>'
        : '';
      const appCell = `${iconPart}${presetLinkFor(item.id)}<br>${namePart}${pkg ? `<br><code>${pkg}</code>` : ''}${microgPart}`;
      const usage = typeof item.appliedCount === 'number' ? `<br>✅ ${item.appliedCount} / ❌ ${item.failedCount ?? 0}` : '';
      const patchCell = `${patchLink}${usage}<br>Built ${fmtDate(item.builtAt)}`;
      lines.push(
        `| ${appCell} | ${patchCell} | \`${item.appVersion}\` | ${cleanShortDescription(item)} |`,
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

async function main() {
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

  if (!manifests.length) {
    throw new Error(`No Community manifests found inside ${artifactsDir}`);
  }
  if (apkFiles.size === 0) {
    // Every target this run was excluded (e.g. download/ABI unavailable):
    // the live release already shows the preserved table, so there is
    // nothing to publish. Succeed quietly instead of failing the run.
    console.warn('No APKs produced this run (all targets excluded); leaving the live release unchanged.');
    return;
  }

  const certSha256 = manifests.map((m) => m.certSha256).find(Boolean) || process.env.KEYSTORE_CERT_SHA256 || '';

  const repoArgs = repo ? ['--repo', repo] : [];
  const existingJson = gh(['release', 'view', releaseTag, ...repoArgs, '--json', 'body,assets'], { allowFailure: true });
  let existingRecords = [];
  let existingAssets = [];
  if (existingJson !== null) {
    const existing = JSON.parse(existingJson);
    existingAssets = (existing.assets || []).map((a) => a.name).filter(Boolean);
    try {
      const { allExploreSpecs } = await import('../../scripts/explore-builder.mjs');
      existingRecords = parseExistingReadyRows(existing.body || '', allExploreSpecs(), existingAssets);
    } catch {
      existingRecords = [];
    }
  }

  const notes = buildExploreReleaseNotes({ manifests, existingRecords, certSha256, repoSlug: repo || 'shovon05/MorfMotion', tag: releaseTag });
  const notesPath = 'explore-release-notes.md';
  writeFileSync(notesPath, notes);

  if (process.env.GITHUB_STEP_SUMMARY) {
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, `${notes}\n`, { flag: 'a' });
  }

  if (dryRun) {
    console.log(`Dry run OK: ${apkFiles.size} APK(s), wrote ${notesPath}`);
    return;
  }

  const releaseDate = new Date().toISOString().slice(0, 10);
  const runNum = process.env.GITHUB_RUN_NUMBER || 'local';
  const title = `MorfMotion Community Builds (${releaseDate} #${runNum})`;
  const filesToUpload = [...apkFiles.values()].sort();
  const rebuiltIds = manifests
    .flatMap((m) => m?.records || [])
    .filter((r) => r.status === 'ready' && r.id)
    .map((r) => r.id.toLowerCase());

  if (existingJson !== null) {
    // Upload first, then prune replaced assets (never the ones just uploaded).
    gh(['release', 'edit', releaseTag, ...repoArgs, '--title', title, '--notes-file', notesPath, '--prerelease']);
    gh(['release', 'upload', releaseTag, ...repoArgs, ...filesToUpload, '--clobber']);
    for (const oldAsset of existingAssets) {
      if (apkFiles.has(oldAsset)) continue;
      const low = oldAsset.toLowerCase();
      const shouldReplace = rebuiltIds.some((id) => low.startsWith(`${id}_`) || low.startsWith(`${id}-`));
      if (shouldReplace) {
        console.log(`Replacing previous community asset: ${oldAsset}`);
        gh(['release', 'delete-asset', releaseTag, ...repoArgs, oldAsset, '--yes'], { allowFailure: true });
      }
    }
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
  main().catch((err) => {
    console.error(err?.stack || err?.message || String(err));
    process.exit(1);
  });
}
