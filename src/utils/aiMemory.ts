import type { Category, SavingsGoal, Transaction, Wallet } from '../types';

export type NovaTone = 'advisor' | 'concise' | 'strict_saver';

export interface MerchantMappingEntry {
  category: string;
  walletId: string;
  updatedAt: number;
}

export interface NotificationRules {
  priorityDebtDue: boolean;
  budgetWarn80: boolean;
  recurringBillSoon: boolean;
  quietMode: boolean;
}

export interface AiMemoryRecord {
  memoryEnabled: boolean;
  novaTone: NovaTone;
  customInstruction: string;
  goals: string[];
  merchantMappings: Record<string, MerchantMappingEntry>;
  notificationRules: NotificationRules;
  memoryUpdatedAt: number;
  memoryDirty: boolean;
  lastMemoryBackupAt: number;
}

// Allow-listed cloud backup payload — NEVER contains API keys, passwords, Vault PIN, or session tokens.
export interface CloudAiMemoryPayload {
  memoryEnabled: boolean;
  novaTone: NovaTone;
  customInstruction: string;
  goals: string[];
  merchantMappings: Record<string, MerchantMappingEntry>;
  notificationRules: NotificationRules;
  memoryUpdatedAt: number;
}

export interface NovaPromptMemoryContext {
  novaTone: NovaTone;
  customInstruction: string;
  goals: string[];
  frequentWallets: string[];
  frequentCategories: string[];
}

export const AI_MEMORY_STORAGE_KEY = 'ngwe_ai_memory_v1';
export const AI_MEMORY_BACKUP_INTERVAL_MS = 60 * 60 * 1000; // 3600000ms (1 hour)
export const MAX_CUSTOM_INSTRUCTION_LEN = 300;
export const MAX_MEMORY_GOALS = 20;
export const MAX_GOAL_TEXT_LEN = 120;
export const MAX_MERCHANT_MAPPINGS = 120;

export const DEFAULT_NOTIFICATION_RULES: NotificationRules = {
  priorityDebtDue: true,
  budgetWarn80: true,
  recurringBillSoon: true,
  quietMode: false,
};

export const NOVA_TONE_PRESETS: Array<{
  id: NovaTone;
  labelMy: string;
  labelEn: string;
  descMy: string;
  descEn: string;
  promptRule: string;
}> = [
  {
    id: 'advisor',
    labelMy: 'ဖော်ရွေ · အကြံပေး',
    labelEn: 'Friendly · Advisor',
    descMy: 'နွေးထွေးပြီး နားလည်လွယ်သော အကြံဉာဏ်များ ပေးမည်',
    descEn: 'Warm, encouraging explanations and practical guidance',
    promptRule:
      'Tone: Friendly, warm, empathetic financial advisor. Explain clearly with supportive, practical suggestions.',
  },
  {
    id: 'concise',
    labelMy: 'တိုတို · တိတိကျကျ',
    labelEn: 'Concise · Direct',
    descMy: 'အဓိကအချက်နှင့် ကိန်းဂဏန်းကို တိုတိုတိတိ ပြောမည်',
    descEn: 'Short, direct bullet points focused strictly on numbers',
    promptRule:
      'Tone: Ultra-concise and direct. Lead with exact numbers and brief bullet points; avoid filler sentences.',
  },
  {
    id: 'strict_saver',
    labelMy: 'တင်းတင်း · ချွေတာရေး',
    labelEn: 'Strict · Saver',
    descMy: 'မလိုအပ်သော အသုံးစရိတ်များကို တင်းတင်းကျပ်ကျပ် သတိပေးမည်',
    descEn: 'Firm discipline highlighting leaks and savings targets',
    promptRule:
      'Tone: Strict, disciplined savings coach. Firmly point out overspending or non-essential expenses and push concrete spending cuts.',
  },
];

export function isValidNovaTone(raw: unknown): raw is NovaTone {
  return raw === 'advisor' || raw === 'concise' || raw === 'strict_saver';
}

