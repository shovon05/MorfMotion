#!/usr/bin/env node
// Determines whether a GitHub Actions scheduled run falls on the 15th or the
// exact last calendar day of the month in Asia/Dhaka (UTC+6), with tolerance
// for runner queue delays past local midnight.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DHAKA_OFFSET_MINUTES = 6 * 60;
const CRON_JITTER_TOLERANCE_MINUTES = 3 * 60;

export function isScheduledBuildDay(now = new Date(), { mode = 'bimonthly' } = {}) {
  const timestamp = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(timestamp)) {
    throw new Error(`Invalid timestamp provided to schedule guard: ${now}`);
  }

  // Track A triggers at 17:50 UTC (23:50 Asia/Dhaka); Track B triggers at 08:00 UTC
  // (14:00 Asia/Dhaka). Subtracting a 3h jitter window keeps both aligned to their date.
  const dhakaNow = new Date(timestamp + DHAKA_OFFSET_MINUTES * 60_000);
  const nominalTrigger = new Date(timestamp + (DHAKA_OFFSET_MINUTES - CRON_JITTER_TOLERANCE_MINUTES) * 60_000);

  const year = nominalTrigger.getUTCFullYear();
  const month = nominalTrigger.getUTCMonth();
  const day = nominalTrigger.getUTCDate();

  const isTargetDate = (d) => {
    const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    const isFifteenthDate = d.getUTCDate() === 15;
    const isLastDay = d.getUTCDate() === lastDay;
    return mode === 'month-end' ? isLastDay : (isFifteenthDate || isLastDay);
  };

  const isFifteenth = day === 15;
  const nominalLastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const isLastDayOfMonth = day === nominalLastDay;
  const evaluatedDate = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const dhakaTimestamp = `${dhakaNow.toISOString().slice(0, 19)}+06:00`;

  let reason;
  if (mode === 'month-end') {
    reason = isLastDayOfMonth
      ? `last day of month (${evaluatedDate}, Asia/Dhaka)`
      : `not last day of month (${evaluatedDate}, Asia/Dhaka)`;
  } else if (isFifteenth) {
    reason = `15th of month (${evaluatedDate}, Asia/Dhaka)`;
  } else if (isLastDayOfMonth) {
    reason = `last day of month (${evaluatedDate}, Asia/Dhaka)`;
  } else {
    reason = `not 15th or last day of month (${evaluatedDate}, Asia/Dhaka)`;
  }

  // Runner queue delays can push execution hours past the nominal trigger,
  // across Dhaka midnight. Also accept runs within a bounded window after
  // a scheduled trigger instant (bimonthly 17:50Z, month-end 08:00Z on the
  // target date), so a delayed 15th/month-end run is not silently skipped
  // for a whole cycle — without false-firing on ordinary days like the 1st.
  const [schedHour, schedMinute] = mode === 'month-end' ? [8, 0] : [17, 50];
  const withinDelayWindow = [0, -1].some((deltaDays) => {
    const base = new Date(Date.UTC(
      dhakaNow.getUTCFullYear(), dhakaNow.getUTCMonth(), dhakaNow.getUTCDate() + deltaDays,
    ));
    if (!isTargetDate(base)) return false;
    const scheduled = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), schedHour, schedMinute);
    const diffMs = timestamp - scheduled;
    return diffMs >= -CRON_JITTER_TOLERANCE_MINUTES * 60_000 && diffMs <= 6 * 60 * 60_000;
  });
  const jitterDue = [nominalTrigger, dhakaNow].some(isTargetDate) || withinDelayWindow;
  const due = jitterDue;
  const nominalDue = mode === 'month-end' ? isLastDayOfMonth : (isFifteenth || isLastDayOfMonth);
  if (due && !nominalDue) {
    reason = `target day within runner jitter window (nominal ${evaluatedDate}, Asia/Dhaka)`;
  }
  return {
    due,
    mode,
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
  const args = process.argv.slice(2);
  const modeIdx = args.indexOf('--mode');
  const mode = modeIdx !== -1 && args[modeIdx + 1] ? args[modeIdx + 1] : 'bimonthly';
  const argDate = args.find((a, idx) => !a.startsWith('-') && (modeIdx === -1 || idx !== modeIdx + 1));
  const result = isScheduledBuildDay(argDate ? new Date(argDate) : new Date(), { mode });
  console.log(JSON.stringify(result));
  if (!result.due && args.includes('--exit-nonzero')) {
    process.exit(1);
  }
}
