import assert from 'node:assert/strict';
import { AppDataState, Debt, Transaction, Wallet } from '../src/types';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../src/data/seedData';
import { computeWalletBalances } from '../src/utils/accounting';
import {
  applyAutoLinkedDebtOnTxSave,
  detachOriginatingLinkedDebt,
  getAutoDebtMode,
} from '../src/utils/financeHelpers';
import {
  extractScannerDebtPerson,
  resolveReceiptSavePlan,
} from '../src/components/ReceiptScanSheet';
import { computeCanonicalContentHash, mergeCollectionsSafe } from '../src/utils/supabaseSync';

function makeBaseWallets(): Wallet[] {
  return [
    {
      id: 'w_kpay',
      name: 'KPay',
      icon: 'wallet',
      color: '#22D3EE',
      openingBalance: 500000,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'w_cash',
      name: 'ငွေသား',
      icon: 'payments',
      color: '#10B981',
      openingBalance: 200000,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];
}

function makeBaseState(txs: Transaction[], debts: Debt[]): AppDataState {
  return {
    schemaVersion: 2,
    wallets: makeBaseWallets(),
    categories: DEFAULT_CATEGORIES,
    tags: [],
    transactions: txs,
    budgets: [],
    recurringRules: [],
    debts,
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

test('getAutoDebtMode checks both category.id and normalized name and excludes repayments', () => {
  assert.equal(getAutoDebtMode({ id: 'c_lend', name: 'ငွေချေးပေးခြင်း' }, 'expense'), 'receivable');
  assert.equal(getAutoDebtMode({ id: 'custom_1', name: 'သူငယ်ချင်းကို ချေး ပေး' }, 'expense'), 'receivable');
  assert.equal(getAutoDebtMode({ id: 'c_borrow', name: 'ငွေချေးယူခြင်း' }, 'income'), 'payable');
  assert.equal(getAutoDebtMode({ id: 'custom_2', name: 'မိသားစုမှ ချေး ယူ' }, 'income'), 'payable');

  // Repayments, transfers, wrong tx type, and regular categories must return null
  assert.equal(getAutoDebtMode({ id: 'c_debt_repay', name: 'အကြွေးပြန်ဆပ်' }, 'expense'), null);
  assert.equal(getAutoDebtMode({ id: 'c_debt_recv', name: 'အကြွေးပြန်ရ' }, 'income'), null);
  assert.equal(getAutoDebtMode({ id: 'c_food', name: 'စားသောက်' }, 'expense'), null);
  assert.equal(getAutoDebtMode({ id: 'c_lend', name: 'ငွေချေးပေးခြင်း' }, 'transfer'), null);
  assert.equal(getAutoDebtMode({ id: 'c_lend', name: 'ငွေချေးပေးခြင်း' }, 'income'), null);
  assert.equal(getAutoDebtMode({ id: 'c_borrow', name: 'ငွေချေးယူခြင်း' }, 'expense'), null);
});

test('ငွေချေးပေးခြင်း creates linked ရရန် (receivable) debt and deducts wallet balance exactly once', () => {
  const wallets = makeBaseWallets();
  const baseTx: Transaction = {
    id: 'tx_lend_1',
    type: 'expense',
    amount: 10000,
    walletId: 'w_kpay',
    categoryId: 'c_lend',
    date: '2026-12-28',
    time: '10:30',
    note: 'ကိုအောင် ချေးငွေ',
    tagIds: [],
    transactionNo: '01004379030348812033',
    createdAt: '2026-12-28T04:00:00.000Z',
    updatedAt: '2026-12-28T04:00:00.000Z',
  };

  const kind = getAutoDebtMode({ id: 'c_lend', name: 'ငွေချေးပေးခြင်း' }, baseTx.type);
  assert.equal(kind, 'receivable');

  const result = applyAutoLinkedDebtOnTxSave({
    debts: [],
    tx: baseTx,
    isEdit: false,
    kind,
    autoLink: { enabled: true, person: 'ကိုအောင်', dueDate: '2027-01-15' },
    newDebtId: 'd_link_1',
    nowIso: '2026-12-28T04:00:00.000Z',
  });

  assert.equal(result.debtAction, 'created');
  assert.equal(result.tx.linkedDebtId, 'd_link_1');
  assert.equal(result.debts.length, 1);

  const debt = result.debts[0];
  assert.equal(debt.id, 'd_link_1');
  assert.equal(debt.type, 'receivable');
  assert.equal(debt.person, 'ကိုအောင်');
  assert.equal(debt.amount, 10000);
  assert.equal(debt.paidAmount, 0);
  assert.equal(debt.walletId, 'w_kpay');
  assert.equal(debt.date, '2026-12-28');
  assert.equal(debt.dueDate, '2027-01-15');
  assert.equal(debt.transactionNo, '01004379030348812033');
  assert.equal(debt.linkedTxId, 'tx_lend_1');
  assert.equal(debt.settled, false);

  // Critical: wallet balance must decrease by 10,000 ONCE (500,000 -> 490,000), never double-deducted
  const balances = computeWalletBalances(wallets, [result.tx]);
  assert.equal(balances.w_kpay, 490000);
  assert.equal(balances.w_cash, 200000);
});

test('ငွေချေးယူခြင်း creates linked ပေးရန် (payable) debt with blank person fallback to note or အမည်မသိ', () => {
  const wallets = makeBaseWallets();
  const baseTx: Transaction = {
    id: 'tx_borrow_1',
    type: 'income',
    amount: 75000,
    walletId: 'w_cash',
    categoryId: 'c_borrow',
    date: '2026-12-28',
    time: '14:00',
    note: 'မမေ ချေးယူငွေ',
    tagIds: [],
    createdAt: '2026-12-28T07:30:00.000Z',
    updatedAt: '2026-12-28T07:30:00.000Z',
  };

  const kind = getAutoDebtMode({ id: 'c_borrow', name: 'ငွေချေးယူခြင်း' }, baseTx.type);
  assert.equal(kind, 'payable');

  const withNote = applyAutoLinkedDebtOnTxSave({
    debts: [],
    tx: baseTx,
    isEdit: false,
    kind,
    autoLink: { enabled: true, person: '   ', dueDate: '2027-02-01' },
    newDebtId: 'd_link_2',
    nowIso: '2026-12-28T07:30:00.000Z',
  });
  assert.equal(withNote.debts[0].type, 'payable');
  assert.equal(withNote.debts[0].person, 'မမေ ချေးယူငွေ');

  const withBlankAll = applyAutoLinkedDebtOnTxSave({
    debts: [],
    tx: { ...baseTx, id: 'tx_borrow_2', note: '   ' },
    isEdit: false,
    kind,
    autoLink: { enabled: true, person: '' },
    newDebtId: 'd_link_3',
    nowIso: '2026-12-28T07:30:00.000Z',
  });
  assert.equal(withBlankAll.debts[0].person, 'အမည်မသိ');

  // Wallet balance must increase by 75,000 ONCE (200,000 -> 275,000)
  const balances = computeWalletBalances(wallets, [withNote.tx]);
  assert.equal(balances.w_cash, 275000);
});

test('editing toggle OFF or changing category deletes debt with no payments, and unlinks debt when payments exist', () => {
  const unpaidDebt: Debt = {
    id: 'd_unpaid',
    type: 'receivable',
    person: 'ကိုအောင်',
    amount: 50000,
    paidAmount: 0,
    dueDate: '2027-01-15',
    linkedTxId: 'tx_unpaid',
    settled: false,
    payments: [],
    createdAt: '2026-12-28T04:00:00.000Z',
    updatedAt: '2026-12-28T04:00:00.000Z',
  };
  const unpaidTx: Transaction = {
    id: 'tx_unpaid',
    type: 'expense',
    amount: 50000,
    walletId: 'w_kpay',
    categoryId: 'c_lend',
    date: '2026-12-28',
    time: '10:00',
    note: '',
    tagIds: [],
    linkedDebtId: 'd_unpaid',
    createdAt: '2026-12-28T04:00:00.000Z',
    updatedAt: '2026-12-28T04:00:00.000Z',
  };

  // Toggle OFF on unpaid linked tx -> delete debt & clear linkedDebtId
  const toggledOff = applyAutoLinkedDebtOnTxSave({
    debts: [unpaidDebt],
    tx: unpaidTx,
    isEdit: true,
    kind: 'receivable',
    autoLink: { enabled: false },
    newDebtId: 'd_x',
    nowIso: '2026-12-29T04:00:00.000Z',
  });
  assert.equal(toggledOff.debtAction, 'deleted');
  assert.equal(toggledOff.removedDebtId, 'd_unpaid');
  assert.equal(toggledOff.debts.length, 0);
  assert.equal(toggledOff.tx.linkedDebtId, undefined);

  // Category switched away on debt with existing partial repayment -> keep debt & payments, unlink only
  const paidDebt: Debt = {
    ...unpaidDebt,
    id: 'd_paid',
    linkedTxId: 'tx_paid',
    paidAmount: 20000,
    payments: [{ id: 'dp_1', amount: 20000, date: '2026-12-29', walletId: 'w_kpay' }],
  };
  const paidTx: Transaction = {
    ...unpaidTx,
    id: 'tx_paid',
    categoryId: 'c_food',
    linkedDebtId: 'd_paid',
  };
  const switchedCat = applyAutoLinkedDebtOnTxSave({
    debts: [paidDebt],
    tx: paidTx,
    isEdit: true,
    kind: null,
    autoLink: { enabled: false },
    newDebtId: 'd_y',
    nowIso: '2026-12-29T05:00:00.000Z',
  });
  assert.equal(switchedCat.debtAction, 'unlinked');
  assert.equal(switchedCat.debts.length, 1);
  assert.equal(switchedCat.debts[0].linkedTxId, undefined);
  assert.equal(switchedCat.debts[0].paidAmount, 20000);
  assert.equal(switchedCat.debts[0].payments.length, 1);
  assert.equal(switchedCat.tx.linkedDebtId, undefined);

  // Direct delete helper also preserves debt when repayments exist
  const directDetach = detachOriginatingLinkedDebt([paidDebt], paidDebt, '2026-12-29T06:00:00.000Z');
  assert.equal(directDetach.action, 'unlinked');
  assert.equal(directDetach.debts.length, 1);
});

test('editing an originating linked tx updates debt in place and preserves paidAmount', () => {
  const existingDebt: Debt = {
    id: 'd_link_1',
    type: 'receivable',
    person: 'ကိုအောင်',
    amount: 100000,
    paidAmount: 40000,
    date: '2026-12-28',
    dueDate: '2027-01-15',
    note: 'ချေးငွေ',
    walletId: 'w_kpay',
    linkedTxId: 'tx_lend_1',
    settled: false,
    payments: [{ id: 'dp_a', amount: 40000, date: '2026-12-29', walletId: 'w_kpay' }],
    createdAt: '2026-12-28T04:00:00.000Z',
    updatedAt: '2026-12-28T04:00:00.000Z',
  };

  const editedTx: Transaction = {
    id: 'tx_lend_1',
    type: 'expense',
    amount: 120000,
    walletId: 'w_cash',
    categoryId: 'c_lend',
    date: '2026-12-29',
    time: '11:00',
    note: 'ချေးငွေ တိုးပေး',
    tagIds: [],
    linkedDebtId: 'd_link_1',
    transactionNo: '9988776655',
    createdAt: '2026-12-28T04:00:00.000Z',
    updatedAt: '2026-12-29T04:30:00.000Z',
  };

  const result = applyAutoLinkedDebtOnTxSave({
    debts: [existingDebt],
    tx: editedTx,
    isEdit: true,
    kind: 'receivable',
    autoLink: { enabled: true, person: 'ကိုအောင် (ရန်ကုန်)', dueDate: '2027-01-30' },
    newDebtId: 'd_should_not_use',
    nowIso: '2026-12-29T04:30:00.000Z',
  });

  assert.equal(result.debtAction, 'updated');
  assert.equal(result.debts.length, 1);
  assert.equal(result.debts[0].id, 'd_link_1');
  assert.equal(result.debts[0].amount, 120000);
  assert.equal(result.debts[0].paidAmount, 40000);
  assert.equal(result.debts[0].walletId, 'w_cash');
  assert.equal(result.debts[0].person, 'ကိုအောင် (ရန်ကုန်)');
  assert.equal(result.debts[0].dueDate, '2027-01-30');
  assert.equal(result.debts[0].transactionNo, '9988776655');
});

test('Supabase merge preserves linkedDebtId and linkedTxId including linkedTransactionId alias & hash reacts', () => {
  const local = makeBaseState([], []);
  const remotePayload: Record<string, unknown> = {
    wallets: makeBaseWallets(),
    transactions: [
      {
        id: 'tx_sync_1',
        type: 'expense',
        amount: 25000,
        wallet: 'w_kpay',
        category: 'ငွေချေးပေးခြင်း',
        date: '2026-12-29',
        time: '09:00',
        note: 'Ko Aung',
        debtId: 'd_sync_1',
        updatedAt: '2026-12-29T03:00:00.000Z',
      },
    ],
    debts: [
      {
        id: 'd_sync_1',
        type: 'receivable',
        person: 'ကိုအောင်',
        amount: 25000,
        paidAmount: 0,
        dueDate: '2027-01-10',
        wallet: 'w_kpay',
        linkedTransactionId: 'tx_sync_1',
        settled: false,
        updatedAt: '2026-12-29T03:00:00.000Z',
      },
    ],
  };

  const merged = mergeCollectionsSafe(local, remotePayload);
  const syncedTx = merged.mergedPartial.transactions?.find((t) => t.id === 'tx_sync_1');
  const syncedDebt = merged.mergedPartial.debts?.find((d) => d.id === 'd_sync_1');
  assert.equal(syncedTx?.linkedDebtId, 'd_sync_1');
  assert.equal(syncedDebt?.linkedTxId, 'tx_sync_1');
  assert.equal(syncedDebt?.type, 'receivable');
  assert.equal(syncedDebt?.settled, false);

  const unlinkedHash = computeCanonicalContentHash(
    makeBaseState([{ ...syncedTx!, linkedDebtId: undefined }], [{ ...syncedDebt!, linkedTxId: undefined }])
  );
  const linkedHash = computeCanonicalContentHash(makeBaseState([syncedTx!], [syncedDebt!]));
  assert.notEqual(unlinkedHash, linkedHash);
});

test('getAutoDebtMode handles legacy/custom IDs, zero-width spaces, and Burmese lending/borrowing variants', () => {
  // Lending variants (with spaces, zero-width joiners, parens, custom IDs)
  assert.equal(getAutoDebtMode({ id: 'custom_99', name: 'ချေး\u200Bငွေ ပေး' }, 'expense'), 'receivable');
  assert.equal(getAutoDebtMode({ id: 'legacy_loan_out', name: 'Other' }, 'expense'), 'receivable');
  assert.equal(getAutoDebtMode({ id: 'c_x1', name: 'အကြွေးပေး (သူငယ်ချင်း)' }, 'expense'), 'receivable');
  assert.equal(getAutoDebtMode({ id: 'c_x2', name: 'ငွေချေး' }, 'expense'), 'receivable');

  // Borrowing variants
  assert.equal(getAutoDebtMode({ id: 'custom_88', name: 'ချေး\u200Bငွေ ယူ' }, 'income'), 'payable');
  assert.equal(getAutoDebtMode({ id: 'legacy_loan_in', name: 'Other' }, 'income'), 'payable');
  assert.equal(getAutoDebtMode({ id: 'c_y1', name: 'အကြွေးယူ' }, 'income'), 'payable');
  assert.equal(getAutoDebtMode({ id: 'c_y2', name: 'ငွေချေး' }, 'income'), 'payable');

  // Strict repayment exclusions even with custom IDs
  assert.equal(getAutoDebtMode({ id: 'custom_repay', name: 'အကြွေးဆပ်' }, 'expense'), null);
  assert.equal(getAutoDebtMode({ id: 'c_z1', name: 'ချေးငွေ ပြန်ဆပ်' }, 'expense'), null);
  assert.equal(getAutoDebtMode({ id: 'c_z2', name: 'ချေးငွေ ပြန်ရ' }, 'income'), null);
});

test('Receipt scanner dummy-state: lending & borrowing create linked debt once, respect existing debt selection, and clean up on delete', () => {
  const wallets = makeBaseWallets();

  // Prefill person prefers counterparty -> merchant -> note
  assert.equal(
    extractScannerDebtPerson({ counterparty: 'U Hla', merchant: 'KBZPay', note: 'Transfer' }, 'U Hla · Loan'),
    'U Hla'
  );
  assert.equal(
    extractScannerDebtPerson({ counterparty: '', merchant: 'Ma Aye', note: 'Loan' }, 'Ma Aye · Loan'),
    'Ma Aye'
  );
  assert.equal(
    extractScannerDebtPerson({ counterparty: null, merchant: '', note: 'Ko Min loan' }),
    'Ko Min loan'
  );

  // 1) Scanner lending receipt with NO existing debt selected + toggle ON -> creates receivable debt
  const lendPlan = resolveReceiptSavePlan({
    txType: 'expense',
    category: { id: 'c_custom_lend', name: 'ငွေချေးပေးခြင်း' },
    linkedDebtId: '',
    applyDebtUpdate: false,
    debts: [],
    autoLinkDebtEnabled: true,
    debtPerson: 'ကိုအောင်',
    debtDueDate: '2027-01-20',
  });
  assert.equal(lendPlan.mode, 'create_linked_debt');
  if (lendPlan.mode !== 'create_linked_debt') throw new Error('expected create_linked_debt');
  assert.equal(lendPlan.debtKind, 'receivable');

  const lendTx: Transaction = {
    id: 'tx_scan_lend',
    type: 'expense',
    amount: 30000,
    walletId: 'w_kpay',
    categoryId: 'c_custom_lend',
    date: '2026-12-29',
    time: '12:00',
    note: 'ကိုအောင် ချေးငွေ',
    tagIds: [],
    transactionNo: '0100999888777',
    source: 'ai_scan',
    clientRequestId: 'scanreq_1',
    createdAt: '2026-12-29T05:30:00.000Z',
    updatedAt: '2026-12-29T05:30:00.000Z',
  };
  const lendSaved = applyAutoLinkedDebtOnTxSave({
    debts: [],
    tx: lendTx,
    isEdit: false,
    kind: lendPlan.debtKind,
    autoLink: lendPlan.autoLinkDebt,
    newDebtId: 'd_scan_lend',
    nowIso: '2026-12-29T05:30:00.000Z',
  });
  assert.equal(lendSaved.debts.length, 1);
  assert.equal(lendSaved.debts[0].type, 'receivable');
  assert.equal(lendSaved.debts[0].person, 'ကိုအောင်');
  assert.equal(lendSaved.debts[0].linkedTxId, 'tx_scan_lend');
  assert.equal(lendSaved.tx.linkedDebtId, 'd_scan_lend');
  assert.equal(lendSaved.debts[0].transactionNo, '0100999888777');
  // Wallet deducted ONCE only (500,000 -> 470,000)
  assert.equal(computeWalletBalances(wallets, [lendSaved.tx]).w_kpay, 470000);

  // Retry/edit idempotency: saving edited tx with same link updates in place, no duplicate debt
  const lendRetried = applyAutoLinkedDebtOnTxSave({
    debts: lendSaved.debts,
    tx: { ...lendSaved.tx, amount: 35000 },
    isEdit: true,
    kind: 'receivable',
    autoLink: lendPlan.autoLinkDebt,
    newDebtId: 'd_should_not_create',
    nowIso: '2026-12-29T05:35:00.000Z',
  });
  assert.equal(lendRetried.debtAction, 'updated');
  assert.equal(lendRetried.debts.length, 1);
  assert.equal(lendRetried.debts[0].amount, 35000);

  // Delete cleanup removes unpaid linked debt cleanly
  const lendDeleted = detachOriginatingLinkedDebt(lendRetried.debts, lendRetried.debts[0], '2026-12-29T05:40:00.000Z');
  assert.equal(lendDeleted.action, 'deleted');
  assert.equal(lendDeleted.debts.length, 0);

  // 2) Scanner borrowing receipt with NO existing debt selected + toggle ON -> creates payable debt
  const borrowPlan = resolveReceiptSavePlan({
    txType: 'income',
    category: { id: 'c_borrow', name: 'ငွေချေးယူခြင်း' },
    linkedDebtId: '',
    applyDebtUpdate: false,
    debts: [],
    autoLinkDebtEnabled: true,
    debtPerson: 'မမေ',
    debtDueDate: '2027-02-01',
  });
  assert.equal(borrowPlan.mode, 'create_linked_debt');
  if (borrowPlan.mode !== 'create_linked_debt') throw new Error('expected create_linked_debt');
  assert.equal(borrowPlan.debtKind, 'payable');

  const borrowTx: Transaction = {
    id: 'tx_scan_borrow',
    type: 'income',
    amount: 50000,
    walletId: 'w_cash',
    categoryId: 'c_borrow',
    date: '2026-12-29',
    time: '13:00',
    note: 'မမေ ထံမှ ချေးယူ',
    tagIds: [],
    source: 'ai_scan',
    clientRequestId: 'scanreq_2',
    createdAt: '2026-12-29T06:30:00.000Z',
    updatedAt: '2026-12-29T06:30:00.000Z',
  };
  const borrowSaved = applyAutoLinkedDebtOnTxSave({
    debts: [],
    tx: borrowTx,
    isEdit: false,
    kind: borrowPlan.debtKind,
    autoLink: borrowPlan.autoLinkDebt,
    newDebtId: 'd_scan_borrow',
    nowIso: '2026-12-29T06:30:00.000Z',
  });
  assert.equal(borrowSaved.debts.length, 1);
  assert.equal(borrowSaved.debts[0].type, 'payable');
  assert.equal(borrowSaved.debts[0].person, 'မမေ');
  // Wallet added ONCE only (200,000 -> 250,000)
  assert.equal(computeWalletBalances(wallets, [borrowSaved.tx]).w_cash, 250000);

  // Delete cleanup removes unpaid payable debt
  const borrowDeleted = detachOriginatingLinkedDebt(borrowSaved.debts, borrowSaved.debts[0], '2026-12-29T06:35:00.000Z');
  assert.equal(borrowDeleted.action, 'deleted');
  assert.equal(borrowDeleted.debts.length, 0);

  // 3) Manual existing debt selected -> links existing debt instead of creating a new one
  const existingDebt: Debt = {
    id: 'd_existing_1',
    type: 'payable',
    person: 'ကိုမင်း',
    amount: 100000,
    paidAmount: 0,
    dueDate: '2027-01-15',
    settled: false,
    payments: [],
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
  };
  const existingPlan = resolveReceiptSavePlan({
    txType: 'expense',
    category: { id: 'c_lend', name: 'ငွေချေးပေးခြင်း' },
    linkedDebtId: 'd_existing_1',
    applyDebtUpdate: true,
    debts: [existingDebt],
    autoLinkDebtEnabled: true,
    debtPerson: 'ကိုမင်း',
    debtDueDate: '',
  });
  assert.equal(existingPlan.mode, 'link_existing_debt');

  // 4) Toggle OFF -> plain tx, no debt created
  const toggleOffPlan = resolveReceiptSavePlan({
    txType: 'expense',
    category: { id: 'c_lend', name: 'ငွေချေးပေးခြင်း' },
    linkedDebtId: '',
    applyDebtUpdate: false,
    debts: [],
    autoLinkDebtEnabled: false,
    debtPerson: 'ကိုအောင်',
    debtDueDate: '',
  });
  assert.equal(toggleOffPlan.mode, 'plain_tx');
});

console.log(`ALL ${passed} TESTS PASSED`);