export function createDefaultAiMemory(): AiMemoryRecord {
  return {
    memoryEnabled: false,
    novaTone: 'advisor',
    customInstruction: '',
    goals: [],
    merchantMappings: {},
    notificationRules: { ...DEFAULT_NOTIFICATION_RULES },
    memoryUpdatedAt: 0,
    memoryDirty: false,
    lastMemoryBackupAt: 0,
  };
}

export function normalizeMerchantKey(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .normalize('NFC')
    .toLowerCase()
    .replace(/\(\s*[\d*+\-\s]+\s*\)/g, ' ')
    .replace(/[.,·•|/:;'"!?()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function sanitizeCustomInstruction(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n/g, '\n').trim().slice(0, MAX_CUSTOM_INSTRUCTION_LEN);
}

function sanitizeGoals(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of raw) {
    if (typeof g !== 'string') continue;
    const clean = g.trim().slice(0, MAX_GOAL_TEXT_LEN);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= MAX_MEMORY_GOALS) break;
  }
  return out;
}

function sanitizeNotificationRules(raw: unknown): NotificationRules {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    priorityDebtDue: typeof obj.priorityDebtDue === 'boolean' ? obj.priorityDebtDue : DEFAULT_NOTIFICATION_RULES.priorityDebtDue,
    budgetWarn80: typeof obj.budgetWarn80 === 'boolean' ? obj.budgetWarn80 : DEFAULT_NOTIFICATION_RULES.budgetWarn80,
    recurringBillSoon: typeof obj.recurringBillSoon === 'boolean' ? obj.recurringBillSoon : DEFAULT_NOTIFICATION_RULES.recurringBillSoon,
    quietMode: typeof obj.quietMode === 'boolean' ? obj.quietMode : DEFAULT_NOTIFICATION_RULES.quietMode,
  };
}

function sanitizeMerchantMappings(raw: unknown): Record<string, MerchantMappingEntry> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries: Array<[string, MerchantMappingEntry]> = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = normalizeMerchantKey(k);
    if (!key || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const obj = v as Record<string, unknown>;
    const category = typeof obj.category === 'string' ? obj.category.trim().slice(0, 80) : '';
    const walletId = typeof obj.walletId === 'string' ? obj.walletId.trim().slice(0, 80) : '';
    const updatedAt = Number.isFinite(Number(obj.updatedAt)) ? Math.max(0, Math.round(Number(obj.updatedAt))) : 0;
    if (!category && !walletId) continue;
    entries.push([key, { category, walletId, updatedAt }]);
  }
  entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  const out: Record<string, MerchantMappingEntry> = {};
  for (const [k, v] of entries.slice(0, MAX_MERCHANT_MAPPINGS)) {
    out[k] = v;
  }
  return out;
}

export function sanitizeAiMemory(raw: unknown): AiMemoryRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultAiMemory();
  }
  const obj = raw as Record<string, unknown>;
  const updatedAtNum = Number(obj.memoryUpdatedAt);
  const lastBackupNum = Number(obj.lastMemoryBackupAt);
  return {
    memoryEnabled: Boolean(obj.memoryEnabled),
    novaTone: isValidNovaTone(obj.novaTone) ? obj.novaTone : 'advisor',
    customInstruction: sanitizeCustomInstruction(obj.customInstruction),
    goals: sanitizeGoals(obj.goals),
    merchantMappings: sanitizeMerchantMappings(obj.merchantMappings),
    notificationRules: sanitizeNotificationRules(obj.notificationRules),
    memoryUpdatedAt: Number.isFinite(updatedAtNum) && updatedAtNum > 0 ? Math.round(updatedAtNum) : 0,
    memoryDirty: Boolean(obj.memoryDirty),
    lastMemoryBackupAt: Number.isFinite(lastBackupNum) && lastBackupNum > 0 ? Math.round(lastBackupNum) : 0,
  };
}

export function sanitizeCloudAiMemory(raw: unknown): CloudAiMemoryPayload | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const clean = sanitizeAiMemory(raw);
  return toCloudAiMemoryPayload(clean);
}

