/**
 * Drawer Count — money math in integer cents.
 * Safe to import from the browser (ESM) and from Node tests.
 */

export const BILLS = [
  { id: 'b100', label: '$100', cents: 10000, rare: false, kind: 'bill' },
  { id: 'b50',  label: '$50',  cents: 5000,  rare: false, kind: 'bill' },
  { id: 'b20',  label: '$20',  cents: 2000,  rare: false, kind: 'bill' },
  { id: 'b10',  label: '$10',  cents: 1000,  rare: false, kind: 'bill' },
  { id: 'b5',   label: '$5',   cents: 500,   rare: false, kind: 'bill' },
  { id: 'b2',   label: '$2',   cents: 200,   rare: true,  kind: 'bill' },
  { id: 'b1',   label: '$1',   cents: 100,   rare: false, kind: 'bill' },
];

export const COINS = [
  { id: 'c100', label: '$1 coin', shortLabel: '$1', cents: 100, rare: true,  kind: 'coin' },
  { id: 'c50',  label: '50¢',     shortLabel: '50¢', cents: 50,  rare: true,  kind: 'coin' },
  { id: 'c25',  label: '25¢',     shortLabel: '25¢', cents: 25,  rare: false, kind: 'coin' },
  { id: 'c10',  label: '10¢',     shortLabel: '10¢', cents: 10,  rare: false, kind: 'coin' },
  { id: 'c5',   label: '5¢',      shortLabel: '5¢',  cents: 5,   rare: false, kind: 'coin' },
  { id: 'c1',   label: '1¢',      shortLabel: '1¢',  cents: 1,   rare: false, kind: 'coin' },
];

/** Standard U.S. roll sizes and face values, matching CalculatorSoup. */
export const ROLLS = [
  { id: 'r25',  label: 'Quarters',     detail: '40 × 25¢', cents: 1000, coinsPerRoll: 40, coinCents: 25,  rare: false, kind: 'roll' },
  { id: 'r10',  label: 'Dimes',        detail: '50 × 10¢', cents: 500,  coinsPerRoll: 50, coinCents: 10,  rare: false, kind: 'roll' },
  { id: 'r5',   label: 'Nickels',      detail: '40 × 5¢',  cents: 200,  coinsPerRoll: 40, coinCents: 5,   rare: false, kind: 'roll' },
  { id: 'r1',   label: 'Pennies',      detail: '50 × 1¢',  cents: 50,   coinsPerRoll: 50, coinCents: 1,   rare: false, kind: 'roll' },
  { id: 'r50',  label: 'Half-dollars', detail: '20 × 50¢', cents: 1000, coinsPerRoll: 20, coinCents: 50,  rare: true,  kind: 'roll' },
  { id: 'r100', label: 'Dollar coins', detail: '25 × $1',  cents: 2500, coinsPerRoll: 25, coinCents: 100, rare: true,  kind: 'roll' },
];

export const ALL_DENOMS = [...BILLS, ...COINS, ...ROLLS];
export const DEFAULT_TARGET_CENTS = 10000;
export const MAX_COUNT = 9999;

const DENOM_BY_ID = Object.fromEntries(ALL_DENOMS.map((d) => [d.id, d]));

export function denomById(id) {
  return DENOM_BY_ID[id] || null;
}

export function emptyCounts() {
  const counts = {};
  for (const d of ALL_DENOMS) counts[d.id] = 0;
  return counts;
}

