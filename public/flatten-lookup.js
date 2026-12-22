// flatten-lookup.js
// Browser ES module. Lookup, filtering, and value helpers for Tested/Positive.
// Pure functions — safe to call from anywhere, no DOM, no globals.

// ── Indexing & lookup ─────────────────────────────────────────────

/** Generic index: keyFn → Map(key → row[]). */
export function buildIndex(rows, keyFn = (r) => r.oid) {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  return map;
}

/** First row with this oid, or null. */
export function findByOid(rows, oid) {
  return rows.find((r) => r.oid === oid) || null;
}

/** Every row with this oid (multiple periods after duplication). */
export function findAllByOid(rows, oid) {
  return rows.filter((r) => r.oid === oid);
}

/** First row matching oid (optional) and Period (optional). */
export function findOne(rows, { oid, Period } = {}) {
  return rows.find((r) =>
    (oid    == null || r.oid    === oid) &&
    (Period == null || r.Period === Period)
  ) || null;
}

/** Name search over `Facility`. Case-insensitive substring unless `exact`. */
export function findByFacility(rows, name, { exact = false } = {}) {
  const q = String(name || '').toLowerCase();
  if (!q) return [];
  return rows.filter((r) => {
    const f = (r.Facility || '').toLowerCase();
    return exact ? f === q : f.includes(q);
  });
}

// ── Filtering ─────────────────────────────────────────────────────

/** Filter on any set of field/value pairs. Empty values are ignored. */
export function filterRows(rows, criteria = {}) {
  const keys = Object.keys(criteria).filter(
    (k) => criteria[k] != null && criteria[k] !== ''
  );
  if (keys.length === 0) return rows.slice();
  return rows.filter((r) => keys.every((k) => r[k] === criteria[k]));
}

export const filterByPeriod = (rows, period) =>
  rows.filter((r) => r.Period === period);
export const filterByZone   = (rows, zone)   =>
  rows.filter((r) => r.Zone   === zone);
export const filterByWoreda = (rows, woreda) =>
  rows.filter((r) => r.Woreda === woreda);

/** Sorted distinct values for any column (skips empty). */
export function uniqueValues(rows, key) {
  const set = new Set();
  for (const r of rows) {
    const v = r[key];
    if (v != null && v !== '') set.add(v);
  }
  return [...set].sort();
}

export const distinctPeriods = (rows) => uniqueValues(rows, 'Period');

// ── Value access (Tested / Positive) ─────────────────────────────

const VALUE_FIELDS = new Set(['Tested', 'Positive']);

function assertField(field) {
  if (!VALUE_FIELDS.has(field)) {
    throw new Error(`field must be "Tested" or "Positive", got "${field}"`);
  }
}

/** Read Tested/Positive as a number; null when blank. */
export function getValue(row, field) {
  assertField(field);
  const raw = row[field];
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Write Tested/Positive with validation. Stores as string. */
export function setValue(row, field, value) {
  assertField(field);
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`${field} must be a non-negative number, got "${value}"`);
  }
  if (!Number.isInteger(n)) {
    throw new Error(`${field} must be an integer, got "${value}"`);
  }
  row[field] = String(n);
  return row;
}

/** Set a value on many rows. `valueOrFn` may be a number or a `(row) => number`. */
export function bulkSet(rows, field, valueOrFn) {
  assertField(field);
  let count = 0;
  for (const row of rows) {
    const v = typeof valueOrFn === 'function' ? valueOrFn(row) : valueOrFn;
    if (v == null) continue;
    setValue(row, field, v);
    count++;
  }
  return count;
}

/**
 * Merge incoming records into `rows` by a composite key.
 * incoming: [{ oid, Period, Tested?, Positive?, ... }]
 * Returns { matched, unmatched, updated }.
 */
export function mergeValues(rows, incoming, { keyFields = ['oid', 'Period'] } = {}) {
  if (!Array.isArray(incoming)) throw new Error('incoming must be an array');
  const keyOf = (r) => keyFields.map((k) => r[k] ?? '').join('|');
  const index = buildIndex(rows, keyOf);

  let matched = 0, unmatched = 0, updated = 0;
  for (const rec of incoming) {
    const targets = index.get(keyOf(rec));
    if (!targets) { unmatched++; continue; }
    matched++;
    for (const row of targets) {
      if (rec.Tested   != null && rec.Tested   !== '') { setValue(row, 'Tested',   rec.Tested);   updated++; }
      if (rec.Positive != null && rec.Positive !== '') { setValue(row, 'Positive', rec.Positive); updated++; }
    }
  }
  return { matched, unmatched, updated };
}

// ── Diagnostics ───────────────────────────────────────────────────

/** Rows where `field` is still blank. */
export function missingRows(rows, field) {
  assertField(field);
  return rows.filter((r) => r[field] === '' || r[field] == null);
}

/** Validation errors: negative values, Positive > Tested, etc. */
export function validate(rows) {
  const errors = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const t = getValue(r, 'Tested');
    const p = getValue(r, 'Positive');
    if (t != null && t < 0) {
      errors.push({ index: i, oid: r.oid, Period: r.Period, field: 'Tested', message: 'negative' });
    }
    if (p != null && p < 0) {
      errors.push({ index: i, oid: r.oid, Period: r.Period, field: 'Positive', message: 'negative' });
    }
    if (t != null && p != null && p > t) {
      errors.push({ index: i, oid: r.oid, Period: r.Period, message: 'Positive cannot exceed Tested' });
    }
  }
  return errors;
}

// ── Aggregation ───────────────────────────────────────────────────

export function summary(rows) {
  let tSum = 0, pSum = 0, tCount = 0, pCount = 0, tMissing = 0, pMissing = 0;
  for (const r of rows) {
    const t = getValue(r, 'Tested');
    const p = getValue(r, 'Positive');
    if (t != null) { tSum += t; tCount++; } else tMissing++;
    if (p != null) { pSum += p; pCount++; } else pMissing++;
  }
  return {
    totalRows: rows.length,
    tested:   { count: tCount, sum: tSum, missing: tMissing,
                average: tCount ? tSum / tCount : null },
    positive: { count: pCount, sum: pSum, missing: pMissing,
                average: pCount ? pSum / pCount : null },
  };
}

function groupSummary(rows, keyFn) {
  const groups = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const out = {};
  for (const [k, list] of groups) out[k] = summary(list);
  return out;
}

export const summaryByPeriod = (rows) =>
  groupSummary(rows, (r) => r.Period || '(none)');
export const summaryByZone   = (rows) =>
  groupSummary(rows, (r) => r.Zone   || '(none)');
export const summaryByWoreda = (rows) =>
  groupSummary(rows, (r) => r.Woreda || '(none)');

/** Rows where both Tested and Positive are still blank. */
export function emptyRowCount(rows) {
  let n = 0;
  for (const r of rows) {
    const t = r.Tested, p = r.Positive;
    if ((t === '' || t == null) && (p === '' || p == null)) n++;
  }
  return n;
}