// Strict allow-list serialization — guarantees ZERO API keys, passwords, PIN, or session tokens.
export function toCloudAiMemoryPayload(memory: AiMemoryRecord): CloudAiMemoryPayload {
  return {
    memoryEnabled: Boolean(memory.memoryEnabled),
    novaTone: isValidNovaTone(memory.novaTone) ? memory.novaTone : 'advisor',
    customInstruction: sanitizeCustomInstruction(memory.customInstruction),
    goals: sanitizeGoals(memory.goals),
    merchantMappings: sanitizeMerchantMappings(memory.merchantMappings),
    notificationRules: sanitizeNotificationRules(memory.notificationRules),
    memoryUpdatedAt: Number.isFinite(memory.memoryUpdatedAt) && memory.memoryUpdatedAt > 0 ? Math.round(memory.memoryUpdatedAt) : 0,
  };
}

export function readAiMemoryFromStorage(): AiMemoryRecord {
  if (typeof window === 'undefined') return createDefaultAiMemory();
  try {
    const raw = window.localStorage.getItem(AI_MEMORY_STORAGE_KEY);
    if (!raw) return createDefaultAiMemory();
    return sanitizeAiMemory(JSON.parse(raw));
  } catch {
    return createDefaultAiMemory();
  }
}

export function saveAiMemoryToStorage(memory: AiMemoryRecord): AiMemoryRecord {
  const clean = sanitizeAiMemory(memory);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AI_MEMORY_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors
    }
  }
  return clean;
}

export function isAiMemoryActive(isLoggedIn: boolean, memory: AiMemoryRecord | null | undefined): boolean {
  return Boolean(isLoggedIn && memory && memory.memoryEnabled);
}

export function patchAiMemory(
  current: AiMemoryRecord,
  patch: Partial<Pick<AiMemoryRecord, 'memoryEnabled' | 'novaTone' | 'customInstruction' | 'goals' | 'merchantMappings' | 'notificationRules'>>,
  nowMs = Date.now()
): AiMemoryRecord {
  const next = sanitizeAiMemory({
    ...current,
    ...patch,
    ...(patch.customInstruction !== undefined
      ? { customInstruction: sanitizeCustomInstruction(patch.customInstruction) }
      : {}),
    ...(patch.goals !== undefined ? { goals: sanitizeGoals(patch.goals) } : {}),
    ...(patch.merchantMappings !== undefined
      ? { merchantMappings: sanitizeMerchantMappings(patch.merchantMappings) }
      : {}),
    ...(patch.notificationRules !== undefined
      ? { notificationRules: sanitizeNotificationRules(patch.notificationRules) }
      : {}),
    memoryUpdatedAt: Math.max(nowMs, (current.memoryUpdatedAt || 0) + 1),
    memoryDirty: true,
    lastMemoryBackupAt: current.lastMemoryBackupAt,
  });
  return next;
}

export function upsertMerchantMapping(
  current: AiMemoryRecord,
  merchantName: string,
  category: string,
  walletId: string,
  nowMs = Date.now()
): AiMemoryRecord {
  const key = normalizeMerchantKey(merchantName);
  if (!key || key.length < 2) return current;
  const cleanCat = (category || '').trim().slice(0, 80);
  const cleanWallet = (walletId || '').trim().slice(0, 80);
  if (!cleanCat && !cleanWallet) return current;

  const existing = current.merchantMappings[key];
  if (existing && existing.category === cleanCat && existing.walletId === cleanWallet) {
    return current;
  }

  return patchAiMemory(
    current,
    {
      merchantMappings: {
        ...current.merchantMappings,
        [key]: { category: cleanCat, walletId: cleanWallet, updatedAt: nowMs },
      },
    },
    nowMs
  );
}

export function deleteMerchantMapping(
  current: AiMemoryRecord,
  merchantKey: string,
  nowMs = Date.now()
): AiMemoryRecord {
  const key = normalizeMerchantKey(merchantKey);
  if (!key || !(key in current.merchantMappings)) return current;
  const nextMap = { ...current.merchantMappings };
  delete nextMap[key];
  return patchAiMemory(current, { merchantMappings: nextMap }, nowMs);
}

