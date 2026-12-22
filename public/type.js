// flatten-type.js
// Browser ES module. Assigns a Type to facilities currently classified as
// "Other". Once a facility is classified, it leaves the modal's list.
//
// Auto-ownership: when a facility is classified into a type that has a
// default ownership, AND the facility's Ownership is still empty, that
// default is applied. Existing manual ownership is never overwritten.

export const FACILITY_TYPES = [
  'Health Center',
  'Health Post',
  'Hospital',
  'Clinic',
  'PHCU',
];

// Same defaults as flatten-ownership.js — kept inline so this module is
// self-contained.
const TYPE_OWNERSHIP_DEFAULT = {
  'Health Center': 'Public',
  'Health Post':   'Public',
  'Hospital':      'Public',
  'Clinic':        'Private',
  'PHCU':          'Public',
};

/** Return rows whose Type is "Other". */
export function listOtherFacilities(rows) {
  return rows.filter(r => r.Type === 'Other');
}

/** Just the count. Convenience for the header button badge. */
export function countOthers(rows) {
  return listOtherFacilities(rows).length;
}

// ── Modal ──────────────────────────────────────────────────────────

const MODAL_HTML = `
<div class="ftm-overlay" hidden>
  <div class="ftm-modal" role="dialog" aria-modal="true" aria-labelledby="ftm-title">
    <div class="ftm-header">
      <h2 id="ftm-title">Classify Facilities</h2>
      <button class="ftm-close" type="button" aria-label="Close">×</button>
    </div>
    <div class="ftm-body">
      <section class="ftm-section">
        <div class="ftm-section-head">
          <h3>Unclassified facilities</h3>
          <span class="ftm-count" data-count>0</span>
        </div>
        <p class="ftm-hint">
          Facilities marked &ldquo;Other&rdquo; need a type. Once classified
          they leave this list.
        </p>

        <div class="ftm-empty" hidden>
          ✓ All facilities are classified — nothing to assign.
        </div>

        <div class="ftm-form">
          <div class="ftm-field">
            <label for="ftm-facility-select">Facility</label>
            <select id="ftm-facility-select" class="ftm-facility-select"></select>
          </div>
          <div class="ftm-field">
            <label for="ftm-type-select">Type</label>
            <select id="ftm-type-select" class="ftm-type-select">
              <option value="">— select type —</option>
              ${FACILITY_TYPES.map(t => `<option value="${t}">${t}</option>`).join('')}
            </select>
          </div>
          <button class="ftm-apply" type="button" disabled>Apply</button>
        </div>
      </section>
    </div>
  </div>
</div>
`;

