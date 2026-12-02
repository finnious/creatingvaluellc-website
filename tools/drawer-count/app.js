import {
  BILLS, COINS, ROLLS, DEFAULT_TARGET_CENTS,
  emptyCounts, clampCount, rowSubtotal, sectionTotals,
  overShort, depositOrPull, formatCents, suggestDeposit,
  hasAnyCount, nonzeroRows, formatChicago, buildSummaryText,
} from './calc.js';

const STORAGE_KEY = 'drawer-count:v1';
const HISTORY_LIMIT = 20;

const state = loadState();
let summaryEntry = null;

const els = {
  tabStart: document.getElementById('tab-start'),
  tabEnd: document.getElementById('tab-end'),
  bankField: document.getElementById('bankField'),
  billsRows: document.getElementById('billsRows'),
  coinsRows: document.getElementById('coinsRows'),
  rollsRows: document.getElementById('rollsRows'),
  rollsToggle: document.getElementById('rollsToggle'),
  rareToggle: document.getElementById('rareToggle'),
  clearBtn: document.getElementById('clearBtn'),
  grandTotal: document.getElementById('grandTotal'),
  dockStatus: document.getElementById('dockStatus'),
  dockExtra: document.getElementById('dockExtra'),
  doneBtn: document.getElementById('doneBtn'),
  historyBtn: document.getElementById('historyBtn'),
  summaryPanel: document.getElementById('summaryPanel'),
  summaryBody: document.getElementById('summaryBody'),
  summaryClose: document.getElementById('summaryClose'),
  summaryDone: document.getElementById('summaryDone'),
  copyBtn: document.getElementById('copyBtn'),
  shareBtn: document.getElementById('shareBtn'),
  historyPanel: document.getElementById('historyPanel'),
  historyList: document.getElementById('historyList'),
  historyClose: document.getElementById('historyClose'),
  confirmBack: document.getElementById('confirmBack'),
  confirmCancel: document.getElementById('confirmCancel'),
  confirmOk: document.getElementById('confirmOk'),
  toast: document.getElementById('toast'),
};

function defaultState() {
  return {
    shift: 'start',
    targetCents: DEFAULT_TARGET_CENTS,
    bankMigratedFrom200: false,
    showRare: false,
    showRolls: false,
    start: emptyCounts(),
    end: emptyCounts(),
    history: [],
  };
}

function loadState() {
  const base = defaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    const mergeCounts = (saved) => {
      const counts = emptyCounts();
      if (saved && typeof saved === 'object') {
        for (const id of Object.keys(counts)) {
          counts[id] = clampCount(saved[id]);
        }
      }
      return counts;
    };
    const rawTarget = Math.max(0, Math.round(Number(parsed.targetCents) || DEFAULT_TARGET_CENTS));
    const alreadyMigrated = Boolean(parsed.bankMigratedFrom200);
    // One-time migrate of the old $200 default to the new $100 default.
    const shouldMigrate = !alreadyMigrated && rawTarget === 20000;
    return {
      ...base,
      shift: parsed.shift === 'end' ? 'end' : 'start',
      targetCents: shouldMigrate ? DEFAULT_TARGET_CENTS : rawTarget,
      bankMigratedFrom200: alreadyMigrated || shouldMigrate || rawTarget !== 20000,
      showRare: Boolean(parsed.showRare),
      showRolls: Boolean(parsed.showRolls),
      start: mergeCounts(parsed.start),
      end: mergeCounts(parsed.end),
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, HISTORY_LIMIT) : [],
    };
  } catch {
    return base;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private mode or full storage — keep going in memory.
  }
}

function currentCounts() {
  return state.shift === 'end' ? state.end : state.start;
}

