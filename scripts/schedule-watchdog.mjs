#!/usr/bin/env node
// Schedule watchdog: GitHub occasionally drops scheduled workflow runs
// (best-effort delivery), which would silently skip a whole build cycle.
// This runs every 3 hours, checks whether a build is due (same target
// days as .github/scripts/schedule-guard.mjs), and dispatches it via the
// workflows API if no recent run exists. Native schedules stay enabled;
// the 12h recent-run dedupe makes the two mechanisms compose safely.
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isScheduledBuildDay } from "../.github/scripts/schedule-guard.mjs";

export const TRACKS = [
  { key: "trackA", workflow: "sync-and-build.yml", mode: "bimonthly", hour: 17, minute: 50 },
  { key: "trackB", workflow: "explore-build.yml", mode: "month-end", hour: 8, minute: 0 },
];

const DHAKA_OFFSET_MS = 6 * 60 * 60_000;
const EARLY_MS = 30 * 60_000;
const LATE_MS = 12 * 60 * 60_000;
const RECENT_MS = 12 * 60 * 60_000;

function isTargetDay(date, mode) {
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  return mode === "month-end"
    ? date.getUTCDate() === lastDay
    : date.getUTCDate() === 15 || date.getUTCDate() === lastDay;
}

export function planDispatches(now, lastRunAtByKey = {}) {
  const ts = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(ts)) return [];
  const dhaka = new Date(ts + DHAKA_OFFSET_MS);
  const actions = [];
  for (const track of TRACKS) {
    let scheduled = null;
    for (const delta of [0, -1]) {
      const date = new Date(Date.UTC(dhaka.getUTCFullYear(), dhaka.getUTCMonth(), dhaka.getUTCDate() + delta));
      if (!isTargetDay(date, track.mode)) continue;
      const candidate = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), track.hour, track.minute);
      if (ts >= candidate - EARLY_MS && ts <= candidate + LATE_MS) {
        scheduled = candidate;
        break;
      }
    }
    if (scheduled === null) continue;
    const last = lastRunAtByKey[track.key] ? new Date(lastRunAtByKey[track.key]).getTime() : null;
    if (last !== null && Number.isFinite(last) && ts - last < RECENT_MS) continue;
    actions.push({ key: track.key, workflow: track.workflow, scheduledAt: new Date(scheduled).toISOString() });
  }
  return actions;
}

function lastRunAt(workflow) {
  try {
    const out = execFileSync(
      "gh",
      ["run", "list", "--workflow", workflow, "--limit", "5", "--json", "createdAt"],
      { encoding: "utf8", timeout: 60_000 },
    );
    const runs = JSON.parse(out);
    return runs?.[0]?.createdAt || null;
  } catch (err) {
    console.warn(`watchdog: could not list runs for ${workflow}: ${err.message}`);
    return null;
  }
}

function main() {
  const nowOverride = process.env.WATCHDOG_NOW_ISO ? new Date(process.env.WATCHDOG_NOW_ISO) : new Date();
  const dryRun = ["1", "true", "yes"].includes(String(process.env.WATCHDOG_DRY_RUN || "").toLowerCase());
  const guardA = isScheduledBuildDay(nowOverride, { mode: "bimonthly" });
  const guardB = isScheduledBuildDay(nowOverride, { mode: "month-end" });
  console.log(`watchdog: now=${nowOverride.toISOString()} trackA_due=${guardA.due} trackB_due=${guardB.due} dry_run=${dryRun}`);

  const lastRuns = {};
  for (const track of TRACKS) {
    lastRuns[track.key] = lastRunAt(track.workflow);
    console.log(`watchdog: ${track.key} (${track.workflow}) last run: ${lastRuns[track.key] || "none"}`);
  }

  const actions = planDispatches(nowOverride, lastRuns);
  if (!actions.length) {
    console.log("watchdog: nothing due, or a recent run already covers it. Done.");
    return;
  }
  for (const action of actions) {
    console.log(`watchdog: dispatching ${action.workflow} (scheduled ${action.scheduledAt})${dryRun ? " [dry-run]" : ""}`);
    if (!dryRun) {
      execFileSync("gh", ["workflow", "run", action.workflow, "--ref", "main"], { stdio: "inherit", timeout: 120_000 });
    }
  }
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  main();
}
