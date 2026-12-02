import assert from 'node:assert/strict';
import {
  BILLS, COINS, ROLLS, ALL_DENOMS, DEFAULT_TARGET_CENTS,
  emptyCounts, clampCount, rowSubtotal, totalCents, sectionTotals,
  overShort, depositOrPull, formatCents, suggestDeposit, hasAnyCount,
  nonzeroRows, buildSummaryText,
} from '../calc.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('ok  ', name);
}

test('USD bill face values in cents', () => {
  const expected = { b100: 10000, b50: 5000, b20: 2000, b10: 1000, b5: 500, b2: 200, b1: 100 };
  for (const b of BILLS) assert.equal(b.cents, expected[b.id], b.id);
});

test('USD coin face values in cents', () => {
  const expected = { c100: 100, c50: 50, c25: 25, c10: 10, c5: 5, c1: 1 };
  for (const c of COINS) assert.equal(c.cents, expected[c.id], c.id);
});

test('standard US roll values match CalculatorSoup', () => {
  // pennies 50×1¢=$0.50, nickels 40×5¢=$2, dimes 50×10¢=$5,
  // quarters 40×25¢=$10, halves 20×50¢=$10, dollars 25×$1=$25
  const expected = {
    r1: { cents: 50, coins: 50 },
    r5: { cents: 200, coins: 40 },
    r10: { cents: 500, coins: 50 },
    r25: { cents: 1000, coins: 40 },
    r50: { cents: 1000, coins: 20 },
    r100: { cents: 2500, coins: 25 },
  };
  for (const r of ROLLS) {
    assert.equal(r.cents, expected[r.id].cents, r.id + ' cents');
    assert.equal(r.coinsPerRoll, expected[r.id].coins, r.id + ' coins');
    assert.equal(r.coinsPerRoll * r.coinCents, r.cents, r.id + ' product');
  }
});

test('clampCount bounds and parsing', () => {
  assert.equal(clampCount(''), 0);
  assert.equal(clampCount('abc'), 0);
  assert.equal(clampCount(-3), 0);
  assert.equal(clampCount(4.7), 5);
  assert.equal(clampCount('12'), 12);
  assert.equal(clampCount(100000), 9999);
});

test('row subtotals use integer cents', () => {
  const q = ROLLS.find((d) => d.id === 'r25');
  assert.equal(rowSubtotal(q, 2), 2000);
  const penny = COINS.find((d) => d.id === 'c1');
  assert.equal(rowSubtotal(penny, 8), 8);
  const hundred = BILLS.find((d) => d.id === 'b100');
  assert.equal(rowSubtotal(hundred, 2), 20000);
});

test('CalculatorSoup sample totals exactly $464.28', () => {
  // From a live solve on calculatorsoup.com with these counts
  const c = emptyCounts();
  Object.assign(c, {
    b1: 3, b2: 1, b5: 2, b10: 4, b20: 5, b50: 1, b100: 2,
    c1: 8, c5: 6, c10: 4, c25: 12, c50: 1, c100: 2,
    r1: 2, r5: 1, r10: 1, r25: 2, r50: 0, r100: 1,
  });
  const s = sectionTotals(c);
  assert.equal(s.bills, 40500, 'notes $405');
  assert.equal(s.coins, 628, 'coins $6.28');
  assert.equal(s.rolls, 5300, 'rolls $53');
  assert.equal(s.grand, 46428, 'grand $464.28');
  assert.equal(s.billCount, 18);
  assert.equal(s.coinCount, 33);
  assert.equal(s.rollCount, 7);
  assert.equal(totalCents(c), 46428);
});

test('over/short and deposit/pull', () => {
  assert.equal(overShort(20340, 20000), 340);
  assert.equal(overShort(19800, 20000), -200);
  assert.equal(overShort(20000, 20000), 0);
  assert.equal(depositOrPull(46428, 20000), 26428);
  assert.equal(depositOrPull(18500, 20000), -1500);
  assert.equal(DEFAULT_TARGET_CENTS, 10000);
});

test('formatCents', () => {
  assert.equal(formatCents(0), '$0.00');
  assert.equal(formatCents(1), '$0.01');
  assert.equal(formatCents(100), '$1.00');
  assert.equal(formatCents(20000), '$200.00');
  assert.equal(formatCents(46428), '$464.28');
  assert.equal(formatCents(-1500), '-$15.00');
  assert.equal(formatCents(340, { signed: true }), '+$3.40');
  assert.equal(formatCents(0, { signed: true }), '$0.00');
  assert.equal(formatCents(123456789), '$1,234,567.89');
});

test('suggestDeposit leaves the $200 bank using smaller bills', () => {
  const c = emptyCounts();
  Object.assign(c, { b100: 3, b20: 5 }); // $400
  const s = suggestDeposit(c, 20000);
  assert.equal(s.leave.b100, 1);
  assert.equal(s.leave.b20, 5);
  assert.equal(s.leaveTotal, 20000);
  assert.equal(s.deposit.b100, 2);
  assert.equal(s.depositTotal, 20000);
});

test('suggestDeposit deposits nothing when under the bank', () => {
  const c = emptyCounts();
  c.b20 = 8; // $160
  const s = suggestDeposit(c, 20000);
  assert.equal(s.depositTotal, 0);
  assert.equal(s.leave.b20, 8);
  assert.equal(s.leaveTotal, 16000);
});

test('suggestDeposit never drops the drawer below the target', () => {
  const c = emptyCounts();
  c.b20 = 11; // $220, target $200 — cannot make exact $200 with only $20s
  const s = suggestDeposit(c, 20000);
  assert.ok(s.leaveTotal >= 20000);
  assert.equal(s.leave.b20, 10);
  assert.equal(s.leaveTotal, 20000);
  assert.equal(s.deposit.b20, 1);
});

test('empty and nonzero helpers', () => {
  const c = emptyCounts();
  assert.equal(hasAnyCount(c), false);
  assert.equal(nonzeroRows(c).length, 0);
  assert.equal(Object.keys(c).length, ALL_DENOMS.length);
  c.b1 = 2;
  assert.equal(hasAnyCount(c), true);
  assert.equal(nonzeroRows(c).length, 1);
});

test('summary text includes breakdown and deposit', () => {
  const counts = emptyCounts();
  Object.assign(counts, { b100: 2, b20: 5, r25: 1 });
  const text = buildSummaryText({
    shift: 'end',
    whenLabel: 'Wed, Dec 2, 2026  12:00 PM CST',
    counts,
    targetCents: 20000,
    startTotalCents: 20000,
    suggestion: suggestDeposit(counts, 20000),
  });
  assert.match(text, /DRAWER COUNT/);
  assert.match(text, /End of Shift/);
  assert.match(text, /\$100/);
  assert.match(text, /TOTAL/);
  assert.match(text, /Deposit/);
  assert.match(text, /Suggested drop/);
});

console.log(`\n${passed} tests passed`);