export function clampCount(value) {
  const n = typeof value === 'number' ? value : parseInt(String(value).replace(/[^\d-]/g, ''), 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(MAX_COUNT, Math.round(n));
}

export function rowSubtotal(denom, count) {
  return denom.cents * clampCount(count);
}

export function totalCents(counts, denoms = ALL_DENOMS) {
  let total = 0;
  for (const d of denoms) {
    total += d.cents * clampCount(counts[d.id]);
  }
  return total;
}

export function sectionTotals(counts) {
  const bills = totalCents(counts, BILLS);
  const coins = totalCents(counts, COINS);
  const rolls = totalCents(counts, ROLLS);
  return {
    bills,
    coins,
    rolls,
    billCount: countOf(counts, BILLS),
    coinCount: countOf(counts, COINS),
    rollCount: countOf(counts, ROLLS),
    grand: bills + coins + rolls,
  };
}

function countOf(counts, denoms) {
  let n = 0;
  for (const d of denoms) n += clampCount(counts[d.id]);
  return n;
}

export function overShort(total, target) {
  return total - target;
}

/** Positive means deposit to the safe; negative means pull to bring the drawer up to the bank. */
export function depositOrPull(endTotal, startingBank) {
  return endTotal - startingBank;
}

export function formatCents(cents, { signed = false } = {}) {
  const n = Math.round(Number(cents) || 0);
  const neg = n < 0;
  const abs = Math.abs(n);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const core = `$${dollars.toLocaleString('en-US')}.${String(rem).padStart(2, '0')}`;
  if (neg) return `-${core}`;
  if (signed && n > 0) return `+${core}`;
  return core;
}

/**
 * Suggest which denominations to drop (deposit) so the drawer keeps the target
 * bank. Prefers depositing large bills and leaving coin and small bills for change.
 * If the total is under the target, everything stays and nothing is deposited.
 */
export function suggestDeposit(counts, targetCents, denoms = ALL_DENOMS) {
  const leave = emptyCounts();
  const deposit = emptyCounts();
  for (const d of denoms) {
    leave[d.id] = clampCount(counts[d.id]);
  }
  let leaveTotal = totalCents(leave, denoms);
  if (leaveTotal <= targetCents) {
    return { leave, deposit, leaveTotal, depositTotal: 0 };
  }
  const byValueDesc = [...denoms].sort((a, b) => b.cents - a.cents || b.id.localeCompare(a.id));
  for (const d of byValueDesc) {
    while (leave[d.id] > 0 && leaveTotal - d.cents >= targetCents) {
      leave[d.id] -= 1;
      deposit[d.id] += 1;
      leaveTotal -= d.cents;
    }
  }
  return {
    leave,
    deposit,
    leaveTotal,
    depositTotal: totalCents(deposit, denoms),
  };
}

export function hasAnyCount(counts) {
  for (const d of ALL_DENOMS) {
    if (clampCount(counts[d.id]) > 0) return true;
  }
  return false;
}

export function nonzeroRows(counts, denoms = ALL_DENOMS) {
  return denoms
    .filter((d) => clampCount(counts[d.id]) > 0)
    .map((d) => ({
      denom: d,
      count: clampCount(counts[d.id]),
      subtotal: rowSubtotal(d, counts[d.id]),
    }));
}

export function formatChicago(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).formatToParts(date);
  const get = (type) => (parts.find((p) => p.type === type) || {}).value || '';
  const dateStr = `${get('weekday')}, ${get('month')} ${get('day')}, ${get('year')}`;
  const timeStr = `${get('hour')}:${get('minute')} ${get('dayPeriod')} ${get('timeZoneName')}`;
  return { dateStr, timeStr, label: `${dateStr}  ${timeStr}` };
}

export function buildSummaryText(entry) {
  const lines = [];
  lines.push('DRAWER COUNT');
  lines.push(entry.shift === 'end' ? 'End of Shift' : 'Start of Shift');
  lines.push(entry.whenLabel);
  lines.push('');

  const addSection = (title, rows, sectionTotal, pieceCount, unit) => {
    if (!rows.length) return;
    lines.push(title);
    for (const row of rows) {
      const name = row.denom.kind === 'roll'
        ? `${row.denom.label} (${row.denom.detail})`
        : row.denom.label;
      const left = `${name}  × ${row.count}`;
      const right = formatCents(row.subtotal);
      lines.push(`${left.padEnd(28)} ${right}`);
    }
    lines.push(
      `Total ${title}  (${pieceCount} ${unit})`.padEnd(28) + ' ' + formatCents(sectionTotal),
    );
    lines.push('');
  };

  const bills = nonzeroRows(entry.counts, BILLS);
  const coins = nonzeroRows(entry.counts, COINS);
  const rolls = nonzeroRows(entry.counts, ROLLS);
  const sections = sectionTotals(entry.counts);
  addSection('Bills', bills, sections.bills, sections.billCount, 'notes');
  addSection('Coins', coins, sections.coins, sections.coinCount, 'coins');
  addSection('Rolled coins', rolls, sections.rolls, sections.rollCount, 'rolls');

  lines.push(`TOTAL`.padEnd(28) + ' ' + formatCents(sections.grand));
  lines.push(`Starting bank`.padEnd(28) + ' ' + formatCents(entry.targetCents));

  const diff = overShort(sections.grand, entry.targetCents);
  if (entry.shift === 'start') {
    const tag = diff === 0 ? 'Even with bank' : diff > 0 ? 'Over' : 'Short';
    lines.push(`${tag}`.padEnd(28) + ' ' + formatCents(diff, { signed: true }));
  } else {
    const drop = depositOrPull(sections.grand, entry.targetCents);
    if (drop >= 0) {
      lines.push(`Deposit`.padEnd(28) + ' ' + formatCents(drop));
    } else {
      lines.push(`Pull to reach bank`.padEnd(28) + ' ' + formatCents(-drop));
    }
    if (typeof entry.startTotalCents === 'number') {
      lines.push(`Started at`.padEnd(28) + ' ' + formatCents(entry.startTotalCents));
      lines.push(
        `vs start`.padEnd(28) + ' ' + formatCents(sections.grand - entry.startTotalCents, { signed: true }),
      );
    }
    if (entry.suggestion && entry.suggestion.depositTotal > 0) {
      const dropRows = nonzeroRows(entry.suggestion.deposit);
      if (dropRows.length) {
        lines.push('');
        lines.push('Suggested drop (leave bank in drawer)');
        for (const row of dropRows) {
          const name = row.denom.kind === 'roll'
            ? `${row.denom.label} (${row.denom.detail})`
            : row.denom.label;
          lines.push(`${name}  × ${row.count}`.padEnd(28) + ' ' + formatCents(row.subtotal));
        }
        lines.push(`Deposit total`.padEnd(28) + ' ' + formatCents(entry.suggestion.depositTotal));
        lines.push(`Leave in drawer`.padEnd(28) + ' ' + formatCents(entry.suggestion.leaveTotal));
      }
    }
  }
  return lines.join('\n');
}
