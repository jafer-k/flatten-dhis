// download.js
// Browser ES module. Download entry points. CSV re-exports the existing
// implementation from flatten.js. JSON is implemented. Excel uses ExcelJS
// (window.ExcelJS), loaded via a CDN <script> tag, and produces a 3-sheet
// workbook: SouthWest-Malaria · Table · Pivot.
//
// Excel defaults exclude the `oid` column — columns are Zone..Positive.
// Pass explicit `columns` to override.

export { downloadCsv } from './flatten.js';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** JSON download — pretty-printed, UTF-8. */
export function downloadJson(rows, filename = 'southwest.json') {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('rows must be a non-empty array');
  }
  const json = JSON.stringify(rows, null, 2);
  triggerDownload(
    new Blob([json], { type: 'application/json;charset=utf-8' }),
    filename
  );
}

// ── Excel helpers ───────────────────────────────────────────────────

function toNumber(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Column widths tuned to the flatten rows. */
const DEFAULT_COL_WIDTHS = {
  Zone:      22,
  Woreda:    30,
  Facility:  40,
  Type:      14,
  Ownership: 12,
  Period:    10,
  Tested:    11,
  Positive:  11,
};

/** Excel defaults — oid intentionally omitted. */
const DEFAULT_COLUMNS = [
  'Zone', 'Woreda', 'Facility', 'Type', 'Ownership', 'Period', 'Tested', 'Positive',
];

/** Coerce Tested/Positive to numbers; leave everything else as strings. */
function prepareRows(rows, cols) {
  const numeric = new Set(['Tested', 'Positive']);
  return rows.map((r) => {
    const out = {};
    for (const c of cols) {
      out[c] = numeric.has(c) ? toNumber(r[c]) : (r[c] ?? '');
    }
    return out;
  });
}

/** Aggregate rows by a key function — used to build the Pivot sheet. */
function aggregateOLD(rows, keyFn) {
  const map = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!map.has(k)) map.set(k, { tested: 0, positive: 0, count: 0 });
    const g = map.get(k);
    g.tested   += Number(r.Tested)   || 0;
    g.positive += Number(r.Positive) || 0;
    g.count++;
  }
  return map;
}

function aggregate(rows, keyFn) {
  const map = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!map.has(k)) map.set(k, { tested: 0, positive: 0 });
    const g = map.get(k);
    g.tested += Number(r.Tested) || 0;
    g.positive += Number(r.Positive) || 0;
  }
  return map;
}

// ── Excel palette ───────────────────────────────────────────────────
const NAVY       = 'FF1F4E78';
const NAVY_DEEP  = 'FF0F2E4F';
const GREEN      = 'FF16A34A';
const PURPLE     = 'FF9333EA';
const ZEBRA      = 'FFF8FAFC';
const TOTAL_BG   = 'FFE3E8EF';
const HAIRLINE   = 'FFD1D5DB';
const TEXT_DARK  = 'FF14171A';

const FONT_HEADER = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
const FONT_TITLE  = { name: 'Calibri', size: 13, bold: true, color: { argb: NAVY } };
const FONT_TOTAL  = { name: 'Calibri', size: 11, bold: true, color: { argb: TEXT_DARK } };
const FONT_MONO   = { name: 'Consolas', size: 10, color: { argb: 'FF3D4F63' } };

const FILL_HEADER = (argb) => ({
  type: 'pattern', pattern: 'solid', fgColor: { argb },
});
const FILL_ZEBRA = {
  type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA },
};
const FILL_TOTAL = {
  type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_BG },
};

/**
 * Excel download — async, uses ExcelJS (window.ExcelJS).
 *
 * Sheets:
 *   1. SouthWest-Malaria — main data, styled header, zebra rows, autofilter
 *   2. Table             — same data as a native Excel Table (filterable)
 *   3. Pivot             — aggregated summaries by Zone / Period / Ownership / Type
 *
 * @param {Array}    rows
 * @param {string}   [filename='southwest.xlsx']
 * @param {string[]} [columns]              default DEFAULT_COLUMNS (no oid)
 * @param {string}   [sheetName='SouthWest-Malaria']
 * @returns {Promise<void>}
 */
