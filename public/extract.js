// extract.js
// Browser ES module. Standalone extractor + downloader for DHIS2 dataValueSets
// JSON exports. No imports from the flatten app — drop this file into any page
// and it works on its own. Also exports adapters so a flatten table (see
// flatten.js / lookup.js) can be populated from an extracted set.
//
// Row shape:
//   { oid: string, period: string, tested: number|null, positive: number|null }
//
// Only two dataElements are kept (TESTED_DE, POSITIVE_DE); every other DE is
// dropped silently. Values for the same (orgUnit, period) are summed.
//
// ── Standalone usage ────────────────────────────────────────────────
//   import { extractFromFile, downloadRows } from './extract.js';
//   const rows = await extractFromFile(file);
//   downloadRows(rows, { format: 'csv', filename: 'flat-rows' });
//   // formats: 'json' | 'csv' | 'excel' (also 'xls' / 'xlsx')
//
// ── Integration with the flatten app ────────────────────────────────
//   import { extractFromFile, applyToRows } from './extract.js';
//   const extracted = await extractFromFile(file);
//   applyToRows(flattenRows, extracted);       // fills Tested/Positive in place
//
//   // Or via lookup.js's mergeValues():
//   import { toFlattenRecords } from './extract.js';
//   import { mergeValues } from './lookup.js';
//   mergeValues(flattenRows, toFlattenRecords(extracted));

export const TESTED_DE   = 'E14TYCezs1R';
export const POSITIVE_DE = 'OXLcTuDDuox';
export const TARGET_KEYS = ['dataValues'];

// Default columns for CSV / Excel output.
export const COLUMNS = ['oid', 'period', 'tested', 'positive'];

// ── Streaming JSON extractor ────────────────────────────────────────

/**
 * Build a character-level streaming extractor for a specific top-level key.
 * `onItem(key, item)` fires once per element of the target array.
 */
export function createStreamingExtractor(targetKeys, onItem, onError) {
  const targetSet = new Set(targetKeys);
  let mode = 'outer';
  let depth = 0, bracketDepth = 0;
  let inString = false, escape = false, stringBuf = '';
  let lastKey = null, lastSignificant = '{', targetKey = null;
  let itemChars = [], itemDepth = 0, itemBracketDepth = 0;
  let itemInString = false, itemEscape = false;

  function handleOuter(c) {
    if (inString) {
      if (escape) { stringBuf += '\\' + c; escape = false; return; }
      if (c === '\\') { escape = true; return; }
      if (c === '"') {
        inString = false;
        if (depth === 1 && bracketDepth === 0) {
          try { lastKey = JSON.parse('"' + stringBuf + '"'); }
          catch (_) { lastKey = stringBuf; }
        }
        return;
      }
      stringBuf += c; return;
    }
    if (c === '"') { inString = true; stringBuf = ''; return; }
    if (c === '{') { depth++; if (depth === 1) lastSignificant = '{'; return; }
    if (c === '}') { depth--; return; }
    if (c === '[') {
      if (depth === 1 && bracketDepth === 0 && lastKey && targetSet.has(lastKey)) {
        mode = 'inTarget'; targetKey = lastKey; bracketDepth = 1; return;
      }
      bracketDepth++; return;
    }
    if (c === ']') { if (bracketDepth > 0) bracketDepth--; return; }
    if (c === ':') { if (depth === 1 && bracketDepth === 0) lastSignificant = ':'; return; }
    if (c === ',') { if (depth === 1 && bracketDepth === 0) lastSignificant = ','; return; }
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t') return;
    if (depth === 1 && bracketDepth === 0) lastSignificant = 'v';
  }

  function handleInTarget(c) {
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t') return;
    if (c === '{') {
      mode = 'inItem';
      itemChars = ['{']; itemDepth = 1; itemBracketDepth = 0;
      itemInString = false; itemEscape = false;
      return;
    }
    if (c === ']') { mode = 'outer'; bracketDepth = 0; targetKey = null; return; }
  }

  function handleInItem(c) {
    if (itemInString) {
      itemChars.push(c);
      if (itemEscape) { itemEscape = false; return; }
      if (c === '\\') { itemEscape = true; return; }
      if (c === '"') { itemInString = false; return; }
      return;
    }
    if (c === '"') { itemInString = true; itemChars.push(c); return; }
    if (c === '{') { itemDepth++; itemChars.push(c); return; }
    if (c === '}') {
      itemDepth--; itemChars.push(c);
      if (itemDepth === 0) {
        const str = itemChars.join('');
        try { onItem(targetKey, JSON.parse(str)); }
        catch (e) { if (onError) onError(e, str.slice(0, 200)); }
        itemChars = []; mode = 'inTarget';
      }
      return;
    }
    if (c === '[') { itemBracketDepth++; itemChars.push(c); return; }
    if (c === ']') { itemBracketDepth--; itemChars.push(c); return; }
    itemChars.push(c);
  }

  function feed(chunk) {
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (mode === 'outer') handleOuter(c);
      else if (mode === 'inTarget') handleInTarget(c);
      else handleInItem(c);
    }
  }

  return { feed };
}

