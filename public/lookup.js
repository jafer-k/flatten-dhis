// flatten-lookup.js
// Browser ES module. Lookup, filtering, value access, and targeted updates
// for Tested / Positive. Pure functions — safe to call from anywhere, no DOM.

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

function assertValueField(field) {
  if (!VALUE_FIELDS.has(field)) {
    throw new Error(`field must be "Tested" or "Positive", got "${field}"`);
  }
}

/** Read Tested/Positive as a number; null when blank. */
export function getValue(row, field) {
  assertValueField(field);
  const raw = row[field];
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Write Tested/Positive with validation. Empty clears the field. */
export function setValue(row, field, value) {
  assertValueField(field);
  if (value === '' || value == null) {
    row[field] = '';
    return row;
  }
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
  assertValueField(field);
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
export function mergeValuesOLD(rows, incoming, { keyFields = ['oid', 'Period'] } = {}) {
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


/**
 * Merge incoming records into `rows` by a composite key.
 * incoming: [{ oid, Period, Tested?, Positive?, ... }]
 *
 * `updated` counts **rows** whose Tested or Positive actually changed —
 * not the number of field writes. A row that gets both Tested and Positive
 * applied counts once. Re-applying the same value is not a change and is
 * not counted.
 *
 * Returns { matched, unmatched, updated }:
 *   matched   — incoming records that hit at least one target row
 *   unmatched — incoming records that hit no target row
 *   updated   — target rows whose Tested or Positive value actually changed
 */
export function mergeValues(rows, incoming, { keyFields = ['oid', 'Period'] } = {}) {
  if (!Array.isArray(incoming)) throw new Error('incoming must be an array');
  const keyOf = (r) => keyFields.map((k) => r[k] ?? '').join('|');
  const index = buildIndex(rows, keyOf);

  const norm = (v) => (v == null ? '' : String(v));

  let matched = 0, unmatched = 0, updated = 0;

  for (const rec of incoming) {
    const targets = index.get(keyOf(rec));
    if (!targets) { unmatched++; continue; }
    matched++;

    for (const row of targets) {
      let rowChanged = false;

      if (rec.Tested != null && rec.Tested !== '' &&
          norm(rec.Tested) !== norm(row.Tested)) {
        setValue(row, 'Tested', rec.Tested);
        rowChanged = true;
      }
      if (rec.Positive != null && rec.Positive !== '' &&
          norm(rec.Positive) !== norm(row.Positive)) {
        setValue(row, 'Positive', rec.Positive);
        rowChanged = true;
      }

      if (rowChanged) updated++;
    }
  }

  return { matched, unmatched, updated };
}

// ── Diagnostics ───────────────────────────────────────────────────

/** Rows where `field` is still blank. */
export function missingRows(rows, field) {
  assertValueField(field);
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

// ── Targeted updates ──────────────────────────────────────────────
//
// All update helpers return:
//   { matched, updated, changes }
//   matched — rows that passed the oid(+period) filter
//   updated — rows actually modified (same as matched here)
//   changes — [{ row, oid, before, after }] for logging / audit

function toOidSet(oidOrOids) {
  if (Array.isArray(oidOrOids)) return new Set(oidOrOids.filter(Boolean));
  if (typeof oidOrOids === 'string' && oidOrOids) return new Set([oidOrOids]);
  return new Set();
}

function validateNumeric(field, value) {
  if (value == null || value === '') return;   // empty clears the field
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`${field} must be a non-negative number, got "${value}"`);
  }
  if (!Number.isInteger(n)) {
    throw new Error(`${field} must be an integer, got "${value}"`);
  }
}

/** Count how many rows would match a given oid + optional period filter. */
export function countMatches(rows, oidOrOids, { period } = {}) {
  if (!Array.isArray(rows)) throw new Error('rows must be an array');
  const oids = toOidSet(oidOrOids);
  if (oids.size === 0) return 0;
  const hasPeriodFilter = period != null;
  let count = 0;
  for (const row of rows) {
    if (!oids.has(row.oid)) continue;
    if (hasPeriodFilter && row.Period !== period) continue;
    count++;
  }
  return count;
}

/**
 * Case 1 — find by oid(s) and update Period, Tested, Positive at once.
 *
 * `updates` may contain any subset of `{ Period?, Tested?, Positive? }`.
 * Optionally filter target rows by `currentPeriod` (only rows whose existing
 * Period matches are updated). Omit `currentPeriod` to update all rows for
 * the given oid(s).
 *
 * @example Assign period + values to one facility (pre-dup):
 *   updateByOid(rows, 'GU31KziPbk5',
 *               { Period: '201711', Tested: 42, Positive: 3 })
 *
 * @example Reassign a facility's 201711 row to 201712 (typo fix):
 *   updateByOid(rows, 'GU31KziPbk5',
 *               { Period: '201712' },
 *               { currentPeriod: '201711' })
 *
 * @example Batch — many facilities, same period:
 *   updateByOid(rows, ['oid1', 'oid2', 'oid3'],
 *               { Tested: 10, Positive: 1 },
 *               { currentPeriod: '201711' })
 */
export function updateByOid(rows, oidOrOids, updates = {}, { currentPeriod } = {}) {
  if (!Array.isArray(rows)) throw new Error('rows must be an array');
  const oids = toOidSet(oidOrOids);
  if (oids.size === 0) return { matched: 0, updated: 0, changes: [] };

  const hasPeriodUpdate   = Object.prototype.hasOwnProperty.call(updates, 'Period');
  const hasTestedUpdate   = Object.prototype.hasOwnProperty.call(updates, 'Tested');
  const hasPositiveUpdate = Object.prototype.hasOwnProperty.call(updates, 'Positive');

  if (!hasPeriodUpdate && !hasTestedUpdate && !hasPositiveUpdate) {
    return { matched: 0, updated: 0, changes: [] };
  }

  // Validate upfront so a bad call fails before any mutation.
  if (hasTestedUpdate)   validateNumeric('Tested',   updates.Tested);
  if (hasPositiveUpdate) validateNumeric('Positive', updates.Positive);

  const hasPeriodFilter = currentPeriod != null;
  const changes = [];

  for (const row of rows) {
    if (!oids.has(row.oid)) continue;
    if (hasPeriodFilter && row.Period !== currentPeriod) continue;

    const before = {
      Period:   row.Period   ?? '',
      Tested:   row.Tested   ?? '',
      Positive: row.Positive ?? '',
    };

    if (hasPeriodUpdate) {
      row.Period = updates.Period == null ? '' : String(updates.Period);
    }
    if (hasTestedUpdate) {
      row.Tested = updates.Tested === '' || updates.Tested == null
        ? ''
        : String(Number(updates.Tested));
    }
    if (hasPositiveUpdate) {
      row.Positive = updates.Positive === '' || updates.Positive == null
        ? ''
        : String(Number(updates.Positive));
    }

    changes.push({
      row,
      oid: row.oid,
      before,
      after: {
        Period:   row.Period,
        Tested:   row.Tested,
        Positive: row.Positive,
      },
    });
  }

  return { matched: changes.length, updated: changes.length, changes };
}

/**
 * Case 2 — find by (oid, period) and update BOTH Tested and Positive.
 * `oidOrOids` may be a single oid (single-row) or an array (multi-row).
 *
 * @example Single facility, single period:
 *   updateTestedPositive(rows, 'GU31KziPbk5', '201711', { Tested: 42, Positive: 3 })
 *
 * @example Multiple facilities, one period:
 *   updateTestedPositive(rows, ['oid1', 'oid2'], '201711',
 *                        { Tested: 10, Positive: 1 })
 *
 * @example Partial — update only Tested if Positive omitted from values:
 *   updateTestedPositive(rows, 'GU31KziPbk5', '201711', { Tested: 42 })
 */
export function updateTestedPositive(rows, oidOrOids, period, values = {}) {
  const updates = {};
  if (Object.prototype.hasOwnProperty.call(values, 'Tested'))
    updates.Tested = values.Tested;
  if (Object.prototype.hasOwnProperty.call(values, 'Positive'))
    updates.Positive = values.Positive;
  return updateByOid(rows, oidOrOids, updates, { currentPeriod: period });
}

/**
 * Case 3 — find by (oid, period) and update Tested only.
 *
 * @example
 *   updateTested(rows, 'GU31KziPbk5', '201711', 42)
 *   updateTested(rows, ['oid1', 'oid2'], '201711', 10)
 */
export function updateTested(rows, oidOrOids, period, value) {
  return updateByOid(rows, oidOrOids, { Tested: value }, { currentPeriod: period });
}

/**
 * Case 4 — find by (oid, period) and update Positive only.
 *
 * @example
 *   updatePositive(rows, 'GU31KziPbk5', '201711', 3)
 *   updatePositive(rows, ['oid1', 'oid2'], '201711', 1)
 */
export function updatePositive(rows, oidOrOids, period, value) {
  return updateByOid(rows, oidOrOids, { Positive: value }, { currentPeriod: period });
}