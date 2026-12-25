#!/usr/bin/env node
// Offline validation suite for MorfMotion scripts, configs, security hygiene, and workflows.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const results = [];
let failures = 0;

function pass(name, detail = '') {
  results.push({ ok: true, name, detail });
}

function fail(name, detail) {
  failures += 1;
  results.push({ ok: false, name, detail });
}

function walkFiles(dir, predicate) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.cache') continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...walkFiles(fullPath, predicate));
    } else if (entry.isFile() && predicate(fullPath)) {
      found.push(fullPath);
    }
  }
  return found.sort();
}

function detectPython() {
  const candidates = [process.env.PYTHON_BIN, 'python3', 'python'].filter(Boolean);
  for (const bin of candidates) {
    const res = spawnSync(bin, ['--version'], { encoding: 'utf8' });
    if (res.status === 0) return bin;
  }
  return null;
}

// 1. JavaScript syntax checks (.mjs)
const mjsFiles = [
  ...walkFiles(join(root, 'scripts'), (p) => p.endsWith('.mjs')),
  ...walkFiles(join(root, '.github/scripts'), (p) => p.endsWith('.mjs')),
];

for (const file of mjsFiles) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  const label = relative(root, file);
  if (res.status === 0) {
    pass(`js:${label}`);
  } else {
    fail(`js:${label}`, (res.stderr || res.stdout || 'Syntax check failed').trim());
  }
}

// 2. Python syntax checks (.py) without writing __pycache__ into the repo
const pyFiles = walkFiles(join(root, 'scripts'), (p) => p.endsWith('.py'));
const pythonBin = detectPython();
if (!pythonBin) {
  fail('python:runtime', 'No python3/python interpreter found on PATH');
} else {
  for (const file of pyFiles) {
    const label = relative(root, file);
    const res = spawnSync(
      pythonBin,
      [
        '-B',
        '-c',
        'import os, py_compile, sys, tempfile\n' +
          'fd, tmp = tempfile.mkstemp(suffix=".pyc")\n' +
          'os.close(fd)\n' +
          'try:\n' +
          '    py_compile.compile(sys.argv[1], cfile=tmp, doraise=True)\n' +
          'finally:\n' +
          '    if os.path.exists(tmp): os.remove(tmp)\n',
        file,
      ],
      { encoding: 'utf8' },
    );
    if (res.status === 0) {
      pass(`py:${label}`);
    } else {
      fail(`py:${label}`, (res.stderr || res.stdout || 'Compile check failed').trim());
    }
  }
}

// 3. JSON configs & patch options validation
try {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts?.build && pkg.scripts?.check && pkg.scripts?.status, 'Missing expected npm scripts');
  assert.ok(!Object.hasOwn(pkg.scripts || {}, 'root-modules'), 'Removed dead "root-modules" script must not exist');
  pass('json:package.json');
} catch (err) {
  fail('json:package.json', err.message);
}

try {
  const versions = JSON.parse(readFileSync(join(root, 'config/patch-versions.json'), 'utf8'));
  for (const key of ['morphe', 'devanced', 'heval', 'mightymich', 'microg_re']) {
    assert.equal(typeof versions[key], 'string', `Missing string key "${key}"`);
    assert.ok(versions[key].length > 0, `Empty value for "${key}"`);
  }
  pass('json:config/patch-versions.json');
} catch (err) {
  fail('json:config/patch-versions.json', err.message);
}

try {
  const signers = JSON.parse(readFileSync(join(root, 'config/apk-signers.json'), 'utf8'));
  const entries = Object.entries(signers).filter(([k]) => !k.startsWith('_'));
  assert.ok(entries.length >= 3, 'Expected at least 3 pinned developer entries in config/apk-signers.json');
  for (const [pkg, info] of entries) {
    assert.ok(pkg.includes('.'), `Invalid package name in apk-signers.json: ${pkg}`);
    assert.ok(Array.isArray(info?.sha256) && info.sha256.length > 0, `Missing sha256 array for ${pkg}`);
    for (const digest of info.sha256) {
      assert.match(digest, /^[0-9a-f]{64}$/, `Invalid lowercase 64-hex digest for ${pkg}: ${digest}`);
    }
  }
  pass('json:config/apk-signers.json', `${entries.length} packages`);
} catch (err) {
  fail('json:config/apk-signers.json', err.message);
}

const optionsFiles = walkFiles(join(root, 'config'), (p) => p.endsWith('-options.json'));
for (const file of optionsFiles) {
  const label = relative(root, file);
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    const bundles = Array.isArray(parsed) ? parsed : [parsed];
    assert.ok(bundles.length > 0, 'Options file has no bundle entries');
    let patchCount = 0;
    for (const bundle of bundles) {
      assert.ok(bundle && typeof bundle === 'object', 'Bundle entry is not an object');
      assert.ok(bundle.patches && typeof bundle.patches === 'object', 'Bundle missing "patches" object');
      for (const [patchName, entry] of Object.entries(bundle.patches)) {
        assert.equal(typeof entry?.enabled, 'boolean', `Patch "${patchName}" missing boolean "enabled"`);
        patchCount += 1;
      }
    }
    assert.ok(patchCount > 0, 'Contains 0 patch entries');
    if (label === 'config/morphe/reddit-options.json') {
      assert.equal(bundles.length, 1, 'Reddit options should contain a single consolidated bundle entry');
      const installer = bundles[0].patches['Change installer source'];
      assert.equal(installer?.enabled, true, 'Reddit "Change installer source" must be enabled for login attestation compatibility');
      assert.equal(installer?.options?.packageInstallerName, 'com.android.vending', 'Reddit packageInstallerName must spoof Google Play Store');
      assert.equal(bundles[0].patches['Spoof signature']?.enabled, true, 'Reddit "Spoof signature" must be enabled');
    } else if (label === 'config/heval/truecaller-options.json') {
      assert.equal(bundles.length, 1, 'Truecaller options should contain a single consolidated bundle entry');
      for (const requiredPatch of [
        'GmsCore support',
        'Spoof signature',
        'Enable Premium',
        'Disable ads',
        'Patch settings',
        'Disable nags',
        'Hide promotions',
        'Hide Premium tab',
        'Hide subscription offers',
        'Hide profile menu items',
        'Hide Assistant tab',
        'Hide family button',
        'Disable Who viewed me',
      ]) {
        assert.equal(bundles[0].patches[requiredPatch]?.enabled, true, `Truecaller "${requiredPatch}" must be enabled`);
      }
    } else if (label === 'config/mightymich/inshot-options.json') {
      assert.equal(bundles.length, 1, 'InShot options should contain a single consolidated bundle entry');
      assert.equal(bundles[0].patches['Fix video engine on re-sign']?.enabled, true, 'InShot "Fix video engine on re-sign" must be enabled');
      assert.equal(bundles[0].patches['Unlock Premium']?.enabled, true, 'InShot "Unlock Premium" should be enabled');
    }
    pass(`json:${label}`, `${patchCount} patches`);
  } catch (err) {
    fail(`json:${label}`, err.message);
  }
}

// 4. Keystore & secrets privacy guard
try {
  const gitignore = readFileSync(join(root, '.gitignore'), 'utf8');
  for (const entry of ['.secrets/', '*.keystore', '*.bks', '*.jks', '*.p12', '*.key']) {
    assert.ok(gitignore.includes(entry), `.gitignore missing privacy rule: ${entry}`);
  }
  const secretFiles = walkFiles(root, (p) => /\.(keystore|bks|jks|p12|pem)$/i.test(p) || p.includes('/.secrets/'));
  assert.deepEqual(secretFiles, [], `Keystore/secret files must never live inside repository: ${secretFiles.join(', ')}`);
  pass('security:keystore-privacy');
} catch (err) {
  fail('security:keystore-privacy', err.message);
}

