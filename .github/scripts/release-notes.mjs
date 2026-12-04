import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

function parseArgs(argv) {
  const opts = {
    heading: 'Morphe Build Summary',
    repo: 'MorpheApp/morphe-patches',
    patchesMeta: '.cache/tools/patches.json',
    cliMeta: '.cache/tools/morphe-cli.json',
    patchesVersion: process.env.PATCHES_VERSION || 'latest',
    cliVersion: process.env.MORPHE_CLI_VERSION || 'latest',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--heading' && argv[i + 1]) opts.heading = argv[++i];
    else if (arg === '--repo' && argv[i + 1]) opts.repo = argv[++i];
    else if (arg === '--patches-meta' && argv[i + 1]) opts.patchesMeta = argv[++i];
    else if (arg === '--cli-meta' && argv[i + 1]) opts.cliMeta = argv[++i];
    else if (arg === '--patches-version' && argv[i + 1]) opts.patchesVersion = argv[++i];
    else if (arg === '--cli-version' && argv[i + 1]) opts.cliVersion = argv[++i];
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

const patchesTag = patchesMeta?.tag || opts.patchesVersion || 'latest';
const patchesUrl =
  patchesMeta?.url ||
  (patchesTag && !['latest', 'stable'].includes(patchesTag.toLowerCase())
    ? `https://github.com/${opts.repo}/releases/tag/${encodeURIComponent(patchesTag)}`
    : `https://github.com/${opts.repo}/releases`);
const cliVersion = cliMeta?.tag || opts.cliVersion || 'latest';

const lines = [];
lines.push(`## ${opts.heading}`);
lines.push('');
lines.push(`- **Patches**: [${opts.repo} \`${patchesTag}\`](${patchesUrl})`);
lines.push(`- **Morphe CLI**: \`${cliVersion}\``);
lines.push(`- **Architecture**: \`arm64-v8a\``);
lines.push(`- **Built**: ${new Date().toUTCString()}`);
lines.push('');

const rows = [];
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
    const status = ok ? '✅ Ready' : `❌ ${res.error ? String(res.error).split(/\r?\n/)[0] : 'Failed'}`;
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

    rows.push(
      `| **${res.label || res.app}** | \`${res.packageVersion || 'unknown'}\` | Standard APK | \`${artifact}\` | ${stats?.sizeMb || '—'} | ✅ ${succeeded} / ❌ ${failed} | ${status} |`,
    );
  }
}

const rootResults = {};
if (existsSync('output/root')) {
  for (const file of readdirSync('output/root')) {
    if (!file.endsWith('-result.json')) continue;
    const res = readJsonSafe(join('output/root', file));
    if (!res) continue;
    const id = res.app || file.replace(/-result\.json$/, '');
    rootResults[id] = res;
  }
}

const rootMeta = readJsonSafe('output/root-modules/root-modules.json');
const reportedRootIds = new Set();

if (rootMeta?.targets) {
  for (const target of rootMeta.targets) {
    reportedRootIds.add(target.id);
    const res = rootResults[target.id] || null;
    const succeeded = patchNames(res?.appliedPatches).length;
    const failed = patchNames(res?.failedPatches).length;
    totalSucceeded += succeeded;
    totalFailed += failed;

    const artifact = basename(target.module);
    const stats = fileStats(target.module);
    if (stats) {
      checksums.push({ artifact, sha256: stats.sha256, sizeMb: stats.sizeMb });
    }

    const patchCell = res ? `✅ ${succeeded} / ❌ ${failed}` : '—';
    rows.push(
      `| **${target.label || target.id}** | \`${target.version || 'unknown'}\` | Root Module | \`${artifact}\` | ${stats?.sizeMb || '—'} | ${patchCell} | ✅ Ready |`,
    );
  }
}

for (const res of Object.values(rootResults)) {
  if (res.success === false && !reportedRootIds.has(res.app)) {
    rows.push(
      `| **${res.label || res.app}** | \`${res.packageVersion || 'unknown'}\` | Root Module | \`N/A\` | — | — | ❌ ${res.error ? String(res.error).split(/\r?\n/)[0] : 'Failed'} |`,
    );
  }
}

if (rows.length) {
  lines.push('| App | Version | Variant | Artifact | Size | Patches | Status |');
  lines.push('| :--- | :--- | :--- | :--- | ---: | :---: | :--- |');
  lines.push(...rows);
  lines.push('');
  lines.push(`**Patch Totals**: ✅ ${totalSucceeded} Succeeded · ❌ ${totalFailed} Failed`);
} else {
  lines.push('_No artifacts were built._');
}

if (checksums.length) {
  lines.push('');
  lines.push('<details><summary>🔐 SHA-256 Checksums</summary>');
  lines.push('');
  lines.push('| Artifact | Size | SHA-256 |');
  lines.push('| :--- | ---: | :--- |');
  for (const entry of checksums) {
    lines.push(`| \`${entry.artifact}\` | ${entry.sizeMb} | \`${entry.sha256}\` |`);
  }
  lines.push('');
  lines.push('</details>');
}

lines.push('');
process.stdout.write(lines.join('\n'));
