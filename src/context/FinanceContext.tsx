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
  SyncTombstones,
  Tag,
  Transaction,
  TransactionTemplate,
  EntryMemory,
  Wallet,
} from '../types';
import { applyThemeToDocument, normalizeThemeId } from '../utils/themes';
import {
  ackSyncedQueueItems,
  enqueueSyncItem,
  reconcileSyncQueue,
} from '../utils/syncQueueHelpers';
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
import {
  hasAvatarKeys,
  readSavedAvatarFromStorage,
  resolveNewestAvatar,
  saveAvatarToStorage,
} from '../utils/avatarStorage';
import {
  markAiMemoryBackedUp,
  mergeAiMemoryLww,
  patchAiMemory,
  readAiMemoryFromStorage,
  saveAiMemoryToStorage,
  shouldRunHourlyMemoryBackup,
  toCloudAiMemoryPayload,
  upsertMerchantMapping,
  type AiMemoryRecord,
  type CloudAiMemoryPayload,
} from '../utils/aiMemory';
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
import {
  applyAutoLinkedDebtOnTxSave,
  type DebtAutoLinkOptions,
  detachOriginatingLinkedDebt,
  getAutoDebtMode,
} from '../utils/financeHelpers';
import { hashSecret, verifySecret } from '../utils/crypto';
import { ImportSummary, JsonImportSummary } from '../utils/importExport';
import { OversightDecision, OversightRequest, runSecurityOversight } from '../utils/securityOversight';
import {
  buildCloudReplacedState,
  buildDeterministicConflictFallback,
  buildMergedResolutionState,
  canAutoApplyAiDecision,
  canPerformAuthenticatedSync,
  checkAndPullIfChanged,
  classifySyncError,
  computeCanonicalContentHash,
  evaluateSyncPlan,
  fetchSupabaseSyncRow,
  getDeviceId,
  getDeviceName,
  getEnvelopeMeta,
  getSupabaseConfigStatus,
  isLocalMutationId,
  loadSupabaseSession,
  loadSyncMeta,
  makeMutationId,
  mergeTombstones,
  pushFinanceWebV1,
  requestAiConflictDecision,
  SAME_BROWSER_SYNC_CHANNEL,
  saveSyncMeta,
  shouldCheckOnFocus,
  shouldIgnoreRealtimeEvent,
  shouldSkipUnchangedPush,
  SupabaseRealtimeClient,
  supabaseLogout,
  supabaseSignAuth,
  SupabaseSyncRow,
  SYNC_POLL_INTERVAL_MS,
  SYNC_PUSH_DEBOUNCE_MS,
  toFinanceWebV1Envelope,
  tombstoneKey,
  touchSyncMetaCheckedAt,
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
  lastCheckedAt: null,
  mode: 'idle',
  realtimeStatus: 'disconnected',
  lastRevision: 0,
  lastRemoteDeviceId: null,
  onlineDevices: [],
  lastAiDecision: null,
  configMissing: false,
  configMissingDetail: null,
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
  saveTransaction: (
    tx: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    options?: { autoLinkDebt?: DebtAutoLinkOptions }
  ) => Transaction;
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
    opts?: { date?: string; time?: string; categoryId?: string; transactionNo?: string; txNo?: string; source?: Transaction['source'] }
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

  // Unified login-gated AI Memory (ngwe_ai_memory_v1 + hourly online backup)
  aiMemory: AiMemoryRecord;
  aiMemoryActive: boolean;
  aiMemoryBackupBusy: boolean;
  updateAiMemory: (
    patch: Partial<
      Pick<
        AiMemoryRecord,
        'memoryEnabled' | 'novaTone' | 'customInstruction' | 'goals' | 'merchantMappings' | 'notificationRules'
      >
    > | ((prev: AiMemoryRecord) => AiMemoryRecord)
  ) => void;
  saveReceiptMerchantMapping: (merchantName: string, category: string, walletId: string) => void;
  backupAiMemoryNow: (opts?: { silent?: boolean }) => Promise<{ ok: boolean; error?: string }>;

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
  syncNow: (opts?: { silent?: boolean; sessionOverride?: AuthSession }) => Promise<void>;
  pullCloudBackup: (
    sessionOverride?: AuthSession,
    triggerOverride?: SyncConflictTrigger,
    opts?: { silent?: boolean; pushPendingAfter?: boolean }
  ) => Promise<{ ok: boolean; error?: string; conflictCount?: number; pulledCount?: number }>;
  resolveSyncConflict: (conflict: SyncConflict, choice: 'local' | 'remote') => void;
  cleanStalePendingQueue: () => { removedCount: number; keptRealCount: number };
  remoteUpdateNotice: { count: number; at: string; deviceName?: string } | null;
  dismissRemoteUpdateNotice: () => void;

  // Raw finance snapshot for server-side exact computation in Nova Finance mode (NEVER includes hiddenNotes/PIN/keys!)
  buildNovaRawSnapshot: () => Record<string, unknown>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

let bootWalletMergeNotice: { mergedCount: number; movedRecordCount: number } | null = null;

function loadAndMigrateState(): AppDataState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const savedAvatar = readSavedAvatarFromStorage();
    if (!raw) {
      // Fresh install: start completely EMPTY with 4 default wallets at 0 balance + default categories
      const empty = createEmptyState();
      if (savedAvatar) {
        empty.settings = { ...empty.settings, ...savedAvatar };
      }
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

    const baseSettings = {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
      language: parsed.settings?.language === 'en' ? 'en' : 'my',
      themeId: normalizeThemeId(parsed.settings?.themeId),
      oversightMode:
        parsed.settings?.oversightMode === 'monitor' || parsed.settings?.oversightMode === 'off'
          ? parsed.settings.oversightMode
          : 'enforce',
    } as AppSettings;

    // Never let DEFAULT_SETTINGS overwrite an avatar stored in dedicated localStorage
    const mergedAvatar = savedAvatar
      ? resolveNewestAvatar(parsed.settings || {}, savedAvatar).avatar
      : undefined;
    const hydratedSettings: AppSettings = mergedAvatar
      ? { ...baseSettings, ...mergedAvatar }
      : baseSettings;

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
      syncQueue: reconcileSyncQueue({
        syncQueue: Array.isArray(parsed.syncQueue) ? parsed.syncQueue : [],
        wallets: canon.wallets,
        transactions: canon.transactions,
        debts: canon.debts,
        recurringRules: canon.recurringRules,
        budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
        savingsGoals: canon.savingsGoals,
        categories:
          Array.isArray(parsed.categories) && parsed.categories.length > 0
            ? ensureRequiredDefaultCategories(parsed.categories)
            : DEFAULT_CATEGORIES.map((c) => ({ ...c })),
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
        tombstones: parsed.tombstones && typeof parsed.tombstones === 'object' ? parsed.tombstones : {},
      }).queue,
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
      tombstones: parsed.tombstones && typeof parsed.tombstones === 'object' ? parsed.tombstones : {},
      settings: hydratedSettings,
      ...(() => {
        const localMem = readAiMemoryFromStorage();
        const mergedMem = parsed.aiMemory
          ? mergeAiMemoryLww(localMem, parsed.aiMemory).merged
          : localMem;
        return mergedMem.memoryUpdatedAt > 0
          ? { aiMemory: toCloudAiMemoryPayload(mergedMem) }
          : {};
      })(),
    };
  } catch {
    const empty = createEmptyState();
    const savedAvatar = readSavedAvatarFromStorage();
    if (savedAvatar) {
      empty.settings = { ...empty.settings, ...savedAvatar };
    }
    const localMem = readAiMemoryFromStorage();
    if (localMem.memoryUpdatedAt > 0) {
      empty.aiMemory = toCloudAiMemoryPayload(localMem);
    }
    return empty;
  }
}

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<AppDataState>(() => loadAndMigrateState());
  const [periodAnchor, setPeriodAnchor] = useState<Date>(() => new Date());
  // Never trust navigator.onLine (some webviews/browsers falsely report false while network works).
  // Optimistically assume online and only mark offline after an actual fetch/network failure.
  const [isOnline, setIsOnline] = useState<boolean>(true);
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
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncDiagnostics, setSyncDiagnostics] = useState<SyncDiagnostics>(() => loadSyncDiagnostics());
  const [syncConflicts, setSyncConflicts] = useState<SyncConflict[]>([]);
  const [pendingSyncConflict, setPendingSyncConflict] = useState<PendingSyncConflict | null>(null);
  const [syncConflictSheetOpen, setSyncConflictSheetOpen] = useState(false);
  const [syncConflictBusy, setSyncConflictBusy] = useState(false);
  const [remoteUpdateNotice, setRemoteUpdateNotice] = useState<{ count: number; at: string; deviceName?: string } | null>(null);
  const dismissRemoteUpdateNotice = useCallback(() => setRemoteUpdateNotice(null), []);
  const lastRemoteRowRef = useRef<SupabaseSyncRow | null>(null);
  const dataRef = useRef<AppDataState>(data);
  const autoPulledBootRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const isApplyingRemoteRef = useRef(false);
  const realtimeClientRef = useRef<SupabaseRealtimeClient | null>(null);
  const realtimeConnectedRef = useRef(false);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const lastRemoteToastAtRef = useRef(0);
  const lastDebouncedPushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRealtimePullTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pushRetryCountRef = useRef(0);
  const pushRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastNetworkFailureAtRef = useRef(0);
  const lastLightCheckAtRef = useRef<number>((() => {
    const saved = loadSyncMeta()?.lastCheckedAt;
    const ms = saved ? Date.parse(saved) : 0;
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  })());
  const pendingPushAfterFlightRef = useRef(false);
  const syncNowRef = useRef<((opts?: { silent?: boolean; sessionOverride?: AuthSession }) => Promise<void>) | null>(null);
  // Unified AI Memory (lazy synchronous load + isHydrated save guard; never cleared on logout)
  const [aiMemory, setAiMemory] = useState<AiMemoryRecord>(() => readAiMemoryFromStorage());
  const [aiMemoryBackupBusy, setAiMemoryBackupBusy] = useState(false);
  const aiMemoryHydratedRef = useRef(false);
  const aiMemoryRef = useRef<AiMemoryRecord>(aiMemory);
  const aiMemoryActive = Boolean(authSession && aiMemory.memoryEnabled);

  useEffect(() => {
    aiMemoryRef.current = aiMemory;
    if (!aiMemoryHydratedRef.current) {
      aiMemoryHydratedRef.current = true;
      return;
    }
    saveAiMemoryToStorage(aiMemory);
  }, [aiMemory]);

  const applyRemoteAiMemoryIfNewer = useCallback((remoteMem: CloudAiMemoryPayload | undefined) => {
    if (!remoteMem) return;
    setAiMemory((prev) => {
      const { merged, winner } = mergeAiMemoryLww(prev, remoteMem);
      if (winner === 'local') return prev;
      saveAiMemoryToStorage(merged);
      aiMemoryRef.current = merged;
      return merged;
    });
  }, []);

  const markAiMemoryBackedUpState = useCallback((backupMs = Date.now()) => {
    setAiMemory((prev) => {
      if (!prev.memoryDirty && prev.lastMemoryBackupAt >= backupMs) return prev;
      const next = markAiMemoryBackedUp(prev, backupMs);
      saveAiMemoryToStorage(next);
      aiMemoryRef.current = next;
      return next;
    });
  }, []);

  const updateAiMemory = useCallback(
    (
      patchOrUpdater:
        | Partial<
            Pick<
              AiMemoryRecord,
              'memoryEnabled' | 'novaTone' | 'customInstruction' | 'goals' | 'merchantMappings' | 'notificationRules'
            >
          >
        | ((prev: AiMemoryRecord) => AiMemoryRecord)
    ) => {
      setAiMemory((prev) => {
        const next =
          typeof patchOrUpdater === 'function'
            ? patchOrUpdater(prev)
            : patchAiMemory(prev, patchOrUpdater, Date.now());
        if (next === prev) return prev;
        saveAiMemoryToStorage(next);
        aiMemoryRef.current = next;
        const cloudPayload = toCloudAiMemoryPayload(next);
        setData((d) => ({ ...d, aiMemory: cloudPayload }));
        return next;
      });
    },
    []
  );

  const saveReceiptMerchantMapping = useCallback(
    (merchantName: string, category: string, walletId: string) => {
      if (!authSession || !aiMemoryRef.current.memoryEnabled) return;
      updateAiMemory((prev) => upsertMerchantMapping(prev, merchantName, category, walletId, Date.now()));
    },
    [authSession, updateAiMemory]
  );

  const aiDecidingConflictRef = useRef<string | null>(null);
  const recentRequestIdsRef = useRef<Set<string>>(new Set());
  const lastActionSigRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });

  const clearPushRetry = useCallback(() => {
    pushRetryCountRef.current = 0;
    lastNetworkFailureAtRef.current = 0;
    if (pushRetryTimerRef.current) {
      clearTimeout(pushRetryTimerRef.current);
      pushRetryTimerRef.current = null;
    }
  }, []);

  const schedulePushRetry = useCallback((reason: string, sessionOverride?: AuthSession) => {
    const nonRetryable = reason === 'auth' || reason === 'oversight' || reason === 'conflict' || reason === 'format' || reason === 'config';
    if (nonRetryable) return;
    const delays = [2000, 5000, 10000, 20000, 30000];
    const attempt = Math.min(pushRetryCountRef.current, delays.length - 1);
    pushRetryCountRef.current += 1;
    if (pushRetryTimerRef.current) clearTimeout(pushRetryTimerRef.current);
    pushRetryTimerRef.current = setTimeout(() => {
      pushRetryTimerRef.current = null;
      if (!syncInFlightRef.current && dataRef.current.syncQueue.length > 0) {
        void syncNowRef.current?.({ silent: true, sessionOverride });
      }
    }, delays[attempt]);
  }, []);

  useEffect(() => {
    return () => {
      if (pushRetryTimerRef.current) {
        clearTimeout(pushRetryTimerRef.current);
        pushRetryTimerRef.current = null;
      }
    };
  }, []);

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

  // Browser 'online' event is treated only as a helpful hint to reset backoff and retry immediately.
  // We intentionally ignore browser 'offline' events because some browsers falsely report offline while network works.
  useEffect(() => {
    const handleOnline = () => {
      lastNetworkFailureAtRef.current = 0;
      setIsOnline(true);
      setSyncStatus((prev) => (prev === 'offline' ? 'idle' : prev));
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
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
        true,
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
    [data.settings.oversightMode, lang, getActiveNovaKey]
  );

  const clearOversightLog = useCallback(() => {
    setData((prev) => ({ ...prev, oversightLog: [] }));
    showSnackbar(tr('စစ်ဆေးမှု မှတ်တမ်း ရှင်းလင်းပြီးပါပြီ', 'Oversight log cleared'));
  }, [showSnackbar, tr]);

  // Helper to record change history + enqueue offline sync item + tombstones on deletes
  const appendHistory = useCallback(
    (
      prev: AppDataState,
      entityType: HistoryEntityType,
      entityId: string,
      action: HistoryAction,
      summary: string,
      before: unknown | null,
      after: unknown | null
    ): {
      history: HistoryEntry[];
      syncQueue: AppDataState['syncQueue'];
      tombstones: NonNullable<AppDataState['tombstones']>;
      historyId: string;
    } => {
      const now = new Date().toISOString();
      const historyId = generateId('h');
      const mutationId = makeMutationId();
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
        mutationId,
      };
      const nextTombstones = { ...(prev.tombstones || {}) };
      const collMap: Record<string, 'wallets' | 'transactions' | 'debts' | 'recurringRules' | 'budgets' | 'savingsGoals' | 'categories' | 'tags'> = {
        wallet: 'wallets',
        transaction: 'transactions',
        debt: 'debts',
        recurring: 'recurringRules',
        budget: 'budgets',
        goal: 'savingsGoals',
        category: 'categories',
        tag: 'tags',
      };
      const coll = collMap[entityType];
      if (
        coll &&
        entityId &&
        entityId !== 'bulk_tx' &&
        entityId !== 'demo_data' &&
        entityId !== 'demo_load' &&
        entityId !== 'sync_conflict' &&
        entityId !== 'sync_conflict_backup' &&
        entityId !== 'sync_ai_decision' &&
        entityId !== 'csv_import' &&
        entityId !== 'json_import'
      ) {
        if (action === 'delete') {
          nextTombstones[tombstoneKey(coll, entityId)] = {
            deletedAt: now,
            deviceId: getDeviceId(),
          };
        } else if (action === 'create') {
          delete nextTombstones[tombstoneKey(coll, entityId)];
        }
      }
      return {
        history: [entry, ...prev.history].slice(0, 200),
        syncQueue: enqueueSyncItem(prev.syncQueue, queueItem),
        tombstones: nextTombstones,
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
          const nowIso = new Date().toISOString();
          const updated: Wallet = {
            ...existing,
            ...input,
            id: existing.id,
            icon: input.icon && input.icon.trim() ? input.icon.trim() : existing.icon,
            updatedAt: input.updatedAt || nowIso,
            demoOpeningApplied:
              input.openingBalance !== existing.openingBalance ? false : existing.demoOpeningApplied,
          };
          const meta = appendHistory(prev, 'wallet', updated.id, 'update', tr(`ပိုက်ဆံအိတ် "${updated.name}" ပြင်ဆင်ပြီး`, `Updated wallet "${updated.name}"`), existing, updated);
          historyId = meta.historyId;
          return { ...prev, wallets: prev.wallets.map((w) => (w.id === updated.id ? updated : w)), history: meta.history, syncQueue: meta.syncQueue };
        }
        const nowIso = new Date().toISOString();
        const created: Wallet = { ...input, id: generateId('w'), createdAt: nowIso, updatedAt: input.updatedAt || nowIso };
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
        return { ...prev, wallets: prev.wallets.filter((w) => w.id !== id), history: meta.history, syncQueue: meta.syncQueue, tombstones: meta.tombstones };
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
    (
      input: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
      options?: { autoLinkDebt?: DebtAutoLinkOptions }
    ): Transaction => {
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
      const hasTxNoInput = 'transactionNo' in input || 'txNo' in input;
      const cleanTxNo = hasTxNoInput ? (input.transactionNo ?? input.txNo ?? '').trim() : '';
      const txNoFields = hasTxNoInput
        ? { transactionNo: cleanTxNo || undefined, txNo: cleanTxNo || undefined }
        : {};
      let result: Transaction = {
        ...input,
        ...txNoFields,
        id: input.id || generateId('tx'),
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };
      let historyId = '';
      const linkedOutcome: {
        action: 'created' | 'updated' | 'deleted' | 'unlinked' | 'none';
        type: 'receivable' | 'payable' | null;
      } = {
        action: 'none',
        type: null,
      };
      setData((prev) => {
        if (!input.id && input.clientRequestId && prev.transactions.some((t) => t.clientRequestId === input.clientRequestId)) {
          return prev;
        }
        const isEdit = Boolean(input.id);
        const existingTx = isEdit ? prev.transactions.find((t) => t.id === input.id) : undefined;
        if (isEdit && !existingTx) return prev;

        const baseTx: Transaction = existingTx
          ? { ...existingTx, ...input, ...txNoFields, id: existingTx.id, isDemo: false, updatedAt: now }
          : result;

        const catObj = baseTx.categoryId ? prev.categories.find((c) => c.id === baseTx.categoryId) : null;
        const detectedKind = getAutoDebtMode(catObj, baseTx.type);
        const autoRes = applyAutoLinkedDebtOnTxSave({
          debts: prev.debts,
          tx: baseTx,
          isEdit,
          kind: detectedKind,
          autoLink: options?.autoLinkDebt,
          newDebtId: generateId('d'),
          nowIso: now,
        });
        result = autoRes.tx;
        linkedOutcome.action = autoRes.debtAction;
        linkedOutcome.type = autoRes.linkedDebt ? autoRes.linkedDebt.type : detectedKind;

        const label = result.type === 'income' ? tr('ဝင်ငွေ', 'Income') : result.type === 'expense' ? tr('အသုံးစရိတ်', 'Expense') : tr('လွှဲပြောင်းမှု', 'Transfer');
        const meta = appendHistory(
          prev,
          'transaction',
          result.id,
          isEdit ? 'update' : 'create',
          `${label} · ${tr(formatKs(result.amount), formatMoney(result.amount, 'en'))}`,
          existingTx || null,
          result
        );
        historyId = meta.historyId;

        let nextSyncQueue = meta.syncQueue;
        const nextTombstones = { ...(meta.tombstones || {}) };
        if (autoRes.debtAction === 'deleted' && autoRes.removedDebtId) {
          nextTombstones[tombstoneKey('debts', autoRes.removedDebtId)] = {
            deletedAt: now,
            deviceId: getDeviceId(),
          };
          nextSyncQueue = [
            ...nextSyncQueue,
            {
              id: generateId('sq'),
              timestamp: now,
              entityType: 'debt',
              action: 'delete',
              entityId: autoRes.removedDebtId,
            },
          ];
        } else if (autoRes.debtAction !== 'none' && autoRes.linkedDebt) {
          nextSyncQueue = [
            ...nextSyncQueue,
            {
              id: generateId('sq'),
              timestamp: now,
              entityType: 'debt',
              action: autoRes.debtAction === 'created' ? 'create' : 'update',
              entityId: autoRes.linkedDebt.id,
            },
          ];
        }

        return {
          ...prev,
          transactions: isEdit
            ? prev.transactions.map((t) => (t.id === result.id ? result : t))
            : [result, ...prev.transactions],
          debts: autoRes.debts,
          entryMemory: recordTransactionMemory(prev.entryMemory, result, now),
          history: meta.history,
          syncQueue: nextSyncQueue,
          tombstones: nextTombstones,
        };
      });

      if (linkedOutcome.action === 'created' && linkedOutcome.type) {
        const typeMy = linkedOutcome.type === 'receivable' ? 'ရရန်' : 'ပေးရန်';
        const typeEn = linkedOutcome.type === 'receivable' ? 'Receivable' : 'Payable';
        showSnackbar(
          tr(
            `မှတ်တမ်းသိမ်းပြီး — အကြွေးစာရင်း (${typeMy}) ထဲ ထည့်ပြီးပါပြီ`,
            `Saved — added to Debts (${typeEn})`
          ),
          'success',
          historyId
        );
      } else if (linkedOutcome.action === 'updated' && linkedOutcome.type) {
        const typeMy = linkedOutcome.type === 'receivable' ? 'ရရန်' : 'ပေးရန်';
        const typeEn = linkedOutcome.type === 'receivable' ? 'Receivable' : 'Payable';
        showSnackbar(
          tr(
            `မှတ်တမ်းနှင့် အကြွေးစာရင်း (${typeMy}) ကို ပြင်ဆင်ပြီးပါပြီ`,
            `Updated transaction & linked Debt (${typeEn})`
          ),
          'success',
          historyId
        );
      } else if (linkedOutcome.action === 'deleted') {
        showSnackbar(
          tr(
            'မှတ်တမ်းသိမ်းပြီး — ချိတ်ဆက်ထားသော အကြွေးစာရင်းကို ဖျက်ပြီးပါပြီ',
            'Saved — removed linked Debt entry'
          ),
          'success',
          historyId
        );
      } else if (linkedOutcome.action === 'unlinked') {
        showSnackbar(
          tr(
            'မှတ်တမ်းသိမ်းပြီး — ပြန်ဆပ်မှုမှတ်တမ်းရှိသဖြင့် အကြွေးချိတ်ဆက်မှုကိုသာ ဖြုတ်ပြီးပါပြီ',
            'Saved — unlinked Debt (repayment history kept)'
          ),
          'success',
          historyId
        );
      } else {
        showSnackbar(
          input.id ? tr('မှတ်တမ်း ပြင်ဆင်ပြီးပါပြီ', 'Transaction updated') : tr('မှတ်တမ်း ထည့်သွင်းပြီးပါပြီ', 'Transaction added'),
          'success',
          historyId
        );
      }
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
        // Atomically rollback any linked debt payment OR safely detach originating linked debt
        const delNow = new Date().toISOString();
        const removedDebtIds: string[] = [];
        let nextDebts = prev.debts;
        const originatingDebt = prev.debts.find((d) => d.linkedTxId === id);
        if (originatingDebt) {
          const detached = detachOriginatingLinkedDebt(nextDebts, originatingDebt, delNow);
          nextDebts = detached.debts;
          if (detached.removedDebtId) removedDebtIds.push(detached.removedDebtId);
        }
        if (existing.linkedDebtId && !removedDebtIds.includes(existing.linkedDebtId)) {
          nextDebts = nextDebts.map((d) => {
            if (d.id !== existing.linkedDebtId) return d;
            const remainingPayments = (d.payments || []).filter((p) => p.transactionId !== id);
            if (remainingPayments.length === (d.payments || []).length) return d;
            const nextPaid = remainingPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
            return {
              ...d,
              paidAmount: nextPaid,
              settled: nextPaid >= d.amount,
              payments: remainingPayments,
              updatedAt: delNow,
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
        const nextTombstones = { ...(meta.tombstones || {}) };
        const selfDev = getDeviceId();
        for (const dId of removedDebtIds) {
          nextTombstones[tombstoneKey('debts', dId)] = { deletedAt: delNow, deviceId: selfDev };
        }
        return {
          ...prev,
          debts: nextDebts,
          transactions: prev.transactions.filter((t) => t.id !== id),
          history: meta.history,
          syncQueue: meta.syncQueue,
          tombstones: nextTombstones,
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
        const delNow = new Date().toISOString();
        const removedDebtIds: string[] = [];
        const nextDebts: Debt[] = [];
        for (const d of prev.debts) {
          const origPayments = d.payments || [];
          const remainingPayments = origPayments.filter((p) => !p.transactionId || !idSet.has(p.transactionId));
          const paymentsChanged = remainingPayments.length !== origPayments.length;
          const nextPaid = paymentsChanged
            ? remainingPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
            : Math.max(0, Number(d.paidAmount) || 0);

          if (d.linkedTxId && idSet.has(d.linkedTxId)) {
            if (remainingPayments.length === 0 && nextPaid === 0) {
              removedDebtIds.push(d.id);
              continue;
            }
            nextDebts.push({
              ...d,
              linkedTxId: undefined,
              paidAmount: nextPaid,
              settled: nextPaid >= d.amount && d.amount > 0,
              payments: remainingPayments,
              updatedAt: delNow,
            });
            continue;
          }

          if (paymentsChanged) {
            nextDebts.push({
              ...d,
              paidAmount: nextPaid,
              settled: nextPaid >= d.amount,
              payments: remainingPayments,
              updatedAt: delNow,
            });
          } else {
            nextDebts.push(d);
          }
        }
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
        const bulkTombstones = { ...(meta.tombstones || {}) };
        const selfDev = getDeviceId();
        for (const t of affected) {
          bulkTombstones[tombstoneKey('transactions', t.id)] = { deletedAt: delNow, deviceId: selfDev };
        }
        for (const dId of removedDebtIds) {
          bulkTombstones[tombstoneKey('debts', dId)] = { deletedAt: delNow, deviceId: selfDev };
        }
        return {
          ...prev,
          debts: nextDebts,
          transactions: prev.transactions.filter((t) => !idSet.has(t.id)),
          history: meta.history,
          syncQueue: meta.syncQueue,
          tombstones: bulkTombstones,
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
          tombstones: meta.tombstones,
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
          tombstones: meta.tombstones,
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
        return { ...prev, budgets: prev.budgets.filter((b) => b.id !== id), history: meta.history, syncQueue: meta.syncQueue, tombstones: meta.tombstones };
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
        return { ...prev, recurringRules: prev.recurringRules.filter((r) => r.id !== id), history: meta.history, syncQueue: meta.syncQueue, tombstones: meta.tombstones };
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
        return { ...prev, debts: prev.debts.filter((d) => d.id !== id), history: meta.history, syncQueue: meta.syncQueue, tombstones: meta.tombstones };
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
      opts?: { date?: string; time?: string; categoryId?: string; transactionNo?: string; txNo?: string; source?: Transaction['source'] }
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
            transactionNo: (opts?.transactionNo ?? opts?.txNo ?? '').trim() || undefined,
            txNo: (opts?.transactionNo ?? opts?.txNo ?? '').trim() || undefined,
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
        return { ...prev, savingsGoals: prev.savingsGoals.filter((g) => g.id !== id), history: meta.history, syncQueue: meta.syncQueue, tombstones: meta.tombstones };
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
    const touchesAvatar = hasAvatarKeys(partial as Record<string, unknown>);
    const nextAvatarPatch = touchesAvatar
      ? saveAvatarToStorage(
          {
            ...('avatarType' in partial ? { avatarType: partial.avatarType } : {}),
            ...('avatarIcon' in partial ? { avatarIcon: partial.avatarIcon } : {}),
            ...('avatarAnimatedId' in partial ? { avatarAnimatedId: partial.avatarAnimatedId } : {}),
            ...('avatarColor' in partial ? { avatarColor: partial.avatarColor } : {}),
            ...('avatarPhotoDataUrl' in partial ? { avatarPhotoDataUrl: partial.avatarPhotoDataUrl } : {}),
            ...('avatarUpdatedAt' in partial ? { avatarUpdatedAt: partial.avatarUpdatedAt } : {}),
          },
          { preserveTimestamp: Boolean(partial.avatarUpdatedAt) }
        )
      : null;

    setData((prev) => {
      const syncedKeys: (keyof AppSettings)[] = [
        'profileName',
        'avatarType',
        'avatarIcon',
        'avatarAnimatedId',
        'avatarColor',
        'avatarPhotoDataUrl',
        'avatarUpdatedAt',
        'themeId',
        'appIconId',
      ];
      const touchesSynced = syncedKeys.some((k) => k in partial);
      const nextQueue = touchesSynced
        ? enqueueSyncItem(prev.syncQueue, {
            id: generateId('sq'),
            timestamp: new Date().toISOString(),
            entityType: 'settings' as HistoryEntityType,
            action: 'update' as HistoryAction,
            entityId: 'profile_settings',
            mutationId: makeMutationId(),
          })
        : prev.syncQueue;
      return {
        ...prev,
        syncQueue: nextQueue,
        settings: {
          ...prev.settings,
          ...partial,
          ...(nextAvatarPatch ? { avatarUpdatedAt: nextAvatarPatch.avatarUpdatedAt } : {}),
        },
      };
    });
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
            if (entry.entityId === 'sync_conflict_backup' && entry.before && typeof entry.before === 'object') {
              const snapWrap = entry.before as { kind?: string; stateSnapshot?: Partial<AppDataState> };
              const snap = snapWrap.stateSnapshot;
              if (snapWrap.kind === 'sync_backup' && snap) {
                const nowIso = new Date().toISOString();
                if (Array.isArray(snap.wallets)) next.wallets = snap.wallets;
                if (Array.isArray(snap.transactions)) {
                  next.transactions = snap.transactions.map((t) => ({ ...t, updatedAt: nowIso }));
                }
                if (Array.isArray(snap.debts)) next.debts = snap.debts;
                if (Array.isArray(snap.recurringRules)) next.recurringRules = snap.recurringRules;
                if (Array.isArray(snap.categories)) next.categories = snap.categories;
                if (Array.isArray(snap.tags)) next.tags = snap.tags;
                if (Array.isArray(snap.budgets)) next.budgets = snap.budgets;
                if (Array.isArray(snap.savingsGoals)) next.savingsGoals = snap.savingsGoals;
                next.tombstones = snap.tombstones || {};
                next.syncQueue = enqueueSyncItem(prev.syncQueue, {
                  id: generateId('sq'),
                  timestamp: nowIso,
                  entityType: 'settings',
                  action: 'import',
                  entityId: 'sync_backup_restore',
                  mutationId: makeMutationId(),
                });
                break;
              }
            }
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

        // Clear tombstone if restoring a deleted item so sync does not re-delete it
        if (entry.action === 'delete') {
          const nextTombs = { ...(prev.tombstones || {}) };
          const cmap: Record<string, 'wallets' | 'transactions' | 'debts' | 'recurringRules' | 'budgets' | 'savingsGoals' | 'categories' | 'tags'> = {
            wallet: 'wallets',
            transaction: 'transactions',
            debt: 'debts',
            recurring: 'recurringRules',
            budget: 'budgets',
            goal: 'savingsGoals',
            category: 'categories',
            tag: 'tags',
          };
          const c = cmap[entry.entityType];
          if (c && entry.entityId === 'bulk_tx' && Array.isArray(entry.before)) {
            for (const t of entry.before as Transaction[]) {
              delete nextTombs[tombstoneKey('transactions', t.id)];
            }
          } else if (c && entry.entityId) {
            delete nextTombs[tombstoneKey(c, entry.entityId)];
          }
          next.tombstones = nextTombs;
        }

        didUndo = true;
        next.history = prev.history.map((h) => (h.id === historyId ? { ...h, undone: true } : h));
        next.syncQueue = enqueueSyncItem(prev.syncQueue, {
          id: generateId('sq'),
          timestamp: new Date().toISOString(),
          entityType: entry.entityType,
          action: 'update',
          entityId: entry.entityId,
          mutationId: makeMutationId(),
        });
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

  const notifyRemoteBroadcast = useCallback((info: { rev?: number; mutationId?: string; hash?: string }) => {
    const devId = getDeviceId();
    const devName = getDeviceName(devId);
    try {
      realtimeClientRef.current?.broadcastSyncUpdated({
        rev: info.rev ?? 0,
        mutationId: info.mutationId ?? '',
        hash: info.hash,
      });
    } catch {
      // ignore broadcast errors
    }
    try {
      broadcastChannelRef.current?.postMessage({
        type: 'ngwe_sync_updated',
        deviceId: devId,
        deviceName: devName,
        rev: info.rev,
        hash: info.hash,
        mutationId: info.mutationId,
        at: Date.now(),
      });
    } catch {
      // ignore channel errors
    }
  }, []);

  const idleLiveStatus = useCallback((): SyncStatus => {
    if (realtimeConnectedRef.current) return 'live';
    if (authSession) return 'polling';
    return 'synced';
  }, [authSession]);

  const applyConflictChoiceInternal = useCallback(
    async (
      conflict: PendingSyncConflict,
      choice: SyncResolutionChoice,
      opts?: { autoAppliedByAi?: boolean }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!authSession) {
        return { ok: false, error: tr('ဖြေရှင်းရန် အကောင့်မဝင်ရသေးပါ။', 'Not signed in.') };
      }

      const currentLocal = dataRef.current;
      const remotePayload = conflict.remotePayload;
      const remoteRow = (conflict.remoteRow || lastRemoteRowRef.current) as SupabaseSyncRow | null;
      const beforeSummary = {
        txCount: conflict.local.txCount,
        cloudTxCount: conflict.cloud.txCount,
        totalBalance: conflict.local.totalBalance,
      };

      const isDestructive = choice === 'cloud' || choice === 'local';
      let losingBackupSnapshot: Record<string, unknown> | null = null;
      if (isDestructive) {
        const losingState =
          choice === 'cloud'
            ? currentLocal
            : buildCloudReplacedState(currentLocal, remotePayload).nextState;
        losingBackupSnapshot = {
          kind: 'sync_backup',
          losingSide: choice === 'cloud' ? 'local' : 'cloud',
          capturedAt: new Date().toISOString(),
          stateSnapshot: {
            wallets: losingState.wallets,
            transactions: losingState.transactions,
            debts: losingState.debts,
            recurringRules: losingState.recurringRules,
            categories: losingState.categories,
            tags: losingState.tags,
            budgets: losingState.budgets,
            savingsGoals: losingState.savingsGoals,
            tombstones: losingState.tombstones || {},
          },
        };
      }

      let nextState: AppDataState;
      let historySummary: string;
      let addedFromCloud = 0;
      let demoStripped = conflict.demoStrippedCount;

      if (choice === 'merge') {
        const built = buildMergedResolutionState(currentLocal, remotePayload);
        nextState = built.nextState;
        addedFromCloud = built.addedFromCloudCount;
        demoStripped = built.demoStrippedCount;
        historySummary = tr(
          `${opts?.autoAppliedByAi ? 'AI အလိုအလျောက် ' : ''}Sync ပေါင်းစပ်ပြီး (Merge): စာရင်း ${nextState.transactions.length} ခု (Cloud မှ +${addedFromCloud}၊ ထပ်တူ ${built.duplicateSkippedCount} ကျော်ပြီး)`,
          `${opts?.autoAppliedByAi ? 'AI auto-' : ''}Sync resolved (Merge): ${nextState.transactions.length} txs (+${addedFromCloud} from cloud, ${built.duplicateSkippedCount} dup skipped)`
        );
      } else if (choice === 'cloud') {
        const built = buildCloudReplacedState(currentLocal, remotePayload);
        nextState = built.nextState;
        addedFromCloud = nextState.transactions.length;
        demoStripped = built.demoStrippedCount;
        historySummary = tr(
          `${opts?.autoAppliedByAi ? 'AI အလိုအလျောက် ' : ''}Sync Cloud ကယူပြီး: စာရင်း ${beforeSummary.txCount} → ${nextState.transactions.length} ခု`,
          `${opts?.autoAppliedByAi ? 'AI auto-' : ''}Sync resolved (Use cloud): replaced local (${beforeSummary.txCount} txs) with cloud (${nextState.transactions.length} txs)`
        );
      } else {
        const strippedLocal = stripDemoFromState(currentLocal);
        nextState = {
          ...strippedLocal.next,
          tombstones: mergeTombstones(
            currentLocal.tombstones,
            remotePayload.tombstones as SyncTombstones | undefined
          ),
        };
        demoStripped = strippedLocal.removedCount;
        historySummary = tr(
          `${opts?.autoAppliedByAi ? 'AI အလိုအလျောက် ' : ''}Sync ဒီဖုန်းကဟာ ထားပြီး: Cloud (${beforeSummary.cloudTxCount} ခု) → ဒီဖုန်း (${nextState.transactions.length} ခု)`,
          `${opts?.autoAppliedByAi ? 'AI auto-' : ''}Sync resolved (Keep this device): replaced cloud (${beforeSummary.cloudTxCount} txs) with local (${nextState.transactions.length} txs)`
        );
      }

      const conflictSnapshotQueueIds = new Set(dataRef.current.syncQueue.map((q) => q.id));
      const pushRes = await pushFinanceWebV1(
        authSession,
        (next) => setAuthSession(next),
        nextState,
        remoteRow,
        { expectedRev: conflict.remoteRev }
      );
      lastRemoteRowRef.current = pushRes.row;
      const nextContentHash = computeCanonicalContentHash(nextState);
      saveSyncMeta(authSession.user.id, pushRes.hash, nextContentHash, pushRes.savedAt, pushRes.rev);

      const afterSummary = {
        choice,
        autoAppliedByAi: Boolean(opts?.autoAppliedByAi),
        txCount: nextState.transactions.length,
        walletCount: nextState.wallets.length,
        pushedCount: pushRes.pushedCount,
        addedFromCloud,
        rev: pushRes.rev,
      };

      isApplyingRemoteRef.current = true;
      setData((prev) => {
        let hist = prev.history;
        if (losingBackupSnapshot) {
          const bk = appendHistory(
            prev,
            'settings',
            'sync_conflict_backup',
            'delete',
            tr(
              `Sync မဖျက်မီ Backup (${choice === 'cloud' ? 'ဒီဖုန်း' : 'Cloud'} ဒေတာ)`,
              `Pre-sync backup (${choice === 'cloud' ? 'local' : 'cloud'} snapshot)`
            ),
            losingBackupSnapshot,
            null
          );
          hist = bk.history;
        }
        const meta = appendHistory(
          { ...prev, history: hist },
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
          tombstones: nextState.tombstones || {},
          demoStatus: nextState.demoStatus,
          demoCleared: nextState.demoCleared,
          dismissedDemoIds: nextState.dismissedDemoIds,
          dismissedDemoSignatures: nextState.dismissedDemoSignatures,
          history: meta.history,
          syncQueue: ackSyncedQueueItems(prev.syncQueue, conflictSnapshotQueueIds),
          settings: (() => {
            const avatarResolved = resolveNewestAvatar(prev.settings, nextState.settings);
            if (avatarResolved.winner === 'remote') {
              saveAvatarToStorage(avatarResolved.avatar, { preserveTimestamp: true });
            }
            return {
              ...prev.settings,
              profileName: nextState.settings.profileName ?? prev.settings.profileName,
              ...avatarResolved.avatar,
              themeId: nextState.settings.themeId ?? prev.settings.themeId,
              appIconId: nextState.settings.appIconId ?? prev.settings.appIconId,
              lastSyncedAt: pushRes.savedAt,
              syncAccountEmail: authSession.user.email || prev.settings.syncAccountEmail,
            };
          })(),
        };
      });
      window.setTimeout(() => {
        isApplyingRemoteRef.current = false;
      }, 250);

      setPendingSyncConflict(null);
      setSyncConflictSheetOpen(false);
      setSyncConflicts([]);
      setSyncStatus(idleLiveStatus());
      setSyncError(null);
      setSyncDiagnostics((prev) => ({
        ...prev,
        lastPulledCount: choice === 'local' ? 0 : addedFromCloud,
        lastPushedCount: choice === 'cloud' && pushRes.skippedUnchanged ? 0 : pushRes.pushedCount,
        lastDemoStrippedCount: demoStripped,
        lastAction: 'sync',
        lastEnvelopeVariant: conflict.envelopeVariant || 'finance_web_v1_v2',
        lastErrorReason: null,
        lastErrorMessage: null,
        parseWarnings: conflict.parseWarnings,
        lastRevision: pushRes.rev,
        updatedAt: new Date().toISOString(),
      }));

      notifyRemoteBroadcast({ rev: pushRes.rev, mutationId: pushRes.mutationId, hash: pushRes.hash });

      const successToast =
        choice === 'merge'
          ? tr(
              `${opts?.autoAppliedByAi ? 'AI ပေါင်းစပ်ပြီး' : 'ပေါင်းစပ်ပြီး'} — စာရင်း ${nextState.transactions.length} ခု (Cloud မှ +${addedFromCloud})`,
              `${opts?.autoAppliedByAi ? 'AI merged' : 'Merged'} — ${nextState.transactions.length} txs (+${addedFromCloud})`
            )
          : choice === 'cloud'
          ? tr(
              `${opts?.autoAppliedByAi ? 'AI ' : ''}Cloud ကယူပြီး — စာရင်း ${nextState.transactions.length} ခု (Undo Backup သိမ်းပြီး)`,
              `${opts?.autoAppliedByAi ? 'AI ' : ''}Replaced with cloud — ${nextState.transactions.length} txs (backup saved)`
            )
          : tr(
              `${opts?.autoAppliedByAi ? 'AI ' : ''}ဒီဖုန်းကဟာ ထားပြီး — စာရင်း ${nextState.transactions.length} ခု (Undo Backup သိမ်းပြီး)`,
              `${opts?.autoAppliedByAi ? 'AI ' : ''}Kept this device — pushed ${nextState.transactions.length} txs (backup saved)`
            );
      showSnackbar(successToast, 'success');
      return { ok: true };
    },
    [appendHistory, authSession, idleLiveStatus, notifyRemoteBroadcast, showSnackbar, tr]
  );

  const triggerConflictDialog = useCallback(
    (conflict: PendingSyncConflict, action: 'pull' | 'sync' | 'realtime' | 'poll') => {
      lastRemoteRowRef.current = conflict.remoteRow as SupabaseSyncRow | null;
      const conflictKey = `${conflict.localRev ?? 0}:${conflict.remoteRev ?? 0}:${conflict.local.txCount}:${conflict.cloud.txCount}`;
      const withDeciding: PendingSyncConflict = {
        ...conflict,
        aiStatus: conflict.conflictSummary ? 'deciding' : 'idle',
        aiDecision: null,
      };
      setPendingSyncConflict(withDeciding);
      setSyncConflictSheetOpen(true);
      setSyncStatus('conflict');
      const msg = tr(
        'ဒေတာ ကွဲလွဲနေပါသည် — AI ဆုံးဖြတ်နေပါသည်…',
        'Conflict detected — AI deciding…'
      );
      setSyncError(msg);
      setSyncDiagnostics((prev) => ({
        ...prev,
        lastAction: action,
        lastEnvelopeVariant: conflict.envelopeVariant,
        lastErrorReason: 'conflict',
        lastErrorMessage: msg,
        parseWarnings: conflict.parseWarnings,
        lastRevision: conflict.remoteRev ?? prev.lastRevision,
        lastRemoteDeviceId: conflict.remoteDeviceId ?? prev.lastRemoteDeviceId,
        updatedAt: new Date().toISOString(),
      }));

      // Kick off privacy-safe AI conflict decision (with key rotation & 10s timeout fallback)
      const summary = conflict.conflictSummary;
      if (!summary || aiDecidingConflictRef.current === conflictKey) return;
      aiDecidingConflictRef.current = conflictKey;

      void (async () => {
        let decision;
        try {
          if (novaKeyState.keys.length > 0) {
            const rot = await runWithGeminiKeyRotation((customApiKey, meta) =>
              requestAiConflictDecision({
                summary,
                language: lang,
                customApiKey,
                keyMask: meta.mask,
                timeoutMs: 10000,
              })
            );
            decision = rot.result;
          } else {
            decision = await requestAiConflictDecision({
              summary,
              language: lang,
              timeoutMs: 10000,
            });
          }
        } catch (err) {
          const note = err instanceof Error ? err.message : 'AI_FAILED';
          decision = buildDeterministicConflictFallback(summary, note);
        } finally {
          aiDecidingConflictRef.current = null;
        }

        // Persist AI decision in diagnostics & Change History
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastAiDecision: decision,
          updatedAt: new Date().toISOString(),
        }));
        setData((prev) => {
          const meta = appendHistory(
            prev,
            'settings',
            'sync_ai_decision',
            'update',
            tr(
              `AI Sync ဆုံးဖြတ်ချက်: ${decision.decision} (${Math.round(decision.confidence * 100)}% · ${decision.source})`,
              `AI sync decision: ${decision.decision} (${Math.round(decision.confidence * 100)}% · ${decision.source})`
            ),
            null,
            {
              decision: decision.decision,
              confidence: decision.confidence,
              source: decision.source,
              reason_my: decision.reason_my,
              reason_en: decision.reason_en,
            }
          );
          return { ...prev, history: meta.history };
        });

        const shouldAuto = canAutoApplyAiDecision(decision, summary);
        if (shouldAuto) {
          const mappedChoice: SyncResolutionChoice =
            decision.decision === 'use_cloud'
              ? 'cloud'
              : decision.decision === 'keep_device'
              ? 'local'
              : 'merge';
          try {
            await applyConflictChoiceInternal(
              { ...conflict, aiStatus: decision.source === 'ai' ? 'done' : 'fallback', aiDecision: decision },
              mappedChoice,
              { autoAppliedByAi: true }
            );
            return;
          } catch {
            // Fall through to dialog if auto-apply push fails
          }
        }

        setPendingSyncConflict((curr) =>
          curr ? { ...curr, aiStatus: decision.source === 'ai' ? 'done' : 'fallback', aiDecision: decision } : curr
        );
        const promptMsg =
          lang === 'en'
            ? `Conflict — AI suggests ${decision.decision} (${Math.round(decision.confidence * 100)}%). Please confirm.`
            : `ဒေတာ ကွဲလွဲနေပါသည် — AI အကြံပြု: ${decision.decision} (${Math.round(decision.confidence * 100)}%)`;
        setSyncError(promptMsg);
      })();
    },
    [appendHistory, applyConflictChoiceInternal, lang, novaKeyState.keys.length, runWithGeminiKeyRotation, tr]
  );

  const pullCloudBackup = useCallback(
    async (
      sessionOverride?: AuthSession,
      triggerOverride?: SyncConflictTrigger,
      opts?: { silent?: boolean; pushPendingAfter?: boolean; lightCheckFirst?: boolean; forceFull?: boolean }
    ): Promise<{ ok: boolean; error?: string; conflictCount?: number; pulledCount?: number }> => {
      const silent = Boolean(opts?.silent);
      const pushPendingAfter = Boolean(opts?.pushPendingAfter);
      const lightCheckFirst = opts?.forceFull ? false : opts?.lightCheckFirst !== false;
      const session = sessionOverride || authSession;
      const trigger: SyncConflictTrigger = triggerOverride || 'pull';
      const actionTag: SyncDiagnostics['lastAction'] =
        trigger === 'realtime' ? 'realtime' : trigger === 'poll' ? 'poll' : 'pull';

      const cfg = getSupabaseConfigStatus();
      if (!cfg.configured) {
        const msg = tr(
          'Supabase env (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) မပြည့်စုံပါ။',
          'Missing Supabase env (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).'
        );
        setSyncStatus('error');
        setSyncError(msg);
        setSyncDiagnostics((prev) => ({
          ...prev,
          configMissing: true,
          configMissingDetail: msg,
          lastAction: actionTag,
          lastErrorReason: 'config',
          lastErrorMessage: msg,
          updatedAt: new Date().toISOString(),
        }));
        return { ok: false, error: msg };
      }

      if (!canPerformAuthenticatedSync(session)) {
        if (silent) return { ok: false };
        const msg = tr(
          'အကောင့်ဝင်ရောက်ထားခြင်း မရှိပါ — ပြောင်းလဲမှုများကို ဤစက်ထဲတွင်သာ သိမ်းဆည်းထားပါမည်။',
          'Not signed in — changes are saved locally only.'
        );
        setSyncStatus('idle');
        setSyncError(msg);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastAction: actionTag,
          lastErrorReason: 'auth',
          lastErrorMessage: msg,
          updatedAt: new Date().toISOString(),
        }));
        return { ok: false, error: msg };
      }

      if (!silent) {
        const ov = await runOversightCheck({
          action: 'sync_pull',
          summary: 'Pull finance_web_v1 from Supabase',
        });
        if (!ov.allowed) {
          setSyncStatus('error');
          setSyncError(ov.entry.reason);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastAction: actionTag,
            lastErrorReason: 'oversight',
            lastErrorMessage: ov.entry.reason,
            updatedAt: new Date().toISOString(),
          }));
          showSnackbar(ov.entry.reason, 'error');
          return { ok: false, error: ov.entry.reason };
        }
      }

      if (syncInFlightRef.current) {
        return { ok: false, error: tr('Sync လုပ်ဆောင်နေဆဲ ဖြစ်ပါသည်...', 'Sync already in progress...') };
      }
      syncInFlightRef.current = true;
      if (!silent) {
        setSyncStatus('syncing');
        setSyncError(null);
      }
      try {
        let row: SupabaseSyncRow | null = null;
        if (lightCheckFirst) {
          const checkRes = await checkAndPullIfChanged({
            session,
            onSessionUpdate: (next) => setAuthSession(next),
            baseline: loadSyncMeta(session.user.id),
          });
          const checkedAtIso = new Date().toISOString();
          lastLightCheckAtRef.current = Date.now();
          lastNetworkFailureAtRef.current = 0;
          setIsOnline(true);
          touchSyncMetaCheckedAt(session.user.id, checkedAtIso);

          if (checkRes.action === 'unchanged') {
            setSyncStatus(idleLiveStatus());
            setSyncError(null);
            setSyncDiagnostics((prev) => ({
              ...prev,
              lastAction: actionTag,
              lastPulledCount: 0,
              lastErrorReason: null,
              lastErrorMessage: null,
              lastRevision: checkRes.meta.rev ?? prev.lastRevision,
              lastCheckedAt: checkedAtIso,
              updatedAt: checkedAtIso,
            }));
            if (!silent) {
              showSnackbar(
                tr('Cloud တွင် အပြောင်းအလဲ မရှိသေးပါ။', 'No changes in cloud (light check only).'),
                'success'
              );
            }
            return { ok: true, conflictCount: 0, pulledCount: 0 };
          }
          if (checkRes.action === 'not_found') {
            row = null;
          } else {
            row = checkRes.row;
          }
        } else {
          row = await fetchSupabaseSyncRow(session, (next) => setAuthSession(next));
          const checkedAtIso = new Date().toISOString();
          lastLightCheckAtRef.current = Date.now();
          touchSyncMetaCheckedAt(session.user.id, checkedAtIso);
        }
        lastNetworkFailureAtRef.current = 0;
        setIsOnline(true);
        const remoteMeta = getEnvelopeMeta(row);
        lastRemoteRowRef.current = row;
        const snapshotQueueIds = new Set(dataRef.current.syncQueue.map((q) => q.id));
        const plan = evaluateSyncPlan(dataRef.current, row, session.user.id, trigger);

        if (plan.kind === 'not_found') {
          if (pushPendingAfter && plan.localHasReal) {
            const result = await pushFinanceWebV1(
              session,
              (next) => setAuthSession(next),
              plan.localRealState,
              row,
              { expectedRev: remoteMeta.rev }
            );
            lastRemoteRowRef.current = result.row;
            saveSyncMeta(session.user.id, result.hash, plan.localHash, result.savedAt, result.rev);
            markAiMemoryBackedUpState(Date.now());
            setData((prev) => ({
              ...prev,
              syncQueue: ackSyncedQueueItems(prev.syncQueue, snapshotQueueIds),
              settings: {
                ...prev.settings,
                lastSyncedAt: result.savedAt,
                syncAccountEmail: session.user.email || prev.settings.syncAccountEmail,
              },
            }));
            setPendingSyncConflict(null);
            setSyncConflictSheetOpen(false);
            setSyncConflicts([]);
            clearPushRetry();
            setSyncStatus(idleLiveStatus());
            setSyncError(null);
            setSyncDiagnostics((prev) => ({
              ...prev,
              lastAction: 'sync',
              lastPulledCount: 0,
              lastPushedCount: result.pushedCount,
              lastDemoStrippedCount: plan.demoStrippedCount,
              lastEnvelopeVariant: 'finance_web_v1_v2',
              lastErrorReason: null,
              lastErrorMessage: null,
              parseWarnings: [],
              lastRevision: result.rev,
              updatedAt: new Date().toISOString(),
            }));
            notifyRemoteBroadcast({ rev: result.rev, mutationId: result.mutationId, hash: result.hash });
            if (!silent) {
              showSnackbar(
                tr(
                  `Sync ပြီးပါပြီ — Cloud သို့ မှတ်တမ်း ${result.pushedCount} ခု ပို့ပြီး`,
                  `Synced — pushed ${result.pushedCount} records to cloud`
                ),
                'success'
              );
            }
            return { ok: true, conflictCount: 0, pulledCount: 0 };
          }
          if (pushPendingAfter || silent) {
            if (pushPendingAfter && dataRef.current.syncQueue.length > 0) {
              setData((prev) => ({ ...prev, syncQueue: reconcileSyncQueue(prev).queue }));
            }
            setSyncStatus(idleLiveStatus());
            setSyncError(null);
            return { ok: true, conflictCount: 0, pulledCount: 0 };
          }
          const msg = tr(
            'Cloud တွင် ဤအကောင့်အတွက် finance_web_v1 ဒေတာ မတွေ့သေးပါ။',
            'No finance_web_v1 data found for this account in cloud yet.'
          );
          setSyncStatus('error');
          setSyncError(msg);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastAction: actionTag,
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
            lastAction: actionTag,
            lastEnvelopeVariant: 'invalid',
            lastErrorReason: 'format',
            lastErrorMessage: msg,
            parseWarnings: [plan.error, ...plan.warnings].slice(0, 20),
            updatedAt: new Date().toISOString(),
          }));
          if (!silent) showSnackbar(msg, 'error');
          return { ok: false, error: msg };
        }

        if (plan.kind === 'conflict') {
          triggerConflictDialog(plan.conflict, actionTag);
          return { ok: true, conflictCount: 1, pulledCount: 0 };
        }

        if (plan.kind === 'auto_pull') {
          const syncedTime = plan.savedAt || row?.updated_at || new Date().toISOString();
          const envHash = toFinanceWebV1Envelope(plan.cloudState).hash;
          saveSyncMeta(session.user.id, envHash, plan.cloudHash, syncedTime, remoteMeta.rev);
          isApplyingRemoteRef.current = true;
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
            tombstones: mergeTombstones(prev.tombstones, plan.cloudState.tombstones),
            demoStatus: plan.cloudState.demoStatus,
            demoCleared: plan.cloudState.demoCleared,
            dismissedDemoIds: plan.cloudState.dismissedDemoIds,
            dismissedDemoSignatures: plan.cloudState.dismissedDemoSignatures,
            syncQueue: ackSyncedQueueItems(prev.syncQueue, snapshotQueueIds),
            settings: (() => {
              const avatarResolved = resolveNewestAvatar(prev.settings, plan.cloudState.settings);
              if (avatarResolved.winner === 'remote') {
                saveAvatarToStorage(avatarResolved.avatar, { preserveTimestamp: true });
              }
              return {
                ...prev.settings,
                profileName: plan.cloudState.settings.profileName ?? prev.settings.profileName,
                ...avatarResolved.avatar,
                themeId: plan.cloudState.settings.themeId ?? prev.settings.themeId,
                appIconId: plan.cloudState.settings.appIconId ?? prev.settings.appIconId,
                lastSyncedAt: syncedTime,
                syncAccountEmail: session.user.email || prev.settings.syncAccountEmail,
              };
            })(),
            ...(plan.cloudState.aiMemory ? { aiMemory: plan.cloudState.aiMemory } : {}),
          }));
          applyRemoteAiMemoryIfNewer(plan.cloudState.aiMemory);
          window.setTimeout(() => {
            isApplyingRemoteRef.current = false;
          }, 250);

          setPendingSyncConflict(null);
          setSyncConflictSheetOpen(false);
          setSyncConflicts([]);
          clearPushRetry();
          setSyncStatus(idleLiveStatus());
          setSyncError(null);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastAction: actionTag,
            lastPulledCount: plan.pulledCount,
            lastDemoStrippedCount: plan.demoStrippedCount,
            lastEnvelopeVariant: plan.variant,
            lastErrorReason: null,
            lastErrorMessage: null,
            parseWarnings: plan.warnings,
            lastRevision: remoteMeta.rev || prev.lastRevision,
            lastRemoteDeviceId: remoteMeta.deviceId || prev.lastRemoteDeviceId,
            updatedAt: new Date().toISOString(),
          }));

          setRemoteUpdateNotice((prev) => ({
            count: (prev?.count || 0) + 1,
            at: syncedTime,
            deviceName: remoteMeta.deviceId ? getDeviceName(remoteMeta.deviceId) : undefined,
          }));

          if (silent) {
            const nowMs = Date.now();
            if (nowMs - lastRemoteToastAtRef.current > 4000) {
              lastRemoteToastAtRef.current = nowMs;
              showSnackbar(
                tr('အခြားစက်မှ update ရရှိသည်', 'Updated from another device'),
                'success'
              );
            }
          } else {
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
          }
          return { ok: true, conflictCount: 0, pulledCount: plan.pulledCount };
        }

        if (plan.kind === 'identical') {
          const syncedTime = plan.savedAt || row?.updated_at || new Date().toISOString();
          const envHash = toFinanceWebV1Envelope(plan.localRealState).hash;
          saveSyncMeta(session.user.id, envHash, plan.localHash, syncedTime, remoteMeta.rev);
          if (!silent || dataRef.current.syncQueue.length > 0) {
            setData((prev) => ({
              ...prev,
              syncQueue: ackSyncedQueueItems(prev.syncQueue, snapshotQueueIds),
              settings: {
                ...prev.settings,
                lastSyncedAt: syncedTime,
                syncAccountEmail: session.user.email || prev.settings.syncAccountEmail,
              },
            }));
          }
          setPendingSyncConflict(null);
          setSyncConflictSheetOpen(false);
          setSyncConflicts([]);
          clearPushRetry();
          setSyncStatus(idleLiveStatus());
          setSyncError(null);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastAction: actionTag,
            lastPulledCount: 0,
            lastDemoStrippedCount: plan.demoStrippedCount,
            lastEnvelopeVariant: plan.variant,
            lastErrorReason: null,
            lastErrorMessage: null,
            parseWarnings: plan.warnings,
            lastRevision: remoteMeta.rev || prev.lastRevision,
            updatedAt: new Date().toISOString(),
          }));
          if (!silent) {
            showSnackbar(tr('Cloud နှင့် ဒေတာ တူညီနေပြီးသားပါ။', 'Already up to date with cloud.'), 'success');
          }
          return { ok: true, conflictCount: 0, pulledCount: 0 };
        }

        if (plan.kind === 'auto_push' && pushPendingAfter) {
          const result = await pushFinanceWebV1(
            session,
            (next) => setAuthSession(next),
            plan.localRealState,
            row,
            { expectedRev: remoteMeta.rev }
          );
          lastRemoteRowRef.current = result.row;
          saveSyncMeta(session.user.id, result.hash, plan.localHash, result.savedAt, result.rev);
          markAiMemoryBackedUpState(Date.now());
          setData((prev) => ({
            ...prev,
            syncQueue: ackSyncedQueueItems(prev.syncQueue, snapshotQueueIds),
            settings: {
              ...prev.settings,
              lastSyncedAt: result.savedAt,
              syncAccountEmail: session.user.email || prev.settings.syncAccountEmail,
            },
          }));
          setPendingSyncConflict(null);
          setSyncConflictSheetOpen(false);
          setSyncConflicts([]);
          clearPushRetry();
          setSyncStatus(idleLiveStatus());
          setSyncError(null);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastAction: 'sync',
            lastPulledCount: 0,
            lastPushedCount: result.pushedCount,
            lastDemoStrippedCount: plan.demoStrippedCount,
            lastEnvelopeVariant: plan.variant || 'finance_web_v1_v2',
            lastErrorReason: null,
            lastErrorMessage: null,
            parseWarnings: plan.warnings,
            lastRevision: result.rev,
            updatedAt: new Date().toISOString(),
          }));
          notifyRemoteBroadcast({ rev: result.rev, mutationId: result.mutationId });
          if (!silent && !result.skippedUnchanged) {
            showSnackbar(
              tr(
                `Sync ပြီးပါပြီ — Cloud သို့ မှတ်တမ်း ${result.pushedCount} ခု ပို့ပြီး`,
                `Synced — pushed ${result.pushedCount} records to cloud`
              ),
              'success'
            );
          }
          return { ok: true, conflictCount: 0, pulledCount: 0 };
        }

        setPendingSyncConflict(null);
        setSyncConflictSheetOpen(false);
        setSyncConflicts([]);
        clearPushRetry();
        setSyncStatus(idleLiveStatus());
        setSyncError(null);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastAction: actionTag,
          lastPulledCount: 0,
          lastDemoStrippedCount: plan.demoStrippedCount,
          lastEnvelopeVariant: plan.variant,
          lastErrorReason: null,
          lastErrorMessage: null,
          parseWarnings: plan.warnings,
          lastRevision: remoteMeta.rev || prev.lastRevision,
          updatedAt: new Date().toISOString(),
        }));
        if (!silent) {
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
        }
        return { ok: true, conflictCount: 0, pulledCount: 0 };
      } catch (e) {
        const classified = classifySyncError(e, lang);
        if (classified.reason === 'network') {
          lastNetworkFailureAtRef.current = Date.now();
          setIsOnline(false);
        }
        setSyncStatus('error');
        setSyncError(classified.message);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastAction: actionTag,
          lastErrorReason: classified.reason,
          lastErrorMessage: classified.message,
          updatedAt: new Date().toISOString(),
        }));
        if (pushPendingAfter && dataRef.current.syncQueue.length > 0) {
          schedulePushRetry(classified.reason, session);
        }
        if (!silent) showSnackbar(classified.message, 'error');
        return { ok: false, error: classified.message };
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [authSession, clearPushRetry, idleLiveStatus, lang, notifyRemoteBroadcast, runOversightCheck, schedulePushRetry, showSnackbar, tr, triggerConflictDialog]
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
        void pullCloudBackup(res.session, 'login', { pushPendingAfter: true });
      }
      return { ok: true, message: res.message };
    },
    [pullCloudBackup, showSnackbar, updateSettings, tr]
  );

  const loginSyncAccount = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await supabaseSignAuth(email, password, false);
      if (!res.ok || !res.session) return { ok: false, error: res.error };
      setAuthSession(res.session);
      setIsOnline(true);
      lastNetworkFailureAtRef.current = 0;
      updateSettings({
        syncAccountEmail: res.session.user.email || email,
        syncAccountName: dataRef.current.settings.syncAccountName || email.split('@')[0],
      });
      setSyncError(null);
      showSnackbar(tr('Supabase အကောင့် ဝင်ရောက်ပြီးပါပြီ — ဒေတာ စစ်ဆေးနေသည်...', 'Signed in — checking your cloud records...'), 'success');
      void pullCloudBackup(res.session, 'login', { pushPendingAfter: true });
      return { ok: true };
    },
    [pullCloudBackup, showSnackbar, updateSettings, tr]
  );

  const logoutSyncAccount = useCallback(async () => {
    clearPushRetry();
    realtimeClientRef.current?.disconnect();
    realtimeClientRef.current = null;
    realtimeConnectedRef.current = false;
    await supabaseLogout(authSession);
    setAuthSession(null);
    lastRemoteRowRef.current = null;
    setSyncConflicts([]);
    setPendingSyncConflict(null);
    setSyncConflictSheetOpen(false);
    setSyncError(null);
    setSyncStatus('idle');
    setSyncDiagnostics((prev) => ({
      ...prev,
      mode: 'idle',
      realtimeStatus: 'disconnected',
      onlineDevices: [],
    }));
    showSnackbar(tr('အကောင့်မှ ထွက်လိုက်ပါပြီ', 'Signed out'));
  }, [authSession, clearPushRetry, showSnackbar, tr]);

  // Check Supabase config status on mount
  useEffect(() => {
    const cfg = getSupabaseConfigStatus();
    if (!cfg.configured) {
      setSyncDiagnostics((prev) => ({
        ...prev,
        configMissing: true,
        configMissingDetail: `Missing: ${cfg.missingKeys.join(', ')}`,
      }));
    } else if (syncDiagnostics.configMissing) {
      setSyncDiagnostics((prev) => ({
        ...prev,
        configMissing: false,
        configMissingDetail: null,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-pull (and push any pending local edits) once on app boot when an active Supabase session is already saved
  // Regardless of navigator.onLine — always attempt real network sync.
  useEffect(() => {
    if (autoPulledBootRef.current) return;
    if (!authSession) return;
    autoPulledBootRef.current = true;
    void pullCloudBackup(authSession, 'login', { pushPendingAfter: true });
  }, [authSession, pullCloudBackup]);

  // Smart single-copy sync: CAS expectedRev check, auto-handles empty/identical/one-side-changed,
  // invokes AI conflict decision on real conflict, and broadcasts live updates to other devices/tabs.
  const syncNow = useCallback(async (opts?: { silent?: boolean; sessionOverride?: AuthSession }) => {
    const silent = Boolean(opts?.silent);
    const activeSession = opts?.sessionOverride || authSession;
    if (!canPerformAuthenticatedSync(activeSession)) {
      if (!silent) {
        const msg = tr(
          'Supabase မချိတ်ဆက်ရသေးပါ (သို့) အကောင့်မဝင်ထားသေးပါ — ပြောင်းလဲမှုများကို ဤစက်ထဲတွင်သာ သိမ်းထားပါသည်။',
          'Supabase is not configured or signed in — changes remain queued locally.'
        );
        setSyncStatus('idle');
        setSyncError(msg);
        showSnackbar(msg, 'default');
      }
      return;
    }
    if (!silent) clearPushRetry();

    if (!silent) {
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
    }

    if (syncInFlightRef.current) {
      if (dataRef.current.syncQueue.length > 0) {
        pendingPushAfterFlightRef.current = true;
      }
      return;
    }
    syncInFlightRef.current = true;
    const snapshotQueueIds = new Set(dataRef.current.syncQueue.map((q) => q.id));
    if (!silent) {
      setSyncStatus('syncing');
      setSyncError(null);
    }
    try {
      const localBaseline = loadSyncMeta(activeSession.user.id);
      const localCleanState = stripDemoFromState(dataRef.current).next;
      const localContentHash = computeCanonicalContentHash(localCleanState);

      // Skip push entirely when canonical content hash matches the last successfully pushed hash
      let latestRow: SupabaseSyncRow | null = null;
      let rowResolved = false;
      if (
        !pendingSyncConflict &&
        localBaseline?.contentHash &&
        shouldSkipUnchangedPush(localContentHash, localBaseline.contentHash)
      ) {
        if (dataRef.current.syncQueue.length > 0) {
          const checkedAtIso = new Date().toISOString();
          setData((prev) => ({
            ...prev,
            syncQueue: ackSyncedQueueItems(prev.syncQueue, snapshotQueueIds),
          }));
          touchSyncMetaCheckedAt(activeSession.user.id, checkedAtIso);
          setSyncStatus(idleLiveStatus());
          setSyncError(null);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastPushedCount: 0,
            lastAction: 'sync',
            lastCheckedAt: checkedAtIso,
            updatedAt: checkedAtIso,
          }));
          if (!silent) {
            showSnackbar(
              tr('ပြောင်းလဲမှု အသစ်မရှိသဖြင့် Push ကျော်လိုက်ပါသည်။', 'No content changes — skipped redundant push.'),
              'success'
            );
          }
          return;
        }

        // Manual Sync with no pending local changes: light check first, only pull if remote changed
        const checkRes = await checkAndPullIfChanged({
          session: activeSession,
          onSessionUpdate: (next) => setAuthSession(next),
          baseline: localBaseline,
        });
        const checkedAtIso = new Date().toISOString();
        lastLightCheckAtRef.current = Date.now();
        touchSyncMetaCheckedAt(activeSession.user.id, checkedAtIso);
        if (checkRes.action === 'unchanged') {
          setSyncStatus(idleLiveStatus());
          setSyncError(null);
          setSyncDiagnostics((prev) => ({
            ...prev,
            lastPulledCount: 0,
            lastPushedCount: 0,
            lastAction: 'sync',
            lastErrorReason: null,
            lastErrorMessage: null,
            lastRevision: checkRes.meta.rev ?? prev.lastRevision,
            lastCheckedAt: checkedAtIso,
            updatedAt: checkedAtIso,
          }));
          if (!silent) {
            showSnackbar(
              tr('Cloud နှင့် ဒေတာ တူညီနေပြီးသားပါ။', 'Already up to date (light check only).'),
              'success'
            );
          }
          return;
        }
        latestRow = checkRes.action === 'pulled' ? checkRes.row : null;
        rowResolved = true;
      }

      if (!rowResolved) {
        latestRow = await fetchSupabaseSyncRow(activeSession, (next) => setAuthSession(next));
        const checkedAtIso = new Date().toISOString();
        lastLightCheckAtRef.current = Date.now();
        touchSyncMetaCheckedAt(activeSession.user.id, checkedAtIso);
      }
      lastNetworkFailureAtRef.current = 0;
      setIsOnline(true);
      const latestMeta = getEnvelopeMeta(latestRow);
      lastRemoteRowRef.current = latestRow;
      const plan = evaluateSyncPlan(dataRef.current, latestRow, activeSession.user.id, 'sync');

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
        if (!silent) showSnackbar(msg, 'error');
        return;
      }

      if (plan.kind === 'conflict') {
        triggerConflictDialog(plan.conflict, 'sync');
        return;
      }

      if (plan.kind === 'auto_pull') {
        const syncedTime = plan.savedAt || latestRow?.updated_at || new Date().toISOString();
        const envHash = toFinanceWebV1Envelope(plan.cloudState).hash;
        saveSyncMeta(activeSession.user.id, envHash, plan.cloudHash, syncedTime, latestMeta.rev);
        isApplyingRemoteRef.current = true;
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
          tombstones: mergeTombstones(prev.tombstones, plan.cloudState.tombstones),
          demoStatus: plan.cloudState.demoStatus,
          demoCleared: plan.cloudState.demoCleared,
          dismissedDemoIds: plan.cloudState.dismissedDemoIds,
          dismissedDemoSignatures: plan.cloudState.dismissedDemoSignatures,
          syncQueue: ackSyncedQueueItems(prev.syncQueue, snapshotQueueIds),
          settings: (() => {
            const avatarResolved = resolveNewestAvatar(prev.settings, plan.cloudState.settings);
            if (avatarResolved.winner === 'remote') {
              saveAvatarToStorage(avatarResolved.avatar, { preserveTimestamp: true });
            }
            return {
              ...prev.settings,
              profileName: plan.cloudState.settings.profileName ?? prev.settings.profileName,
              ...avatarResolved.avatar,
              themeId: plan.cloudState.settings.themeId ?? prev.settings.themeId,
              appIconId: plan.cloudState.settings.appIconId ?? prev.settings.appIconId,
              lastSyncedAt: syncedTime,
              syncAccountEmail: activeSession.user.email || prev.settings.syncAccountEmail,
            };
          })(),
          ...(plan.cloudState.aiMemory ? { aiMemory: plan.cloudState.aiMemory } : {}),
        }));
        applyRemoteAiMemoryIfNewer(plan.cloudState.aiMemory);
        window.setTimeout(() => {
          isApplyingRemoteRef.current = false;
        }, 250);
        setPendingSyncConflict(null);
        setSyncConflictSheetOpen(false);
        setSyncConflicts([]);
        setSyncStatus(idleLiveStatus());
        setSyncError(null);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastPulledCount: plan.pulledCount,
          lastPushedCount: 0,
          lastDemoStrippedCount: plan.demoStrippedCount,
          lastAction: 'sync',
          lastEnvelopeVariant: plan.variant,
          lastErrorReason: null,
          lastErrorMessage: null,
          parseWarnings: plan.warnings,
          lastRevision: latestMeta.rev || prev.lastRevision,
          lastRemoteDeviceId: latestMeta.deviceId || prev.lastRemoteDeviceId,
          updatedAt: new Date().toISOString(),
        }));
        setRemoteUpdateNotice((prev) => ({
          count: (prev?.count || 0) + 1,
          at: syncedTime,
          deviceName: latestMeta.deviceId ? getDeviceName(latestMeta.deviceId) : undefined,
        }));
        if (!silent) {
          showSnackbar(
            tr(
              `Sync ပြီးပါပြီ — Cloud မှ ${plan.pulledCount} ခု ဆွဲယူပြီး`,
              `Synced — pulled ${plan.pulledCount} records from cloud`
            ),
            'success'
          );
        }
        return;
      }

      if (plan.kind === 'identical' || plan.kind === 'noop') {
        const syncedTime = plan.savedAt || latestRow?.updated_at || new Date().toISOString();
        if (plan.kind === 'identical') {
          const envHash = toFinanceWebV1Envelope(plan.localRealState).hash;
          saveSyncMeta(activeSession.user.id, envHash, plan.localHash, syncedTime, latestMeta.rev);
        }
        setData((prev) => ({
          ...prev,
          syncQueue: ackSyncedQueueItems(prev.syncQueue, snapshotQueueIds),
          settings: {
            ...prev.settings,
            lastSyncedAt: syncedTime,
            syncAccountEmail: activeSession.user.email || prev.settings.syncAccountEmail,
          },
        }));
        setPendingSyncConflict(null);
        setSyncConflictSheetOpen(false);
        setSyncConflicts([]);
        clearPushRetry();
        setSyncStatus(idleLiveStatus());
        setSyncError(null);
        setSyncDiagnostics((prev) => ({
          ...prev,
          lastPulledCount: 0,
          lastPushedCount: 0,
          lastDemoStrippedCount: plan.demoStrippedCount,
          lastAction: 'sync',
          lastEnvelopeVariant: plan.variant,
          lastErrorReason: null,
          lastErrorMessage: null,
          parseWarnings: plan.warnings,
          lastRevision: latestMeta.rev || prev.lastRevision,
          updatedAt: new Date().toISOString(),
        }));
        if (!silent) {
          showSnackbar(
            tr('Cloud နှင့် ဒေတာ တူညီနေပြီးသားပါ။', 'Already up to date (1 single copy).'),
            'success'
          );
        }
        return;
      }

      // not_found (first push) or auto_push (cloud empty / only local changed)
      const stateToPush = plan.localRealState;
      const result = await pushFinanceWebV1(
        activeSession,
        (next) => setAuthSession(next),
        stateToPush,
        latestRow,
        { expectedRev: latestMeta.rev }
      );
      lastRemoteRowRef.current = result.row;
      saveSyncMeta(activeSession.user.id, result.hash, plan.localHash, result.savedAt, result.rev);
      markAiMemoryBackedUpState(Date.now());

      setData((prev) => ({
        ...prev,
        syncQueue: ackSyncedQueueItems(prev.syncQueue, snapshotQueueIds),
        settings: {
          ...prev.settings,
          lastSyncedAt: result.savedAt,
          syncAccountEmail: activeSession.user.email || prev.settings.syncAccountEmail,
        },
      }));
      setPendingSyncConflict(null);
      setSyncConflictSheetOpen(false);
      setSyncConflicts([]);
      clearPushRetry();
      setSyncStatus(idleLiveStatus());
      setSyncError(null);
      setSyncDiagnostics((prev) => ({
        ...prev,
        lastPulledCount: 0,
        lastPushedCount: result.pushedCount,
        lastDemoStrippedCount: plan.demoStrippedCount,
        lastAction: 'sync',
        lastEnvelopeVariant: (plan.kind === 'auto_push' ? plan.variant : null) || 'finance_web_v1_v2',
        lastErrorReason: null,
        lastErrorMessage: null,
        parseWarnings: plan.kind === 'auto_push' ? plan.warnings : [],
        lastRevision: result.rev,
        updatedAt: new Date().toISOString(),
      }));
      notifyRemoteBroadcast({ rev: result.rev, mutationId: result.mutationId, hash: result.hash });
      if (!silent && !result.skippedUnchanged) {
        showSnackbar(
          tr(
            `Sync ပြီးပါပြီ — Cloud သို့ ${result.pushedCount} ခု ပို့ပြီး`,
            `Synced — pushed ${result.pushedCount} records`
          ),
          'success'
        );
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'SYNC_CONFLICT') {
        try {
          const freshRow = await fetchSupabaseSyncRow(activeSession, (next) => setAuthSession(next));
          const freshPlan = evaluateSyncPlan(dataRef.current, freshRow, activeSession.user.id, 'push_conflict');
          if (freshPlan.kind === 'conflict') {
            triggerConflictDialog(freshPlan.conflict, 'sync');
            return;
          }
          if (freshPlan.kind === 'auto_push') {
            // Single safe retry after CAS refetch when only local changed
            const fm = getEnvelopeMeta(freshRow);
            const retryRes = await pushFinanceWebV1(
              activeSession,
              (next) => setAuthSession(next),
              freshPlan.localRealState,
              freshRow,
              { expectedRev: fm.rev }
            );
            lastRemoteRowRef.current = retryRes.row;
            saveSyncMeta(activeSession.user.id, retryRes.hash, freshPlan.localHash, retryRes.savedAt, retryRes.rev);
            setData((prev) => ({ ...prev, syncQueue: ackSyncedQueueItems(prev.syncQueue, snapshotQueueIds), settings: { ...prev.settings, lastSyncedAt: retryRes.savedAt } }));
            clearPushRetry();
            setSyncStatus(idleLiveStatus());
            setSyncDiagnostics((prev) => ({ ...prev, lastRevision: retryRes.rev, lastPushedCount: retryRes.pushedCount, updatedAt: new Date().toISOString() }));
            notifyRemoteBroadcast({ rev: retryRes.rev, mutationId: retryRes.mutationId, hash: retryRes.hash });
            return;
          }
        } catch {
          // fall through to classified error
        }
      }
      const classified = classifySyncError(err, lang);
      if (classified.reason === 'network') {
        lastNetworkFailureAtRef.current = Date.now();
        setIsOnline(false);
      }
      setSyncStatus('error');
      setSyncError(classified.message);
      setSyncDiagnostics((prev) => ({
        ...prev,
        lastAction: 'sync',
        lastErrorReason: classified.reason,
        lastErrorMessage: classified.message,
        updatedAt: new Date().toISOString(),
      }));
      if (dataRef.current.syncQueue.length > 0) {
        schedulePushRetry(classified.reason, activeSession);
      }
      if (!silent) showSnackbar(classified.message, 'error');
    } finally {
      syncInFlightRef.current = false;
      if (pendingPushAfterFlightRef.current) {
        pendingPushAfterFlightRef.current = false;
        if (lastDebouncedPushTimerRef.current) {
          clearTimeout(lastDebouncedPushTimerRef.current);
        }
        lastDebouncedPushTimerRef.current = setTimeout(() => {
          if (!syncInFlightRef.current && dataRef.current.syncQueue.length > 0) {
            void syncNowRef.current?.({ silent: true });
          }
        }, SYNC_PUSH_DEBOUNCE_MS);
      }
    }
  }, [authSession, clearPushRetry, idleLiveStatus, lang, notifyRemoteBroadcast, pendingSyncConflict, runOversightCheck, schedulePushRetry, showSnackbar, tr, triggerConflictDialog]);

  useEffect(() => {
    syncNowRef.current = syncNow;
  }, [syncNow]);

  const cleanStalePendingQueue = useCallback((): { removedCount: number; keptRealCount: number } => {
    const res = reconcileSyncQueue(dataRef.current);
    setData((prev) => {
      const nextRes = reconcileSyncQueue(prev);
      if (nextRes.removedCount === 0) return prev;
      return { ...prev, syncQueue: nextRes.queue };
    });
    if (res.removedCount > 0) {
      showSnackbar(
        tr(
          `Stale Pending ${res.removedCount} ခု ရှင်းလင်းပြီးပါပြီ (တကယ့် မပို့ရသေးသော ${res.keptRealCount} ခု ဆက်သိမ်းထားသည်)`,
          `Cleared ${res.removedCount} stale pending item(s) (kept ${res.keptRealCount} real change(s))`
        ),
        'success'
      );
    } else if (res.keptRealCount > 0) {
      showSnackbar(
        tr(
          `ဖျက်စရာ Stale Pending မရှိပါ — တကယ့် မပို့ရသေးသော ${res.keptRealCount} ခုကို လုံခြုံစွာ သိမ်းထားပါသည်။`,
          `No stale entries found — keeping all ${res.keptRealCount} real unsynced change(s).`
        ),
        'default'
      );
    }
    return { removedCount: res.removedCount, keptRealCount: res.keptRealCount };
  }, [showSnackbar, tr]);

  // Manual or hourly automatic AI Memory backup into finance_web_v1 (strictly allow-listed, zero secrets)
  const backupAiMemoryNow = useCallback(
    async (opts?: { silent?: boolean }): Promise<{ ok: boolean; error?: string }> => {
      const silent = Boolean(opts?.silent);
      if (!canPerformAuthenticatedSync(authSession)) {
        return {
          ok: false,
          error: tr(
            'အကောင့်ဝင်ရောက်ထားခြင်း မရှိပါ — ဤစက်ထဲတွင်သာ သိမ်းဆည်းထားပါသည်။',
            'Not signed in — saved locally only.'
          ),
        };
      }
      if (!aiMemoryRef.current.memoryEnabled) {
        return { ok: false, error: tr('AI Memory ကို အရင်ဖွင့်ပါ။', 'Enable AI Memory first.') };
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const msg = tr('လိုင်းမရသေးပါ · နောက်မှ backup လုပ်မည်', 'Offline — will backup later.');
        if (!silent) showSnackbar(msg, 'default');
        return { ok: false, error: msg };
      }
      if (syncInFlightRef.current) {
        return { ok: false, error: tr('Sync လုပ်ဆောင်နေဆဲ ဖြစ်ပါသည်...', 'Sync in progress...') };
      }

      setAiMemoryBackupBusy(true);
      syncInFlightRef.current = true;
      try {
        const memPayload = toCloudAiMemoryPayload(aiMemoryRef.current);
        const stateSnapshot: AppDataState = {
          ...dataRef.current,
          aiMemory: memPayload,
        };
        const latestRow = await fetchSupabaseSyncRow(authSession, (next) => setAuthSession(next));
        const latestMeta = getEnvelopeMeta(latestRow);
        const result = await pushFinanceWebV1(
          authSession,
          (next) => setAuthSession(next),
          stateSnapshot,
          latestRow,
          { expectedRev: latestMeta.rev }
        );
        lastRemoteRowRef.current = result.row;
        const nowMs = Date.now();
        markAiMemoryBackedUpState(nowMs);
        saveSyncMeta(
          authSession.user.id,
          result.hash,
          computeCanonicalContentHash(stateSnapshot),
          result.savedAt,
          result.rev
        );
        setData((prev) => ({
          ...prev,
          aiMemory: memPayload,
          settings: {
            ...prev.settings,
            lastSyncedAt: result.savedAt,
          },
        }));
        setIsOnline(true);
        if (!silent) {
          showSnackbar(tr('AI Memory backup ပြီးပါပြီ။', 'AI Memory backed up.'), 'success');
        }
        return { ok: true };
      } catch (err) {
        const classified = classifySyncError(err, lang);
        if (classified.reason === 'network') {
          lastNetworkFailureAtRef.current = Date.now();
          setIsOnline(false);
        }
        if (!silent) showSnackbar(classified.message, 'error');
        return { ok: false, error: classified.message };
      } finally {
        syncInFlightRef.current = false;
        setAiMemoryBackupBusy(false);
      }
    },
    [authSession, lang, markAiMemoryBackedUpState, showSnackbar, tr]
  );

  // Hourly automatic online backup scheduler: 60s interval + startup/visibilitychange + window online event
  useEffect(() => {
    if (!canPerformAuthenticatedSync(authSession)) return;
    const maybeAutoBackup = () => {
      const browserOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (
        shouldRunHourlyMemoryBackup({
          isLoggedIn: Boolean(authSession),
          isOnline: browserOnline && isOnline,
          memory: aiMemoryRef.current,
        })
      ) {
        void backupAiMemoryNow({ silent: true });
      }
    };

    // Startup check
    maybeAutoBackup();

    const intervalId = window.setInterval(maybeAutoBackup, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') maybeAutoBackup();
    };
    const onOnline = () => {
      setIsOnline(true);
      maybeAutoBackup();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [authSession, backupAiMemoryNow, isOnline]);

  const resolvePendingSyncConflict = useCallback(
    async (choice: SyncResolutionChoice): Promise<{ ok: boolean; error?: string }> => {
      if (!authSession || !pendingSyncConflict) {
        return { ok: false, error: tr('ဖြေရှင်းရန် ပဋိပက္ခ မရှိပါ။', 'No pending conflict.') };
      }
      if (syncConflictBusy || syncInFlightRef.current) {
        return { ok: false, error: tr('လုပ်ဆောင်နေဆဲ ဖြစ်ပါသည်...', 'Already processing...') };
      }

      syncInFlightRef.current = true;
      setSyncConflictBusy(true);
      setSyncStatus('syncing');
      try {
        return await applyConflictChoiceInternal(pendingSyncConflict, choice, { autoAppliedByAi: false });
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
    [applyConflictChoiceInternal, authSession, lang, pendingSyncConflict, showSnackbar, syncConflictBusy, tr]
  );

  // --- LIVE REALTIME (WebSocket postgres_changes + broadcast + presence) ---
  // Always connect when signed in; never gate on navigator.onLine.
  useEffect(() => {
    if (!canPerformAuthenticatedSync(authSession)) {
      realtimeClientRef.current?.disconnect();
      realtimeClientRef.current = null;
      realtimeConnectedRef.current = false;
      return;
    }

    const devId = getDeviceId();
    const devName = getDeviceName(devId);
    const client = new SupabaseRealtimeClient(authSession, devId, devName, {
      onStatus: (status) => {
        const connected = status === 'connected';
        realtimeConnectedRef.current = connected;
        setSyncDiagnostics((prev) => ({
          ...prev,
          realtimeStatus: status,
          mode: connected ? 'realtime' : 'polling',
        }));
        setSyncStatus((prev) => {
          if (prev === 'syncing' || prev === 'conflict' || prev === 'error') return prev;
          return connected ? 'live' : 'polling';
        });
      },
      onRemoteChange: (payload) => {
        const baseline = loadSyncMeta(authSession.user.id);
        if (shouldIgnoreRealtimeEvent(payload, devId, baseline)) return;
        const confirmedNewFromEvent = Boolean(payload.hash || typeof payload.rev === 'number');
        if (lastRealtimePullTimerRef.current) clearTimeout(lastRealtimePullTimerRef.current);
        lastRealtimePullTimerRef.current = setTimeout(() => {
          if (pendingSyncConflict || syncInFlightRef.current) return;
          void pullCloudBackup(authSession, 'realtime', {
            silent: true,
            ...(confirmedNewFromEvent ? { forceFull: true } : { lightCheckFirst: true }),
          });
        }, 300);
      },
      onPresenceChange: (devices) => {
        setSyncDiagnostics((prev) => ({
          ...prev,
          onlineDevices: devices,
        }));
      },
    });
    realtimeClientRef.current = client;
    client.connect();

    return () => {
      if (lastRealtimePullTimerRef.current) {
        clearTimeout(lastRealtimePullTimerRef.current);
        lastRealtimePullTimerRef.current = null;
      }
      client.disconnect();
      if (realtimeClientRef.current === client) {
        realtimeClientRef.current = null;
        realtimeConnectedRef.current = false;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authSession?.user.id, authSession?.access_token]);

  // --- FALLBACK POLLING (60s light check only while visible) + FOCUS / VISIBILITY / ONLINE (stale >60s light check only) ---
  useEffect(() => {
    if (!canPerformAuthenticatedSync(authSession)) return;

    const triggerLightPoll = (reason: SyncConflictTrigger, isReconnect = false) => {
      if (syncInFlightRef.current || pendingSyncConflict) return;
      // On reconnect with queued offline edits, always flush pending queue
      if (isReconnect && dataRef.current.syncQueue.length > 0) {
        void syncNow({ silent: true });
        return;
      }
      // Back off automatic background polls at least 60s after a real network failure
      if (
        !isReconnect &&
        lastNetworkFailureAtRef.current > 0 &&
        Date.now() - lastNetworkFailureAtRef.current < SYNC_POLL_INTERVAL_MS
      ) {
        return;
      }
      if (dataRef.current.syncQueue.length > 0) {
        void syncNow({ silent: true });
      } else {
        void pullCloudBackup(authSession, reason, {
          silent: true,
          lightCheckFirst: true,
          pushPendingAfter: false,
        });
      }
    };

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        triggerLightPoll('poll');
      }
    }, SYNC_POLL_INTERVAL_MS);

    const onFocusOrVisible = () => {
      if (!shouldCheckOnFocus(lastLightCheckAtRef.current)) return;
      triggerLightPoll('poll');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onFocusOrVisible();
    };
    const onOnline = () => {
      if (dataRef.current.syncQueue.length > 0) {
        triggerLightPoll('poll', true);
        return;
      }
      if (!shouldCheckOnFocus(lastLightCheckAtRef.current)) return;
      triggerLightPoll('poll', true);
    };

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [authSession, pendingSyncConflict, pullCloudBackup, syncNow]);

  // --- DEBOUNCED AUTO-PUSH (3s coalesce, latest state only, single in-flight) ---
  useEffect(() => {
    if (!canPerformAuthenticatedSync(authSession) || pendingSyncConflict || isApplyingRemoteRef.current) return;
    if (data.syncQueue.length === 0) return;

    if (syncInFlightRef.current) {
      pendingPushAfterFlightRef.current = true;
      return;
    }

    if (lastDebouncedPushTimerRef.current) {
      clearTimeout(lastDebouncedPushTimerRef.current);
    }
    lastDebouncedPushTimerRef.current = setTimeout(() => {
      if (syncInFlightRef.current) {
        pendingPushAfterFlightRef.current = true;
        return;
      }
      if (dataRef.current.syncQueue.length > 0) {
        void syncNow({ silent: true });
      }
    }, SYNC_PUSH_DEBOUNCE_MS);

    return () => {
      if (lastDebouncedPushTimerRef.current) {
        clearTimeout(lastDebouncedPushTimerRef.current);
      }
    };
  }, [authSession, data.syncQueue.length, pendingSyncConflict, syncNow]);

  // --- SAME-BROWSER TAB SYNC (BroadcastChannel + storage event) ---
  useEffect(() => {
    const devId = getDeviceId();
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(SAME_BROWSER_SYNC_CHANNEL);
        broadcastChannelRef.current = bc;
        bc.onmessage = (ev) => {
          const msg = ev.data as {
            type?: string;
            deviceId?: string;
            mutationId?: string;
            rev?: number;
            hash?: string;
          } | null;
          if (!msg || msg.type !== 'ngwe_sync_updated') return;
          const baseline = loadSyncMeta(authSession?.user.id);
          if (shouldIgnoreRealtimeEvent({ source: 'broadcast', rev: msg.rev, hash: msg.hash, deviceId: msg.deviceId, mutationId: msg.mutationId }, devId, baseline)) return;
          if (authSession && !syncInFlightRef.current && !pendingSyncConflict) {
            void pullCloudBackup(authSession, 'realtime', { silent: true, lightCheckFirst: true });
          }
        };
      } catch {
        bc = null;
      }
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue || isApplyingRemoteRef.current) return;
      try {
        const next = JSON.parse(e.newValue) as AppDataState;
        if (!next || !Array.isArray(next.wallets) || !Array.isArray(next.transactions)) return;
        isApplyingRemoteRef.current = true;
        setData((prev) => {
          // Never let a stale tab overwrite a newer saved avatar (dedicated storage or local state)
          const savedAvatar = readSavedAvatarFromStorage();
          const localBestAvatar = savedAvatar
            ? resolveNewestAvatar(prev.settings, savedAvatar).avatar
            : prev.settings;
          const avatarResolved = resolveNewestAvatar(localBestAvatar, next.settings || {});
          if (avatarResolved.winner === 'remote') {
            saveAvatarToStorage(avatarResolved.avatar, { preserveTimestamp: true });
          }

          // Never let a stale tab overwrite a newer local wallet icon/color/note
          const prevWalletById = new Map(prev.wallets.map((w) => [w.id, w]));
          const parseTs = (iso?: string) => {
            if (!iso) return 0;
            const ms = Date.parse(iso);
            return Number.isFinite(ms) ? ms : 0;
          };
          const mergedWallets = next.wallets.map((nw) => {
            const lw = prevWalletById.get(nw.id);
            if (!lw) return nw;
            const lTs = parseTs(lw.updatedAt);
            const nTs = parseTs(nw.updatedAt);
            if (lTs > nTs) {
              return {
                ...nw,
                icon: lw.icon && lw.icon.trim() ? lw.icon : nw.icon,
                color: lw.color && lw.color.trim() ? lw.color : nw.color,
                note: lw.note ?? nw.note,
                updatedAt: lw.updatedAt,
              };
            }
            return nw;
          });

          return {
            ...next,
            wallets: mergedWallets,
            settings: {
              ...(next.settings || prev.settings),
              ...avatarResolved.avatar,
            },
          };
        });
        setRemoteUpdateNotice((prev) => ({
          count: (prev?.count || 0) + 1,
          at: new Date().toISOString(),
          deviceName: getDeviceName(devId),
        }));
        window.setTimeout(() => {
          isApplyingRemoteRef.current = false;
        }, 250);
      } catch {
        // ignore invalid storage payload
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      if (bc) {
        bc.close();
        if (broadcastChannelRef.current === bc) broadcastChannelRef.current = null;
      }
    };
  }, [authSession, pendingSyncConflict, pullCloudBackup]);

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
    aiMemory,
    aiMemoryActive,
    aiMemoryBackupBusy,
    updateAiMemory,
    saveReceiptMerchantMapping,
    backupAiMemoryNow,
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
    cleanStalePendingQueue,
    remoteUpdateNotice,
    dismissRemoteUpdateNotice,
    buildNovaRawSnapshot,
  };

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