export function lookupMerchantMapping(
  memory: AiMemoryRecord | null | undefined,
  candidates: Array<string | null | undefined>
): { merchantKey: string; entry: MerchantMappingEntry } | null {
  if (!memory || !memory.merchantMappings) return null;
  const keys = Object.keys(memory.merchantMappings);
  if (keys.length === 0) return null;

  const normalizedCandidates = candidates
    .map((c) => normalizeMerchantKey(c))
    .filter((c) => c.length >= 2);
  if (normalizedCandidates.length === 0) return null;

  // 1. Exact match
  for (const cand of normalizedCandidates) {
    if (memory.merchantMappings[cand]) {
      return { merchantKey: cand, entry: memory.merchantMappings[cand] };
    }
  }

  // 2. Longest substring match (min 3 chars to avoid false hits)
  const sortedKeys = [...keys].sort((a, b) => b.length - a.length);
  for (const cand of normalizedCandidates) {
    for (const k of sortedKeys) {
      if (k.length < 3) continue;
      if (cand.includes(k) || (cand.length >= 3 && k.includes(cand))) {
        return { merchantKey: k, entry: memory.merchantMappings[k] };
      }
    }
  }
  return null;
}

export function addMemoryGoal(current: AiMemoryRecord, text: string, nowMs = Date.now()): AiMemoryRecord {
  const clean = (text || '').trim().slice(0, MAX_GOAL_TEXT_LEN);
  if (!clean) return current;
  if (current.goals.some((g) => g.toLowerCase() === clean.toLowerCase())) return current;
  return patchAiMemory(current, { goals: [clean, ...current.goals].slice(0, MAX_MEMORY_GOALS) }, nowMs);
}

export function removeMemoryGoal(current: AiMemoryRecord, index: number, nowMs = Date.now()): AiMemoryRecord {
  if (index < 0 || index >= current.goals.length) return current;
  return patchAiMemory(
    current,
    { goals: current.goals.filter((_, i) => i !== index) },
    nowMs
  );
}

export function resetAiMemoryData(current: AiMemoryRecord, nowMs = Date.now()): AiMemoryRecord {
  return patchAiMemory(
    current,
    {
      customInstruction: '',
      goals: [],
      merchantMappings: {},
    },
    nowMs
  );
}

export function shouldRunHourlyMemoryBackup(params: {
  isLoggedIn: boolean;
  isOnline: boolean;
  memory: AiMemoryRecord;
  nowMs?: number;
}): boolean {
  if (!params.isLoggedIn) return false;
  if (!params.memory.memoryEnabled) return false;
  if (!params.isOnline) return false;
  if (!params.memory.memoryDirty) return false;
  const now = params.nowMs ?? Date.now();
  return now - (params.memory.lastMemoryBackupAt || 0) >= AI_MEMORY_BACKUP_INTERVAL_MS;
}

export function mergeAiMemoryLww(
  local: AiMemoryRecord,
  remoteRaw: unknown
): { merged: AiMemoryRecord; winner: 'local' | 'remote' } {
  const remote = sanitizeCloudAiMemory(remoteRaw);
  if (!remote) {
    return { merged: local, winner: 'local' };
  }
  const localTs = Number(local.memoryUpdatedAt) || 0;
  const remoteTs = Number(remote.memoryUpdatedAt) || 0;
  if (remoteTs > localTs) {
    return {
      winner: 'remote',
      merged: {
        ...remote,
        memoryDirty: false,
        lastMemoryBackupAt: Math.max(local.lastMemoryBackupAt || 0, remoteTs),
      },
    };
  }
  return { merged: local, winner: 'local' };
}

export function markAiMemoryBackedUp(current: AiMemoryRecord, backupMs = Date.now()): AiMemoryRecord {
  return {
    ...current,
    memoryDirty: false,
    lastMemoryBackupAt: backupMs,
  };
}

export function getEffectiveAiGoals(
  memory: AiMemoryRecord | null | undefined,
  savingsGoals: SavingsGoal[]
): string[] {
  const manual = memory?.goals || [];
  const activeSavings = (savingsGoals || [])
    .filter((g) => g.targetAmount > 0 && g.savedAmount < g.targetAmount)
    .slice(0, 5)
    .map((g) => {
      const pct = Math.min(100, Math.round((g.savedAmount / g.targetAmount) * 100));
      return `${g.name}: ${Math.round(g.savedAmount).toLocaleString('en-US')} / ${Math.round(g.targetAmount).toLocaleString('en-US')} Ks (${pct}%)`;
    });

  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of [...manual, ...activeSavings]) {
    const clean = g.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.slice(0, 12);
}

