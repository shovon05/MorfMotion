import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CATALOG_SITE_URL,
  DEFAULT_REPO,
  RELEASE_TABLE_HEADER,
  TRACK_A_BY_ID,
  TRACK_A_ORDER,
  TRACK_A_TAG,
  TRACK_B_TAG,
  decodeRecordsComment,
  encodeRecordsComment,
  findTrackAMetaByAsset,
  formatAppRowHtml,
  microgDirectDownloadUrl,
  normalizeAppId,
} from './catalog-meta.mjs';

export function parseArgs(argv) {
  const opts = {
    tag: '',
    title: '',
    section: '',
    notesFile: '',
    repo: process.env.GITHUB_REPOSITORY || '',
    targets: '',
    assetPattern: '',
    prerelease: false,
    files: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--tag' && argv[i + 1]) opts.tag = argv[++i];
    else if (arg === '--title' && argv[i + 1]) opts.title = argv[++i];
    else if (arg === '--section' && argv[i + 1]) opts.section = argv[++i];
    else if (arg === '--notes-file' && argv[i + 1]) opts.notesFile = argv[++i];
    else if (arg === '--repo' && argv[i + 1]) opts.repo = argv[++i];
    else if (arg === '--targets' && argv[i + 1]) opts.targets = argv[++i];
    else if (arg === '--asset-pattern' && argv[i + 1]) opts.assetPattern = argv[++i];
    else if (arg === '--prerelease') opts.prerelease = true;
    else if (arg === '--files') {
      opts.files.push(...argv.slice(i + 1));
      break;
    }
  }
  return opts;
}

