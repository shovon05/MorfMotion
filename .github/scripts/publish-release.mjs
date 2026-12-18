import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  // Assets being uploaded right now are never stale (upload uses --clobber,
  // and deletion runs after upload, so this also avoids a missing-APK window).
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

export const SUMMARY_HEADING = '📋 All Apps — Latest Builds';

// Known production assets, longest prefix first (youtube-music before youtube).
const ASSET_APPS = [
  { prefix: 'youtube-music_', label: 'YouTube Music', pkg: 'com.google.android.apps.youtube.music', icon: 'youtube-music', section: 'Morphe Build Summary' },
  { prefix: 'youtube_', label: 'YouTube', pkg: 'com.google.android.youtube', icon: 'youtube', section: 'Morphe Build Summary' },
  { prefix: 'reddit_', label: 'Reddit', pkg: 'com.reddit.frontpage', icon: 'reddit', section: 'Morphe Build Summary' },
  { prefix: 'google-photos_', label: 'Google Photos', pkg: 'com.google.android.apps.photos', icon: 'google-photos', section: 'De-Vanced Patched Release' },
  { prefix: 'truecaller_', label: 'Truecaller', pkg: 'com.truecaller', icon: 'truecaller', section: 'Heval Truecaller Patched Release' },
  { prefix: 'inshot_', label: 'InShot', pkg: 'com.camerasideas.instashot', icon: 'inshot', section: 'MightyMichs InShot Patched Release' },
  { prefix: 'microg-re_', label: 'MicroG-RE', pkg: 'app.revanced.android.gms', icon: 'microg-re', section: 'MicroG-RE Companion APK' },
  { prefix: 'microg-', label: 'MicroG-RE', pkg: 'app.revanced.android.gms', icon: 'microg-re', section: 'MicroG-RE Companion APK' },
];

function slugifyHeading(heading) {
  return heading.toLowerCase().replace(/[^a-z0-9 _-]/g, '').trim().replace(/\s+/g, '-');
}

function parseAsset(asset) {
  const lower = asset.toLowerCase();
  for (const app of ASSET_APPS) {
    const altPrefix = app.prefix.endsWith('_') ? `${app.prefix.slice(0, -1)}-` : app.prefix;
    const matched = lower.startsWith(app.prefix) ? app.prefix : (lower.startsWith(altPrefix) ? altPrefix : null);
    if (matched) {
      const version = asset.slice(matched.length).replace(/\.apk$/i, '').replace(/-(patched|icon-arm64-v8a|arm64-v8a)$/i, '');
      return { ...app, asset, version: version || 'unknown' };
    }
  }
  const generic = asset.replace(/\.apk$/i, '');
  return {
    label: generic.split(/[-_]/)[0].replace(/\b\w/g, (c) => c.toUpperCase()) || generic,
    pkg: '—',
    icon: null,
    section: null,
    asset,
    version: '—',
  };
}

export function buildSummaryIndex({ assets = [], repo = '', tag = 'auto-release', certSha256 = '' } = {}) {
  const ghRepo = repo || process.env.GITHUB_REPOSITORY || 'shovon05/MorfMotion';
  const byLabel = new Map();
  for (const asset of assets) {
    const parsed = parseAsset(asset);
    if (!byLabel.has(parsed.label)) byLabel.set(parsed.label, parsed);
  }
  const rows = [...byLabel.values()]
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((entry) => {
      const iconHtml = entry.icon
        ? `<img src="https://cdn.jsdelivr.net/gh/${ghRepo}@main/assets/icons/${entry.icon}.png" width="32" height="32" alt="${entry.label}" />`
        : '📱';
      const pkgCell = entry.pkg && entry.pkg !== '—' ? `<br><code>${entry.pkg}</code>` : '';
      const downloadUrl = `https://github.com/${ghRepo}/releases/download/${tag}/${encodeURIComponent(entry.asset)}`;
      const details = entry.section ? `[Details ↓](#${slugifyHeading(entry.section)})` : '—';
      const microgPart = ['youtube', 'youtube-music', 'google-photos', 'truecaller'].includes(entry.icon)
        ? '<br><sub><a href="https://github.com/MorpheApp/MicroG-RE/releases/latest">Requires microG – Download here</a></sub>'
        : '';
      return `| <a href="${downloadUrl}">${iconHtml}</a><br><a href="${downloadUrl}"><strong>${entry.label}</strong></a>${pkgCell}${microgPart} | \`${entry.version}\` | ${details} |`;
    });
  return [
    `## ${SUMMARY_HEADING}`,
    '',
    '`arm64-v8a` · **Non-Root** · **Stable Recommended Only** · **Private-Key Signed**',
    '',
    '> **First-time setup:** Install **MicroG-RE** below before signing in to YouTube, YouTube Music, Google Photos, or Truecaller. Click any app name or icon to download its APK.',
    '',
    '| App | Version | Patch Section |',
    '| :--- | :--- | :--- |',
    ...rows,
    ...(certSha256 ? [
      '',
      '<details><summary>🔐 Release Signing Certificate (SHA-256) — identical across all patched APKs</summary>',
      '',
      `\`${certSha256}\``,
      '',
      '</details>',
      '',
    ] : []),
  ].join('\n');
}