// 5. Workflow script reference & stable/non-root policy checks
const workflowFiles = walkFiles(join(root, '.github/workflows'), (p) => p.endsWith('.yml') || p.endsWith('.yaml'));
for (const file of workflowFiles) {
  const label = relative(root, file);
  try {
    const content = readFileSync(file, 'utf8');
    assert.ok(!content.includes('\t'), 'Contains hard tab characters in YAML');
    assert.ok(!/ROOT_BUILD|build_root_modules|root-modules/i.test(content), 'Contains unwanted root-module workflow steps');
    assert.ok(!/MORPHE_INCLUDE_EXPERIMENTAL_TARGETS|include_experimental_targets/i.test(content), 'Contains experimental APK target overrides');

    if (label === '.github/workflows/sync-and-build.yml') {
      assert.ok(
        content.includes("cron: '50 17 15,28,29,30,31 * *'"),
        'sync-and-build.yml must schedule cron on candidate days 15,28,29,30,31 at 17:50 UTC (23:50 BST)',
      );
      assert.ok(
        content.includes('.github/scripts/schedule-guard.mjs'),
        'sync-and-build.yml must validate 15th & last-day-of-month schedule via .github/scripts/schedule-guard.mjs',
      );
      assert.ok(!/explore-release|explore-builder/i.test(content), 'Production sync-and-build.yml must stay isolated from explore-release');
    } else if (label === '.github/workflows/explore-build.yml') {
      assert.ok(content.includes("cron: '0 8 28,29,30,31 * *'"), 'explore-build.yml must schedule month-end 14:00 Asia/Dhaka (08:00 UTC)');
      assert.ok(content.includes('.github/scripts/schedule-guard.mjs'), 'explore-build.yml must guard month-end runs via schedule-guard.mjs');
      assert.ok(!/auto-release/i.test(content), 'explore-build.yml must never target auto-release');
      assert.ok(content.includes('explore-release'), 'explore-build.yml must target explore-release');
    }

    // Verify all local scripts/ or .github/scripts/ invocations exist on disk
    const refs = content.match(/(?:\.github\/scripts|scripts)\/[A-Za-z0-9._-]+\.(?:mjs|py|sh)/g) || [];
    for (const ref of [...new Set(refs)]) {
      assert.ok(existsSync(join(root, ref)), `Referenced script does not exist: ${ref}`);
    }

    // Optional PyYAML parse if installed
    if (pythonBin) {
      const yamlCheck = spawnSync(
        pythonBin,
        ['-B', '-c', 'import importlib.util, sys; sys.exit(0 if importlib.util.find_spec("yaml") else 42)'],
        { encoding: 'utf8' },
      );
      if (yamlCheck.status === 0) {
        const parsed = spawnSync(
          pythonBin,
          ['-B', '-c', 'import sys, yaml; yaml.safe_load(open(sys.argv[1], encoding="utf-8"))', file],
          { encoding: 'utf8' },
        );
        assert.equal(parsed.status, 0, (parsed.stderr || 'YAML parse error').trim());
      }
    }

    pass(`workflow:${label}`, `${[...new Set(refs)].length} script refs`);
  } catch (err) {
    fail(`workflow:${label}`, err.message);
  }
}

// 6. Stale branding / leftover guard
const guardFiles = [
  ...mjsFiles,
  ...pyFiles,
  ...workflowFiles,
  ...walkFiles(join(root, 'config'), (p) => !p.endsWith('.json')),
  join(root, 'package.json'),
];
const forbiddenPatterns = [
  { name: 'mistu branding', regex: /\bmistu(?:_|-|01)?\b/i },
  { name: 'legacy Morph APK name', regex: /Morph patched APKs/i },
  { name: 'renamed workflow filename', regex: /daily-sync-and-build\.yml/i },
  { name: 'dead root-modules command', regex: /\broot-modules\b/i },
];

for (const file of guardFiles) {
  const label = relative(root, file);
  if (label === 'scripts/check.mjs') continue;
  const content = readFileSync(file, 'utf8');
  for (const rule of forbiddenPatterns) {
    if (rule.regex.test(content)) {
      fail(`hygiene:${label}`, `Matched ${rule.name}`);
    }
  }
}
pass('hygiene:stale-references');

