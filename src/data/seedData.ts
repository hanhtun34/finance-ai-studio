import {
  AppDataState,
  AppSettings,
  Budget,
  Category,
  Debt,
  RecurringRule,
  SavingsGoal,
  Tag,
  Transaction,
  Wallet,
} from '../types';
import { preserveWalletIcon } from '../utils/icons';

export const SCHEMA_VERSION = 2;
const BASE_TS = '2026-01-01T00:00:00.000Z';

export const DEFAULT_SETTINGS: AppSettings = {
  currencyLabel: 'ကျပ်',
  language: 'my',
  salaryDay: 1,
  useSalaryPeriod: false,
  budgetCarryOverDefault: false,
  pinEnabled: false,
  pinHash: '',
  pinSalt: '',
  pinLength: 4,
  hiddenNotesSequenceHash: '',
  hiddenNotesSequenceSalt: '',
  hiddenNotesSequenceLength: 0,
  hiddenNotesAutoLockSec: 60,
  oversightMode: 'enforce',
  lastSyncedAt: null,
  syncAccountEmail: null,
  syncAccountName: null,
  themeAccent: 'cyan',
  themeId: 'cyan-navy',
  profileName: '',
  avatarType: 'icon',
  avatarIcon: 'account_balance_wallet',
  avatarColor: '#22D3EE',
  appIconId: 'default',
  appBadgeEnabled: true,
  aiModelMode: 'auto',
  aiModelOverride: '',
  fxRates: {
    JPY: 28,
    THB: 120,
    USD: 4500,
  },
};

export const EMPTY_DEFAULT_WALLETS: Wallet[] = [
  {
    id: 'w_cash',
    name: 'ငွေသား',
    icon: 'payments',
    color: '#10B981',
    openingBalance: 0,
    isDefault: true,
    createdAt: BASE_TS,
    updatedAt: BASE_TS,
  },
  {
    id: 'w_kpay',
    name: 'KPay',
    icon: 'account_balance_wallet',
    color: '#0EA5E9',
    openingBalance: 0,
    isDefault: true,
    createdAt: BASE_TS,
    updatedAt: BASE_TS,
  },
  {
    id: 'w_wave',
    name: 'Wave',
    icon: 'phone_android',
    color: '#F59E0B',
    openingBalance: 0,
    isDefault: true,
    createdAt: BASE_TS,
    updatedAt: BASE_TS,
  },
  {
    id: 'w_bank',
    name: 'ဘဏ်',
    icon: 'account_balance',
    color: '#6366F1',
    openingBalance: 0,
    isDefault: true,
    createdAt: BASE_TS,
    updatedAt: BASE_TS,
  },
];

export const DEFAULT_WALLETS: Wallet[] = EMPTY_DEFAULT_WALLETS;

export const DEFAULT_CATEGORIES: Category[] = [
  // Income
  { id: 'c_salary', name: 'လစာ', type: 'income', icon: 'work', color: '#10B981', isDefault: true },
  { id: 'c_bonus', name: 'ဘောနပ်စ်', type: 'income', icon: 'card_giftcard', color: '#22C55E', isDefault: true },
  { id: 'c_business', name: 'စီးပွားရေးဝင်ငွေ', type: 'income', icon: 'storefront', color: '#14B8A6', isDefault: true },
  { id: 'c_borrow', name: 'ငွေချေးယူခြင်း', type: 'income', icon: 'call_received', color: '#06B6D4', isDefault: true },
  { id: 'c_debt_recv', name: 'အကြွေးပြန်ရ', type: 'income', icon: 'payments', color: '#0EA5E9', isDefault: true },
  { id: 'c_other_in', name: 'အခြားဝင်ငွေ', type: 'income', icon: 'add_circle', color: '#38BDF8', isDefault: true },
  // Expense
  { id: 'c_food', name: 'စားသောက်', type: 'expense', icon: 'restaurant', color: '#F97316', isDefault: true },
  { id: 'c_transport', name: 'သယ်ယူပို့ဆောင်', type: 'expense', icon: 'directions_bus', color: '#3B82F6', isDefault: true },
  { id: 'c_shopping', name: 'ဈေးဝယ်', type: 'expense', icon: 'shopping_bag', color: '#EC4899', isDefault: true },
  { id: 'c_bills', name: 'ဘေလ်နှင့် အသုံးစရိတ်', type: 'expense', icon: 'receipt_long', color: '#F43F5E', isDefault: true },
  { id: 'c_health', name: 'ကျန်းမာရေး', type: 'expense', icon: 'medical_services', color: '#EF4444', isDefault: true },
  { id: 'c_education', name: 'ပညာရေး', type: 'expense', icon: 'school', color: '#8B5CF6', isDefault: true },
  { id: 'c_entertain', name: 'ဖျော်ဖြေရေး', type: 'expense', icon: 'sports_esports', color: '#A855F7', isDefault: true },
  { id: 'c_family', name: 'မိသားစု', type: 'expense', icon: 'family_restroom', color: '#FB7185', isDefault: true },
  { id: 'c_lend', name: 'ငွေချေးပေးခြင်း', type: 'expense', icon: 'call_made', color: '#F59E0B', isDefault: true },
  { id: 'c_debt_repay', name: 'အကြွေးပြန်ဆပ်', type: 'expense', icon: 'check_circle', color: '#D97706', isDefault: true },
  { id: 'c_other_out', name: 'အခြားအသုံးစရိတ်', type: 'expense', icon: 'more_horiz', color: '#94A3B8', isDefault: true },
];

