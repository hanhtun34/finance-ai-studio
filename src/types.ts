export type TransactionType = 'income' | 'expense' | 'transfer';

export interface Wallet {
  id: string;
  name: string;
  icon: string;
  color: string;
  openingBalance: number;
  note?: string;
  isDefault?: boolean;
  demoOpeningApplied?: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  type: 'income' | 'expense';
  icon: string;
  color: string;
  isDefault?: boolean;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  isDemo?: boolean;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  walletId: string;
  toWalletId?: string;
  categoryId?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  note: string;
  tagIds: string[];
  linkedRecurringId?: string;
  linkedDebtId?: string;
  linkedGoalId?: string;
  txNo?: string;
  source?: 'manual' | 'ai_scan' | 'reconcile' | 'debt';
  clientRequestId?: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionTemplate {
  id: string;
  name: string;
  type: TransactionType;
  amount?: number; // Optional preset amount (Ks)
  walletId?: string;
  toWalletId?: string;
  categoryId?: string;
  note?: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface EntryTypeMemory {
  lastCategoryId?: string;
  lastWalletId?: string;
  lastToWalletId?: string;
  categoryCounts?: Record<string, number>;
  walletCounts?: Record<string, number>;
  toWalletCounts?: Record<string, number>;
}

export interface EntryMemory {
  byType: {
    income?: EntryTypeMemory;
    expense?: EntryTypeMemory;
    transfer?: EntryTypeMemory;
  };
  recentNotes: string[];
  updatedAt?: string;
}

export interface Budget {
  id: string;
  categoryId: string;
  monthlyLimit: number;
  carryOverEnabled: boolean;
  isDemo?: boolean;
  updatedAt: string;
}

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurringRule {
  id: string;
  title: string;
  type: 'income' | 'expense' | 'transfer';
  amount: number;
  walletId: string;
  toWalletId?: string;
  categoryId?: string;
  frequency: RecurringFrequency;
  nextDueDate: string; // YYYY-MM-DD
  mode: 'auto' | 'remind';
  active: boolean;
  note?: string;
  tagIds: string[];
  lastPostedDate?: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface DebtPayment {
  id: string;
  amount: number;
  date: string;
  walletId?: string;
  note?: string;
  transactionId?: string;
}

export interface Debt {
  id: string;
  type: 'payable' | 'receivable'; // ပေးရန် / ရရန်
  person: string;
  phone?: string;
  amount: number;
  paidAmount: number;
  dueDate: string; // YYYY-MM-DD
  note?: string;
  walletId?: string;
  settled: boolean;
  payments: DebtPayment[];
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GoalContribution {
  id: string;
  type: 'deposit' | 'withdraw';
  amount: number;
  date: string;
  walletId: string;
  note?: string;
  transactionId?: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  savedAmount: number;
  deadline: string; // YYYY-MM-DD
  color: string;
  icon: string;
  walletId?: string;
  contributions: GoalContribution[];
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HiddenNoteAttachment {
  id: string;
  kind: 'photo' | 'audio' | 'file';
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  durationSec?: number;
  createdAt: string;
}

export interface HiddenNote {
  id: string;
  date: string; // YYYY-MM-DD
  content: string;
  attachments?: HiddenNoteAttachment[];
  createdAt: string;
  updatedAt: string;
}

export type HistoryEntityType =
  | 'wallet'
  | 'transaction'
  | 'category'
  | 'budget'
  | 'recurring'
  | 'debt'
  | 'goal'
  | 'tag'
  | 'settings';

export type HistoryAction = 'create' | 'update' | 'delete' | 'import' | 'undo';

export interface HistoryEntry {
  id: string;
  timestamp: string;
  entityType: HistoryEntityType;
  entityId: string;
  action: HistoryAction;
  summary: string;
  before: unknown | null;
  after: unknown | null;
  undone?: boolean;
}

export interface SyncQueueItem {
  id: string;
  timestamp: string;
  entityType: string;
  action: string;
  entityId: string;
}

export interface NetWorthPoint {
  month: string; // YYYY-MM
  value: number;
}

export type OversightMode = 'enforce' | 'monitor' | 'off';

export type OversightVerdict = 'allowed' | 'blocked' | 'monitored';

export type OversightSource = 'rule' | 'ai_reviewer' | 'bypass';

export interface OversightLogEntry {
  id: string;
  timestamp: string;
  action: string;
  summary: string;
  source: OversightSource;
  verdict: OversightVerdict;
  mode: OversightMode;
  reason: string;
}

export type AvatarType = 'icon' | 'animated' | 'photo';
export type AnimatedAvatarId =
  | 'coin'
  | 'wallet'
  | 'star'
  | 'wave'
  | 'astronaut'
  | 'rocket'
  | 'saturn'
  | 'moon'
  | 'space_star'
  | 'comet'
  | 'ufo'
  | 'robot'
  | 'galaxy'
  | 'telescope'
  | 'satellite'
  | 'planet'
  | 'neon_smile'
  | 'minimal_robot'
  | 'cool_glasses'
  | 'cat'
  | 'coin_buddy';

export const ALL_ANIMATED_AVATAR_IDS: readonly AnimatedAvatarId[] = [
  'coin',
  'wallet',
  'star',
  'wave',
  'astronaut',
  'rocket',
  'saturn',
  'moon',
  'space_star',
  'comet',
  'ufo',
  'robot',
  'galaxy',
  'telescope',
  'satellite',
  'planet',
  'neon_smile',
  'minimal_robot',
  'cool_glasses',
  'cat',
  'coin_buddy',
] as const;

export function isValidAnimatedAvatarId(value: unknown): value is AnimatedAvatarId {
  return typeof value === 'string' && (ALL_ANIMATED_AVATAR_IDS as readonly string[]).includes(value);
}

export interface AppSettings {
  currencyLabel: string;
  language: 'my' | 'en';
  salaryDay: number; // 1-28
  useSalaryPeriod: boolean;
  budgetCarryOverDefault: boolean;
  pinEnabled: boolean;
  pinHash: string;
  pinSalt: string;
  pinLength: number;
  hiddenNotesSequenceHash: string;
  hiddenNotesSequenceSalt: string;
  hiddenNotesSequenceLength: number;
  hiddenNotesAutoLockSec: number;
  oversightMode: OversightMode;
  lastSyncedAt: string | null;
  syncAccountEmail: string | null;
  syncAccountName: string | null;
  themeAccent: 'cyan' | 'silver';
  themeId?: string;
  profileName?: string;
  avatarType?: AvatarType;
  avatarIcon?: string;
  avatarAnimatedId?: AnimatedAvatarId;
  avatarPhotoDataUrl?: string;
  avatarColor?: string;
  appIconId?: string;
  appBadgeEnabled?: boolean;
}

export interface AppDataState {
  schemaVersion: number;
  wallets: Wallet[];
  categories: Category[];
  tags: Tag[];
  transactions: Transaction[];
  budgets: Budget[];
  recurringRules: RecurringRule[];
  debts: Debt[];
  savingsGoals: SavingsGoal[];
  hiddenNotes: HiddenNote[];
  history: HistoryEntry[];
  syncQueue: SyncQueueItem[];
  oversightLog: OversightLogEntry[];
  settings: AppSettings;
  templates?: TransactionTemplate[];
  entryMemory?: EntryMemory;
  demoStatus?: 'none' | 'loaded' | 'cleared';
  demoCleared?: boolean;
  dismissedDemoIds?: string[];
  dismissedDemoSignatures?: string[];
}

export type MainTab = 'home' | 'transactions' | 'calendar' | 'reports' | 'settings';

export type SubSection =
  | null
  | 'wallets'
  | 'categories'
  | 'budgets'
  | 'recurring'
  | 'debts'
  | 'savings'
  | 'tags'
  | 'history'
  | 'importExport'
  | 'forecast'
  | 'receiptScan'
  | 'oversight';

export interface ReceiptScanResult {
  amount: number;
  date?: string;
  time?: string | null;
  merchant: string;
  categoryHint: string;
  walletHint?: string | null;
  toWalletHint?: string | null;
  direction?: 'expense' | 'income' | 'transfer' | null;
  counterparty?: string | null;
  phoneMasked?: string | null;
  transactionNo?: string | null;
  suggestedDebtType?: 'payable' | 'receivable' | null;
  note: string;
  items: { name: string; price?: number }[];
  confidence: string;
}

export interface NovaAction {
  label: string;
  type: 'navigate' | 'add_transaction' | 'edit_transaction' | 'delete_transaction' | 'scan_receipt' | 'export_csv' | 'export_json' | 'sync_push' | 'sync_pull';
  tab?: MainTab;
  section?: Exclude<SubSection, null>;
  presetType?: TransactionType;
  presetAmount?: number;
  presetNote?: string;
  presetCategoryName?: string;
  targetId?: string;
}

export interface NovaMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode?: 'finance' | 'general';
  actions?: NovaAction[];
  timestamp: string;
}

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  user: {
    id: string;
    email?: string;
  };
}

export interface SyncConflict {
  collection: 'wallets' | 'transactions' | 'debts' | 'recurringRules';
  id: string;
  local: Record<string, unknown> | null;
  remote: Record<string, unknown> | null;
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'conflict';

export type SyncResolutionChoice = 'merge' | 'cloud' | 'local';

export type SyncConflictTrigger = 'login' | 'pull' | 'sync' | 'push_conflict';

export interface SyncWalletPreview {
  id: string;
  name: string;
  balance: number;
}

export interface SyncSidePreview {
  txCount: number;
  debtCount: number;
  recurringCount: number;
  budgetCount: number;
  goalCount: number;
  totalBalance: number;
  walletBalances: SyncWalletPreview[];
  lastModified: string | null;
  addedFromCloudCount?: number;
  duplicateSkippedCount?: number;
}

export interface PendingSyncConflict {
  id: string;
  trigger: SyncConflictTrigger;
  detectedAt: string;
  envelopeVariant: string | null;
  parseWarnings: string[];
  demoStrippedCount: number;
  localHash: string;
  cloudHash: string;
  local: SyncSidePreview;
  cloud: SyncSidePreview;
  merged: SyncSidePreview;
  remoteRow: unknown;
  remotePayload: Record<string, unknown>;
}

export type SyncErrorReason =
  | 'network'
  | 'auth'
  | 'not_found'
  | 'format'
  | 'oversight'
  | 'conflict'
  | 'unknown';

export interface SyncDiagnostics {
  lastPulledCount: number;
  lastPushedCount: number;
  lastDemoStrippedCount: number;
  lastAction: 'pull' | 'push' | 'sync' | null;
  lastEnvelopeVariant: string | null;
  lastErrorReason: SyncErrorReason | null;
  lastErrorMessage: string | null;
  parseWarnings: string[];
  updatedAt: string | null;
}


