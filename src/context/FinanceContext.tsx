import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppDataState,
  AppSettings,
  AuthSession,
  Budget,
  Category,
  Debt,
  HiddenNote,
  HiddenNoteAttachment,
  HistoryAction,
  HistoryEntityType,
  HistoryEntry,
  OversightLogEntry,
  PendingSyncConflict,
  RecurringRule,
  SavingsGoal,
  SyncConflict,
  SyncConflictTrigger,
  SyncDiagnostics,
  SyncResolutionChoice,
  SyncStatus,
  Tag,
  Transaction,
  TransactionTemplate,
  EntryMemory,
  Wallet,
} from '../types';
import { applyThemeToDocument, normalizeThemeId } from '../utils/themes';
import {
  addKeyToState,
  deleteKeyFromState,
  executeWithKeyRotation,
  formatKeyRotateNotice,
  maskApiKey,
  MAX_GEMINI_KEYS,
  normalizeStoredKeys,
  resetKeyStatusInState,
  StoredGeminiKey,
  StoredGeminiKeyState,
} from '../utils/apiKeys';
import {
  countDemoItems,
  createEmptyState,
  dedupeCanonicalWallets,
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
  DemoSnapshot,
  EMPTY_DEFAULT_WALLETS,
  ensureRequiredDefaultCategories,
  mergeDemoIntoState,
  SCHEMA_VERSION,
  stripDemoFromState,
} from '../data/seedData';
import { currentTimeStr, formatKs, formatMoney, generateId, todayDateStr } from '../utils/format';
import { advanceRecurringDate, getPeriodRange, PeriodRange, shiftPeriodAnchor } from '../utils/period';
import {
  computeBudgetUsages,
  computeNetWorthBreakdown,
  computePeriodTotals,
  computeProjectedEndBalance,
  computeTotalWalletBalance,
  computeWalletBalances,
  hasRecurringOccurrencePosted,
  recurringOccurrenceTxId,
} from '../utils/accounting';
import {
  buildDuplicateDraft,
  createEmptyEntryMemory,
  normalizeEntryMemory,
  normalizeTemplates,
  recordTransactionMemory,
} from '../utils/entryHelpers';
import { hashSecret, verifySecret } from '../utils/crypto';
import { ImportSummary, JsonImportSummary } from '../utils/importExport';
import { OversightDecision, OversightRequest, runSecurityOversight } from '../utils/securityOversight';
import {
  buildCloudReplacedState,
  buildMergedResolutionState,
  classifySyncError,
  computeCanonicalContentHash,
  evaluateSyncPlan,
  fetchSupabaseSyncRow,
  loadSupabaseSession,
  pushFinanceWebV1,
  saveSyncMeta,
  supabaseLogout,
  supabaseSignAuth,
  SupabaseSyncRow,
  toFinanceWebV1Envelope,
} from '../utils/supabaseSync';

const STORAGE_KEY = 'ngwe_sayin_finance_data_v1';
const NOVA_KEYS_STORAGE = 'ngweSayinNovaKeys';
const SYNC_DIAG_STORAGE = 'ngweSyncDiagnostics';

const EMPTY_SYNC_DIAGNOSTICS: SyncDiagnostics = {
  lastPulledCount: 0,
  lastPushedCount: 0,
  lastDemoStrippedCount: 0,
  lastAction: null,
  lastEnvelopeVariant: null,
  lastErrorReason: null,
  lastErrorMessage: null,
  parseWarnings: [],
  updatedAt: null,
};

function loadSyncDiagnostics(): SyncDiagnostics {
  try {
    const raw = localStorage.getItem(SYNC_DIAG_STORAGE);
    if (!raw) return EMPTY_SYNC_DIAGNOSTICS;
    const parsed = JSON.parse(raw) as Partial<SyncDiagnostics>;
    return {
      ...EMPTY_SYNC_DIAGNOSTICS,
      ...parsed,
      parseWarnings: Array.isArray(parsed.parseWarnings) ? parsed.parseWarnings.slice(0, 20) : [],
    };
  } catch {
    return EMPTY_SYNC_DIAGNOSTICS;
  }
}

function loadNovaKeys(): StoredGeminiKeyState {
  try {
    const raw = localStorage.getItem(NOVA_KEYS_STORAGE);
    if (!raw) return { keys: [], activeIndex: 0 };
    return normalizeStoredKeys(JSON.parse(raw));
  } catch {
    return { keys: [], activeIndex: 0 };
  }
}

export { maskApiKey };

interface SnackbarState {
  id: string;
  message: string;
  undoHistoryId?: string;
  variant?: 'default' | 'success' | 'error';
}

interface BudgetUsage {
  budget: Budget;
  category: Category;
  spent: number;
  baseLimit: number;
  carryOver: number;
  effectiveLimit: number;
  percent: number;
  overspent: boolean;
}

interface FinanceContextValue {
  data: AppDataState;
  lang: 'my' | 'en';
  isOnline: boolean;
  snackbar: SnackbarState | null;
  dismissSnackbar: () => void;
  showSnackbar: (message: string, variant?: 'default' | 'success' | 'error', undoHistoryId?: string) => void;

  // Derived balances & metrics
  walletBalances: Record<string, number>;
  totalWalletBalance: number;
  totalSavings: number;
  totalReceivable: number;
  totalPayable: number;
  netWorth: number;
  currentPeriod: PeriodRange;
  previousPeriod: PeriodRange;
  periodAnchor: Date;
  setPeriodAnchor: React.Dispatch<React.SetStateAction<Date>>;
  periodIncome: number;
  periodExpense: number;
  prevPeriodIncome: number;
  prevPeriodExpense: number;
  budgetUsages: BudgetUsage[];
  projectedEndBalance: number;
  dueRecurringRules: RecurringRule[];

  // CRUD Wallets
  saveWallet: (wallet: Omit<Wallet, 'id' | 'createdAt'> & { id?: string }) => void;
  deleteWallet: (id: string) => void;
  reconcileWalletBalance: (walletId: string, actualBalance: number, note?: string) => void;