const MODAL_CSS = `
.ftm-overlay {
  position: fixed; inset: 0; z-index: 1000;
  background: rgba(0,0,0,.5);
  display: flex; align-items: center; justify-content: center;
  padding: 12px;
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
}
.ftm-overlay[hidden] { display: none; }
.ftm-modal {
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
.ftm-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border, #e3e6ea);
}
.ftm-header h2 { margin: 0; font-size: 15px; font-weight: 600; }
.ftm-close {
  appearance: none; border: none; background: transparent;
  font-size: 22px; line-height: 1; color: var(--text-muted, #5b6570);
  cursor: pointer; padding: 4px 8px; border-radius: 4px;
}
.ftm-close:hover { background: var(--surface-2, #f0f2f5); color: var(--text, #14171a); }
.ftm-body {
  padding: 12px 14px;
  overflow-y: auto;
}
.ftm-section {
  display: flex; flex-direction: column; gap: 8px;
  padding: 10px; border-radius: 8px;
  background: var(--surface-2, #f0f2f5);
}
.ftm-section-head {
  display: flex; align-items: center; justify-content: space-between;
}
.ftm-section h3 { margin: 0; font-size: 13px; font-weight: 600; }
.ftm-count {
  font-size: 11px; font-weight: 600;
  padding: 2px 7px; border-radius: 999px;
  background: var(--surface, #fff);
  color: var(--text-muted, #5b6570);
  font-variant-numeric: tabular-nums;
}
.ftm-hint { margin: 0; font-size: 11px; color: var(--text-muted, #5b6570); }
.ftm-empty {
  padding: 10px;
  text-align: center;
  font-size: 12px;
  color: var(--success, #15803d);
  background: var(--success-soft, #e6f6ec);
  border-radius: 6px;
}
.ftm-empty[hidden] { display: none; }
.ftm-form { display: flex; flex-direction: column; gap: 8px; }
.ftm-form[hidden] { display: none; }
.ftm-field { display: flex; flex-direction: column; gap: 3px; }
.ftm-field label {
  font-size: 10px; text-transform: uppercase;
  letter-spacing: .05em; color: var(--text-muted, #5b6570);
}
.ftm-field select {
  width: 100%; font: inherit; font-size: 12px;
  padding: 7px 9px; min-height: 34px;
  border: 1px solid var(--border, #e3e6ea);
  border-radius: 6px;
  background: var(--surface, #fff); color: var(--text, #14171a);
}
.ftm-field select:focus {
  outline: 2px solid var(--primary, #2563eb); outline-offset: 1px;
}
.ftm-apply {
  appearance: none; border: 1px solid var(--primary, #2563eb);
  background: var(--primary, #2563eb); color: #fff;
  font: inherit; font-size: 12px; font-weight: 600;
  padding: 8px 14px; min-height: 36px;
  border-radius: 6px; cursor: pointer;
  transition: background .15s;
}
.ftm-apply:hover:not(:disabled) { background: var(--primary-hover, #1d4ed8); }
.ftm-apply:disabled { opacity: .5; cursor: not-allowed; }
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

let activeController = null;

/**
 * Create (or reuse) the classification modal.
 *
 * @param {object} [opts]
 * @param {function} [opts.onUpdate]
 *   Called after a successful classification with:
 *   { row, oldType, newType, oldOwnership, newOwnership, ownershipChanged }
 * @param {boolean} [opts.autoPopulateOwnership=true]
 *   When true and a facility's Ownership is empty, apply the type's default
 *   ownership after classification.
 */
export function createTypeModal({
  onUpdate,
  autoPopulateOwnership = true,
} = {}) {
  if (activeController) {
    if (typeof onUpdate === 'function') activeController._setOnUpdate(onUpdate);
    activeController._setAutoPopulate(autoPopulateOwnership);
    return activeController;
  }

  const root = ensureModal();
  const $ = (sel) => root.querySelector(sel);

  const facilitySelect = $('.ftm-facility-select');
  const typeSelect     = $('.ftm-type-select');
  const applyBtn       = $('.ftm-apply');
  const closeBtn       = $('.ftm-close');
  const countEl        = $('[data-count]');
  const emptyEl        = $('.ftm-empty');
  const formEl         = $('.ftm-form');

  let currentRows = null;
  let updateCb = typeof onUpdate === 'function' ? onUpdate : null;
  let autoOwnership = autoPopulateOwnership;

  function populateFacilities(resetType = false, selectIndex = 0) {
    facilitySelect.innerHTML = '';
    if (!currentRows) return;

    const others = listOtherFacilities(currentRows);
    countEl.textContent = String(others.length);

    if (others.length === 0) {
      emptyEl.hidden = false;
      formEl.hidden = true;
      applyBtn.disabled = true;
      return;
    }

    emptyEl.hidden = true;
    formEl.hidden = false;

    for (const row of others) {
      const label = `${row.Facility} — ${row.Woreda || row.Zone || '?'}`;
      facilitySelect.appendChild(new Option(label, row.oid));
    }

    // Select the requested index, clamped to the new list length.
    const idx = Math.max(0, Math.min(selectIndex, others.length - 1));
    facilitySelect.selectedIndex = idx;

    if (resetType) typeSelect.value = '';

    syncApplyButton();
  }

  function syncApplyButton() {
    applyBtn.disabled = !typeSelect.value || !facilitySelect.value;
  }

  function applyChange() {
    if (!currentRows) return;
    const oid = facilitySelect.value;
    if (!oid) return;

    const prevIndex = facilitySelect.selectedIndex;
    const row = currentRows.find(r => r.oid === oid);
    if (!row) return;

    const oldType = row.Type;
    const newType = typeSelect.value;
    if (!newType || oldType === newType) return;

    row.Type = newType;

    let ownershipChanged = false;
    const oldOwnership = row.Ownership;
    if (autoOwnership && !row.Ownership && TYPE_OWNERSHIP_DEFAULT[newType]) {
      row.Ownership = TYPE_OWNERSHIP_DEFAULT[newType];
      ownershipChanged = true;
    }

    updateCb?.({
      row,
      oldType,
      newType,
      oldOwnership,
      newOwnership: row.Ownership,
      ownershipChanged,
    });

    // Repopulate — the classified facility leaves the list. Keep the type
    // selection (so consecutive classifications of the same type are fast)
    // and select the same index (which now points to the next facility).
    populateFacilities(false, prevIndex);
  }

  facilitySelect.addEventListener('change', syncApplyButton);
  typeSelect.addEventListener('change', syncApplyButton);
  applyBtn.addEventListener('click', applyChange);

  closeBtn.addEventListener('click', close);
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !root.hidden) close();
  });

  function open(rows) {
    currentRows = rows;
    populateFacilities(/* resetType */ true);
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
    _setAutoPopulate(v) { autoOwnership = v; },
  };
  return activeController;
}