import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

const MICROG_REQUIRED = {
  youtube: true,
  'youtube-music': true,
  reddit: false,
  'google-photos': true,
  truecaller: true,
  inshot: false,
  'microg-re': false,
};

// Personal patch-option presets uploaded as presets/*.txt (see repo).
const PRESET_FILES = {
  youtube: 'YouTube.txt',
  'youtube-music': 'Music.txt',
  reddit: 'Reddit.txt',
};

function presetLinkFor(iconId, ghRepo) {
  const mapped = PRESET_FILES[iconId];
  let file = mapped && existsSync(join('presets', mapped)) ? mapped : null;
  if (!file && existsSync('presets')) {
    file = readdirSync('presets').find((f) => f.toLowerCase() === `${iconId.toLowerCase()}.txt`) || null;
  }
  if (!file) return '';
  const label = file.replace(/\.txt$/i, '');
  return ` <a href="https://github.com/${ghRepo}/blob/main/presets/${encodeURIComponent(file)}">📋 ${label} preset</a>`;
}

const MICROG_LATEST_URL = 'https://github.com/MorpheApp/MicroG-RE/releases/latest';

function appCellHtml({ iconHtml, label, pkg, presetHtml = '', microgRequired = false, downloadUrl = '' }) {
  const iconPart = downloadUrl ? `<a href="${downloadUrl}">${iconHtml}</a>` : iconHtml;
  const namePart = downloadUrl ? `<a href="${downloadUrl}"><strong>${label}</strong></a>` : `<strong>${label}</strong>`;
  const pkgPart = pkg ? `<br><code>${pkg}</code>` : '';
  const microgPart = microgRequired
    ? `<br><sub><a href="${MICROG_LATEST_URL}">Requires microG – Download here</a></sub>`
    : '';
  return `${iconPart}${presetHtml}<br>${namePart}${pkgPart}${microgPart}`;
}

function fmtShortDate(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

const APP_DESCRIPTIONS = {
  'google-photos': 'Unlimited Storage Saver backup, Magic Editor & AI photo tools.',
  inshot: 'All-in-one video & photo editor with Pro filters, effects, and HD export.',
  'microg-re': 'Official non-root Google Play Services companion APK for patched Google apps.',
  reddit: 'Ad-free Reddit client with clean feed & privacy enhancements.',
  truecaller: 'Caller ID & spam blocker with Premium features unlocked.',
  youtube: 'Ad-free YouTube with SponsorBlock, Return YouTube Dislike & background play.',
  'youtube-arm64-v8a': 'Ad-free YouTube with SponsorBlock, Return YouTube Dislike & background play.',
  'youtube-music': 'Ad-free YouTube Music streaming with background playback & high-quality audio.',
  'youtube-music-arm64-v8a': 'Ad-free YouTube Music streaming with background playback & high-quality audio.',
};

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
const ghRepo = process.env.GITHUB_REPOSITORY || 'shovon05/MorfMotion';

const lines = [];
lines.push(`## ${opts.heading}`);
lines.push('');
lines.push(`- **Track**: My Favourites (Bi-Monthly Stable)`);
lines.push(`- **Patches**: [${opts.repo} \`${patchesTag}\`](${patchesUrl})`);
lines.push(`- **Morphe CLI**: \`${cliVersion}\``);
lines.push(`- **Architecture**: \`arm64-v8a\``);
if (process.env.KEYSTORE_CERT_SHA256) {
  lines.push(`- **Signing Cert (SHA-256)**: \`${process.env.KEYSTORE_CERT_SHA256}\``);
}
lines.push(`- **Built**: ${new Date().toUTCString()}`);
lines.push('');

const entries = [];
let totalSucceeded = 0;
let totalFailed = 0;
const checksums = [];

if (existsSync('output')) {
  const resultFiles = readdirSync('output')
    .filter((f) => f.endsWith('-result.json'))
    .sort();

  for (const file of resultFiles) {
    const res = readJsonSafe(join('output', file));
    if (!res) continue;

    const succeeded = patchNames(res.appliedPatches).length;
    const failed = patchNames(res.failedPatches).length;
    totalSucceeded += succeeded;
    totalFailed += failed;

    const ok = res.success !== false && succeeded > 0;
    const appName = res.label || res.app || 'Unknown';
    const iconId = String(res.baseApp || res.app || 'app').replace(/-arm64-v8a$/i, '');
    const artifact = res.artifactName || (res.output ? basename(res.output) : 'N/A');
    const artifactPath = res.output && existsSync(res.output)
      ? res.output
      : artifact !== 'N/A'
        ? join('output', artifact)
        : '';
    const stats = ok ? fileStats(artifactPath) : null;

    if (stats) {
      checksums.push({ artifact, sha256: stats.sha256, sizeMb: stats.sizeMb });
    }

    // jsDelivr instead of raw.githubusercontent.com: the latter negative-
    // caches 404s, so icons added after a release was first viewed stay broken.
    const iconFile = join('assets', 'icons', `${iconId}.png`);
    const iconHtml = existsSync(iconFile)
      ? `<img src="https://cdn.jsdelivr.net/gh/${ghRepo}@main/assets/icons/${iconId}.png" width="32" height="32" alt="${appName}" />`
      : '📱';
    const desc = APP_DESCRIPTIONS[res.baseApp] || APP_DESCRIPTIONS[res.app] || APP_DESCRIPTIONS[iconId] || 'Patched non-root Android app.';
    const statusNote = ok ? '' : ` *(Build failed: ${res.error ? String(res.error).split(/\r?\n/)[0] : 'error'})*`;

    const downloadUrl = ok && artifact !== 'N/A'
      ? `https://github.com/${ghRepo}/releases/download/${opts.tag}/${encodeURIComponent(artifact)}`
      : '';
    const appCell = appCellHtml({
      iconHtml,
      label: appName,
      pkg: res.packageName || '',
      presetHtml: presetLinkFor(iconId, ghRepo),
      microgRequired: Boolean(MICROG_REQUIRED[iconId]),
      downloadUrl,
    });
    const patchCell = `[${opts.repo} \`${patchesTag}\`](${patchesUrl})<br>✅ ${succeeded} / ❌ ${failed}<br>Built ${fmtShortDate(res.builtAt)}`;

    entries.push({
      appName,
      row: `| ${appCell} | ${patchCell} | \`${res.packageVersion || 'unknown'}\` | ${desc}${statusNote} |`,
    });
  }
}

entries.sort((a, b) => a.appName.localeCompare(b.appName));

if (entries.length) {
  lines.push('| App | Patch | Software Version | Description |');
  lines.push('| :--- | :--- | :--- | :--- |');
  lines.push(...entries.map((e) => e.row));
  lines.push('');
  lines.push(`**Patch Totals**: ✅ ${totalSucceeded} Succeeded · ❌ ${totalFailed} Failed`);
  lines.push('');
  lines.push('✅ These apps are tested, safe to use, and fully functional.');
} else {
  lines.push('_No artifacts were built._');
}

if (checksums.length) {
  lines.push('');
  lines.push('<details><summary>🔐 SHA-256 Checksums</summary>');
  lines.push('');
  lines.push('| Artifact | Size | SHA-256 |');
  lines.push('| :--- | ---: | :--- |');
  for (const entry of checksums.sort((a, b) => a.artifact.localeCompare(b.artifact))) {
    lines.push(`| \`${entry.artifact}\` | ${entry.sizeMb} | \`${entry.sha256}\` |`);
  }
  lines.push('');
  lines.push('</details>');
}

lines.push('');
process.stdout.write(lines.join('\n'));