function parseMoneyToCents(raw) {
  const cleaned = String(raw).trim().replace(/[$,\s]/g, '');
  if (!cleaned) return 0;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

function rowHtml(denom) {
  const count = clampCount(currentCounts()[denom.id]);
  const sub = rowSubtotal(denom, count);
  const rareClass = denom.rare ? ' rare' : '';
  const hidden = denom.rare && !state.showRare ? ' rare-hidden' : '';
  const detail = denom.kind === 'roll'
    ? `${denom.detail} · ${formatCents(denom.cents)}`
    : '';
  return `<div class="row${rareClass}${hidden}" data-id="${denom.id}">
    <div class="denom">
      <div class="name">${escapeHtml(denom.label)}</div>
      ${detail ? `<div class="detail">${escapeHtml(detail)}</div>` : ''}
    </div>
    <button class="step minus" type="button" data-act="dec" aria-label="Decrease ${escapeHtml(denom.label)}">−</button>
    <input class="count" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4"
      aria-label="Count of ${escapeHtml(denom.label)}" value="${count || ''}" placeholder="0" />
    <button class="step plus" type="button" data-act="inc" aria-label="Increase ${escapeHtml(denom.label)}">+</button>
    <div class="subtotal${sub ? ' has-value' : ''}">${formatCents(sub)}</div>
  </div>`;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderRows() {
  els.billsRows.innerHTML = BILLS.map(rowHtml).join('');
  els.coinsRows.innerHTML = COINS.map(rowHtml).join('');
  els.rollsRows.innerHTML = ROLLS.map(rowHtml).join('');
  els.rollsRows.hidden = !state.showRolls;
  els.rollsToggle.textContent = state.showRolls ? 'Hide rolled coins' : 'Show rolled coins';
  els.rareToggle.textContent = state.showRare
    ? 'Hide $2, 50¢, $1 coin'
    : 'Show $2, 50¢, $1 coin';
  attachSteppers();
}

function renderMeta() {
  els.bankField.value = formatCents(state.targetCents);
  els.tabStart.setAttribute('aria-selected', state.shift === 'start' ? 'true' : 'false');
  els.tabEnd.setAttribute('aria-selected', state.shift === 'end' ? 'true' : 'false');
}

function renderTotals() {
  const counts = currentCounts();
  const sections = sectionTotals(counts);
  document.querySelector('[data-sec="bills"]').textContent = formatCents(sections.bills);
  document.querySelector('[data-sec="coins"]').textContent = formatCents(sections.coins);
  document.querySelector('[data-sec="rolls"]').textContent = formatCents(sections.rolls);
  els.grandTotal.textContent = formatCents(sections.grand);

  const diff = overShort(sections.grand, state.targetCents);
  const bank = formatCents(state.targetCents);
  const status = els.dockStatus;
  status.classList.remove('over', 'short', 'even');
  if (state.shift === 'start') {
    if (diff > 0) {
      status.classList.add('over');
      status.textContent = `${formatCents(diff, { signed: true })} over ${bank} bank`;
    } else if (diff < 0) {
      status.classList.add('short');
      status.textContent = `${formatCents(Math.abs(diff))} short of ${bank} bank`;
    } else {
      status.classList.add('even');
      status.textContent = `Even with ${bank} bank`;
    }
    els.dockExtra.textContent = '';
  } else {
    const drop = depositOrPull(sections.grand, state.targetCents);
    if (drop > 0) {
      status.classList.add('over');
      status.textContent = `Deposit ${formatCents(drop)}`;
    } else if (drop < 0) {
      status.classList.add('short');
      status.textContent = `Pull ${formatCents(-drop)} to reach bank`;
    } else {
      status.classList.add('even');
      status.textContent = `Even with ${bank} bank`;
    }
    const startTotal = sectionTotals(state.start).grand;
    els.dockExtra.textContent = hasAnyCount(state.start)
      ? `Started at ${formatCents(startTotal)}`
      : '';
  }

  // Live subtotals in visible rows (when we don't full re-render)
  for (const row of document.querySelectorAll('.row[data-id]')) {
    const id = row.dataset.id;
    const denom = [...BILLS, ...COINS, ...ROLLS].find((d) => d.id === id);
    if (!denom) continue;
    const sub = rowSubtotal(denom, counts[id]);
    const el = row.querySelector('.subtotal');
    el.textContent = formatCents(sub);
    el.classList.toggle('has-value', sub > 0);
    const input = row.querySelector('.count');
    if (document.activeElement !== input) {
      input.value = counts[id] ? String(counts[id]) : '';
    }
    row.classList.toggle('rare-hidden', denom.rare && !state.showRare);
  }
}

function renderAll() {
  renderMeta();
  renderRows();
  renderTotals();
}

function setCount(id, value) {
  currentCounts()[id] = clampCount(value);
  saveState();
  renderTotals();
}

function bump(id, delta) {
  setCount(id, clampCount(currentCounts()[id]) + delta);
}

function bindHold(button, fn) {
  let delayTimer = null;
  let repeatTimer = null;
  const start = (e) => {
    e.preventDefault();
    fn();
    delayTimer = setTimeout(() => {
      repeatTimer = setInterval(fn, 80);
    }, 380);
  };
  const stop = () => {
    clearTimeout(delayTimer);
    clearInterval(repeatTimer);
    delayTimer = repeatTimer = null;
  };
  button.addEventListener('pointerdown', start);
  button.addEventListener('pointerup', stop);
  button.addEventListener('pointercancel', stop);
  button.addEventListener('pointerleave', stop);
}

function bindRowEvents(container) {
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('.step');
    if (!btn) return;
    // pointerdown already handled inc/dec; ignore leftover click on some browsers
  });
  container.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('.step');
    if (!btn) return;
    const row = btn.closest('.row');
    const id = row.dataset.id;
    const delta = btn.dataset.act === 'inc' ? 1 : -1;
    // Hold handling is attached once per button after render; see attachSteppers
  }, { passive: true });

  container.addEventListener('focusin', (e) => {
    if (e.target.classList.contains('count')) e.target.select();
  });
  container.addEventListener('input', (e) => {
    if (!e.target.classList.contains('count')) return;
    const id = e.target.closest('.row').dataset.id;
    const digits = e.target.value.replace(/[^\d]/g, '');
    e.target.value = digits;
    currentCounts()[id] = clampCount(digits);
    saveState();
    renderTotals();
  });
  container.addEventListener('blur', (e) => {
    if (!e.target.classList.contains('count')) return;
    const id = e.target.closest('.row').dataset.id;
    const n = clampCount(e.target.value);
    currentCounts()[id] = n;
    e.target.value = n ? String(n) : '';
    saveState();
    renderTotals();
  }, true);
  container.addEventListener('keydown', (e) => {
    if (e.target.classList.contains('count') && e.key === 'Enter') {
      e.target.blur();
    }
  });
}