export function computeTopFrequentWalletsAndCategories(
  transactions: Transaction[],
  wallets: Wallet[],
  categories: Category[]
): { frequentWallets: string[]; frequentCategories: string[] } {
  const wCount = new Map<string, number>();
  const cCount = new Map<string, number>();
  for (const tx of transactions.slice(-200)) {
    if (tx.walletId) wCount.set(tx.walletId, (wCount.get(tx.walletId) || 0) + 1);
    if (tx.categoryId) cCount.set(tx.categoryId, (cCount.get(tx.categoryId) || 0) + 1);
  }
  const walletNameById = new Map(wallets.map((w) => [w.id, w.name]));
  const catNameById = new Map(categories.map((c) => [c.id, c.name]));

  const frequentWallets = Array.from(wCount.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => walletNameById.get(id))
    .filter((name): name is string => Boolean(name))
    .slice(0, 5);

  const frequentCategories = Array.from(cCount.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => catNameById.get(id))
    .filter((name): name is string => Boolean(name))
    .slice(0, 6);

  return { frequentWallets, frequentCategories };
}

export function buildNovaPromptMemoryContext(params: {
  memory: AiMemoryRecord;
  savingsGoals: SavingsGoal[];
  transactions: Transaction[];
  wallets: Wallet[];
  categories: Category[];
}): NovaPromptMemoryContext {
  const { frequentWallets, frequentCategories } = computeTopFrequentWalletsAndCategories(
    params.transactions,
    params.wallets,
    params.categories
  );
  return {
    novaTone: params.memory.novaTone,
    customInstruction: sanitizeCustomInstruction(params.memory.customInstruction),
    goals: getEffectiveAiGoals(params.memory, params.savingsGoals),
    frequentWallets,
    frequentCategories,
  };
}

export function buildServerMemoryPromptBlock(raw: unknown): string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return '';
  const obj = raw as Record<string, unknown>;
  const toneId: NovaTone = isValidNovaTone(obj.novaTone) ? obj.novaTone : 'advisor';
  const preset = NOVA_TONE_PRESETS.find((p) => p.id === toneId) || NOVA_TONE_PRESETS[0];
  const custom = sanitizeCustomInstruction(obj.customInstruction);
  const goals = sanitizeGoals(obj.goals).slice(0, 8);
  const wallets = Array.isArray(obj.frequentWallets)
    ? obj.frequentWallets.filter((w): w is string => typeof w === 'string' && w.trim().length > 0).slice(0, 5)
    : [];
  const categories = Array.isArray(obj.frequentCategories)
    ? obj.frequentCategories.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).slice(0, 6)
    : [];

  const lines = [preset.promptRule];
  if (custom) lines.push(`User Custom Instruction: ${custom}`);
  if (goals.length > 0) lines.push(`User Financial Goals: ${goals.join(' | ')}`);
  if (wallets.length > 0) lines.push(`Frequently Used Wallets: ${wallets.join(', ')}`);
  if (categories.length > 0) lines.push(`Frequently Used Categories: ${categories.join(', ')}`);
  return lines.join('\n');
}

// Always formats strictly in Asia/Yangon with Western numerals (0-9)
export function formatYangonDateTime(epochMs: number): string {
  if (!epochMs || !Number.isFinite(epochMs) || epochMs <= 0) return '';
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Yangon',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(new Date(epochMs));
    const map = new Map(parts.map((p) => [p.type, p.value]));
    const yyyy = map.get('year') || '';
    const mm = map.get('month') || '';
    const dd = map.get('day') || '';
    const hh = map.get('hour') || '';
    const min = map.get('minute') || '';
    if (yyyy && mm && dd && hh && min) {
      return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
    }
    return formatter.format(new Date(epochMs));
  } catch {
    return new Date(epochMs).toISOString().slice(0, 16).replace('T', ' ');
  }
}
