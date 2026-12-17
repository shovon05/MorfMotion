#!/usr/bin/env node
// Verifies original stock APKs (and every split inside bundles) against
// pinned developer signing certificate digests in config/apk-signers.json
// using com.android.apksig.ApkVerifier bundled in morphe-cli.jar.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const DEFAULT_SIGNERS_PATH = join(root, "config/apk-signers.json");

export function signerInspectorJavaSource() {
  return [
    "import com.android.apksig.ApkVerifier;",
    "import com.android.apksig.SigningCertificateLineage;",
    "import java.io.File;",
    "import java.nio.charset.StandardCharsets;",
    "import java.security.MessageDigest;",
    "import java.security.cert.X509Certificate;",
    "import java.util.ArrayList;",
    "import java.util.Base64;",
    "import java.util.LinkedHashSet;",
    "import java.util.List;",
    "import java.util.Set;",
    "",
    "public final class InputSignerDigests {",
    "  public static void main(String[] args) throws Exception {",
    "    if (args.length == 0) {",
    "      System.err.println(\"usage: InputSignerDigests <apk>...\");",
    "      System.exit(2);",
    "    }",
    "    for (int i = 0; i < args.length; i++) {",
    "      System.out.println(\"apk \" + i);",
    "      try {",
    "        report(new ApkVerifier.Builder(new File(args[i])).build().verify());",
    "      } catch (Exception e) {",
    "        System.out.println(\"error \" + b64(String.valueOf(e)));",
    "      }",
    "    }",
    "  }",
    "",
    "  private static void report(ApkVerifier.Result result) throws Exception {",
    "    if (!result.isVerified()) {",
    "      System.out.println(\"error \" + b64(\"DOES NOT VERIFY: \" + result.getAllErrors()));",
    "      return;",
    "    }",
    "    List<X509Certificate> certs = new ArrayList<>(result.getSignerCertificates());",
    "    for (ApkVerifier.Result.V1SchemeSignerInfo s : result.getV1SchemeSigners()) certs.add(s.getCertificate());",
    "    for (ApkVerifier.Result.V2SchemeSignerInfo s : result.getV2SchemeSigners()) certs.add(s.getCertificate());",
    "    for (ApkVerifier.Result.V3SchemeSignerInfo s : result.getV3SchemeSigners()) certs.add(s.getCertificate());",
    "    for (ApkVerifier.Result.V3SchemeSignerInfo s : result.getV31SchemeSigners()) certs.add(s.getCertificate());",
    "    SigningCertificateLineage lineage = result.getSigningCertificateLineage();",
    "    if (lineage != null) certs.addAll(lineage.getCertificatesInLineage());",
    "    Set<String> digests = new LinkedHashSet<>();",
    "    for (X509Certificate cert : certs) {",
    "      if (cert != null) digests.add(hex(MessageDigest.getInstance(\"SHA-256\").digest(cert.getEncoded())));",
    "    }",
    "    for (String d : digests) System.out.println(\"sha256 \" + d);",
    "    if (!certs.isEmpty() && certs.get(0) != null) {",
    "      System.out.println(\"subject \" + b64(certs.get(0).getSubjectX500Principal().getName()));",
    "    }",
    "  }",
    "",
    "  private static String b64(String value) {",
    "    return Base64.getEncoder().encodeToString(value.getBytes(StandardCharsets.UTF_8));",
    "  }",
    "",
    "  private static String hex(byte[] bytes) {",
    "    StringBuilder sb = new StringBuilder(bytes.length * 2);",
    "    for (byte b : bytes) sb.append(String.format(\"%02x\", b));",
    "    return sb.toString();",
    "  }",
    "}",
  ].join("\n");
}

