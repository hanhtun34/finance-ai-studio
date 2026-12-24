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