  // CRUD Transactions
  saveTransaction: (tx: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Transaction;
  saveTransactionsBulk: (
    inputs: Array<Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>>
  ) => Transaction[];
  duplicateTransactionToday: (txId: string) => Transaction | null;
  deleteTransaction: (id: string) => void;
  bulkDeleteTransactions: (ids: string[]) => number;
  bulkUpdateTransactions: (
    ids: string[],
    patch: { categoryId?: string; walletId?: string; tagIdAdd?: string; tagIdRemove?: string }
  ) => number;

  // Fast Entry: Templates & Recent Memory
  templates: TransactionTemplate[];
  entryMemory: EntryMemory;
  lastTransaction: Transaction | null;
  saveTemplate: (
    tpl: Omit<TransactionTemplate, 'id' | 'sortOrder' | 'createdAt' | 'updatedAt'> & { id?: string; sortOrder?: number }
  ) => TransactionTemplate;
  deleteTemplate: (id: string) => void;
  reorderTemplates: (orderedIds: string[]) => void;

  // CRUD Categories
  saveCategory: (cat: Omit<Category, 'id'> & { id?: string }) => void;
  deleteCategory: (id: string) => void;

  // CRUD Tags
  saveTag: (tag: Omit<Tag, 'id'> & { id?: string }) => Tag;
  deleteTag: (id: string) => void;

  // CRUD Budgets
  saveBudget: (budget: Omit<Budget, 'id' | 'updatedAt'> & { id?: string }) => void;
  deleteBudget: (id: string) => void;

  // CRUD Recurring
  saveRecurring: (rule: Omit<RecurringRule, 'id' | 'createdAt'> & { id?: string }) => void;
  deleteRecurring: (id: string) => void;
  postRecurringRule: (id: string) => void;

  // CRUD Debts
  saveDebt: (debt: Omit<Debt, 'id' | 'createdAt' | 'updatedAt' | 'paidAmount' | 'payments' | 'settled'> & { id?: string }) => void;
  deleteDebt: (id: string) => void;
  recordDebtPayment: (
    debtId: string,
    amount: number,
    walletId?: string,
    note?: string,
    createTx?: boolean,
    opts?: { date?: string; time?: string; categoryId?: string; txNo?: string; source?: Transaction['source'] }
  ) => void;
  settleDebt: (debtId: string) => void;

  // CRUD Savings Goals
  saveGoal: (goal: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt' | 'contributions'> & { id?: string }) => void;
  deleteGoal: (id: string) => void;
  contributeGoal: (goalId: string, type: 'deposit' | 'withdraw', amount: number, walletId: string, note?: string) => void;

  // Hidden Notes (Date-Sequence Lock)
  hiddenNotesUnlocked: boolean;
  hiddenNotesLockCountdown: number;
  setHiddenNotesSequence: (daySequence: number[]) => Promise<void>;
  attemptUnlockHiddenNotes: (daySequence: number[]) => Promise<boolean>;
  lockHiddenNotes: () => void;
  saveHiddenNote: (date: string, content: string, id?: string, attachments?: HiddenNoteAttachment[]) => boolean;
  deleteHiddenNote: (id: string) => void;

  // PIN Lock
  isPinLocked: boolean;
  pinCooldownSec: number;
  pinAttempts: number;
  unlockWithPin: (pin: string) => Promise<boolean>;
  setPin: (newPin: string, currentPin?: string) => Promise<{ ok: boolean; error?: string }>;
  disablePin: (currentPin: string) => Promise<{ ok: boolean; error?: string }>;
  lockAppNow: () => void;

  // Security Oversight
  runOversightCheck: (req: OversightRequest) => Promise<OversightDecision>;
  clearOversightLog: () => void;

  // Nova local-only API keys (NEVER synced to Supabase, max 5, masked in UI to last 4 chars)
  novaKeys: string[];
  novaKeyEntries: StoredGeminiKey[];
  activeNovaKeyIndex: number;
  activeNovaKeyMask: string | null;
  addNovaKey: (key: string) => { ok: boolean; error?: string };
  deleteNovaKey: (idOrIndex: string | number) => void;
  setActiveNovaKey: (index: number) => void;
  resetNovaKeyStatus: (idOrIndex: string | number) => void;
  getActiveNovaKey: () => string | undefined;
  runWithGeminiKeyRotation: <T>(
    executor: (customApiKey: string | undefined, meta: { keyIndex: number; mask: string }) => Promise<T>,
    onRotateNotice?: (notice: string) => void
  ) => Promise<{ result: T; usedMask: string; rotated: boolean }>;

  // Settings
  updateSettings: (partial: Partial<AppSettings>) => void;

  // Demo data management
  demoItemCount: number;
  loadDemoData: () => void;
  deleteDemoData: () => void;

  // Undo & History
  undoHistoryEntry: (historyId: string) => boolean;

  // Import merge
  applyCsvImport: (summary: ImportSummary) => void;
  applyJsonImport: (summary: JsonImportSummary) => void;

  // Optional Supabase Cloud Sync (finance_web_v1, Settings only)
  authSession: AuthSession | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  syncDiagnostics: SyncDiagnostics;
  syncConflicts: SyncConflict[];
  pendingSyncConflict: PendingSyncConflict | null;
  syncConflictSheetOpen: boolean;
  syncConflictBusy: boolean;
  openSyncConflictSheet: () => void;
  closeSyncConflictSheet: () => void;
  resolvePendingSyncConflict: (choice: SyncResolutionChoice) => Promise<{ ok: boolean; error?: string }>;
  registerSyncAccount: (email: string, password: string, displayName: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  loginSyncAccount: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logoutSyncAccount: () => Promise<void>;
  syncNow: () => Promise<void>;
  pullCloudBackup: (
    sessionOverride?: AuthSession,
    triggerOverride?: SyncConflictTrigger
  ) => Promise<{ ok: boolean; error?: string; conflictCount?: number; pulledCount?: number }>;
  resolveSyncConflict: (conflict: SyncConflict, choice: 'local' | 'remote') => void;

  // Raw finance snapshot for server-side exact computation in Nova Finance mode (NEVER includes hiddenNotes/PIN/keys!)
  buildNovaRawSnapshot: () => Record<string, unknown>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

let bootWalletMergeNotice: { mergedCount: number; movedRecordCount: number } | null = null;

function loadAndMigrateState(): AppDataState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // Fresh install: start completely EMPTY with 4 default wallets at 0 balance + default categories
      const empty = createEmptyState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(empty));
      return empty;
    }
    const parsed = JSON.parse(raw) as Partial<AppDataState>;
    const rawWallets =
      Array.isArray(parsed.wallets) && parsed.wallets.length > 0
        ? parsed.wallets
        : EMPTY_DEFAULT_WALLETS.map((w) => ({ ...w }));
    const rawTxs = Array.isArray(parsed.transactions) ? parsed.transactions : [];
    const rawRecurring = Array.isArray(parsed.recurringRules) ? parsed.recurringRules : [];
    const rawDebts = Array.isArray(parsed.debts) ? parsed.debts : [];
    const rawGoals = Array.isArray(parsed.savingsGoals) ? parsed.savingsGoals : [];

    // Canonical 4-wallet merge: merges Bank/ဘဏ်/ဘဏ်အကောင့် -> ဘဏ်, Cash -> ငွေသား, KBZPay -> KPay, WavePay -> Wave
    const canon = dedupeCanonicalWallets({
      wallets: rawWallets,
      transactions: rawTxs,
      recurringRules: rawRecurring,
      debts: rawDebts,
      savingsGoals: rawGoals,
    });
    if (canon.mergedCount > 0 && !bootWalletMergeNotice) {
      bootWalletMergeNotice = {
        mergedCount: canon.mergedCount,
        movedRecordCount: canon.movedRecordCount,
      };
    }

    // Never wipe or alter existing user records — only fill missing top-level keys & defaults safely
    return {
      schemaVersion: SCHEMA_VERSION,
      wallets: canon.wallets,
      categories:
        Array.isArray(parsed.categories) && parsed.categories.length > 0
          ? ensureRequiredDefaultCategories(parsed.categories)
          : DEFAULT_CATEGORIES.map((c) => ({ ...c })),
      tags: Array.isArray(parsed.tags) ? parsed.tags : [],
      transactions: canon.transactions,
      budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
      recurringRules: canon.recurringRules,
      debts: canon.debts,
      savingsGoals: canon.savingsGoals,
      hiddenNotes: Array.isArray(parsed.hiddenNotes) ? parsed.hiddenNotes : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      syncQueue: Array.isArray(parsed.syncQueue) ? parsed.syncQueue : [],
      oversightLog: Array.isArray(parsed.oversightLog) ? parsed.oversightLog : [],
      templates: normalizeTemplates(parsed.templates),
      entryMemory: parsed.entryMemory ? normalizeEntryMemory(parsed.entryMemory) : createEmptyEntryMemory(),
      demoStatus:
        parsed.demoStatus === 'loaded' || parsed.demoStatus === 'cleared' || parsed.demoStatus === 'none'
          ? parsed.demoStatus
          : parsed.demoCleared
          ? 'cleared'
          : 'none',
      demoCleared: Boolean(parsed.demoCleared || parsed.demoStatus === 'cleared'),
      dismissedDemoIds: Array.isArray(parsed.dismissedDemoIds) ? parsed.dismissedDemoIds : [],
      dismissedDemoSignatures: Array.isArray(parsed.dismissedDemoSignatures)
        ? parsed.dismissedDemoSignatures
        : [],
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
        language: parsed.settings?.language === 'en' ? 'en' : 'my',
        oversightMode:
          parsed.settings?.oversightMode === 'monitor' || parsed.settings?.oversightMode === 'off'
            ? parsed.settings.oversightMode
            : 'enforce',
      },
    };
  } catch {
    return createEmptyState();
  }
}

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<AppDataState>(() => loadAndMigrateState());
  const [periodAnchor, setPeriodAnchor] = useState<Date>(() => new Date());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);
  const snackbarTimer = useRef<number | null>(null);

  const lang: 'my' | 'en' = data.settings.language === 'en' ? 'en' : 'my';
  const tr = useCallback((my: string, en: string) => (lang === 'en' ? en : my), [lang]);

  // Keep <html lang> in sync
  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'my';
  }, [lang]);

  // Keep active theme tokens synced with DOM, localStorage, and OS dark/light mode when set to "system"
  const activeThemeId = normalizeThemeId(data.settings.themeId);
  useEffect(() => {
    applyThemeToDocument(activeThemeId);
    if (activeThemeId !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => applyThemeToDocument('system');
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, [activeThemeId]);

  // Nova local-only API keys (never synced to Supabase)
  const [novaKeyState, setNovaKeyState] = useState<StoredGeminiKeyState>(() => loadNovaKeys());
  const novaKeyStateRef = useRef<StoredGeminiKeyState>(novaKeyState);
  novaKeyStateRef.current = novaKeyState;
  useEffect(() => {
    try {
      localStorage.setItem(NOVA_KEYS_STORAGE, JSON.stringify(novaKeyState));
    } catch {
      // ignore storage errors
    }
  }, [novaKeyState]);

  // Hidden Notes state
  const [hiddenNotesUnlocked, setHiddenNotesUnlocked] = useState(false);
  const [hiddenNotesLockCountdown, setHiddenNotesLockCountdown] = useState(0);

  // PIN Lock state (locks on initial mount if enabled)
  const [isPinLocked, setIsPinLocked] = useState<boolean>(() => {
    const initial = loadAndMigrateState();
    return Boolean(initial.settings.pinEnabled && initial.settings.pinHash);
  });
  const [pinAttempts, setPinAttempts] = useState(0);
  const [pinCooldownSec, setPinCooldownSec] = useState(0);
  const backgroundTimeRef = useRef<number | null>(null);

  // Optional Supabase Account Sync (finance_web_v1)
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => loadSupabaseSession());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle'
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncDiagnostics, setSyncDiagnostics] = useState<SyncDiagnostics>(() => loadSyncDiagnostics());
  const [syncConflicts, setSyncConflicts] = useState<SyncConflict[]>([]);
  const [pendingSyncConflict, setPendingSyncConflict] = useState<PendingSyncConflict | null>(null);
  const [syncConflictSheetOpen, setSyncConflictSheetOpen] = useState(false);
  const [syncConflictBusy, setSyncConflictBusy] = useState(false);
  const lastRemoteRowRef = useRef<SupabaseSyncRow | null>(null);
  const dataRef = useRef<AppDataState>(data);
  const autoPulledBootRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const recentRequestIdsRef = useRef<Set<string>>(new Set());
  const lastActionSigRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });

  // Keep latest data ref synced for async sync flows
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  // Persist sync diagnostics locally
  useEffect(() => {
    try {
      localStorage.setItem(SYNC_DIAG_STORAGE, JSON.stringify(syncDiagnostics));
    } catch {
      // ignore storage errors
    }
  }, [syncDiagnostics]);

  // Persist to localStorage on every state update (never wiping existing data)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.error('Failed to persist localStorage:', e);
    }
  }, [data]);

  // Online / Offline listener
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSyncStatus((prev) => (prev === 'offline' ? 'idle' : prev));
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // PIN lock on app resume + auto-lock hidden notes when tab hidden
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        backgroundTimeRef.current = Date.now();
        setHiddenNotesUnlocked(false);
        setHiddenNotesLockCountdown(0);
      } else if (document.visibilityState === 'visible') {
        const elapsed = backgroundTimeRef.current ? Date.now() - backgroundTimeRef.current : 0;
        backgroundTimeRef.current = null;
        if (elapsed > 5000 && data.settings.pinEnabled && data.settings.pinHash) {
          setIsPinLocked(true);
          setHiddenNotesUnlocked(false);
          setHiddenNotesLockCountdown(0);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [data.settings.pinEnabled, data.settings.pinHash]);

  // PIN cooldown timer
  useEffect(() => {
    if (pinCooldownSec <= 0) return;
    const t = window.setTimeout(() => setPinCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [pinCooldownSec]);

  // Hidden notes auto re-lock countdown
  useEffect(() => {
    if (!hiddenNotesUnlocked) return;
    if (hiddenNotesLockCountdown <= 0) {
      setHiddenNotesUnlocked(false);
      return;
    }
    const t = window.setTimeout(() => {
      setHiddenNotesLockCountdown((c) => {
        if (c <= 1) {
          setHiddenNotesUnlocked(false);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => window.clearTimeout(t);
  }, [hiddenNotesUnlocked, hiddenNotesLockCountdown]);

  const showSnackbar = useCallback(
    (message: string, variant: 'default' | 'success' | 'error' = 'default', undoHistoryId?: string) => {
      if (snackbarTimer.current) {
        window.clearTimeout(snackbarTimer.current);
      }
      const id = generateId('sb');
      setSnackbar({ id, message, variant, undoHistoryId });
      snackbarTimer.current = window.setTimeout(() => {
        setSnackbar((curr) => (curr?.id === id ? null : curr));
      }, 4500);
    },
    []
  );

  const dismissSnackbar = useCallback(() => {
    if (snackbarTimer.current) window.clearTimeout(snackbarTimer.current);
    setSnackbar(null);
  }, []);

  // Warn user once on boot if duplicate wallets (e.g., Bank / ဘဏ်အကောင့်) were safely merged
  useEffect(() => {
    if (!bootWalletMergeNotice) return;
    const notice = bootWalletMergeNotice;
    bootWalletMergeNotice = null;
    const t = window.setTimeout(() => {
      showSnackbar(
        tr(
          `တူညီနေသော ပိုက်ဆံအိတ် ${notice.mergedCount} ခု ပေါင်းစပ်ပြီးပါပြီ (မှတ်တမ်း ${notice.movedRecordCount} ခု ပြောင်းရွှေ့ထားသည် — ဒေတာ မပျက်ပါ)`,
          `Merged ${notice.mergedCount} duplicate wallet(s) (${notice.movedRecordCount} records moved safely — no data lost)`
        ),
        'success'
      );
    }, 350);
    return () => window.clearTimeout(t);
  }, [showSnackbar, tr]);

  // --- Nova & Receipt Scanner local key helpers (max 5, auto-rotate on 429/invalid) ---
  const commitNovaKeyState = useCallback((next: StoredGeminiKeyState) => {
    novaKeyStateRef.current = next;
    setNovaKeyState(next);
    try {
      localStorage.setItem(NOVA_KEYS_STORAGE, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const addNovaKey = useCallback(
    (rawKey: string): { ok: boolean; error?: string } => {
      const res = addKeyToState(novaKeyStateRef.current, rawKey);
      if (!res.ok) {
        if (res.reason === 'max_reached') {
          return {
            ok: false,
            error: tr(
              `API Key အများဆုံး ${MAX_GEMINI_KEYS} ခုသာ သိမ်းဆည်းနိုင်ပါသည်။ အသစ်ထည့်ရန် တစ်ခုကို အရင်ဖျက်ပါ။`,
              `Maximum ${MAX_GEMINI_KEYS} API keys allowed. Remove one to add another.`
            ),
          };
        }
        if (res.reason === 'duplicate') {
          return {
            ok: false,
            error: tr('ဤ API Key ကို သိမ်းဆည်းထားပြီးသား ဖြစ်ပါသည်။', 'This API key is already saved.'),
          };
        }
        return {
          ok: false,
          error: tr(
            'API Key ပုံစံ မမှန်ကန်ပါ (အနည်းဆုံး စာလုံး ၂၀ ရှိရပါမည်)။',
            'Invalid API key format (at least 20 characters, no spaces).'
          ),
        };
      }
      commitNovaKeyState(res.state);
      showSnackbar(
        tr(`API Key ${res.addedMask} သိမ်းဆည်းပြီးပါပြီ`, `Saved API key ${res.addedMask} locally`),
        'success'
      );
      return { ok: true };
    },
    [commitNovaKeyState, showSnackbar, tr]
  );

  const deleteNovaKey = useCallback(
    (idOrIndex: string | number) => {
      const { state: next, removedMask } = deleteKeyFromState(novaKeyStateRef.current, idOrIndex);
      if (!removedMask) return;
      commitNovaKeyState(next);
      showSnackbar(tr(`API Key ${removedMask} ဖျက်ပြီးပါပြီ`, `Removed API key ${removedMask}`));
    },
    [commitNovaKeyState, showSnackbar, tr]
  );

  const setActiveNovaKey = useCallback(
    (index: number) => {
      const prev = novaKeyStateRef.current;
      if (prev.keys.length === 0) return;
      const safeIdx = Math.max(0, Math.min(index, prev.keys.length - 1));
      commitNovaKeyState({ ...prev, activeIndex: safeIdx });
    },
    [commitNovaKeyState]
  );

  const resetNovaKeyStatus = useCallback(
    (idOrIndex: string | number) => {
      const next = resetKeyStatusInState(novaKeyStateRef.current, idOrIndex);
      commitNovaKeyState(next);
      showSnackbar(tr('API Key ပြန်လည်ဖွင့်ပေးပြီးပါပြီ', 'API key re-enabled'), 'success');
    },
    [commitNovaKeyState, showSnackbar, tr]
  );

  const getActiveNovaKey = useCallback(() => {
    const st = novaKeyStateRef.current;
    return st.keys[st.activeIndex]?.key || st.keys[0]?.key || undefined;
  }, []);

  const runWithGeminiKeyRotation = useCallback(
    async <T,>(
      executor: (customApiKey: string | undefined, meta: { keyIndex: number; mask: string }) => Promise<T>,
      onRotateNotice?: (notice: string) => void
    ) => {
      return executeWithKeyRotation<T>({
        initialState: novaKeyStateRef.current,
        lang,
        onStateChange: commitNovaKeyState,
        onRotate: (fromMask, toMask, reason) => {
          const notice = formatKeyRotateNotice(fromMask, toMask, reason, lang);
          onRotateNotice?.(notice);
          showSnackbar(notice, 'default');
        },
        executor,
      });
    },
    [commitNovaKeyState, lang, showSnackbar]
  );

  // --- Security Oversight ---
  const runOversightCheck = useCallback(
    async (req: OversightRequest): Promise<OversightDecision> => {
      const decision = await runSecurityOversight(
        req,
        data.settings.oversightMode || 'enforce',
        lang,
        isOnline,
        getActiveNovaKey(),
        (pendingEntry) => {
          setData((prev) => ({
            ...prev,
            oversightLog: [pendingEntry, ...(prev.oversightLog || []).filter((e) => e.id !== pendingEntry.id)].slice(0, 150),
          }));
        }
      );
      setData((prev) => {
        const list = prev.oversightLog || [];
        const exists = list.some((e) => e.id === decision.entry.id);
        const nextLog = exists
          ? list.map((e) => (e.id === decision.entry.id ? decision.entry : e))
          : [decision.entry, ...list];
        return {
          ...prev,
          oversightLog: nextLog.slice(0, 150),
        };
      });
      return decision;
    },
    [data.settings.oversightMode, lang, isOnline, getActiveNovaKey]
  );

  const clearOversightLog = useCallback(() => {
    setData((prev) => ({ ...prev, oversightLog: [] }));
    showSnackbar(tr('စစ်ဆေးမှု မှတ်တမ်း ရှင်းလင်းပြီးပါပြီ', 'Oversight log cleared'));
  }, [showSnackbar, tr]);

  // Helper to record change history + enqueue offline sync item
  const appendHistory = useCallback(
    (
      prev: AppDataState,
      entityType: HistoryEntityType,
      entityId: string,
      action: HistoryAction,
      summary: string,
      before: unknown | null,
      after: unknown | null
    ): { history: HistoryEntry[]; syncQueue: AppDataState['syncQueue']; historyId: string } => {
      const now = new Date().toISOString();
      const historyId = generateId('h');
      const entry: HistoryEntry = {
        id: historyId,
        timestamp: now,
        entityType,
        entityId,
        action,
        summary,
        before: before ? JSON.parse(JSON.stringify(before)) : null,
        after: after ? JSON.parse(JSON.stringify(after)) : null,
        undone: false,
      };
      const queueItem = {
        id: generateId('sq'),
        timestamp: now,
        entityType,
        action,
        entityId,
      };
      return {
        history: [entry, ...prev.history].slice(0, 200),
        syncQueue: [...prev.syncQueue, queueItem],
        historyId,
      };
    },
    []
  );

  // Auto-post due recurring rules marked 'auto' on initial load (idempotent per rule + occurrenceDate!)
  const autoPostedRef = useRef(false);
  useEffect(() => {
    if (autoPostedRef.current) return;
    autoPostedRef.current = true;
    const today = todayDateStr();
    const dueAuto = data.recurringRules.filter(
      (r) => r.active && r.mode === 'auto' && r.nextDueDate <= today
    );
    if (dueAuto.length === 0) return;

    setData((prev) => {
      let txList = [...prev.transactions];
      let changed = false;
      const rules = prev.recurringRules.map((rule) => {
        if (!rule.active || rule.mode !== 'auto' || rule.nextDueDate > today) return rule;
        let nextDate = rule.nextDueDate;
        let lastPosted = rule.lastPostedDate;
        let safety = 0;
        while (nextDate <= today && safety < 12) {
          const detId = recurringOccurrenceTxId(rule.id, nextDate);
          const alreadyPosted =
            (lastPosted && lastPosted >= nextDate) ||
            hasRecurringOccurrencePosted(txList, rule.id, nextDate);
          if (!alreadyPosted) {
            const nowIso = new Date().toISOString();
            txList = [
              {
                id: detId,
                type: rule.type,
                amount: rule.amount,
                walletId: rule.walletId,
                toWalletId: rule.toWalletId,
                categoryId: rule.categoryId,
                date: nextDate,
                time: '09:00',
                note: rule.note ? `${rule.title} · ${rule.note}` : rule.title,
                tagIds: rule.tagIds || [],
                linkedRecurringId: rule.id,
                isDemo: false,
                createdAt: nowIso,
                updatedAt: nowIso,
              },
              ...txList,
            ];
            lastPosted = nextDate;
            changed = true;
          }
          const advanced = advanceRecurringDate(nextDate, rule.frequency);
          if (advanced !== nextDate) changed = true;
          nextDate = advanced;
          safety++;
        }
        return { ...rule, nextDueDate: nextDate, lastPostedDate: lastPosted };
      });
      return changed ? { ...prev, transactions: txList, recurringRules: rules } : prev;
    });
  }, []);

  // Computed live wallet balances
  const walletBalances = useMemo(
    () => computeWalletBalances(data.wallets, data.transactions),
    [data.wallets, data.transactions]
  );

  const totalWalletBalance = useMemo(
    () => computeTotalWalletBalance(walletBalances),
    [walletBalances]
  );

  const { totalSavings, totalReceivable, totalPayable, netWorth } = useMemo(
    () => computeNetWorthBreakdown(totalWalletBalance, data.savingsGoals, data.debts),
    [totalWalletBalance, data.savingsGoals, data.debts]
  );

  const currentPeriod = useMemo(
    () => getPeriodRange(periodAnchor, data.settings.salaryDay, data.settings.useSalaryPeriod),
    [periodAnchor, data.settings.salaryDay, data.settings.useSalaryPeriod]
  );

  const previousPeriod = useMemo(
    () =>
      getPeriodRange(
        shiftPeriodAnchor(periodAnchor, -1, data.settings.salaryDay, data.settings.useSalaryPeriod),
        data.settings.salaryDay,
        data.settings.useSalaryPeriod
      ),
    [periodAnchor, data.settings.salaryDay, data.settings.useSalaryPeriod]
  );

  const { periodIncome, periodExpense, prevPeriodIncome, prevPeriodExpense } = useMemo(
    () => computePeriodTotals(data.transactions, currentPeriod, previousPeriod, todayDateStr()),
    [data.transactions, currentPeriod, previousPeriod]
  );

  const budgetUsages = useMemo<BudgetUsage[]>(
    () =>
      computeBudgetUsages(
        data.budgets,
        data.categories,
        data.transactions,
        currentPeriod,
        previousPeriod,
        todayDateStr()
      ),
    [data.budgets, data.categories, data.transactions, currentPeriod, previousPeriod]
  );

  const projectedEndBalance = useMemo(
    () =>
      computeProjectedEndBalance(
        data.transactions,
        data.recurringRules,
        data.wallets,
        data.settings.salaryDay,
        data.settings.useSalaryPeriod,
        todayDateStr()
      ),
    [data.transactions, data.recurringRules, data.wallets, data.settings.salaryDay, data.settings.useSalaryPeriod]
  );

  const dueRecurringRules = useMemo(() => {
    const today = todayDateStr();
    return data.recurringRules
      .filter((r) => r.active && r.nextDueDate <= today)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  }, [data.recurringRules]);

  // --- CRUD Actions ---
  const saveWallet = useCallback(
    (input: Omit<Wallet, 'id' | 'createdAt'> & { id?: string }) => {
      let historyId = '';
      setData((prev) => {
        if (input.id) {
          const existing = prev.wallets.find((w) => w.id === input.id);
          if (!existing) return prev;
          const updated: Wallet = {
            ...existing,
            ...input,
            id: existing.id,
            demoOpeningApplied:
              input.openingBalance !== existing.openingBalance ? false : existing.demoOpeningApplied,
          };
          const meta = appendHistory(prev, 'wallet', updated.id, 'update', tr(`ပိုက်ဆံအိတ် "${updated.name}" ပြင်ဆင်ပြီး`, `Updated wallet "${updated.name}"`), existing, updated);
          historyId = meta.historyId;
          return { ...prev, wallets: prev.wallets.map((w) => (w.id === updated.id ? updated : w)), history: meta.history, syncQueue: meta.syncQueue };
        }
        const created: Wallet = { ...input, id: generateId('w'), createdAt: new Date().toISOString() };
        const meta = appendHistory(prev, 'wallet', created.id, 'create', tr(`ပိုက်ဆံအိတ် "${created.name}" ထည့်သွင်းပြီး`, `Added wallet "${created.name}"`), null, created);
        historyId = meta.historyId;
        return { ...prev, wallets: [...prev.wallets, created], history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(input.id ? tr('ပိုက်ဆံအိတ် ပြင်ဆင်ပြီးပါပြီ', 'Wallet updated') : tr('ပိုက်ဆံအိတ်အသစ် ထည့်သွင်းပြီးပါပြီ', 'Wallet added'), 'success', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const deleteWallet = useCallback(
    (id: string) => {
      let historyId = '';
      let blocked = false;
      setData((prev) => {
        if (prev.wallets.length <= 1) {
          blocked = true;
          return prev;
        }
        const existing = prev.wallets.find((w) => w.id === id);
        if (!existing) return prev;
        const meta = appendHistory(prev, 'wallet', id, 'delete', tr(`ပိုက်ဆံအိတ် "${existing.name}" ဖျက်ပြီး`, `Deleted wallet "${existing.name}"`), existing, null);
        historyId = meta.historyId;
        return { ...prev, wallets: prev.wallets.filter((w) => w.id !== id), history: meta.history, syncQueue: meta.syncQueue };
      });
      if (blocked) {
        showSnackbar(tr('အနည်းဆုံး ပိုက်ဆံအိတ် ၁ ခု ရှိနေရပါမည်', 'At least 1 wallet is required'), 'error');
      } else {
        showSnackbar(tr('ပိုက်ဆံအိတ် ဖျက်ပြီးပါပြီ', 'Wallet deleted'), 'default', historyId);
      }
    },
    [appendHistory, showSnackbar, tr]
  );

  const reconcileWalletBalance = useCallback(
    (walletId: string, actualBalance: number, note?: string) => {
      if (!Number.isFinite(actualBalance)) return;
      const currentBal = walletBalances[walletId] ?? 0;
      const diff = Math.round(actualBalance - currentBal);
      if (diff === 0) {
        showSnackbar(tr('လက်ကျန်ငွေ ကိုက်ညီနေပါပြီ', 'Balance already matches'), 'default');
        return;
      }
      const wallet = data.wallets.find((w) => w.id === walletId);
      if (!wallet) return;
      const now = new Date().toISOString();
      const tx: Transaction = {
        id: generateId('tx'),
        type: diff > 0 ? 'income' : 'expense',
        amount: Math.abs(diff),
        walletId,
        categoryId: diff > 0 ? 'c_other_inc' : 'c_other_exp',
        date: todayDateStr(),
        time: currentTimeStr(),
        note: note?.trim() || tr(`လက်ကျန်ညှိနှိုင်းချက် · ${wallet.name}`, `Balance adjustment · ${wallet.name}`),
        tagIds: [],
        source: 'reconcile',
        createdAt: now,
        updatedAt: now,
      };
      let historyId = '';
      setData((prev) => {
        const meta = appendHistory(
          prev,
          'transaction',
          tx.id,
          'create',
          tr(
            `လက်ကျန်ညှိ · ${wallet.name} (${diff > 0 ? '+' : '-'}${formatKs(Math.abs(diff))})`,
            `Adjust · ${wallet.name} (${diff > 0 ? '+' : '-'}${formatMoney(Math.abs(diff), 'en')})`
          ),
          null,
          tx
        );
        historyId = meta.historyId;
        return {
          ...prev,
          transactions: [tx, ...prev.transactions],
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
      showSnackbar(
        tr(`${wallet.name} လက်ကျန်ငွေ ညှိနှိုင်းပြီးပါပြီ`, `${wallet.name} balance adjusted`),
        'success',
        historyId
      );
    },
    [appendHistory, data.wallets, showSnackbar, tr, walletBalances]
  );

  const saveTransaction = useCallback(
    (input: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Transaction => {
      // Idempotency: ignore repeated saves with the same clientRequestId (e.g., double-tap)
      if (!input.id && input.clientRequestId) {
        if (recentRequestIdsRef.current.has(input.clientRequestId)) {
          const existingByReq = dataRef.current.transactions.find(
            (t) => t.clientRequestId === input.clientRequestId
          );
          if (existingByReq) return existingByReq;
        }
        recentRequestIdsRef.current.add(input.clientRequestId);
        if (recentRequestIdsRef.current.size > 100) {
          const first = recentRequestIdsRef.current.values().next().value;
          if (first) recentRequestIdsRef.current.delete(first);
        }
      }
      const now = new Date().toISOString();
      let result: Transaction = {
        ...input,
        id: input.id || generateId('tx'),
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };
      let historyId = '';
      setData((prev) => {
        if (!input.id && input.clientRequestId && prev.transactions.some((t) => t.clientRequestId === input.clientRequestId)) {
          return prev;
        }
        if (input.id) {
          const existing = prev.transactions.find((t) => t.id === input.id);
          if (!existing) return prev;
          result = { ...existing, ...input, id: existing.id, isDemo: false, updatedAt: now };
          const label = result.type === 'income' ? tr('ဝင်ငွေ', 'Income') : result.type === 'expense' ? tr('အသုံးစရိတ်', 'Expense') : tr('လွှဲပြောင်းမှု', 'Transfer');
          const meta = appendHistory(
            prev,
            'transaction',
            result.id,
            'update',
            `${label} · ${tr(formatKs(result.amount), formatMoney(result.amount, 'en'))}`,
            existing,
            result
          );
          historyId = meta.historyId;
          return {
            ...prev,
            transactions: prev.transactions.map((t) => (t.id === result.id ? result : t)),
            entryMemory: recordTransactionMemory(prev.entryMemory, result, now),
            history: meta.history,
            syncQueue: meta.syncQueue,
          };
        }
        const label = result.type === 'income' ? tr('ဝင်ငွေ', 'Income') : result.type === 'expense' ? tr('အသုံးစရိတ်', 'Expense') : tr('လွှဲပြောင်းမှု', 'Transfer');
        const meta = appendHistory(
          prev,
          'transaction',
          result.id,
          'create',
          `${label} · ${tr(formatKs(result.amount), formatMoney(result.amount, 'en'))}`,
          null,
          result
        );
        historyId = meta.historyId;
        return {
          ...prev,
          transactions: [result, ...prev.transactions],
          entryMemory: recordTransactionMemory(prev.entryMemory, result, now),
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
      showSnackbar(input.id ? tr('မှတ်တမ်း ပြင်ဆင်ပြီးပါပြီ', 'Transaction updated') : tr('မှတ်တမ်း ထည့်သွင်းပြီးပါပြီ', 'Transaction added'), 'success', historyId);
      return result;
    },
    [appendHistory, showSnackbar, tr, lang]
  );

  const saveTransactionsBulk = useCallback(
    (inputs: Array<Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>>): Transaction[] => {
      const validInputs = inputs.filter((inp) => {
        const amt = Number(inp.amount);
        if (!Number.isFinite(amt) || amt <= 0) return false;
        if (!inp.walletId) return false;
        if (inp.type === 'transfer') {
          return Boolean(inp.toWalletId && inp.toWalletId !== inp.walletId);
        }
        return Boolean(inp.categoryId);
      });
      if (validInputs.length === 0) return [];
      const now = new Date().toISOString();
      const createdList: Transaction[] = [];
      let historyId = '';

      setData((prev) => {
        let nextMemory = prev.entryMemory;
        const fresh: Transaction[] = [];
        for (const inp of validInputs) {
          if (inp.clientRequestId && prev.transactions.some((t) => t.clientRequestId === inp.clientRequestId)) {
            continue;
          }
          const tx: Transaction = {
            ...inp,
            id: generateId('tx'),
            amount: Math.round(Number(inp.amount)),
            note: (inp.note || '').trim(),
            tagIds: Array.isArray(inp.tagIds) ? inp.tagIds : [],
            isDemo: false,
            createdAt: now,
            updatedAt: now,
          };
          fresh.push(tx);
          createdList.push(tx);
          nextMemory = recordTransactionMemory(nextMemory, tx, now);
        }
        if (fresh.length === 0) return prev;
        const meta = appendHistory(
          prev,
          'transaction',
          'bulk_tx',
          'create',
          tr(
            `စုပြုံထည့်သွင်း · မှတ်တမ်း ${fresh.length} ခု`,
            `Bulk added · ${fresh.length} transactions`
          ),
          null,
          fresh
        );
        historyId = meta.historyId;
        return {
          ...prev,
          transactions: [...fresh, ...prev.transactions],
          entryMemory: nextMemory,
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });

      if (createdList.length > 0) {
        showSnackbar(
          tr(
            `မှတ်တမ်း ${createdList.length} ခု စုပြုံထည့်သွင်းပြီးပါပြီ`,
            `Added ${createdList.length} transactions`
          ),
          'success',
          historyId
        );
      }
      return createdList;
    },
    [appendHistory, showSnackbar, tr]
  );

  const duplicateTransactionToday = useCallback(
    (txId: string): Transaction | null => {
      const source = dataRef.current.transactions.find((t) => t.id === txId);
      if (!source) return null;
      const draft = buildDuplicateDraft(source);
      return saveTransaction({
        ...draft,
        clientRequestId: `dup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      });
    },
    [saveTransaction]
  );

  const saveTemplate = useCallback(
    (
      input: Omit<TransactionTemplate, 'id' | 'sortOrder' | 'createdAt' | 'updatedAt'> & {
        id?: string;
        sortOrder?: number;
      }
    ): TransactionTemplate => {
      const now = new Date().toISOString();
      let result: TransactionTemplate = {
        id: input.id || generateId('tpl'),
        name: input.name.trim().slice(0, 60),
        type: input.type,
        amount: input.amount && input.amount > 0 ? Math.round(input.amount) : undefined,
        walletId: input.walletId,
        toWalletId: input.type === 'transfer' ? input.toWalletId : undefined,
        categoryId: input.type !== 'transfer' ? input.categoryId : undefined,
        note: input.note?.trim().slice(0, 160),
        sortOrder: input.sortOrder ?? 0,
        createdAt: now,
        updatedAt: now,
      };
      setData((prev) => {
        const list = normalizeTemplates(prev.templates);
        if (input.id) {
          const existing = list.find((t) => t.id === input.id);
          if (existing) {
            result = {
              ...existing,
              ...result,
              id: existing.id,
              sortOrder: input.sortOrder ?? existing.sortOrder,
              createdAt: existing.createdAt,
              updatedAt: now,
            };
            return {
              ...prev,
              templates: list.map((t) => (t.id === existing.id ? result : t)),
            };
          }
        }
        const nextSort = list.reduce((m, t) => Math.max(m, t.sortOrder), -1) + 1;
        result = { ...result, sortOrder: input.sortOrder ?? nextSort };
        return {
          ...prev,
          templates: [...list, result],
        };
      });
      showSnackbar(
        input.id ? tr('Template ပြင်ဆင်ပြီးပါပြီ', 'Template updated') : tr('Template သိမ်းဆည်းပြီးပါပြီ', 'Template saved'),
        'success'
      );
      return result;
    },
    [showSnackbar, tr]
  );

  const deleteTemplate = useCallback(
    (id: string) => {
      setData((prev) => {
        const list = normalizeTemplates(prev.templates).filter((t) => t.id !== id);
        return {
          ...prev,
          templates: list.map((t, idx) => ({ ...t, sortOrder: idx })),
        };
      });
      showSnackbar(tr('Template ဖျက်ပြီးပါပြီ', 'Template deleted'));
    },
    [showSnackbar, tr]
  );

  const reorderTemplates = useCallback((orderedIds: string[]) => {
    const now = new Date().toISOString();
    setData((prev) => {
      const list = normalizeTemplates(prev.templates);
      const map = new Map(list.map((t) => [t.id, t]));
      const next: TransactionTemplate[] = [];
      for (const id of orderedIds) {
        const item = map.get(id);
        if (item) {
          next.push({ ...item, sortOrder: next.length, updatedAt: now });
          map.delete(id);
        }
      }
      for (const rest of map.values()) {
        next.push({ ...rest, sortOrder: next.length, updatedAt: now });
      }
      return { ...prev, templates: next };
    });
  }, []);

  const deleteTransaction = useCallback(
    (id: string) => {
      let historyId = '';
      setData((prev) => {
        const existing = prev.transactions.find((t) => t.id === id);
        if (!existing) return prev;
        // Atomically rollback any linked debt payment when deleting its transaction
        let nextDebts = prev.debts;
        if (existing.linkedDebtId) {
          nextDebts = prev.debts.map((d) => {
            if (d.id !== existing.linkedDebtId) return d;
            const remainingPayments = (d.payments || []).filter((p) => p.transactionId !== id);
            if (remainingPayments.length === (d.payments || []).length) return d;
            const nextPaid = remainingPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
            return {
              ...d,
              paidAmount: nextPaid,
              settled: nextPaid >= d.amount,
              payments: remainingPayments,
              updatedAt: new Date().toISOString(),
            };
          });
        }
        const meta = appendHistory(
          prev,
          'transaction',
          id,
          'delete',
          tr(`ဖျက်ခဲ့သည် · ${formatKs(existing.amount)}`, `Deleted · ${formatMoney(existing.amount, 'en')}`),
          existing,
          null
        );
        historyId = meta.historyId;
        return {
          ...prev,
          debts: nextDebts,
          transactions: prev.transactions.filter((t) => t.id !== id),
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
      showSnackbar(tr('မှတ်တမ်း ဖျက်ပြီးပါပြီ', 'Transaction deleted'), 'default', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const bulkDeleteTransactions = useCallback(
    (ids: string[]): number => {
      const idSet = new Set(ids);
      if (idSet.size === 0) return 0;
      let historyId = '';
      let count = 0;
      setData((prev) => {
        const affected = prev.transactions.filter((t) => idSet.has(t.id));
        if (affected.length === 0) return prev;
        count = affected.length;
        const totalDeletedAmt = affected.reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const nextDebts = prev.debts.map((d) => {
          const remainingPayments = (d.payments || []).filter((p) => !p.transactionId || !idSet.has(p.transactionId));
          if (remainingPayments.length === (d.payments || []).length) return d;
          const nextPaid = remainingPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
          return {
            ...d,
            paidAmount: nextPaid,
            settled: nextPaid >= d.amount,
            payments: remainingPayments,
            updatedAt: new Date().toISOString(),
          };
        });
        const meta = appendHistory(
          prev,
          'transaction',
          'bulk_tx',
          'delete',
          tr(
            `ဖျက်ခဲ့သည် · မှတ်တမ်း ${affected.length} ခု (${formatKs(totalDeletedAmt)})`,
            `Deleted · ${affected.length} transactions (${formatMoney(totalDeletedAmt, 'en')})`
          ),
          affected,
          null
        );
        historyId = meta.historyId;
        return {
          ...prev,
          debts: nextDebts,
          transactions: prev.transactions.filter((t) => !idSet.has(t.id)),
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
      if (count > 0) {
        showSnackbar(
          tr(`မှတ်တမ်း ${count} ခု ဖျက်ပြီးပါပြီ`, `Deleted ${count} transactions`),
          'default',
          historyId
        );
      }
      return count;
    },
    [appendHistory, showSnackbar, tr]
  );

  const bulkUpdateTransactions = useCallback(
    (
      ids: string[],
      patch: { categoryId?: string; walletId?: string; tagIdAdd?: string; tagIdRemove?: string }
    ): number => {
      const idSet = new Set(ids);
      if (idSet.size === 0) return 0;
      const now = new Date().toISOString();
      let historyId = '';
      let count = 0;
      setData((prev) => {
        const beforeList = prev.transactions.filter((t) => idSet.has(t.id));
        if (beforeList.length === 0) return prev;
        const afterList: Transaction[] = [];
        const nextTxs = prev.transactions.map((tx) => {
          if (!idSet.has(tx.id)) return tx;
          let updated: Transaction = { ...tx, isDemo: false, updatedAt: now };
          if (patch.categoryId && tx.type !== 'transfer') {
            updated.categoryId = patch.categoryId;
          }
          if (patch.walletId) {
            updated.walletId = patch.walletId;
          }
          if (patch.tagIdAdd) {
            const tags = new Set(updated.tagIds || []);
            tags.add(patch.tagIdAdd);
            updated.tagIds = Array.from(tags);
          }
          if (patch.tagIdRemove) {
            updated.tagIds = (updated.tagIds || []).filter((id) => id !== patch.tagIdRemove);
          }
          afterList.push(updated);
          return updated;
        });
        count = afterList.length;
        const meta = appendHistory(
          prev,
          'transaction',
          'bulk_tx',
          'update',
          tr(`မှတ်တမ်း ${count} ခု စုပြုံပြင်ဆင်ပြီး`, `Bulk updated ${count} transactions`),
          beforeList,
          afterList
        );
        historyId = meta.historyId;
        return {
          ...prev,
          transactions: nextTxs,
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
      if (count > 0) {
        showSnackbar(
          tr(`မှတ်တမ်း ${count} ခု ပြင်ဆင်ပြီးပါပြီ`, `Updated ${count} transactions`),
          'success',
          historyId
        );
      }
      return count;
    },
    [appendHistory, showSnackbar, tr]
  );

  const saveCategory = useCallback(
    (input: Omit<Category, 'id'> & { id?: string }) => {
      let historyId = '';
      setData((prev) => {
        if (input.id) {
          const existing = prev.categories.find((c) => c.id === input.id);
          if (!existing) return prev;
          const updated: Category = { ...existing, ...input, id: existing.id };
          const meta = appendHistory(prev, 'category', updated.id, 'update', tr(`အမျိုးအစား "${updated.name}" ပြင်ဆင်ပြီး`, `Updated category "${updated.name}"`), existing, updated);
          historyId = meta.historyId;
          return { ...prev, categories: prev.categories.map((c) => (c.id === updated.id ? updated : c)), history: meta.history, syncQueue: meta.syncQueue };
        }
        const created: Category = { ...input, id: generateId('c') };
        const meta = appendHistory(prev, 'category', created.id, 'create', tr(`အမျိုးအစား "${created.name}" ထည့်သွင်းပြီး`, `Added category "${created.name}"`), null, created);
        historyId = meta.historyId;
        return { ...prev, categories: [...prev.categories, created], history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(input.id ? tr('အမျိုးအစား ပြင်ဆင်ပြီးပါပြီ', 'Category updated') : tr('အမျိုးအစားအသစ် ထည့်သွင်းပြီးပါပြီ', 'Category added'), 'success', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      let historyId = '';
      setData((prev) => {
        const existing = prev.categories.find((c) => c.id === id);
        if (!existing) return prev;
        const meta = appendHistory(prev, 'category', id, 'delete', tr(`အမျိုးအစား "${existing.name}" ဖျက်ပြီး`, `Deleted category "${existing.name}"`), existing, null);
        historyId = meta.historyId;
        return {
          ...prev,
          categories: prev.categories.filter((c) => c.id !== id),
          budgets: prev.budgets.filter((b) => b.categoryId !== id),
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
      showSnackbar(tr('အမျိုးအစား ဖျက်ပြီးပါပြီ', 'Category deleted'), 'default', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const saveTag = useCallback(
    (input: Omit<Tag, 'id'> & { id?: string }): Tag => {
      let saved: Tag = { ...input, id: input.id || generateId('t'), isDemo: false };
      let historyId = '';
      setData((prev) => {
        if (input.id) {
          const existing = prev.tags.find((t) => t.id === input.id);
          if (!existing) return prev;
          saved = { ...existing, ...input, id: existing.id, isDemo: false };
          const meta = appendHistory(prev, 'tag', saved.id, 'update', `Tag "${saved.name}"`, existing, saved);
          historyId = meta.historyId;
          return { ...prev, tags: prev.tags.map((t) => (t.id === saved.id ? saved : t)), history: meta.history, syncQueue: meta.syncQueue };
        }
        const meta = appendHistory(prev, 'tag', saved.id, 'create', `Tag "${saved.name}"`, null, saved);
        historyId = meta.historyId;
        return { ...prev, tags: [...prev.tags, saved], history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(input.id ? tr('Tag ပြင်ဆင်ပြီးပါပြီ', 'Tag updated') : tr('Tag အသစ် ဖန်တီးပြီးပါပြီ', 'Tag created'), 'success', historyId);
      return saved;
    },
    [appendHistory, showSnackbar, tr]
  );

  const deleteTag = useCallback(
    (id: string) => {
      let historyId = '';
      setData((prev) => {
        const existing = prev.tags.find((t) => t.id === id);
        if (!existing) return prev;
        const meta = appendHistory(prev, 'tag', id, 'delete', tr(`ဖျက်ခဲ့သည် · Tag "${existing.name}"`, `Deleted · Tag "${existing.name}"`), existing, null);
        historyId = meta.historyId;
        return {
          ...prev,
          tags: prev.tags.filter((t) => t.id !== id),
          transactions: prev.transactions.map((tx) => ({
            ...tx,
            tagIds: tx.tagIds.filter((tid) => tid !== id),
          })),
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
      showSnackbar(tr('Tag ဖျက်ပြီးပါပြီ', 'Tag deleted'), 'default', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const saveBudget = useCallback(
    (input: Omit<Budget, 'id' | 'updatedAt'> & { id?: string }) => {
      let historyId = '';
      const now = new Date().toISOString();
      setData((prev) => {
        const byCat = prev.budgets.find((b) => b.categoryId === input.categoryId);
        const existing = input.id ? prev.budgets.find((b) => b.id === input.id) : byCat;
        const catName = prev.categories.find((c) => c.id === input.categoryId)?.name || 'Category';
        if (existing) {
          const updated: Budget = { ...existing, ...input, id: existing.id, isDemo: false, updatedAt: now };
          const meta = appendHistory(prev, 'budget', updated.id, 'update', `${catName} Budget`, existing, updated);
          historyId = meta.historyId;
          return { ...prev, budgets: prev.budgets.map((b) => (b.id === updated.id ? updated : b)), history: meta.history, syncQueue: meta.syncQueue };
        }
        const created: Budget = { ...input, id: generateId('b'), isDemo: false, updatedAt: now };
        const meta = appendHistory(prev, 'budget', created.id, 'create', `${catName} Budget`, null, created);
        historyId = meta.historyId;
        return { ...prev, budgets: [...prev.budgets, created], history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(tr('ဘတ်ဂျက် သိမ်းဆည်းပြီးပါပြီ', 'Budget saved'), 'success', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const deleteBudget = useCallback(
    (id: string) => {
      let historyId = '';
      setData((prev) => {
        const existing = prev.budgets.find((b) => b.id === id);
        if (!existing) return prev;
        const meta = appendHistory(prev, 'budget', id, 'delete', tr(`ဖျက်ခဲ့သည် · ဘတ်ဂျက် (${formatKs(existing.monthlyLimit)})`, `Deleted · Budget (${formatMoney(existing.monthlyLimit, 'en')})`), existing, null);
        historyId = meta.historyId;
        return { ...prev, budgets: prev.budgets.filter((b) => b.id !== id), history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(tr('ဘတ်ဂျက် ဖျက်ပြီးပါပြီ', 'Budget deleted'), 'default', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const saveRecurring = useCallback(
    (input: Omit<RecurringRule, 'id' | 'createdAt'> & { id?: string }) => {
      let historyId = '';
      setData((prev) => {
        if (input.id) {
          const existing = prev.recurringRules.find((r) => r.id === input.id);
          if (!existing) return prev;
          const updated: RecurringRule = { ...existing, ...input, id: existing.id, isDemo: false };
          const meta = appendHistory(prev, 'recurring', updated.id, 'update', updated.title, existing, updated);
          historyId = meta.historyId;
          return { ...prev, recurringRules: prev.recurringRules.map((r) => (r.id === updated.id ? updated : r)), history: meta.history, syncQueue: meta.syncQueue };
        }
        const created: RecurringRule = { ...input, id: generateId('r'), isDemo: false, createdAt: new Date().toISOString() };
        const meta = appendHistory(prev, 'recurring', created.id, 'create', created.title, null, created);
        historyId = meta.historyId;
        return { ...prev, recurringRules: [...prev.recurringRules, created], history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(tr('ပုံမှန်စာရင်း သိမ်းဆည်းပြီးပါပြီ', 'Recurring rule saved'), 'success', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const deleteRecurring = useCallback(
    (id: string) => {
      let historyId = '';
      setData((prev) => {
        const existing = prev.recurringRules.find((r) => r.id === id);
        if (!existing) return prev;
        const meta = appendHistory(prev, 'recurring', id, 'delete', tr(`ဖျက်ခဲ့သည် · ${existing.title} (${formatKs(existing.amount)})`, `Deleted · ${existing.title} (${formatMoney(existing.amount, 'en')})`), existing, null);
        historyId = meta.historyId;
        return { ...prev, recurringRules: prev.recurringRules.filter((r) => r.id !== id), history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(tr('ပုံမှန်စာရင်း ဖျက်ပြီးပါပြီ', 'Recurring rule deleted'), 'default', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const postRecurringRule = useCallback(
    (id: string) => {
      let historyId = '';
      let skippedDuplicate = false;
      setData((prev) => {
        const rule = prev.recurringRules.find((r) => r.id === id);
        if (!rule) return prev;
        const occurrenceDate = rule.nextDueDate || todayDateStr();
        const detId = recurringOccurrenceTxId(rule.id, occurrenceDate);
        if (
          (rule.lastPostedDate && rule.lastPostedDate >= occurrenceDate) ||
          hasRecurringOccurrencePosted(prev.transactions, rule.id, occurrenceDate)
        ) {
          skippedDuplicate = true;
          return {
            ...prev,
            recurringRules: prev.recurringRules.map((r) =>
              r.id === id ? { ...r, nextDueDate: advanceRecurringDate(occurrenceDate, r.frequency) } : r
            ),
          };
        }
        const nowIso = new Date().toISOString();
        const tx: Transaction = {
          id: detId,
          type: rule.type,
          amount: rule.amount,
          walletId: rule.walletId,
          toWalletId: rule.toWalletId,
          categoryId: rule.categoryId,
          date: occurrenceDate,
          time: currentTimeStr(),
          note: rule.note ? `${rule.title} · ${rule.note}` : rule.title,
          tagIds: rule.tagIds || [],
          linkedRecurringId: rule.id,
          isDemo: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const updatedRule: RecurringRule = {
          ...rule,
          lastPostedDate: occurrenceDate,
          nextDueDate: advanceRecurringDate(occurrenceDate, rule.frequency),
        };
        const meta = appendHistory(prev, 'transaction', tx.id, 'create', rule.title, null, tx);
        historyId = meta.historyId;
        return {
          ...prev,
          transactions: [tx, ...prev.transactions],
          recurringRules: prev.recurringRules.map((r) => (r.id === id ? updatedRule : r)),
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
      if (skippedDuplicate) {
        showSnackbar(tr('ဤကာလအတွက် ထည့်သွင်းပြီးသား ဖြစ်ပါသည်', 'Already posted for this period'));
      } else {
        showSnackbar(tr('ပုံမှန်စာရင်းကို မှတ်တမ်းတင်ပြီးပါပြီ', 'Recurring rule posted'), 'success', historyId);
      }
    },
    [appendHistory, showSnackbar, tr]
  );

  const saveDebt = useCallback(
    (input: Omit<Debt, 'id' | 'createdAt' | 'updatedAt' | 'paidAmount' | 'payments' | 'settled'> & { id?: string }) => {
      let historyId = '';
      const now = new Date().toISOString();
      setData((prev) => {
        if (input.id) {
          const existing = prev.debts.find((d) => d.id === input.id);
          if (!existing) return prev;
          const updated: Debt = {
            ...existing,
            ...input,
            id: existing.id,
            isDemo: false,
            settled: existing.paidAmount >= input.amount,
            updatedAt: now,
          };
          const meta = appendHistory(prev, 'debt', updated.id, 'update', updated.person, existing, updated);
          historyId = meta.historyId;
          return { ...prev, debts: prev.debts.map((d) => (d.id === updated.id ? updated : d)), history: meta.history, syncQueue: meta.syncQueue };
        }
        const created: Debt = {
          ...input,
          id: generateId('d'),
          paidAmount: 0,
          payments: [],
          settled: false,
          isDemo: false,
          createdAt: now,
          updatedAt: now,
        };
        const meta = appendHistory(prev, 'debt', created.id, 'create', created.person, null, created);
        historyId = meta.historyId;
        return { ...prev, debts: [created, ...prev.debts], history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(tr('အကြွေးစာရင်း သိမ်းဆည်းပြီးပါပြီ', 'Debt saved'), 'success', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const deleteDebt = useCallback(
    (id: string) => {
      let historyId = '';
      setData((prev) => {
        const existing = prev.debts.find((d) => d.id === id);
        if (!existing) return prev;
        const meta = appendHistory(prev, 'debt', id, 'delete', tr(`ဖျက်ခဲ့သည် · ${existing.person} (${formatKs(existing.amount)})`, `Deleted · ${existing.person} (${formatMoney(existing.amount, 'en')})`), existing, null);
        historyId = meta.historyId;
        return { ...prev, debts: prev.debts.filter((d) => d.id !== id), history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(tr('အကြွေးစာရင်း ဖျက်ပြီးပါပြီ', 'Debt deleted'), 'default', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const recordDebtPayment = useCallback(
    (
      debtId: string,
      amount: number,
      walletId?: string,
      note?: string,
      createTx = true,
      opts?: { date?: string; time?: string; categoryId?: string; txNo?: string; source?: Transaction['source'] }
    ) => {
      if (amount <= 0) return;
      const sig = `debt:${debtId}:${Math.round(amount)}:${walletId || ''}:${(note || '').trim()}`;
      const nowMs = Date.now();
      if (lastActionSigRef.current.sig === sig && nowMs - lastActionSigRef.current.at < 1200) {
        return;
      }
      lastActionSigRef.current = { sig, at: nowMs };
      let historyId = '';
      setData((prev) => {
        const existing = prev.debts.find((d) => d.id === debtId);
        if (!existing) return prev;
        const now = new Date().toISOString();
        const paymentId = generateId('dp');
        const payAmount = Math.min(amount, Math.max(0, existing.amount - existing.paidAmount));
        if (payAmount <= 0) return prev;

        const txDate = opts?.date && /^\d{4}-\d{2}-\d{2}$/.test(opts.date) ? opts.date : todayDateStr();
        const txTime = opts?.time && /^\d{2}:\d{2}$/.test(opts.time) ? opts.time : currentTimeStr();

        let newTx: Transaction | null = null;
        if (createTx && walletId) {
          newTx = {
            id: generateId('tx'),
            type: existing.type === 'receivable' ? 'income' : 'expense',
            amount: payAmount,
            walletId,
            categoryId: opts?.categoryId || (existing.type === 'receivable' ? 'c_debt_recv' : 'c_debt_repay'),
            date: txDate,
            time: txTime,
            note: note || `${existing.person} ${existing.type === 'receivable' ? 'received' : 'paid'}`,
            tagIds: [],
            linkedDebtId: debtId,
            txNo: opts?.txNo || undefined,
            source: opts?.source || 'debt',
            createdAt: now,
            updatedAt: now,
          };
        }

        const nextPaid = existing.paidAmount + payAmount;
        const updated: Debt = {
          ...existing,
          paidAmount: nextPaid,
          settled: nextPaid >= existing.amount,
          payments: [
            ...existing.payments,
            {
              id: paymentId,
              amount: payAmount,
              date: txDate,
              walletId,
              note,
              transactionId: newTx?.id,
            },
          ],
          updatedAt: now,
        };

        const meta = appendHistory(
          prev,
          'debt',
          debtId,
          'update',
          `${existing.person} · ${tr(formatKs(payAmount), formatMoney(payAmount, 'en'))}`,
          existing,
          updated
        );
        historyId = meta.historyId;
        return {
          ...prev,
          debts: prev.debts.map((d) => (d.id === debtId ? updated : d)),
          transactions: newTx ? [newTx, ...prev.transactions] : prev.transactions,
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
      showSnackbar(tr('အကြွေးပေးချေမှု မှတ်တမ်းတင်ပြီးပါပြီ', 'Debt payment recorded'), 'success', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const settleDebt = useCallback(
    (debtId: string) => {
      const target = data.debts.find((d) => d.id === debtId);
      if (!target || target.settled) return;
      const remaining = Math.max(0, target.amount - target.paidAmount);
      if (remaining > 0) {
        recordDebtPayment(debtId, remaining, target.walletId, tr('အကြွေးကျေအေးပြီး', 'Settled in full'), Boolean(target.walletId));
      }
    },
    [data.debts, recordDebtPayment, tr]
  );

  const saveGoal = useCallback(
    (input: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt' | 'contributions'> & { id?: string }) => {
      let historyId = '';
      const now = new Date().toISOString();
      setData((prev) => {
        if (input.id) {
          const existing = prev.savingsGoals.find((g) => g.id === input.id);
          if (!existing) return prev;
          const updated: SavingsGoal = { ...existing, ...input, id: existing.id, isDemo: false, updatedAt: now };
          const meta = appendHistory(prev, 'goal', updated.id, 'update', updated.name, existing, updated);
          historyId = meta.historyId;
          return { ...prev, savingsGoals: prev.savingsGoals.map((g) => (g.id === updated.id ? updated : g)), history: meta.history, syncQueue: meta.syncQueue };
        }
        const created: SavingsGoal = { ...input, id: generateId('g'), isDemo: false, contributions: [], createdAt: now, updatedAt: now };
        const meta = appendHistory(prev, 'goal', created.id, 'create', created.name, null, created);
        historyId = meta.historyId;
        return { ...prev, savingsGoals: [created, ...prev.savingsGoals], history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(tr('စုငွေပန်းတိုင် သိမ်းဆည်းပြီးပါပြီ', 'Savings goal saved'), 'success', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const deleteGoal = useCallback(
    (id: string) => {
      let historyId = '';
      setData((prev) => {
        const existing = prev.savingsGoals.find((g) => g.id === id);
        if (!existing) return prev;
        const meta = appendHistory(prev, 'goal', id, 'delete', tr(`ဖျက်ခဲ့သည် · ${existing.name} (${formatKs(existing.targetAmount)})`, `Deleted · ${existing.name} (${formatMoney(existing.targetAmount, 'en')})`), existing, null);
        historyId = meta.historyId;
        return { ...prev, savingsGoals: prev.savingsGoals.filter((g) => g.id !== id), history: meta.history, syncQueue: meta.syncQueue };
      });
      showSnackbar(tr('စုငွေပန်းတိုင် ဖျက်ပြီးပါပြီ', 'Savings goal deleted'), 'default', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  const contributeGoal = useCallback(
    (goalId: string, type: 'deposit' | 'withdraw', amount: number, walletId: string, note?: string) => {
      if (amount <= 0) return;
      const sig = `goal:${goalId}:${type}:${Math.round(amount)}:${walletId}:${(note || '').trim()}`;
      const nowMs = Date.now();
      if (lastActionSigRef.current.sig === sig && nowMs - lastActionSigRef.current.at < 1200) {
        return;
      }
      lastActionSigRef.current = { sig, at: nowMs };
      let historyId = '';
      setData((prev) => {
        const existing = prev.savingsGoals.find((g) => g.id === goalId);
        if (!existing) return prev;
        const actualAmt = type === 'withdraw' ? Math.min(amount, existing.savedAmount) : amount;
        if (actualAmt <= 0) return prev;
        const now = new Date().toISOString();
        const tx: Transaction = {
          id: generateId('tx'),
          type: type === 'deposit' ? 'expense' : 'income',
          amount: actualAmt,
          walletId,
          categoryId: type === 'deposit' ? 'c_other_exp' : 'c_other_inc',
          date: todayDateStr(),
          time: currentTimeStr(),
          note: note || `${existing.name} (${type === 'deposit' ? 'deposit' : 'withdraw'})`,
          tagIds: [],
          linkedGoalId: goalId,
          createdAt: now,
          updatedAt: now,
        };
        const updated: SavingsGoal = {
          ...existing,
          savedAmount: type === 'deposit' ? existing.savedAmount + actualAmt : existing.savedAmount - actualAmt,
          contributions: [
            {
              id: generateId('gc'),
              type,
              amount: actualAmt,
              date: todayDateStr(),
              walletId,
              note,
              transactionId: tx.id,
            },
            ...existing.contributions,
          ],
          updatedAt: now,
        };
        const meta = appendHistory(
          prev,
          'goal',
          goalId,
          'update',
          `${existing.name} · ${tr(formatKs(actualAmt), formatMoney(actualAmt, 'en'))}`,
          existing,
          updated
        );
        historyId = meta.historyId;
        return {
          ...prev,
          savingsGoals: prev.savingsGoals.map((g) => (g.id === goalId ? updated : g)),
          transactions: [tx, ...prev.transactions],
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
      showSnackbar(type === 'deposit' ? tr('စုငွေ ထည့်သွင်းပြီးပါပြီ', 'Deposit recorded') : tr('စုငွေ ထုတ်ယူပြီးပါပြီ', 'Withdrawal recorded'), 'success', historyId);
    },
    [appendHistory, showSnackbar, tr]
  );

  // --- Hidden Notes ---
  const setHiddenNotesSequence = useCallback(
    async (daySequence: number[]) => {
      const seqStr = daySequence.join('-');
      const { salt, hash } = await hashSecret(seqStr);
      setData((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          hiddenNotesSequenceSalt: salt,
          hiddenNotesSequenceHash: hash,
          hiddenNotesSequenceLength: daySequence.length,
        },
      }));
      showSnackbar(tr('သိမ်းဆည်းပြီးပါပြီ', 'Saved'), 'success');
    },
    [showSnackbar, tr]
  );

  const attemptUnlockHiddenNotes = useCallback(
    async (daySequence: number[]): Promise<boolean> => {
      if (isPinLocked) return false;
      const { hiddenNotesSequenceSalt, hiddenNotesSequenceHash } = data.settings;
      if (!hiddenNotesSequenceHash) return false;
      const ok = await verifySecret(daySequence.join('-'), hiddenNotesSequenceSalt, hiddenNotesSequenceHash);
      if (ok) {
        setHiddenNotesUnlocked(true);
        setHiddenNotesLockCountdown(data.settings.hiddenNotesAutoLockSec || 120);
      }
      return ok;
    },
    [data.settings, isPinLocked]
  );

  const lockHiddenNotes = useCallback(() => {
    setHiddenNotesUnlocked(false);
    setHiddenNotesLockCountdown(0);
  }, []);

  const saveHiddenNote = useCallback(
    (date: string, content: string, id?: string, attachments?: HiddenNoteAttachment[]): boolean => {
      if (!hiddenNotesUnlocked) return false;
      const now = new Date().toISOString();
      const nextAttachments = attachments ? attachments : undefined;
      try {
        setData((prev) => {
          if (id) {
            return {
              ...prev,
              hiddenNotes: prev.hiddenNotes.map((n) =>
                n.id === id
                  ? {
                      ...n,
                      date,
                      content,
                      attachments: nextAttachments !== undefined ? nextAttachments : n.attachments,
                      updatedAt: now,
                    }
                  : n
              ),
            };
          }
          const created: HiddenNote = {
            id: generateId('hn'),
            date,
            content,
            attachments: nextAttachments || [],
            createdAt: now,
            updatedAt: now,
          };
          return { ...prev, hiddenNotes: [created, ...prev.hiddenNotes] };
        });
      } catch {
        showSnackbar(
          tr('သိုလှောင်မှု နေရာ ပြည့်နေပါသည်', 'Storage quota exceeded'),
          'error'
        );
        return false;
      }
      setHiddenNotesLockCountdown(data.settings.hiddenNotesAutoLockSec || 120);
      showSnackbar(tr('သိမ်းဆည်းပြီးပါပြီ', 'Saved'), 'success');
      return true;
    },
    [hiddenNotesUnlocked, data.settings.hiddenNotesAutoLockSec, showSnackbar, tr]
  );

  const deleteHiddenNote = useCallback(
    (id: string) => {
      if (!hiddenNotesUnlocked) return;
      setData((prev) => ({
        ...prev,
        hiddenNotes: prev.hiddenNotes.filter((n) => n.id !== id),
      }));
      showSnackbar(tr('ဖျက်ပြီးပါပြီ', 'Deleted'));
    },
    [hiddenNotesUnlocked, showSnackbar, tr]
  );

  // --- PIN Lock ---
  const unlockWithPin = useCallback(
    async (pin: string): Promise<boolean> => {
      if (pinCooldownSec > 0) return false;
      const ok = await verifySecret(pin, data.settings.pinSalt, data.settings.pinHash);
      if (ok) {
        setIsPinLocked(false);
        setPinAttempts(0);
        setPinCooldownSec(0);
        return true;
      }
      const nextAttempts = pinAttempts + 1;
      setPinAttempts(nextAttempts);
      if (nextAttempts >= 3) {
        const delay = nextAttempts === 3 ? 5 : nextAttempts === 4 ? 15 : nextAttempts === 5 ? 30 : 60;
        setPinCooldownSec(delay);
      }
      return false;
    },
    [data.settings.pinSalt, data.settings.pinHash, pinAttempts, pinCooldownSec]
  );

  const setPin = useCallback(
    async (newPin: string, currentPin?: string): Promise<{ ok: boolean; error?: string }> => {
      if (!/^\d{4,6}$/.test(newPin)) {
        return { ok: false, error: tr('PIN သည် ဂဏန်း ၄ လုံးမှ ၆ လုံးအတွင်း ဖြစ်ရပါမည်။', 'PIN must be 4 to 6 digits.') };
      }
      if (data.settings.pinEnabled && data.settings.pinHash) {
        if (!currentPin) return { ok: false, error: tr('လက်ရှိ PIN ကို ထည့်သွင်းပါ။', 'Enter current PIN.') };
        const valid = await verifySecret(currentPin, data.settings.pinSalt, data.settings.pinHash);
        if (!valid) return { ok: false, error: tr('လက်ရှိ PIN မှားယွင်းနေပါသည်။', 'Incorrect current PIN.') };
      }
      const { salt, hash } = await hashSecret(newPin);
      setData((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          pinEnabled: true,
          pinSalt: salt,
          pinHash: hash,
          pinLength: newPin.length,
        },
      }));
      showSnackbar(tr('PIN သော့ခတ်ခြင်း ဖွင့်လှစ်ပြီးပါပြီ', 'PIN lock enabled'), 'success');
      return { ok: true };
    },
    [data.settings, showSnackbar, tr]
  );

  const disablePin = useCallback(
    async (currentPin: string): Promise<{ ok: boolean; error?: string }> => {
      const valid = await verifySecret(currentPin, data.settings.pinSalt, data.settings.pinHash);
      if (!valid) return { ok: false, error: tr('လက်ရှိ PIN မှားယွင်းနေပါသည်။', 'Incorrect current PIN.') };
      setData((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          pinEnabled: false,
          pinSalt: '',
          pinHash: '',
        },
      }));
      setIsPinLocked(false);
      showSnackbar(tr('PIN သော့ခတ်ခြင်း ပိတ်ပြီးပါပြီ', 'PIN lock disabled'));
      return { ok: true };
    },
    [data.settings, showSnackbar, tr]
  );

  const lockAppNow = useCallback(() => {
    if (data.settings.pinEnabled && data.settings.pinHash) {
      setIsPinLocked(true);
      setHiddenNotesUnlocked(false);
      setHiddenNotesLockCountdown(0);
    }
  }, [data.settings.pinEnabled, data.settings.pinHash]);

  // --- Settings ---
  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...partial },
    }));
  }, []);

  // --- Undo ---
  const undoHistoryEntry = useCallback(
    (historyId: string): boolean => {
      let didUndo = false;
      setData((prev) => {
        const entry = prev.history.find((h) => h.id === historyId);
        if (!entry || entry.undone) return prev;

        const next = { ...prev };
        const restoreList = <T extends { id: string }>(list: T[]): T[] => {
          if (entry.action === 'create') {
            return list.filter((i) => i.id !== entry.entityId);
          }
          if (entry.action === 'delete' && entry.before) {
            const restored = entry.before as T;
            return list.some((i) => i.id === restored.id) ? list : [restored, ...list];
          }
          if (entry.action === 'update' && entry.before) {
            const restored = entry.before as T;
            return list.map((i) => (i.id === restored.id ? restored : i));
          }
          return list;
        };

        switch (entry.entityType) {
          case 'wallet':
            next.wallets = restoreList(prev.wallets);
            break;
          case 'transaction':
            if (entry.entityId === 'bulk_tx') {
              if (entry.action === 'create' && Array.isArray(entry.after)) {
                const createdIds = new Set((entry.after as Transaction[]).map((t) => t.id));
                next.transactions = prev.transactions.filter((t) => !createdIds.has(t.id));
              } else if (Array.isArray(entry.before)) {
                const beforeArr = entry.before as Transaction[];
                if (entry.action === 'delete') {
                  const existingIds = new Set(prev.transactions.map((t) => t.id));
                  const toRestore = beforeArr.filter((t) => !existingIds.has(t.id));
                  next.transactions = [...toRestore, ...prev.transactions];
                } else if (entry.action === 'update') {
                  const beforeMap = new Map(beforeArr.map((t) => [t.id, t]));
                  next.transactions = prev.transactions.map((t) => beforeMap.get(t.id) || t);
                }
              }
            } else {
              next.transactions = restoreList(prev.transactions);
              // Atomically re-sync linked debt payment when undoing a transaction delete or create
              if (entry.action === 'delete' && entry.before) {
                const restoredTx = entry.before as Transaction;
                if (restoredTx.linkedDebtId) {
                  next.debts = prev.debts.map((d) => {
                    if (d.id !== restoredTx.linkedDebtId) return d;
                    if ((d.payments || []).some((p) => p.transactionId === restoredTx.id)) return d;
                    const nextPayments = [
                      ...(d.payments || []),
                      {
                        id: generateId('dp'),
                        amount: restoredTx.amount,
                        date: restoredTx.date,
                        walletId: restoredTx.walletId,
                        note: restoredTx.note,
                        transactionId: restoredTx.id,
                      },
                    ];
                    const nextPaid = nextPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
                    return {
                      ...d,
                      paidAmount: nextPaid,
                      settled: nextPaid >= d.amount,
                      payments: nextPayments,
                      updatedAt: new Date().toISOString(),
                    };
                  });
                }
              }
            }
            break;
          case 'category':
            next.categories = restoreList(prev.categories);
            break;
          case 'tag':
            next.tags = restoreList(prev.tags);
            break;
          case 'budget':
            next.budgets = restoreList(prev.budgets);
            break;
          case 'recurring':
            next.recurringRules = restoreList(prev.recurringRules);
            break;
          case 'debt': {
            if (entry.action === 'update' && entry.before && entry.after) {
              const beforeDebt = entry.before as Debt;
              const afterDebt = entry.after as Debt;
              const beforeTxIds = new Set(
                (beforeDebt.payments || []).map((p) => p.transactionId).filter((x): x is string => Boolean(x))
              );
              const addedTxIds = new Set(
                (afterDebt.payments || [])
                  .map((p) => p.transactionId)
                  .filter((x): x is string => Boolean(x))
                  .filter((x) => !beforeTxIds.has(x))
              );
              if (addedTxIds.size > 0) {
                next.transactions = prev.transactions.filter((t) => !addedTxIds.has(t.id));
              }
            }
            next.debts = restoreList(prev.debts);
            break;
          }
          case 'goal': {
            if (entry.action === 'update' && entry.before && entry.after) {
              const beforeGoal = entry.before as SavingsGoal;
              const afterGoal = entry.after as SavingsGoal;
              const beforeTxIds = new Set(
                (beforeGoal.contributions || []).map((c) => c.transactionId).filter((x): x is string => Boolean(x))
              );
              const addedTxIds = new Set(
                (afterGoal.contributions || [])
                  .map((c) => c.transactionId)
                  .filter((x): x is string => Boolean(x))
                  .filter((x) => !beforeTxIds.has(x))
              );
              if (addedTxIds.size > 0) {
                next.transactions = prev.transactions.filter((t) => !addedTxIds.has(t.id));
              }
            }
            next.savingsGoals = restoreList(prev.savingsGoals);
            break;
          }
          case 'settings': {
            if (entry.entityId === 'demo_data' && entry.action === 'delete' && entry.before) {
              const snap = entry.before as DemoSnapshot;
              const addMissing = <T extends { id: string }>(curr: T[], restored: T[]): T[] => {
                const seen = new Set(curr.map((i) => i.id));
                return [...curr, ...restored.filter((i) => !seen.has(i.id))];
              };
              const walletRestoreMap = new Map(snap.walletOpenings.map((w) => [w.id, w]));
              next.wallets = prev.wallets.map((w) => {
                const rw = walletRestoreMap.get(w.id);
                if (rw && w.openingBalance === 0) {
                  return { ...w, openingBalance: rw.openingBalance, demoOpeningApplied: rw.demoOpeningApplied };
                }
                return w;
              });
              next.transactions = addMissing(prev.transactions, snap.transactions);
              next.tags = addMissing(prev.tags, snap.tags);
              next.budgets = addMissing(prev.budgets, snap.budgets);
              next.recurringRules = addMissing(prev.recurringRules, snap.recurringRules);
              next.debts = addMissing(prev.debts, snap.debts);
              next.savingsGoals = addMissing(prev.savingsGoals, snap.savingsGoals);
              next.demoStatus = snap.prevDemoStatus;
              next.demoCleared = snap.prevDemoCleared ?? false;
              next.dismissedDemoIds = snap.prevDismissedDemoIds;
              next.dismissedDemoSignatures = snap.prevDismissedDemoSignatures ?? [];
              break;
            }
            return prev;
          }
          default:
            return prev;
        }

        didUndo = true;
        next.history = prev.history.map((h) => (h.id === historyId ? { ...h, undone: true } : h));
        return next;
      });
      if (didUndo) {
        showSnackbar(tr('ပြောင်းလဲမှုကို ပြန်ဖျက်ပြီးပါပြီ', 'Change undone'), 'success');
      }
      return didUndo;
    },
    [showSnackbar, tr]
  );

  // --- Demo Data Load / Delete (preserves real user data + Undo) ---
  const demoItemCount = useMemo(() => countDemoItems(data).total, [data]);

  const loadDemoData = useCallback(() => {
    let addedCount = 0;
    let alreadyLoaded = false;
    setData((prev) => {
      if (countDemoItems(prev).total > 0) {
        alreadyLoaded = true;
        return prev;
      }
      const { next: merged, addedCount: added } = mergeDemoIntoState(prev);
      addedCount = added;
      if (added === 0) return prev;
      // Ensure demo default wallets (e.g. ငွေသား, Wave) never end negative after demo load
      const mergedBalances = computeWalletBalances(merged.wallets, merged.transactions);
      const safeWallets = merged.wallets.map((w) => {
        if (!w.demoOpeningApplied) return w;
        const bal = mergedBalances[w.id] ?? 0;
        if (bal < 0) {
          const safeBoost = Math.ceil(Math.abs(bal) / 10_000) * 10_000 + 50_000;
          return { ...w, openingBalance: w.openingBalance + safeBoost, demoOpeningApplied: true };
        }
        return w;
      });
      const next: AppDataState = { ...merged, wallets: safeWallets };
      const meta = appendHistory(
        next,
        'settings',
        'demo_load',
        'create',
        tr(`နမူနာဒေတာ ${added} ခု ထည့်သွင်းပြီး`, `Loaded ${added} demo items`),
        null,
        { addedCount: added }
      );
      return {
        ...next,
        history: meta.history,
        syncQueue: meta.syncQueue,
      };
    });
    if (addedCount > 0) {
      showSnackbar(
        tr(`နမူနာဒေတာ ${addedCount} ခု ထည့်သွင်းပြီးပါပြီ`, `Loaded ${addedCount} demo items`),
        'success'
      );
    } else if (alreadyLoaded) {
      showSnackbar(
        tr('နမူနာဒေတာများ ရှိပြီးသားဖြစ်ပါသည်', 'Demo data is already loaded')
      );
    } else {
      showSnackbar(
        tr('နမူနာဒေတာများ ရှိပြီးသားဖြစ်ပါသည်', 'Demo data is already loaded')
      );
    }
  }, [appendHistory, showSnackbar, tr]);

  const deleteDemoData = useCallback(() => {
    let historyId = '';
    let removedCount = 0;
    setData((prev) => {
      const { next, snapshot, removedCount: removed } = stripDemoFromState(prev);
      removedCount = removed;
      if (removed === 0) return prev;
      const meta = appendHistory(
        next,
        'settings',
        'demo_data',
        'delete',
        tr(`နမူနာဒေတာ ${removed} ခု ဖျက်ပြီး (ကိုယ်ပိုင်ဒေတာ မထိပါ)`, `Deleted ${removed} demo items (real data kept)`),
        snapshot,
        null
      );
      historyId = meta.historyId;
      return {
        ...next,
        history: meta.history,
        syncQueue: meta.syncQueue,
      };
    });
    if (removedCount > 0) {
      showSnackbar(
        tr(`နမူနာဒေတာ ${removedCount} ခု ဖျက်ပြီးပါပြီ — ကိုယ်ပိုင်ဒေတာ မထိပါ`, `Deleted ${removedCount} demo items — real data untouched`),
        'default',
        historyId
      );
    } else {
      showSnackbar(
        tr('ဖျက်စရာ နမူနာဒေတာ မတွေ့ရှိပါ', 'No demo data found to remove')
      );
    }
  }, [appendHistory, showSnackbar, tr]);

  // --- Non-destructive Imports ---
  const applyCsvImport = useCallback(
    (summary: ImportSummary) => {
      if (summary.newTransactions.length === 0 && summary.newWallets.length === 0 && summary.newCategories.length === 0) return;
      setData((prev) => {
        const meta = appendHistory(
          prev,
          'transaction',
          'csv_import',
          'import',
          `CSV +${summary.importedCount} (skipped ${summary.skippedCount})`,
          null,
          { imported: summary.importedCount, skipped: summary.skippedCount }
        );
        return {
          ...prev,
          wallets: [...prev.wallets, ...summary.newWallets],
          categories: [...prev.categories, ...summary.newCategories],
          transactions: [...summary.newTransactions, ...prev.transactions],
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
    },
    [appendHistory]
  );

  const applyJsonImport = useCallback(
    (summary: JsonImportSummary) => {
      if (summary.importedCount <= 0) return;
      setData((prev) => {
        const meta = appendHistory(
          prev,
          'settings',
          'json_import',
          'import',
          `JSON +${summary.importedCount} (skipped ${summary.skippedCount})`,
          null,
          { imported: summary.importedCount, skipped: summary.skippedCount }
        );
        return {
          ...prev,
          ...summary.mergedState,
          history: meta.history,
          syncQueue: meta.syncQueue,
        };
      });
    },
    [appendHistory]
  );

  const openSyncConflictSheet = useCallback(() => {
    if (pendingSyncConflict) {
      setSyncConflictSheetOpen(true);
    }
  }, [pendingSyncConflict]);

  const closeSyncConflictSheet = useCallback(() => {
    setSyncConflictSheetOpen(false);
    if (pendingSyncConflict) {
      setSyncStatus('conflict');
      showSnackbar(
        tr(
          'Sync ရပ်ဆိုင်းထားပါသည် — Settings → Sync မှ ရွေးချယ်နိုင်ပါသည်။',
          'Sync paused — reopen choice from Settings → Sync.'
        ),
        'default'
      );
    }
  }, [pendingSyncConflict, showSnackbar, tr]);

  const triggerConflictDialog = useCallback(
    (conflict: PendingSyncConflict, action: 'pull' | 'sync') => {
      lastRemoteRowRef.current = conflict.remoteRow as SupabaseSyncRow | null;
      setPendingSyncConflict(conflict);
      setSyncConflictSheetOpen(true);
      setSyncStatus('conflict');
      const msg = tr(
        'ဒေတာ ကွဲလွဲနေပါသည် — Merge / Cloud / Local တစ်ခု ရွေးချယ်ပါ။',
        'Conflict detected — choose Merge, Use cloud, or Keep this device.'
      );
      setSyncError(msg);
      setSyncDiagnostics((prev) => ({
        ...prev,
        lastAction: action,
        lastEnvelopeVariant: conflict.envelopeVariant,
        lastErrorReason: 'conflict',
        lastErrorMessage: msg,
        parseWarnings: conflict.parseWarnings,
        updatedAt: new Date().toISOString(),
      }));
      showSnackbar(msg, 'default');
    },
    [showSnackbar, tr]
  );

  const pullCloudBackup = useCallback(
    async (
      sessionOverride?: AuthSession,
      triggerOverride?: SyncConflictTrigger
    ): Promise<{ ok: boolean; error?: string; conflictCount?: number; pulledCount?: number }> => {
      const session = sessionOverride || authSession;
      const trigger: SyncConflictTrigger = triggerOverride || 'pull';
      if (!session) {
        const msg = tr('အကောင့်ဝင်ရောက်ထားခြင်း မရှိပါ။', 'Not signed in.');
        setSyncStatus('error');
        setSyncError(msg);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastAction: 'pull',
          lastErrorReason: 'auth',
          lastErrorMessage: msg,
          updatedAt: new Date().toISOString(),
        }));
        return { ok: false, error: msg };
      }
      if (!isOnline) {
        const msg = tr('အင်တာနက် မရှိပါ။', 'You are offline.');
        setSyncStatus('offline');
        setSyncError(msg);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastAction: 'pull',
          lastErrorReason: 'network',
          lastErrorMessage: msg,
          updatedAt: new Date().toISOString(),
        }));
        return { ok: false, error: msg };
      }

      const ov = await runOversightCheck({
        action: 'sync_pull',
        summary: 'Pull finance_web_v1 from Supabase',
      });
      if (!ov.allowed) {
        setSyncStatus('error');
        setSyncError(ov.entry.reason);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastAction: 'pull',
          lastErrorReason: 'oversight',
          lastErrorMessage: ov.entry.reason,
          updatedAt: new Date().toISOString(),
        }));
        showSnackbar(ov.entry.reason, 'error');
        return { ok: false, error: ov.entry.reason };
      }

      if (syncInFlightRef.current) {
        return { ok: false, error: tr('Sync လုပ်ဆောင်နေဆဲ ဖြစ်ပါသည်...', 'Sync already in progress...') };
      }
      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const row = await fetchSupabaseSyncRow(session, (next) => setAuthSession(next));
        lastRemoteRowRef.current = row;
        const plan = evaluateSyncPlan(dataRef.current, row, session.user.id, trigger);

        if (plan.kind === 'not_found') {
          const msg = tr(
            'Cloud တွင် ဤအကောင့်အတွက် finance_web_v1 ဒေတာ မတွေ့သေးပါ။',
            'No finance_web_v1 data found for this account in cloud yet.'
          );
          setSyncStatus('error');
          setSyncError(msg);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastAction: 'pull',
            lastEnvelopeVariant: null,
            lastErrorReason: 'not_found',
            lastErrorMessage: msg,
            parseWarnings: [],
            updatedAt: new Date().toISOString(),
          }));
          showSnackbar(msg, 'error');
          return { ok: false, error: msg };
        }

        if (plan.kind === 'format_error') {
          const msg = tr(
            `Cloud ဒေတာပုံစံ ဖတ်မရပါ: ${plan.error}`,
            `Could not parse cloud format: ${plan.error}`
          );
          setSyncStatus('error');
          setSyncError(msg);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastAction: 'pull',
            lastEnvelopeVariant: 'invalid',
            lastErrorReason: 'format',
            lastErrorMessage: msg,
            parseWarnings: [plan.error, ...plan.warnings].slice(0, 20),
            updatedAt: new Date().toISOString(),
          }));
          showSnackbar(msg, 'error');
          return { ok: false, error: msg };
        }

        if (plan.kind === 'conflict') {
          triggerConflictDialog(plan.conflict, 'pull');
          return { ok: true, conflictCount: 1, pulledCount: 0 };
        }

        if (plan.kind === 'auto_pull') {
          const syncedTime = plan.savedAt || row?.updated_at || new Date().toISOString();
          const envHash = toFinanceWebV1Envelope(plan.cloudState).hash;
          saveSyncMeta(session.user.id, envHash, plan.cloudHash, syncedTime);
          setData((prev) => ({
            ...prev,
            wallets: plan.cloudState.wallets,
            transactions: plan.cloudState.transactions,
            debts: plan.cloudState.debts,
            recurringRules: plan.cloudState.recurringRules,
            categories: plan.cloudState.categories,
            tags: plan.cloudState.tags,
            budgets: plan.cloudState.budgets,
            savingsGoals: plan.cloudState.savingsGoals,
            demoStatus: plan.cloudState.demoStatus,
            demoCleared: plan.cloudState.demoCleared,
            dismissedDemoIds: plan.cloudState.dismissedDemoIds,
            dismissedDemoSignatures: plan.cloudState.dismissedDemoSignatures,
            syncQueue: [],
            settings: {
              ...prev.settings,
              profileName: plan.cloudState.settings.profileName ?? prev.settings.profileName,
              avatarType: plan.cloudState.settings.avatarType ?? prev.settings.avatarType,
              avatarIcon: plan.cloudState.settings.avatarIcon ?? prev.settings.avatarIcon,
              avatarAnimatedId: plan.cloudState.settings.avatarAnimatedId ?? prev.settings.avatarAnimatedId,
              avatarColor: plan.cloudState.settings.avatarColor ?? prev.settings.avatarColor,
              avatarPhotoDataUrl: plan.cloudState.settings.avatarPhotoDataUrl ?? prev.settings.avatarPhotoDataUrl,
              themeId: plan.cloudState.settings.themeId ?? prev.settings.themeId,
              appIconId: plan.cloudState.settings.appIconId ?? prev.settings.appIconId,
              lastSyncedAt: syncedTime,
              syncAccountEmail: session.user.email || prev.settings.syncAccountEmail,
            },
          }));
          setPendingSyncConflict(null);
          setSyncConflictSheetOpen(false);
          setSyncConflicts([]);
          setSyncStatus('synced');
          setSyncError(null);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastAction: 'pull',
            lastPulledCount: plan.pulledCount,
            lastDemoStrippedCount: plan.demoStrippedCount,
            lastEnvelopeVariant: plan.variant,
            lastErrorReason: null,
            lastErrorMessage: null,
            parseWarnings: plan.warnings,
            updatedAt: new Date().toISOString(),
          }));
          const stripNote =
            plan.demoStrippedCount > 0
              ? tr(` (Demo ${plan.demoStrippedCount} ခု ဖယ်ရှားပြီး)`, ` (removed ${plan.demoStrippedCount} demo items)`)
              : '';
          showSnackbar(
            tr(
              `Cloud မှ မှတ်တမ်း ${plan.pulledCount} ခု ဆွဲယူပြီးပါပြီ${stripNote}`,
              `Pulled ${plan.pulledCount} records from cloud${stripNote}`
            ),
            'success'
          );
          return { ok: true, conflictCount: 0, pulledCount: plan.pulledCount };
        }

        if (plan.kind === 'identical') {
          const syncedTime = plan.savedAt || row?.updated_at || new Date().toISOString();
          const envHash = toFinanceWebV1Envelope(plan.localRealState).hash;
          saveSyncMeta(session.user.id, envHash, plan.localHash, syncedTime);
          setData((prev) => ({
            ...prev,
            syncQueue: [],
            settings: {
              ...prev.settings,
              lastSyncedAt: syncedTime,
              syncAccountEmail: session.user.email || prev.settings.syncAccountEmail,
            },
          }));
          setPendingSyncConflict(null);
          setSyncConflictSheetOpen(false);
          setSyncConflicts([]);
          setSyncStatus('synced');
          setSyncError(null);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastAction: 'pull',
            lastPulledCount: 0,
            lastDemoStrippedCount: plan.demoStrippedCount,
            lastEnvelopeVariant: plan.variant,
            lastErrorReason: null,
            lastErrorMessage: null,
            parseWarnings: plan.warnings,
            updatedAt: new Date().toISOString(),
          }));
          showSnackbar(tr('Cloud နှင့် ဒေတာ တူညီနေပြီးသားပါ။', 'Already up to date with cloud.'), 'success');
          return { ok: true, conflictCount: 0, pulledCount: 0 };
        }

        // auto_push (only local changed or cloud empty during pull) or noop
        setPendingSyncConflict(null);
        setSyncConflictSheetOpen(false);
        setSyncConflicts([]);
        setSyncStatus('synced');
        setSyncError(null);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastAction: 'pull',
          lastPulledCount: 0,
          lastDemoStrippedCount: plan.demoStrippedCount,
          lastEnvelopeVariant: plan.variant,
          lastErrorReason: null,
          lastErrorMessage: null,
          parseWarnings: plan.warnings,
          updatedAt: new Date().toISOString(),
        }));
        if (plan.kind === 'auto_push') {
          showSnackbar(
            tr(
              'Cloud တွင် အပြောင်းအလဲမရှိပါ — ဒီဖုန်းမှ ပြင်ထားသည်များကို Sync now ဖြင့် ပို့နိုင်ပါသည်။',
              'Cloud unchanged — tap Sync now to push your local changes.'
            ),
            'default'
          );
        } else {
          showSnackbar(tr('Cloud နှင့် စက်တွင်း နှစ်ခုလုံး ဗလာဖြစ်နေပါသည်။', 'Both local and cloud are empty.'), 'default');
        }
        return { ok: true, conflictCount: 0, pulledCount: 0 };
      } catch (e) {
        const classified = classifySyncError(e, lang);
        setSyncStatus('error');
        setSyncError(classified.message);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastAction: 'pull',
          lastErrorReason: classified.reason,
          lastErrorMessage: classified.message,
          updatedAt: new Date().toISOString(),
        }));
        showSnackbar(classified.message, 'error');
        return { ok: false, error: classified.message };
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [authSession, isOnline, lang, runOversightCheck, showSnackbar, tr, triggerConflictDialog]
  );

  const registerSyncAccount = useCallback(
    async (
      email: string,
      password: string,
      displayName: string
    ): Promise<{ ok: boolean; message?: string; error?: string }> => {
      const res = await supabaseSignAuth(email, password, true);
      if (!res.ok) return { ok: false, error: res.error };
      if (res.session) {
        setAuthSession(res.session);
        updateSettings({
          syncAccountEmail: res.session.user.email || email,
          syncAccountName: displayName || email.split('@')[0],
        });
        setSyncStatus('idle');
        setSyncError(null);
        showSnackbar(tr('Supabase အကောင့် ဖန်တီးပြီးပါပြီ', 'Supabase account created'), 'success');
      }
      return { ok: true, message: res.message };
    },
    [showSnackbar, updateSettings, tr]
  );

  const loginSyncAccount = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await supabaseSignAuth(email, password, false);
      if (!res.ok || !res.session) return { ok: false, error: res.error };
      setAuthSession(res.session);
      updateSettings({
        syncAccountEmail: res.session.user.email || email,
        syncAccountName: dataRef.current.settings.syncAccountName || email.split('@')[0],
      });
      setSyncError(null);
      showSnackbar(tr('Supabase အကောင့် ဝင်ရောက်ပြီးပါပြီ — ဒေတာ စစ်ဆေးနေသည်...', 'Signed in — checking your cloud records...'), 'success');
      if (isOnline) {
        void pullCloudBackup(res.session, 'login');
      }
      return { ok: true };
    },
    [isOnline, pullCloudBackup, showSnackbar, updateSettings, tr]
  );

  const logoutSyncAccount = useCallback(async () => {
    await supabaseLogout(authSession);
    setAuthSession(null);
    lastRemoteRowRef.current = null;
    setSyncConflicts([]);
    setPendingSyncConflict(null);
    setSyncConflictSheetOpen(false);
    setSyncError(null);
    setSyncStatus(isOnline ? 'idle' : 'offline');
    showSnackbar(tr('အကောင့်မှ ထွက်လိုက်ပါပြီ', 'Signed out'));
  }, [authSession, isOnline, showSnackbar, tr]);

  // Auto-pull once on app boot when an active Supabase session is already saved
  useEffect(() => {
    if (autoPulledBootRef.current) return;
    if (!authSession || !isOnline) return;
    autoPulledBootRef.current = true;
    void pullCloudBackup(authSession, 'login');
  }, [authSession, isOnline, pullCloudBackup]);

  // Smart single-copy sync: auto-handles empty/identical/one-side-changed,
  // and ALWAYS asks the user (Merge / Use cloud / Keep this device) on real conflict.
  const syncNow = useCallback(async () => {
    if (!authSession) return;
    if (!isOnline) {
      const msg = tr('အင်တာနက် မရှိပါ။', 'You are offline.');
      setSyncStatus('offline');
      setSyncError(msg);
      setSyncDiagnostics((prev) => ({
        ...prev,
        lastAction: 'sync',
        lastErrorReason: 'network',
        lastErrorMessage: msg,
        updatedAt: new Date().toISOString(),
      }));
      return;
    }

    const ov = await runOversightCheck({
      action: 'sync_push',
      summary: `Sync finance_web_v1 (${dataRef.current.transactions.length} txs, ${dataRef.current.wallets.length} wallets)`,
    });
    if (!ov.allowed) {
      setSyncStatus('error');
      setSyncError(ov.entry.reason);
      setSyncDiagnostics((prev) => ({
        ...prev,
        lastAction: 'sync',
        lastErrorReason: 'oversight',
        lastErrorMessage: ov.entry.reason,
        updatedAt: new Date().toISOString(),
      }));
      showSnackbar(ov.entry.reason, 'error');
      return;
    }

    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const latestRow = await fetchSupabaseSyncRow(authSession, (next) => setAuthSession(next));
      lastRemoteRowRef.current = latestRow;
      const plan = evaluateSyncPlan(dataRef.current, latestRow, authSession.user.id, 'sync');

      if (plan.kind === 'format_error') {
        const msg = tr(
          `Cloud ဒေတာပုံစံ ဖတ်မရပါ (မပို့သေးဘဲ ရပ်ဆိုင်းထားသည်): ${plan.error}`,
          `Could not parse cloud format (stopped before pushing to stay safe): ${plan.error}`
        );
        setSyncStatus('error');
        setSyncError(msg);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastAction: 'sync',
          lastEnvelopeVariant: 'invalid',
          lastErrorReason: 'format',
          lastErrorMessage: msg,
          parseWarnings: [plan.error, ...plan.warnings].slice(0, 20),
          updatedAt: new Date().toISOString(),
        }));
        showSnackbar(msg, 'error');
        return;
      }

      if (plan.kind === 'conflict') {
        triggerConflictDialog(plan.conflict, 'sync');
        return;
      }

      if (plan.kind === 'auto_pull') {
        const syncedTime = plan.savedAt || latestRow?.updated_at || new Date().toISOString();
        const envHash = toFinanceWebV1Envelope(plan.cloudState).hash;
        saveSyncMeta(authSession.user.id, envHash, plan.cloudHash, syncedTime);
        setData((prev) => ({
          ...prev,
          wallets: plan.cloudState.wallets,
          transactions: plan.cloudState.transactions,
          debts: plan.cloudState.debts,
          recurringRules: plan.cloudState.recurringRules,
          categories: plan.cloudState.categories,
          tags: plan.cloudState.tags,
          budgets: plan.cloudState.budgets,
          savingsGoals: plan.cloudState.savingsGoals,
          demoStatus: plan.cloudState.demoStatus,
          demoCleared: plan.cloudState.demoCleared,
          dismissedDemoIds: plan.cloudState.dismissedDemoIds,
          dismissedDemoSignatures: plan.cloudState.dismissedDemoSignatures,
          syncQueue: [],
          settings: {
            ...prev.settings,
            profileName: plan.cloudState.settings.profileName ?? prev.settings.profileName,
            avatarType: plan.cloudState.settings.avatarType ?? prev.settings.avatarType,
            avatarIcon: plan.cloudState.settings.avatarIcon ?? prev.settings.avatarIcon,
            avatarAnimatedId: plan.cloudState.settings.avatarAnimatedId ?? prev.settings.avatarAnimatedId,
            avatarColor: plan.cloudState.settings.avatarColor ?? prev.settings.avatarColor,
            avatarPhotoDataUrl: plan.cloudState.settings.avatarPhotoDataUrl ?? prev.settings.avatarPhotoDataUrl,
            themeId: plan.cloudState.settings.themeId ?? prev.settings.themeId,
            appIconId: plan.cloudState.settings.appIconId ?? prev.settings.appIconId,
            lastSyncedAt: syncedTime,
            syncAccountEmail: authSession.user.email || prev.settings.syncAccountEmail,
          },
        }));
        setPendingSyncConflict(null);
        setSyncConflictSheetOpen(false);
        setSyncConflicts([]);
        setSyncStatus('synced');
        setSyncError(null);
        setSyncDiagnostics({
          lastPulledCount: plan.pulledCount,
          lastPushedCount: 0,
          lastDemoStrippedCount: plan.demoStrippedCount,
          lastAction: 'sync',
          lastEnvelopeVariant: plan.variant,
          lastErrorReason: null,
          lastErrorMessage: null,
          parseWarnings: plan.warnings,
          updatedAt: new Date().toISOString(),
        });
        showSnackbar(
          tr(
            `Sync ပြီးပါပြီ — Cloud မှ ${plan.pulledCount} ခု ဆွဲယူပြီး`,
            `Synced — pulled ${plan.pulledCount} records from cloud`
          ),
          'success'
        );
        return;
      }

      if (plan.kind === 'identical' || plan.kind === 'noop') {
        const syncedTime = plan.savedAt || latestRow?.updated_at || new Date().toISOString();
        if (plan.kind === 'identical') {
          const envHash = toFinanceWebV1Envelope(plan.localRealState).hash;
          saveSyncMeta(authSession.user.id, envHash, plan.localHash, syncedTime);
        }
        setData((prev) => ({
          ...prev,
          syncQueue: [],
          settings: {
            ...prev.settings,
            lastSyncedAt: syncedTime,
            syncAccountEmail: authSession.user.email || prev.settings.syncAccountEmail,
          },
        }));
        setPendingSyncConflict(null);
        setSyncConflictSheetOpen(false);
        setSyncConflicts([]);
        setSyncStatus('synced');
        setSyncError(null);
        setSyncDiagnostics({
          lastPulledCount: 0,
          lastPushedCount: 0,
          lastDemoStrippedCount: plan.demoStrippedCount,
          lastAction: 'sync',
          lastEnvelopeVariant: plan.variant,
          lastErrorReason: null,
          lastErrorMessage: null,
          parseWarnings: plan.warnings,
          updatedAt: new Date().toISOString(),
        });
        showSnackbar(
          tr('Cloud နှင့် ဒေတာ တူညီနေပြီးသားပါ။', 'Already up to date (1 single copy).'),
          'success'
        );
        return;
      }

      // not_found (first push) or auto_push (cloud empty / only local changed)
      const stateToPush = plan.localRealState;
      const result = await pushFinanceWebV1(authSession, (next) => setAuthSession(next), stateToPush, latestRow);
      lastRemoteRowRef.current = result.row;
      saveSyncMeta(authSession.user.id, result.hash, plan.localHash, result.savedAt);

      setData((prev) => ({
        ...prev,
        syncQueue: [],
        settings: {
          ...prev.settings,
          lastSyncedAt: result.savedAt,
          syncAccountEmail: authSession.user.email || prev.settings.syncAccountEmail,
        },
      }));
      setPendingSyncConflict(null);
      setSyncConflictSheetOpen(false);
      setSyncConflicts([]);
      setSyncStatus('synced');
      setSyncError(null);
      setSyncDiagnostics({
        lastPulledCount: 0,
        lastPushedCount: result.pushedCount,
        lastDemoStrippedCount: plan.demoStrippedCount,
        lastAction: 'sync',
        lastEnvelopeVariant: (plan.kind === 'auto_push' ? plan.variant : null) || 'finance_web_v1_v2',
        lastErrorReason: null,
        lastErrorMessage: null,
        parseWarnings: plan.kind === 'auto_push' ? plan.warnings : [],
        updatedAt: new Date().toISOString(),
      });
      showSnackbar(
        tr(
          `Sync ပြီးပါပြီ — Cloud သို့ ${result.pushedCount} ခု ပို့ပြီး`,
          `Synced — pushed ${result.pushedCount} records`
        ),
        'success'
      );
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'SYNC_CONFLICT') {
        try {
          const freshRow = await fetchSupabaseSyncRow(authSession, (next) => setAuthSession(next));
          const freshPlan = evaluateSyncPlan(dataRef.current, freshRow, authSession.user.id, 'push_conflict');
          if (freshPlan.kind === 'conflict') {
            triggerConflictDialog(freshPlan.conflict, 'sync');
            return;
          }
        } catch {
          // fall through to classified error
        }
      }
      const classified = classifySyncError(err, lang);
      setSyncStatus('error');
      setSyncError(classified.message);
      setSyncDiagnostics((prev) => ({
        ...prev,
        lastAction: 'sync',
        lastErrorReason: classified.reason,
        lastErrorMessage: classified.message,
        updatedAt: new Date().toISOString(),
      }));
      showSnackbar(classified.message, 'error');
    } finally {
      syncInFlightRef.current = false;
    }
  }, [authSession, isOnline, lang, runOversightCheck, showSnackbar, tr, triggerConflictDialog]);

  const resolvePendingSyncConflict = useCallback(
    async (choice: SyncResolutionChoice): Promise<{ ok: boolean; error?: string }> => {
      if (!authSession || !pendingSyncConflict) {
        return { ok: false, error: tr('ဖြေရှင်းရန် ပဋိပက္ခ မရှိပါ။', 'No pending conflict.') };
      }
      if (!isOnline) {
        const msg = tr('အင်တာနက် မရှိပါ။', 'You are offline.');
        showSnackbar(msg, 'error');
        return { ok: false, error: msg };
      }
      if (syncConflictBusy || syncInFlightRef.current) {
        return { ok: false, error: tr('လုပ်ဆောင်နေဆဲ ဖြစ်ပါသည်...', 'Already processing...') };
      }

      syncInFlightRef.current = true;
      setSyncConflictBusy(true);
      setSyncStatus('syncing');
      try {
        const currentLocal = dataRef.current;
        const remotePayload = pendingSyncConflict.remotePayload;
        const remoteRow = (pendingSyncConflict.remoteRow || lastRemoteRowRef.current) as SupabaseSyncRow | null;
        const beforeSummary = {
          txCount: pendingSyncConflict.local.txCount,
          cloudTxCount: pendingSyncConflict.cloud.txCount,
          totalBalance: pendingSyncConflict.local.totalBalance,
        };

        let nextState: AppDataState;
        let historySummary: string;
        let addedFromCloud = 0;
        let demoStripped = pendingSyncConflict.demoStrippedCount;

        if (choice === 'merge') {
          const built = buildMergedResolutionState(currentLocal, remotePayload);
          nextState = built.nextState;
          addedFromCloud = built.addedFromCloudCount;
          demoStripped = built.demoStrippedCount;
          historySummary = tr(
            `Sync ပေါင်းစပ်ပြီး (Merge): စာရင်း ${nextState.transactions.length} ခု (Cloud မှ ${addedFromCloud} ခု ထပ်တိုး၊ ထပ်တူ ${built.duplicateSkippedCount} ခု ကျော်ပြီး)`,
            `Sync resolved (Merge): ${nextState.transactions.length} txs (+${addedFromCloud} from cloud, ${built.duplicateSkippedCount} duplicates skipped)`
          );
        } else if (choice === 'cloud') {
          const built = buildCloudReplacedState(currentLocal, remotePayload);
          nextState = built.nextState;
          addedFromCloud = nextState.transactions.length;
          demoStripped = built.demoStrippedCount;
          historySummary = tr(
            `Sync Cloud ကယူပြီး (Use cloud): စာရင်း ${beforeSummary.txCount} → ${nextState.transactions.length} ခု`,
            `Sync resolved (Use cloud): replaced local (${beforeSummary.txCount} txs) with cloud (${nextState.transactions.length} txs)`
          );
        } else {
          // Keep this device -> push clean local real data (all demo variants stripped) over the single finance_web_v1 cloud record
          const strippedLocal = stripDemoFromState(currentLocal);
          nextState = strippedLocal.next;
          demoStripped = strippedLocal.removedCount;
          historySummary = tr(
            `Sync ဒီဖုန်းကဟာ ထားပြီး (Keep device): Cloud (${beforeSummary.cloudTxCount} ခု) → ဒီဖုန်း (${nextState.transactions.length} ခု)`,
            `Sync resolved (Keep this device): replaced cloud (${beforeSummary.cloudTxCount} txs) with local (${nextState.transactions.length} txs)`
          );
        }

        // Write result to the SAME single finance_web_v1 record!
        const pushRes = await pushFinanceWebV1(
          authSession,
          (next) => setAuthSession(next),
          nextState,
          remoteRow
        );
        lastRemoteRowRef.current = pushRes.row;
        const nextContentHash = computeCanonicalContentHash(nextState);
        saveSyncMeta(authSession.user.id, pushRes.hash, nextContentHash, pushRes.savedAt);

        const afterSummary = {
          choice,
          txCount: nextState.transactions.length,
          walletCount: nextState.wallets.length,
          pushedCount: pushRes.pushedCount,
          addedFromCloud,
        };

        setData((prev) => {
          const meta = appendHistory(
            prev,
            'settings',
            'sync_conflict',
            'import',
            historySummary,
            beforeSummary,
            afterSummary
          );
          return {
            ...prev,
            wallets: nextState.wallets,
            transactions: nextState.transactions,
            debts: nextState.debts,
            recurringRules: nextState.recurringRules,
            categories: nextState.categories,
            tags: nextState.tags,
            budgets: nextState.budgets,
            savingsGoals: nextState.savingsGoals,
            demoStatus: nextState.demoStatus,
            demoCleared: nextState.demoCleared,
            dismissedDemoIds: nextState.dismissedDemoIds,
            dismissedDemoSignatures: nextState.dismissedDemoSignatures,
            history: meta.history,
            syncQueue: [],
            settings: {
              ...prev.settings,
              profileName: nextState.settings.profileName ?? prev.settings.profileName,
              avatarType: nextState.settings.avatarType ?? prev.settings.avatarType,
              avatarIcon: nextState.settings.avatarIcon ?? prev.settings.avatarIcon,
              avatarAnimatedId: nextState.settings.avatarAnimatedId ?? prev.settings.avatarAnimatedId,
              avatarColor: nextState.settings.avatarColor ?? prev.settings.avatarColor,
              avatarPhotoDataUrl: nextState.settings.avatarPhotoDataUrl ?? prev.settings.avatarPhotoDataUrl,
              themeId: nextState.settings.themeId ?? prev.settings.themeId,
              appIconId: nextState.settings.appIconId ?? prev.settings.appIconId,
              lastSyncedAt: pushRes.savedAt,
              syncAccountEmail: authSession.user.email || prev.settings.syncAccountEmail,
            },
          };
        });

        setPendingSyncConflict(null);
        setSyncConflictSheetOpen(false);
        setSyncConflicts([]);
        setSyncStatus('synced');
        setSyncError(null);
        setSyncDiagnostics({
          lastPulledCount: choice === 'local' ? 0 : addedFromCloud,
          lastPushedCount: choice === 'cloud' && pushRes.skippedUnchanged ? 0 : pushRes.pushedCount,
          lastDemoStrippedCount: demoStripped,
          lastAction: 'sync',
          lastEnvelopeVariant: pendingSyncConflict.envelopeVariant || 'finance_web_v1_v2',
          lastErrorReason: null,
          lastErrorMessage: null,
          parseWarnings: pendingSyncConflict.parseWarnings,
          updatedAt: new Date().toISOString(),
        });

        const successToast =
          choice === 'merge'
            ? tr(
                `ပေါင်းစပ်ပြီး — စာရင်း ${nextState.transactions.length} ခု (Cloud မှ +${addedFromCloud})`,
                `Merged — ${nextState.transactions.length} txs (+${addedFromCloud} from cloud)`
              )
            : choice === 'cloud'
            ? tr(
                `Cloud ကယူပြီး — စာရင်း ${nextState.transactions.length} ခု`,
                `Replaced with cloud — ${nextState.transactions.length} txs`
              )
            : tr(
                `ဒီဖုန်းကဟာ Cloud သို့ ပို့ပြီး — စာရင်း ${nextState.transactions.length} ခု`,
                `Kept this device — pushed ${nextState.transactions.length} txs`
              );
        showSnackbar(successToast, 'success');
        return { ok: true };
      } catch (err) {
        const classified = classifySyncError(err, lang);
        setSyncStatus(classified.reason === 'conflict' ? 'conflict' : 'error');
        setSyncError(classified.message);
        showSnackbar(classified.message, 'error');
        return { ok: false, error: classified.message };
      } finally {
        setSyncConflictBusy(false);
        syncInFlightRef.current = false;
      }
    },
    [appendHistory, authSession, isOnline, lang, pendingSyncConflict, showSnackbar, syncConflictBusy, tr]
  );

  const resolveSyncConflict = useCallback(
    (conflict: SyncConflict, choice: 'local' | 'remote') => {
      if (choice === 'remote' && conflict.remote) {
        setData((prev) => {
          const item = conflict.remote as Record<string, unknown>;
          const replace = <T extends { id: string }>(arr: T[]) =>
            arr.map((el) => (el.id === conflict.id ? ({ ...el, ...item } as T) : el));
          switch (conflict.collection) {
            case 'wallets':
              return { ...prev, wallets: replace(prev.wallets) };
            case 'transactions':
              return { ...prev, transactions: replace(prev.transactions) };
            case 'debts':
              return { ...prev, debts: replace(prev.debts) };
            case 'recurringRules':
              return { ...prev, recurringRules: replace(prev.recurringRules) };
          }
        });
      }
      setSyncConflicts((prev) => prev.filter((c) => !(c.collection === conflict.collection && c.id === conflict.id)));
      showSnackbar(
        choice === 'remote' ? tr('Cloud ဒေတာကို ရွေးချယ်ပြီးပါပြီ', 'Kept cloud version') : tr('စက်တွင်းဒေတာကို ဆက်လက်ထားရှိပါပြီ', 'Kept local version'),
        'success'
      );
    },
    [showSnackbar, tr]
  );

  // Raw snapshot for server-side exact computation in Nova Finance mode (NEVER includes hiddenNotes, PIN, or API keys!)
  const buildNovaRawSnapshot = useCallback(() => {
    return {
      wallets: data.wallets.map((w) => ({ id: w.id, name: w.name, openingBalance: w.openingBalance })),
      categories: data.categories.map((c) => ({ id: c.id, name: c.name, type: c.type })),
      transactions: data.transactions.map((t) => ({
        id: t.id,
        type: t.type,
        amount: t.amount,
        walletId: t.walletId,
        toWalletId: t.toWalletId,
        categoryId: t.categoryId,
        date: t.date,
        time: t.time,
        note: t.note,
        linkedRecurringId: t.linkedRecurringId,
      })),
      budgets: data.budgets.map((b) => ({
        categoryId: b.categoryId,
        monthlyLimit: b.monthlyLimit,
        carryOverEnabled: b.carryOverEnabled,
      })),
      recurringRules: data.recurringRules.map((r) => ({
        title: r.title,
        type: r.type,
        amount: r.amount,
        frequency: r.frequency,
        nextDueDate: r.nextDueDate,
        active: r.active,
      })),
      debts: data.debts.map((d) => ({
        type: d.type,
        person: d.person,
        amount: d.amount,
        paidAmount: d.paidAmount,
        dueDate: d.dueDate,
        settled: d.settled,
      })),
      savingsGoals: data.savingsGoals.map((g) => ({
        name: g.name,
        targetAmount: g.targetAmount,
        savedAmount: g.savedAmount,
        deadline: g.deadline,
      })),
      salaryDay: data.settings.salaryDay,
      useSalaryPeriod: data.settings.useSalaryPeriod,
    };
  }, [data]);

  const value: FinanceContextValue = {
    data,
    lang,
    isOnline,
    snackbar,
    dismissSnackbar,
    showSnackbar,
    walletBalances,
    totalWalletBalance,
    totalSavings,
    totalReceivable,
    totalPayable,
    netWorth,
    currentPeriod,
    previousPeriod,
    periodAnchor,
    setPeriodAnchor,
    periodIncome,
    periodExpense,
    prevPeriodIncome,
    prevPeriodExpense,
    budgetUsages,
    projectedEndBalance,
    dueRecurringRules,
    saveWallet,
    deleteWallet,
    reconcileWalletBalance,
    saveTransaction,
    saveTransactionsBulk,
    duplicateTransactionToday,
    deleteTransaction,
    bulkDeleteTransactions,
    bulkUpdateTransactions,
    templates: normalizeTemplates(data.templates),
    entryMemory: data.entryMemory ? normalizeEntryMemory(data.entryMemory) : createEmptyEntryMemory(),
    lastTransaction:
      data.transactions.length > 0
        ? [...data.transactions].sort((a, b) =>
            `${b.date} ${b.time} ${b.createdAt}`.localeCompare(`${a.date} ${a.time} ${a.createdAt}`)
          )[0]
        : null,
    saveTemplate,
    deleteTemplate,
    reorderTemplates,
    saveCategory,
    deleteCategory,
    saveTag,
    deleteTag,
    saveBudget,
    deleteBudget,
    saveRecurring,
    deleteRecurring,
    postRecurringRule,
    saveDebt,
    deleteDebt,
    recordDebtPayment,
    settleDebt,
    saveGoal,
    deleteGoal,
    contributeGoal,
    hiddenNotesUnlocked,
    hiddenNotesLockCountdown,
    setHiddenNotesSequence,
    attemptUnlockHiddenNotes,
    lockHiddenNotes,
    saveHiddenNote,
    deleteHiddenNote,
    isPinLocked,
    pinCooldownSec,
    pinAttempts,
    unlockWithPin,
    setPin,
    disablePin,
    lockAppNow,
    runOversightCheck,
    clearOversightLog,
    novaKeys: novaKeyState.keys.map((k) => k.key),
    novaKeyEntries: novaKeyState.keys,
    activeNovaKeyIndex: novaKeyState.activeIndex,
    activeNovaKeyMask: novaKeyState.keys[novaKeyState.activeIndex]
      ? maskApiKey(novaKeyState.keys[novaKeyState.activeIndex].key)
      : null,
    addNovaKey,
    deleteNovaKey,
    setActiveNovaKey,
    resetNovaKeyStatus,
    getActiveNovaKey,
    runWithGeminiKeyRotation,
    updateSettings,
    demoItemCount,
    loadDemoData,
    deleteDemoData,
    undoHistoryEntry,
    applyCsvImport,
    applyJsonImport,
    authSession,
    syncStatus,
    syncError,
    syncDiagnostics,
    syncConflicts,
    pendingSyncConflict,
    syncConflictSheetOpen,
    syncConflictBusy,
    openSyncConflictSheet,
    closeSyncConflictSheet,
    resolvePendingSyncConflict,
    registerSyncAccount,
    loginSyncAccount,
    logoutSyncAccount,
    syncNow,
    pullCloudBackup,
    resolveSyncConflict,
    buildNovaRawSnapshot,
  };

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