export function parseSignerInspectorOutput(stdout, count) {
  const results = [];
  let current = null;
  const decode = (b64) => Buffer.from(b64, "base64").toString("utf8");
  for (const rawLine of String(stdout || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    let m;
    if ((m = /^apk (\d+)$/.exec(line)) && Number(m[1]) === results.length) {
      current = { sha256: [], subject: "", error: null };
      results.push(current);
    } else if (current && (m = /^sha256 ([0-9a-f]{64})$/.exec(line))) {
      if (!current.sha256.includes(m[1])) current.sha256.push(m[1]);
    } else if (current && (m = /^subject ([A-Za-z0-9+/]*={0,2})$/.exec(line))) {
      current.subject = decode(m[1]);
    } else if (current && (m = /^error ([A-Za-z0-9+/]*={0,2})$/.exec(line))) {
      current.error = decode(m[1]) || "verification failed";
    } else {
      throw new Error(`Unexpected InputSignerDigests output: ${JSON.stringify(line.slice(0, 80))}`);
    }
  }
  if (results.length !== count) {
    throw new Error(`InputSignerDigests reported ${results.length} of ${count} APKs`);
  }
  return results;
}

export function knownSignerDigests(signers, packageName) {
  const entry = signers && Object.prototype.hasOwnProperty.call(signers, packageName) ? signers[packageName] : null;
  return Array.isArray(entry?.sha256)
    ? entry.sha256.map((digest) => String(digest || "").trim().toLowerCase()).filter((d) => /^[0-9a-f]{64}$/.test(d))
    : [];
}

export function judgeSignerDigests(signers, packageName, digests) {
  const known = knownSignerDigests(signers, packageName);
  if (!known.length) {
    return { ok: true, skipped: true, known, got: digests, matched: null };
  }
  const matched = digests.find((digest) => known.includes(digest)) || null;
  return { ok: Boolean(matched), skipped: false, known, got: digests, matched };
}

export function loadSignerRegistry(filePath = DEFAULT_SIGNERS_PATH) {
  if (!existsSync(filePath)) {
    throw new Error(`Signer registry missing: ${filePath}`);
  }
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function ensureCompiledInspector(cliJar, javaBin, javacBin) {
  const cacheDir = join(root, ".cache/tools/signer");
  mkdirSync(cacheDir, { recursive: true });
  const srcPath = join(cacheDir, "InputSignerDigests.java");
  const classPath = join(cacheDir, "InputSignerDigests.class");
  const source = `${signerInspectorJavaSource()}\n`;
  if (!existsSync(srcPath) || readFileSync(srcPath, "utf8") !== source || !existsSync(classPath)) {
    writeFileSync(srcPath, source);
    const compile = spawnSync(javacBin, ["-cp", cliJar, "-d", cacheDir, srcPath], { encoding: "utf8" });
    if (compile.status !== 0) {
      throw new Error(`InputSignerDigests compilation failed: ${(compile.stderr || compile.stdout || "").trim()}`);
    }
  }
  return cacheDir;
}

function listBundleApkEntries(archivePath, pythonBin) {
  const res = spawnSync(
    pythonBin,
    [
      "-B",
      "-c",
      "import json, sys, zipfile\n"
      + "with zipfile.ZipFile(sys.argv[1], 'r') as z:\n"
      + "    names = z.namelist()\n"
      + "    is_bundle = 'AndroidManifest.xml' not in names\n"
      + "    apks = [n for n in names if n.lower().endswith('.apk') and not n.endswith('/')]\n"
      + "    print(json.dumps({'isBundle': is_bundle, 'apks': apks}))\n",
      archivePath,
    ],
    { encoding: "utf8" },
  );
  if (res.status !== 0) {
    throw new Error(`Could not inspect archive ${basename(archivePath)}: ${(res.stderr || res.stdout || "").trim()}`);
  }
  return JSON.parse(res.stdout);
}

function extractBundleApks(archivePath, entries, destDir, pythonBin) {
  const res = spawnSync(
    pythonBin,
    [
      "-B",
      "-c",
      "import json, os, sys, zipfile\n"
      + "out = []\n"
      + "with zipfile.ZipFile(sys.argv[1], 'r') as z:\n"
      + "    for idx, name in enumerate(json.loads(sys.argv[2])):\n"
      + "        target = os.path.join(sys.argv[3], f'{idx}.apk')\n"
      + "        with open(target, 'wb') as f: f.write(z.read(name))\n"
      + "        out.append(target)\n"
      + "print(json.dumps(out))\n",
      archivePath,
      JSON.stringify(entries),
      destDir,
    ],
    { encoding: "utf8" },
  );
  if (res.status !== 0) {
    throw new Error(`Could not extract bundle APKs from ${basename(archivePath)}: ${(res.stderr || res.stdout || "").trim()}`);
  }
  return JSON.parse(res.stdout);
}

function pickBaseApkEntry(entries) {
  return entries.find((n) => /(?:^|\/)base\.apk$/i.test(n))
    || entries.find((n) => !/split|config\./i.test(n))
    || entries[0]
    || null;
}

export function verifyInputApkSigner({
  file,
  packageName,
  cliJar,
  javaBin = "java",
  javacBin = "javac",
  pythonBin = "python3",
  signers = loadSignerRegistry(),
  requireKnownSigner = false,
  log = console.log,
}) {
  if (!existsSync(file)) {
    throw new Error(`Input file does not exist for signer verification: ${file}`);
  }
  const known = knownSignerDigests(signers, packageName);
  if (!known.length && requireKnownSigner) {
    throw new Error(`No trusted signer digest listed for ${packageName} in config/apk-signers.json`);
  }

  const info = listBundleApkEntries(file, pythonBin);
  const classDir = ensureCompiledInspector(cliJar, javaBin, javacBin);
  const classpath = process.platform === "win32" ? `${cliJar};${classDir}` : `${cliJar}:${classDir}`;

  const inspectTargets = (targets) => {
    const run = spawnSync(javaBin, ["-cp", classpath, "InputSignerDigests", ...targets], {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
    if (run.status !== 0) {
      throw new Error(`InputSignerDigests failed (${run.status}): ${(run.stderr || run.stdout || "").trim()}`);
    }
    return parseSignerInspectorOutput(run.stdout, targets.length);
  };

  if (!known.length) {
    let certInfo;
    if (!info.isBundle) {
      [certInfo] = inspectTargets([file]);
    } else {
      const baseEntry = pickBaseApkEntry(info.apks);
      if (!baseEntry) {
        log(`[signer] ${packageName}: no base APK found inside ${basename(file)}; skipping unlisted signer report.`);
        return { skipped: true, ok: true, entry: null };
      }
      const tempDir = mkdtempSync(join(tmpdir(), "morfmotion-signer-"));
      try {
        const extracted = extractBundleApks(file, [baseEntry], tempDir, pythonBin);
        [certInfo] = inspectTargets(extracted);
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    }
    if (certInfo.error || !certInfo.sha256.length) {
      log(`[signer] ${packageName}: unlisted signer could not be read (${certInfo.error || "no certs"}).`);
      return { skipped: true, ok: true, entry: null };
    }
    const entry = { sha256: certInfo.sha256, ...(certInfo.subject ? { subject: certInfo.subject } : {}) };
    log(`[signer] ${packageName} (unlisted in config/apk-signers.json) signed by ${certInfo.sha256.join(", ")}`);
    return { skipped: true, ok: true, entry };
  }

  if (!info.isBundle) {
    const [certInfo] = inspectTargets([file]);
    if (certInfo.error) {
      throw new Error(`${basename(file)} failed APK signature verification: ${certInfo.error}`);
    }
    const verdict = judgeSignerDigests(signers, packageName, certInfo.sha256);
    if (!verdict.ok) {
      throw new Error(
        `${basename(file)} signer mismatch for ${packageName}: got [${verdict.got.join(", ")}], expected one of [${verdict.known.join(", ")}]`,
      );
    }
    log(`[signer] Verified developer certificate for ${packageName} (${verdict.matched})`);
    return { skipped: false, ok: true, matched: verdict.matched };
  }

  if (!info.apks.length) {
    throw new Error(`Bundle ${basename(file)} contains no APK entries to verify`);
  }
  const tempDir = mkdtempSync(join(tmpdir(), "morfmotion-signer-"));
  let matchedDigest = null;
  try {
    const extracted = extractBundleApks(file, info.apks, tempDir, pythonBin);
    const reports = inspectTargets(extracted);
    reports.forEach((report, idx) => {
      const entryName = info.apks[idx];
      if (report.error) {
        throw new Error(`${basename(file)} (${entryName}) failed APK signature verification: ${report.error}`);
      }
      const verdict = judgeSignerDigests(signers, packageName, report.sha256);
      if (!verdict.ok) {
        throw new Error(
          `${basename(file)} (${entryName}) signer mismatch for ${packageName}: got [${verdict.got.join(", ")}], expected one of [${verdict.known.join(", ")}]`,
        );
      }
      matchedDigest = verdict.matched;
    });
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
  log(`[signer] Verified developer certificate on all ${info.apks.length} APK(s) in ${basename(file)} (${matchedDigest})`);
  return { skipped: false, ok: true, matched: matchedDigest };
}