// 7. Release publisher, schedule guard & CLI parser unit tests
try {
  const scheduleMod = await import(pathToFileURL(join(root, '.github/scripts/schedule-guard.mjs')).href);
  assert.equal(scheduleMod.isScheduledBuildDay('2026-12-15T17:50:00Z').due, true, '15th at 23:50 BST should be due');
  assert.equal(scheduleMod.isScheduledBuildDay('2026-12-15T18:25:00Z').due, true, 'Delayed 15th run (00:25 BST next day) should stay due');
  assert.equal(scheduleMod.isScheduledBuildDay('2026-12-15T18:25:00Z').evaluatedDate, '2026-12-15');
  assert.equal(scheduleMod.isScheduledBuildDay('2026-12-01T17:50:00Z').due, false, '1st of month should not be due');
  assert.equal(scheduleMod.isScheduledBuildDay('2026-12-16T17:50:00Z').due, false, '16th of month should not be due');
  assert.equal(scheduleMod.isScheduledBuildDay('2027-02-28T17:50:00Z').due, true, 'Non-leap Feb 28 should be due as last day of month');
  assert.equal(scheduleMod.isScheduledBuildDay('2028-02-28T17:50:00Z').due, false, 'Leap Feb 28 should NOT be due');
  assert.equal(scheduleMod.isScheduledBuildDay('2028-02-29T17:50:00Z').due, true, 'Leap Feb 29 should be due as last day of month');
  assert.equal(scheduleMod.isScheduledBuildDay('2027-04-29T17:50:00Z').due, false, 'April 29 should not be due');
  assert.equal(scheduleMod.isScheduledBuildDay('2027-04-30T17:50:00Z').due, true, 'April 30 should be due');
  assert.equal(scheduleMod.isScheduledBuildDay('2026-12-30T17:50:00Z').due, false, 'Dec 30 should not be due');
  assert.equal(scheduleMod.isScheduledBuildDay('2026-12-31T17:50:00Z').due, true, 'Dec 31 should be due');
  assert.equal(scheduleMod.isScheduledBuildDay('2026-12-31T18:15:00Z').due, true, 'Delayed Dec 31 run (00:15 BST Jan 1) should stay due');
  assert.equal(scheduleMod.isScheduledBuildDay('2026-12-31T18:15:00Z').evaluatedDate, '2026-12-31');

  const pub = await import(pathToFileURL(join(root, '.github/scripts/publish-release.mjs')).href);

  const merged = pub.mergeSection(
    '## Morphe Build Summary\nold morphe\n\n---\n\n## De-Vanced Patched Release\nkeep me',
    'Morphe Build Summary',
    '## Morphe Build Summary\nnew morphe',
  );
  assert.ok(merged.includes('new morphe'), 'Should replace matching section');
  assert.ok(!merged.includes('old morphe'), 'Should remove old matching section');
  assert.ok(merged.includes('keep me'), 'Should preserve sibling sections');

  const appended = pub.mergeSection('## Morphe Build Summary\nmorphe', 'MicroG-RE Companion APK', '## MicroG-RE Companion APK\nmicrog');
  assert.ok(appended.includes('morphe') && appended.includes('microg'), 'Should append new section cleanly');

  const mergedHeval = pub.mergeSection(
    '## Morphe Build Summary\nkeep morphe\n\n---\n\n## Heval Truecaller Patched Release\nold truecaller',
    'Heval Truecaller Patched Release',
    '## Heval Truecaller Patched Release\nnew truecaller',
  );
  assert.ok(mergedHeval.includes('new truecaller') && mergedHeval.includes('keep morphe') && !mergedHeval.includes('old truecaller'));

  const existingReleaseAssets = [
    'youtube-arm64-v8a-21.35.448-patched.apk',
    'youtube-music-arm64-v8a-9.35.54-patched.apk',
    'reddit-2026.40.0-patched.apk',
    'google-photos-7.92.0.977185651-patched.apk',
    'truecaller-26.45.6-patched.apk',
    'inshot-2.214.1539-patched.apk',
    'microg-7.4.0-icon-arm64-v8a.apk',
  ];

  const staleForYoutubeOnly = pub.selectAssetsToDelete({
    existingAssets: existingReleaseAssets,
    isStandalone: false,
    targetsRaw: 'youtube',
    files: ['output/youtube-20.15.10-patched.apk'],
    assetPattern: '',
  });
  assert.deepEqual(staleForYoutubeOnly, ['youtube-arm64-v8a-21.35.448-patched.apk']);

  const staleForTruecallerOnly = pub.selectAssetsToDelete({
    existingAssets: existingReleaseAssets,
    isStandalone: false,
    targetsRaw: 'truecaller',
    files: ['output/truecaller-26.46.7-patched.apk'],
    assetPattern: '',
  });
  assert.deepEqual(staleForTruecallerOnly, ['truecaller-26.45.6-patched.apk']);

  const staleForInshotOnly = pub.selectAssetsToDelete({
    existingAssets: existingReleaseAssets,
    isStandalone: false,
    targetsRaw: 'inshot',
    files: ['output/inshot-2.243.1555-patched.apk'],
    assetPattern: '',
  });
  assert.deepEqual(staleForInshotOnly, ['inshot-2.214.1539-patched.apk']);

  const staleForMicrog = pub.selectAssetsToDelete({
    existingAssets: ['youtube-20.14.43-patched.apk', 'microg-7.3.0-icon-arm64-v8a.apk'],
    isStandalone: false,
    targetsRaw: '',
    files: ['microg-dist/microg-7.4.0-icon-arm64-v8a.apk'],
    assetPattern: '^microg-.*\\.apk$',
  });
  assert.deepEqual(staleForMicrog, ['microg-7.3.0-icon-arm64-v8a.apk']);

  // Assets being uploaded now are never stale (upload-then-delete ordering).
  const staleExcludingIncoming = pub.selectAssetsToDelete({
    existingAssets: ['youtube-1.0-patched.apk', 'youtube-2.0-patched.apk'],
    isStandalone: false,
    targetsRaw: 'youtube',
    files: ['output/youtube-2.0-patched.apk'],
    assetPattern: '',
  });
  assert.deepEqual(staleExcludingIncoming, ['youtube-1.0-patched.apk']);
  const staleStandalone = pub.selectAssetsToDelete({
    existingAssets: ['reddit_1.0.apk', 'reddit_2.0.apk'],
    isStandalone: true,
    targetsRaw: '',
    files: ['output/reddit_2.0.apk'],
    assetPattern: '',
  });
  assert.deepEqual(staleStandalone, ['reddit_1.0.apk']);

  // Unified single-table Track A release formatter: zero duplicate rows,
  // official links, presets (.txt/.json), and direct MicroG-RE download URL.
  const catalogMeta = await import(pathToFileURL(join(root, '.github/scripts/catalog-meta.mjs')).href);
  assert.equal(catalogMeta.officialAppUrl('app.revanced.android.gms'), 'https://github.com/MorpheApp/MicroG-RE');
  assert.equal(catalogMeta.officialAppUrl('com.laurencedawson.reddit_sync'), 'https://github.com/laurencedawson/sync-for-reddit');
  assert.equal(catalogMeta.officialAppUrl('com.discord'), 'https://play.google.com/store/apps/details?id=com.discord');
  assert.equal(catalogMeta.resolvePresetFile('discord'), 'Discord.json');
  assert.equal(catalogMeta.resolvePresetFile('youtube'), 'YouTube.txt');
  assert.equal(catalogMeta.cleanAppDescription('Auto-discovered from rushiforai/morphe-patches (v1.23.1, 2 patch(es)).'), 'Community patch (2 patches).');
  const unifiedBody = pub.buildUnifiedTrackAReleaseBody({
    assets: ['youtube-music_9.35.54.apk', 'youtube_21.35.448.apk', 'reddit_2026.40.0.apk', 'google-photos_7.92.0.977185651.apk', 'microg-re_7.6.2.apk'],
    repo: 'shovon05/MorfMotion',
    tag: 'auto-release',
    certSha256: 'AA:BB',
  });
  assert.ok(unifiedBody.includes('# MorfMotion — Stable Favourites'));
  assert.ok(unifiedBody.includes('| App | Patch | Links | Description |'));
  assert.ok(!unifiedBody.includes('## Morphe Build Summary'), 'Track A body must not duplicate per-builder tables');
  assert.ok(unifiedBody.includes('/releases/download/auto-release/microg-re_7.6.2.apk'));
  assert.ok(unifiedBody.includes('https://play.google.com/store/apps/details?id=com.google.android.youtube'));
  assert.ok(unifiedBody.includes('presets/YouTube.txt'));
  assert.ok(unifiedBody.indexOf('>MicroG-RE</strong>') < unifiedBody.indexOf('>YouTube</strong>'));
  assert.ok(unifiedBody.indexOf('>YouTube</strong>') < unifiedBody.indexOf('>YouTube Music</strong>'));
  const roundTrippedA = catalogMeta.decodeRecordsComment(unifiedBody);
  assert.ok(Array.isArray(roundTrippedA) && roundTrippedA.length === 5);
  assert.equal(pub.extractLegacyTrackARecords(unifiedBody, ['youtube_21.35.448.apk']).length, 5);

  const morpheMod = await import(pathToFileURL(join(root, 'scripts/morphe.mjs')).href);
  const prevSource = process.env.APK_SOURCE;
  process.env.APK_SOURCE = 'auto';
  try {
    assert.deepEqual(morpheMod.apkSources(), ['apkmirror', 'apkpure', 'uptodown', 'divxland', 'apkcombo', 'googleplay']);
  } finally {
    if (prevSource === undefined) delete process.env.APK_SOURCE;
    else process.env.APK_SOURCE = prevSource;
  }

  const matchedRel = morpheMod.pickMatchingGithubRelease([
    { tag_name: 'v5.0.0', draft: false, prerelease: false, assets: [{ name: 'patches.rvp' }] },
    { tag_name: 'v4.9.0', draft: false, prerelease: false, assets: [{ name: 'patches-4.9.0.mpp' }] },
  ], /\.mpp$/i);
  assert.equal(matchedRel?.tag_name, 'v4.9.0');

  const incompat = morpheMod.incompatiblePatchNamesForVersion({
    patches: [
      { name: 'Legacy Twitter patch', compatiblePackages: [{ packageName: 'com.twitter.android', targets: [{ version: '10.86.0-release.0' }] }] },
      { name: 'NewX: Remove ads', compatiblePackages: [{ packageName: 'com.twitter.android', targets: [{ version: '11.40.0-release.0' }] }] },
      { name: 'Universal patch', compatiblePackages: [{ packageName: 'com.twitter.android', targets: [] }] },
    ],
  }, 'com.twitter.android', '11.40.0-release.0');
  assert.deepEqual(incompat, ['Legacy Twitter patch']);

  const parsed = morpheMod.parseCliPatchesOutput([
    'INFO: Index: 3',
    'Name: Spoof signature',
    'Enabled: false',
    '',
    'Index: 144',
    'Name: Spoof signature',
    'Enabled: true',
    'Compatible packages:',
    '\tPackage name: com.reddit.frontpage',
  ].join('\n'));
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], { index: 3, name: 'Spoof signature', enabled: false, packages: [] });
  assert.deepEqual(parsed[1], { index: 144, name: 'Spoof signature', enabled: true, packages: ['com.reddit.frontpage'] });

  // ABI gate: wrong-ABI bundle inputs must be rejected, never silently patched
  // into device-incompatible APKs (e.g. armeabi-only builds for arm64 devices).
  const abiDir = mkdtempSync(join(tmpdir(), 'morfmotion-abi-'));
  const abiBundle = join(abiDir, 'bundle.apkm');
  const abiArm64 = join(abiDir, 'arm64.apk');
  const abiPure = join(abiDir, 'pure.apk');
  const abiPy = detectPython() || 'python3';
  const abiMk = spawnSync(abiPy, [
    '-c',
    "import io,sys,zipfile\n"
      + "inner=io.BytesIO()\n"
      + "with zipfile.ZipFile(inner,'w') as z: z.writestr('lib/armeabi-v7a/libx.so',b'x')\n"
      + "with zipfile.ZipFile(sys.argv[1],'w') as z:\n"
      + "    z.writestr('split.apk',inner.getvalue())\n"
      + "    z.writestr('AndroidManifest.xml',b'x')\n"
      + "with zipfile.ZipFile(sys.argv[2],'w') as z: z.writestr('lib/arm64-v8a/libx.so',b'x')\n"
      + "with zipfile.ZipFile(sys.argv[3],'w') as z: z.writestr('classes.dex',b'x')\n",
    abiBundle, abiArm64, abiPure,
  ], { encoding: 'utf8' });
  assert.equal(abiMk.status, 0, abiMk.stderr);
  assert.deepEqual(morpheMod.nativeAbisInArchive(abiBundle), ['armeabi-v7a']);
  assert.throws(
    () => morpheMod.assertAbiCompatible({ label: 'T', apkmirrorArch: 'arm64-v8a' }, abiBundle, 'test input'),
    /contains no arm64-v8a native libs/,
  );
  morpheMod.assertAbiCompatible({ label: 'T', apkmirrorArch: 'arm64-v8a' }, abiArm64, 'test input');
  morpheMod.assertAbiCompatible({ label: 'T', apkmirrorArch: 'arm64-v8a' }, abiPure, 'test input');
  rmSync(abiDir, { recursive: true, force: true });

  // Recommended-version fallback: default versions first, then every other
  // patch-compatible version (delisted recommended builds must not fail apps).
  const prevApkSource = process.env.APK_VERSION_SOURCE;
  process.env.APK_VERSION_SOURCE = 'recommended';
  try {
    const wanted = await morpheMod.desiredApkVersions(
      { id: 'x', packageName: 'com.example.app' },
      {
        patches: [
          { default: true, compatiblePackages: [{ packageName: 'com.example.app', targets: [{ version: '2.0' }] }] },
          { default: false, compatiblePackages: [{ packageName: 'com.example.app', targets: [{ version: '1.5' }] }] },
        ],
      },
    );
    assert.deepEqual(wanted, ['2.0', '1.5']);
  } finally {
    if (prevApkSource === undefined) delete process.env.APK_VERSION_SOURCE;
    else process.env.APK_VERSION_SOURCE = prevApkSource;
  }

  const morpheReleaseCheck = spawnSync(process.execPath, [join(root, 'scripts/morphe.mjs'), 'release-check'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      BUILD_TARGETS: 'reddit',
      REDDIT_RESULT: 'output/__nonexistent-reddit-result.json',
      REDDIT_OUT: 'output/__nonexistent-reddit.apk',
    },
  });
  assert.match(morpheReleaseCheck.stderr, /missing result JSON/i, `morphe release-check failed unexpectedly: ${morpheReleaseCheck.stderr}`);

  const devancedReleaseCheck = spawnSync(process.execPath, [join(root, 'scripts/devanced-builder.mjs'), 'release-check'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      BUILD_TARGETS: 'google-photos',
      GOOGLE_PHOTOS_RESULT: 'output/__nonexistent-photos-result.json',
      GOOGLE_PHOTOS_OUT: 'output/__nonexistent-photos.apk',
    },
  });
  assert.match(devancedReleaseCheck.stderr, /missing result JSON/i, `devanced release-check failed unexpectedly: ${devancedReleaseCheck.stderr}`);

  const hevalReleaseCheck = spawnSync(process.execPath, [join(root, 'scripts/heval-builder.mjs'), 'release-check'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      BUILD_TARGETS: 'truecaller',
      TRUECALLER_RESULT: 'output/__nonexistent-truecaller-result.json',
      TRUECALLER_OUT: 'output/__nonexistent-truecaller.apk',
    },
  });
  assert.match(hevalReleaseCheck.stderr, /missing result JSON/i, `heval release-check failed unexpectedly: ${hevalReleaseCheck.stderr}`);

  const mightymichReleaseCheck = spawnSync(process.execPath, [join(root, 'scripts/mightymich-builder.mjs'), 'release-check'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      BUILD_TARGETS: 'inshot',
      INSHOT_RESULT: 'output/__nonexistent-inshot-result.json',
      INSHOT_OUT: 'output/__nonexistent-inshot.apk',
    },
  });
  assert.match(mightymichReleaseCheck.stderr, /missing result JSON/i, `mightymich release-check failed unexpectedly: ${mightymichReleaseCheck.stderr}`);

  // Smoke-test builder-common.generateReleaseNotes() with and without patchesSources
  // to catch ReferenceErrors before CI fails after a full APK build.
  const builderCommon = await import(pathToFileURL(join(root, 'scripts/builder-common.mjs')).href);
  const notesTmpDir = mkdtempSync(join(tmpdir(), 'morfmotion-notes-'));
  try {
    builderCommon.generateReleaseNotes({
      root: notesTmpDir,
      heading: 'Test Builder Release',
      patchesRepo: 'RookieEnough/De-Vanced',
      patchesSources: [{ label: 'De-Vanced', repo: 'RookieEnough/De-Vanced', tag: 'v1.7.0' }],
    });
    const generated = readFileSync(join(notesTmpDir, 'release-notes.md'), 'utf8');
    assert.ok(generated.includes('## Test Builder Release'), 'generateReleaseNotes must render heading');
    assert.ok(generated.includes('RookieEnough/De-Vanced `v1.7.0`'), 'generateReleaseNotes must resolve patchesSources tag');
  } finally {
    rmSync(notesTmpDir, { recursive: true, force: true });
  }

  const redditFix = await import(pathToFileURL(join(root, 'scripts/reddit-dex-fix.mjs')).href);
  const legacyRedditOpts = [
    { meta: { source: 'legacy' }, patches: { 'Change installer source': { enabled: false } } },
    {
      meta: { source: 'patches.mpp' },
      patches: {
        'Change installer source': { enabled: false, options: { packageInstallerName: 'com.other' } },
        'Spoof signature': { enabled: false },
      },
    },
  ];
  const fixed = redditFix.ensureRedditLoginOptionsData(legacyRedditOpts);
  assert.equal(fixed.changed, true);
  assert.equal(fixed.data.length, 1);
  assert.equal(fixed.data[0].patches['Change installer source'].enabled, true);
  assert.equal(fixed.data[0].patches['Change installer source'].options.packageInstallerName, 'com.android.vending');
  assert.equal(fixed.data[0].patches['Spoof signature'].enabled, true);

  const alreadyClean = redditFix.ensureRedditLoginOptionsData(fixed.data);
  assert.equal(alreadyClean.changed, false);

  const javaSrc = redditFix.redditDexFixJavaSource();
  assert.ok(javaSrc.includes('isUnpatchedPlayIntegrityStoreCheck'));
  assert.ok(javaSrc.includes('ApkUtils.INSTANCE.signApk'));
  assert.ok(javaSrc.includes('ApkVerifier'));

  const inshotFix = await import(pathToFileURL(join(root, 'scripts/inshot-fix.mjs')).href);
  const brokenInshotOpts = [{ meta: {}, patches: { 'Fix video engine on re-sign': { enabled: false }, 'Unlock Premium': { enabled: false } } }];
  const fixedInshot = inshotFix.ensureInshotOptionsData(brokenInshotOpts);
  assert.equal(fixedInshot.changed, true);
  assert.equal(fixedInshot.data[0].patches['Fix video engine on re-sign'].enabled, true);
  assert.equal(fixedInshot.data[0].patches['Unlock Premium'].enabled, true);
  assert.equal(inshotFix.ensureInshotOptionsData(fixedInshot.data).changed, false);
  const inshotJava = inshotFix.inshotFixJavaSource();
  assert.ok(inshotJava.includes('patchArm64VideoEngine'));
  assert.ok(inshotJava.includes('patchArm32VideoEngine'));
  assert.ok(inshotJava.includes('SubscribeProOfHw'));
  assert.ok(inshotJava.includes('ApkVerifier'));

  const truecallerFix = await import(pathToFileURL(join(root, 'scripts/truecaller-fix.mjs')).href);
  const brokenTcOpts = [{ meta: {}, patches: { 'Hide Premium tab': { enabled: false }, 'Enable Premium': { enabled: false } } }];
  const fixedTc = truecallerFix.ensureTruecallerOptionsData(brokenTcOpts);
  assert.equal(fixedTc.changed, true);
  for (const patchName of truecallerFix.TRUECALLER_REQUIRED_ENABLED_PATCHES) {
    assert.equal(fixedTc.data[0].patches[patchName].enabled, true);
  }
  assert.equal(truecallerFix.ensureTruecallerOptionsData(fixedTc.data).changed, false);
  const tcJava = truecallerFix.truecallerFixJavaSource();
  assert.ok(tcJava.includes('rewriteRegistryDefaults'));
  assert.ok(tcJava.includes('Set.copyOf(REQUIRED_ENABLED_FEATURE_IDS)'));
  assert.ok(tcJava.includes('truecaller.hide_premium_tab'));
  assert.ok(tcJava.includes('truecaller.hide_subscription_offers'));
  assert.ok(tcJava.includes('truecaller.hide_assistant_tab'));
  assert.ok(tcJava.includes('truecaller.hide_family_button'));
  assert.ok(tcJava.includes('truecaller.hide_profile_premium_banner'));
  assert.ok(tcJava.includes('truecaller.disable_who_viewed_me'));
  assert.ok(tcJava.includes('ApkVerifier'));

  const detailedParsed = morpheMod.parseCliPatchesDetailed([
    'INFO: Index: 0',
    'Name: Chrome customization',
    'Description: Bottom controls & black mode',
    'Enabled: true',
    'Compatible packages:',
    '\tPackage name: com.android.chrome',
    '\tCompatible versions:',
    '\t\t153.0.8010.53',
    '\tVersion codes:',
    '\t\t153.0.8010.53: ARM64_V8A=801005304',
    'Options:',
    '\tTitle: Sample Option',
    '\tKey: sampleKey',
    '\tDescription: Opt desc',
    '\tDefault: false',
  ].join('\n'), 'v0.5.1');
  assert.equal(detailedParsed.version, '0.5.1');
  assert.equal(detailedParsed.patches.length, 1);
  assert.equal(detailedParsed.patches[0].compatiblePackages['com.android.chrome'].targets[0].versionCodes.ARM64_V8A, 801005304);
  assert.deepEqual(detailedParsed.patches[0].options[0], { key: 'sampleKey', title: 'Sample Option', description: 'Opt desc', default: false });

  const exploreMod = await import(pathToFileURL(join(root, 'scripts/explore-builder.mjs')).href);
  assert.ok(exploreMod.EXPLORE_SPECS.length >= 30, 'Expected rich Community Explorer catalog');
  const seenIds = new Set();
  for (const spec of exploreMod.EXPLORE_SPECS) {
    assert.ok(!seenIds.has(spec.id), `Duplicate explorer id: ${spec.id}`);
    seenIds.add(spec.id);
    assert.ok(spec.patchesRepo && spec.patchesRepo.includes('/'), `Invalid patchesRepo for ${spec.id}`);
    assert.ok(spec.packageName && spec.packageName.includes('.'), `Invalid packageName for ${spec.id}`);
  }
  assert.equal(exploreMod.normalizeHexDigest64('B1:66:EC:BB:08:B5:CC:EE:D0:27:12:7F:53:27:50:A2:84:87:F9:3C:0A:CF:E3:E5:77:7B:23:57:74:1B:89:F5').length, 64);
  assert.equal(exploreMod.exploreCatalog.facebook.forceOnDeliveryCodeMismatch, true);
  assert.equal(exploreMod.appConfigs?.discord?.apkpureSlug, 'discord-talk-chat-hang-out');
  assert.equal(exploreMod.appConfigs?.spotify, undefined, 'Broken re-signed Spotify patch target should stay removed');
  assert.ok(exploreMod.appConfigs.discord.apkpurePage.startsWith('https://apkpure.com/discord-talk-chat-hang-out/'));
  assert.equal(exploreMod.exploreCatalog.pixelboard.requestedVersion, '18.6.3.1002251336-release-arm64-v8a');
  const pbCustomized = exploreMod.applyExploreOptionOverrides(
    [{ patches: { 'Package Rename': { enabled: true, options: { app_display_name: 'PixelBoard', signing_certificate_sha256: null } } } }],
    exploreMod.exploreCatalog.pixelboard,
    { certSha256: 'AA:BB:'.repeat(16).slice(0, -1).replace(/AA:BB/g, '01:23') },
  );
  assert.equal(pbCustomized[0].patches['Package Rename'].options.signing_certificate_sha256.length, 64);

  const pubExplore = await import(pathToFileURL(join(root, '.github/scripts/publish-explore-release.mjs')).href);
  const sampleExploreMd = pubExplore.buildExploreReleaseNotes({
    manifests: [{
      records: [
        {
          id: 'zapp',
          label: 'Zeta App',
          packageName: 'com.zeta',
          patchesRepo: 'test/zeta-patches',
          patchesTag: 'v1.0.0',
          patchesUrl: 'https://github.com/test/zeta-patches/releases',
          appVersion: '2.0.0',
          artifactName: 'zapp_2.0.0.apk',
          sizeMb: '10.0 MB',
          sha256: 'def',
          notes: 'Zeta short desc.',
          status: 'ready',
        },
        {
          id: 'discord',
          label: 'Discord (Venus Clone)',
          packageName: 'com.discord',
          effectivePackageName: 'com.discord.venus',
          patchesRepo: 'VenusIsJaded/Venus-Patches',
          patchesTag: 'v1.21.1',
          patchesUrl: 'https://github.com/VenusIsJaded/Venus-Patches/releases',
          appVersion: '351.11 - Stable',
          artifactName: 'discord_351.11---Stable.apk',
          sizeMb: '120.0 MB',
          appliedCount: 79,
          failedCount: 0,
          sha256: 'abc',
          notes: 'Side-by-side cloned Discord client.',
          status: 'ready',
        },
      ],
    }],
    certSha256: 'B1:66',
  });
  assert.ok(sampleExploreMd.includes('| App | Version | Patch | Download |'));
  assert.ok(sampleExploreMd.includes('⚠️ Community builds are not equally tested. Use at your own risk.'));
  assert.ok(sampleExploreMd.includes('**Discord**<br>`com.discord.venus`'));
  assert.ok(sampleExploreMd.includes('`351.11 - Stable`'));
  assert.ok(sampleExploreMd.includes('[Download APK](https://github.com/shovon05/MorfMotion/releases/download/explore-release/discord_351.11---Stable.apk)'));
  assert.ok(!sampleExploreMd.includes('Side-by-side cloned Discord client.'), 'Simplified community rows must omit descriptions');
  assert.ok(sampleExploreMd.indexOf('**Discord**') < sampleExploreMd.indexOf('**Zeta App**'));

  const schedGuard = await import(pathToFileURL(join(root, '.github/scripts/schedule-guard.mjs')).href);
  assert.equal(schedGuard.isScheduledBuildDay('2026-02-28T08:00:00Z', { mode: 'month-end' }).due, true);
  assert.equal(schedGuard.isScheduledBuildDay('2026-02-15T08:00:00Z', { mode: 'month-end' }).due, false);
  assert.equal(schedGuard.isScheduledBuildDay('2026-02-15T17:50:00Z', { mode: 'bimonthly' }).due, true);
  // Runner delayed ~4h past Dhaka midnight must still count as the target day.
  assert.equal(schedGuard.isScheduledBuildDay('2026-12-15T21:50:00Z', { mode: 'bimonthly' }).due, true);
  assert.equal(schedGuard.isScheduledBuildDay('2026-04-30T20:00:00Z', { mode: 'bimonthly' }).due, true);
  // Non-target candidate days must not false-fire via the jitter lookback.
  assert.equal(schedGuard.isScheduledBuildDay('2026-04-29T08:00:00Z', { mode: 'month-end' }).due, false);
  assert.equal(schedGuard.isScheduledBuildDay('2026-04-28T17:50:00Z', { mode: 'bimonthly' }).due, false);

  const watchdogMod = await import(pathToFileURL(join(root, 'scripts/schedule-watchdog.mjs')).href);
  const dueKeys = (iso, lastRuns = {}) => watchdogMod.planDispatches(new Date(iso), lastRuns).map((a) => a.key);
  assert.deepEqual(dueKeys('2026-12-15T18:00:00Z'), ['trackA']); // 15th, after 17:50Z instant
  assert.deepEqual(dueKeys('2026-12-15T17:00:00Z'), []); // before instant-30m window
  assert.deepEqual(dueKeys('2026-12-15T18:00:00Z', { trackA: '2026-12-15T17:50:00Z' }), []); // recent run dedupes
  assert.deepEqual(dueKeys('2026-12-31T09:00:00Z'), ['trackB']); // month-end 08:00Z instant passed
  assert.deepEqual(dueKeys('2026-12-16T10:00:00Z'), []); // window passed, nothing due
  assert.deepEqual(dueKeys('2026-02-28T18:30:00Z').sort(), ['trackA', 'trackB']); // leap-year-aware month end

  const discoverMod = await import(pathToFileURL(join(root, 'scripts/discover-community.mjs')).href);
  assert.ok(discoverMod.TRACK_A_PACKAGES.has('com.google.android.youtube'));
  assert.equal(discoverMod.slugifyAppId('com.example.coolplayer'), 'example-coolplayer');
  const reposFound = discoverMod.extractPatchReposFromAwesomeReadme('https://github.com/hxreborn/morphe-patches https://github.com/MorpheApp/morphe-cli');
  assert.deepEqual(reposFound, ['hxreborn/morphe-patches']);
  const sourceRepos = discoverMod.extractPatchReposFromAwesomeSources(
    {
      'https://github.com/foo/bar-patches': { id: 'gh:1' },
      'https://github.com/MorpheApp/morphe-patches': { id: 'gh:2' },
      'https://github.com/old/disabled-patches': { id: 'gh:3', disabled: true },
      'https://github.com/tiny/low-stars': { id: 'gh:4' },
    },
    {
      'gh:1': { repo: 'foo/bar-patches', stars: 42 },
      'gh:2': { repo: 'MorpheApp/morphe-patches', stars: 5000 },
      'gh:3': { repo: 'old/disabled-patches', stars: 100 },
      'gh:4': { repo: 'tiny/low-stars', stars: 2 },
    },
  );
  assert.deepEqual(sourceRepos, ['foo/bar-patches']);
  // patches-list entries carry both packageName (real ID) and name (display
  // label like "Eyecon"); only real package IDs may be discovered.
  const pkgCounts = discoverMod.parsePackagesFromPatchListJson([
    { compatiblePackages: [{ packageName: 'com.eyecon.global', name: 'Eyecon' }, { name: 'Display Only' }] },
    { compatiblePackages: [{ name: 'com.example.valid' }] },
  ]);
  assert.equal(pkgCounts.get('com.eyecon.global'), 1);
  assert.equal(pkgCounts.get('com.example.valid'), 1);
  assert.equal(pkgCounts.has('Eyecon'), false);
  assert.equal(pkgCounts.has('Display Only'), false);

  // Incremental publish must preserve rows for apps not rebuilt this run.
  const preserved = pubExplore.parseExistingReadyRows(
    '| **Discord (Venus Clone)**<br>`com.discord.venus`<br>`351.11` | [VenusIsJaded/Venus-Patches `v1.21.1`](https://github.com/VenusIsJaded/Venus-Patches/releases) | [APK](https://github.com/shovon05/MorfMotion/releases/download/explore-release/discord_351.11.apk) · [Official](https://play.google.com/store/apps/details?id=com.discord) | Chat app. |',
    [{ id: 'discord', label: 'Discord (Venus Clone)', packageName: 'com.discord', clonedPackageName: 'com.discord.venus', patchesRepo: 'VenusIsJaded/Venus-Patches', microgRequired: false }],
    ['discord_351.11.apk'],
  );
  assert.equal(preserved.length, 1);
  assert.equal(preserved[0].artifactName, 'discord_351.11.apk');
  assert.equal(preserved[0].builtAt, null);
  const mergedMd = pubExplore.buildExploreReleaseNotes({
    manifests: [{ records: [{ id: 'brave', label: 'Brave', packageName: 'com.brave.browser', status: 'ready', appVersion: '2', patchesRepo: 'heval99/Heval-Morphe-Patches', patchesTag: 'v3', patchesUrl: 'https://y', artifactName: 'b.apk', sha256: 'def', appliedCount: 5, failedCount: 0, microgRequired: false, notes: 'Browser.' }] }],
    existingRecords: preserved,
    curatedIds: ['discord', 'brave'],
  });
  assert.ok(mergedMd.includes('**Brave**<br>`com.brave.browser`'));
  assert.ok(mergedMd.includes('**Discord**<br>`com.discord.venus`'));
  assert.ok(mergedMd.includes('/releases/download/explore-release/discord_351.11.apk'));
  // A failed rebuild must not drop the last working row from the table.
  const preservedOnFailureMd = pubExplore.buildExploreReleaseNotes({
    manifests: [{ records: [{ id: 'discord', label: 'Discord (Venus Clone)', packageName: 'com.discord', status: 'failed', appVersion: '—', patchesRepo: 'VenusIsJaded/Venus-Patches', patchesTag: 'v2', patchesUrl: 'https://x', artifactName: 'discord_2.apk', sha256: '', notes: '', error: 'boom' }] }],
    existingRecords: preserved,
    curatedIds: ['discord'],
  });
  assert.ok(preservedOnFailureMd.includes('**Discord**<br>`com.discord.venus`'));
  assert.ok(preservedOnFailureMd.includes('/releases/download/explore-release/discord_351.11.apk'));

  const checkPyBin = detectPython();
  if (checkPyBin) {
    const localeCheck = spawnSync(checkPyBin, [
      '-c',
      'import sys; sys.path.insert(0, "scripts"); import apk_utils as u; assert u.is_kept_locale_split("config.en.apk", {"en","bn"}); assert u.is_kept_locale_split("config.bn.apk", {"en","bn"}); assert u.is_kept_locale_split("config.arm64_v8a.apk", {"en","bn"}); assert not u.is_kept_locale_split("config.de.apk", {"en","bn"}); assert not u.is_kept_locale_split("split_config.fr.apk", {"en","bn"})',
    ], { cwd: root, encoding: 'utf8' });
    assert.equal(localeCheck.status, 0, localeCheck.stderr || 'apk_utils locale test failed');

    // Downloader selection helpers: strict version matching (no near-miss
    // 9.2.4.2644 -> 9.2.4.2659) and ABI-aware tapi variant picks. Third-party
    // imports are stubbed so this runs with a bare stdlib interpreter too.
    const downloaderCheck = spawnSync(checkPyBin, [
      '-c',
      'import sys, types\n'
      + 'for _n in ("bs4", "requests", "cloudscraper"):\n'
      + '    sys.modules.setdefault(_n, types.ModuleType(_n))\n'
      + 'sys.modules["bs4"].BeautifulSoup = object\n'
      + '_pkg = types.ModuleType("apkpure")\n'
      + '_sub = types.ModuleType("apkpure.apkpure")\n'
      + 'class _ApkPure: pass\n'
      + '_sub.ApkPure = _ApkPure\n'
      + '_pkg.apkpure = _sub\n'
      + 'sys.modules["apkpure"] = _pkg\n'
      + 'sys.modules["apkpure.apkpure"] = _sub\n'
      + 'sys.path.insert(0, "scripts")\n'
      + 'import apkpure_download as web\n'
      + 'vs = [{"version": "9.2.4.2659", "version_code": "1", "file_type": "APK", "download_link": ""}]\n'
      + 'assert web.select_version(vs, "9.2.4.2644") is None, "near-miss version must not match"\n'
      + 'assert web.select_version(vs, "9.2.4") is not None, "prefix request should match"\n'
      + 'assert web.select_version(vs, "9.2.4.2659") is not None\n'
      + 'import apkpure_api_download as api\n'
      + 'variants = [{"code": "351011", "version": "351.11 - Stable", "fileType": "XAPK", "url": "u1", "abis": ["armeabi-v7a"]}, {"code": "351011", "version": "351.11 - Stable", "fileType": "XAPK", "url": "u2", "abis": ["arm64-v8a"]}]\n'
      + 'picked = api.pick_variant_by_code(variants, "351011", "arm64-v8a")\n'
      + 'assert picked["url"] == "u2", picked\n',
    ], { cwd: root, encoding: 'utf8' });
    assert.equal(downloaderCheck.status, 0, downloaderCheck.stderr || 'downloader helper test failed');

    const googleplayAndComboCheck = spawnSync(checkPyBin, [
      '-c',
      'import contextlib, io, json, sys, tempfile, types, unittest, zipfile\n'
      + 'from pathlib import Path\n'
      + 'from unittest.mock import patch\n'
      + 'for _n in ("bs4", "cloudscraper"):\n'
      + '    sys.modules.setdefault(_n, types.ModuleType(_n))\n'
      + 'class _Tag:\n'
      + '    def __init__(self, v): self._v = v\n'
      + '    def get(self, k, d=""):\n'
      + '        return self._v if k == "value" else d\n'
      + 'class _Soup:\n'
      + '    def __init__(self, html, parser):\n'
      + '        self._html = html\n'
      + '    def find(self, tag, attrs=None):\n'
      + '        import re\n'
      + '        m = re.search(r\'name=["\\\']?soqplay_download_file["\\\']?[^>]*value=["\\\']([^"\\\']+)["\\\']\', self._html)\n'
      + '        return _Tag(m.group(1)) if m else None\n'
      + 'sys.modules["bs4"].BeautifulSoup = _Soup\n'
      + 'sys.modules["cloudscraper"].create_scraper = lambda: None\n'
      + 'sys.path.insert(0, "scripts")\n'
      + 'import googleplay_download as gp\n'
      + 'import apkcombo_download as ac\n'
      + 'assert ac.build_old_version_url("x", "com.twitter.android", "11.40.0") == "https://apkcombo.com/x/com.twitter.android/old-versions/11.40.0/"\n'
      + 'assert ac.extract_download_token("<input name=\\"soqplay_download_file\\" value=\\"tok123\\">") == "tok123"\n'
      + 'assert ac.parse_content_disposition_filename("attachment; filename=\\"app_1.0.xapk\\"") == "app_1.0.xapk"\n'
      + 'with tempfile.TemporaryDirectory() as d:\n'
      + '    meta = {"packageName": "com.facebook.katana", "versionCode": 707827137, "versionName": "", "files": [{"name": "base.apk", "type": "base", "url": "https://example.invalid/base.apk"}]}\n'
      + '    resp = io.BytesIO(json.dumps(meta).encode()); resp.status = 200\n'
      + '    badging = "package: name=\'com.facebook.katana\' versionCode=\'707827137\' versionName=\'589.0.0.103.55\'\\n"\n'
      + '    args = ["googleplay_download.py", "--package-name", "com.facebook.katana", "--version", "589.0.0.103.55", "--version-code", "707827137", "--out-dir", d]\n'
      + '    out = io.StringIO()\n'
      + '    with patch.object(sys, "argv", args), patch("urllib.request.urlopen", return_value=resp), patch("shutil.which", return_value="aapt2"), patch("subprocess.check_output", return_value=badging), patch.object(gp, "download", side_effect=lambda u, p, s: p.write_bytes(b"APK")), contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):\n'
      + '        assert gp.main() == 0\n'
      + '    res = json.loads(out.getvalue())\n'
      + '    assert res["version"] == "589.0.0.103.55"\n'
      + '    with zipfile.ZipFile(res["path"]) as zf:\n'
      + '        m = json.loads(zf.read("manifest.json")); assert m["version_name"] == "589.0.0.103.55" and m["version_code"] == "707827137"\n'
      + '    resp2 = io.BytesIO(json.dumps({**meta, "versionCode": 111}).encode()); resp2.status = 200\n'
      + '    try:\n'
      + '        with patch.object(sys, "argv", args), patch("urllib.request.urlopen", return_value=resp2):\n'
      + '            gp.main()\n'
      + '        raise AssertionError("expected versionCode mismatch to raise")\n'
      + '    except RuntimeError:\n'
      + '        pass\n'
      + '    resp3 = io.BytesIO(json.dumps(meta).encode()); resp3.status = 200\n'
      + '    bad_b = "package: name=\'com.facebook.orca\' versionCode=\'707827137\' versionName=\'589.0.0.103.55\'\\n"\n'
      + '    try:\n'
      + '        with patch.object(sys, "argv", args), patch("urllib.request.urlopen", return_value=resp3), patch("shutil.which", return_value="aapt2"), patch("subprocess.check_output", return_value=bad_b), patch.object(gp, "download", side_effect=lambda u, p, s: p.write_bytes(b"APK")), contextlib.redirect_stderr(io.StringIO()):\n'
      + '            gp.main()\n'
      + '        raise AssertionError("expected package mismatch in base APK to raise")\n'
      + '    except RuntimeError:\n'
      + '        pass\n',
    ], { cwd: root, encoding: 'utf8' });
    assert.equal(googleplayAndComboCheck.status, 0, googleplayAndComboCheck.stderr || 'googleplay/apkcombo helper test failed');
  }

  const signerMod = await import(pathToFileURL(join(root, 'scripts/apk-signer.mjs')).href);
  const parsedSigner = signerMod.parseSignerInspectorOutput([
    'apk 0',
    `sha256 ${'a'.repeat(64)}`,
    `subject ${Buffer.from('CN=Google').toString('base64')}`,
    'apk 1',
    `error ${Buffer.from('DOES NOT VERIFY').toString('base64')}`,
  ].join('\n'), 2);
  assert.equal(parsedSigner.length, 2);
  assert.deepEqual(parsedSigner[0].sha256, ['a'.repeat(64)]);
  assert.equal(parsedSigner[0].subject, 'CN=Google');
  assert.equal(parsedSigner[1].error, 'DOES NOT VERIFY');
  const reg = signerMod.loadSignerRegistry();
  assert.equal(signerMod.judgeSignerDigests(reg, 'com.google.android.youtube', reg['com.google.android.youtube'].sha256).ok, true);
  assert.equal(signerMod.judgeSignerDigests(reg, 'com.google.android.youtube', ['b'.repeat(64)]).ok, false);
  assert.equal(signerMod.judgeSignerDigests(reg, 'com.unlisted.app', ['c'.repeat(64)]).skipped, true);

  const compatMod = await import(pathToFileURL(join(root, 'scripts/compat-probe.mjs')).href);
  assert.deepEqual(
    compatMod.classifyProbeStderr('Exception in thread "main" java.lang.NoSuchMethodError: foo.bar.extendWithAll(Ljava/util/function/Supplier;)V'),
    { kind: 'api-mismatch', error: 'NoSuchMethodError', symbol: 'extendWithAll' },
  );
  assert.equal(compatMod.classifyProbeStderr('java.lang.VerifyError: Bad type on operand stack')?.error, 'VerifyError');
  assert.equal(compatMod.classifyProbeStderr(''), null);
  assert.ok(compatMod.formatProbeSummary([{ packageName: 'com.google.android.youtube', status: 'OK', error: null }]).includes('| `com.google.android.youtube` | OK | Compatible |'));

  const obtMod = await import(pathToFileURL(join(root, 'scripts/obtainium.mjs')).href);
  assert.equal(obtMod.TRACK_A_OBTAINIUM_APPS.length, 7);
  const sampleAssets = {
    'com.google.android.youtube': 'youtube_21.35.448.apk',
    'com.google.android.apps.youtube.music': 'youtube-music_9.35.54.apk',
    'com.reddit.frontpage': 'reddit_2026.40.0.apk',
    'com.google.android.apps.photos': 'google-photos_7.92.0.977185651.apk',
    'com.truecaller': 'truecaller_26.48.7.apk',
    'com.camerasideas.instashot': 'inshot_2.243.1555.apk',
    'app.revanced.android.gms': 'microg-re_7.6.2.apk',
  };
  for (const app of obtMod.TRACK_A_OBTAINIUM_APPS) {
    const url = obtMod.buildObtainiumRedirectUrl(app);
    assert.ok(url.startsWith('https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/'));
    const cfg = obtMod.buildObtainiumAppConfig(app);
    const extra = JSON.parse(cfg.additionalSettings);
    assert.match(sampleAssets[app.id], new RegExp(extra.apkFilterRegEx));
    const verMatch = sampleAssets[app.id].match(new RegExp(extra.versionExtractionRegEx));
    assert.ok(verMatch?.[1], `versionExtractionRegEx failed for ${app.id}`);
  }

  // Huge Track B runs must stay safely under GitHub's 125,000-character release body cap.
  const hugeReady = Array.from({ length: 320 }, (_, i) => ({
    id: `auto-app-${String(i).padStart(3, '0')}`,
    label: `Auto Discovered Application ${i}`,
    packageName: `com.example.auto${i}`,
    patchesRepo: 'rushiforai/morphe-patches',
    patchesTag: 'v1.23.1',
    patchesUrl: 'https://github.com/rushiforai/morphe-patches/releases/tag/v1.23.1',
    appVersion: `10.${i}.0`,
    artifactName: `auto-app-${String(i).padStart(3, '0')}_10.${i}.0.apk`,
    sizeMb: '45.0 MB',
    sha256: 'a'.repeat(64),
    notes: `Auto-discovered app #${i} with ad removal and extra options.`,
    status: 'ready',
  }));
  const hugeFailed = Array.from({ length: 120 }, (_, i) => ({
    id: `fail-app-${i}`,
    label: `Failed App ${i}`,
    packageName: `com.example.fail${i}`,
    patchesRepo: 'heval99/Heval-Morphe-Patches',
    error: 'No compatible download mirror found after retrying all configured providers.',
    status: 'failed',
  }));
  const cappedExploreMd = pubExplore.buildExploreReleaseNotes({
    manifests: [{ records: [...hugeReady, ...hugeFailed] }],
    certSha256: 'B1:66',
  });
  assert.ok(cappedExploreMd.length <= pubExplore.MAX_RELEASE_BODY_CHARS, `Explore body exceeded cap: ${cappedExploreMd.length}`);
  assert.ok(cappedExploreMd.includes('SHA256SUMS.txt'));
  assert.ok(cappedExploreMd.includes('EXPLORE_CATALOG.md'));
  const reparsedCompact = pubExplore.parseExistingReadyRows(
    cappedExploreMd,
    hugeReady.slice(0, 5),
    hugeReady.slice(0, 5).map((r) => r.artifactName),
  );
  assert.equal(reparsedCompact.length, 5);
  const { sha256Text, catalogMd } = pubExplore.buildExploreCompanionDocs({
    manifests: [{ records: [...hugeReady, ...hugeFailed] }],
  });
  assert.ok(sha256Text.includes('auto-app-319_10.319.0.apk'));
  assert.ok(catalogMd.includes('Failed App 119'));
  const losslesslyRestored = pubExplore.parseExploreCatalog(
    catalogMd,
    hugeReady.map((r) => ({ id: r.id, label: r.label, packageName: r.packageName, patchesRepo: r.patchesRepo })),
    hugeReady.map((r) => r.artifactName),
  );
  assert.equal(losslesslyRestored.length, 320);
  assert.equal(losslesslyRestored[319].sha256, 'a'.repeat(64));

  // Oversized auto-discovered batches must deterministically shard into bounded slices.
  const manyAuto = [
    { id: 'curated-1', batch: 'hush-meta' },
    ...Array.from({ length: 45 }, (_, i) => ({
      id: `auto-${String(i).padStart(2, '0')}`,
      batch: 'community-auto-demo',
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      id: `small-${i}`,
      batch: 'community-auto-small',
    })),
  ];
  const sharded = discoverMod.shardAutoBatches(manyAuto, 20);
  assert.equal(sharded[0].batch, 'hush-meta');
  assert.equal(sharded.filter((s) => s.batch === 'community-auto-demo-1').length, 20);
  assert.equal(sharded.filter((s) => s.batch === 'community-auto-demo-2').length, 20);
  assert.equal(sharded.filter((s) => s.batch === 'community-auto-demo-3').length, 5);
  assert.equal(sharded.filter((s) => s.batch === 'community-auto-small').length, 5);

  const catalogSiteMod = await import(pathToFileURL(join(root, '.github/scripts/build-catalog-site.mjs')).href);
  const sampleCatalog = catalogSiteMod.buildCatalogData({
    repo: 'shovon05/MorfMotion',
    trackAAssets: ['youtube_21.35.448.apk', 'microg-re_7.6.2.apk'],
    trackARecords: [
      { id: 'microg-re', label: 'MicroG-RE', packageName: 'app.revanced.android.gms', version: '7.6.2', artifact: 'microg-re_7.6.2.apk', patchesRepo: 'MorpheApp/MicroG-RE', patchesTag: '7.6.2', microgRequired: false, description: 'Companion.' },
      { id: 'youtube', label: 'YouTube', packageName: 'com.google.android.youtube', version: '21.35.448', artifact: 'youtube_21.35.448.apk', patchesRepo: 'MorpheApp/morphe-patches', patchesTag: 'v2.6.0', microgRequired: true, description: 'Video.' },
    ],
    trackBRecords: [
      { id: 'discord', label: 'Discord (Neptune Clone)', packageName: 'com.discord', effectivePackageName: 'com.discord.neptune', appVersion: '358.15 - Stable', artifactName: 'discord_358.15---Stable.apk', patchesRepo: 'skmedix/Neptune-Patches', patchesTag: 'v1.22.3', microgRequired: false, notes: 'Discord.' },
    ],
    curatedIds: ['discord'],
  });
  assert.equal(sampleCatalog.counts.total, 3);
  assert.equal(sampleCatalog.counts.favourite, 2);
  assert.equal(sampleCatalog.counts.curated, 1);
  assert.equal(sampleCatalog.counts.presets, 2);
  assert.equal(sampleCatalog.counts.microg, 1);
  assert.equal(sampleCatalog.microgUrl, 'https://github.com/shovon05/MorfMotion/releases/download/auto-release/microg-re_7.6.2.apk');
  assert.equal(sampleCatalog.apps.find((a) => a.id === 'discord').officialUrl, 'https://play.google.com/store/apps/details?id=com.discord');
  assert.ok(sampleCatalog.apps.find((a) => a.id === 'discord').presetUrl.endsWith('/presets/Discord.json'));

  const readmeText = readFileSync(join(root, 'README.md'), 'utf8');
  assert.ok(!readmeText.includes('FAVS_TABLE_START'), 'README should stay concise without redundant download tables');
  assert.ok(!readmeText.includes('PICKS_TABLE_START'), 'README should stay concise without redundant companion tables');
  assert.ok(readmeText.includes('https://shovon05.github.io/MorfMotion/'));
  assert.ok(existsSync(join(root, 'docs/index.html')), 'Searchable web catalog docs/index.html must exist');

  const discordSpec = exploreMod.exploreCatalog.discord;
  const duolingoSpec = exploreMod.exploreCatalog.duolingo;
  const auroraSpec = exploreMod.exploreCatalog['google-photos-aurora'];
  assert.equal(discordSpec?.patchesRepo, 'skmedix/Neptune-Patches');
  assert.equal(discordSpec?.clonedPackageName, 'com.discord.neptune');
  assert.equal(discordSpec?.clonedAppName, 'Discord');
  assert.equal(discordSpec?.optionOverrides?.options?.['Custom branding']?.appName, 'Discord');
  assert.equal(discordSpec?.optionOverrides?.options?.['Custom branding']?.packageName, 'com.discord.neptune');
  assert.equal(duolingoSpec?.patchesRepo, 'k4z3x0r/kazexor-patches');
  assert.ok(!duolingoSpec?.ciSkipReason, 'Duolingo should no longer be skipped on CI');
  assert.equal(auroraSpec?.patchesRepo, 'k4z3x0r/kazexor-patches');
  assert.equal(auroraSpec?.clonedPackageName, 'com.google.android.apps.photos.aurora');

  pass('unit:release-and-patch-helpers');
} catch (err) {
  fail('unit:release-and-patch-helpers', err.message);
}

// Output summary
for (const r of results) {
  const icon = r.ok ? 'PASS' : 'FAIL';
  const suffix = r.detail ? ` (${r.detail})` : '';
  console.log(`[${icon}] ${r.name}${suffix}`);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} check(s) failed out of ${results.length}.`);
  process.exit(1);
}
console.log(`All ${results.length} checks passed.`);
