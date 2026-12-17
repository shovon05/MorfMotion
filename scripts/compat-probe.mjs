#!/usr/bin/env node
// Pre-flight runtime compatibility probe between morphe-cli.jar and a .mpp
// patch bundle. Catches JVM linkage errors (NoSuchMethodError, VerifyError,
// NoClassDefFoundError, etc.) immediately before APK downloads run.

import { execFile } from "node:child_process";
import { appendFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { javaCommand } from "./morphe.mjs";

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

const LINKAGE_PATTERNS = [
  { re: /NoSuchMethodError:.*?\.(\w+)\(/, error: "NoSuchMethodError" },
  { re: /NoClassDefFoundError:.*?L?([\w$/]+);/, error: "NoClassDefFoundError" },
  { re: /IncompatibleClassChangeError/, error: "IncompatibleClassChangeError" },
  { re: /VerifyError/, error: "VerifyError" },
  { re: /LinkageError/, error: "LinkageError" },
];

export function classifyProbeStderr(stderr) {
  const text = String(stderr || "");
  if (!text.trim()) return null;
  for (const { re, error } of LINKAGE_PATTERNS) {
    const match = text.match(re);
    if (match) {
      return {
        kind: "api-mismatch",
        error,
        symbol: match[1] || null,
      };
    }
  }
  if (/(?:Exception|Error:|NoSuchMethod|NoClassDefFound|IncompatibleClassChange|VerifyError|LinkageError|\bFAIL\b)/.test(text)) {
    return { kind: "other-error", error: "runtime-error", symbol: null };
  }
  return null;
}

export async function probeCompatibility({
  cliJar = join(root, ".cache/tools/morphe-cli.jar"),
  patchesMpp = join(root, ".cache/tools/patches.mpp"),
  packages = [],
  javaBin = javaCommand(),
  execImpl = execFileAsync,
} = {}) {
  if (!existsSync(cliJar)) {
    throw new Error(`Morphe CLI jar not found: ${cliJar}`);
  }
  if (!existsSync(patchesMpp)) {
    throw new Error(`Patches bundle not found: ${patchesMpp}`);
  }

  const targets = packages.length ? packages : ["(bundle)"];
  const rows = [];

  for (const pkg of targets) {
    const args = pkg === "(bundle)"
      ? ["-jar", cliJar, "list-patches", "-p", "-v", "--patches", patchesMpp]
      : ["-jar", cliJar, "list-patches", "-p", "-v", "-f", pkg, "--patches", patchesMpp];

    try {
      const res = await execImpl(javaBin, args, { timeout: 45_000, windowsHide: true });
      const cls = classifyProbeStderr(res?.stderr || "");
      rows.push({
        packageName: pkg,
        status: cls ? cls.kind.toUpperCase() : "OK",
        error: cls ? `${cls.error}${cls.symbol ? ` (${cls.symbol})` : ""}` : null,
      });
    } catch (err) {
      const raw = String(err?.stderr || err?.message || err);
      const cls = classifyProbeStderr(raw);
      rows.push({
        packageName: pkg,
        status: cls?.kind === "api-mismatch" ? "API_MISMATCH" : "FAIL",
        error: cls?.kind === "api-mismatch"
          ? `${cls.error}${cls.symbol ? ` (${cls.symbol})` : ""} — update morphe-cli or pin patch release`
          : raw.trim().split(/\r?\n/).slice(0, 3).join(" | "),
      });
    }
  }

  return rows;
}

export function formatProbeSummary(rows) {
  const lines = [
    "### Morphe CLI ↔ Patch Bundle Compatibility Probe",
    "",
    "| Target | Status | Details |",
    "| :--- | :---: | :--- |",
  ];
  for (const row of rows) {
    lines.push(`| \`${row.packageName}\` | ${row.status} | ${row.error ? row.error.replace(/\|/g, "\\|") : "Compatible"} |`);
  }
  return `${lines.join("\n")}\n`;
}

function parseArgs(argv) {
  const opts = {
    cliJar: join(root, ".cache/tools/morphe-cli.jar"),
    patchesMpp: join(root, ".cache/tools/patches.mpp"),
    packages: [],
    summary: process.env.GITHUB_STEP_SUMMARY || "",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--cli" && argv[i + 1]) opts.cliJar = resolve(root, argv[++i]);
    else if (arg === "--patches" && argv[i + 1]) opts.patchesMpp = resolve(root, argv[++i]);
    else if ((arg === "--package" || arg === "--packages") && argv[i + 1]) {
      opts.packages.push(...argv[++i].split(/[,\s]+/).map((s) => s.trim()).filter(Boolean));
    }
  }
  return opts;
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  probeCompatibility(opts).then((rows) => {
    for (const row of rows) {
      if (row.status === "OK") {
        console.log(`[compat] ${row.packageName}: OK`);
      } else {
        console.error(`::error::[compat] ${row.packageName}: ${row.status} — ${row.error}`);
      }
    }
    if (opts.summary) {
      try {
        appendFileSync(opts.summary, `\n${formatProbeSummary(rows)}\n`);
      } catch {}
    }
    if (rows.some((row) => row.status !== "OK")) {
      process.exit(1);
    }
  }).catch((err) => {
    console.error(`compat-probe failed: ${err.message}`);
    process.exit(1);
  });
}
