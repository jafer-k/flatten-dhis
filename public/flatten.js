// flatten.js
// Browser ES module. Turns the cascade JSON into a flat facility table.
// Columns: oid, Zone, Woreda, Facility, Type, Ownership, Period, Tested, Positive
//
// - oid       : facility's oid (JSON "oid") — the lookup key
// - Zone      : zone name (may be empty for facilities outside any zone)
// - Woreda    : woreda / town administration name
// - Facility  : facility name from the JSON
// - Type      : inferred from JSON "org" and facility name
// - Ownership : left blank (not present in the JSON)
// - Period / Tested / Positive : left blank (populated downstream)

export const COLUMNS = [
  'oid', 'Zone', 'Woreda', 'Facility', 'Type', 'Ownership',
  'Period', 'Tested', 'Positive',
];

// A leaf level-4 node whose name looks like a facility is treated as one
// (e.g. "Mizan Teppi university Teaching Hospital" in the sample).
const FACILITY_PATTERN = /(hospital|health\s*(center|centre|post)|clinic)/i;

/**
 * Infer facility type.
 * org === 'phcu' short-circuits; otherwise infer from the name.
 */
function inferType(node) {
  if (node.org === 'phcu') return 'PHCU';
  const name = (node.name || '').toLowerCase();
  if (/health\s*(center|centre)/.test(name)) return 'Health Center';
  if (/health\s*post/.test(name)) return 'Health Post';
  if (/hospital/.test(name)) return 'Hospital';
  if (/clinic/.test(name)) return 'Clinic';
  return 'Other';
}

/**
 * Walk the cascade JSON and return one flat row per facility.
 * Ancestor zone + woreda are carried down the traversal and restored
 * on unwind, so rows always have the right context.
 */
export function flattenToRows(root) {
  if (!root || typeof root !== 'object') {
    throw new Error('Root JSON must be an object');
  }
  const rows = [];
  let zone = '';
  let woreda = '';
  
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    
    const prevZone = zone;
    const prevWoreda = woreda;
    
    if (node.org === 'zone') zone = node.name || '';
    if (node.org === 'woreda') woreda = node.name || '';
    
    const isFacility = node.org === 'facility';
    const isFacilityLikeWoreda =
      node.org === 'woreda' &&
      (!node.children || node.children.length === 0) &&
      FACILITY_PATTERN.test(node.name || '');
    
    if (isFacility) {
      rows.push({
        oid: node.oid || '',
        Zone: zone,
        Woreda: woreda,
        Facility: node.name || '',
        Type: inferType(node),
        Ownership: '',
        Period: '',
        Tested: '',
        Positive: '',
      });
    } else if (isFacilityLikeWoreda) {
      rows.push({
        oid: node.oid || '',
        Zone: zone,
        Woreda: node.name || '',
        Facility: node.name || '',
        Type: inferType(node),
        Ownership: '',
        Period: '',
        Tested: '',
        Positive: '',
      });
    }
    
    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child);
    }
    
    zone = prevZone;
    woreda = prevWoreda;
  };
  
  walk(root);
  return rows;
}

// ── Summary stat helpers ──────────────────────────────────────────────

/**
 * Comprehensive stats about a flat row set. Pure function — works
 * anywhere (Node, browser, worker).
 */
export function summarize(rows) {
  const zoneSet = new Set();
  const woredaSet = new Set();
  const typeCounts = {};
  const ownershipCounts = {};
  
  for (const row of rows) {
    if (row.Zone) zoneSet.add(row.Zone);
    if (row.Woreda) woredaSet.add(row.Woreda);
    if (row.Type) typeCounts[row.Type] = (typeCounts[row.Type] || 0) + 1;
    if (row.Ownership) {
      ownershipCounts[row.Ownership] = (ownershipCounts[row.Ownership] || 0) + 1;
    }
  }
  
  return {
    totalFacilities: rows.length,
    uniqueZones: zoneSet.size,
    uniqueWoredas: woredaSet.size,
    distinctTypes: Object.keys(typeCounts).length,
    typeBreakdown: typeCounts,
    ownershipBreakdown: ownershipCounts,
  };
}

/** Generic counter: count rows by any column value (skips empty). */
export function countBy(rows, key) {
  const out = {};
  for (const row of rows) {
    const v = row[key];
    if (v == null || v === '') continue;
    out[v] = (out[v] || 0) + 1;
  }
  return out;
}

/** Sorted unique values for any column (skips empty). */
export function uniqueValues(rows, key) {
  const set = new Set();
  for (const row of rows) {
    const v = row[key];
    if (v != null && v !== '') set.add(v);
  }
  return [...set].sort();
}

// ── CSV ───────────────────────────────────────────────────────────────

/** RFC-4180-ish CSV. Quotes fields containing comma, quote, or newline. */
export function rowsToCsv(rows, columns = COLUMNS) {
  const escape = (v) => {
    if (v == null) return '';
    const s = String(v);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  const out = [columns.join(',')];
  for (const row of rows) {
    out.push(columns.map((c) => escape(row[c])).join(','));
  }
  return out.join('\r\n');
}

/**
 * Trigger a browser download of the CSV.
 * Prepends a UTF-8 BOM so Excel renders Amharic/Unicode names correctly.
 */
export function downloadCsv(rows, filename = 'facilities.csv') {
  const csv = '\uFEFF' + rowsToCsv(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ── Convenience ───────────────────────────────────────────────────────

/** Read a File/Blob, parse JSON, flatten. */
export async function flattenFile(file) {
  const text = await file.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new Error(`Invalid JSON in ${file.name}: ${e.message}`);
  }
  return flattenToRows(parsed);
}