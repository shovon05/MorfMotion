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
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  return `${existing}\n\n---\n\n${incoming}`.trim();
}

function targetAssetMatcher(prefix) {
  const safePrefix = escapeRegExp(prefix);
  return new RegExp(
    `^${safePrefix}(?:[-_.]v?\\d|[-_.](?:patched|root|module|arm64|armeabi|x86)|\\.(?:apk|zip)$|$)`,
    'i',
  );
}

export function selectAssetsToDelete({ existingAssets, isStandalone, targetsRaw, files, assetPattern }) {
  if (isStandalone) return existingAssets;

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
    if (pattern && pattern.test(name)) return true;

    const matchesTarget = targetMatchers.some((re) => re.test(name));
    const matchesUploadPrefix = uploadMatchers.some((re) => re.test(name));
    return matchesTarget || matchesUploadPrefix;
  });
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

    const combinedNotes = isStandalone
      ? incomingNotes.trim()
      : mergeSection(existingBody, opts.section, incomingNotes);

    const tempNotesFile = `.release-notes-merged-${process.pid}.md`;
    writeFileSync(tempNotesFile, `${combinedNotes}\n`);

    try {
      console.log(`Updating existing release "${opts.tag}"...`);
      const editArgs = ['release', 'edit', opts.tag, ...repoArgs, '--notes-file', tempNotesFile];
      if (opts.title) editArgs.push('--title', opts.title);
      gh(editArgs);

      const toDelete = selectAssetsToDelete({
        existingAssets,
        isStandalone,
        targetsRaw: opts.targets,
        files,
        assetPattern: opts.assetPattern,
      });

      if (toDelete.length) {
        console.log(`Removing ${toDelete.length} stale asset(s) from "${opts.tag}"...`);
        for (const asset of toDelete) {
          console.log(`  - Deleting ${asset}`);
          gh(['release', 'delete-asset', opts.tag, ...repoArgs, asset, '--yes'], { allowFailure: true });
        }
      } else {
        console.log(`No stale assets to remove from "${opts.tag}".`);
      }

      console.log(`Uploading ${files.length} asset(s) to "${opts.tag}"...`);
      gh(['release', 'upload', opts.tag, ...repoArgs, ...files, '--clobber']);
    } finally {
      try {
        unlinkSync(tempNotesFile);
      } catch {}
    }
  } else {
    console.log(`Creating new release "${opts.tag}"...`);
    const createArgs = [
      'release',
      'create',
      opts.tag,
      ...repoArgs,
      ...files,
      '--notes-file',
      opts.notesFile,
    ];
    if (opts.title) createArgs.push('--title', opts.title);
    if (opts.prerelease) createArgs.push('--prerelease');
    gh(createArgs);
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
