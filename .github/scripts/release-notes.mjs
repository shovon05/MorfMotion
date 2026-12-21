import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  CATALOG_SITE_URL,
  DEFAULT_REPO,
  RELEASE_TABLE_HEADER,
  TRACK_A_BY_ID,
  encodeRecordsComment,
  fmtUtcDate,
  formatAppRowHtml,
  microgDirectDownloadUrl,
  normalizeAppId,
} from './catalog-meta.mjs';

function parseArgs(argv) {
  const opts = {
    heading: 'Morphe Build Summary',
    repo: 'MorpheApp/morphe-patches',
    patchesMeta: '.cache/tools/patches.json',
    cliMeta: '.cache/tools/morphe-cli.json',
    patchesVersion: process.env.PATCHES_VERSION || 'stable',
    cliVersion: process.env.MORPHE_CLI_VERSION || 'latest',
    tag: process.env.RELEASE_TAG || 'auto-release',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--heading' && argv[i + 1]) opts.heading = argv[++i];
    else if (arg === '--repo' && argv[i + 1]) opts.repo = argv[++i];
    else if (arg === '--patches-meta' && argv[i + 1]) opts.patchesMeta = argv[++i];
    else if (arg === '--cli-meta' && argv[i + 1]) opts.cliMeta = argv[++i];
    else if (arg === '--patches-version' && argv[i + 1]) opts.patchesVersion = argv[++i];
    else if (arg === '--cli-version' && argv[i + 1]) opts.cliVersion = argv[++i];
    else if (arg === '--tag' && argv[i + 1]) opts.tag = argv[++i];
  }
  return opts;
}

function readJsonSafe(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function metaMatchesRepo(meta, repo) {
  if (!meta || !repo) return false;
  if (meta.repo && String(meta.repo).toLowerCase() === String(repo).toLowerCase()) return true;
  if (meta.url && String(meta.url).toLowerCase().includes(`/${String(repo).toLowerCase()}/`)) return true;
  return false;
}

function fileStats(filePath) {
  if (!filePath || !existsSync(filePath)) return null;
  try {
    const sizeBytes = statSync(filePath).size;
    const sizeMb = `${(sizeBytes / 1048576).toFixed(1)} MB`;
    const sha256 = createHash('sha256').update(readFileSync(filePath)).digest('hex');
    return { sizeMb, sha256 };
  } catch {
    return null;
  }
}

function patchNames(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => (typeof item === 'string' ? item : item?.name || item?.patch || ''))
    .filter(Boolean);
}

const opts = parseArgs(process.argv.slice(2));
const rawPatchesMeta = readJsonSafe(opts.patchesMeta);
const patchesMeta = metaMatchesRepo(rawPatchesMeta, opts.repo) ? rawPatchesMeta : null;
const cliMeta = readJsonSafe(opts.cliMeta);

const patchesTag = patchesMeta?.tag || opts.patchesVersion || 'stable';
const patchesUrl =
  patchesMeta?.url ||
  (patchesTag && !['latest', 'stable'].includes(patchesTag.toLowerCase())
    ? `https://github.com/${opts.repo}/releases/tag/${encodeURIComponent(patchesTag)}`
    : `https://github.com/${opts.repo}/releases`);
const cliVersion = cliMeta?.tag || opts.cliVersion || 'latest';
const ghRepo = process.env.GITHUB_REPOSITORY || DEFAULT_REPO;
const microgUrl = microgDirectDownloadUrl({ repo: ghRepo });

const records = [];
const rows = [];

if (existsSync('output')) {
  const resultFiles = readdirSync('output')
    .filter((f) => f.endsWith('-result.json'))
    .sort();

  for (const file of resultFiles) {
    const res = readJsonSafe(join('output', file));
    if (!res) continue;

    const succeeded = patchNames(res.appliedPatches).length;
    const failed = patchNames(res.failedPatches).length;
    const ok = res.success !== false && succeeded > 0;
    const iconId = normalizeAppId(res.baseApp || res.app || 'app');
    const meta = TRACK_A_BY_ID[iconId];
    const appName = meta?.label || String(res.label || res.app || 'Unknown').replace(/\s*\(arm64-v8a\)\s*$/i, '');
    const artifact = res.artifactName || (res.output ? basename(res.output) : 'N/A');
    const artifactPath = res.output && existsSync(res.output)
      ? res.output
      : artifact !== 'N/A'
        ? join('output', artifact)
        : '';
    const stats = ok ? fileStats(artifactPath) : null;
    const pkg = res.packageName || meta?.packageName || '';
    const version = res.packageVersion || 'unknown';
    const desc = meta?.description || 'Patched non-root Android app.';
    const builtAt = res.builtAt || new Date().toISOString();
    const microgRequired = Boolean(meta?.microgRequired);
    const downloadUrl = ok && artifact !== 'N/A'
      ? `https://github.com/${ghRepo}/releases/download/${opts.tag}/${encodeURIComponent(artifact)}`
      : '';
    const statusSuffix = ok ? '' : ` *(Build failed: ${res.error ? String(res.error).split(/\r?\n/)[0] : 'error'})*`;

    records.push({
      id: iconId,
      label: appName,
      packageName: pkg,
      version,
      patchesRepo: opts.repo,
      patchesTag,
      patchesUrl,
      appliedCount: succeeded,
      failedCount: failed,
      patchNote: '',
      builtAt,
      artifact,
      sizeMb: stats?.sizeMb || '',
      sha256: stats?.sha256 || '',
      description: desc,
      microgRequired,
      ok,
    });

    rows.push({
      appName,
      line: formatAppRowHtml({
        id: iconId,
        label: appName,
        packageName: pkg,
        version,
        patchesRepo: opts.repo,
        patchesTag,
        patchesUrl,
        appliedCount: succeeded,
        failedCount: failed,
        builtAt,
        downloadUrl,
        description: desc,
        microgRequired,
        microgUrl,
        repo: ghRepo,
        statusSuffix,
      }),
    });
  }
}

rows.sort((a, b) => a.appName.localeCompare(b.appName));

const lines = [
  `## ${opts.heading}`,
  '',
  `- **Patches**: [${opts.repo} \`${patchesTag}\`](${patchesUrl}) · **CLI**: \`${cliVersion}\` · **Built**: ${fmtUtcDate(new Date().toISOString())} · [Live Searchable Catalog](${CATALOG_SITE_URL})`,
  '',
];

if (rows.length) {
  lines.push(...RELEASE_TABLE_HEADER, ...rows.map((r) => r.line), '');
} else {
  lines.push('_No artifacts were built._', '');
}

const checksums = records.filter((r) => r.ok && r.sha256);
if (checksums.length) {
  lines.push('<details><summary>🔐 SHA-256 Checksums</summary>', '');
  lines.push('| Artifact | Size | SHA-256 |', '| :--- | ---: | :--- |');
  for (const entry of checksums.sort((a, b) => a.artifact.localeCompare(b.artifact))) {
    lines.push(`| \`${entry.artifact}\` | ${entry.sizeMb} | \`${entry.sha256}\` |`);
  }
  lines.push('', '</details>', '');
}

if (records.length) {
  lines.push(encodeRecordsComment(records), '');
}

process.stdout.write(lines.join('\n'));
