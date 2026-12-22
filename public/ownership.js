// flatten-ownership.js
// Browser ES module. Adds Ownership pre-population and a modal for
// manually updating ownership of hospitals and non-pre-populated facilities.
//
// Pre-population rules (applied to `row.Ownership` — only if empty):
//   Health Center, Health Post, Hospital → Public
//   Clinic                               → Private
//   Other / PHCU / unknown Type          → left empty (modal handles these)
//
// The modal has two independent facility dropdowns:
//   1. Hospitals               — default Public, may need toggling to Private
//   2. Non-pre-populated       — Type not in {Health Center, Health Post, Hospital, Clinic}

export const OWNERSHIP_VALUES = ['Public', 'Private'];

const PREPOPULATED = {
  'Health Center': 'Public',
  'Health Post':   'Public',
  'Hospital':      'Public',
  'Clinic':        'Private',
};

/** Set Ownership based on Type. Never overwrites an existing value. */
export function prepopulateOwnership(rows) {
  for (const row of rows) {
    if (row.Ownership) continue;
    const preset = PREPOPULATED[row.Type];
    if (preset) row.Ownership = preset;
  }
  return rows;
}

/** True if the facility's Type has a default ownership. */
export function isPrepopulated(row) {
  return row.Type in PREPOPULATED;
}

/**
 * Build the two lists the modal works with.
 *   hospitals       — every Type === 'Hospital' row (regardless of Ownership)
 *   nonPrepopulated — every row whose Type has no default ownership
 * Lists are Type-based (not ownership-based), so a facility stays in its
 * dropdown even after you assign/update ownership.
 */
export function buildOwnershipLists(rows) {
  const hospitals = [];
  const nonPrepopulated = [];
  for (const row of rows) {
    if (row.Type === 'Hospital') hospitals.push(row);
    else if (!isPrepopulated(row)) nonPrepopulated.push(row);
  }
  return { hospitals, nonPrepopulated };
}

// ── Modal ──────────────────────────────────────────────────────────

const MODAL_HTML = `
<div class="oom-overlay" hidden>
  <div class="oom-modal" role="dialog" aria-modal="true" aria-labelledby="oom-title">
    <div class="oom-header">
      <h2 id="oom-title">Ownership</h2>
      <button class="oom-close" type="button" aria-label="Close">×</button>
    </div>
    <div class="oom-body">
      <section class="oom-section" data-section="hospitals">
        <div class="oom-section-head">
          <h3>Hospitals</h3>
          <span class="oom-count" data-count="hospitals">0</span>
        </div>
        <p class="oom-hint">Default: Public. Switch to Private where applicable.</p>
        <div class="oom-field">
          <label for="oom-hospital-select">Facility</label>
          <select id="oom-hospital-select" class="oom-hospital-select"></select>
        </div>
        <div class="oom-field">
          <label for="oom-hospital-ownership">Ownership</label>
          <select id="oom-hospital-ownership" class="oom-hospital-ownership">
            <option value="Public">Public</option>
            <option value="Private">Private</option>
          </select>
        </div>
        <button class="oom-apply oom-hospital-apply" type="button">Apply</button>
      </section>

      <section class="oom-section" data-section="other">
        <div class="oom-section-head">
          <h3>Other facilities</h3>
          <span class="oom-count" data-count="other">0</span>
        </div>
        <p class="oom-hint">No default ownership. Assign one manually.</p>
        <div class="oom-field">
          <label for="oom-other-select">Facility</label>
          <select id="oom-other-select" class="oom-other-select"></select>
        </div>
        <div class="oom-field">
          <label for="oom-other-ownership">Ownership</label>
          <select id="oom-other-ownership" class="oom-other-ownership">
            <option value="">—</option>
            <option value="Public">Public</option>
            <option value="Private">Private</option>
          </select>
        </div>
        <button class="oom-apply oom-other-apply" type="button">Apply</button>
      </section>
    </div>
  </div>
</div>
`;

