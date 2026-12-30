import assert from 'node:assert/strict';
import { AppDataState, Transaction } from '../src/types';
import { DEFAULT_SETTINGS } from '../src/data/seedData';
import {
  findDuplicateByTransactionNo,
  getTransactionNo,
  normalizeTransactionNo,
} from '../src/utils/financeHelpers';
import {
  exportMonthlyPeriodToCsv,
  exportTransactionsToCsv,
  parseCsvImport,
} from '../src/utils/importExport';
import { computeCanonicalContentHash } from '../src/utils/supabaseSync';

function makeBaseState(txs: Transaction[]): AppDataState {
  return {
    schemaVersion: 2,
    wallets: [
      {
        id: 'w_kpay',
        name: 'KPay',
        icon: 'wallet',
        color: '#22D3EE',
        openingBalance: 100000,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    categories: [
      {
        id: 'c_food',
        name: 'အစားအသောက်',
        type: 'expense',
        icon: 'restaurant',
        color: '#FB7185',
      },
    ],
    tags: [],
    transactions: txs,
    budgets: [],
    recurringRules: [],
    debts: [],
    savingsGoals: [],
    hiddenNotes: [],
    history: [],
    syncQueue: [],
    oversightLog: [],
    settings: {
      ...DEFAULT_SETTINGS,
      fxRates: { JPY: 28, THB: 120, USD: 4500 },
    },
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('normalizeTransactionNo and getTransactionNo handle both transactionNo and legacy txNo', () => {
  assert.equal(normalizeTransactionNo(' 0100-4379 0303 '), '010043790303');
  assert.equal(getTransactionNo({ transactionNo: '01004379030348812033' }), '01004379030348812033');
  assert.equal(getTransactionNo({ txNo: 'WAVE-99887766' }), 'WAVE-99887766');
  assert.equal(getTransactionNo({}), '');
});

test('findDuplicateByTransactionNo detects exact & legacy matches and respects excludeId', () => {
  const existing: Transaction[] = [
    {
      id: 'tx_1',
      type: 'expense',
      amount: 15000,
      walletId: 'w_kpay',
      categoryId: 'c_food',
      date: '2026-12-20',
      time: '12:30',
      note: 'Lunch',
      tagIds: [],
      transactionNo: '01004379030348812033',
      createdAt: '2026-12-20T06:00:00.000Z',
      updatedAt: '2026-12-20T06:00:00.000Z',
    },
    {
      id: 'tx_legacy',
      type: 'expense',
      amount: 8000,
      walletId: 'w_kpay',
      categoryId: 'c_food',
      date: '2026-12-21',
      time: '14:00',
      note: 'Tea',
      tagIds: [],
      txNo: 'WV-12345678',
      createdAt: '2026-12-21T07:30:00.000Z',
      updatedAt: '2026-12-21T07:30:00.000Z',
    },
  ];

  assert.equal(findDuplicateByTransactionNo('01004379030348812033', existing)?.id, 'tx_1');
  assert.equal(findDuplicateByTransactionNo('0100 4379-030348812033', existing)?.id, 'tx_1');
  assert.equal(findDuplicateByTransactionNo('01004379030348812033', existing, 'tx_1'), null);
  assert.equal(findDuplicateByTransactionNo('wv12345678', existing)?.id, 'tx_legacy');
  assert.equal(findDuplicateByTransactionNo('9999999999', existing), null);
});

test('CSV export includes Transaction No. column and parseCsvImport round-trips it cleanly', () => {
  const tx: Transaction = {
    id: 'tx_csv_1',
    type: 'expense',
    amount: 25000,
    walletId: 'w_kpay',
    categoryId: 'c_food',
    date: '2026-12-25',
    time: '18:00',
    note: 'ညစာစားသောက်စရိတ်',
    tagIds: [],
    transactionNo: '01004379030348812033',
    createdAt: '2026-12-25T11:30:00.000Z',
    updatedAt: '2026-12-25T11:30:00.000Z',
  };
  const state = makeBaseState([tx]);
  const fullCsv = exportTransactionsToCsv(state);
  assert.ok(fullCsv.startsWith('\uFEFF'), 'Full CSV must start with UTF-8 BOM');
  assert.ok(fullCsv.includes('Transaction No.'), 'Full CSV header must include Transaction No.');
  assert.ok(fullCsv.includes('01004379030348812033'), 'Full CSV row must include transactionNo value');

  const monthlyCsv = exportMonthlyPeriodToCsv(state, {
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    label: 'ဒီဇင်ဘာ 2026',
  });
  assert.ok(monthlyCsv.startsWith('\uFEFF'), 'Monthly CSV must start with UTF-8 BOM');
  assert.ok(monthlyCsv.includes('Transaction No.'), 'Monthly CSV header must include Transaction No.');
  assert.ok(monthlyCsv.includes('01004379030348812033'), 'Monthly CSV row must include transactionNo value');

  const imported = parseCsvImport(fullCsv, makeBaseState([]));
  assert.equal(imported.importedCount, 1);
  assert.equal(imported.newTransactions[0].transactionNo, '01004379030348812033');
  assert.equal(imported.newTransactions[0].txNo, '01004379030348812033');
});

test('computeCanonicalContentHash reacts to transactionNo changes and aligns legacy txNo', () => {
  const baseTx: Transaction = {
    id: 'tx_hash',
    type: 'expense',
    amount: 12000,
    walletId: 'w_kpay',
    categoryId: 'c_food',
    date: '2026-12-22',
    time: '10:00',
    note: 'Coffee',
    tagIds: [],
    createdAt: '2026-12-22T03:30:00.000Z',
    updatedAt: '2026-12-22T03:30:00.000Z',
  };
  const hEmpty = computeCanonicalContentHash(makeBaseState([baseTx]));
  const hWithNew = computeCanonicalContentHash(
    makeBaseState([{ ...baseTx, transactionNo: '01004379030348812033' }])
  );
  const hWithLegacy = computeCanonicalContentHash(
    makeBaseState([{ ...baseTx, txNo: '01004379030348812033' }])
  );
  assert.notEqual(hEmpty, hWithNew, 'Hash must change when transactionNo is added');
  assert.equal(hWithNew, hWithLegacy, 'Hash must treat legacy txNo and transactionNo identically');
});

console.log(`ALL ${passed} TRANSACTION NO. TESTS PASSED`);
