import { Debt, SavingsGoal, Transaction } from '../types';
import type { ComputedBudgetUsage as BudgetUsage } from './accounting';

/**
 * Safe arithmetic evaluator using recursive descent (NO eval / new Function).
 * Supports +, -, *, /, parentheses, decimals, and Unicode operators (×, ÷, −).
 * Returns finite number rounded to 2 decimal places, or null on invalid expression / div-by-zero.
 */
export function evaluateCalculatorExpr(rawExpr: string): number | null {
  const expr = String(rawExpr || '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  if (!expr) return null;
  if (!/^[0-9+\-*/().]+$/.test(expr)) return null;

  let pos = 0;

  const peek = () => expr[pos];
  const consume = () => expr[pos++];

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      if (right === null) return null;
      if (op === '/') {
        if (Math.abs(right) < 1e-12) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  };

  const parseFactor = (): number | null => {
    const ch = peek();
    if (ch === '+') {
      consume();
      return parseFactor();
    }
    if (ch === '-') {
      consume();
      const val = parseFactor();
      return val === null ? null : -val;
    }
    if (ch === '(') {
      consume();
      const val = parseExpression();
      if (val === null || peek() !== ')') return null;
      consume();
      return val;
    }
    return parseNumber();
  };

  const parseNumber = (): number | null => {
    const start = pos;
    let seenDot = false;
    while (pos < expr.length) {
      const ch = expr[pos];
      if (ch >= '0' && ch <= '9') {
        pos++;
      } else if (ch === '.' && !seenDot) {
        seenDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (pos === start) return null;
    const slice = expr.slice(start, pos);
    if (slice === '.') return null;
    const num = Number(slice);
    return Number.isFinite(num) ? num : null;
  };

  const result = parseExpression();
  if (result === null || pos !== expr.length || !Number.isFinite(result)) {
    return null;
  }
  return Math.round(result * 100) / 100;
}

export interface DuplicateCandidate {
  type: Transaction['type'];
  amount: number;
  walletId: string;
  toWalletId?: string;
  categoryId?: string;
  date: string;
  note?: string;
}

/**
 * Finds a likely duplicate transaction with matching type, amount, walletId, and date.
 * For transfers, also matches toWalletId. If both notes are non-empty, requires matching normalized note.
 */
export function findDuplicateTransaction(
  transactions: Transaction[],
  candidate: DuplicateCandidate,
  excludeId?: string
): Transaction | null {
  const amt = Math.round(Number(candidate.amount) || 0);
  if (amt <= 0 || !candidate.walletId || !candidate.date) return null;
  const candNote = (candidate.note || '').trim().toLowerCase();

  for (const tx of transactions) {
    if (excludeId && tx.id === excludeId) continue;
    if (tx.type !== candidate.type) continue;
    if (Math.round(tx.amount) !== amt) continue;
    if (tx.walletId !== candidate.walletId) continue;
    if (tx.date !== candidate.date) continue;
    if (candidate.type === 'transfer' && (tx.toWalletId || '') !== (candidate.toWalletId || '')) {
      continue;
    }
    const txNote = (tx.note || '').trim().toLowerCase();
    // If both have notes and they differ clearly, don't flag as duplicate
    if (candNote && txNote && candNote !== txNote) continue;
    return tx;
  }
  return null;
}

/** Normalize a Transaction No. / Reference No. for reliable comparison (lowercase, strip spaces & hyphens). */
export function normalizeTransactionNo(val?: string | null): string {
  return (val || '').trim().toLowerCase().replace(/[\s-]+/g, '');
}

/** Return canonical Transaction No. from a record, supporting both `transactionNo` and legacy `txNo`. */
export function getTransactionNo(tx: Pick<Transaction, 'transactionNo' | 'txNo'>): string {
  return (tx.transactionNo ?? tx.txNo ?? '').trim();
}

/**
 * Find an existing saved transaction matching the given Transaction No.
 * Excludes `excludeId` when editing an existing record so it never warns against itself.
 */
export function findDuplicateByTransactionNo(
  txNo: string | null | undefined,
  transactions: Transaction[],
  excludeId?: string
): Transaction | null {
  const clean = normalizeTransactionNo(txNo);
  if (!clean || clean.length < 4) return null;
  return (
    transactions.find((t) => {
      if (excludeId && t.id === excludeId) return false;
      const existing = normalizeTransactionNo(getTransactionNo(t));
      if (existing && existing === clean) return true;
      if (clean.length >= 6 && t.note && normalizeTransactionNo(t.note).includes(clean)) return true;
      return false;
    }) || null
  );
}

export interface BudgetOverpayCheck {
  willOverspend: boolean;
  projectedSpent: number;
  effectiveLimit: number;
  overBy: number;
}

export function checkBudgetOverpay(
  budgetUsages: BudgetUsage[],
  categoryId: string | undefined,
  addAmount: number,
  previousExpenseInSameCategory = 0
): BudgetOverpayCheck {
  if (!categoryId || addAmount <= 0) {
    return { willOverspend: false, projectedSpent: 0, effectiveLimit: 0, overBy: 0 };
  }
  const usage = budgetUsages.find((u) => u.budget.categoryId === categoryId);
  if (!usage || usage.effectiveLimit <= 0) {
    return { willOverspend: false, projectedSpent: 0, effectiveLimit: 0, overBy: 0 };
  }
  const projectedSpent = Math.max(0, usage.spent - previousExpenseInSameCategory + addAmount);
  const overBy = projectedSpent - usage.effectiveLimit;
  return {
    willOverspend: overBy > 0,
    projectedSpent,
    effectiveLimit: usage.effectiveLimit,
    overBy: Math.max(0, overBy),
  };
}

export interface DebtOverpayCheck {
  isOverpay: boolean;
  remaining: number;
  overBy: number;
}

export function checkDebtOverpay(debt: Debt | undefined, payAmount: number): DebtOverpayCheck {
  if (!debt || payAmount <= 0) {
    return { isOverpay: false, remaining: 0, overBy: 0 };
  }
  const remaining = Math.max(0, debt.amount - debt.paidAmount);
  const overBy = payAmount - remaining;
  return {
    isOverpay: overBy > 0,
    remaining,
    overBy: Math.max(0, overBy),
  };
}

export interface GoalWarningCheck {
  kind: 'over_withdraw' | 'over_target' | null;
  diff: number;
}

export function checkGoalContributionWarning(
  goal: SavingsGoal | undefined,
  type: 'deposit' | 'withdraw',
  amount: number
): GoalWarningCheck {
  if (!goal || amount <= 0) return { kind: null, diff: 0 };
  if (type === 'withdraw' && amount > goal.savedAmount) {
    return { kind: 'over_withdraw', diff: amount - goal.savedAmount };
  }
  if (type === 'deposit' && goal.targetAmount > 0 && goal.savedAmount + amount > goal.targetAmount) {
    return { kind: 'over_target', diff: goal.savedAmount + amount - goal.targetAmount };
  }
  return { kind: null, diff: 0 };
}

export function generateClientRequestId(prefix = 'req'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type DebtAutoLinkKind = 'receivable' | 'payable';

export interface DebtAutoLinkOptions {
  enabled: boolean;
  person?: string;
  dueDate?: string;
}

/**
 * Resolves whether a selected category + transaction type represents lending money out
 * (`'receivable'` / ရရန်) or borrowing money in (`'payable'` / ပေးရန်).
 * Checks both `category.id` and normalized `category.name` (robust to spaces,
 * zero-width characters, legacy/custom IDs, and Burmese variants) while excluding repayments.
 */
export function getAutoDebtMode(
  category?: { id?: string; name?: string } | null,
  transactionType?: Transaction['type'] | null
): DebtAutoLinkKind | null {
  if (!category || transactionType === 'transfer') return null;
  const id = (category.id || '').trim().toLowerCase().replace(/[\s\u200B-\u200D\uFEFF]+/g, '');
  const normalizedName = (category.name || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\u200B-\u200D\uFEFF()（）\-_/·]+/g, '');

  // Never treat repayment/settlement categories as new lending/borrowing entries
  if (
    id === 'c_debt_repay' ||
    id === 'c_debt_recv' ||
    id.includes('repay') ||
    id.includes('debt_recv') ||
    id.includes('settle') ||
    normalizedName.includes('ပြန်ဆပ်') ||
    normalizedName.includes('ပြန်ရ') ||
    normalizedName.includes('အကြွေးဆပ်') ||
    normalizedName.includes('ဆပ်ပြီး') ||
    normalizedName.includes('repay') ||
    normalizedName.includes('settlement')
  ) {
    return null;
  }

  const isLendMatch =
    id === 'c_lend' ||
    id === 'lend' ||
    id.includes('loan_out') ||
    id.includes('loan_given') ||
    id.includes('lend_out') ||
    normalizedName.includes('ငွေချေးပေး') ||
    normalizedName.includes('ချေးပေး') ||
    normalizedName.includes('ချေးငွေပေး') ||
    normalizedName.includes('အကြွေးပေး') ||
    normalizedName.includes('ငွေထုတ်ချေး') ||
    normalizedName.includes('သူများကိုချေး') ||
    normalizedName === 'ငွေချေး' ||
    normalizedName.includes('lending') ||
    normalizedName.includes('lendout') ||
    normalizedName.includes('loangiven') ||
    normalizedName === 'lend';

  if (isLendMatch && (!transactionType || transactionType === 'expense')) {
    return 'receivable';
  }

  const isBorrowMatch =
    id === 'c_borrow' ||
    id === 'borrow' ||
    id.includes('loan_in') ||
    id.includes('loan_received') ||
    id.includes('borrow_in') ||
    normalizedName.includes('ငွေချေးယူ') ||
    normalizedName.includes('ချေးယူ') ||
    normalizedName.includes('ချေးငွေယူ') ||
    normalizedName.includes('အကြွေးယူ') ||
    normalizedName.includes('ချေးငွေရ') ||
    normalizedName === 'ငွေချေး' ||
    normalizedName.includes('borrow') ||
    normalizedName.includes('loanreceived') ||
    normalizedName.includes('loanin') ||
    normalizedName.includes('loanfrom');

  if (isBorrowMatch && (!transactionType || transactionType === 'income')) {
    return 'payable';
  }

  return null;
}

/**
 * Backward-compatible alias for `getAutoDebtMode(category, txType)`.
 */
export function detectDebtAutoLinkKind(
  txType: Transaction['type'],
  category?: { id?: string; name?: string } | null
): DebtAutoLinkKind | null {
  return getAutoDebtMode(category, txType);
}

/** Returns a safe default person name when Person Name is left blank. */
export function resolveAutoLinkedDebtPerson(
  person: string | undefined,
  note: string | undefined,
  _kind?: DebtAutoLinkKind
): string {
  const cleanPerson = (person || '').trim();
  if (cleanPerson) return cleanPerson;
  const cleanNote = (note || '').trim();
  if (cleanNote) return cleanNote;
  return 'အမည်မသိ';
}

/** Builds a new Debt record linked two-way to a lending/borrowing Transaction. */
export function buildAutoLinkedDebt(params: {
  debtId: string;
  tx: Transaction;
  kind: DebtAutoLinkKind;
  person?: string;
  dueDate?: string;
  nowIso: string;
}): Debt {
  const { debtId, tx, kind, person, dueDate, nowIso } = params;
  const cleanDue = (dueDate || '').trim();
  const resolvedDue = /^\d{4}-\d{2}-\d{2}$/.test(cleanDue) ? cleanDue : tx.date;
  const txNo = getTransactionNo(tx);

  return {
    id: debtId,
    type: kind,
    person: resolveAutoLinkedDebtPerson(person, tx.note, kind),
    amount: Math.round(Number(tx.amount) || 0),
    paidAmount: 0,
    date: tx.date,
    dueDate: resolvedDue,
    note: (tx.note || '').trim(),
    walletId: tx.walletId,
    linkedTxId: tx.id,
    ...(txNo ? { transactionNo: txNo } : {}),
    settled: false,
    payments: [],
    isDemo: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/** Syncs an existing linked Debt record when its originating Transaction is edited. */
export function syncAutoLinkedDebtFromTx(params: {
  existingDebt: Debt;
  tx: Transaction;
  kind: DebtAutoLinkKind;
  person?: string;
  dueDate?: string;
  nowIso: string;
}): Debt {
  const { existingDebt, tx, kind, person, dueDate, nowIso } = params;
  const cleanPerson = (person || '').trim();
  const cleanNote = (tx.note || '').trim();
  const nextPerson =
    cleanPerson ||
    (cleanNote && existingDebt.person === 'အမည်မသိ' ? cleanNote : existingDebt.person || cleanNote) ||
    resolveAutoLinkedDebtPerson(undefined, cleanNote, kind);
  const cleanDue = (dueDate || '').trim();
  const nextDue = /^\d{4}-\d{2}-\d{2}$/.test(cleanDue) ? cleanDue : existingDebt.dueDate || tx.date;
  const nextAmount = Math.round(Number(tx.amount) || 0);
  const paidAmount = Math.max(0, Number(existingDebt.paidAmount) || 0);
  const txNo = getTransactionNo(tx);

  return {
    ...existingDebt,
    type: kind,
    person: nextPerson,
    amount: nextAmount,
    date: tx.date,
    dueDate: nextDue,
    note: cleanNote,
    walletId: tx.walletId,
    linkedTxId: tx.id,
    transactionNo: txNo || undefined,
    settled: paidAmount >= nextAmount && nextAmount > 0,
    updatedAt: nowIso,
  };
}

/**
 * Finds the originating auto-linked Debt for a transaction (excluding repayment-only links).
 */
export function findOriginatingLinkedDebt(
  debts: Debt[],
  tx: Pick<Transaction, 'id' | 'linkedDebtId'>
): Debt | undefined {
  return debts.find(
    (d) =>
      d.linkedTxId === tx.id ||
      (tx.linkedDebtId && d.id === tx.linkedDebtId && d.linkedTxId === tx.id)
  );
}

/**
 * Safely removes an originating linked debt when it has no separate repayments,
 * or unlinks it (preserving repayment history) when payments exist.
 */
export function detachOriginatingLinkedDebt(
  debts: Debt[],
  targetDebt: Debt,
  nowIso: string
): {
  debts: Debt[];
  action: 'deleted' | 'unlinked';
  removedDebtId?: string;
  unlinkedDebt?: Debt;
} {
  const hasPayments = (targetDebt.payments || []).length > 0 || (Number(targetDebt.paidAmount) || 0) > 0;
  if (!hasPayments) {
    return {
      debts: debts.filter((d) => d.id !== targetDebt.id),
      action: 'deleted',
      removedDebtId: targetDebt.id,
    };
  }
  const unlinked: Debt = {
    ...targetDebt,
    linkedTxId: undefined,
    updatedAt: nowIso,
  };
  return {
    debts: debts.map((d) => (d.id === targetDebt.id ? unlinked : d)),
    action: 'unlinked',
    unlinkedDebt: unlinked,
  };
}

/**
 * Pure two-way save transformation for lending/borrowing transactions.
 * Guarantees wallet balance is affected ONLY by the single Transaction record
 * (never double-counted by the linked Debt entry).
 */
export function applyAutoLinkedDebtOnTxSave(params: {
  debts: Debt[];
  tx: Transaction;
  isEdit: boolean;
  kind: DebtAutoLinkKind | null;
  autoLink?: DebtAutoLinkOptions;
  newDebtId: string;
  nowIso: string;
}): {
  tx: Transaction;
  debts: Debt[];
  debtAction: 'created' | 'updated' | 'deleted' | 'unlinked' | 'none';
  linkedDebt: Debt | null;
  removedDebtId?: string;
} {
  const { debts, isEdit, kind, autoLink, newDebtId, nowIso } = params;
  let nextTx = params.tx;
  let nextDebts = debts;

  const existingLinkedDebt = isEdit ? findOriginatingLinkedDebt(debts, nextTx) : undefined;

  // Editing an already-linked originating transaction where user turned toggle OFF or switched category away
  if (isEdit && existingLinkedDebt && (!kind || autoLink?.enabled === false)) {
    const detached = detachOriginatingLinkedDebt(debts, existingLinkedDebt, nowIso);
    nextTx = { ...nextTx, linkedDebtId: undefined };
    return {
      tx: nextTx,
      debts: detached.debts,
      debtAction: detached.action,
      linkedDebt: detached.unlinkedDebt || existingLinkedDebt,
      removedDebtId: detached.removedDebtId,
    };
  }

  if (!kind || !autoLink?.enabled) {
    return { tx: nextTx, debts: nextDebts, debtAction: 'none', linkedDebt: existingLinkedDebt || null };
  }

  if (existingLinkedDebt) {
    const synced = syncAutoLinkedDebtFromTx({
      existingDebt: existingLinkedDebt,
      tx: nextTx,
      kind,
      person: autoLink.person,
      dueDate: autoLink.dueDate,
      nowIso,
    });
    nextTx = { ...nextTx, linkedDebtId: synced.id };
    nextDebts = debts.map((d) => (d.id === synced.id ? synced : d));
    return { tx: nextTx, debts: nextDebts, debtAction: 'updated', linkedDebt: synced };
  }

  const created = buildAutoLinkedDebt({
    debtId: newDebtId,
    tx: nextTx,
    kind,
    person: autoLink.person,
    dueDate: autoLink.dueDate,
    nowIso,
  });
  nextTx = { ...nextTx, linkedDebtId: created.id };
  nextDebts = [created, ...debts];
  return { tx: nextTx, debts: nextDebts, debtAction: 'created', linkedDebt: created };
}


