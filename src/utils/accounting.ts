import { Budget, Category, Debt, RecurringRule, SavingsGoal, Transaction, Wallet } from '../types';
import { advanceRecurringDate, getPeriodRange, isDateInRange, PeriodRange } from './period';

export function computeWalletBalances(wallets: Wallet[], transactions: Transaction[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const w of wallets) {
    map[w.id] = Number(w.openingBalance) || 0;
  }
  for (const tx of transactions) {
    const amt = Number(tx.amount) || 0;
    if (amt <= 0) continue;
    if (tx.type === 'income') {
      map[tx.walletId] = (map[tx.walletId] ?? 0) + amt;
    } else if (tx.type === 'expense') {
      map[tx.walletId] = (map[tx.walletId] ?? 0) - amt;
    } else if (tx.type === 'transfer') {
      map[tx.walletId] = (map[tx.walletId] ?? 0) - amt;
      if (tx.toWalletId) {
        map[tx.toWalletId] = (map[tx.toWalletId] ?? 0) + amt;
      }
    }
  }
  return map;
}

export function computeTotalWalletBalance(walletBalances: Record<string, number>): number {
  return Object.values(walletBalances).reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
}

export function computeNetWorthBreakdown(
  totalWalletBalance: number,
  savingsGoals: SavingsGoal[],
  debts: Debt[]
): {
  totalWalletBalance: number;
  totalSavings: number;
  totalReceivable: number;
  totalPayable: number;
  netWorth: number;
} {
  const totalSavings = savingsGoals.reduce((s, g) => s + (Number(g.savedAmount) || 0), 0);
  const totalReceivable = debts
    .filter((d) => d.type === 'receivable' && !d.settled)
    .reduce((s, d) => s + Math.max(0, (Number(d.amount) || 0) - (Number(d.paidAmount) || 0)), 0);
  const totalPayable = debts
    .filter((d) => d.type === 'payable' && !d.settled)
    .reduce((s, d) => s + Math.max(0, (Number(d.amount) || 0) - (Number(d.paidAmount) || 0)), 0);
  const netWorth = totalWalletBalance + totalSavings + totalReceivable - totalPayable;
  return { totalWalletBalance, totalSavings, totalReceivable, totalPayable, netWorth };
}

/**
 * Computes income/expense totals for current & previous periods.
 * Future-dated transactions (tx.date > todayStr) are excluded from current period totals.
 */
export function computePeriodTotals(
  transactions: Transaction[],
  currentPeriod: PeriodRange,
  previousPeriod: PeriodRange,
  todayStr: string
): {
  periodIncome: number;
  periodExpense: number;
  prevPeriodIncome: number;
  prevPeriodExpense: number;
  futureExcludedCount: number;
} {
  let periodIncome = 0;
  let periodExpense = 0;
  let prevPeriodIncome = 0;
  let prevPeriodExpense = 0;
  let futureExcludedCount = 0;

  for (const tx of transactions) {
    if (tx.type === 'transfer') continue;
    const amt = Number(tx.amount) || 0;
    if (isDateInRange(tx.date, currentPeriod)) {
      if (tx.date > todayStr) {
        futureExcludedCount++;
        continue;
      }
      if (tx.type === 'income') periodIncome += amt;
      else periodExpense += amt;
    } else if (isDateInRange(tx.date, previousPeriod)) {
      if (tx.date > todayStr) continue;
      if (tx.type === 'income') prevPeriodIncome += amt;
      else prevPeriodExpense += amt;
    }
  }
  return { periodIncome, periodExpense, prevPeriodIncome, prevPeriodExpense, futureExcludedCount };
}

export interface ComputedBudgetUsage {
  budget: Budget;
  category: Category;
  spent: number;
  baseLimit: number;
  carryOver: number;
  effectiveLimit: number;
  percent: number;
  overspent: boolean;
}

