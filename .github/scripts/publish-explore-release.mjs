#!/usr/bin/env node
// Aggregates batch outputs for Track B (Community Builds) and publishes them
// strictly to `explore-release` (never modifying `auto-release`).

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CATALOG_SITE_URL,
  COMMUNITY_TABLE_HEADER,
  DEFAULT_REPO,
  REPO_ROOT,
  TRACK_A_TAG,
  cleanAppDescription,
  cleanTableText,
  fmtUtcDate,
  formatPatchTagLink,
  formatSimplifiedCommunityRow,
  microgDirectDownloadUrl,
  officialAppUrl,
  presetBlobUrl,
} from './catalog-meta.mjs';

export function parseExistingReadyRows(body, specs = [], existingAssets = []) {
  const byLabel = new Map();
  const byPkg = new Map();
  for (const s of specs) {
    if (s?.label) byLabel.set(s.label, s);
    if (s?.clonedAppName) byLabel.set(s.clonedAppName, s);
    if (s?.clonedPackageName) byPkg.set(s.clonedPackageName, s);
    if (s?.packageName && !byPkg.has(s.packageName)) byPkg.set(s.packageName, s);
  }
  const assetById = new Map();
  const assetSet = new Set(existingAssets.map((a) => String(a)));
  for (const a of existingAssets) {
    const m = String(a).match(/^([a-z0-9-]+)[-_]/i);
    if (m) assetById.set(m[1].toLowerCase(), a);
  }
  const records = [];
  for (const line of String(body || '').split('\n')) {
    if (!line.startsWith('|')) continue;
    // Simplified 4-column community format: App | Version | Patch | Download
    const simplifiedLine = line.split('|').slice(1, -1).map((c) => c.trim());
    if (simplifiedLine.length === 4 && simplifiedLine[3].includes('/releases/download/')) {
      const boldM = simplifiedLine[0].match(/\*\*([^*]+)\*\*/);
      const pkgM = simplifiedLine[0].match(/`([^`]+)`/);
      const pkg = pkgM ? pkgM[1] : '';
      const spec = (pkg && byPkg.get(pkg)) || (boldM && byLabel.get(boldM[1]));
      if (!spec || records.some((r) => r.id === spec.id)) continue;
      const dlM = simplifiedLine[3].match(/\[[^\]]+\]\((https?:\/\/[^)]+)\)/);
      const artifact = dlM ? decodeURIComponent(basename(new URL(dlM[1]).pathname)) : '';
      if (!artifact || !assetSet.has(artifact)) continue;
      const verM = simplifiedLine[1].match(/`([^`]+)`/);
      const patchM = simplifiedLine[2].match(/\[[^\]]+`([^`]+)`\]\((https?:[^)]+)\)/);
      records.push({
        id: spec.id,
        label: spec.label,
        packageName: spec.packageName,
        effectivePackageName: spec.clonedPackageName || spec.packageName,
        patchesRepo: spec.patchesRepo,
        patchesTag: patchM ? patchM[1] : 'stable',
        patchesUrl: patchM ? patchM[2] : `https://github.com/${spec.patchesRepo}/releases`,
        appVersion: verM ? verM[1] : '—',
        artifactName: artifact,
        appliedCount: undefined,
        failedCount: undefined,
        microgRequired: Boolean(spec.microgRequired),
        notes: cleanAppDescription(spec.notes || ''),
        status: 'ready',
        builtAt: null,
      });
      continue;
    }

    const boldM = line.match(/\*\*([^*]+)\*\*/) || line.match(/<strong>([^<]+)<\/strong>/);
    if (!boldM) continue;
    const spec = byLabel.get(boldM[1]);
    if (!spec || records.some((r) => r.id === spec.id)) continue;
    if (!assetById.has(String(spec.id).toLowerCase())) continue;
    const links = [...line.matchAll(/\[([^\]]+)\]\((https?:[^)]+)\)/g)];
    const patchLink = links.find((l) => /`[^`]+`/.test(l[1]) && !l[2].includes('/releases/download/'));
    const versionM = line.match(/<code>([^<]+)<\/code>\s*\|/) || line.match(/\|\s*`([^`]+)`/) || line.match(/`([^`]+)`\s*\|/);
    const cells = line.split('|');
    const desc = (cells[cells.length - 2] || '').replace(/<br><sub>[\s\S]*?<\/sub>/g, '').trim();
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
      notes: cleanAppDescription(desc),
      status: 'ready',
      builtAt: null,
    });
  }
  return records;
}

export function parseExploreCatalog(catalogMd, specs = [], existingAssets = []) {
  const byLabel = new Map();
  const byPkg = new Map();
  for (const s of specs) {
    if (s?.label) byLabel.set(s.label, s);
    if (s?.clonedAppName) byLabel.set(s.clonedAppName, s);
    if (s?.clonedPackageName) byPkg.set(s.clonedPackageName, s);
    if (s?.packageName && !byPkg.has(s.packageName)) byPkg.set(s.packageName, s);
  }
  const assetSet = new Set(existingAssets.map((a) => String(a)));
  const readySection = String(catalogMd || '').split(/\n##\s+Excluded/i)[0] || '';
  const records = [];

  for (const line of readySection.split('\n')) {
    if (!line.startsWith('| ') || line.startsWith('| :---') || line.startsWith('| App ')) continue;
    const cols = line.split('|').slice(1, -1).map((c) => c.trim());

    // New 5-column format: App | Patch | Links | Description | SHA-256
    if (cols.length >= 5 && (cols[0].includes('**') || cols[0].includes('<br>'))) {
      const labelM = cols[0].match(/\*\*([^*]+)\*\*/);
      const codeMatches = [...cols[0].matchAll(/`([^`]+)`/g)].map((m) => m[1]);
      const pkg = codeMatches[0] || '';
      const ver = codeMatches[1] || '—';
      const spec = (labelM && byLabel.get(labelM[1])) || byPkg.get(pkg);
      if (!spec || records.some((r) => r.id === spec.id)) continue;
      const dlM = cols[2].match(/\[(?:⬇️\s*)?(?:Download\s*)?APK\]\((https?:\/\/[^)]+)\)/i);
      const artifact = dlM ? decodeURIComponent(basename(new URL(dlM[1]).pathname)) : '';
      if (!artifact || !assetSet.has(artifact)) continue;
      const patchM = cols[1].match(/\[[^\]]+`([^`]+)`\]\((https?:[^)]+)\)/);
      const usageM = cols[1].match(/(\d+)\s*\/\s*❌\s*(\d+)/);
      const builtM = cols[1].match(/Built\s+(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/);
      const builtAt = builtM && !Number.isNaN(Date.parse(`${builtM[1]} UTC`))
        ? new Date(Date.parse(`${builtM[1]} UTC`)).toISOString()
        : null;
      const sha = cols[4].replace(/^`|`$/g, '').trim();
      const desc = cols[3].split(/\s*·\s*\[(?:Preset|MicroG-RE)\]/)[0].trim();
      const appliedCount = usageM ? Number(usageM[1]) : undefined;
      records.push({
        id: spec.id,
        label: spec.label,
        packageName: spec.packageName,
        effectivePackageName: spec.clonedPackageName || spec.packageName,
        patchesRepo: spec.patchesRepo,
        patchesTag: patchM ? patchM[1] : 'stable',
        patchesUrl: patchM ? patchM[2] : `https://github.com/${spec.patchesRepo}/releases`,
        appVersion: ver,
        artifactName: artifact,
        appliedCount,
        failedCount: usageM ? Number(usageM[2]) : undefined,
        sha256: sha && sha !== '—' ? sha : undefined,
        microgRequired: Boolean(spec.microgRequired),
        notes: cleanAppDescription(desc || spec.notes || '', { appliedCount }),
        status: 'ready',
        builtAt,
      });
      continue;
    }

    // Legacy 7-column format: [Label](url) | `pkg` | [repo `tag`](url) | `ver` | usage | `artifact` | `sha`
    if (cols.length >= 7 && line.startsWith('| [')) {
      const labelM = cols[0].match(/^\[([^\]]+)\]/);
      if (!labelM) continue;
      const spec = byLabel.get(labelM[1]);
      if (!spec || records.some((r) => r.id === spec.id)) continue;
      const artifact = cols[5].replace(/^`|`$/g, '');
      if (!artifact || artifact === '—' || !assetSet.has(artifact)) continue;
      const patchM = cols[2].match(/\[[^\]]+`([^`]+)`\]\((https?:[^)]+)\)/);
      const ver = cols[3].replace(/^`|`$/g, '');
      const usageM = cols[4].match(/(\d+)\s*\/\s*❌\s*(\d+)/);
      const sha = cols[6].replace(/^`|`$/g, '');
      const appliedCount = usageM ? Number(usageM[1]) : undefined;
      records.push({
        id: spec.id,
        label: spec.label,
        packageName: spec.packageName,
        effectivePackageName: spec.clonedPackageName || spec.packageName,
        patchesRepo: spec.patchesRepo,
        patchesTag: patchM ? patchM[1] : 'stable',
        patchesUrl: patchM ? patchM[2] : `https://github.com/${spec.patchesRepo}/releases`,
        appVersion: ver || '—',
        artifactName: artifact,
        appliedCount,
        failedCount: usageM ? Number(usageM[2]) : undefined,
        sha256: sha && sha !== '—' ? sha : undefined,
        microgRequired: Boolean(spec.microgRequired),
        notes: cleanAppDescription(spec.notes || '', { appliedCount }),
        status: 'ready',
        builtAt: null,
      });
    }
  }
  return records;
}