const MODAL_CSS = `
.oom-overlay {
  position: fixed; inset: 0; z-index: 1000;
  background: rgba(0,0,0,.5);
  display: flex; align-items: center; justify-content: center;
  padding: 12px;
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
}
.oom-overlay[hidden] { display: none; }
.oom-modal {
  background: var(--surface, #fff);
  color: var(--text, #14171a);
  border: 1px solid var(--border, #e3e6ea);
  border-radius: 12px;
  width: 100%; max-width: 440px;
  max-height: 90dvh;
  display: flex; flex-direction: column;
  overflow: hidden;
  box-shadow: 0 8px 32px rgba(0,0,0,.25);
  font-family: var(--font, system-ui, sans-serif);
  font-size: 13px;
  line-height: 1.4;
}
.oom-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border, #e3e6ea);
}
.oom-header h2 { margin: 0; font-size: 15px; font-weight: 600; }
.oom-close {
  appearance: none; border: none; background: transparent;
  font-size: 22px; line-height: 1; color: var(--text-muted, #5b6570);
  cursor: pointer; padding: 4px 8px; border-radius: 4px;
}
.oom-close:hover { background: var(--surface-2, #f0f2f5); color: var(--text, #14171a); }
.oom-body {
  padding: 12px 14px;
  overflow-y: auto;
  display: flex; flex-direction: column; gap: 12px;
}
.oom-section {
  display: flex; flex-direction: column; gap: 8px;
  padding: 10px; border-radius: 8px;
  background: var(--surface-2, #f0f2f5);
}
.oom-section-head {
  display: flex; align-items: center; justify-content: space-between;
}
.oom-section h3 { margin: 0; font-size: 13px; font-weight: 600; }
.oom-count {
  font-size: 11px; font-weight: 600;
  padding: 2px 7px; border-radius: 999px;
  background: var(--surface, #fff);
  color: var(--text-muted, #5b6570);
  font-variant-numeric: tabular-nums;
}
.oom-hint { margin: 0; font-size: 11px; color: var(--text-muted, #5b6570); }
.oom-field { display: flex; flex-direction: column; gap: 3px; }
.oom-field label {
  font-size: 10px; text-transform: uppercase;
  letter-spacing: .05em; color: var(--text-muted, #5b6570);
}
.oom-field select {
  width: 100%; font: inherit; font-size: 12px;
  padding: 7px 9px; min-height: 34px;
  border: 1px solid var(--border, #e3e6ea);
  border-radius: 6px;
  background: var(--surface, #fff); color: var(--text, #14171a);
}
.oom-field select:focus {
  outline: 2px solid var(--primary, #2563eb); outline-offset: 1px;
}
.oom-apply {
  appearance: none; border: 1px solid var(--primary, #2563eb);
  background: var(--primary, #2563eb); color: #fff;
  font: inherit; font-size: 12px; font-weight: 600;
  padding: 8px 14px; min-height: 36px;
  border-radius: 6px; cursor: pointer;
  transition: background .15s;
}
.oom-apply:hover:not(:disabled) { background: var(--primary-hover, #1d4ed8); }
.oom-apply:disabled { opacity: .5; cursor: not-allowed; }
`;

let cssInjected = false;
function injectCSS() {
  if (cssInjected) return;
  const s = document.createElement('style');
  s.textContent = MODAL_CSS;
  document.head.appendChild(s);
  cssInjected = true;
}

let modalRoot = null;
function ensureModal() {
  if (modalRoot) return modalRoot;
  injectCSS();
  const wrapper = document.createElement('div');
  wrapper.innerHTML = MODAL_HTML.trim();
  modalRoot = wrapper.firstElementChild;
  document.body.appendChild(modalRoot);
  return modalRoot;
}

// Singleton guard so creating the controller twice doesn't attach
// duplicate listeners.
let activeController = null;

/**
 * Create (or reuse) the ownership modal controller.
 *
 * @param {object}   opts
 * @param {function} opts.onUpdate  Called as (row, oldOwnership, newOwnership)
 *                                  after each successful ownership change.
 * @returns {{ open(rows:object[]):void, close():void, el:Element }}
 */
