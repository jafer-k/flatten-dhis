// flatten-duplicate.js
// Browser ES module. Expands the live rows so every facility appears once per
// reporting period. Manual trigger only — callers decide when to run it.

// The 11 periods you listed. Add '201801' here if you want the full 12-month
// Nov 2017 → Oct 2018 window.
export const PERIODS = ['201711', '201712', '201801', '201802', '201803', '201804', '201805', '201806', '201807', '201808', '201809', '201810'];

/** True when at least one row already carries a Period. */
export function isDuplicated(rows) {
  return Array.isArray(rows) && rows.some(r => r.Period);
}

/** Sorted list of distinct periods present in `rows`. */
export function distinctPeriods(rows) {
  const set = new Set();
  for (const r of rows) if (r.Period) set.add(r.Period);
  return [...set].sort();
}

/** Count of distinct facilities (unique `oid`) in `rows`. */
export function countUniqueFacilities(rows) {
  const set = new Set();
  for (const r of rows) if (r.oid) set.add(r.oid);
  return set.size;
}

/**
 * Duplicate every facility once per period.
 *
 * Base rows are deduplicated by `oid` (assumes one row per facility before
 * duplication). Returns a new array; the input is not mutated.
 *
 * Refuses to run on already-duplicated rows unless `force: true`, in which
 * case it deduplicates back to base first, then re-expands. That makes
 * re-running safe (idempotent).
 */
export function duplicateForPeriods(rows, { periods = PERIODS, force = false } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('rows must be a non-empty array');
  }
  if (!Array.isArray(periods) || periods.length === 0) {
    throw new Error('periods must be a non-empty array');
  }

  if (rows.some(r => r.Period) && !force) {
    throw new Error(
      'Rows already have periods. Pass { force: true } to re-duplicate.'
    );
  }

  // Dedupe to base rows (one per facility).
  const seen = new Set();
  const base = [];
  for (const row of rows) {
    if (seen.has(row.oid)) continue;
    seen.add(row.oid);
    base.push({ ...row, Period: '' });
  }

  const out = [];
  for (const period of periods) {
    for (const row of base) {
      out.push({ ...row, Period: period });
    }
  }
  return out;
}

/** How many rows the next duplicate call will produce. */
export function estimateDuplicatedCount(rows, periods = PERIODS) {
  return countUniqueFacilities(rows) * periods.length;
}