export function createEmptyState(): AppDataState {
  return {
    schemaVersion: SCHEMA_VERSION,
    wallets: EMPTY_DEFAULT_WALLETS.map((w) => ({ ...w })),
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    tags: [],
    transactions: [],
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
      fxRates: DEFAULT_SETTINGS.fxRates ? { ...DEFAULT_SETTINGS.fxRates } : undefined,
    },
    templates: [],
    demoStatus: 'none',
    demoCleared: false,
    dismissedDemoIds: [],
    dismissedDemoSignatures: [],
  };
}

export function ensureRequiredDefaultCategories(categories: Category[]): Category[] {
  const existing = Array.isArray(categories) ? categories.filter(Boolean) : [];
  const existingIds = new Set(existing.map((c) => c.id));
  const missing = DEFAULT_CATEGORIES.filter((def) => !existingIds.has(def.id)).map((c) => ({
    ...c,
  }));
  return missing.length > 0 ? [...existing, ...missing] : existing;
}

export type CanonicalWalletId = 'w_cash' | 'w_kpay' | 'w_wave' | 'w_bank';

const CANONICAL_WALLET_META: Record<CanonicalWalletId, Wallet> = {
  w_cash: EMPTY_DEFAULT_WALLETS[0],
  w_kpay: EMPTY_DEFAULT_WALLETS[1],
  w_wave: EMPTY_DEFAULT_WALLETS[2],
  w_bank: EMPTY_DEFAULT_WALLETS[3],
};

function normWalletToken(v?: string): string {
  return String(v || '')
    .trim()
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff\s_-]+/g, '');
}

export function getCanonicalWalletKey(wallet: { id?: string; name?: string }): CanonicalWalletId | null {
  const tokens = [normWalletToken(wallet.id), normWalletToken(wallet.name)].filter(Boolean);
  for (const t of tokens) {
    if (t === 'wcash' || t === 'cash' || t === 'ငွေသား' || t === 'လက်ငင်း' || t === 'လက်ထဲငွေ') {
      return 'w_cash';
    }
    if (t === 'wkpay' || t === 'kpay' || t === 'kbzpay' || t === 'ကေပေး') {
      return 'w_kpay';
    }
    if (t === 'wwave' || t === 'wave' || t === 'wavepay' || t === 'wavemoney' || t === 'ဝေ့ဖ်' || t === 'ဝေ့') {
      return 'w_wave';
    }
    if (
      t === 'wbank' ||
      t === 'bank' ||
      t === 'bankaccount' ||
      t === 'kbzbank' ||
      t === 'aya' ||
      t === 'cb' ||
      t === 'mab' ||
      t === 'ဘဏ်' ||
      t === 'ဘဏ်အကောင့်'
    ) {
      return 'w_bank';
    }
  }
  return null;
}

export function isWalletDemoOpening(wallet?: Partial<Wallet> | null): boolean {
  return Boolean(wallet?.demoOpeningApplied);
}

export interface WalletMergeDetail {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
}