/**
 * Stream a File/Blob in text chunks through the extractor.
 * Yields to the event loop between chunks so the UI stays responsive.
 */
export async function streamFile(file, targetKeys, onItem, onProgress, chunkSize) {
  chunkSize = chunkSize || 4 * 1024 * 1024;
  const totalSize = file.size;
  let offset = 0;
  const extractor = createStreamingExtractor(targetKeys, onItem, null);
  let lastProgressAt = 0;

  while (offset < totalSize) {
    const end = Math.min(offset + chunkSize, totalSize);
    const text = await file.slice(offset, end).text();
    extractor.feed(text);
    offset = end;
    if (onProgress) {
      const now = Date.now();
      if (now - lastProgressAt > 80 || offset >= totalSize) {
        onProgress(offset / totalSize);
        lastProgressAt = now;
      }
    }
    await new Promise((r) => setTimeout(r, 0));
  }
}

// ── Extraction ──────────────────────────────────────────────────────

function makeOptions(opts = {}) {
  return {
    testedDE:    opts.testedDE    ?? TESTED_DE,
    positiveDE:  opts.positiveDE  ?? POSITIVE_DE,
    fillMissing: !!opts.fillMissing,
    periods:     opts.periods     ?? null,
  };
}

function collectItem(groups, item, opt) {
  if (!item || typeof item !== 'object') return;

  const de = item.dataElement;
  if (de !== opt.testedDE && de !== opt.positiveDE) return;
  if (!item.orgUnit || !item.period) return;
  if (opt.periods && !opt.periods.includes(item.period)) return;
  if (item.value === null || item.value === undefined || item.value === '') return;

  const n = Number(item.value);
  if (!Number.isFinite(n)) return;

  const key = item.orgUnit + '\u0000' + item.period;
  let g = groups.get(key);
  if (!g) {
    g = { oid: item.orgUnit, period: item.period, tested: null, positive: null };
    groups.set(key, g);
  }
  if (de === opt.testedDE) g.tested   = (g.tested   || 0) + n;
  else                     g.positive = (g.positive || 0) + n;
}

function buildRows(groups, opt) {
  const out = [];
  for (const g of groups.values()) {
    out.push({
      oid: g.oid,
      period: g.period,
      tested:   g.tested   === null ? (opt.fillMissing ? 0 : null) : g.tested,
      positive: g.positive === null ? (opt.fillMissing ? 0 : null) : g.positive,
    });
  }
  out.sort((a, b) => {
    if (a.oid !== b.oid)       return a.oid < b.oid ? -1 : 1;
    if (a.period !== b.period) return a.period < b.period ? -1 : 1;
    return 0;
  });
  return out;
}

/**
 * Extract flat rows from a DHIS2 dataValueSets JSON File/Blob.
 *
 * @param {File|Blob} file
 * @param {object}    [opts]
 * @param {string}    [opts.testedDE]     default TESTED_DE
 * @param {string}    [opts.positiveDE]   default POSITIVE_DE
 * @param {boolean}   [opts.fillMissing]  fill null tested/positive with 0
 * @param {string[]}  [opts.periods]      only keep these periods
 * @param {function}  [opts.onProgress]   (0..1) → void
 * @returns {Promise<Array<{oid:string,period:string,tested:number|null,positive:number|null}>>}
 */