export async function downloadExcel(
  rows,
  filename = 'southwest.xlsx',
  columns,
  sheetName = 'SouthWest-Malaria'
) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('rows must be a non-empty array');
  }
  if (typeof window === 'undefined' || !window.ExcelJS) {
    throw new Error(
      'ExcelJS is not loaded. Include ' +
      '<script src="https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js"></script> ' +
      'before this module runs.'
    );
  }

  const cols = Array.isArray(columns) && columns.length ? columns : DEFAULT_COLUMNS;
  const fname = filename.toLowerCase().endsWith('.xlsx') ? filename : filename + '.xlsx';
  const ExcelJS = window.ExcelJS;
  const prepared = prepareRows(rows, cols);

  // Column indices (1-based) — used in the styling loops below.
  const idx = (name) => cols.indexOf(name) + 1;
  const testedIdx   = idx('Tested');
  const positiveIdx = idx('Positive');
  const periodIdx   = idx('Period');
  const facilityIdx = idx('Facility');

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Facility Flattener';
  workbook.created = new Date();

  /* ═══════════════════════════════════════════════════════════════════
     SHEET 1 — SouthWest-Malaria  (main styled data)
     ═══════════════════════════════════════════════════════════════════ */
  const main = workbook.addWorksheet(sheetName || 'SouthWest-Malaria', {
    properties: { tabColor: { argb: NAVY } },
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  main.columns = cols.map((c) => ({
    header: c,
    key: c,
    width: DEFAULT_COL_WIDTHS[c] || 14,
  }));

  prepared.forEach((r) => main.addRow(r));

  // Header row
  const hdr = main.getRow(1);
  hdr.height = 26;
  hdr.font = FONT_HEADER;
  hdr.fill = FILL_HEADER(NAVY);
  hdr.eachCell((cell) => {
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cell.border = {
      bottom: { style: 'medium', color: { argb: NAVY_DEEP } },
    };
  });

  // Body
  const lastRow = prepared.length + 1;
  for (let i = 2; i <= lastRow; i++) {
    const row = main.getRow(i);
    row.height = 18;

    if (i % 2 === 1) {
      row.fill = FILL_ZEBRA;
    }

    if (facilityIdx > 0) {
      row.getCell(facilityIdx).font = { name: 'Calibri', size: 11, bold: true };
    }
    if (periodIdx > 0) {
      const c = row.getCell(periodIdx);
      c.font = FONT_MONO;
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.numFmt = '@';   // force text — never interpret "201711" as a number
    }
    if (testedIdx > 0) {
      const c = row.getCell(testedIdx);
      c.numFmt = '#,##0';
      c.alignment = { horizontal: 'right', vertical: 'middle' };
    }
    if (positiveIdx > 0) {
      const c = row.getCell(positiveIdx);
      c.numFmt = '#,##0';
      c.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }

  main.autoFilter = {
    from: { row: 1, column: 1 },
    to:   { row: 1, column: cols.length },
  };

  /* ═══════════════════════════════════════════════════════════════════
     SHEET 2 — Table  (native Excel Table, styled, filter buttons)
     ═══════════════════════════════════════════════════════════════════ */
  const tableSheet = workbook.addWorksheet('Table', {
    properties: { tabColor: { argb: GREEN } },
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  try {
    tableSheet.addTable({
      name: 'southwestTable',
      ref: 'A1',
      headerRow: true,
      totalsRow: false,
      style: {
        theme: 'TableStyleMedium2',
        showRowStripes: true,
        showColumnStripes: false,
      },
      columns: cols.map((c) => ({ name: c, filterButton: true })),
      rows: prepared.map((r) => cols.map((c) => r[c])),
    });

    cols.forEach((c, i) => {
      tableSheet.getColumn(i + 1).width = DEFAULT_COL_WIDTHS[c] || 14;
    });

    for (let i = 2; i <= lastRow; i++) {
      const row = tableSheet.getRow(i);
      if (testedIdx > 0) {
        row.getCell(testedIdx).numFmt = '#,##0';
        row.getCell(testedIdx).alignment = { horizontal: 'right' };
      }
      if (positiveIdx > 0) {
        row.getCell(positiveIdx).numFmt = '#,##0';
        row.getCell(positiveIdx).alignment = { horizontal: 'right' };
      }
      if (periodIdx > 0) {
        row.getCell(periodIdx).numFmt = '@';
        row.getCell(periodIdx).alignment = { horizontal: 'center' };
      }
    }
  } catch (e) {
    // Fallback — plain sheet with green header.
    console.warn('addTable failed, falling back:', e);
    tableSheet.columns = cols.map((c) => ({
      header: c,
      key: c,
      width: DEFAULT_COL_WIDTHS[c] || 14,
    }));
    prepared.forEach((r) => tableSheet.addRow(r));

    const h = tableSheet.getRow(1);
    h.font = FONT_HEADER;
    h.fill = FILL_HEADER(GREEN);
    h.height = 26;

    for (let i = 2; i <= lastRow; i++) {
      const row = tableSheet.getRow(i);
      if (i % 2 === 1) row.fill = FILL_ZEBRA;
      if (testedIdx > 0) {
        row.getCell(testedIdx).numFmt = '#,##0';
        row.getCell(testedIdx).alignment = { horizontal: 'right' };
      }
      if (positiveIdx > 0) {
        row.getCell(positiveIdx).numFmt = '#,##0';
        row.getCell(positiveIdx).alignment = { horizontal: 'right' };
      }
      if (periodIdx > 0) {
        row.getCell(periodIdx).numFmt = '@';
        row.getCell(periodIdx).alignment = { horizontal: 'center' };
      }
    }
  }

  /* ═══════════════════════════════════════════════════════════════════
     SHEET 3 — Pivot  (aggregated summaries by 4 dimensions)
     ═══════════════════════════════════════════════════════════════════ */
  const pivot = workbook.addWorksheet('Pivot', {
    properties: { tabColor: { argb: PURPLE } },
  });

  let cursor = 1;

  /**
   * Write one pivot block and return its data-row range so the caller can
   * attach conditional formatting.
   */
  function writePivotBlock(title, headers, dataRows, opts) {
    // Title
    const titleCell = pivot.getCell(cursor, 1);
    titleCell.value = title;
    titleCell.font = FONT_TITLE;
    cursor++;

    // Header
    headers.forEach((h, i) => {
      const cell = pivot.getCell(cursor, i + 1);
      cell.value = h;
      cell.font = FONT_HEADER;
      cell.fill = FILL_HEADER(NAVY);
      cell.alignment = { vertical: 'middle', horizontal: opts.align?.[i] || 'left', indent: 1 };
      cell.border = {
        top:    { style: 'thin', color: { argb: NAVY_DEEP } },
        bottom: { style: 'thin', color: { argb: NAVY_DEEP } },
      };
    });
    pivot.getRow(cursor).height = 22;
    cursor++;

    // Data
    const dataStartRow = cursor;
    for (const dr of dataRows) {
      dr.forEach((v, i) => {
        const cell = pivot.getCell(cursor, i + 1);
        cell.value = v;
        cell.alignment = { vertical: 'middle', horizontal: opts.align?.[i] || 'left' };
        cell.border = { bottom: { style: 'hair', color: { argb: HAIRLINE } } };
        if (opts.numFmt?.[i]) cell.numFmt = opts.numFmt[i];
      });
      cursor++;
    }
    const dataEndRow = cursor - 1;

    // Total
    if (opts.totalRow) {
      opts.totalRow.forEach((v, i) => {
        const cell = pivot.getCell(cursor, i + 1);
        cell.value = v;
        cell.font = FONT_TOTAL;
        cell.fill = FILL_TOTAL;
        cell.alignment = { vertical: 'middle', horizontal: opts.align?.[i] || 'left' };
        cell.border = {
          top:    { style: 'medium', color: { argb: NAVY } },
          bottom: { style: 'medium', color: { argb: NAVY } },
        };
        if (opts.numFmt?.[i]) cell.numFmt = opts.numFmt[i];
      });
      cursor++;
    }

    cursor += 2;   // spacer between blocks
    return { dataStartRow, dataEndRow };
  }

  function buildBlockOLD(title, keyFn, headers, firstAlign) {
    const agg = aggregate(prepared, keyFn);
    const list = [...agg.entries()]
      .sort((a, b) => b[1].tested - a[1].tested)
      .map(([k, g]) => [k, g.count, g.tested, g.positive, g.tested ? g.positive / g.tested : 0]);

    const totals = list.reduce(
      (acc, r) => ({
        count:    acc.count + r[1],
        tested:   acc.tested + r[2],
        positive: acc.positive + r[3],
      }),
      { count: 0, tested: 0, positive: 0 }
    );

    const range = writePivotBlock(title, headers, list, {
      align:  [firstAlign, 'right', 'right', 'right', 'right'],
      numFmt: [undefined, '#,##0', '#,##0', '#,##0', '0.0%'],
      totalRow: [
        'TOTAL',
        totals.count,
        totals.tested,
        totals.positive,
        totals.tested ? totals.positive / totals.tested : 0,
      ],
    });

    // Color scale on Positivity (column E) — green (low) → yellow → red (high).
    if (range.dataEndRow >= range.dataStartRow) {
      try {
        pivot.addConditionalFormatting({
          ref: `E${range.dataStartRow}:E${range.dataEndRow}`,
          rules: [{
            type: 'colorScale',
            priority: 1,
            cfvo: [
              { type: 'min' },
              { type: 'percentile', value: 50 },
              { type: 'max' },
            ],
            color: [
              { argb: 'FFDCFCE7' },   // light green
              { argb: 'FFFEFFC4' },   // light yellow
              { argb: 'FFFFC9C9' },   // light red
            ],
          }],
        });
      } catch (e) {
        console.warn('Conditional formatting failed:', e);
      }
    }
  }
  function buildBlock(title, keyFn, headers, firstAlign) {
  const agg = aggregate(prepared, keyFn);
  const list = [...agg.entries()]
    .sort((a, b) => b[1].tested - a[1].tested)
    .map(([k, g]) => [k, g.tested, g.positive, g.tested ? g.positive / g.tested : 0]);

  const totals = list.reduce(
    (acc, r) => ({
      tested:   acc.tested   + r[1],
      positive: acc.positive + r[2],
    }),
    { tested: 0, positive: 0 }
  );

  const range = writePivotBlock(title, headers, list, {
    align:  [firstAlign, 'right', 'right', 'right'],
    numFmt: [undefined, '#,##0', '#,##0', '0.0%'],
    totalRow: [
      'TOTAL',
      totals.tested,
      totals.positive,
      totals.tested ? totals.positive / totals.tested : 0,
    ],
  });

  if (range.dataEndRow >= range.dataStartRow) {
    try {
      pivot.addConditionalFormatting({
        ref: `D${range.dataStartRow}:D${range.dataEndRow}`,   // ← was E, now D
        rules: [{
          type: 'colorScale',
          priority: 1,
          cfvo: [
            { type: 'min' },
            { type: 'percentile', value: 50 },
            { type: 'max' },
          ],
          color: [
            { argb: 'FFDCFCE7' },
            { argb: 'FFFEFFC4' },
            { argb: 'FFFFC9C9' },
          ],
        }],
      });
    } catch (e) {
      console.warn('Conditional formatting failed:', e);
    }
  }
}


  buildBlock('By Zone', (r) => r.Zone || '(unassigned)',
  ['Zone', 'Tested', 'Positive', 'Positivity'], 'left');

buildBlock('By Period', (r) => r.Period || '(none)',
  ['Period', 'Tested', 'Positive', 'Positivity'], 'center');

buildBlock('By Ownership', (r) => r.Ownership || '(unset)',
  ['Ownership', 'Tested', 'Positive', 'Positivity'], 'left');

buildBlock('By Facility Type', (r) => r.Type || '(other)',
  ['Type', 'Tested', 'Positive', 'Positivity'], 'left');

  // Pivot column widths
  pivot.getColumn(1).width = 28;
  pivot.getColumn(2).width = 12;
  pivot.getColumn(3).width = 12;
  pivot.getColumn(4).width = 12;
  
// ── Active sheet on open ────────────────────────────────────────
workbook.views = [{
  firstSheet: 0,
  activeTab: 1,
  visibility: 'visible',
}];

// ── Write workbook ──────────────────────────────────────────────
const buffer = await workbook.xlsx.writeBuffer();

  // ── Write workbook ──────────────────────────────────────────────
  const buffer = await workbook.xlsx.writeBuffer();
  triggerDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fname
  );
}

/**
 * Unified dispatcher: format = 'csv' | 'json' | 'excel' | 'xlsx'.
 * Async — Excel path must be awaited to catch ExcelJS / build errors.
 *
 * `columns` (optional) only affects the Excel path. CSV falls back to
 * flatten.js's default COLUMNS (includes oid); JSON always serialises
 * the full row object.
 */
export async function downloadLast(rows, { format = 'csv', filename, columns, sheetName } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('rows must be a non-empty array');
  }
  const base = filename || 'southwest';
  const withExt = (ext) => (base.toLowerCase().endsWith('.' + ext) ? base : `${base}.${ext}`);

  switch (format) {
    case 'csv':   return downloadCsv(rows, withExt('csv'));
    case 'json':  return downloadJson(rows, withExt('json'));
    case 'excel':
    case 'xlsx':  return downloadExcel(rows, withExt('xlsx'), columns, sheetName);
    default:      throw new Error(`Unknown format: ${format}`);
  }
}