function attachSteppers() {
  for (const btn of document.querySelectorAll('.step')) {
    if (btn.dataset.bound) continue;
    btn.dataset.bound = '1';
    const row = btn.closest('.row');
    const id = row.dataset.id;
    const delta = btn.dataset.act === 'inc' ? 1 : -1;
    bindHold(btn, () => bump(id, delta));
  }
}

els.tabStart.addEventListener('click', () => {
  state.shift = 'start';
  saveState();
  renderAll();
});
els.tabEnd.addEventListener('click', () => {
  state.shift = 'end';
  saveState();
  renderAll();
});

els.bankField.addEventListener('focus', () => els.bankField.select());
els.bankField.addEventListener('change', commitBank);
els.bankField.addEventListener('blur', commitBank);
els.bankField.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') els.bankField.blur();
});

function commitBank() {
  state.targetCents = parseMoneyToCents(els.bankField.value);
  if (!els.bankField.value.trim()) state.targetCents = DEFAULT_TARGET_CENTS;
  els.bankField.value = formatCents(state.targetCents);
  saveState();
  renderTotals();
}

els.rareToggle.addEventListener('click', () => {
  state.showRare = !state.showRare;
  saveState();
  renderAll();
});
els.rollsToggle.addEventListener('click', () => {
  state.showRolls = !state.showRolls;
  saveState();
  renderAll();
});

els.clearBtn.addEventListener('click', () => {
  els.confirmBack.classList.add('open');
});
els.confirmCancel.addEventListener('click', () => els.confirmBack.classList.remove('open'));
els.confirmBack.addEventListener('click', (e) => {
  if (e.target === els.confirmBack) els.confirmBack.classList.remove('open');
});
els.confirmOk.addEventListener('click', () => {
  const empty = emptyCounts();
  if (state.shift === 'end') state.end = empty;
  else state.start = empty;
  saveState();
  els.confirmBack.classList.remove('open');
  renderAll();
  showToast('Count cleared');
});