export const MAX_RELEASE_BODY_CHARS = 115000;
const UPLOAD_BATCH_SIZE = 20;
const COMPANION_ASSETS = new Set(['SHA256SUMS.txt', 'EXPLORE_CATALOG.md']);

function mergeExploreRecords({ manifests = [], existingRecords = [] } = {}) {
  const byId = new Map();
  for (const manifest of manifests) {
    for (const r of manifest?.records || []) {
      if (r?.id) byId.set(r.id, r.builtAt ? r : { ...r, builtAt: manifest.builtAt });
    }
  }
  for (const r of existingRecords) {
    if (!r?.id) continue;
    const current = byId.get(r.id);
    if (!current) {
      byId.set(r.id, r);
    } else if (current.status !== 'ready') {
      byId.set(r.id, {
        ...r,
        notes: `${r.notes || ''} ⚠️ Latest rebuild failed — showing last working build.`.trim(),
      });
    }
  }
  const records = [...byId.values()];
  return {
    ready: records.filter((r) => r.status === 'ready').sort((a, b) => String(a.label || a.id).localeCompare(String(b.label || b.id))),
    failed: records.filter((r) => r.status !== 'ready').sort((a, b) => String(a.label || a.id).localeCompare(String(b.label || b.id))),
  };
}

function isCuratedItem(item, curatedIdSet, totalReady) {
  if (curatedIdSet?.size) return curatedIdSet.has(item.id);
  if (item.track) return item.track === 'curated';
  if (String(item.batch || '').startsWith('community-auto-')) return false;
  return totalReady <= 40;
}