export function upsertSummaryIndex(body, summary) {
  const escaped = escapeRegExp(SUMMARY_HEADING);
  const pattern = new RegExp(`(?:^|\\n)##[ \\t]+${escaped}[\\s\\S]*?(?=\\n---|\\n##[ \\t]+|$)`, 'i');
  if (pattern.test(body)) {
    return body
      .replace(pattern, (match) => (match.startsWith('\n') ? `\n${summary}` : summary))
      .replace(/<\/details>\n(?=(?:---|##[ \t]))/g, '</details>\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return `${summary}\n\n---\n\n${body}`
    .replace(/<\/details>\n(?=(?:---|##[ \t]))/g, '</details>\n\n')
    .trim();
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

  const viewJson = gh(['release', 'view', opts.tag, ...repoArgs, '--json', 'body,assets'], {
    allowFailure: true,
  });

  if (viewJson !== null) {
    const existing = JSON.parse(viewJson);
    const existingBody = existing.body || '';
    const existingAssets = (existing.assets || []).map((a) => a.name).filter(Boolean);

    const isDedicated = opts.tag.endsWith('-release') && opts.tag !== 'auto-release';
    const isCombined = opts.tag === 'auto-release';
    const hasOtherSections = /##[ \t]+(?:Morphe Build Summary|De-Vanced|Heval|MightyMich|MicroG-RE)/i.test(existingBody);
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

    let combinedNotes = isStandalone
      ? incomingNotes.trim()
      : mergeSection(existingBody, opts.section, incomingNotes);
    if (!isStandalone) {
      // Certificate shown once in the summary: from this job's env, or
      // preserved from the existing body (MicroG job has no keystore env).
      const preservedCert = existingBody.match(/Signing Cert \(SHA-256\)[^<]*`?([0-9A-Fa-f:]{95})`?/)
        || existingBody.match(/([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){31})/);
      const certSha256 = process.env.KEYSTORE_CERT_SHA256 || (preservedCert ? preservedCert[1] : '');
      combinedNotes = upsertSummaryIndex(
        combinedNotes,
        buildSummaryIndex({ assets: assetsAfterPublish, repo: opts.repo, tag: opts.tag, certSha256 }),
      );
    }

    const tempNotesFile = `.release-notes-merged-${process.pid}.md`;
    writeFileSync(tempNotesFile, `${combinedNotes}\n`);

    try {
      // Upload first (clobbering same-name assets), then update the release
      // body, then prune stale assets so download links never 404 mid-upload.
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
    if (opts.tag === 'auto-release') {
      tempNotesFile = `.release-notes-merged-${process.pid}.md`;
      const summary = buildSummaryIndex({ assets: files.map((f) => basename(f)), repo: opts.repo, tag: opts.tag, certSha256: process.env.KEYSTORE_CERT_SHA256 || '' });
      writeFileSync(tempNotesFile, `${summary}\n\n---\n\n${readFileSync(opts.notesFile, 'utf8').trim()}\n`);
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