function buildEntry() {
  const counts = { ...currentCounts() };
  const sections = sectionTotals(counts);
  const when = formatChicago(new Date());
  const entry = {
    id: `${Date.now()}`,
    shift: state.shift,
    counts,
    targetCents: state.targetCents,
    totalCents: sections.grand,
    sections,
    whenMs: Date.now(),
    whenLabel: when.label,
    dateStr: when.dateStr,
    timeStr: when.timeStr,
  };
  if (state.shift === 'end') {
    if (hasAnyCount(state.start)) entry.startTotalCents = sectionTotals(state.start).grand;
    entry.suggestion = suggestDeposit(counts, state.targetCents);
  }
  entry.text = buildSummaryText(entry);
  return entry;
}

function renderSummary(entry) {
  summaryEntry = entry;
  const s = entry.sections;
  const parts = [];
  parts.push(`<div class="summary-card">
    <p class="kicker">${entry.shift === 'end' ? 'End of Shift' : 'Start of Shift'}</p>
    <p class="when">${escapeHtml(entry.dateStr)}</p>
    <p class="meta-line">${escapeHtml(entry.timeStr)}</p>
    <table class="breakdown"><tbody>
      <tr class="grand"><td>Total</td><td>${formatCents(s.grand)}</td></tr>
      <tr><td>Starting bank</td><td>${formatCents(entry.targetCents)}</td></tr>
    </tbody></table>
    ${statusBlock(entry)}
    ${sectionTable('Bills', nonzeroRows(entry.counts, BILLS), s.bills, s.billCount, 'notes')}
    ${sectionTable('Coins', nonzeroRows(entry.counts, COINS), s.coins, s.coinCount, 'coins')}
    ${sectionTable('Rolled coins', nonzeroRows(entry.counts, ROLLS), s.rolls, s.rollCount, 'rolls')}
    ${suggestionBlock(entry)}
  </div>`);
  els.summaryBody.innerHTML = parts.join('');
}

function sectionTable(title, rows, total, pieceCount, unit) {
  if (!rows.length) return '';
  const body = rows.map((row) => {
    const name = row.denom.kind === 'roll'
      ? `${escapeHtml(row.denom.label)} <span class="meta-line">(${escapeHtml(row.denom.detail)})</span>`
      : escapeHtml(row.denom.label);
    return `<tr><td>${name} × ${row.count}</td><td>${formatCents(row.subtotal)}</td></tr>`;
  }).join('');
  return `<table class="breakdown">
    <caption>${escapeHtml(title)}</caption>
    <tbody>
      ${body}
      <tr class="section-total"><td>Total ${escapeHtml(title)} (${pieceCount} ${unit})</td><td>${formatCents(total)}</td></tr>
    </tbody>
  </table>`;
}

function statusBlock(entry) {
  const diff = overShort(entry.totalCents, entry.targetCents);
  if (entry.shift === 'start') {
    let cls = 'even';
    let label = 'Even with bank';
    if (diff > 0) { cls = 'over'; label = 'Over'; }
    else if (diff < 0) { cls = 'short'; label = 'Short'; }
    return `<div class="pill-row ${cls}"><span>${label}</span><span>${formatCents(diff, { signed: true })}</span></div>`;
  }
  const drop = depositOrPull(entry.totalCents, entry.targetCents);
  let html = '';
  if (drop >= 0) {
    html += `<div class="pill-row over"><span>Deposit</span><span>${formatCents(drop)}</span></div>`;
  } else {
    html += `<div class="pill-row short"><span>Pull to reach bank</span><span>${formatCents(-drop)}</span></div>`;
  }
  if (typeof entry.startTotalCents === 'number') {
    html += `<div class="pill-row"><span>Started at</span><span>${formatCents(entry.startTotalCents)}</span></div>`;
    html += `<div class="pill-row"><span>vs start</span><span>${formatCents(entry.totalCents - entry.startTotalCents, { signed: true })}</span></div>`;
  }
  return html;
}