export function buildExploreCompanionDocs({
  manifests = [],
  existingRecords = [],
  certSha256 = '',
  builtAt = new Date().toUTCString(),
  repoSlug = process.env.GITHUB_REPOSITORY || DEFAULT_REPO,
  tag = 'explore-release',
  microgUrl = '',
} = {}) {
  const resolvedMicrogUrl = microgUrl || microgDirectDownloadUrl({ repo: repoSlug });
  const { ready, failed } = mergeExploreRecords({ manifests, existingRecords });
  const sortedByArtifact = [...ready].sort((a, b) => String(a.artifactName).localeCompare(String(b.artifactName)));
  const sha256Text = sortedByArtifact
    .filter((item) => item.sha256 && item.artifactName && item.artifactName !== '—')
    .map((item) => `${item.sha256}  ${item.artifactName}`)
    .join('\n') + '\n';

  const catLines = [
    '# MorfMotion — Community Explorer Full Catalog',
    '',
    `- **Built**: ${fmtUtcDate(builtAt) || '—'} · **Ready**: ${ready.length} · **Excluded**: ${failed.length} · [Live Searchable Catalog](${CATALOG_SITE_URL}) · [MicroG-RE APK](${resolvedMicrogUrl})`,
    ...(certSha256 ? [`- **Signing Certificate (SHA-256)**: \`${certSha256}\``] : []),
    '',
    '| App | Patch | Links | Description | SHA-256 |',
    '| :--- | :--- | :--- | :--- | :--- |',
  ];
  for (const item of ready) {
    const displayPkg = item.effectivePackageName || item.packageName || '—';
    const origPkg = item.packageName || item.effectivePackageName || '';
    const downloadUrl = item.artifactName && item.artifactName !== '—'
      ? `https://github.com/${repoSlug}/releases/download/${tag}/${encodeURIComponent(item.artifactName)}`
      : '';
    const officialUrl = officialAppUrl(origPkg);
    const preset = presetBlobUrl(item.id, repoSlug, join(REPO_ROOT, 'presets'));
    const usage = typeof item.appliedCount === 'number' ? `<br>✅ ${item.appliedCount} / ❌ ${item.failedCount ?? 0}` : '';
    const builtStr = fmtUtcDate(item.builtAt);
    const builtPart = builtStr ? `<br>Built ${builtStr}` : '';
    const linkParts = [];
    if (downloadUrl) linkParts.push(`[Download APK](${downloadUrl})`);
    if (officialUrl) linkParts.push(`[Official Page](${officialUrl})`);
    const extras = [];
    if (preset) extras.push(`[Preset](${preset.url})`);
    if (item.microgRequired) extras.push(`[MicroG-RE](${resolvedMicrogUrl})`);
    const descBase = cleanAppDescription(item.notes || item.shortDescription, { appliedCount: item.appliedCount });
    const descCell = extras.length ? `${descBase} · ${extras.join(' · ')}` : descBase;
    catLines.push(
      `| **${cleanTableText(item.label)}**<br>\`${displayPkg}\`<br>\`${item.appVersion || '—'}\` | ${formatPatchTagLink(item.patchesRepo, item.patchesTag, item.patchesUrl)}${usage}${builtPart} | ${linkParts.join('<br>') || '—'} | ${descCell} | \`${item.sha256 || '—'}\` |`,
    );
  }
  if (failed.length) {
    catLines.push('', '## Excluded / Skipped Targets', '', '| App | Package | Repo | Reason |', '| :--- | :--- | :--- | :--- |');
    for (const item of failed) {
      const pkg = item.effectivePackageName || item.packageName || '—';
      catLines.push(`| ${cleanTableText(item.label)} | \`${pkg}\` | ${item.patchesRepo} | ${cleanTableText(item.error || 'Build or verification failed')} |`);
    }
  }
  return { sha256Text, catalogMd: `${catLines.join('\n')}\n` };
}