export async function extractFromFile(file, opts = {}) {
  const o = makeOptions(opts);
  const groups = new Map();
  await streamFile(
    file,
    TARGET_KEYS,
    (name, item) => { if (name === 'dataValues') collectItem(groups, item, o); },
    opts.onProgress
  );
  return buildRows(groups, o);
}

/**
 * Extract flat rows from the raw JSON text of a dataValueSets export.
 * Chunked so the UI stays responsive on large strings.
 */
export async function extractFromText(text, opts = {}) {
  const o = makeOptions(opts);
  const groups = new Map();
  const ex = createStreamingExtractor(TARGET_KEYS, (name, item) => {
    if (name === 'dataValues') collectItem(groups, item, o);
  });
  const CHUNK = 4 * 1024 * 1024;
  for (let i = 0; i < text.length; i += CHUNK) {
    ex.feed(text.slice(i, i + CHUNK));
    await new Promise((r) => setTimeout(r, 0));
  }
  return buildRows(groups, o);
}

/**
 * Extract from an already-parsed array of dataValue objects.
 * Synchronous — handy for tests or pre-parsed exports.
 */
export function extractFromItems(items, opts = {}) {
  const o = makeOptions(opts);
  const groups = new Map();
  if (Array.isArray(items)) {
    for (const item of items) collectItem(groups, item, o);
  }
  return buildRows(groups, o);
}

// ── Serializers (strings, no DOM) ───────────────────────────────────

/** Pretty-printed JSON. */
export function rowsToJson(rows) {
  return JSON.stringify(rows, null, 2);
}