function gh(args, { allowFailure = false } = {}) {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    if (allowFailure) return null;
    const detail = err.stderr ? String(err.stderr).trim() : err.message;
    throw new Error(`gh ${args.join(' ')} failed: ${detail}`);
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function mergeSection(existingBody, sectionHeading, incomingBody) {
  const incoming = incomingBody.trim();
  const existing = (existingBody || '').trim();
  if (!existing) return incoming;
  if (!sectionHeading) return incoming;

  const escaped = escapeRegExp(sectionHeading);
  const pattern = new RegExp(
    `(?:^|\\n)##[ \\t]+${escaped}[\\s\\S]*?(?=\\n---|\\n##[ \\t]+|$)`,
    'i',
  );

  if (pattern.test(existing)) {
    return existing
      .replace(pattern, (match) => (match.startsWith('\n') ? `\n${incoming}` : incoming))
      .replace(/<\/details>\n(?=(?:---|##[ \t]))/g, '</details>\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  return `${existing}\n\n---\n\n${incoming}`
    .replace(/<\/details>\n(?=(?:---|##[ \t]))/g, '</details>\n\n')
    .trim();
}

function targetAssetMatcher(prefix) {
  const safePrefix = escapeRegExp(prefix);
  return new RegExp(
    `^${safePrefix}(?:[-_.]v?\\d|[-_.](?:patched|root|module|arm64|armeabi|x86)|\\.(?:apk|zip)$|$)`,
    'i',
  );
}

export function selectAssetsToDelete({ existingAssets, isStandalone, targetsRaw, files, assetPattern }) {
  const incomingNames = new Set(files.map((f) => basename(f).toLowerCase()));
  if (isStandalone) {
    return existingAssets.filter((a) => !incomingNames.has(basename(a).toLowerCase()));
  }

  const pattern = assetPattern ? new RegExp(assetPattern, 'i') : null;
  const targetMatchers = String(targetsRaw || '')
    .split(/[,;\s]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .map(targetAssetMatcher);

  const uploadMatchers = files
    .map((f) => basename(f).toLowerCase().split(/[-_.](?:v?\d|patched|root)/i)[0])
    .filter(Boolean)
    .map(targetAssetMatcher);

  return existingAssets.filter((asset) => {
    const name = asset.toLowerCase();
    if (incomingNames.has(name)) return false;
    if (pattern && pattern.test(name)) return true;

    const matchesTarget = targetMatchers.some((re) => re.test(name));
    const matchesUploadPrefix = uploadMatchers.some((re) => re.test(name));
    return matchesTarget || matchesUploadPrefix;
  });
}

// Rebuilds the single authoritative Track A release table from merged records
// (zero duplication between summary and per-builder sections).
export function buildUnifiedTrackAReleaseBody({
  records = [],
  assets = [],
  repo = DEFAULT_REPO,
  tag = TRACK_A_TAG,
  certSha256 = '',
} = {}) {
  const ghRepo = repo || DEFAULT_REPO;
  const microgUrl = microgDirectDownloadUrl({ repo: ghRepo, trackAAssets: assets });
  const byId = new Map();

  for (const r of records) {
    const id = normalizeAppId(r?.id);
    if (id) byId.set(id, { ...r, id });
  }

  // Ensure every live release asset appears even if metadata was missing.
  for (const asset of assets) {
    const parsed = findTrackAMetaByAsset(asset);
    if (!parsed) continue;
    const existing = byId.get(parsed.id);
    if (existing) {
      byId.set(parsed.id, {
        ...existing,
        artifact: asset,
        version: existing.version && existing.version !== 'unknown' ? existing.version : parsed.version,
      });
    } else {
      byId.set(parsed.id, {
        id: parsed.id,
        label: parsed.label,
        packageName: parsed.packageName,
        version: parsed.version,
        patchesRepo: parsed.patchesRepo,
        patchesTag: 'stable',
        patchesUrl: `https://github.com/${parsed.patchesRepo}/releases`,
        patchNote: parsed.id === 'microg-re' ? 'Official prebuilt APK' : '',
        artifact: asset,
        description: parsed.description,
        microgRequired: parsed.microgRequired,
        ok: true,
      });
    }
  }

  const ordered = [...byId.values()].sort((a, b) => {
    const ai = TRACK_A_ORDER[a.id] ?? 99;
    const bi = TRACK_A_ORDER[b.id] ?? 99;
    if (ai !== bi) return ai - bi;
    return String(a.label || a.id).localeCompare(String(b.label || b.id));
  });

  const rows = ordered.map((item) => {
    const meta = TRACK_A_BY_ID[item.id];
    const ok = item.ok !== false;
    const downloadUrl = ok && item.artifact && item.artifact !== 'N/A'
      ? `https://github.com/${ghRepo}/releases/download/${tag}/${encodeURIComponent(item.artifact)}`
      : '';
    return formatAppRowHtml({
      id: item.id,
      label: item.label || meta?.label || item.id,
      packageName: item.packageName || meta?.packageName || '',
      version: item.version || '—',
      patchesRepo: item.patchesRepo || meta?.patchesRepo || '',
      patchesTag: item.patchesTag || 'stable',
      patchesUrl: item.patchesUrl || '',
      appliedCount: item.appliedCount,
      failedCount: item.failedCount,
      patchNote: item.patchNote || '',
      builtAt: item.builtAt || '',
      downloadUrl,
      description: item.description || meta?.description || '',
      microgRequired: typeof item.microgRequired === 'boolean' ? item.microgRequired : Boolean(meta?.microgRequired),
      microgUrl,
      repo: ghRepo,
      iconSize: 36,
    });
  });

  const lines = [
    '# MorfMotion — Stable Favourites',
    '',
    `\`arm64-v8a\` · **Non-Root** · **Stable Recommended Only** · **Private-Key Signed** · [Live Search](${CATALOG_SITE_URL}) · [Community Builds](https://github.com/${ghRepo}/releases/tag/${TRACK_B_TAG})`,
    '',
    `> **Setup:** Install **[MicroG-RE](${microgUrl})** first for Google and Truecaller sign-in. Download links below point directly to verified APKs in this release.`,
    '',
    ...RELEASE_TABLE_HEADER,
    ...rows,
    '',
  ];

  const checksums = ordered.filter((r) => r.artifact && r.sha256);
  if (checksums.length || certSha256) {
    lines.push('<details><summary>🔐 Checksums &amp; Signing Certificate (SHA-256)</summary>', '');
    if (certSha256) {
      lines.push(`**Signing Certificate (patched APKs):** \`${certSha256}\``, '');
    }
    if (checksums.length) {
      lines.push('| Artifact | Size | SHA-256 |', '| :--- | ---: | :--- |');
      for (const c of [...checksums].sort((a, b) => a.artifact.localeCompare(b.artifact))) {
        lines.push(`| \`${c.artifact}\` | ${c.sizeMb || '—'} | \`${c.sha256}\` |`);
      }
      lines.push('');
    }
    lines.push('</details>', '');
  }

  lines.push(encodeRecordsComment(ordered), '');
  return lines.join('\n').trim();
}

export function extractLegacyTrackARecords(existingBody = '', assets = []) {
  const embedded = decodeRecordsComment(existingBody);
  if (embedded?.length) return embedded;

  const byId = new Map();
  for (const asset of assets) {
    const parsed = findTrackAMetaByAsset(asset);
    if (!parsed) continue;
    byId.set(parsed.id, {
      id: parsed.id,
      label: parsed.label,
      packageName: parsed.packageName,
      version: parsed.version,
      patchesRepo: parsed.patchesRepo,
      patchesTag: 'stable',
      patchesUrl: `https://github.com/${parsed.patchesRepo}/releases`,
      patchNote: parsed.id === 'microg-re' ? 'Official prebuilt APK' : '',
      artifact: asset,
      description: parsed.description,
      microgRequired: parsed.microgRequired,
      ok: true,
    });
  }

  for (const line of String(existingBody || '').split('\n')) {
    if (!line.startsWith('|')) continue;
    for (const [id, rec] of byId.entries()) {
      if (!line.includes(`/${encodeURIComponent(rec.artifact)}`) && !line.includes(`/${rec.artifact}`)) continue;
      const patchM = line.match(/\[([^\]`]+)\s+`([^`]+)`\]\((https?:[^)]+)\)/);
      if (patchM) {
        rec.patchesRepo = patchM[1].trim();
        rec.patchesTag = patchM[2].trim();
        rec.patchesUrl = patchM[3].trim();
      }
      const usageM = line.match(/✅\s*(\d+)\s*\/\s*❌\s*(\d+)/);
      if (usageM) {
        rec.appliedCount = Number(usageM[1]);
        rec.failedCount = Number(usageM[2]);
      }
      const builtM = line.match(/Built\s+(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/);
      if (builtM) {
        const parsedDate = Date.parse(`${builtM[1]} UTC`);
        if (!Number.isNaN(parsedDate)) rec.builtAt = new Date(parsedDate).toISOString();
      }
      byId.set(id, rec);
    }
  }

  for (const line of String(existingBody || '').split('\n')) {
    const m = line.match(/^\|\s*`([^`]+\.apk)`\s*\|\s*([^|]+?)\s*\|\s*`([0-9a-f]{64})`\s*\|$/i);
    if (m) {
      const parsed = findTrackAMetaByAsset(m[1]);
      if (parsed && byId.has(parsed.id)) {
        byId.get(parsed.id).sizeMb = m[2].trim();
        byId.get(parsed.id).sha256 = m[3].toLowerCase();
      }
      continue;
    }
    const microgM = line.match(/^`([0-9a-f]{64})`\s*—\s*`(microg[^`]+\.apk)`/i);
    if (microgM && byId.has('microg-re')) {
      byId.get('microg-re').sha256 = microgM[1].toLowerCase();
    }
  }

  return [...byId.values()];
}

export function mergeTrackARecords(existingRecords = [], incomingRecords = []) {
  const byId = new Map();
  for (const r of existingRecords || []) {
    const id = normalizeAppId(r?.id);
    if (id) byId.set(id, { ...r, id });
  }
  for (const r of incomingRecords || []) {
    const id = normalizeAppId(r?.id);
    if (id) byId.set(id, { ...r, id });
  }
  return [...byId.values()];
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.tag) throw new Error('--tag is required');
  if (!opts.notesFile || !existsSync(opts.notesFile)) {
    throw new Error(`--notes-file does not exist: ${opts.notesFile}`);
  }
  const files = opts.files.filter((f) => f && existsSync(f));
  if (files.length === 0) {
    throw new Error('No existing release files provided via --files');
  }

  const repoArgs = opts.repo ? ['--repo', opts.repo] : [];
  const incomingNotes = readFileSync(opts.notesFile, 'utf8');
  const incomingRecords = decodeRecordsComment(incomingNotes) || [];

  const viewJson = gh(['release', 'view', opts.tag, ...repoArgs, '--json', 'body,assets'], {
    allowFailure: true,
  });

  if (viewJson !== null) {
    const existing = JSON.parse(viewJson);
    const existingBody = existing.body || '';
    const existingAssets = (existing.assets || []).map((a) => a.name).filter(Boolean);

    const isDedicated = opts.tag.endsWith('-release') && opts.tag !== TRACK_A_TAG;
    const isCombined = opts.tag === TRACK_A_TAG;
    const hasOtherSections = /##[ \t]+(?:Morphe Build Summary|De-Vanced|Heval|MightyMich|MicroG-RE)/i.test(existingBody)
      || Boolean(decodeRecordsComment(existingBody));
    const isStandalone = isDedicated || (!isCombined && !hasOtherSections);

    const toDelete = selectAssetsToDelete({
      existingAssets,
      isStandalone,
      targetsRaw: opts.targets,
      files,
      assetPattern: opts.assetPattern,
    });
    const assetsAfterPublish = [
      ...existingAssets.filter((a) => !toDelete.includes(a)),
      ...files.map((f) => basename(f)).filter((f) => !existingAssets.includes(f)),
    ];

    let combinedNotes;
    if (isStandalone) {
      combinedNotes = incomingNotes.trim();
    } else {
      const preservedCert = existingBody.match(/Signing Cert(?:ificate)?[^`]*`([0-9A-Fa-f:]{95})`/)
        || existingBody.match(/([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){31})/);
      const certSha256 = process.env.KEYSTORE_CERT_SHA256 || (preservedCert ? preservedCert[1] : '');
      const existingRecords = extractLegacyTrackARecords(existingBody, existingAssets);
      const mergedRecords = mergeTrackARecords(existingRecords, incomingRecords);
      combinedNotes = buildUnifiedTrackAReleaseBody({
        records: mergedRecords,
        assets: assetsAfterPublish,
        repo: opts.repo || DEFAULT_REPO,
        tag: opts.tag,
        certSha256,
      });
    }

    const tempNotesFile = `.release-notes-merged-${process.pid}.md`;
    writeFileSync(tempNotesFile, `${combinedNotes}\n`);

    try {
      console.log(`Uploading ${files.length} asset(s) to "${opts.tag}"...`);
      gh(['release', 'upload', opts.tag, ...repoArgs, ...files, '--clobber']);

      console.log(`Updating existing release "${opts.tag}"...`);
      const editArgs = ['release', 'edit', opts.tag, ...repoArgs, '--notes-file', tempNotesFile];
      if (opts.title) editArgs.push('--title', opts.title);
      gh(editArgs);

      if (toDelete.length) {
        console.log(`Removing ${toDelete.length} stale asset(s) from "${opts.tag}"...`);
        for (const asset of toDelete) {
          console.log(`  - Deleting ${asset}`);
          gh(['release', 'delete-asset', opts.tag, ...repoArgs, asset, '--yes'], { allowFailure: true });
        }
      } else {
        console.log(`No stale assets to remove from "${opts.tag}".`);
      }
    } finally {
      try {
        unlinkSync(tempNotesFile);
      } catch {}
    }
  } else {
    console.log(`Creating new release "${opts.tag}"...`);
    let notesFile = opts.notesFile;
    let tempNotesFile = null;
    if (opts.tag === TRACK_A_TAG) {
      tempNotesFile = `.release-notes-merged-${process.pid}.md`;
      const body = buildUnifiedTrackAReleaseBody({
        records: incomingRecords,
        assets: files.map((f) => basename(f)),
        repo: opts.repo || DEFAULT_REPO,
        tag: opts.tag,
        certSha256: process.env.KEYSTORE_CERT_SHA256 || '',
      });
      writeFileSync(tempNotesFile, `${body}\n`);
      notesFile = tempNotesFile;
    }
    try {
      const createArgs = [
        'release',
        'create',
        opts.tag,
        ...repoArgs,
        ...files,
        '--notes-file',
        notesFile,
      ];
      if (opts.title) createArgs.push('--title', opts.title);
      if (opts.prerelease) createArgs.push('--prerelease');
      gh(createArgs);
    } finally {
      if (tempNotesFile) {
        try {
          unlinkSync(tempNotesFile);
        } catch {}
      }
    }
  }

  console.log(`Release "${opts.tag}" published successfully.`);
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  main();
}