function suggestionBlock(entry) {
  if (!entry.suggestion || entry.suggestion.depositTotal <= 0) return '';
  const rows = nonzeroRows(entry.suggestion.deposit);
  if (!rows.length) return '';
  const body = rows.map((row) => {
    const name = row.denom.kind === 'roll'
      ? `${escapeHtml(row.denom.label)} (${escapeHtml(row.denom.detail)})`
      : escapeHtml(row.denom.label);
    return `<tr><td>${name} × ${row.count}</td><td>${formatCents(row.subtotal)}</td></tr>`;
  }).join('');
  return `<table class="breakdown">
    <caption>Suggested drop — leave the bank in the drawer</caption>
    <tbody>
      ${body}
      <tr class="section-total"><td>Deposit these</td><td>${formatCents(entry.suggestion.depositTotal)}</td></tr>
      <tr><td>Leave in drawer</td><td>${formatCents(entry.suggestion.leaveTotal)}</td></tr>
    </tbody>
  </table>`;
}

els.doneBtn.addEventListener('click', () => {
  const entry = buildEntry();
  if (hasAnyCount(entry.counts)) {
    state.history = [entry, ...state.history].slice(0, HISTORY_LIMIT);
    saveState();
  }
  renderSummary(entry);
  els.summaryPanel.classList.add('open');
  els.summaryPanel.scrollTop = 0;
});

function closeSummary() {
  els.summaryPanel.classList.remove('open');
}
els.summaryClose.addEventListener('click', closeSummary);
els.summaryDone.addEventListener('click', closeSummary);

els.copyBtn.addEventListener('click', async () => {
  if (!summaryEntry) return;
  try {
    await navigator.clipboard.writeText(summaryEntry.text);
    showToast('Copied');
  } catch {
    showToast('Could not copy');
  }
});

els.shareBtn.addEventListener('click', async () => {
  if (!summaryEntry) return;
  const data = {
    title: 'Drawer Count',
    text: summaryEntry.text,
  };
  if (navigator.share) {
    try {
      await navigator.share(data);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      await fallbackShare();
    }
  } else {
    await fallbackShare();
  }
});

async function fallbackShare() {
  try {
    await navigator.clipboard.writeText(summaryEntry.text);
    showToast('Copied — paste to text a manager');
  } catch {
    showToast('Sharing is not available on this device');
  }
}

els.historyBtn.addEventListener('click', () => {
  renderHistory();
  els.historyPanel.classList.add('open');
});
els.historyClose.addEventListener('click', () => els.historyPanel.classList.remove('open'));

function renderHistory() {
  if (!state.history.length) {
    els.historyList.innerHTML = '<p class="empty">No saved counts yet. Tap Done to save one.</p>';
    return;
  }
  els.historyList.innerHTML = state.history.map((entry) => {
    const title = entry.shift === 'end' ? 'End of Shift' : 'Start of Shift';
    const extra = entry.shift === 'end'
      ? (depositOrPull(entry.totalCents, entry.targetCents) >= 0
          ? `Deposit ${formatCents(depositOrPull(entry.totalCents, entry.targetCents))}`
          : `Pull ${formatCents(-depositOrPull(entry.totalCents, entry.targetCents))}`)
      : (overShort(entry.totalCents, entry.targetCents) === 0
          ? 'Even'
          : `${formatCents(overShort(entry.totalCents, entry.targetCents), { signed: true })} vs bank`);
    return `<button class="history-item" type="button" data-id="${escapeHtml(entry.id)}">
      <div class="top"><span>${title}</span><span>${formatCents(entry.totalCents)}</span></div>
      <div class="sub">${escapeHtml(entry.whenLabel)}<br>${extra}</div>
    </button>`;
  }).join('');
}

els.historyList.addEventListener('click', (e) => {
  const btn = e.target.closest('.history-item');
  if (!btn) return;
  const entry = state.history.find((h) => h.id === btn.dataset.id);
  if (!entry) return;
  els.historyPanel.classList.remove('open');
  renderSummary(entry);
  els.summaryPanel.classList.add('open');
  els.summaryPanel.scrollTop = 0;
});

let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 1800);
}

bindRowEvents(els.billsRows);
bindRowEvents(els.coinsRows);
bindRowEvents(els.rollsRows);

renderAll();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/tools/drawer-count/sw.js', { scope: '/tools/drawer-count/' }).catch(() => {});
  });
}