/** RFC-4180 CSV. Quotes fields containing comma, quote, CR, or LF. */
export function rowsToCsv(rows, columns = COLUMNS) {
  const esc = (v) => {
    if (v == null) return '';
    const s = String(v);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  const out = [columns.join(',')];
  for (const row of rows) {
    out.push(columns.map((c) => esc(row[c])).join(','));
  }
  return out.join('\r\n');
}

/**
 * SpreadsheetML (Excel 2003 XML) — opens natively in Excel, LibreOffice,
 * Google Sheets, etc. No library required. Save as `.xls`.
 */
export function rowsToExcel(rows, columns = COLUMNS, sheetName = 'Sheet1') {
  const xmlEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

  const cell = (col, v) => {
    if (v == null || v === '') return '<Cell/>';
    if (typeof v === 'number' && Number.isFinite(v)) {
      return `<Cell><Data ss:Type="Number">${v}</Data></Cell>`;
    }
    return `<Cell><Data ss:Type="String">${xmlEsc(v)}</Data></Cell>`;
  };

  const header = '<Row>' + columns.map((c) =>
    `<Cell><Data ss:Type="String">${xmlEsc(c)}</Data></Cell>`
  ).join('') + '</Row>';

  const body = rows.map((row) =>
    '<Row>' + columns.map((c) => cell(c, row[c])).join('') + '</Row>'
  ).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${xmlEsc(sheetName)}">
  <Table>
   ${header}
   ${body}
  </Table>
 </Worksheet>
</Workbook>`;
}

// ── Downloads (browser) ─────────────────────────────────────────────

function triggerDownload(blob, filename) {
  if (typeof document === 'undefined') {
    throw new Error('triggerDownload requires a browser environment');
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Trigger a browser download of the CSV. Prepends a UTF-8 BOM so Excel
 * renders Amharic/Unicode names correctly.
 */
export function downloadCsv(rows, filename = 'flat-rows.csv', columns = COLUMNS) {
  const csv = '\uFEFF' + rowsToCsv(rows, columns);
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
}

/** Trigger a browser download of the JSON. */
export function downloadJson(rows, filename = 'flat-rows.json') {
  const json = rowsToJson(rows);
  triggerDownload(new Blob([json], { type: 'application/json;charset=utf-8' }), filename);
}

/** Trigger a browser download of the Excel file (SpreadsheetML, `.xls`). */
export function downloadExcel(rows, filename = 'flat-rows.xls', columns = COLUMNS, sheetName = 'FlatRows') {
  const xml = rowsToExcel(rows, columns, sheetName);
  triggerDownload(new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' }), filename);
}

/**
 * Unified download dispatcher.
 *
 * @param {Array}  rows
 * @param {object} [opts]
 * @param {'json'|'csv'|'excel'|'xls'|'xlsx'} [opts.format='csv']
 * @param {string} [opts.filename='flat-rows']
 * @param {string[]} [opts.columns]  override the exported column list
 */
export function downloadRows(rows, { format = 'csv', filename = 'flat-rows', columns } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('rows must be a non-empty array');
  }
  const base = filename || 'flat-rows';
  const withExt = (ext) => (base.toLowerCase().endsWith('.' + ext) ? base : `${base}.${ext}`);
  const cols = columns || COLUMNS;

  switch (format) {
    case 'csv':   return downloadCsv(rows, withExt('csv'), cols);
    case 'json':  return downloadJson(rows, withExt('json'));
    case 'excel':
    case 'xls':
    case 'xlsx':  return downloadExcel(rows, withExt('xls'), cols);
    default:      throw new Error(`Unknown format: ${format}`);
  }
}

// ── Shape adapters (extract ↔ flatten / lookup) ─────────────────────
//
// Extract rows use lowercase `period`, `tested`, `positive`.
// Flatten rows use capitalized `Period`, `Tested`, `Positive` and `oid`.
// lookup.js's mergeValues() matches on keyFields = ['oid', 'Period'].

/** Convert extract rows → records compatible with lookup.mergeValues(). */
export function toFlattenRecords(extractRows) {
  return extractRows.map((r) => ({
    oid: r.oid,
    Period: r.period,
    Tested: r.tested,
    Positive: r.positive,
  }));
}

/**
 * Merge extract rows into flatten rows in place, matching on (oid, Period).
 * Only non-null tested/positive values are applied — an extract row with
 * tested: null leaves the target's Tested untouched.
 *
 * @returns {{ matched:number, updated:number, unmatched:number }}
 *   matched   — extract rows that hit at least one flatten row
 *   updated   — flatten rows whose Tested or Positive actually changed
 *   unmatched — extract rows that hit nothing
 */
export function applyToRows(rows, extractRows) {
  if (!Array.isArray(rows)) throw new Error('rows must be an array');
  if (!Array.isArray(extractRows)) throw new Error('extractRows must be an array');

  const index = new Map();
  for (const row of rows) {
    const key = (row.oid || '') + '\u0000' + (row.Period || '');
    let list = index.get(key);
    if (!list) { list = []; index.set(key, list); }
    list.push(row);
  }

  let matched = 0, updated = 0, unmatched = 0;

  for (const ex of extractRows) {
    const key = (ex.oid || '') + '\u0000' + (ex.period || '');
    const targets = index.get(key);
    if (!targets || targets.length === 0) { unmatched++; continue; }
    matched++;

    for (const row of targets) {
      let changed = false;
      if (ex.tested != null) {
        const v = String(ex.tested);
        if (row.Tested !== v) { row.Tested = v; changed = true; }
      }
      if (ex.positive != null) {
        const v = String(ex.positive);
        if (row.Positive !== v) { row.Positive = v; changed = true; }
      }
      if (changed) updated++;
    }
  }

  return { matched, updated, unmatched };
}

// ── Diagnostics ─────────────────────────────────────────────────────

/** Quick roll-up of an extract row set. */
export function summarizeExtract(rows) {
  let withTested = 0, withPositive = 0;
  let totalTested = 0, totalPositive = 0;
  const oids = new Set();
  const periods = new Set();

  for (const r of rows) {
    if (r.oid) oids.add(r.oid);
    if (r.period) periods.add(r.period);
    if (r.tested != null)   { withTested++;   totalTested   += r.tested; }
    if (r.positive != null) { withPositive++; totalPositive += r.positive; }
  }

  return {
    rowCount: rows.length,
    uniqueOids: oids.size,
    uniquePeriods: periods.size,
    withTested,
    withPositive,
    totalTested,
    totalPositive,
  };
}

/** Sorted distinct periods present in the extract rows. */
export function distinctPeriods(rows) {
  const set = new Set();
  for (const r of rows) if (r.period) set.add(r.period);
  return [...set].sort();
}

/** Sorted distinct oids present in the extract rows. */
export function uniqueOids(rows) {
  const set = new Set();
  for (const r of rows) if (r.oid) set.add(r.oid);
  return [...set].sort();
}