export interface DedupeCanonicalResult {
  wallets: Wallet[];
  transactions: Transaction[];
  recurringRules: RecurringRule[];
  debts: Debt[];
  savingsGoals: SavingsGoal[];
  mergedCount: number;
  movedRecordCount: number;
  idMap: Record<string, string>;
  mergeDetails: WalletMergeDetail[];
}

function walletTs(w: Partial<Wallet>): number {
  const raw = w.updatedAt || w.createdAt || '';
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isDefaultIconForCanon(canon: CanonicalWalletId, icon?: string): boolean {
  const norm = preserveWalletIcon(icon);
  const def = CANONICAL_WALLET_META[canon].icon;
  return !icon || norm === def || norm === 'account_balance_wallet';
}

export function dedupeCanonicalWallets(input: {
  wallets: Wallet[];
  transactions: Transaction[];
  recurringRules: RecurringRule[];
  debts: Debt[];
  savingsGoals: SavingsGoal[];
}): DedupeCanonicalResult {
  const idMap: Record<string, string> = {};
  const byId = new Map<string, Wallet>();
  const mergeDetails: WalletMergeDetail[] = [];
  let mergedCount = 0;

  for (const w of input.wallets || []) {
    if (!w) continue;
    const canon = getCanonicalWalletKey(w);
    const targetId = canon || w.id;
    if (w.id !== targetId) {
      idMap[w.id] = targetId;
    }

    const normalizedIncoming: Wallet = {
      ...w,
      id: targetId,
      name: canon ? CANONICAL_WALLET_META[canon].name : w.name,
      icon: preserveWalletIcon(w.icon || (canon ? CANONICAL_WALLET_META[canon].icon : undefined)),
      color: (w.color || (canon ? CANONICAL_WALLET_META[canon].color : '#22D3EE')).trim(),
      isDefault: canon ? true : w.isDefault,
      openingBalance: Number(w.openingBalance) || 0,
      createdAt: w.createdAt || BASE_TS,
    };

    const existing = byId.get(targetId);
    if (!existing) {
      byId.set(targetId, normalizedIncoming);
      continue;
    }

    mergedCount += 1;
    mergeDetails.push({
      fromId: w.id,
      fromName: w.name || w.id,
      toId: targetId,
      toName: canon ? CANONICAL_WALLET_META[canon].name : existing.name,
    });
    const existingRealBal = isWalletDemoOpening(existing) ? 0 : Number(existing.openingBalance) || 0;
    const incomingRealBal = isWalletDemoOpening(normalizedIncoming)
      ? 0
      : Number(normalizedIncoming.openingBalance) || 0;
    const hasReal = existingRealBal !== 0 || incomingRealBal !== 0;

    const existingTime = walletTs(existing);
    const incomingTime = walletTs(normalizedIncoming);
    const preferIncoming =
      incomingTime > existingTime ||
      (incomingTime === existingTime &&
        canon &&
        !isDefaultIconForCanon(canon, normalizedIncoming.icon) &&
        isDefaultIconForCanon(canon, existing.icon));

    const metaWinner = preferIncoming ? normalizedIncoming : existing;
    const metaFallback = preferIncoming ? existing : normalizedIncoming;

    const mergedUpdatedAt =
      incomingTime >= existingTime
        ? normalizedIncoming.updatedAt || existing.updatedAt
        : existing.updatedAt || normalizedIncoming.updatedAt;

    byId.set(targetId, {
      ...metaFallback,
      ...metaWinner,
      id: targetId,
      name: canon ? CANONICAL_WALLET_META[canon].name : metaWinner.name,
      icon: preserveWalletIcon(metaWinner.icon || metaFallback.icon),
      color: (metaWinner.color || metaFallback.color || '#22D3EE').trim(),
      note: metaWinner.note !== undefined ? metaWinner.note : metaFallback.note,
      openingBalance:
        existingRealBal + incomingRealBal ||
        (hasReal ? 0 : Number(existing.openingBalance) || Number(normalizedIncoming.openingBalance) || 0),
      demoOpeningApplied: hasReal
        ? false
        : Boolean(existing.demoOpeningApplied || normalizedIncoming.demoOpeningApplied),
      isDefault: canon ? true : Boolean(existing.isDefault || normalizedIncoming.isDefault),
      ...(mergedUpdatedAt ? { updatedAt: mergedUpdatedAt } : {}),
    });
  }

  for (const defW of EMPTY_DEFAULT_WALLETS) {
    if (!byId.has(defW.id)) {
      byId.set(defW.id, { ...defW });
    }
  }

  const orderedWallets: Wallet[] = [];
  const added = new Set<string>();
  for (const defW of EMPTY_DEFAULT_WALLETS) {
    const w = byId.get(defW.id);
    if (w) {
      orderedWallets.push(w);
      added.add(w.id);
    }
  }
  for (const [id, w] of byId.entries()) {
    if (!added.has(id)) orderedWallets.push(w);
  }

  let movedRecordCount = 0;
  const remap = (id?: string): string | undefined => {
    if (!id) return id;
    if (idMap[id]) {
      movedRecordCount += 1;
      return idMap[id];
    }
    const canon = getCanonicalWalletKey({ id, name: id });
    if (canon && canon !== id) {
      movedRecordCount += 1;
      return canon;
    }
    return id;
  };

  const transactions = (input.transactions || []).map((tx) => {
    const walletId = remap(tx.walletId) || tx.walletId;
    const toWalletId = tx.toWalletId ? remap(tx.toWalletId) : undefined;
    if (walletId === tx.walletId && toWalletId === tx.toWalletId) return tx;
    return { ...tx, walletId, ...(toWalletId !== undefined ? { toWalletId } : {}) };
  });

  const recurringRules = (input.recurringRules || []).map((r) => {
    const walletId = remap(r.walletId) || r.walletId;
    const toWalletId = r.toWalletId ? remap(r.toWalletId) : undefined;
    if (walletId === r.walletId && toWalletId === r.toWalletId) return r;
    return { ...r, walletId, ...(toWalletId !== undefined ? { toWalletId } : {}) };
  });

  const debts = (input.debts || []).map((d) => {
    const payments = Array.isArray(d.payments)
      ? d.payments.map((p) => {
          const nextW = p.walletId ? remap(p.walletId) : p.walletId;
          return nextW === p.walletId ? p : { ...p, walletId: nextW };
        })
      : d.payments;
    return payments === d.payments ? d : { ...d, payments };
  });

  const savingsGoals = (input.savingsGoals || []).map((g) => {
    const contributions = Array.isArray(g.contributions)
      ? g.contributions.map((c) => {
          const nextW = c.walletId ? remap(c.walletId) || c.walletId : c.walletId;
          return nextW === c.walletId ? c : { ...c, walletId: nextW };
        })
      : g.contributions;
    return contributions === g.contributions ? g : { ...g, contributions };
  });

  return {
    wallets: orderedWallets,
    transactions,
    recurringRules,
    debts,
    savingsGoals,
    mergedCount,
    movedRecordCount,
    idMap,
    mergeDetails,
  };
}

export type DemoRecordKind =
  | 'transactions'
  | 'tags'
  | 'budgets'
  | 'recurringRules'
  | 'debts'
  | 'savingsGoals';

type LooseRecord = Record<string, unknown> & { id: string; isDemo?: boolean };

export function isDemoCleared(state: Pick<AppDataState, 'demoStatus' | 'demoCleared'>): boolean {
  return Boolean(state.demoCleared || state.demoStatus === 'cleared');
}

function makeDemoSignature(item: LooseRecord, kind: DemoRecordKind): string {
  const str = (k: string) => String(item[k] ?? '').trim().toLowerCase();
  if (kind === 'transactions') {
    return `tx:${str('type')}:${str('amount')}:${str('date')}:${str('note')}`;
  }
  if (kind === 'debts') {
    return `debt:${str('type')}:${str('personName')}:${str('amount')}`;
  }
  if (kind === 'recurringRules') {
    return `rec:${str('title')}:${str('amount')}`;
  }
  if (kind === 'budgets') {
    return `bud:${str('categoryId')}:${str('monthlyLimit')}`;
  }
  if (kind === 'savingsGoals') {
    return `goal:${str('title')}:${str('targetAmount')}`;
  }
  return `tag:${str('name')}`;
}

export function isDemoRecord(
  item: LooseRecord | null | undefined,
  kind: DemoRecordKind,
  dismissedIds?: Set<string> | string[],
  dismissedSigs?: Set<string> | string[]
): boolean {
  if (!item) return false;
  if (item.isDemo === true) return true;
  if (item.isDemo === false) return false;
  const id = String(item.id || '');
  if (id.startsWith('demo_') || id.includes('_demo_')) return true;
  const idSet =
    dismissedIds instanceof Set
      ? dismissedIds
      : Array.isArray(dismissedIds)
      ? new Set(dismissedIds)
      : null;
  if (idSet && idSet.has(id)) return true;
  const sigSet =
    dismissedSigs instanceof Set
      ? dismissedSigs
      : Array.isArray(dismissedSigs)
      ? new Set(dismissedSigs)
      : null;
  if (sigSet && sigSet.has(makeDemoSignature(item, kind))) return true;
  return false;
}

export function hasRealUserRecords(state: {
  wallets?: Wallet[];
  transactions?: Array<Transaction | LooseRecord>;
  debts?: Array<Debt | LooseRecord>;
  recurringRules?: Array<RecurringRule | LooseRecord>;
  budgets?: Array<Budget | LooseRecord>;
  savingsGoals?: Array<SavingsGoal | LooseRecord>;
}): boolean {
  const walletHasReal = (state.wallets || []).some(
    (w) => !isWalletDemoOpening(w) && (Number(w.openingBalance) || 0) !== 0
  );
  if (walletHasReal) return true;
  const hasReal = (arr: Array<LooseRecord> | undefined, kind: DemoRecordKind) =>
    (arr || []).some((item) => !isDemoRecord(item, kind));
  return (
    hasReal(state.transactions as LooseRecord[] | undefined, 'transactions') ||
    hasReal(state.debts as LooseRecord[] | undefined, 'debts') ||
    hasReal(state.recurringRules as LooseRecord[] | undefined, 'recurringRules') ||
    hasReal(state.budgets as LooseRecord[] | undefined, 'budgets') ||
    hasReal(state.savingsGoals as LooseRecord[] | undefined, 'savingsGoals')
  );
}

export interface DemoSnapshot {
  walletOpenings: Array<{ id: string; openingBalance: number; demoOpeningApplied?: boolean }>;
  transactions: Transaction[];
  tags: Tag[];
  budgets: Budget[];
  recurringRules: RecurringRule[];
  debts: Debt[];
  savingsGoals: SavingsGoal[];
  prevDemoStatus: AppDataState['demoStatus'];
  prevDemoCleared?: boolean;
  prevDismissedDemoIds: string[];
  prevDismissedDemoSignatures?: string[];
}

export interface DemoCounts {
  total: number;
  wallets: number;
  transactions: number;
  tags: number;
  budgets: number;
  recurringRules: number;
  debts: number;
  savingsGoals: number;
}

export function countDemoItems(state: AppDataState): DemoCounts {
  const dIds = new Set(state.dismissedDemoIds || []);
  const dSigs = new Set(state.dismissedDemoSignatures || []);
  const wallets = (state.wallets || []).filter((w) => isWalletDemoOpening(w)).length;
  const transactions = (state.transactions || []).filter((t) =>
    isDemoRecord(t as unknown as LooseRecord, 'transactions', dIds, dSigs)
  ).length;
  const tags = (state.tags || []).filter((t) =>
    isDemoRecord(t as unknown as LooseRecord, 'tags', dIds, dSigs)
  ).length;
  const budgets = (state.budgets || []).filter((b) =>
    isDemoRecord(b as unknown as LooseRecord, 'budgets', dIds, dSigs)
  ).length;
  const recurringRules = (state.recurringRules || []).filter((r) =>
    isDemoRecord(r as unknown as LooseRecord, 'recurringRules', dIds, dSigs)
  ).length;
  const debts = (state.debts || []).filter((d) =>
    isDemoRecord(d as unknown as LooseRecord, 'debts', dIds, dSigs)
  ).length;
  const savingsGoals = (state.savingsGoals || []).filter((g) =>
    isDemoRecord(g as unknown as LooseRecord, 'savingsGoals', dIds, dSigs)
  ).length;
  return {
    total: wallets + transactions + tags + budgets + recurringRules + debts + savingsGoals,
    wallets,
    transactions,
    tags,
    budgets,
    recurringRules,
    debts,
    savingsGoals,
  };
}

export function stripDemoFromState(state: AppDataState): {
  next: AppDataState;
  snapshot: DemoSnapshot;
  removedCount: number;
} {
  const dIds = new Set(state.dismissedDemoIds || []);
  const dSigs = new Set(state.dismissedDemoSignatures || []);

  const walletOpenings: DemoSnapshot['walletOpenings'] = [];
  const nextWallets = (state.wallets || []).map((w) => {
    if (isWalletDemoOpening(w)) {
      walletOpenings.push({
        id: w.id,
        openingBalance: w.openingBalance,
        demoOpeningApplied: w.demoOpeningApplied,
      });
      return { ...w, openingBalance: 0, demoOpeningApplied: false };
    }
    return w;
  });

  const partition = <T extends { id: string }>(arr: T[] | undefined, kind: DemoRecordKind) => {
    const keep: T[] = [];
    const removed: T[] = [];
    for (const item of arr || []) {
      if (isDemoRecord(item as unknown as LooseRecord, kind, dIds, dSigs)) {
        removed.push(item);
      } else {
        keep.push(item);
      }
    }
    return { keep, removed };
  };

  const transactions = partition(state.transactions, 'transactions');
  const tags = partition(state.tags, 'tags');
  const budgets = partition(state.budgets, 'budgets');
  const recurringRules = partition(state.recurringRules, 'recurringRules');
  const debts = partition(state.debts, 'debts');
  const savingsGoals = partition(state.savingsGoals, 'savingsGoals');

  const removedCount =
    walletOpenings.length +
    transactions.removed.length +
    tags.removed.length +
    budgets.removed.length +
    recurringRules.removed.length +
    debts.removed.length +
    savingsGoals.removed.length;

  const prevDismissedDemoIds = [...(state.dismissedDemoIds || [])];
  const prevDismissedDemoSignatures = [...(state.dismissedDemoSignatures || [])];

  const nextDismissedIds = new Set(prevDismissedDemoIds);
  const nextDismissedSigs = new Set(prevDismissedDemoSignatures);

  const markDismissed = (arr: Array<{ id: string }>, kind: DemoRecordKind) => {
    for (const item of arr) {
      nextDismissedIds.add(item.id);
      nextDismissedSigs.add(makeDemoSignature(item as unknown as LooseRecord, kind));
    }
  };
  markDismissed(transactions.removed, 'transactions');
  markDismissed(tags.removed, 'tags');
  markDismissed(budgets.removed, 'budgets');
  markDismissed(recurringRules.removed, 'recurringRules');
  markDismissed(debts.removed, 'debts');
  markDismissed(savingsGoals.removed, 'savingsGoals');

  const snapshot: DemoSnapshot = {
    walletOpenings,
    transactions: transactions.removed,
    tags: tags.removed,
    budgets: budgets.removed,
    recurringRules: recurringRules.removed,
    debts: debts.removed,
    savingsGoals: savingsGoals.removed,
    prevDemoStatus: state.demoStatus,
    prevDemoCleared: state.demoCleared,
    prevDismissedDemoIds,
    prevDismissedDemoSignatures,
  };

  const next: AppDataState = {
    ...state,
    wallets: nextWallets,
    transactions: transactions.keep,
    tags: tags.keep,
    budgets: budgets.keep,
    recurringRules: recurringRules.keep,
    debts: debts.keep,
    savingsGoals: savingsGoals.keep,
    demoStatus: removedCount > 0 ? 'cleared' : state.demoStatus,
    demoCleared: removedCount > 0 ? true : state.demoCleared,
    dismissedDemoIds: Array.from(nextDismissedIds),
    dismissedDemoSignatures: Array.from(nextDismissedSigs),
  };

  return { next, snapshot, removedCount };
}

function buildDummyFixtures() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const today = `${y}-${m}-${String(Math.min(now.getDate(), 28)).padStart(2, '0')}`;
  const ts = now.toISOString();

  const tags: Tag[] = [
    { id: 'demo_tag_daily', name: 'နေ့စဉ် (နမူနာ)', color: '#22D3EE', isDemo: true },
  ];

  const transactions: Transaction[] = [
    {
      id: 'demo_tx_salary',
      type: 'income',
      amount: 650000,
      walletId: 'w_bank',
      categoryId: 'c_salary',
      date: `${y}-${m}-01`,
      time: '09:30',
      note: 'လစာ (နမူနာဒေတာ)',
      tagIds: [],
      isDemo: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'demo_tx_food',
      type: 'expense',
      amount: 12000,
      walletId: 'w_cash',
      categoryId: 'c_food',
      date: today,
      time: '12:15',
      note: 'နေ့လည်စာ (နမူနာဒေတာ)',
      tagIds: ['demo_tag_daily'],
      isDemo: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'demo_tx_bills',
      type: 'expense',
      amount: 35000,
      walletId: 'w_kpay',
      categoryId: 'c_bills',
      date: `${y}-${m}-05`,
      time: '18:00',
      note: 'အင်တာနက်ဘေလ် (နမူနာဒေတာ)',
      tagIds: [],
      isDemo: true,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  const budgets: Budget[] = [
    {
      id: 'demo_bud_food',
      categoryId: 'c_food',
      monthlyLimit: 250000,
      carryOverEnabled: false,
      isDemo: true,
      updatedAt: ts,
    },
  ];

  const recurringRules: RecurringRule[] = [
    {
      id: 'demo_rec_wifi',
      title: 'အင်တာနက်ဘေလ် (နမူနာ)',
      type: 'expense',
      amount: 35000,
      walletId: 'w_kpay',
      categoryId: 'c_bills',
      frequency: 'monthly',
      nextDueDate: `${y}-${m}-28`,
      mode: 'remind',
      active: true,
      tagIds: [],
      isDemo: true,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  const debts: Debt[] = [
    {
      id: 'demo_debt_recv',
      type: 'receivable',
      person: 'သူငယ်ချင်း (နမူနာ)',
      amount: 50000,
      paidAmount: 0,
      date: today,
      dueDate: `${y}-${m}-28`,
      note: 'နမူနာ ချေးငွေ',
      walletId: 'w_cash',
      settled: false,
      payments: [],
      isDemo: true,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  const savingsGoals: SavingsGoal[] = [
    {
      id: 'demo_goal_emergency',
      name: 'အရေးပေါ်ရန်ပုံငွေ (နမူနာ)',
      targetAmount: 1000000,
      savedAmount: 200000,
      deadline: `${y + 1}-${m}-01`,
      color: '#22D3EE',
      icon: 'savings',
      walletId: 'w_bank',
      contributions: [],
      isDemo: true,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  return { tags, transactions, budgets, recurringRules, debts, savingsGoals };
}

export function mergeDemoIntoState(state: AppDataState): {
  next: AppDataState;
  addedCount: number;
} {
  const demo = buildDummyFixtures();
  const mergeMissing = <T extends { id: string }>(curr: T[] | undefined, incoming: T[]): T[] => {
    const existing = curr || [];
    const seen = new Set(existing.map((i) => i.id));
    return [...existing, ...incoming.filter((i) => !seen.has(i.id))];
  };

  let walletBoosted = 0;
  const wallets = (state.wallets || []).map((w) => {
    if ((Number(w.openingBalance) || 0) !== 0) return w;
    if (w.id === 'w_cash') {
      walletBoosted += 1;
      return { ...w, openingBalance: 150000, demoOpeningApplied: true };
    }
    if (w.id === 'w_kpay') {
      walletBoosted += 1;
      return { ...w, openingBalance: 300000, demoOpeningApplied: true };
    }
    if (w.id === 'w_wave') {
      walletBoosted += 1;
      return { ...w, openingBalance: 120000, demoOpeningApplied: true };
    }
    if (w.id === 'w_bank') {
      walletBoosted += 1;
      return { ...w, openingBalance: 1000000, demoOpeningApplied: true };
    }
    return w;
  });

  const tags = mergeMissing(state.tags, demo.tags);
  const transactions = mergeMissing(state.transactions, demo.transactions);
  const budgets = mergeMissing(state.budgets, demo.budgets);
  const recurringRules = mergeMissing(state.recurringRules, demo.recurringRules);
  const debts = mergeMissing(state.debts, demo.debts);
  const savingsGoals = mergeMissing(state.savingsGoals, demo.savingsGoals);

  const addedCount =
    walletBoosted +
    (tags.length - (state.tags?.length || 0)) +
    (transactions.length - (state.transactions?.length || 0)) +
    (budgets.length - (state.budgets?.length || 0)) +
    (recurringRules.length - (state.recurringRules?.length || 0)) +
    (debts.length - (state.debts?.length || 0)) +
    (savingsGoals.length - (state.savingsGoals?.length || 0));

  return {
    next: {
      ...state,
      wallets,
      tags,
      transactions,
      budgets,
      recurringRules,
      debts,
      savingsGoals,
      demoStatus: 'loaded',
      demoCleared: false,
    },
    addedCount,
  };
}
