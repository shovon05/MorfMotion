#!/usr/bin/env node
// Determines whether a GitHub Actions scheduled run falls on the 15th or the
// exact last calendar day of the month in Asia/Dhaka (UTC+6), with tolerance
// for runner queue delays past local midnight.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DHAKA_OFFSET_MINUTES = 6 * 60;
const CRON_JITTER_TOLERANCE_MINUTES = 3 * 60;

export function isScheduledBuildDay(now = new Date()) {
  const timestamp = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(timestamp)) {
    throw new Error(`Invalid timestamp provided to schedule guard: ${now}`);
  }

  // Cron fires at 17:50 UTC (23:50 Asia/Dhaka). Subtracting a 3h jitter window
  // keeps runs queued past 00:00 BST mapped to their intended trigger date.
  const dhakaNow = new Date(timestamp + DHAKA_OFFSET_MINUTES * 60_000);
  const nominalTrigger = new Date(timestamp + (DHAKA_OFFSET_MINUTES - CRON_JITTER_TOLERANCE_MINUTES) * 60_000);

  const year = nominalTrigger.getUTCFullYear();
  const month = nominalTrigger.getUTCMonth();
  const day = nominalTrigger.getUTCDate();
  const tomorrow = new Date(Date.UTC(year, month, day + 1));

  const isFifteenth = day === 15;
  const isLastDayOfMonth = tomorrow.getUTCDate() === 1;
  const evaluatedDate = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const dhakaTimestamp = `${dhakaNow.toISOString().slice(0, 19)}+06:00`;

  let reason;
  if (isFifteenth) {
    reason = `15th of month (${evaluatedDate}, Asia/Dhaka)`;
  } else if (isLastDayOfMonth) {
    reason = `last day of month (${evaluatedDate}, Asia/Dhaka)`;
  } else {
    reason = `not 15th or last day of month (${evaluatedDate}, Asia/Dhaka)`;
  }

  return {
    due: isFifteenth || isLastDayOfMonth,
    evaluatedDate,
    dhakaTimestamp,
    isFifteenth,
    isLastDayOfMonth,
    reason,
  };
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  const argDate = process.argv[2];
  const result = isScheduledBuildDay(argDate ? new Date(argDate) : new Date());
  console.log(JSON.stringify(result));
  if (!result.due && process.argv.includes('--exit-nonzero')) {
    process.exit(1);
  }
}