export function computeBudgetUsages(
  budgets: Budget[],
  categories: Category[],
  transactions: Transaction[],
  currentPeriod: PeriodRange,
  previousPeriod: PeriodRange,
  todayStr: string
): ComputedBudgetUsage[] {
  const spentCurr: Record<string, number> = {};
  const spentPrev: Record<string, number> = {};
  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.categoryId) continue;
    if (tx.date > todayStr) continue;
    if (isDateInRange(tx.date, currentPeriod)) {
      spentCurr[tx.categoryId] = (spentCurr[tx.categoryId] ?? 0) + (Number(tx.amount) || 0);
    } else if (isDateInRange(tx.date, previousPeriod)) {
      spentPrev[tx.categoryId] = (spentPrev[tx.categoryId] ?? 0) + (Number(tx.amount) || 0);
    }
  }
  return budgets
    .map((budget) => {
      const category = categories.find((c) => c.id === budget.categoryId);
      if (!category) return null;
      const spent = spentCurr[budget.categoryId] ?? 0;
      const prevSpent = spentPrev[budget.categoryId] ?? 0;
      const carryOver = budget.carryOverEnabled ? budget.monthlyLimit - prevSpent : 0;
      const effectiveLimit = Math.max(0, budget.monthlyLimit + carryOver);
      const percent = effectiveLimit > 0 ? (spent / effectiveLimit) * 100 : spent > 0 ? 100 : 0;
      return {
        budget,
        category,
        spent,
        baseLimit: budget.monthlyLimit,
        carryOver,
        effectiveLimit,
        percent,
        overspent: spent > effectiveLimit,
      };
    })
    .filter((x): x is ComputedBudgetUsage => x !== null);
}

/**
 * Projected end-of-period balance: excludes future-dated transactions from both
 * the starting balance baseline and daily burn rate so forecast is never double-counted.
 */
export function computeProjectedEndBalance(
  transactions: Transaction[],
  recurringRules: RecurringRule[],
  wallets: Wallet[],
  salaryDay: number,
  useSalaryPeriod: boolean,
  todayStr: string
): number {
  const nonFutureTxs = transactions.filter((tx) => tx.date <= todayStr);
  const currentBalances = computeWalletBalances(wallets, nonFutureTxs);
  const baseTotal = computeTotalWalletBalance(currentBalances);

  const realRange = getPeriodRange(new Date(`${todayStr}T00:00:00`), salaryDay, useSalaryPeriod);
  if (todayStr > realRange.endDate) return Math.round(baseTotal);

  const startMs = new Date(`${realRange.startDate}T00:00:00`).getTime();
  const todayMs = new Date(`${todayStr}T00:00:00`).getTime();
  const endMs = new Date(`${realRange.endDate}T00:00:00`).getTime();

  const elapsedDays = Math.max(1, Math.round((todayMs - startMs) / (1000 * 60 * 60 * 24)) + 1);
  const remainingDays = Math.max(0, Math.round((endMs - todayMs) / (1000 * 60 * 60 * 24)));

  const spentSoFar = nonFutureTxs
    .filter(
      (tx) =>
        tx.type === 'expense' &&
        !tx.linkedRecurringId &&
        tx.date >= realRange.startDate &&
        tx.date <= todayStr
    )
    .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
  const avgDailySpend = spentSoFar / elapsedDays;

  let upcomingIncome = 0;
  let upcomingExpense = 0;
  for (const r of recurringRules) {
    if (!r.active || r.type === 'transfer') continue;
    let d = r.nextDueDate;
    let guard = 0;
    while (d <= realRange.endDate && guard < 31) {
      if (d > todayStr || (d === todayStr && r.lastPostedDate !== todayStr)) {
        if (r.type === 'income') upcomingIncome += r.amount;
        else upcomingExpense += r.amount;
      }
      d = advanceRecurringDate(d, r.frequency);
      guard++;
    }
  }
  return Math.round(baseTotal + upcomingIncome - upcomingExpense - avgDailySpend * remainingDays);
}

/** Deterministic ID for a recurring occurrence so reload/sync never double-posts. */
export function recurringOccurrenceTxId(ruleId: string, occurrenceDate: string): string {
  return `tx_rec_${ruleId}_${occurrenceDate}`;
}

export function hasRecurringOccurrencePosted(
  transactions: Transaction[],
  ruleId: string,
  occurrenceDate: string
): boolean {
  const detId = recurringOccurrenceTxId(ruleId, occurrenceDate);
  return transactions.some(
    (t) => t.id === detId || (t.linkedRecurringId === ruleId && t.date === occurrenceDate)
  );
}