export function buildExploreReleaseNotes({
  manifests = [],
  existingRecords = [],
  curatedIds = [],
  certSha256 = '',
  builtAt = new Date().toUTCString(),
  repoSlug = process.env.GITHUB_REPOSITORY || DEFAULT_REPO,
  tag = 'explore-release',
  microgUrl = '',
  maxChars = MAX_RELEASE_BODY_CHARS,
} = {}) {
  const resolvedMicrogUrl = microgUrl || microgDirectDownloadUrl({ repo: repoSlug });
  const curatedIdSet = new Set(curatedIds);
  const { ready, failed } = mergeExploreRecords({ manifests, existingRecords });
  const curated = ready.filter((item) => isCuratedItem(item, curatedIdSet, ready.length));
  const community = ready.filter((item) => !isCuratedItem(item, curatedIdSet, ready.length));
  const catalogAssetUrl = `https://github.com/${repoSlug}/releases/download/${tag}/EXPLORE_CATALOG.md`;
  const sumsAssetUrl = `https://github.com/${repoSlug}/releases/download/${tag}/SHA256SUMS.txt`;

  const renderHeader = () => {
    const h = [
      '# MorfMotion — Community Builds',
      '',
      `\`arm64-v8a\` · **EN / BN** · **${ready.length} Apps Ready**${failed.length ? ` · **${failed.length} Excluded**` : ''} · [🔍 Live Search Catalog](${CATALOG_SITE_URL}) · [Favourites (\`${TRACK_A_TAG}\`)](https://github.com/${repoSlug}/releases/tag/${TRACK_A_TAG}) · [MicroG-RE APK](${resolvedMicrogUrl})`,
      '',
      '> ⚠️ **Experimental community builds:** Sourced from third-party patch repositories and not equally tested like Track A favourites. Cloned packages install safely alongside stock apps. For instant search and filtering across every app, use the [Live Searchable Catalog](https://shovon05.github.io/MorfMotion/) *(GitHub release pages do not render interactive search inputs)* or press `Ctrl+F` / `Cmd+F`.',
      '',
    ];
    if (certSha256) {
      h.push('<details><summary>🔐 Release Signing Certificate (SHA-256)</summary>', '', `\`${certSha256}\``, '', '</details>', '');
    }
    return h;
  };

  const renderSimplifiedRow = (item) => {
    const downloadUrl = item.artifactName && item.artifactName !== '—'
      ? `https://github.com/${repoSlug}/releases/download/${tag}/${encodeURIComponent(item.artifactName)}`
      : '';
    return formatSimplifiedCommunityRow({
      label: item.label,
      packageName: item.packageName,
      effectivePackageName: item.effectivePackageName,
      version: item.appVersion || '—',
      patchesRepo: item.patchesRepo,
      patchesTag: item.patchesTag,
      patchesUrl: item.patchesUrl,
      downloadUrl,
    });
  };

  const renderSection = ({
    compactSha = false,
    compactExcluded = false,
    maxCuratedRows = curated.length,
    maxCommunityRows = community.length,
  } = {}) => {
    const lines = renderHeader();

    if (curated.length) {
      const shownCurated = curated.slice(0, maxCuratedRows);
      if (shownCurated.length) {
        lines.push(`## Curated Highlights (${shownCurated.length === curated.length ? curated.length : `${shownCurated.length} of ${curated.length}`})`, '');
        lines.push(...COMMUNITY_TABLE_HEADER);
        for (const item of shownCurated) {
          lines.push(renderSimplifiedRow(item));
        }
        lines.push('');
      }
      if (shownCurated.length < curated.length) {
        const omitted = curated.length - shownCurated.length + community.length;
        lines.push(`> ℹ️ Showing **${shownCurated.length} of ${ready.length}** apps inline (${omitted} additional APKs omitted for GitHub's 125 KB body limit). Browse all **${ready.length}** apps with live search in the [Web Catalog](${CATALOG_SITE_URL}) or download [\`EXPLORE_CATALOG.md\`](${catalogAssetUrl}).`, '');
      }
    }

    if (community.length && maxCuratedRows === curated.length) {
      const shown = community.slice(0, maxCommunityRows);
      if (shown.length) {
        lines.push(`## All Community Targets (${shown.length === community.length ? community.length : `${shown.length} of ${community.length}`})`, '');
        lines.push(...COMMUNITY_TABLE_HEADER);
        for (const item of shown) lines.push(renderSimplifiedRow(item));
        lines.push('');
      }
      if (shown.length < community.length) {
        const omitted = community.length - shown.length;
        lines.push(`> ℹ️ Showing **${curated.length + shown.length} of ${ready.length}** apps inline (${omitted} additional APKs omitted for GitHub's 125 KB body limit). Browse all **${ready.length}** apps with live search in the [Web Catalog](${CATALOG_SITE_URL}) or download [\`EXPLORE_CATALOG.md\`](${catalogAssetUrl}).`, '');
      }
    }

    lines.push('⚠️ Community builds are not equally tested. Use at your own risk.', '');

    if (failed.length) {
      lines.push(`<details><summary>⚠️ Excluded / Skipped Targets (${failed.length})</summary>`, '');
      if (compactExcluded) {
        lines.push(`${failed.length} target(s) skipped or unavailable. Full list: [\`EXPLORE_CATALOG.md\`](${catalogAssetUrl}).`);
      } else {
        lines.push('| App | Repo | Reason |', '| :--- | :--- | :--- |');
        for (const item of failed) {
          const failedPkg = item.effectivePackageName || item.packageName;
          lines.push(`| **${cleanTableText(item.label)}**${failedPkg ? `<br>\`${failedPkg}\`` : ''} | ${item.patchesRepo} | ${cleanTableText(item.error || 'Build or verification failed')} |`);
        }
      }
      lines.push('', '</details>', '');
    }

    if (ready.length) {
      lines.push(`<details><summary>🔐 SHA-256 Checksums (${ready.length} APKs)</summary>`, '');
      if (compactSha) {
        lines.push(`Full SHA-256 digests for all ${ready.length} APKs: [\`SHA256SUMS.txt\`](${sumsAssetUrl}).`);
      } else {
        lines.push('| Artifact | Size | SHA-256 |', '| :--- | ---: | :--- |');
        for (const item of [...ready].sort((a, b) => String(a.artifactName).localeCompare(String(b.artifactName)))) {
          lines.push(`| \`${item.artifactName}\` | ${item.sizeMb || '—'} | \`${item.sha256 || '—'}\` |`);
        }
      }
      lines.push('', '</details>', '');
    }

    return lines.join('\n').trim() + '\n';
  };

  const stages = [
    { compactSha: false, compactExcluded: false },
    { compactSha: true, compactExcluded: false },
    { compactSha: true, compactExcluded: true },
  ];
  for (const opts of stages) {
    const candidate = renderSection(opts);
    if (candidate.length <= maxChars) return candidate;
  }

  let lo = 0;
  let hi = community.length;
  let best = '';
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const candidate = renderSection({ compactSha: true, compactExcluded: true, maxCommunityRows: mid });
    if (candidate.length <= maxChars) {
      best = candidate;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best) return best;

  lo = 0;
  hi = curated.length;
  let bestCurated = renderSection({ compactSha: true, compactExcluded: true, maxCuratedRows: 0, maxCommunityRows: 0 });
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const candidate = renderSection({ compactSha: true, compactExcluded: true, maxCuratedRows: mid, maxCommunityRows: 0 });
    if (candidate.length <= maxChars) {
      bestCurated = candidate;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return bestCurated;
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
    console.warn('No APKs produced this run (all targets excluded); leaving the live release unchanged.');
    return;
  }

  const certSha256 = manifests.map((m) => m.certSha256).find(Boolean) || process.env.KEYSTORE_CERT_SHA256 || '';
  const repoArgs = repo ? ['--repo', repo] : [];
  const existingJson = gh(['release', 'view', releaseTag, ...repoArgs, '--json', 'body,assets'], { allowFailure: true });
  let existingRecords = [];
  let existingAssets = [];
  let curatedIds = [];

  try {
    const { EXPLORE_SPECS } = await import('../../scripts/explore-builder.mjs');
    curatedIds = [...EXPLORE_SPECS.map((s) => s.id), 'potify'];
  } catch {
    curatedIds = ['potify'];
  }

  const prebuiltSpecs = [
    {
      id: 'potify',
      label: 'Potify',
      packageName: 'app.potify.dev',
      patchesRepo: 'amorish/Potify',
      microgRequired: false,
      notes: 'Ad-free Spotify client (arm64-v8a) with Classic UI, lyrics, and extensions.',
    },
  ];

  if (existingJson !== null) {
    const existing = JSON.parse(existingJson);
    existingAssets = (existing.assets || []).map((a) => a.name).filter(Boolean);
    try {
      const { allExploreSpecs } = await import('../../scripts/explore-builder.mjs');
      const specs = [...allExploreSpecs(), ...prebuiltSpecs];
      let catalogParsed = [];
      if (existingAssets.includes('EXPLORE_CATALOG.md')) {
        const tmpCatalog = '.existing-explore-catalog.md';
        try { unlinkSync(tmpCatalog); } catch {}
        const dlOut = gh(['release', 'download', releaseTag, ...repoArgs, '-p', 'EXPLORE_CATALOG.md', '-O', tmpCatalog, '--clobber'], { allowFailure: true });
        if (dlOut !== null && existsSync(tmpCatalog)) {
          catalogParsed = parseExploreCatalog(readFileSync(tmpCatalog, 'utf8'), specs, existingAssets);
        }
        try { unlinkSync(tmpCatalog); } catch {}
      }
      const bodyParsed = parseExistingReadyRows(existing.body || '', specs, existingAssets);
      const seenExisting = new Set(catalogParsed.map((r) => r.id));
      existingRecords = [...catalogParsed, ...bodyParsed.filter((r) => !seenExisting.has(r.id))];
    } catch {
      existingRecords = [];
    }
  }

  const repoSlug = repo || DEFAULT_REPO;
  const microgUrl = microgDirectDownloadUrl({ repo: repoSlug });
  const notes = buildExploreReleaseNotes({ manifests, existingRecords, curatedIds, certSha256, repoSlug, tag: releaseTag, microgUrl });
  const { sha256Text, catalogMd } = buildExploreCompanionDocs({ manifests, existingRecords, certSha256, repoSlug, tag: releaseTag, microgUrl });
  const notesPath = 'explore-release-notes.md';
  const sumsPath = 'SHA256SUMS.txt';
  const catalogPath = 'EXPLORE_CATALOG.md';
  writeFileSync(notesPath, notes);
  writeFileSync(sumsPath, sha256Text);
  writeFileSync(catalogPath, catalogMd);

  if (process.env.GITHUB_STEP_SUMMARY) {
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, `${notes}\n`, { flag: 'a' });
  }

  if (dryRun) {
    console.log(`Dry run OK: ${apkFiles.size} APK(s), wrote ${notesPath} (${notes.length} chars)`);
    return;
  }

  const releaseDate = new Date().toISOString().slice(0, 10);
  const runNum = process.env.GITHUB_RUN_NUMBER || 'local';
  const title = `MorfMotion Community Builds (${releaseDate} #${runNum})`;
  const filesToUpload = [...apkFiles.values()].sort();
  filesToUpload.push(sumsPath, catalogPath);
  const uploadInChunks = (fileList) => {
    for (let i = 0; i < fileList.length; i += UPLOAD_BATCH_SIZE) {
      const chunk = fileList.slice(i, i + UPLOAD_BATCH_SIZE);
      console.log(`Uploading asset batch ${Math.floor(i / UPLOAD_BATCH_SIZE) + 1}/${Math.ceil(fileList.length / UPLOAD_BATCH_SIZE)} (${chunk.length} file(s))...`);
      let lastErr;
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          gh(['release', 'upload', releaseTag, ...repoArgs, ...chunk, '--clobber']);
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < 2) console.warn(`Asset upload batch attempt ${attempt} failed; retrying...`);
        }
      }
      if (lastErr) throw lastErr;
    }
  };
  const rebuiltIds = manifests
    .flatMap((m) => m?.records || [])
    .filter((r) => r.status === 'ready' && r.id)
    .map((r) => r.id.toLowerCase());

  if (existingJson !== null) {
    uploadInChunks(filesToUpload);
    gh(['release', 'edit', releaseTag, ...repoArgs, '--title', title, '--notes-file', notesPath, '--prerelease']);
    for (const oldAsset of existingAssets) {
      if (apkFiles.has(oldAsset) || COMPANION_ASSETS.has(oldAsset)) continue;
      const low = oldAsset.toLowerCase();
      const shouldReplace = rebuiltIds.some((id) => low.startsWith(`${id}_`) || low.startsWith(`${id}-`));
      if (shouldReplace) {
        console.log(`Replacing previous community asset: ${oldAsset}`);
        gh(['release', 'delete-asset', releaseTag, ...repoArgs, oldAsset, '--yes'], { allowFailure: true });
      }
    }
  } else {
    const firstBatch = filesToUpload.slice(0, UPLOAD_BATCH_SIZE);
    const restBatch = filesToUpload.slice(UPLOAD_BATCH_SIZE);
    gh(['release', 'create', releaseTag, ...repoArgs, ...firstBatch, '--title', title, '--notes-file', notesPath, '--prerelease']);
    if (restBatch.length) uploadInChunks(restBatch);
  }

  console.log(`Published ${apkFiles.size} community APK(s) + companion metadata to prerelease "${releaseTag}".`);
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
