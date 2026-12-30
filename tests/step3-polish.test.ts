import assert from 'node:assert/strict';
import { computeUniformKsAxis } from '../src/utils/format';
import {
  DEFAULT_FX_RATES,
  buildDebtReminderText,
  convertToMmk,
  formatOriginalCurrency,
  normalizeFxRates,
} from '../src/utils/currency';
import { exportMonthlyPeriodToCsv } from '../src/utils/importExport';
import { DEFAULT_SETTINGS, EMPTY_DEFAULT_WALLETS } from '../src/data/seedData';
import type { AppDataState } from '../src/types';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('computeUniformKsAxis uses single uniform unit (သန်း) with strictly ascending ticks', () => {
  const axis = computeUniformKsAxis([-1_000_000, 950_000, 3_000_000, 5_000_000, 6_700_000], 5);
  assert.equal(axis.unit, 'million');
  assert.ok(axis.ticks.length >= 3);
  assert.ok(axis.ticks.includes(0));
  for (let i = 1; i < axis.ticks.length; i++) {
    assert.ok(axis.ticks[i] > axis.ticks[i - 1], 'ticks must be strictly ascending');
  }
  const labels = axis.ticks.map((t) => axis.formatTick(t, 'my'));
  for (const lbl of labels) {
    assert.equal(lbl.includes('သိန်း'), false, `mixed unit found: ${lbl}`);
    if (lbl !== '0') {
      assert.ok(lbl.endsWith('သန်း'), `expected သန်း suffix on ${lbl}`);
    }
  }
});

test('computeUniformKsAxis uses single uniform unit (သိန်း) for lakh-range values', () => {
  const axis = computeUniformKsAxis([0, 250_000, 850_000], 5);
  assert.equal(axis.unit, 'lakh');
  for (let i = 1; i < axis.ticks.length; i++) {
    assert.ok(axis.ticks[i] > axis.ticks[i - 1]);
  }
  const labels = axis.ticks.map((t) => axis.formatTick(t, 'my'));
  for (const lbl of labels) {
    assert.equal(lbl.includes('သန်း'), false, `mixed unit found: ${lbl}`);
    if (lbl !== '0') assert.ok(lbl.endsWith('သိန်း'), `expected သိန်း suffix on ${lbl}`);
  }
});

test('computeUniformKsAxis handles all-zero wallet balances cleanly', () => {
  const axis = computeUniformKsAxis([0, 0, 0], 5);
  assert.ok(axis.ticks.length >= 2);
  assert.equal(axis.ticks[0], 0);
  assert.ok(axis.ticks[axis.ticks.length - 1] > 0);
});

test('normalizeFxRates and convertToMmk handle MMK/JPY/THB/USD accurately', () => {
  const clean = normalizeFxRates({ JPY: -5, THB: 0, USD: 4550 });
  assert.equal(clean.JPY, DEFAULT_FX_RATES.JPY);
  assert.equal(clean.THB, DEFAULT_FX_RATES.THB);
  assert.equal(clean.USD, 4550);

  const mmk = convertToMmk(12500, 'MMK', clean);
  assert.equal(mmk.amountMmk, 12500);
  assert.equal(mmk.rateUsed, 1);

  const jpy = convertToMmk(5000, 'JPY', { JPY: 30, THB: 130, USD: 4400 });
  assert.equal(jpy.amountMmk, 150000);
  assert.equal(jpy.currency, 'JPY');
  assert.equal(jpy.originalAmount, 5000);
  assert.equal(jpy.rateUsed, 30);

  const thb = convertToMmk(100, 'THB', { JPY: 30, THB: 135, USD: 4400 });
  assert.equal(thb.amountMmk, 13500);

  const usd = convertToMmk(12.5, 'USD', { JPY: 30, THB: 135, USD: 4400 });
  assert.equal(usd.amountMmk, 55000);
  assert.equal(formatOriginalCurrency(12.5, 'USD'), 'USD 12.50');
  assert.equal(formatOriginalCurrency(5000, 'JPY'), 'JPY 5,000');
});

test('buildDebtReminderText generates polite Burmese reminder with name, remaining ကျပ်, and due date', () => {
  const recv = buildDebtReminderText(
    {
      type: 'receivable',
      person: 'ကိုမင်း',
      amount: 200000,
      paidAmount: 50000,
      dueDate: '2026-12-31',
    },
    'my'
  );
  assert.ok(recv.includes('ကိုမင်း'));
  assert.ok(recv.includes('150,000 ကျပ်'));
  assert.ok(recv.includes('2026'));

  const pay = buildDebtReminderText(
    {
      type: 'payable',
      person: 'မအေး',
      amount: 100000,
      paidAmount: 0,
      dueDate: '2026-12-30',
    },
    'my'
  );
  assert.ok(pay.includes('မအေး'));
  assert.ok(pay.includes('100,000 ကျပ်'));
});

test('exportMonthlyPeriodToCsv includes UTF-8 BOM, filters by period, preserves Myanmar text & FX metadata', () => {
  const state: AppDataState = {
    schemaVersion: 2,
    wallets: [...EMPTY_DEFAULT_WALLETS],
    categories: [{ id: 'c_food', name: 'အစားအသောက်', type: 'expense', icon: 'restaurant', color: '#f97316' }],
    tags: [],
    transactions: [
      {
        id: 't1',
        type: 'expense',
        amount: 150000,
        currency: 'JPY',
        originalAmount: 5000,
        fxRateToMmk: 30,
        walletId: EMPTY_DEFAULT_WALLETS[0].id,
        categoryId: 'c_food',
        date: '2026-12-10',
        time: '12:30',
        note: 'ရာမင်ခေါက်ဆွဲ',
        tagIds: [],
        createdAt: '2026-12-10T06:00:00.000Z',
        updatedAt: '2026-12-10T06:00:00.000Z',
      },
      {
        id: 't2',
        type: 'income',
        amount: 500000,
        walletId: EMPTY_DEFAULT_WALLETS[0].id,
        date: '2026-11-15',
        time: '09:00',
        note: 'ယခင်လ',
        tagIds: [],
        createdAt: '2026-11-15T02:30:00.000Z',
        updatedAt: '2026-11-15T02:30:00.000Z',
      },
    ],
    budgets: [],
    recurringRules: [],
    debts: [],
    savingsGoals: [],
    history: [],
    hiddenNotes: [],
    syncQueue: [],
    oversightLog: [],
    settings: { ...DEFAULT_SETTINGS },
  };

  const csv = exportMonthlyPeriodToCsv(state, {
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    label: 'ဒီဇင်ဘာ 2026',
  });
  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM');
  assert.ok(csv.includes('ရာမင်ခေါက်ဆွဲ'));
  assert.ok(csv.includes('JPY'));
  assert.ok(csv.includes('5000'));
  assert.ok(csv.includes('150000'));
  assert.equal(csv.includes('ယခင်လ'), false, 'out-of-period rows must be excluded');
});

console.log(`ALL ${passed} STEP 3 POLISH TESTS PASSED`);