export function createOwnershipModal({ onUpdate } = {}) {
  if (activeController) {
    if (typeof onUpdate === 'function') activeController._setOnUpdate(onUpdate);
    return activeController;
  }

  const root = ensureModal();
  const $ = (sel) => root.querySelector(sel);

  const hospitalSelect     = $('.oom-hospital-select');
  const hospitalOwnership  = $('.oom-hospital-ownership');
  const hospitalApply      = $('.oom-hospital-apply');
  const otherSelect        = $('.oom-other-select');
  const otherOwnership     = $('.oom-other-ownership');
  const otherApply         = $('.oom-other-apply');
  const closeBtn           = $('.oom-close');
  const countHospitals     = $('[data-count="hospitals"]');
  const countOther         = $('[data-count="other"]');

  let currentRows = null;
  let updateCb = typeof onUpdate === 'function' ? onUpdate : null;

  // ── Populate option lists ────────────────────────────────────

  function populateHospitals() {
    hospitalSelect.innerHTML = '';
    if (!currentRows) return;
    const { hospitals } = buildOwnershipLists(currentRows);
    countHospitals.textContent = String(hospitals.length);

    if (hospitals.length === 0) {
      hospitalSelect.appendChild(new Option('No hospitals in this dataset', ''));
      hospitalApply.disabled = true;
      return;
    }
    hospitalApply.disabled = false;

    for (const row of hospitals) {
      const label =
        `${row.Facility} — ${row.Woreda || row.Zone || '?'} — ${row.Ownership || 'unset'}`;
      hospitalSelect.appendChild(new Option(label, row.oid));
    }
    syncHospitalOwnership();
  }

  function populateOther() {
    otherSelect.innerHTML = '';
    if (!currentRows) return;
    const { nonPrepopulated } = buildOwnershipLists(currentRows);
    countOther.textContent = String(nonPrepopulated.length);

    if (nonPrepopulated.length === 0) {
      otherSelect.appendChild(new Option('No unassigned facilities', ''));
      otherApply.disabled = true;
      return;
    }
    otherApply.disabled = false;

    for (const row of nonPrepopulated) {
      const label =
        `${row.Facility} — ${row.Woreda || row.Zone || '?'} [${row.Type}] — ${row.Ownership || 'unset'}`;
      otherSelect.appendChild(new Option(label, row.oid));
    }
    syncOtherOwnership();
  }

  function syncHospitalOwnership() {
    const row = currentRows?.find(r => r.oid === hospitalSelect.value);
    if (!row) return;
    hospitalOwnership.value = row.Ownership || 'Public';
  }

  function syncOtherOwnership() {
    const row = currentRows?.find(r => r.oid === otherSelect.value);
    if (!row) return;
    otherOwnership.value = row.Ownership || '';
  }

  // ── Apply ────────────────────────────────────────────────────

  function applyChange(select, ownershipSelect, repopulate, syncFn) {
    if (!currentRows) return;
    const oid = select.value;
    if (!oid) return;
    const row = currentRows.find(r => r.oid === oid);
    if (!row) return;

    const newOwnership = ownershipSelect.value;
    const oldOwnership = row.Ownership || '';
    if (oldOwnership === newOwnership) return;

    row.Ownership = newOwnership;
    updateCb?.(row, oldOwnership, newOwnership);

    // Refresh labels (so "— Public" becomes "— Private" etc.) then reselect.
    repopulate();
    select.value = oid;
    syncFn();
  }

  // ── Wire events ──────────────────────────────────────────────

  hospitalSelect.addEventListener('change', syncHospitalOwnership);
  otherSelect.addEventListener('change', syncOtherOwnership);

  hospitalApply.addEventListener('click', () =>
    applyChange(hospitalSelect, hospitalOwnership,
                populateHospitals, syncHospitalOwnership));

  otherApply.addEventListener('click', () =>
    applyChange(otherSelect, otherOwnership,
                populateOther, syncOtherOwnership));

  closeBtn.addEventListener('click', close);
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !root.hidden) close();
  });

  // ── Public API ───────────────────────────────────────────────

  function open(rows) {
    currentRows = rows;
    populateHospitals();
    populateOther();
    root.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function close() {
    root.hidden = true;
    document.body.style.overflow = '';
  }

  activeController = {
    open,
    close,
    el: root,
    _setOnUpdate(fn) { updateCb = fn; },
  };
  return activeController;
}