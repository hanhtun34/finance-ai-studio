import { isRecognizedThemeId, normalizeThemeId } from './themes';
import { isValidAppIconId } from './appIcons';
import {
  AiConflictDecision,
  AnimatedAvatarId,
  AppDataState,
  AuthSession,
  Debt,
  isValidAnimatedAvatarId,
  PendingSyncConflict,
  RecurringRule,
  SyncConflict,
  SyncConflictOverlapItem,
  SyncConflictSideStats,
  SyncConflictSummaryPayload,
  SyncConflictTrigger,
  SyncErrorReason,
  SyncSidePreview,
  SyncTombstones,
  Transaction,
  Wallet,
} from '../types';
import { computeTotalWalletBalance, computeWalletBalances } from './accounting';
import { preserveWalletIcon } from './icons';
import {
  dedupeCanonicalWallets,
  EMPTY_DEFAULT_WALLETS,
  ensureRequiredDefaultCategories,
  getCanonicalWalletKey,
  hasRealUserRecords,
  isDemoCleared,
  isDemoRecord,
  isWalletDemoOpening,
  stripDemoFromState,
} from '../data/seedData';
import {
  mergeEntryMemory,
  normalizeEntryMemory,
  normalizeTemplates,
} from './entryHelpers';
import { isValidAvatarType, resolveNewestAvatar, type SavedAvatarPreference } from './avatarStorage';
import {
  createDefaultAiMemory,
  mergeAiMemoryLww,
  sanitizeAiMemory,
  sanitizeCloudAiMemory,
  type CloudAiMemoryPayload,
} from './aiMemory';

const ENV_SB_URL = (import.meta.env?.VITE_SUPABASE_URL || '').trim();
const ENV_SB_ANON = (import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();
// Exact Supabase backend & sync format matched from https://hanhtun34.github.io/finance-app/
export const SB_URL = ENV_SB_URL || 'https://byhocfzwlbhzmkusnflx.supabase.co';
export const SB_ANON = ENV_SB_ANON || 'sb_publishable_TTe0Edac7tcvgn77Kns6Vw_ix7AVHXY';

export function getSupabaseConfigStatus(): {
  configured: boolean;
  usingEnv: boolean;
  missingKeys: string[];
} {
  const missingKeys: string[] = [];
  if (!SB_URL) missingKeys.push('VITE_SUPABASE_URL');
  if (!SB_ANON) missingKeys.push('VITE_SUPABASE_ANON_KEY');
  return {
    configured: missingKeys.length === 0,
    usingEnv: Boolean(ENV_SB_URL && ENV_SB_ANON),
    missingKeys,
  };
}

export function isValidAuthSession(session: AuthSession | null | undefined): session is AuthSession {
  return Boolean(
    session &&
      typeof session.access_token === 'string' &&
      session.access_token.trim().length > 0 &&
      session.user &&
      typeof session.user.id === 'string' &&
      session.user.id.trim().length > 0
  );
}

export function canPerformAuthenticatedSync(
  session: AuthSession | null | undefined
): session is AuthSession {
  return getSupabaseConfigStatus().configured && isValidAuthSession(session);
}

export const SB_SESSION_KEY = 'ngweSyncSession';
export const SYNC_TABLE = 'ai_studio_sync';
export const SYNC_ROW_KEY = 'user_id';
export const SYNC_ENVELOPE_KEY = 'finance_web_v1';
export const SAME_BROWSER_SYNC_CHANNEL = 'ngwe_sayin_sync_bc_v1';
const SB_DEVICE_KEY = 'ngweSayinDeviceId';
const SB_META_KEY = 'ngweSyncLiveMeta';
const MAX_TOMBSTONES = 500;
const recentLocalMutationIds = new Set<string>();

export interface SupabaseSyncRow {
  data: Record<string, unknown> | string | null;
  updated_at?: string;
}

export interface FinanceWebV1Envelope {
  app: 'ngwe-sayin-finance-web';
  version: 2;
  rev?: number;
  mutationId?: string;
  savedAt: string;
  deviceId: string;
  deviceName?: string;
  hash: string;
  data: {
    profile: {
      name: string;
      avatarType?: 'icon' | 'animated' | 'photo';
      avatarIcon?: string;
      avatarAnimatedId?: AnimatedAvatarId;
      avatarColor?: string;
      avatarPhotoDataUrl?: string;
      avatarUpdatedAt?: string;
      themeId?: string;
      appIconId?: string;
    };
    wallets: Array<{ id: string; name: string; icon: string; opening: number; color?: string; note?: string; updatedAt?: string; _ts?: number }>;
    txs: Array<{
      id: string;
      type: 'income' | 'expense' | 'transfer';
      amount: number;
      wallet: string;
      to?: string;
      cat?: string;
      date: string;
      created: number;
      updatedAt?: string;
      note: string;
      transactionNo?: string;
      txNo?: string;
      tags?: string[];
      time?: string;
      recurringId?: string;
      debtId?: string;
      _ts?: number;
    }>;
    debts: Array<{
      id: string;
      type?: 'payable' | 'receivable';
      kind?: 'pay' | 'recv';
      name: string;
      amount: number;
      paid: number;
      date?: string;
      dueDate?: string;
      due?: string;
      note?: string;
      wallet?: string;
      linkedTxId?: string;
      transactionNo?: string;
      settled?: boolean;
      updatedAt?: string;
      _ts?: number;
    }>;
    recurring: Array<{
      id: string;
      title?: string;
      name?: string;
      type: 'income' | 'expense' | 'transfer';
      amount: number;
      wallet: string;
      to?: string;
      cat?: string;
      frequency?: 'daily' | 'weekly' | 'monthly' | 'yearly';
      day?: number;
      nextDueDate?: string;
      lastApplied?: string;
      mode?: 'auto' | 'remind';
      active?: boolean;
      note?: string;
      updatedAt?: string;
      _ts?: number;
    }>;
    budget: number;
    payday?: number;
    categories?: AppDataState['categories'];
    tags?: AppDataState['tags'];
    budgets?: AppDataState['budgets'];
    savingsGoals?: AppDataState['savingsGoals'];
    templates?: AppDataState['templates'];
    entryMemory?: AppDataState['entryMemory'];
    aiMemory?: CloudAiMemoryPayload;
    tombstones?: SyncTombstones;
  };
}

// Map legacy Burmese category names from hanhtun34.github.io/finance-app/ to our default category IDs
const LEGACY_CATEGORY_ALIASES: Record<string, string> = {
  'အစားအသောက်': 'c_food',
  'သွားလာရေး': 'c_transport',
  'သယ်ယူပို့ဆောင်ရေး': 'c_transport',
  'ဈေးဝယ်': 'c_shopping',
  'ဘေလ်/ဝန်ဆောင်မှု': 'c_bills',
  'အိမ်လခနှင့်ဘေလ်': 'c_bills',
  'ကျန်းမာရေး': 'c_health',
  'ပညာရေး': 'c_education',
  'ဖျော်ဖြေရေး': 'c_entertain',
  'ကော်ဖီနှင့်အဆာပြေ': 'c_coffee',
  'လစာ': 'c_salary',
  'အလွတ်တန်းဝင်ငွေ': 'c_freelance',
  'ရင်းနှီးမြှုပ်နှံမှုအမြတ်': 'c_invest',
  'လက်ဆောင်/မုန့်ဖိုး': 'c_gift',
  'အခြားဝင်ငွေ': 'c_other_inc',
  'အကြွေးပြန်ရ': 'c_debt_recv',
  'အကြွေးပြန်ရငွေ': 'c_debt_recv',
  'အကြွေးပြန်ဆပ်': 'c_debt_repay',
  'အကြွေးဆပ်ခြင်း': 'c_debt_repay',
  'ငွေချေးပေးခြင်း': 'c_lend',
  'ငွေချေးယူခြင်း': 'c_borrow',
  'အခြား': 'c_other_exp',
  'အထွေထွေ': 'c_other_exp',
};

export function getDeviceId(): string {
  try {
    let id = localStorage.getItem(SB_DEVICE_KEY);
    if (!id) {
      id = 'dev_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      localStorage.setItem(SB_DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'dev_unknown';
  }
}

export function getDeviceName(deviceId?: string): string {
  const suffix = (deviceId || getDeviceId()).replace(/^dev_/, '').slice(0, 4).toUpperCase();
  if (typeof navigator === 'undefined') return `Device-${suffix}`;
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return `iPhone-${suffix}`;
  if (/iPad/i.test(ua)) return `iPad-${suffix}`;
  if (/Android/i.test(ua)) return `Android-${suffix}`;
  if (/Mac/i.test(ua)) return `Mac-${suffix}`;
  if (/Windows/i.test(ua)) return `PC-${suffix}`;
  return `Web-${suffix}`;
}

export function makeMutationId(): string {
  return `mut_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function recordLocalMutationId(mutationId: string): void {
  if (!mutationId) return;
  recentLocalMutationIds.add(mutationId);
  if (recentLocalMutationIds.size > 64) {
    const first = recentLocalMutationIds.values().next().value;
    if (first) recentLocalMutationIds.delete(first);
  }
}

export function isLocalMutationId(mutationId?: string | null): boolean {
  return Boolean(mutationId && recentLocalMutationIds.has(mutationId));
}

export function tombstoneKey(
  collection: 'wallets' | 'transactions' | 'debts' | 'recurringRules' | 'budgets' | 'savingsGoals' | 'categories' | 'tags' | 'templates',
  id: string
): string {
  return `${collection}:${id}`;
}

export function mergeTombstones(a?: SyncTombstones, b?: SyncTombstones): SyncTombstones {
  const out: SyncTombstones = {};
  const apply = (src?: SyncTombstones) => {
    if (!src || typeof src !== 'object') return;
    for (const [k, v] of Object.entries(src)) {
      if (!v || typeof v !== 'object' || typeof v.deletedAt !== 'string') continue;
      const existing = out[k];
      if (!existing) {
        out[k] = { deletedAt: v.deletedAt, rev: v.rev, deviceId: v.deviceId };
      } else {
        const prevMs = Date.parse(existing.deletedAt) || 0;
        const nextMs = Date.parse(v.deletedAt) || 0;
        const prevRev = Number(existing.rev) || 0;
        const nextRev = Number(v.rev) || 0;
        if (nextMs > prevMs || (nextMs === prevMs && nextRev > prevRev)) {
          out[k] = { deletedAt: v.deletedAt, rev: v.rev, deviceId: v.deviceId };
        }
      }
    }
  };
  apply(a);
  apply(b);
  const entries = Object.entries(out);
  if (entries.length <= MAX_TOMBSTONES) return out;
  entries.sort((x, y) => (Date.parse(y[1].deletedAt) || 0) - (Date.parse(x[1].deletedAt) || 0));
  return Object.fromEntries(entries.slice(0, MAX_TOMBSTONES));
}

export function isTombstoned(
  tombstones: SyncTombstones | undefined,
  collection: 'wallets' | 'transactions' | 'debts' | 'recurringRules' | 'budgets' | 'savingsGoals' | 'categories' | 'tags' | 'templates',
  id: string,
  itemUpdatedAt?: string
): boolean {
  if (!tombstones) return false;
  const entry = tombstones[tombstoneKey(collection, id)];
  if (!entry?.deletedAt) return false;
  const delMs = Date.parse(entry.deletedAt) || 0;
  if (!delMs) return false;
  if (!itemUpdatedAt) return true;
  const updMs = Date.parse(itemUpdatedAt) || 0;
  // Tombstone wins unless the item was explicitly re-saved/restored strictly after deletion
  return delMs >= updMs;
}

export function loadSupabaseSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SB_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    return parsed?.access_token && parsed?.user?.id ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSupabaseSession(session: AuthSession | null): void {
  try {
    if (session) localStorage.setItem(SB_SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SB_SESSION_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export interface SyncBaselineMeta {
  userId: string;
  hash: string;
  contentHash?: string;
  savedAt?: string;
  rev?: number;
  lastCheckedAt?: string;
}

export function loadSyncMeta(userId?: string): SyncBaselineMeta | null {
  try {
    const raw = localStorage.getItem(SB_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SyncBaselineMeta;
    if (!parsed || typeof parsed.userId !== 'string') return null;
    if (userId && parsed.userId !== userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSyncMeta(
  userId: string,
  hash: string,
  contentHash?: string,
  savedAt?: string,
  rev?: number,
  lastCheckedAt?: string
): void {
  try {
    const payload: SyncBaselineMeta = {
      userId,
      hash,
      ...(contentHash ? { contentHash } : {}),
      ...(savedAt ? { savedAt } : {}),
      ...(typeof rev === 'number' && Number.isFinite(rev) ? { rev } : {}),
      ...(lastCheckedAt ? { lastCheckedAt } : {}),
    };
    localStorage.setItem(SB_META_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function touchSyncMetaCheckedAt(userId: string, checkedAtIso: string): void {
  try {
    const existing = loadSyncMeta(userId);
    if (!existing) return;
    localStorage.setItem(
      SB_META_KEY,
      JSON.stringify({ ...existing, lastCheckedAt: checkedAtIso })
    );
  } catch {
    // ignore
  }
}

export function computeDataHash(obj: unknown): string {
  const str = JSON.stringify(obj);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function classifySyncError(err: unknown, lang: 'my' | 'en'): {
  reason: SyncErrorReason;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err || '');
  const code = (err as { code?: string } | null)?.code || '';
  const status = (err as { status?: number } | null)?.status;

  if (code === 'SYNC_CONFIG' || /missing supabase configuration/i.test(raw)) {
    return {
      reason: 'config',
      message:
        lang === 'en'
          ? `Supabase settings missing (${raw}). Please configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.`
          : `Supabase ချိတ်ဆက်မှု ဆက်တင် မပြည့်စုံပါ (${raw})။ VITE_SUPABASE_URL နှင့် VITE_SUPABASE_ANON_KEY ကို စစ်ဆေးပါ။`,
    };
  }
  if (code === 'SYNC_CONFLICT' || /SYNC_CONFLICT|conflict/i.test(raw)) {
    return {
      reason: 'conflict',
      message:
        lang === 'en'
          ? 'Cloud data changed on another device. Please pull and resolve conflicts first.'
          : 'Cloud တွင် အခြားစက်မှ အသစ်ပြင်ထားပါသည်။ Cloud မှ ဆွဲယူပြီး ပဋိပက္ခများကို အရင်ရွေးချယ်ပါ။',
    };
  }
  if (
    status === 401 ||
    status === 403 ||
    /401|403|jwt|token|expired|unauthorized|invalid login|permission denied|auth/i.test(raw)
  ) {
    return {
      reason: 'auth',
      message:
        lang === 'en'
          ? `Authentication failed or session expired (${raw || 'HTTP 401'}). Please sign in again.`
          : `အကောင့်ဝင်ရောက်မှု သက်တမ်းကုန်ဆုံး သို့မဟုတ် မှားယွင်းနေပါသည် (${raw || 'HTTP 401'})။ ပြန်လည် Login ဝင်ပေးပါ။`,
    };
  }
  if (
    (typeof status === 'number' && status >= 500) ||
    /\b50[0234]\b|internal server error|bad gateway|service unavailable|gateway timeout/i.test(raw)
  ) {
    return {
      reason: 'server',
      message:
        lang === 'en'
          ? `Cloud server error (${raw || `HTTP ${status || 500}`}). Your data is safe locally — please retry shortly.`
          : `Cloud ဆာဗာ ယာယီအမှား ဖြစ်နေပါသည် (${raw || `HTTP ${status || 500}`})။ စက်တွင်းဒေတာ လုံခြုံနေပါသည် — ခဏအကြာ ပြန်လည်ကြိုးစားပါ။`,
    };
  }
  if (
    code === 'SYNC_NETWORK' ||
    /failed to fetch|networkerror|network request failed|load failed|timeout|abort|econnrefused|offline/i.test(raw)
  ) {
    return {
      reason: 'network',
      message:
        lang === 'en'
          ? `Offline or network connection failed (${raw || 'offline'}). Your real changes are saved safely — check internet and retry.`
          : `အော့ဖ်လိုင်း / အင်တာနက် ချိတ်ဆက်မှု မအောင်မြင်ပါ (${raw || 'offline'})။ ပြောင်းလဲမှုများ စက်တွင်းတွင် လုံခြုံနေပါသည် — အင်တာနက်စစ်ပြီး ပြန်လည်ကြိုးစားပါ။`,
    };
  }
  if (code === 'SYNC_NOT_FOUND' || /not_found|no finance_web_v1/i.test(raw)) {
    return {
      reason: 'not_found',
      message:
        lang === 'en'
          ? 'No finance_web_v1 backup found for this account in Supabase yet.'
          : 'ဤအကောင့်အတွက် Supabase တွင် finance_web_v1 ဒေတာ မရှိသေးပါ။',
    };
  }
  if (code === 'SYNC_FORMAT' || /json|parse|format|invalid payload|object မဟုတ်ပါ/i.test(raw)) {
    return {
      reason: 'format',
      message:
        lang === 'en'
          ? `Cloud data format could not be parsed: ${raw}`
          : `Cloud ဒေတာပုံစံကို ဖတ်မရပါ: ${raw}`,
    };
  }
  return {
    reason: 'unknown',
    message: raw || (lang === 'en' ? 'Unknown sync error.' : 'အမည်မသိ Sync အမှား ဖြစ်ပွားပါသည်။'),
  };
}

async function sbFetch(path: string, session: AuthSession | null, opts: RequestInit = {}) {
  const cfg = getSupabaseConfigStatus();
  if (!cfg.configured) {
    const cfgErr = new Error(
      `Missing Supabase configuration: ${cfg.missingKeys.join(', ')}`
    ) as Error & { code?: string };
    cfgErr.code = 'SYNC_CONFIG';
    throw cfgErr;
  }
  const isAuthEndpoint = path.startsWith('/auth/v1/');
  if (!isAuthEndpoint && !isValidAuthSession(session)) {
    const authErr = new Error(
      'Authenticated session required for Supabase sync.'
    ) as Error & { code?: string };
    authErr.code = 'SYNC_AUTH_REQUIRED';
    throw authErr;
  }
  const headers: Record<string, string> = {
    apikey: SB_ANON,
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) || {}),
  };
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  let r: Response;
  try {
    r = await fetch(SB_URL + path, { ...opts, headers });
  } catch (e) {
    const netErr = new Error(e instanceof Error ? e.message : 'Failed to fetch') as Error & { code?: string };
    netErr.code = 'SYNC_NETWORK';
    throw netErr;
  }
  const tx = await r.text();
  let j: Record<string, unknown> | Array<Record<string, unknown>> | null = null;
  if (tx) {
    try {
      j = JSON.parse(tx);
    } catch {
      const fmtErr = new Error(`Non-JSON response (HTTP ${r.status})`) as Error & { code?: string; status?: number };
      fmtErr.code = r.ok ? 'SYNC_FORMAT' : undefined;
      fmtErr.status = r.status;
      if (r.ok) throw fmtErr;
    }
  }
  if (!r.ok) {
    const errObj = j && !Array.isArray(j) ? j : null;
    const msg =
      String(errObj?.msg || errObj?.message || errObj?.error_description || errObj?.error || '') ||
      `HTTP ${r.status}`;
    const httpErr = new Error(msg) as Error & { status?: number };
    httpErr.status = r.status;
    throw httpErr;
  }
  return j;
}

export async function sbFetchWithRefresh(
  path: string,
  session: AuthSession,
  onSessionUpdate: (s: AuthSession) => void,
  opts: RequestInit = {},
  retried = false
) {
  try {
    return await sbFetch(path, session, opts);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const status = (e as { status?: number } | null)?.status;
    if (!retried && session.refresh_token && (status === 401 || /401|jwt|token|expired/i.test(msg))) {
      try {
        const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: { apikey: SB_ANON, 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: session.refresh_token }),
        });
        const j = await r.json().catch(() => null);
        if (r.ok && j?.access_token) {
          const next: AuthSession = {
            access_token: j.access_token,
            refresh_token: j.refresh_token || session.refresh_token,
            user: j.user || session.user,
          };
          saveSupabaseSession(next);
          onSessionUpdate(next);
          return sbFetchWithRefresh(path, next, onSessionUpdate, opts, true);
        }
      } catch {
        // fall through to throw original error
      }
    }
    throw e;
  }
}

export async function supabaseSignAuth(
  email: string,
  password: string,
  isSignup: boolean
): Promise<{ ok: boolean; session?: AuthSession; message?: string; error?: string }> {
  try {
    const j = (await sbFetch(
      isSignup ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password',
      null,
      {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      }
    )) as Record<string, unknown> | null;

    if (isSignup && !j?.access_token) {
      return {
        ok: true,
        message: 'အကောင့်ဖွင့်ပြီးပါပြီ — အီးမေးလ် အတည်ပြုပြီးမှ Login ဝင်ပေးပါ။',
      };
    }

    const session: AuthSession = {
      access_token: String(j?.access_token || ''),
      refresh_token: String(j?.refresh_token || ''),
      user: (j?.user as AuthSession['user']) || { id: '', email },
    };
    saveSupabaseSession(session);
    return { ok: true, session };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Supabase auth failed' };
  }
}

export async function supabaseLogout(session: AuthSession | null): Promise<void> {
  if (session) {
    try {
      await sbFetch('/auth/v1/logout', session, { method: 'POST' });
    } catch {
      // ignore offline logout
    }
  }
  saveSupabaseSession(null);
}

// Compute next due date for a legacy recurring rule using `day` (1-28)
function computeNextDueDateFromDay(dayNum: number, lastApplied?: string): string {
  const day = Math.max(1, Math.min(28, Math.round(dayNum) || 1));
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const pad = (n: number) => String(n).padStart(2, '0');
  const currentMonthKey = `${y}-${pad(m + 1)}`;
  if (lastApplied && lastApplied.slice(0, 7) >= currentMonthKey) {
    const next = new Date(y, m + 1, day);
    return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
  }
  const candidate = new Date(y, m, day);
  return `${candidate.getFullYear()}-${pad(candidate.getMonth() + 1)}-${pad(candidate.getDate())}`;
}

function toIsoTimestamp(val: unknown, fallback: string): string {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    const ms = Date.parse(val);
    if (!Number.isNaN(ms)) return new Date(ms).toISOString();
  }
  return fallback;
}

function hasFinanceCollections(obj: Record<string, unknown>): boolean {
  return (
    Array.isArray(obj.wallets) ||
    Array.isArray(obj.txs) ||
    Array.isArray(obj.transactions) ||
    Array.isArray(obj.debts) ||
    Array.isArray(obj.recurring) ||
    Array.isArray(obj.recurringRules) ||
    Array.isArray(obj.budgets) ||
    Array.isArray(obj.savingsGoals)
  );
}

export type ExtractPayloadResult =
  | {
      status: 'ok';
      payload: Record<string, unknown>;
      savedAt: string | null;
      variant: string;
      warnings: string[];
    }
  | {
      status: 'not_found';
      warnings: string[];
    }
  | {
      status: 'format_error';
      error: string;
      warnings: string[];
    };

// Handles ALL envelope/format variants from both this app and https://hanhtun34.github.io/finance-app/
export function extractFinanceWebV1Payload(row: SupabaseSyncRow | null): ExtractPayloadResult {
  const warnings: string[] = [];
  if (!row) return { status: 'not_found', warnings };

  let rowData: unknown = row.data;
  if (typeof rowData === 'string') {
    try {
      rowData = JSON.parse(rowData);
      warnings.push('Parsed stringified row.data JSON');
    } catch (e) {
      return {
        status: 'format_error',
        error: `row.data JSON parse error: ${e instanceof Error ? e.message : String(e)}`,
        warnings,
      };
    }
  }

  if (!rowData || typeof rowData !== 'object' || Array.isArray(rowData)) {
    return { status: 'not_found', warnings };
  }

  const root = rowData as Record<string, unknown>;
  let rawSlot: unknown =
    root.finance_web_v1 ?? root.financeWebV1 ?? root.finance_data ?? root.backup ?? null;
  let variant = 'envelope';

  if (rawSlot === null) {
    if (hasFinanceCollections(root)) {
      rawSlot = root;
      variant = 'raw_root';
    } else {
      return { status: 'not_found', warnings };
    }
  }

  if (typeof rawSlot === 'string') {
    try {
      rawSlot = JSON.parse(rawSlot);
      warnings.push('Parsed stringified finance_web_v1 JSON');
    } catch (e) {
      return {
        status: 'format_error',
        error: `finance_web_v1 JSON parse error: ${e instanceof Error ? e.message : String(e)}`,
        warnings,
      };
    }
  }

  if (!rawSlot || typeof rawSlot !== 'object' || Array.isArray(rawSlot)) {
    return {
      status: 'format_error',
      error: 'finance_web_v1 is not a valid object',
      warnings,
    };
  }

  const slotObj = rawSlot as Record<string, unknown>;
  const savedAt =
    typeof slotObj.savedAt === 'string'
      ? slotObj.savedAt
      : typeof row.updated_at === 'string'
      ? row.updated_at
      : null;

  // Variant 1: v2/v1 envelope with .data object
  if (slotObj.data && typeof slotObj.data === 'object' && !Array.isArray(slotObj.data)) {
    const inner = slotObj.data as Record<string, unknown>;
    if (hasFinanceCollections(inner)) {
      const ver = slotObj.version ? `v${slotObj.version}` : 'v1';
      return { status: 'ok', payload: inner, savedAt, variant: `finance_web_v1_${ver}`, warnings };
    }
    // Defensive double-nested .data.data
    if (inner.data && typeof inner.data === 'object' && !Array.isArray(inner.data)) {
      const inner2 = inner.data as Record<string, unknown>;
      if (hasFinanceCollections(inner2)) {
        warnings.push('Unwrapped double-nested data.data envelope');
        return { status: 'ok', payload: inner2, savedAt, variant: 'finance_web_v1_nested', warnings };
      }
    }
    // Envelope exists with empty data object (e.g. brand new backup with 0 records)
    return { status: 'ok', payload: inner, savedAt, variant: 'finance_web_v1_empty', warnings };
  }

  // Variant 2: Direct raw payload inside finance_web_v1 without outer .data wrapper
  if (hasFinanceCollections(slotObj)) {
    return {
      status: 'ok',
      payload: slotObj,
      savedAt,
      variant: variant === 'raw_root' ? 'raw_root' : 'finance_web_v1_flat',
      warnings,
    };
  }

  return {
    status: 'format_error',
    error: `Unrecognized finance_web_v1 keys: ${Object.keys(slotObj).slice(0, 8).join(', ')}`,
    warnings,
  };
}

// Convert our internal AppDataState -> exact finance_web_v1 payload
// NEVER includes API keys, PIN, hiddenNotes, OR demo records!
export function toFinanceWebV1Envelope(
  state: AppDataState,
  meta?: { rev?: number; mutationId?: string; deviceId?: string; deviceName?: string }
): FinanceWebV1Envelope {
  const catNameById = new Map(state.categories.map((c) => [c.id, c.name]));
  const realBudgets = state.budgets.filter((b) => !isDemoRecord(b as unknown as Record<string, unknown> & { id: string; isDemo?: boolean }, 'budgets'));
  const realTxs = state.transactions.filter((t) => !isDemoRecord(t as unknown as Record<string, unknown> & { id: string; isDemo?: boolean }, 'transactions'));
  const realDebts = state.debts.filter((d) => !isDemoRecord(d as unknown as Record<string, unknown> & { id: string; isDemo?: boolean }, 'debts'));
  const realRecurring = state.recurringRules.filter((r) => !isDemoRecord(r as unknown as Record<string, unknown> & { id: string; isDemo?: boolean }, 'recurringRules'));
  const realTags = state.tags.filter((t) => !isDemoRecord(t as unknown as Record<string, unknown> & { id: string; isDemo?: boolean }, 'tags'));
  const realGoals = state.savingsGoals.filter((g) => !isDemoRecord(g as unknown as Record<string, unknown> & { id: string; isDemo?: boolean }, 'savingsGoals'));

  const totalBudget = realBudgets.reduce((s, b) => s + (Number(b.monthlyLimit) || 0), 0);

  const rawPhoto = state.settings.avatarPhotoDataUrl;
  const syncablePhoto =
    typeof rawPhoto === 'string' && rawPhoto.length > 0 && rawPhoto.length <= 40000
      ? rawPhoto
      : undefined;

  const tombstones = state.tombstones && Object.keys(state.tombstones).length > 0 ? mergeTombstones(state.tombstones) : undefined;
  const deviceId = meta?.deviceId || getDeviceId();

  const safeData: FinanceWebV1Envelope['data'] = {
    profile: {
      name:
        state.settings.profileName ||
        state.settings.syncAccountName ||
        state.settings.syncAccountEmail?.split('@')[0] ||
        'User',
      ...(state.settings.avatarType ? { avatarType: state.settings.avatarType } : {}),
      ...(state.settings.avatarIcon ? { avatarIcon: state.settings.avatarIcon } : {}),
      ...(isValidAnimatedAvatarId(state.settings.avatarAnimatedId)
        ? { avatarAnimatedId: state.settings.avatarAnimatedId }
        : {}),
      ...(state.settings.avatarColor ? { avatarColor: state.settings.avatarColor } : {}),
      ...(state.settings.avatarUpdatedAt ? { avatarUpdatedAt: state.settings.avatarUpdatedAt } : {}),
      ...(state.settings.themeId && isRecognizedThemeId(state.settings.themeId) ? { themeId: normalizeThemeId(state.settings.themeId) } : {}),
      ...(state.settings.appIconId && isValidAppIconId(state.settings.appIconId) ? { appIconId: state.settings.appIconId } : {}),
      ...(syncablePhoto ? { avatarPhotoDataUrl: syncablePhoto } : {}),
    },
    wallets: state.wallets.map((w) => ({
      id: w.id,
      name: w.name,
      icon: preserveWalletIcon(w.icon),
      // Never push unmodified demo opening balances to cloud
      opening: isWalletDemoOpening(w) ? 0 : Number(w.openingBalance) || 0,
      color: w.color,
      note: w.note || '',
      updatedAt: w.updatedAt || w.createdAt,
      _ts: Date.parse(w.updatedAt || w.createdAt) || Date.now(),
    })),
    txs: realTxs.map((t) => ({
      id: t.id,
      type: t.type,
      amount: Number(t.amount) || 0,
      wallet: t.walletId,
      to: t.toWalletId,
      cat: t.categoryId ? catNameById.get(t.categoryId) || t.categoryId : undefined,
      date: t.date,
      time: t.time,
      created: Date.parse(t.createdAt) || Date.parse(`${t.date}T${t.time || '00:00'}:00`) || Date.now(),
      updatedAt: t.updatedAt,
      _ts: Date.parse(t.updatedAt) || Date.now(),
      note: t.note || '',
      transactionNo: (t.transactionNo ?? t.txNo ?? '').trim() || undefined,
      tags: t.tagIds || [],
      recurringId: t.linkedRecurringId,
      debtId: t.linkedDebtId,
    })),
    debts: realDebts.map((d) => ({
      id: d.id,
      type: d.type,
      kind: d.type === 'receivable' ? 'recv' : 'pay',
      name: d.person,
      amount: Number(d.amount) || 0,
      paid: Number(d.paidAmount) || 0,
      date: d.date,
      dueDate: d.dueDate,
      due: d.dueDate,
      note: d.note || '',
      wallet: d.walletId,
      linkedTxId: d.linkedTxId,
      transactionNo: d.transactionNo?.trim() || undefined,
      settled: d.settled,
      updatedAt: d.updatedAt,
      _ts: Date.parse(d.updatedAt) || Date.now(),
    })),
    recurring: realRecurring.map((r) => ({
      id: r.id,
      title: r.title,
      name: r.title,
      type: r.type,
      amount: Number(r.amount) || 0,
      wallet: r.walletId,
      to: r.toWalletId,
      cat: r.categoryId ? catNameById.get(r.categoryId) || r.categoryId : undefined,
      frequency: r.frequency,
      day: Math.min(28, Math.max(1, Number((r.nextDueDate || '').slice(8, 10)) || 1)),
      nextDueDate: r.nextDueDate,
      lastApplied: r.lastPostedDate,
      mode: r.mode,
      active: r.active,
      note: r.note || '',
      updatedAt: r.updatedAt || r.createdAt,
      _ts: Date.parse(r.updatedAt || r.createdAt) || Date.now(),
    })),
    budget: totalBudget,
    payday: state.settings.salaryDay,
    categories: state.categories,
    tags: realTags,
    budgets: realBudgets,
    savingsGoals: realGoals,
    ...(state.templates && state.templates.length > 0 ? { templates: state.templates } : {}),
    ...(state.entryMemory && (state.entryMemory.recentNotes?.length > 0 || Object.keys(state.entryMemory.byType || {}).length > 0)
      ? { entryMemory: state.entryMemory }
      : {}),
    ...(state.aiMemory && state.aiMemory.memoryUpdatedAt > 0
      ? { aiMemory: sanitizeCloudAiMemory(state.aiMemory) }
      : {}),
    ...(tombstones ? { tombstones } : {}),
  };

  return {
    app: 'ngwe-sayin-finance-web',
    version: 2,
    ...(typeof meta?.rev === 'number' && Number.isFinite(meta.rev) ? { rev: Math.max(1, Math.round(meta.rev)) } : {}),
    ...(meta?.mutationId ? { mutationId: meta.mutationId } : {}),
    savedAt: new Date().toISOString(),
    deviceId,
    deviceName: meta?.deviceName || getDeviceName(deviceId),
    hash: computeDataHash(safeData),
    data: safeData,
  };
}

// Convert remote finance_web_v1 (either v2 or legacy hanhtun34.github.io/finance-app/) -> normalized records
export function fromFinanceWebV1Data(
  remote: Record<string, unknown>,
  existing: AppDataState
): {
  wallets: Wallet[];
  transactions: Transaction[];
  debts: Debt[];
  recurringRules: RecurringRule[];
  categories: AppDataState['categories'];
  tags: AppDataState['tags'];
  budgets: AppDataState['budgets'];
  savingsGoals: AppDataState['savingsGoals'];
  templates: NonNullable<AppDataState['templates']>;
  entryMemory?: AppDataState['entryMemory'];
  aiMemory?: CloudAiMemoryPayload;
  tombstones: SyncTombstones;
  warnings: string[];
} {
  const warnings: string[] = [];
  const catByName = new Map(existing.categories.map((c) => [c.name.toLowerCase(), c.id]));
  const catById = new Set(existing.categories.map((c) => c.id));
  const nowIso = new Date().toISOString();

  const resolveCategoryId = (rawCat: unknown, txType: string): string | undefined => {
    if (txType === 'transfer') return undefined;
    const str = typeof rawCat === 'string' ? rawCat.trim() : '';
    if (!str) return undefined;
    if (catById.has(str)) return str;
    if (catByName.has(str.toLowerCase())) return catByName.get(str.toLowerCase());
    if (LEGACY_CATEGORY_ALIASES[str]) return LEGACY_CATEGORY_ALIASES[str];
    return txType === 'income' ? 'c_other_inc' : 'c_other_exp';
  };

  const rawWallets = Array.isArray(remote.wallets) ? remote.wallets : [];
  const wallets: Wallet[] = [];
  for (let i = 0; i < rawWallets.length; i++) {
    const w = rawWallets[i] as Record<string, unknown> | null;
    if (!w || typeof w !== 'object') {
      warnings.push(`Skipped invalid wallet #${i + 1}`);
      continue;
    }
    const id = String(w.id || `w_rem_${i}`);
    const opening = Number(w.opening ?? w.openingBalance ?? 0);
    wallets.push({
      id,
      name: String(w.name || id),
      icon: preserveWalletIcon(typeof w.icon === 'string' ? w.icon : undefined),
      color: typeof w.color === 'string' && w.color ? w.color : '#22D3EE',
      openingBalance: Number.isFinite(opening) ? opening : 0,
      note: typeof w.note === 'string' ? w.note : '',
      isDefault: Boolean(w.isDefault),
      demoOpeningApplied: typeof w.demoOpeningApplied === 'boolean' ? w.demoOpeningApplied : undefined,
      createdAt: toIsoTimestamp(w.createdAt ?? w._ts, nowIso),
      ...(w.updatedAt || w._ts ? { updatedAt: toIsoTimestamp(w.updatedAt ?? w._ts, nowIso) } : {}),
    });
  }

  const fallbackWalletId = wallets[0]?.id || existing.wallets[0]?.id || 'w_cash';

  const rawTxs = Array.isArray(remote.txs)
    ? remote.txs
    : Array.isArray(remote.transactions)
    ? remote.transactions
    : [];
  const transactions: Transaction[] = [];
  for (let i = 0; i < rawTxs.length; i++) {
    const t = rawTxs[i] as Record<string, unknown> | null;
    if (!t || typeof t !== 'object') {
      warnings.push(`Skipped invalid transaction #${i + 1}`);
      continue;
    }
    const amt = Number(t.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      warnings.push(`Skipped tx ${String(t.id || i + 1)}: invalid amount`);
      continue;
    }
    const txType: Transaction['type'] =
      t.type === 'income' || t.type === 'expense' || t.type === 'transfer' ? t.type : 'expense';
    const dRaw = typeof t.date === 'string' ? t.date.trim() : '';
    const dStr = /^\d{4}-\d{2}-\d{2}/.test(dRaw) ? dRaw.slice(0, 10) : nowIso.slice(0, 10);
    const createdIso = toIsoTimestamp(t.created ?? t.createdAt, `${dStr}T09:00:00.000Z`);
    const updatedIso = toIsoTimestamp(t.updatedAt ?? t._ts ?? t.created, createdIso);
    const timeStr =
      typeof t.time === 'string' && /^\d{2}:\d{2}/.test(t.time)
        ? t.time.slice(0, 5)
        : new Date(createdIso).toTimeString().slice(0, 5);

    transactions.push({
      id: String(t.id || `tx_rem_${i}_${dStr}`),
      type: txType,
      amount: amt,
      walletId: String(t.wallet ?? t.walletId ?? fallbackWalletId),
      toWalletId: t.to || t.toWalletId ? String(t.to ?? t.toWalletId) : undefined,
      categoryId: resolveCategoryId(t.cat ?? t.categoryId, txType),
      date: dStr,
      time: timeStr,
      note: String(t.note || ''),
      transactionNo: (() => {
        const val =
          typeof t.transactionNo === 'string'
            ? t.transactionNo.trim()
            : typeof t.txNo === 'string'
            ? t.txNo.trim()
            : '';
        return val || undefined;
      })(),
      txNo: (() => {
        const val =
          typeof t.transactionNo === 'string'
            ? t.transactionNo.trim()
            : typeof t.txNo === 'string'
            ? t.txNo.trim()
            : '';
        return val || undefined;
      })(),
      tagIds: Array.isArray(t.tags)
        ? t.tags.map(String)
        : Array.isArray(t.tagIds)
        ? t.tagIds.map(String)
        : [],
      linkedRecurringId:
        typeof t.recurringId === 'string'
          ? t.recurringId
          : typeof t.linkedRecurringId === 'string'
          ? t.linkedRecurringId
          : undefined,
      linkedDebtId:
        typeof t.debtId === 'string'
          ? t.debtId
          : typeof t.linkedDebtId === 'string'
          ? t.linkedDebtId
          : undefined,
      isDemo: typeof t.isDemo === 'boolean' ? t.isDemo : undefined,
      createdAt: createdIso,
      updatedAt: updatedIso,
    });
  }

  const rawDebts = Array.isArray(remote.debts) ? remote.debts : [];
  const debts: Debt[] = [];
  for (let i = 0; i < rawDebts.length; i++) {
    const d = rawDebts[i] as Record<string, unknown> | null;
    if (!d || typeof d !== 'object') {
      warnings.push(`Skipped invalid debt #${i + 1}`);
      continue;
    }
    const amt = Number(d.amount);
    if (!Number.isFinite(amt) || amt < 0) {
      warnings.push(`Skipped debt ${String(d.id || i + 1)}: invalid amount`);
      continue;
    }
    const paid = Number(d.paid ?? d.paidAmount ?? 0);
    const kind = d.type === 'receivable' || d.kind === 'recv' ? 'receivable' : 'payable';
    const dueRaw = typeof d.dueDate === 'string' && d.dueDate ? d.dueDate : typeof d.due === 'string' ? d.due : '';
    const dueDate = /^\d{4}-\d{2}-\d{2}/.test(dueRaw) ? dueRaw.slice(0, 10) : nowIso.slice(0, 10);
    const upd = toIsoTimestamp(d.updatedAt ?? d._ts, nowIso);
    debts.push({
      id: String(d.id || `d_rem_${i}`),
      type: kind,
      person: String(d.name ?? d.person ?? 'Unknown'),
      amount: amt,
      paidAmount: Number.isFinite(paid) ? Math.min(amt, Math.max(0, paid)) : 0,
      date:
        typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d.date)
          ? d.date.slice(0, 10)
          : undefined,
      dueDate,
      note: typeof d.note === 'string' ? d.note : '',
      walletId:
        typeof d.wallet === 'string' && d.wallet
          ? d.wallet
          : typeof d.walletId === 'string' && d.walletId
          ? d.walletId
          : undefined,
      linkedTxId:
        typeof d.linkedTxId === 'string' && d.linkedTxId
          ? d.linkedTxId
          : typeof d.linkedTransactionId === 'string' && d.linkedTransactionId
          ? d.linkedTransactionId
          : undefined,
      transactionNo: typeof d.transactionNo === 'string' && d.transactionNo.trim() ? d.transactionNo.trim() : undefined,
      settled: Boolean(d.settled || (Number.isFinite(paid) && paid >= amt && amt > 0)),
      payments: Array.isArray(d.payments) ? (d.payments as Debt['payments']) : [],
      isDemo: typeof d.isDemo === 'boolean' ? d.isDemo : undefined,
      createdAt: toIsoTimestamp(d.createdAt ?? upd, upd),
      updatedAt: upd,
    });
  }

  const rawRecurring = Array.isArray(remote.recurring)
    ? remote.recurring
    : Array.isArray(remote.recurringRules)
    ? remote.recurringRules
    : [];
  const recurringRules: RecurringRule[] = [];
  for (let i = 0; i < rawRecurring.length; i++) {
    const r = rawRecurring[i] as Record<string, unknown> | null;
    if (!r || typeof r !== 'object') {
      warnings.push(`Skipped invalid recurring rule #${i + 1}`);
      continue;
    }
    const amt = Number(r.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      warnings.push(`Skipped recurring ${String(r.id || i + 1)}: invalid amount`);
      continue;
    }
    const rType: RecurringRule['type'] =
      r.type === 'income' || r.type === 'transfer' ? r.type : 'expense';
    const nextDue =
      typeof r.nextDueDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(r.nextDueDate)
        ? r.nextDueDate.slice(0, 10)
        : computeNextDueDateFromDay(Number(r.day) || 1, typeof r.lastApplied === 'string' ? r.lastApplied : undefined);
    const freq: RecurringRule['frequency'] =
      r.frequency === 'daily' || r.frequency === 'weekly' || r.frequency === 'yearly'
        ? r.frequency
        : 'monthly';
    recurringRules.push({
      id: String(r.id || `r_rem_${i}`),
      title: String(r.title ?? r.name ?? 'Recurring'),
      type: rType,
      amount: amt,
      walletId: String(r.wallet ?? r.walletId ?? fallbackWalletId),
      toWalletId: r.to || r.toWalletId ? String(r.to ?? r.toWalletId) : undefined,
      categoryId: resolveCategoryId(r.cat ?? r.categoryId, rType),
      frequency: freq,
      nextDueDate: nextDue,
      lastPostedDate: typeof r.lastApplied === 'string' ? r.lastApplied : typeof r.lastPostedDate === 'string' ? r.lastPostedDate : undefined,
      mode: r.mode === 'auto' ? 'auto' : 'remind',
      active: r.active !== false,
      note: typeof r.note === 'string' ? r.note : '',
      tagIds: Array.isArray(r.tagIds) ? r.tagIds.map(String) : [],
      isDemo: typeof r.isDemo === 'boolean' ? r.isDemo : undefined,
      createdAt: toIsoTimestamp(r.createdAt ?? r._ts, nowIso),
      updatedAt: toIsoTimestamp(r.updatedAt ?? r._ts ?? r.createdAt, nowIso),
    });
  }

  return {
    wallets,
    transactions,
    debts,
    recurringRules,
    categories: Array.isArray(remote.categories) ? (remote.categories as AppDataState['categories']) : [],
    tags: Array.isArray(remote.tags) ? (remote.tags as AppDataState['tags']) : [],
    budgets: Array.isArray(remote.budgets) ? (remote.budgets as AppDataState['budgets']) : [],
    savingsGoals: Array.isArray(remote.savingsGoals) ? (remote.savingsGoals as AppDataState['savingsGoals']) : [],
    templates: normalizeTemplates(remote.templates),
    entryMemory: remote.entryMemory ? normalizeEntryMemory(remote.entryMemory) : undefined,
    aiMemory: remote.aiMemory ? sanitizeCloudAiMemory(remote.aiMemory) : undefined,
    tombstones: mergeTombstones(
      remote.tombstones && typeof remote.tombstones === 'object' && !Array.isArray(remote.tombstones)
        ? (remote.tombstones as SyncTombstones)
        : undefined
    ),
    warnings,
  };
}

function parseRowDataObject(data: SupabaseSyncRow['data'] | undefined): Record<string, unknown> {
  if (!data) return {};
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? { ...(parsed as Record<string, unknown>) }
        : {};
    } catch {
      return {};
    }
  }
  if (typeof data === 'object' && !Array.isArray(data)) {
    return { ...data };
  }
  return {};
}

export const SYNC_POLL_INTERVAL_MS = 60_000;
export const SYNC_FOCUS_STALE_MS = 60_000;
export const SYNC_PUSH_DEBOUNCE_MS = 3_000;
export const LIGHT_CHECK_SELECT =
  `updated_at,rev:data->${SYNC_ENVELOPE_KEY}->>rev,hash:data->${SYNC_ENVELOPE_KEY}->>hash,mutationId:data->${SYNC_ENVELOPE_KEY}->>mutationId,deviceId:data->${SYNC_ENVELOPE_KEY}->>deviceId,savedAt:data->${SYNC_ENVELOPE_KEY}->>savedAt`;
export const LIGHT_CHECK_FALLBACK_SELECT = 'updated_at';

export interface RemoteLightMeta {
  exists: boolean;
  rev: number | null;
  hash: string | null;
  updatedAt: string | null;
  savedAt: string | null;
  mutationId: string | null;
  deviceId: string | null;
  selectUsed: string;
  fallbackFull?: boolean;
}

export function parseLightMetaRow(
  row: Record<string, unknown> | null | undefined,
  selectUsed: string = LIGHT_CHECK_SELECT
): RemoteLightMeta {
  if (!row || typeof row !== 'object') {
    return {
      exists: false,
      rev: null,
      hash: null,
      updatedAt: null,
      savedAt: null,
      mutationId: null,
      deviceId: null,
      selectUsed,
    };
  }
  const rawRev = row.rev;
  const parsedRev =
    rawRev !== null && rawRev !== undefined && rawRev !== '' && Number.isFinite(Number(rawRev))
      ? Math.max(0, Math.round(Number(rawRev)))
      : null;
  const strOrNull = (val: unknown): string | null =>
    typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
  return {
    exists: true,
    rev: parsedRev,
    hash: strOrNull(row.hash),
    updatedAt: strOrNull(row.updated_at),
    savedAt: strOrNull(row.savedAt) ?? strOrNull(row.updated_at),
    mutationId: strOrNull(row.mutationId),
    deviceId: strOrNull(row.deviceId),
    selectUsed,
  };
}

export function hasRemoteChanged(
  remote: RemoteLightMeta,
  baseline: { rev?: number | null; hash?: string | null; savedAt?: string | null } | null | undefined
): boolean {
  if (remote.fallbackFull) return true;
  if (!remote.exists) return false;
  // No local baseline yet (e.g., first login/boot) -> do one full pull
  if (!baseline || (!baseline.hash && baseline.rev == null && !baseline.savedAt)) return true;

  if (remote.hash && baseline.hash) {
    if (remote.hash !== baseline.hash) return true;
    if (remote.rev != null && baseline.rev != null && remote.rev > baseline.rev) return true;
    return false;
  }
  if (remote.rev != null && baseline.rev != null) {
    return remote.rev !== baseline.rev;
  }
  if (remote.updatedAt && baseline.savedAt) {
    const remoteMs = Date.parse(remote.updatedAt);
    const baseMs = Date.parse(baseline.savedAt);
    if (Number.isFinite(remoteMs) && Number.isFinite(baseMs)) {
      return remoteMs !== baseMs;
    }
    return remote.updatedAt !== baseline.savedAt;
  }
  return true;
}

export function shouldCheckOnFocus(
  lastLightCheckAtMs: number,
  nowMs: number = Date.now(),
  staleMs: number = SYNC_FOCUS_STALE_MS
): boolean {
  if (!lastLightCheckAtMs || !Number.isFinite(lastLightCheckAtMs) || lastLightCheckAtMs <= 0) {
    return true;
  }
  return nowMs - lastLightCheckAtMs >= staleMs;
}

export function shouldSkipUnchangedPush(
  localContentHash: string,
  lastPushedContentHash: string | null | undefined
): boolean {
  return Boolean(localContentHash && lastPushedContentHash && localContentHash === lastPushedContentHash);
}

export function shouldIgnoreRealtimeEvent(
  payload: {
    source: 'postgres_changes' | 'broadcast';
    rev?: number;
    hash?: string;
    deviceId?: string;
    mutationId?: string;
  },
  selfDeviceId: string,
  baseline: { rev?: number | null; hash?: string | null } | null | undefined
): boolean {
  if (payload.deviceId && selfDeviceId && payload.deviceId === selfDeviceId) return true;
  if (payload.mutationId && isLocalMutationId(payload.mutationId)) return true;
  if (payload.hash && baseline?.hash && payload.hash === baseline.hash) return true;
  if (
    !payload.hash &&
    typeof payload.rev === 'number' &&
    typeof baseline?.rev === 'number' &&
    payload.rev <= baseline.rev
  ) {
    return true;
  }
  return false;
}

export function extractPostgresChangesMeta(payload: Record<string, unknown> | undefined): {
  rev?: number;
  hash?: string;
  deviceId?: string;
  mutationId?: string;
  updatedAt?: string;
} {
  if (!payload || typeof payload !== 'object') return {};
  const dataWrap =
    payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
      ? (payload.data as Record<string, unknown>)
      : payload;
  const record =
    dataWrap.record && typeof dataWrap.record === 'object' && !Array.isArray(dataWrap.record)
      ? (dataWrap.record as Record<string, unknown>)
      : null;
  if (!record) return {};
  const updatedAt = typeof record.updated_at === 'string' ? record.updated_at : undefined;
  const rowData = parseRowDataObject(record.data as SupabaseSyncRow['data']);
  let slot: unknown = rowData[SYNC_ENVELOPE_KEY] ?? null;
  if (typeof slot === 'string') {
    try {
      slot = JSON.parse(slot);
    } catch {
      slot = null;
    }
  }
  if (!slot || typeof slot !== 'object' || Array.isArray(slot)) {
    return updatedAt ? { updatedAt } : {};
  }
  const env = slot as Record<string, unknown>;
  return {
    rev: Number.isFinite(Number(env.rev)) ? Math.max(0, Math.round(Number(env.rev))) : undefined,
    hash: typeof env.hash === 'string' && env.hash ? env.hash : undefined,
    deviceId: typeof env.deviceId === 'string' && env.deviceId ? env.deviceId : undefined,
    mutationId: typeof env.mutationId === 'string' && env.mutationId ? env.mutationId : undefined,
    updatedAt,
  };
}

export async function fetchSupabaseLightMeta(
  session: AuthSession,
  onSessionUpdate: (s: AuthSession) => void
): Promise<RemoteLightMeta> {
  if (!canPerformAuthenticatedSync(session)) {
    const authErr = new Error(
      'Authenticated session and Supabase configuration are required to check cloud metadata.'
    ) as Error & { code?: string };
    authErr.code = 'SYNC_AUTH_REQUIRED';
    throw authErr;
  }
  const userFilter = `${SYNC_ROW_KEY}=eq.${encodeURIComponent(session.user.id)}&order=updated_at.desc.nullslast&limit=1`;
  try {
    const rows = (await sbFetchWithRefresh(
      `/rest/v1/${SYNC_TABLE}?select=${encodeURIComponent(LIGHT_CHECK_SELECT)}&${userFilter}`,
      session,
      onSessionUpdate
    )) as Array<Record<string, unknown>> | null;
    if (!rows || rows.length === 0) return parseLightMetaRow(null, LIGHT_CHECK_SELECT);
    return parseLightMetaRow(rows[0], LIGHT_CHECK_SELECT);
  } catch (err) {
    const status = (err as { status?: number } | null)?.status;
    if (status === 400) {
      // Safe tiny fallback: select only updated_at column if JSON-path syntax is rejected by PostgREST
      try {
        const rows = (await sbFetchWithRefresh(
          `/rest/v1/${SYNC_TABLE}?select=${encodeURIComponent(LIGHT_CHECK_FALLBACK_SELECT)}&${userFilter}`,
          session,
          onSessionUpdate
        )) as Array<Record<string, unknown>> | null;
        if (!rows || rows.length === 0) return parseLightMetaRow(null, LIGHT_CHECK_FALLBACK_SELECT);
        return parseLightMetaRow(rows[0], LIGHT_CHECK_FALLBACK_SELECT);
      } catch {
        return {
          exists: true,
          rev: null,
          hash: null,
          updatedAt: null,
          savedAt: null,
          mutationId: null,
          deviceId: null,
          selectUsed: 'fallback_full',
          fallbackFull: true,
        };
      }
    }
    throw err;
  }
}

export async function checkAndPullIfChanged(params: {
  session: AuthSession;
  onSessionUpdate: (s: AuthSession) => void;
  baseline: { rev?: number | null; hash?: string | null; savedAt?: string | null } | null;
  fetchLightMeta?: typeof fetchSupabaseLightMeta;
  fetchFullRow?: typeof fetchSupabaseSyncRow;
}): Promise<
  | { action: 'unchanged'; meta: RemoteLightMeta; row: null }
  | { action: 'not_found'; meta: RemoteLightMeta; row: null }
  | { action: 'pulled'; meta: RemoteLightMeta; row: SupabaseSyncRow | null }
> {
  const lightFn = params.fetchLightMeta ?? fetchSupabaseLightMeta;
  const fullFn = params.fetchFullRow ?? fetchSupabaseSyncRow;
  const meta = await lightFn(params.session, params.onSessionUpdate);
  if (!meta.exists) {
    return { action: 'not_found', meta, row: null };
  }
  if (!hasRemoteChanged(meta, params.baseline)) {
    return { action: 'unchanged', meta, row: null };
  }
  const row = await fullFn(params.session, params.onSessionUpdate);
  return { action: 'pulled', meta, row };
}

export function createPushDebouncer<T>(
  executePush: (latest: T) => Promise<void>,
  delayMs: number = SYNC_PUSH_DEBOUNCE_MS
) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  let hasQueued = false;
  let queuedValue: T | undefined;
  let latestValue: T | undefined;
  let hasLatest = false;

  const runLoop = async () => {
    if (inFlight || !hasLatest) return;
    inFlight = true;
    const payload = latestValue as T;
    hasLatest = false;
    hasQueued = false;
    try {
      await executePush(payload);
    } finally {
      inFlight = false;
      if (hasQueued) {
        hasLatest = true;
        latestValue = queuedValue;
        queuedValue = undefined;
        hasQueued = false;
        timer = setTimeout(() => {
          timer = null;
          void runLoop();
        }, delayMs);
      }
    }
  };

  return {
    schedule(value: T) {
      if (inFlight) {
        queuedValue = value;
        hasQueued = true;
        return;
      }
      latestValue = value;
      hasLatest = true;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void runLoop();
      }, delayMs);
    },
    cancel() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      hasQueued = false;
      queuedValue = undefined;
      hasLatest = false;
      latestValue = undefined;
    },
    isInFlight() {
      return inFlight;
    },
  };
}

export async function fetchSupabaseSyncRow(
  session: AuthSession,
  onSessionUpdate: (s: AuthSession) => void
): Promise<SupabaseSyncRow | null> {
  if (!canPerformAuthenticatedSync(session)) {
    const authErr = new Error(
      'Authenticated session and Supabase configuration are required to pull cloud data.'
    ) as Error & { code?: string };
    authErr.code = 'SYNC_AUTH_REQUIRED';
    throw authErr;
  }
  const rows = (await sbFetchWithRefresh(
    `/rest/v1/${SYNC_TABLE}?select=data,updated_at&${SYNC_ROW_KEY}=eq.${encodeURIComponent(session.user.id)}&order=updated_at.desc.nullslast`,
    session,
    onSessionUpdate
  )) as SupabaseSyncRow[] | null;
  if (!rows || rows.length === 0) return null;
  if (rows.length === 1) return rows[0];
  // Defensive read-only selection if legacy duplicates ever existed — never deletes or forks cloud data
  const withCanonicalKey = rows.find((r) => {
    const obj = parseRowDataObject(r.data);
    return obj[SYNC_ENVELOPE_KEY] != null;
  });
  return withCanonicalKey || rows[0];
}

export interface EnvelopeMeta {
  rev: number;
  deviceId: string | null;
  deviceName: string | null;
  mutationId: string | null;
  savedAt: string | null;
  hash: string | null;
}

export function getEnvelopeMeta(row: SupabaseSyncRow | null): EnvelopeMeta {
  if (!row) return { rev: 0, deviceId: null, deviceName: null, mutationId: null, savedAt: null, hash: null };
  const data = parseRowDataObject(row.data);
  let slot: unknown = data[SYNC_ENVELOPE_KEY] ?? data.financeWebV1 ?? data.finance_data ?? null;
  if (typeof slot === 'string') {
    try {
      slot = JSON.parse(slot);
    } catch {
      slot = null;
    }
  }
  const obj = slot && typeof slot === 'object' && !Array.isArray(slot) ? (slot as Record<string, unknown>) : {};
  return {
    rev: Number.isFinite(Number(obj.rev)) ? Math.max(0, Math.round(Number(obj.rev))) : 0,
    deviceId: typeof obj.deviceId === 'string' && obj.deviceId ? obj.deviceId : null,
    deviceName: typeof obj.deviceName === 'string' && obj.deviceName ? obj.deviceName : null,
    mutationId: typeof obj.mutationId === 'string' && obj.mutationId ? obj.mutationId : null,
    savedAt:
      typeof obj.savedAt === 'string'
        ? obj.savedAt
        : typeof row.updated_at === 'string'
        ? row.updated_at
        : null,
    hash: typeof obj.hash === 'string' && obj.hash ? obj.hash : null,
  };
}

export function isOwnEnvelopeEcho(row: SupabaseSyncRow | null, selfDeviceId?: string): boolean {
  const meta = getEnvelopeMeta(row);
  if (meta.mutationId && isLocalMutationId(meta.mutationId)) return true;
  if (selfDeviceId && meta.deviceId === selfDeviceId && meta.mutationId && isLocalMutationId(meta.mutationId)) {
    return true;
  }
  return false;
}

// Single-copy optimistic write to ai_studio_sync[user_id].data.finance_web_v1
// - Never writes a second table, second row, or alternate envelope key
// - Compare-and-swap via expected updated_at AND expected rev
// - Idempotent: skips redundant network write if cloud hash already matches
export async function pushFinanceWebV1(
  session: AuthSession,
  onSessionUpdate: (s: AuthSession) => void,
  state: AppDataState,
  existingRow: SupabaseSyncRow | null,
  opts?: { expectedRev?: number; mutationId?: string }
): Promise<{
  savedAt: string;
  hash: string;
  rev: number;
  mutationId: string;
  pushedCount: number;
  row: SupabaseSyncRow;
  skippedUnchanged?: boolean;
}> {
  if (!canPerformAuthenticatedSync(session)) {
    const authErr = new Error(
      'Authenticated session and Supabase configuration are required to push cloud data.'
    ) as Error & { code?: string };
    authErr.code = 'SYNC_AUTH_REQUIRED';
    throw authErr;
  }
  const existingMeta = getEnvelopeMeta(existingRow);
  if (
    typeof opts?.expectedRev === 'number' &&
    existingRow &&
    existingMeta.rev > opts.expectedRev
  ) {
    const err = new Error('SYNC_CONFLICT') as Error & { code?: string };
    err.code = 'SYNC_CONFLICT';
    throw err;
  }

  const nextRev = Math.max(existingMeta.rev, opts?.expectedRev || 0) + 1;
  const mutationId = opts?.mutationId || makeMutationId();
  const envelope = toFinanceWebV1Envelope(state, { rev: nextRev, mutationId });
  const pushedCount =
    envelope.data.txs.length +
    envelope.data.debts.length +
    envelope.data.recurring.length +
    (envelope.data.budgets?.length || 0) +
    (envelope.data.savingsGoals?.length || 0);

  const baseData = parseRowDataObject(existingRow?.data);

  // Idempotency: if the single finance_web_v1 envelope already holds the exact same hash, do not write again
  const existingEnvelope = baseData[SYNC_ENVELOPE_KEY];
  const contentHash = computeCanonicalContentHash(state);
  if (
    existingRow &&
    existingEnvelope &&
    typeof existingEnvelope === 'object' &&
    !Array.isArray(existingEnvelope) &&
    (existingEnvelope as Record<string, unknown>).hash === envelope.hash
  ) {
    const existingSavedAt =
      typeof (existingEnvelope as Record<string, unknown>).savedAt === 'string'
        ? String((existingEnvelope as Record<string, unknown>).savedAt)
        : existingRow.updated_at || envelope.savedAt;
    const stableRev = existingMeta.rev || 1;
    saveSyncMeta(session.user.id, envelope.hash, contentHash, existingSavedAt, stableRev);
    return {
      savedAt: existingSavedAt,
      hash: envelope.hash,
      rev: stableRev,
      mutationId: existingMeta.mutationId || mutationId,
      pushedCount,
      row: existingRow,
      skippedUnchanged: true,
    };
  }

  // Strictly write ONLY the single canonical key "finance_web_v1"
  recordLocalMutationId(mutationId);
  baseData[SYNC_ENVELOPE_KEY] = envelope;
  const nextUpdatedAt = new Date().toISOString();

  if (existingRow) {
    const filter = existingRow.updated_at
      ? `${SYNC_ROW_KEY}=eq.${encodeURIComponent(session.user.id)}&updated_at=eq.${encodeURIComponent(existingRow.updated_at)}`
      : `${SYNC_ROW_KEY}=eq.${encodeURIComponent(session.user.id)}&updated_at=is.null`;

    const rows = (await sbFetchWithRefresh(
      `/rest/v1/${SYNC_TABLE}?${filter}`,
      session,
      onSessionUpdate,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ data: baseData, updated_at: nextUpdatedAt }),
      }
    )) as SupabaseSyncRow[] | null;

    if (!rows || rows.length === 0) {
      const err = new Error('SYNC_CONFLICT') as Error & { code?: string };
      err.code = 'SYNC_CONFLICT';
      throw err;
    }
    saveSyncMeta(session.user.id, envelope.hash, contentHash, envelope.savedAt, nextRev);
    return {
      savedAt: envelope.savedAt,
      hash: envelope.hash,
      rev: nextRev,
      mutationId,
      pushedCount,
      row: rows[0],
    };
  }

  // No row exists yet for this user_id: create the single row (never upsert-overwrite a race-created row)
  try {
    const rows = (await sbFetchWithRefresh(
      `/rest/v1/${SYNC_TABLE}`,
      session,
      onSessionUpdate,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          [SYNC_ROW_KEY]: session.user.id,
          data: baseData,
          updated_at: nextUpdatedAt,
        }),
      }
    )) as SupabaseSyncRow[] | null;
    saveSyncMeta(session.user.id, envelope.hash, contentHash, envelope.savedAt, nextRev);
    return {
      savedAt: envelope.savedAt,
      hash: envelope.hash,
      rev: nextRev,
      mutationId,
      pushedCount,
      row: rows?.[0] || { data: baseData, updated_at: nextUpdatedAt },
    };
  } catch (e) {
    const rawMsg = e instanceof Error ? e.message : '';
    if (/duplicate|23505|unique|conflict/i.test(rawMsg)) {
      const err = new Error('SYNC_CONFLICT') as Error & { code?: string };
      err.code = 'SYNC_CONFLICT';
      throw err;
    }
    throw e;
  }
}

// Merge remote cloud data safely:
// 1. Never deletes real user data.
// 2. If remote contains ANY real (non-demo) records, automatically removes local demo records so they cannot mask real data.
// 3. Never resurrects demo records when demoCleared / dismissedDemoIds / dismissedDemoSignatures are set OR when remote has real data.
export function mergeCollectionsSafe(
  local: AppDataState,
  remoteRaw: Record<string, unknown>
): {
  mergedPartial: Partial<AppDataState>;
  conflicts: SyncConflict[];
  pulledCount: number;
  demoStrippedCount: number;
  walletMergedCount: number;
  walletMovedCount: number;
  warnings: string[];
} {
  const remote = fromFinanceWebV1Data(remoteRaw, local);
  const remoteHasReal = hasRealUserRecords({
    wallets: remote.wallets,
    transactions: remote.transactions as unknown as Array<{ id: string; isDemo?: boolean } & Record<string, unknown>>,
    debts: remote.debts as unknown as Array<{ id: string; isDemo?: boolean } & Record<string, unknown>>,
    recurringRules: remote.recurringRules as unknown as Array<{ id: string; isDemo?: boolean } & Record<string, unknown>>,
    budgets: remote.budgets as unknown as Array<{ id: string; isDemo?: boolean } & Record<string, unknown>>,
    savingsGoals: remote.savingsGoals as unknown as Array<{ id: string; isDemo?: boolean } & Record<string, unknown>>,
  });

  // If real synced data exists, clear local demo records first so demo data never masks real data
  let workingLocal = local;
  let demoStrippedCount = 0;
  if (remoteHasReal) {
    const stripped = stripDemoFromState(local);
    workingLocal = stripped.next;
    demoStrippedCount = stripped.removedCount;
  }

  const blockDemoIncoming = isDemoCleared(workingLocal) || remoteHasReal;
  const dismissedIds = new Set(workingLocal.dismissedDemoIds || []);
  const dismissedSigs = new Set(workingLocal.dismissedDemoSignatures || []);
  const conflicts: SyncConflict[] = [];
  let pulledCount = 0;

  const isBlockedRemote = (
    item: { id: string; isDemo?: boolean } & Record<string, unknown>,
    kind: 'transactions' | 'tags' | 'budgets' | 'recurringRules' | 'debts' | 'savingsGoals'
  ): boolean => {
    if (dismissedIds.has(item.id) && item.isDemo !== false) return true;
    if (blockDemoIncoming && isDemoRecord(item, kind, dismissedIds, dismissedSigs)) return true;
    return false;
  };

  const mergedTombstones = mergeTombstones(workingLocal.tombstones, remote.tombstones);

  const mergeById = <T extends { id: string; updatedAt?: string }>(
    coll: SyncConflict['collection'],
    locArr: T[],
    remArr: T[],
    demoKind?: 'transactions' | 'debts' | 'recurringRules'
  ): T[] => {
    const map = new Map<string, T>();
    for (const item of locArr) {
      if (isTombstoned(mergedTombstones, coll, item.id, item.updatedAt)) continue;
      map.set(item.id, item);
    }

    for (const rItem of remArr) {
      if (isTombstoned(mergedTombstones, coll, rItem.id, rItem.updatedAt)) continue;
      if (
        demoKind &&
        !map.has(rItem.id) &&
        isBlockedRemote(rItem as unknown as { id: string; isDemo?: boolean } & Record<string, unknown>, demoKind)
      ) {
        continue;
      }
      const lItem = map.get(rItem.id);
      if (!lItem) {
        map.set(rItem.id, rItem);
        pulledCount++;
        continue;
      }
      const lHash = computeDataHash(lItem);
      const rHash = computeDataHash(rItem);
      if (lHash === rHash) continue;

      const lTime = lItem.updatedAt ? Date.parse(lItem.updatedAt) : 0;
      const rTime = rItem.updatedAt ? Date.parse(rItem.updatedAt) : 0;
      if (rTime > lTime && lTime > 0) {
        // Remote is strictly newer
        map.set(rItem.id, rItem);
        pulledCount++;
      } else if (lTime > rTime && rTime > 0) {
        // Local is strictly newer — keep local
        continue;
      } else {
        // Ambiguous timestamps — surface conflict for user choice instead of silent overwrite
        conflicts.push({
          collection: coll,
          id: rItem.id,
          local: lItem as unknown as Record<string, unknown>,
          remote: rItem as unknown as Record<string, unknown>,
        });
      }
    }
    return Array.from(map.values());
  };

  const mergeSimple = <T extends { id: string }>(
    locArr: T[],
    remArr: T[],
    demoKind?: 'tags' | 'budgets' | 'savingsGoals'
  ): T[] => {
    const map = new Map<string, T>();
    for (const i of locArr) map.set(i.id, i);
    for (const r of remArr) {
      if (
        demoKind &&
        !map.has(r.id) &&
        isBlockedRemote(r as unknown as { id: string; isDemo?: boolean } & Record<string, unknown>, demoKind)
      ) {
        continue;
      }
      if (!map.has(r.id)) {
        map.set(r.id, r);
        pulledCount++;
      }
    }
    return Array.from(map.values());
  };

  // Remap remote wallet IDs & references to the 4 canonical default IDs BEFORE merging by ID
  // so e.g. synced "ဘဏ်အကောင့်" never duplicates local "ဘဏ်" (w_bank).
  const remoteWalletIdMap = new Map<string, string>();
  const normalizedRemoteWallets: Wallet[] = [];
  const seenRemoteCanon = new Set<string>();
  for (const rw of remote.wallets) {
    const canon = getCanonicalWalletKey(rw);
    if (canon) {
      if (rw.id !== canon) remoteWalletIdMap.set(rw.id, canon);
      if (seenRemoteCanon.has(canon)) {
        // Combine duplicate remote canonical wallets (sum non-demo opening balance safely)
        const idx = normalizedRemoteWallets.findIndex((x) => x.id === canon);
        if (idx >= 0) {
          const prevW = normalizedRemoteWallets[idx];
          const addBal = isWalletDemoOpening(rw) ? 0 : Number(rw.openingBalance) || 0;
          const baseBal = isWalletDemoOpening(prevW) ? 0 : Number(prevW.openingBalance) || 0;
          normalizedRemoteWallets[idx] = {
            ...prevW,
            openingBalance: baseBal + addBal,
            demoOpeningApplied: baseBal + addBal === 0 ? prevW.demoOpeningApplied : false,
          };
        }
        continue;
      }
      seenRemoteCanon.add(canon);
      normalizedRemoteWallets.push({ ...rw, id: canon, isDefault: true });
    } else {
      normalizedRemoteWallets.push(rw);
    }
  }
  const mapRemoteWalletRef = (id?: string): string | undefined => {
    if (!id) return id;
    if (remoteWalletIdMap.has(id)) return remoteWalletIdMap.get(id);
    return getCanonicalWalletKey({ id, name: id }) || id;
  };
  const normalizedRemoteTxs: Transaction[] = remote.transactions.map((t) => ({
    ...t,
    walletId: mapRemoteWalletRef(t.walletId) || t.walletId,
    toWalletId: t.toWalletId ? mapRemoteWalletRef(t.toWalletId) : undefined,
  }));
  const normalizedRemoteDebts: Debt[] = remote.debts.map((d) => ({
    ...d,
    walletId: d.walletId ? mapRemoteWalletRef(d.walletId) : undefined,
    payments: (d.payments || []).map((p) => ({
      ...p,
      walletId: p.walletId ? mapRemoteWalletRef(p.walletId) : undefined,
    })),
  }));
  const normalizedRemoteRecurring: RecurringRule[] = remote.recurringRules.map((r) => ({
    ...r,
    walletId: mapRemoteWalletRef(r.walletId) || r.walletId,
    toWalletId: r.toWalletId ? mapRemoteWalletRef(r.toWalletId) : undefined,
  }));
  const normalizedRemoteGoals = remote.savingsGoals.map((g) => ({
    ...g,
    walletId: g.walletId ? mapRemoteWalletRef(g.walletId) : undefined,
    contributions: (g.contributions || []).map((c) => ({
      ...c,
      walletId: mapRemoteWalletRef(c.walletId) || c.walletId,
    })),
  }));

  // Also ensure local is canonicalized before matching IDs
  const localCanon = dedupeCanonicalWallets({
    wallets: workingLocal.wallets,
    transactions: workingLocal.transactions,
    recurringRules: workingLocal.recurringRules,
    debts: workingLocal.debts,
    savingsGoals: workingLocal.savingsGoals,
  });

  // Merge wallets safely: empty/demo local defaults must NEVER mask real synced opening balances,
  // and empty remote defaults must NEVER wipe local real opening balances.
  let remoteCanonicalMergedCount = 0;
  const walletMap = new Map<string, Wallet>();
  for (const lw of localCanon.wallets) walletMap.set(lw.id, lw);
  const parseWalletTs = (iso?: string): number => {
    if (!iso) return 0;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? ms : 0;
  };
  const mergeWalletMeta = (lw: Wallet, rw: Wallet): { wallet: Wallet; changed: boolean } => {
    const lTs = parseWalletTs(lw.updatedAt);
    const rTs = parseWalletTs(rw.updatedAt);
    const rHasIcon = Boolean(rw.icon && rw.icon.trim());
    const lHasIcon = Boolean(lw.icon && lw.icon.trim());
    const preferRemote = rTs > lTs || (rTs === lTs && rHasIcon && !lHasIcon);
    if (!preferRemote) return { wallet: lw, changed: false };

    const nextIcon = rHasIcon ? rw.icon.trim() : lw.icon;
    const nextColor = rw.color && rw.color.trim() ? rw.color.trim() : lw.color;
    const nextNote = typeof rw.note === 'string' ? rw.note : lw.note;
    const nextUpdatedAt = rw.updatedAt || lw.updatedAt;
    const changed =
      nextIcon !== lw.icon ||
      nextColor !== lw.color ||
      (nextNote || '') !== (lw.note || '') ||
      (nextUpdatedAt || '') !== (lw.updatedAt || '');
    if (!changed) return { wallet: lw, changed: false };
    return {
      wallet: {
        ...lw,
        icon: nextIcon,
        color: nextColor,
        note: nextNote,
        ...(nextUpdatedAt ? { updatedAt: nextUpdatedAt } : {}),
      },
      changed: true,
    };
  };

  for (const rw of normalizedRemoteWallets) {
    const lw = walletMap.get(rw.id);
    if (!lw) {
      walletMap.set(rw.id, rw);
      pulledCount++;
      continue;
    }
    const wasRemapped = Array.from(remoteWalletIdMap.values()).includes(rw.id);
    const localRealBal = isWalletDemoOpening(lw) ? 0 : Number(lw.openingBalance) || 0;
    const remoteRealBal = isWalletDemoOpening(rw) ? 0 : Number(rw.openingBalance) || 0;
    if (wasRemapped) remoteCanonicalMergedCount++;

    const metaMerged = mergeWalletMeta(lw, rw);

    if (localRealBal === remoteRealBal) {
      // Never skip when balances match: newer icon/color/note/updatedAt MUST still merge!
      if (metaMerged.changed) {
        walletMap.set(rw.id, metaMerged.wallet);
        pulledCount++;
      }
      continue;
    }
    if (localRealBal === 0 && remoteRealBal !== 0) {
      walletMap.set(rw.id, {
        ...metaMerged.wallet,
        openingBalance: remoteRealBal,
        demoOpeningApplied: false,
      });
      pulledCount++;
    } else if (remoteRealBal === 0 && localRealBal !== 0) {
      // Keep local non-zero real balance safely while preserving newer icon/color/note metadata
      if (metaMerged.changed) {
        walletMap.set(rw.id, metaMerged.wallet);
        pulledCount++;
      }
    } else {
      // Both have distinct non-zero real opening balances -> surface conflict instead of silent overwrite
      conflicts.push({
        collection: 'wallets',
        id: rw.id,
        local: metaMerged.wallet as unknown as Record<string, unknown>,
        remote: rw as unknown as Record<string, unknown>,
      });
    }
  }
  const mergedWalletsRaw = Array.from(walletMap.values());
  const mergedTxsRaw = mergeById('transactions', localCanon.transactions, normalizedRemoteTxs, 'transactions');
  const mergedDebtsRaw = mergeById('debts', localCanon.debts, normalizedRemoteDebts, 'debts');
  const mergedRecurringRaw = mergeById('recurringRules', localCanon.recurringRules, normalizedRemoteRecurring, 'recurringRules');
  const mergedGoalsRaw = mergeSimple(localCanon.savingsGoals, normalizedRemoteGoals, 'savingsGoals');

  // Final canonical pass to enforce exact 4 default wallet names (ငွေသား, KPay, Wave, ဘဏ်) & zero duplicates
  const finalCanon = dedupeCanonicalWallets({
    wallets: mergedWalletsRaw,
    transactions: mergedTxsRaw,
    recurringRules: mergedRecurringRaw,
    debts: mergedDebtsRaw,
    savingsGoals: mergedGoalsRaw,
  });

  // Merge profile fields non-destructively (never wipe local photo if remote omits it)
  const remProfile =
    remoteRaw.profile && typeof remoteRaw.profile === 'object' && !Array.isArray(remoteRaw.profile)
      ? (remoteRaw.profile as Record<string, unknown>)
      : null;
  let mergedSettings: AppDataState['settings'] | undefined;
  if (remProfile) {
    const nextSettings = { ...workingLocal.settings };
    if (typeof remProfile.name === 'string' && remProfile.name.trim() && !nextSettings.profileName) {
      nextSettings.profileName = remProfile.name.trim();
    }
    const remoteAvatar: SavedAvatarPreference = {
      avatarType: isValidAvatarType(remProfile.avatarType) ? remProfile.avatarType : undefined,
      avatarIcon: typeof remProfile.avatarIcon === 'string' && remProfile.avatarIcon ? remProfile.avatarIcon : undefined,
      avatarAnimatedId: isValidAnimatedAvatarId(remProfile.avatarAnimatedId) ? remProfile.avatarAnimatedId : undefined,
      avatarColor: typeof remProfile.avatarColor === 'string' && remProfile.avatarColor ? remProfile.avatarColor : undefined,
      avatarPhotoDataUrl:
        typeof remProfile.avatarPhotoDataUrl === 'string' &&
        remProfile.avatarPhotoDataUrl.startsWith('data:image/') &&
        remProfile.avatarPhotoDataUrl.length <= 40000
          ? remProfile.avatarPhotoDataUrl
          : undefined,
      avatarUpdatedAt: typeof remProfile.avatarUpdatedAt === 'string' ? remProfile.avatarUpdatedAt : undefined,
    };
    const avatarResolved = resolveNewestAvatar(nextSettings, remoteAvatar);
    Object.assign(nextSettings, avatarResolved.avatar);
    if (isRecognizedThemeId(remProfile.themeId)) {
      nextSettings.themeId = normalizeThemeId(remProfile.themeId);
    }
    if (isValidAppIconId(remProfile.appIconId)) {
      nextSettings.appIconId = remProfile.appIconId;
    }
    mergedSettings = nextSettings;
  }

  return {
    mergedPartial: {
      wallets: finalCanon.wallets,
      transactions: finalCanon.transactions,
      debts: finalCanon.debts,
      recurringRules: finalCanon.recurringRules,
      categories: ensureRequiredDefaultCategories(
        mergeSimple(workingLocal.categories, remote.categories).filter(
          (c) => !isTombstoned(mergedTombstones, 'categories', c.id)
        )
      ),
      tags: mergeSimple(workingLocal.tags, remote.tags, 'tags').filter(
        (t) => !isTombstoned(mergedTombstones, 'tags', t.id)
      ),
      budgets: mergeSimple(workingLocal.budgets, remote.budgets, 'budgets').filter(
        (b) => !isTombstoned(mergedTombstones, 'budgets', b.id, b.updatedAt)
      ),
      savingsGoals: finalCanon.savingsGoals.filter(
        (g) => !isTombstoned(mergedTombstones, 'savingsGoals', g.id, g.updatedAt)
      ),
      templates: (() => {
        const localTpls = normalizeTemplates(workingLocal.templates);
        const remoteTpls = normalizeTemplates(remote.templates);
        const tplMap = new Map<string, (typeof localTpls)[number]>();
        for (const t of localTpls) {
          if (!isTombstoned(mergedTombstones, 'templates', t.id, t.updatedAt)) tplMap.set(t.id, t);
        }
        for (const rt of remoteTpls) {
          if (isTombstoned(mergedTombstones, 'templates', rt.id, rt.updatedAt)) continue;
          const lt = tplMap.get(rt.id);
          if (!lt) {
            tplMap.set(rt.id, rt);
          } else {
            const ltMs = Date.parse(lt.updatedAt || '') || 0;
            const rtMs = Date.parse(rt.updatedAt || '') || 0;
            if (rtMs > ltMs) tplMap.set(rt.id, rt);
          }
        }
        return Array.from(tplMap.values()).sort((a, b) => a.sortOrder - b.sortOrder);
      })(),
      entryMemory: mergeEntryMemory(workingLocal.entryMemory, remote.entryMemory),
      ...(workingLocal.aiMemory || remote.aiMemory
        ? {
            aiMemory: sanitizeCloudAiMemory(
              mergeAiMemoryLww(
                sanitizeAiMemory(workingLocal.aiMemory || createDefaultAiMemory()),
                remote.aiMemory
              ).merged
            ),
          }
        : {}),
      tombstones: mergedTombstones,
      ...(mergedSettings ? { settings: mergedSettings } : {}),
      demoStatus: workingLocal.demoStatus,
      demoCleared: workingLocal.demoCleared,
      dismissedDemoIds: workingLocal.dismissedDemoIds,
      dismissedDemoSignatures: workingLocal.dismissedDemoSignatures,
    },
    conflicts,
    pulledCount,
    demoStrippedCount,
    walletMergedCount:
      localCanon.mergedCount +
      finalCanon.mergedCount +
      remoteCanonicalMergedCount +
      (remote.wallets.length - normalizedRemoteWallets.length),
    walletMovedCount:
      localCanon.movedRecordCount +
      finalCanon.movedRecordCount +
      remote.transactions.filter((t) => remoteWalletIdMap.has(t.walletId) || (t.toWalletId && remoteWalletIdMap.has(t.toWalletId))).length,
    warnings: [
      ...remote.warnings,
      ...finalCanon.mergeDetails.map((d) => `Merged duplicate wallet into ${d.toName}: ${d.fromName}`),
    ],
  };
}

function getNormalizedRealState(state: AppDataState): { cleanState: AppDataState; demoStrippedCount: number } {
  const stripped = stripDemoFromState(state);
  const canon = dedupeCanonicalWallets({
    wallets: stripped.next.wallets,
    transactions: stripped.next.transactions,
    recurringRules: stripped.next.recurringRules,
    debts: stripped.next.debts,
    savingsGoals: stripped.next.savingsGoals,
  });
  return {
    demoStrippedCount: stripped.removedCount,
    cleanState: {
      ...stripped.next,
      wallets: canon.wallets,
      transactions: canon.transactions,
      recurringRules: canon.recurringRules,
      debts: canon.debts,
      savingsGoals: canon.savingsGoals,
    },
  };
}

// Deterministic, order-independent content hash over real user financial records.
// Ignores volatile envelope metadata (savedAt, deviceId), demo records, and local-only secrets (PIN/hiddenNotes/keys).
export function computeCanonicalContentHash(state: AppDataState): string {
  const { cleanState } = getNormalizedRealState(state);
  const byId = <T extends { id: string }>(arr: T[]) =>
    [...arr].sort((a, b) => a.id.localeCompare(b.id));

  const normWalletId = (id?: string) => {
    if (!id) return '';
    return getCanonicalWalletKey({ id, name: id }) || id;
  };

  const canonical = {
    profile: {
      avatarType: cleanState.settings.avatarType || '',
      avatarIcon: cleanState.settings.avatarIcon || '',
      avatarAnimatedId: cleanState.settings.avatarAnimatedId || '',
      avatarColor: cleanState.settings.avatarColor || '',
      avatarUpdatedAt: cleanState.settings.avatarUpdatedAt || '',
    },
    wallets: byId(cleanState.wallets).map((w) => ({
      id: getCanonicalWalletKey(w) || w.id,
      opening: isWalletDemoOpening(w) ? 0 : Math.round(Number(w.openingBalance) || 0),
      icon: preserveWalletIcon(w.icon),
      color: (w.color || '').trim(),
      updatedAt: w.updatedAt || '',
    })),
    txs: byId(cleanState.transactions).map((t) => ({
      id: t.id,
      type: t.type,
      amount: Math.round(Number(t.amount) || 0),
      walletId: normWalletId(t.walletId),
      toWalletId: normWalletId(t.toWalletId),
      date: t.date,
      time: t.time || '',
      note: t.note || '',
      transactionNo: (t.transactionNo ?? t.txNo ?? '').trim(),
      cat: t.categoryId || '',
      ...(t.linkedDebtId ? { linkedDebtId: t.linkedDebtId } : {}),
    })),
    debts: byId(cleanState.debts).map((d) => ({
      id: d.id,
      type: d.type,
      person: d.person,
      amount: Math.round(Number(d.amount) || 0),
      paidAmount: Math.round(Number(d.paidAmount) || 0),
      dueDate: d.dueDate,
      settled: Boolean(d.settled),
      ...(d.linkedTxId ? { linkedTxId: d.linkedTxId } : {}),
      ...(d.transactionNo ? { transactionNo: d.transactionNo } : {}),
    })),
    recurring: byId(cleanState.recurringRules).map((r) => ({
      id: r.id,
      title: r.title,
      type: r.type,
      amount: Math.round(Number(r.amount) || 0),
      walletId: normWalletId(r.walletId),
      toWalletId: normWalletId(r.toWalletId),
      frequency: r.frequency,
      nextDueDate: r.nextDueDate,
      active: Boolean(r.active),
    })),
    budgets: byId(cleanState.budgets).map((b) => ({
      id: b.id,
      categoryId: b.categoryId,
      monthlyLimit: Math.round(Number(b.monthlyLimit) || 0),
      carryOverEnabled: Boolean(b.carryOverEnabled),
    })),
    goals: byId(cleanState.savingsGoals).map((g) => ({
      id: g.id,
      name: g.name,
      targetAmount: Math.round(Number(g.targetAmount) || 0),
      savedAmount: Math.round(Number(g.savedAmount) || 0),
      deadline: g.deadline,
    })),
    tags: byId(cleanState.tags).map((t) => ({
      id: t.id,
      name: t.name,
    })),
    ...(cleanState.templates && cleanState.templates.length > 0
      ? {
          templates: byId(cleanState.templates).map((tpl) => ({
            id: tpl.id,
            name: tpl.name,
            type: tpl.type,
            amount: tpl.amount ? Math.round(tpl.amount) : 0,
            walletId: normWalletId(tpl.walletId),
            toWalletId: normWalletId(tpl.toWalletId),
            categoryId: tpl.categoryId || '',
            note: tpl.note || '',
            sortOrder: tpl.sortOrder,
          })),
        }
      : {}),
    ...(cleanState.aiMemory && cleanState.aiMemory.memoryUpdatedAt > 0
      ? { aiMemory: sanitizeCloudAiMemory(cleanState.aiMemory) }
      : {}),
    ...(cleanState.tombstones && Object.keys(cleanState.tombstones).length > 0
      ? {
          tombstones: Object.keys(cleanState.tombstones)
            .sort()
            .map((k) => [k, cleanState.tombstones![k].deletedAt]),
        }
      : {}),
  };

  return computeDataHash(canonical);
}

export function getLatestModifiedIso(state: AppDataState): string | null {
  let maxMs = 0;
  const consider = (iso?: string) => {
    if (!iso) return;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && ms > maxMs) maxMs = ms;
  };
  const { cleanState } = getNormalizedRealState(state);
  consider(cleanState.settings.avatarUpdatedAt);
  if (cleanState.aiMemory?.memoryUpdatedAt && cleanState.aiMemory.memoryUpdatedAt > 0) {
    consider(new Date(cleanState.aiMemory.memoryUpdatedAt).toISOString());
  }
  for (const w of cleanState.wallets) consider(w.updatedAt);
  for (const t of cleanState.transactions) consider(t.updatedAt || t.createdAt);
  for (const d of cleanState.debts) consider(d.updatedAt || d.createdAt);
  for (const r of cleanState.recurringRules) consider(r.createdAt);
  for (const b of cleanState.budgets) consider(b.updatedAt);
  for (const g of cleanState.savingsGoals) consider(g.updatedAt || g.createdAt);
  if (maxMs > 0) return new Date(maxMs).toISOString();
  return cleanState.settings.lastSyncedAt || null;
}

export function buildSyncSidePreview(
  state: AppDataState,
  lastModified: string | null,
  extra?: { addedFromCloudCount?: number; duplicateSkippedCount?: number }
): SyncSidePreview {
  const { cleanState } = getNormalizedRealState(state);
  const walletBalanceMap = computeWalletBalances(cleanState.wallets, cleanState.transactions);
  const totalBalance = computeTotalWalletBalance(walletBalanceMap);
  return {
    txCount: cleanState.transactions.length,
    debtCount: cleanState.debts.length,
    recurringCount: cleanState.recurringRules.length,
    budgetCount: cleanState.budgets.length,
    goalCount: cleanState.savingsGoals.length,
    totalBalance,
    walletBalances: cleanState.wallets.map((w) => ({
      id: w.id,
      name: w.name,
      balance: walletBalanceMap[w.id] ?? 0,
    })),
    lastModified,
    ...(extra?.addedFromCloudCount !== undefined ? { addedFromCloudCount: extra.addedFromCloudCount } : {}),
    ...(extra?.duplicateSkippedCount !== undefined ? { duplicateSkippedCount: extra.duplicateSkippedCount } : {}),
  };
}

function mergeSafeProfileSettings(
  baseSettings: AppDataState['settings'],
  remoteRaw: Record<string, unknown>
): AppDataState['settings'] {
  const remProfile =
    remoteRaw.profile && typeof remoteRaw.profile === 'object' && !Array.isArray(remoteRaw.profile)
      ? (remoteRaw.profile as Record<string, unknown>)
      : null;
  if (!remProfile) return baseSettings;
  const nextSettings = { ...baseSettings };
  if (typeof remProfile.name === 'string' && remProfile.name.trim()) {
    nextSettings.profileName = remProfile.name.trim();
  }
  const remoteAvatar: SavedAvatarPreference = {
    avatarType: isValidAvatarType(remProfile.avatarType) ? remProfile.avatarType : undefined,
    avatarIcon: typeof remProfile.avatarIcon === 'string' && remProfile.avatarIcon ? remProfile.avatarIcon : undefined,
    avatarAnimatedId: isValidAnimatedAvatarId(remProfile.avatarAnimatedId) ? remProfile.avatarAnimatedId : undefined,
    avatarColor: typeof remProfile.avatarColor === 'string' && remProfile.avatarColor ? remProfile.avatarColor : undefined,
    avatarPhotoDataUrl:
      typeof remProfile.avatarPhotoDataUrl === 'string' &&
      remProfile.avatarPhotoDataUrl.startsWith('data:image/') &&
      remProfile.avatarPhotoDataUrl.length <= 40000
        ? remProfile.avatarPhotoDataUrl
        : undefined,
    avatarUpdatedAt: typeof remProfile.avatarUpdatedAt === 'string' ? remProfile.avatarUpdatedAt : undefined,
  };
  const avatarResolved = resolveNewestAvatar(nextSettings, remoteAvatar);
  Object.assign(nextSettings, avatarResolved.avatar);
  if (isRecognizedThemeId(remProfile.themeId)) {
    nextSettings.themeId = normalizeThemeId(remProfile.themeId);
  }
  if (isValidAppIconId(remProfile.appIconId)) {
    nextSettings.appIconId = remProfile.appIconId;
  }
  return nextSettings;
}

// Replaces local finance records with normalized cloud finance_web_v1 data while ALWAYS preserving
// local-only secrets (PIN, hiddenNotes, language, oversight, history) and canonical 4 default wallets.
export function buildCloudReplacedState(
  local: AppDataState,
  remoteRaw: Record<string, unknown>
): { nextState: AppDataState; warnings: string[]; demoStrippedCount: number } {
  const { cleanState: localReal, demoStrippedCount } = getNormalizedRealState(local);
  const remote = fromFinanceWebV1Data(remoteRaw, localReal);

  // Remap remote wallet IDs & references to canonical 4 default wallet IDs
  const remoteWalletIdMap = new Map<string, string>();
  const normalizedRemoteWallets: Wallet[] = [];
  const seenCanon = new Set<string>();
  for (const rw of remote.wallets) {
    const canon = getCanonicalWalletKey(rw);
    if (canon) {
      if (rw.id !== canon) remoteWalletIdMap.set(rw.id, canon);
      if (seenCanon.has(canon)) {
        const idx = normalizedRemoteWallets.findIndex((x) => x.id === canon);
        if (idx >= 0) {
          const prevW = normalizedRemoteWallets[idx];
          const addBal = isWalletDemoOpening(rw) ? 0 : Number(rw.openingBalance) || 0;
          const baseBal = isWalletDemoOpening(prevW) ? 0 : Number(prevW.openingBalance) || 0;
          normalizedRemoteWallets[idx] = {
            ...prevW,
            openingBalance: baseBal + addBal,
            demoOpeningApplied: baseBal + addBal === 0 ? prevW.demoOpeningApplied : false,
          };
        }
        continue;
      }
      seenCanon.add(canon);
      normalizedRemoteWallets.push({ ...rw, id: canon, isDefault: true });
    } else {
      normalizedRemoteWallets.push(rw);
    }
  }
  // Ensure all 4 canonical default wallets exist (missing ones default to 0 opening balance)
  for (const defW of EMPTY_DEFAULT_WALLETS) {
    if (!seenCanon.has(defW.id)) {
      normalizedRemoteWallets.push({ ...defW, openingBalance: 0, demoOpeningApplied: false });
    }
  }

  const mapRef = (id?: string): string | undefined => {
    if (!id) return id;
    if (remoteWalletIdMap.has(id)) return remoteWalletIdMap.get(id);
    return getCanonicalWalletKey({ id, name: id }) || id;
  };

  const remoteTxs: Transaction[] = remote.transactions.map((t) => ({
    ...t,
    walletId: mapRef(t.walletId) || t.walletId,
    toWalletId: t.toWalletId ? mapRef(t.toWalletId) : undefined,
  }));
  const remoteDebts: Debt[] = remote.debts.map((d) => ({
    ...d,
    walletId: d.walletId ? mapRef(d.walletId) : undefined,
    payments: (d.payments || []).map((p) => ({
      ...p,
      walletId: p.walletId ? mapRef(p.walletId) : undefined,
    })),
  }));
  const remoteRecurring: RecurringRule[] = remote.recurringRules.map((r) => ({
    ...r,
    walletId: mapRef(r.walletId) || r.walletId,
    toWalletId: r.toWalletId ? mapRef(r.toWalletId) : undefined,
  }));
  const remoteGoals = remote.savingsGoals.map((g) => ({
    ...g,
    walletId: g.walletId ? mapRef(g.walletId) : undefined,
    contributions: (g.contributions || []).map((c) => ({
      ...c,
      walletId: mapRef(c.walletId) || c.walletId,
    })),
  }));

  const finalCanon = dedupeCanonicalWallets({
    wallets: normalizedRemoteWallets,
    transactions: remoteTxs,
    recurringRules: remoteRecurring,
    debts: remoteDebts,
    savingsGoals: remoteGoals,
  });

  // Preserve default/local categories if cloud doesn't provide them; otherwise combine safely keeping cloud ids
  const categories = ensureRequiredDefaultCategories(
    remote.categories.length > 0 ? remote.categories : localReal.categories
  );

  return {
    nextState: {
      ...localReal,
      wallets: finalCanon.wallets,
      transactions: finalCanon.transactions,
      debts: finalCanon.debts,
      recurringRules: finalCanon.recurringRules,
      categories,
      tags: remote.tags,
      budgets: remote.budgets,
      savingsGoals: finalCanon.savingsGoals,
      templates: remote.templates,
      entryMemory: remote.entryMemory ? normalizeEntryMemory(remote.entryMemory) : localReal.entryMemory,
      ...(localReal.aiMemory || remote.aiMemory
        ? {
            aiMemory: sanitizeCloudAiMemory(
              mergeAiMemoryLww(
                sanitizeAiMemory(localReal.aiMemory || createDefaultAiMemory()),
                remote.aiMemory
              ).merged
            ),
          }
        : {}),
      tombstones: mergeTombstones(remote.tombstones),
      settings: mergeSafeProfileSettings(localReal.settings, remoteRaw),
    },
    warnings: remote.warnings,
    demoStrippedCount,
  };
}

// Explicit user-chosen Merge: combines both local & cloud, skips duplicate IDs,
// and resolves any same-ID difference deterministically (newer updatedAt wins, else local).
export function buildMergedResolutionState(
  local: AppDataState,
  remoteRaw: Record<string, unknown>
): {
  nextState: AppDataState;
  addedFromCloudCount: number;
  duplicateSkippedCount: number;
  demoStrippedCount: number;
  walletMergedCount: number;
  warnings: string[];
} {
  const { cleanState: localReal, demoStrippedCount: initialDemoStripped } = getNormalizedRealState(local);
  const remoteCountTxIds = new Set(
    (Array.isArray(remoteRaw.txs)
      ? remoteRaw.txs
      : Array.isArray(remoteRaw.transactions)
      ? remoteRaw.transactions
      : []
    )
      .map((x) => (x && typeof x === 'object' ? String((x as Record<string, unknown>).id || '') : ''))
      .filter(Boolean)
  );
  const localTxIds = new Set(localReal.transactions.map((t) => t.id));
  let duplicateSkippedCount = 0;
  for (const id of remoteCountTxIds) {
    if (localTxIds.has(id)) duplicateSkippedCount++;
  }

  const merged = mergeCollectionsSafe(localReal, remoteRaw);

  // If mergeCollectionsSafe reported item-level timestamp-tie conflicts, keep local deterministically
  // (since user explicitly chose whole-copy Merge: combine both, duplicates skipped by id).
  const nextState: AppDataState = {
    ...localReal,
    ...merged.mergedPartial,
  };

  const addedFromCloudCount = Math.max(0, nextState.transactions.length - localReal.transactions.length);

  return {
    nextState,
    addedFromCloudCount,
    duplicateSkippedCount,
    demoStrippedCount: initialDemoStripped + merged.demoStrippedCount,
    walletMergedCount: merged.walletMergedCount,
    warnings: merged.warnings,
  };
}

export type SyncPlanResult =
  | { kind: 'format_error'; error: string; warnings: string[] }
  | { kind: 'not_found'; localHasReal: boolean; localRealState: AppDataState; localHash: string; demoStrippedCount: number }
  | {
      kind: 'identical';
      localRealState: AppDataState;
      localHash: string;
      cloudHash: string;
      demoStrippedCount: number;
      savedAt: string | null;
      variant: string;
      warnings: string[];
    }
  | {
      kind: 'noop';
      demoStrippedCount: number;
      warnings: string[];
      savedAt: string | null;
      variant: string;
    }
  | {
      kind: 'auto_pull';
      cloudState: AppDataState;
      pulledCount: number;
      demoStrippedCount: number;
      savedAt: string | null;
      variant: string;
      warnings: string[];
      cloudHash: string;
      reason: 'local_empty' | 'cloud_only_changed';
    }
  | {
      kind: 'auto_push';
      localRealState: AppDataState;
      localHash: string;
      demoStrippedCount: number;
      variant: string | null;
      warnings: string[];
      reason: 'cloud_empty' | 'local_only_changed';
    }
  | { kind: 'conflict'; conflict: PendingSyncConflict };

export function evaluateSyncPlan(
  local: AppDataState,
  remoteRow: SupabaseSyncRow | null,
  userId: string,
  trigger: SyncConflictTrigger
): SyncPlanResult {
  const stateHasReal = (s: AppDataState) =>
    hasRealUserRecords({
      wallets: s.wallets,
      transactions: s.transactions as unknown as Array<{ id: string; isDemo?: boolean } & Record<string, unknown>>,
      debts: s.debts as unknown as Array<{ id: string; isDemo?: boolean } & Record<string, unknown>>,
      recurringRules: s.recurringRules as unknown as Array<{ id: string; isDemo?: boolean } & Record<string, unknown>>,
      budgets: s.budgets as unknown as Array<{ id: string; isDemo?: boolean } & Record<string, unknown>>,
      savingsGoals: s.savingsGoals as unknown as Array<{ id: string; isDemo?: boolean } & Record<string, unknown>>,
    });

  const { cleanState: localRealState, demoStrippedCount } = getNormalizedRealState(local);
  const localHasReal = stateHasReal(localRealState);
  const localHash = computeCanonicalContentHash(localRealState);

  const extracted = extractFinanceWebV1Payload(remoteRow);
  if (extracted.status === 'not_found') {
    return {
      kind: 'not_found',
      localHasReal,
      localRealState,
      localHash,
      demoStrippedCount,
    };
  }
  if (extracted.status === 'format_error') {
    return {
      kind: 'format_error',
      error: extracted.error,
      warnings: extracted.warnings,
    };
  }

  const cloudBuilt = buildCloudReplacedState(localRealState, extracted.payload);
  const cloudState = cloudBuilt.nextState;
  const cloudHasReal = stateHasReal(cloudState);
  const cloudHash = computeCanonicalContentHash(cloudState);
  const allWarnings = [...extracted.warnings, ...cloudBuilt.warnings].slice(0, 20);
  const cloudLastModified = extracted.savedAt || remoteRow?.updated_at || getLatestModifiedIso(cloudState);

  // 1. Both empty (or demo-only)
  if (!localHasReal && !cloudHasReal) {
    return {
      kind: 'noop',
      demoStrippedCount,
      warnings: allWarnings,
      savedAt: cloudLastModified,
      variant: extracted.variant,
    };
  }

  // 2. Local empty (or demo-only) & cloud has real records -> auto pull (demo never counts as conflict!)
  if (!localHasReal && cloudHasReal) {
    return {
      kind: 'auto_pull',
      cloudState,
      pulledCount:
        cloudState.transactions.length +
        cloudState.debts.length +
        cloudState.recurringRules.length +
        cloudState.budgets.length +
        cloudState.savingsGoals.length,
      demoStrippedCount,
      savedAt: cloudLastModified,
      variant: extracted.variant,
      warnings: allWarnings,
      cloudHash,
      reason: 'local_empty',
    };
  }

  // 3. Local has real records & cloud is empty -> auto push
  if (localHasReal && !cloudHasReal) {
    return {
      kind: 'auto_push',
      localRealState,
      localHash,
      demoStrippedCount,
      variant: extracted.variant,
      warnings: allWarnings,
      reason: 'cloud_empty',
    };
  }

  // 4. Both identical -> no dialog, no redundant write
  if (localHash === cloudHash) {
    return {
      kind: 'identical',
      localRealState,
      localHash,
      cloudHash,
      demoStrippedCount,
      savedAt: cloudLastModified,
      variant: extracted.variant,
      warnings: allWarnings,
    };
  }

  // 5. Check last synced baseline — if only ONE side changed, sync normally without dialog
  const baseline = loadSyncMeta(userId);
  if (baseline?.contentHash && trigger !== 'push_conflict') {
    const localChanged = localHash !== baseline.contentHash;
    const cloudChanged = cloudHash !== baseline.contentHash;
    if (!localChanged && cloudChanged) {
      return {
        kind: 'auto_pull',
        cloudState,
        pulledCount:
          cloudState.transactions.length +
          cloudState.debts.length +
          cloudState.recurringRules.length +
          cloudState.budgets.length +
          cloudState.savingsGoals.length,
        demoStrippedCount,
        savedAt: cloudLastModified,
        variant: extracted.variant,
        warnings: allWarnings,
        cloudHash,
        reason: 'cloud_only_changed',
      };
    }
    if (localChanged && !cloudChanged) {
      return {
        kind: 'auto_push',
        localRealState,
        localHash,
        demoStrippedCount,
        variant: extracted.variant,
        warnings: allWarnings,
        reason: 'local_only_changed',
      };
    }
  }

  // 6. Real conflict: both sides differ with real user data -> NEVER auto-decide!
  // Compute full previews for Local, Cloud, and Merge estimate so the user decides.
  const mergedBuilt = buildMergedResolutionState(localRealState, extracted.payload);
  const localLastModified = getLatestModifiedIso(localRealState);
  const mergedLastModified =
    localLastModified && cloudLastModified
      ? Date.parse(localLastModified) >= Date.parse(cloudLastModified)
        ? localLastModified
        : cloudLastModified
      : localLastModified || cloudLastModified;

  const remoteMeta = getEnvelopeMeta(remoteRow);
  const baselineRev = loadSyncMeta(userId)?.rev || 0;
  const selfDeviceId = getDeviceId();
  const conflictSummary = buildConflictSummaryForAi({
    localState: localRealState,
    cloudState,
    localDeviceId: selfDeviceId,
    remoteDeviceId: remoteMeta.deviceId,
    localRev: baselineRev,
    remoteRev: remoteMeta.rev,
    localLastModified,
    cloudLastModified,
  });

  const conflict: PendingSyncConflict = {
    id: `sc_${Date.now().toString(36)}`,
    trigger,
    detectedAt: new Date().toISOString(),
    envelopeVariant: extracted.variant,
    parseWarnings: [...allWarnings, ...mergedBuilt.warnings].slice(0, 20),
    demoStrippedCount,
    localHash,
    cloudHash,
    local: {
      ...buildSyncSidePreview(localRealState, localLastModified),
      deviceId: selfDeviceId,
      rev: baselineRev,
    },
    cloud: {
      ...buildSyncSidePreview(cloudState, cloudLastModified),
      deviceId: remoteMeta.deviceId,
      rev: remoteMeta.rev,
    },
    merged: buildSyncSidePreview(mergedBuilt.nextState, mergedLastModified, {
      addedFromCloudCount: mergedBuilt.addedFromCloudCount,
      duplicateSkippedCount: mergedBuilt.duplicateSkippedCount,
    }),
    remoteRow,
    remotePayload: extracted.payload,
    localRev: baselineRev,
    remoteRev: remoteMeta.rev,
    localDeviceId: selfDeviceId,
    remoteDeviceId: remoteMeta.deviceId,
    overlappingIds: conflictSummary.overlappingItems.map((it) => `${it.collection}:${it.id}`),
    conflictSummary,
    aiStatus: 'idle',
    aiDecision: null,
  };

  return { kind: 'conflict', conflict };
}

// --- Privacy-Safe AI Conflict Summary & Decision Helpers ---
// STRICTLY excludes API keys, PIN, hidden/stealth notes, attachments, and full transaction notes!
export function buildConflictSummaryForAi(params: {
  localState: AppDataState;
  cloudState: AppDataState;
  localDeviceId: string | null;
  remoteDeviceId: string | null;
  localRev: number;
  remoteRev: number;
  localLastModified: string | null;
  cloudLastModified: string | null;
}): SyncConflictSummaryPayload {
  const { cleanState: local } = getNormalizedRealState(params.localState);
  const { cleanState: cloud } = getNormalizedRealState(params.cloudState);

  const countRecords = (s: AppDataState) => ({
    wallets: s.wallets.length,
    transactions: s.transactions.length,
    debts: s.debts.length,
    recurringRules: s.recurringRules.length,
    budgets: s.budgets.length,
    savingsGoals: s.savingsGoals.length,
    categories: s.categories.length,
    tags: s.tags.length,
    templates: normalizeTemplates(s.templates).length,
    tombstones: Object.keys(s.tombstones || {}).length,
  });

  const localCounts = countRecords(local);
  const cloudCounts = countRecords(cloud);

  const localWalletMap = computeWalletBalances(local.wallets, local.transactions);
  const cloudWalletMap = computeWalletBalances(cloud.wallets, cloud.transactions);

  const diffCollection = (
    collection: string,
    localArr: Array<Record<string, unknown> & { id: string }>,
    cloudArr: Array<Record<string, unknown> & { id: string }>,
    compareFields: string[]
  ) => {
    const lMap = new Map(localArr.map((x) => [x.id, x]));
    const cMap = new Map(cloudArr.map((x) => [x.id, x]));
    let localAdded = 0;
    let cloudAdded = 0;
    let editedBoth = 0;
    const overlaps: SyncConflictOverlapItem[] = [];

    for (const id of lMap.keys()) {
      if (!cMap.has(id)) localAdded++;
    }
    for (const id of cMap.keys()) {
      if (!lMap.has(id)) cloudAdded++;
    }
    for (const [id, lItem] of lMap.entries()) {
      const cItem = cMap.get(id);
      if (!cItem) continue;
      const changedFields: string[] = [];
      for (const f of compareFields) {
        if (JSON.stringify(lItem[f] ?? null) !== JSON.stringify(cItem[f] ?? null)) {
          changedFields.push(f);
        }
      }
      if (changedFields.length > 0) {
        editedBoth++;
        if (overlaps.length < 20) {
          overlaps.push({
            collection,
            id,
            localUpdatedAt: typeof lItem.updatedAt === 'string' ? lItem.updatedAt : null,
            cloudUpdatedAt: typeof cItem.updatedAt === 'string' ? cItem.updatedAt : null,
            changedFields,
            ...(collection === 'transactions' && Number.isFinite(Number(lItem.amount))
              ? { localAmountKs: Math.round(Number(lItem.amount)) }
              : {}),
            ...(collection === 'transactions' && Number.isFinite(Number(cItem.amount))
              ? { cloudAmountKs: Math.round(Number(cItem.amount)) }
              : {}),
          });
        }
      }
    }
    return { localAdded, cloudAdded, editedBoth, overlaps };
  };

  const txDiff = diffCollection(
    'transactions',
    local.transactions as unknown as Array<Record<string, unknown> & { id: string }>,
    cloud.transactions as unknown as Array<Record<string, unknown> & { id: string }>,
    ['type', 'amount', 'walletId', 'toWalletId', 'categoryId', 'date', 'time']
  );
  const debtDiff = diffCollection(
    'debts',
    local.debts as unknown as Array<Record<string, unknown> & { id: string }>,
    cloud.debts as unknown as Array<Record<string, unknown> & { id: string }>,
    ['type', 'amount', 'paidAmount', 'dueDate', 'settled']
  );
  const recDiff = diffCollection(
    'recurringRules',
    local.recurringRules as unknown as Array<Record<string, unknown> & { id: string }>,
    cloud.recurringRules as unknown as Array<Record<string, unknown> & { id: string }>,
    ['type', 'amount', 'walletId', 'frequency', 'nextDueDate', 'active']
  );
  const bgtDiff = diffCollection(
    'budgets',
    local.budgets as unknown as Array<Record<string, unknown> & { id: string }>,
    cloud.budgets as unknown as Array<Record<string, unknown> & { id: string }>,
    ['categoryId', 'monthlyLimit', 'carryOverEnabled']
  );
  const goalDiff = diffCollection(
    'savingsGoals',
    local.savingsGoals as unknown as Array<Record<string, unknown> & { id: string }>,
    cloud.savingsGoals as unknown as Array<Record<string, unknown> & { id: string }>,
    ['targetAmount', 'savedAmount', 'deadline']
  );

  const localAdded =
    txDiff.localAdded + debtDiff.localAdded + recDiff.localAdded + bgtDiff.localAdded + goalDiff.localAdded;
  const cloudAdded =
    txDiff.cloudAdded + debtDiff.cloudAdded + recDiff.cloudAdded + bgtDiff.cloudAdded + goalDiff.cloudAdded;
  const overlappingItems = [
    ...txDiff.overlaps,
    ...debtDiff.overlaps,
    ...recDiff.overlaps,
    ...bgtDiff.overlaps,
    ...goalDiff.overlaps,
  ].slice(0, 20);
  const overlappingCount =
    txDiff.editedBoth + debtDiff.editedBoth + recDiff.editedBoth + bgtDiff.editedBoth + goalDiff.editedBoth;

  const localRealTotal =
    localCounts.transactions + localCounts.debts + localCounts.recurringRules + localCounts.budgets + localCounts.savingsGoals;
  const cloudRealTotal =
    cloudCounts.transactions + cloudCounts.debts + cloudCounts.recurringRules + cloudCounts.budgets + cloudCounts.savingsGoals;

  const localWalletNonZero = local.wallets.some((w) => !isWalletDemoOpening(w) && (Number(w.openingBalance) || 0) !== 0);
  const cloudWalletNonZero = cloud.wallets.some((w) => !isWalletDemoOpening(w) && (Number(w.openingBalance) || 0) !== 0);

  const localEmptyOrDemoOnly = localRealTotal === 0 && !localWalletNonZero;
  const cloudEmptyOrDemoOnly = cloudRealTotal === 0 && !cloudWalletNonZero;

  const localTime = params.localLastModified ? Date.parse(params.localLastModified) || 0 : 0;
  const cloudTime = params.cloudLastModified ? Date.parse(params.cloudLastModified) || 0 : 0;

  const localIsSupersetOfCloud = cloudAdded === 0 && overlappingCount === 0 && localAdded > 0 && localTime >= cloudTime;
  const cloudIsSupersetOfLocal = localAdded === 0 && overlappingCount === 0 && cloudAdded > 0 && cloudTime >= localTime;

  const localStats: SyncConflictSideStats = {
    deviceId: params.localDeviceId,
    rev: params.localRev,
    lastModified: params.localLastModified,
    counts: localCounts,
    walletTotalKs: computeTotalWalletBalance(localWalletMap),
    walletBalances: local.wallets.map((w) => ({
      id: w.id,
      name: w.name,
      balanceKs: Math.round(localWalletMap[w.id] ?? 0),
    })),
    addedCount: localAdded,
    editedCount: overlappingCount,
    deletedCount: Object.keys(local.tombstones || {}).length,
  };

  const cloudStats: SyncConflictSideStats = {
    deviceId: params.remoteDeviceId,
    rev: params.remoteRev,
    lastModified: params.cloudLastModified,
    counts: cloudCounts,
    walletTotalKs: computeTotalWalletBalance(cloudWalletMap),
    walletBalances: cloud.wallets.map((w) => ({
      id: w.id,
      name: w.name,
      balanceKs: Math.round(cloudWalletMap[w.id] ?? 0),
    })),
    addedCount: cloudAdded,
    editedCount: overlappingCount,
    deletedCount: Object.keys(cloud.tombstones || {}).length,
  };

  return {
    local: localStats,
    cloud: cloudStats,
    overlappingCount,
    overlappingItems,
    localEmptyOrDemoOnly,
    cloudEmptyOrDemoOnly,
    localIsSupersetOfCloud,
    cloudIsSupersetOfLocal,
  };
}

export function buildDeterministicConflictFallback(
  summary: SyncConflictSummaryPayload,
  errorNote?: string
): AiConflictDecision {
  const now = new Date().toISOString();
  if (summary.localEmptyOrDemoOnly && !summary.cloudEmptyOrDemoOnly) {
    return {
      decision: 'use_cloud',
      confidence: 0.9,
      reason_my: 'ဒီဖုန်းတွင် ကိုယ်ပိုင်စာရင်း မရှိသေးသဖြင့် Cloud ဒေတာကို ယူရန် အကြံပြုပါသည်။',
      reason_en: 'This device has no real records yet, so Cloud data is recommended.',
      source: 'fallback',
      decidedAt: now,
      ...(errorNote ? { errorNote } : {}),
    };
  }
  if (summary.cloudEmptyOrDemoOnly && !summary.localEmptyOrDemoOnly) {
    return {
      decision: 'keep_device',
      confidence: 0.9,
      reason_my: 'Cloud တွင် ကိုယ်ပိုင်စာရင်း မရှိသေးသဖြင့် ဒီဖုန်းဒေတာကို ထားရှိရန် အကြံပြုပါသည်။',
      reason_en: 'Cloud has no real records yet, so keeping this device data is recommended.',
      source: 'fallback',
      decidedAt: now,
      ...(errorNote ? { errorNote } : {}),
    };
  }
  if (summary.overlappingCount > 0) {
    return {
      decision: 'merge',
      confidence: 0.62,
      reason_my: `တူညီသော မှတ်တမ်း ${summary.overlappingCount} ခုကို နှစ်ဖက်လုံးပြင်ထားပါသည်။ စိတ်ချရစေရန် Merge ကို အကြံပြုပြီး ကိုယ်တိုင်စစ်ဆေးအတည်ပြုပေးပါ။`,
      reason_en: `${summary.overlappingCount} overlapping record(s) changed on both sides. Merge is recommended — please review and confirm.`,
      source: 'fallback',
      decidedAt: now,
      ...(errorNote ? { errorNote } : {}),
    };
  }
  return {
    decision: 'merge',
    confidence: 0.78,
    reason_my: 'နှစ်ဖက်လုံးတွင် သီးခြားမှတ်တမ်းများ ရှိနေသဖြင့် ဒေတာမပျောက်စေရန် Merge လုပ်ရန် အကြံပြုပါသည်။',
    reason_en: 'Both sides contain unique records — Merge safely combines them without data loss.',
    source: 'fallback',
    decidedAt: now,
    ...(errorNote ? { errorNote } : {}),
  };
}

// Strict safety rule:
// - 'merge' is the safe default and may auto-apply.
// - Destructive decisions ('use_cloud' | 'keep_device') auto-apply ONLY when confidence >= 0.85
//   AND one side is clearly empty/demo-only or a strict superset of the other!
export function canAutoApplyAiDecision(
  decision: AiConflictDecision,
  summary?: SyncConflictSummaryPayload | null
): boolean {
  if (!decision) return false;
  if (decision.decision === 'merge') {
    return true;
  }
  if (decision.confidence < 0.85 || !summary) return false;
  if (decision.decision === 'use_cloud') {
    return Boolean(summary.localEmptyOrDemoOnly || summary.cloudIsSupersetOfLocal);
  }
  if (decision.decision === 'keep_device') {
    return Boolean(summary.cloudEmptyOrDemoOnly || summary.localIsSupersetOfCloud);
  }
  return false;
}

export async function requestAiConflictDecision(params: {
  summary: SyncConflictSummaryPayload;
  language: 'my' | 'en';
  customApiKey?: string;
  keyMask?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<AiConflictDecision> {
  const timeoutMs = params.timeoutMs ?? 10000;
  const doFetch = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await doFetch('/api/gemini/resolve-sync-conflict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        summary: params.summary,
        language: params.language,
        ...(params.customApiKey ? { customApiKey: params.customApiKey } : {}),
      }),
    });

    const data = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    if (!resp.ok || !data) {
      const code = typeof data?.code === 'string' ? data.code : `HTTP_${resp.status}`;
      const msg = typeof data?.error === 'string' ? data.error : `HTTP ${resp.status}`;
      const err = new Error(msg) as Error & { status?: number; code?: string };
      err.status = resp.status;
      err.code = code;
      throw err;
    }

    const d = data.decision;
    const conf = Number(data.confidence);
    if ((d !== 'merge' && d !== 'use_cloud' && d !== 'keep_device') || !Number.isFinite(conf)) {
      return buildDeterministicConflictFallback(params.summary, 'INVALID_JSON');
    }

    return {
      decision: d,
      confidence: Math.max(0, Math.min(1, conf)),
      reason_my:
        typeof data.reason_my === 'string' && data.reason_my.trim()
          ? data.reason_my.trim()
          : 'ဒေတာ မပျောက်စေရန် အကြံပြုချက်အတိုင်း ရွေးချယ်ပေးပါ။',
      reason_en:
        typeof data.reason_en === 'string' && data.reason_en.trim()
          ? data.reason_en.trim()
          : 'Recommended action based on your sync summary.',
      source: 'ai',
      decidedAt: new Date().toISOString(),
      model: typeof data.model === 'string' ? data.model : 'gemini-helium',
      keyMask: params.keyMask,
    };
  } catch (err) {
    const e = err as Error & { status?: number; code?: string; name?: string };
    // Let rate-limit / invalid-key bubble up ONLY when caller wants key rotation
    if (
      params.customApiKey &&
      (e.status === 429 ||
        e.status === 401 ||
        e.status === 403 ||
        e.code === 'RATE_LIMIT' ||
        e.code === 'INVALID_KEY')
    ) {
      throw e;
    }
    const note = e.name === 'AbortError' ? 'TIMEOUT_10S' : e.code || e.message || 'AI_UNAVAILABLE';
    return buildDeterministicConflictFallback(params.summary, note);
  } finally {
    clearTimeout(timer);
  }
}

// --- Native WebSocket Supabase Realtime Client (zero extra npm deps) ---
export interface RealtimePresenceDevice {
  deviceId: string;
  deviceName?: string;
  lastSeen: string;
}

export interface SupabaseRealtimeCallbacks {
  onStatus: (status: 'connected' | 'connecting' | 'disconnected' | 'unavailable') => void;
  onRemoteChange: (payload: {
    source: 'postgres_changes' | 'broadcast';
    rev?: number;
    hash?: string;
    deviceId?: string;
    mutationId?: string;
  }) => void;
  onPresenceChange: (devices: RealtimePresenceDevice[]) => void;
}

export class SupabaseRealtimeClient {
  private ws: WebSocket | null = null;
  private refCounter = 1;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private closedManually = false;
  private joinedPgTopic = '';
  private joinedBcTopic = '';
  private pgJoined = false;
  private bcJoined = false;
  private pgJoinRef = '';
  private bcJoinRef = '';
  private session: AuthSession;
  private deviceId: string;
  private deviceName: string;
  private callbacks: SupabaseRealtimeCallbacks;
  private presenceMap = new Map<string, RealtimePresenceDevice>();

  constructor(
    session: AuthSession,
    deviceId: string,
    deviceName: string,
    callbacks: SupabaseRealtimeCallbacks
  ) {
    this.session = session;
    this.deviceId = deviceId;
    this.deviceName = deviceName;
    this.callbacks = callbacks;
  }

  public updateSession(session: AuthSession): void {
    this.session = session;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (this.joinedPgTopic) {
        this.send({
          topic: this.joinedPgTopic,
          event: 'access_token',
          payload: { access_token: session.access_token },
        });
      }
      if (this.joinedBcTopic) {
        this.send({
          topic: this.joinedBcTopic,
          event: 'access_token',
          payload: { access_token: session.access_token },
        });
      }
    }
  }

  public connect(): void {
    if (this.closedManually) return;
    if (typeof WebSocket === 'undefined' || !SB_URL || !SB_ANON) {
      this.callbacks.onStatus('unavailable');
      return;
    }
    this.cleanupSocket();
    this.pgJoined = false;
    this.bcJoined = false;
    this.callbacks.onStatus('connecting');

    const wsBase = SB_URL.replace(/^http/i, 'ws').replace(/\/+$/, '');
    const url = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(SB_ANON)}&vsn=1.0.0`;

    try {
      this.ws = new WebSocket(url);
    } catch {
      this.callbacks.onStatus('unavailable');
      this.scheduleReconnect();
      return;
    }

    this.joinedPgTopic = `realtime:public:${SYNC_TABLE}:${this.session.user.id}`;
    this.joinedBcTopic = `realtime:sync_live:${this.session.user.id}`;

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;

      // 1. postgres_changes on the single user_id row in ai_studio_sync
      this.pgJoinRef = this.send({
        topic: this.joinedPgTopic,
        event: 'phx_join',
        payload: {
          config: {
            broadcast: { self: false },
            presence: { key: this.deviceId },
            postgres_changes: [
              {
                event: '*',
                schema: 'public',
                table: SYNC_TABLE,
                filter: `${SYNC_ROW_KEY}=eq.${this.session.user.id}`,
              },
            ],
          },
          access_token: this.session.access_token,
        },
      });

      // 2. Broadcast + Presence channel scoped by user id (fast <1s ping even if DB replication is toggled off)
      this.bcJoinRef = this.send({
        topic: this.joinedBcTopic,
        event: 'phx_join',
        payload: {
          config: {
            broadcast: { self: false },
            presence: { key: this.deviceId },
          },
          access_token: this.session.access_token,
        },
      });

      this.heartbeatTimer = setInterval(() => {
        this.send({ topic: 'phoenix', event: 'heartbeat', payload: {} });
        if (this.bcJoined) this.sendPresencePing();
      }, 25000);
    };

    this.ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data || '{}')) as {
          topic?: string;
          event?: string;
          ref?: string;
          payload?: Record<string, unknown>;
        };
        if (msg.event === 'phx_reply' && msg.payload) {
          const ok = msg.payload.status === 'ok';
          if (msg.ref && msg.ref === this.bcJoinRef) {
            if (ok && !this.bcJoined) {
              this.bcJoined = true;
              this.callbacks.onStatus('connected');
              this.sendPresencePing();
            } else if (!ok && !this.pgJoined) {
              this.callbacks.onStatus('unavailable');
            }
            return;
          }
          if (msg.ref && msg.ref === this.pgJoinRef) {
            if (ok) {
              this.pgJoined = true;
              this.callbacks.onStatus('connected');
            } else if (!this.bcJoined) {
              this.callbacks.onStatus('unavailable');
            }
            return;
          }
        }
        if (msg.event === 'system' && msg.payload && msg.payload.status === 'error') {
          if (msg.topic === this.joinedPgTopic) this.pgJoined = false;
          if (!this.bcJoined && !this.pgJoined) {
            this.callbacks.onStatus('unavailable');
          }
          return;
        }
        if (msg.event === 'postgres_changes') {
          const pgMeta = extractPostgresChangesMeta(msg.payload);
          this.callbacks.onRemoteChange({
            source: 'postgres_changes',
            rev: pgMeta.rev,
            hash: pgMeta.hash,
            deviceId: pgMeta.deviceId,
            mutationId: pgMeta.mutationId,
          });
          return;
        }
        if (msg.event === 'broadcast' && msg.payload) {
          const inner = msg.payload.payload as Record<string, unknown> | undefined;
          if (msg.payload.event === 'sync_updated' && inner) {
            const devId = typeof inner.deviceId === 'string' ? inner.deviceId : undefined;
            const mutId = typeof inner.mutationId === 'string' ? inner.mutationId : undefined;
            const hash = typeof inner.hash === 'string' && inner.hash ? inner.hash : undefined;
            if (devId === this.deviceId || (mutId && isLocalMutationId(mutId))) return;
            this.callbacks.onRemoteChange({
              source: 'broadcast',
              rev: typeof inner.rev === 'number' ? inner.rev : undefined,
              hash,
              deviceId: devId,
              mutationId: mutId,
            });
          } else if (msg.payload.event === 'device_ping' && inner && typeof inner.deviceId === 'string') {
            this.presenceMap.set(inner.deviceId, {
              deviceId: inner.deviceId,
              deviceName: typeof inner.deviceName === 'string' ? inner.deviceName : undefined,
              lastSeen: new Date().toISOString(),
            });
            this.emitPresence();
          }
          return;
        }
        if (msg.event === 'presence_state' && msg.payload) {
          for (const [key, val] of Object.entries(msg.payload)) {
            const metas = (val as { metas?: Array<Record<string, unknown>> })?.metas || [];
            const meta = metas[0];
            this.presenceMap.set(key, {
              deviceId: key,
              deviceName: typeof meta?.deviceName === 'string' ? meta.deviceName : undefined,
              lastSeen: new Date().toISOString(),
            });
          }
          this.emitPresence();
          return;
        }
        if (msg.event === 'presence_diff' && msg.payload) {
          const joins = (msg.payload.joins || {}) as Record<string, { metas?: Array<Record<string, unknown>> }>;
          const leaves = (msg.payload.leaves || {}) as Record<string, unknown>;
          for (const [key, val] of Object.entries(joins)) {
            const meta = val?.metas?.[0];
            this.presenceMap.set(key, {
              deviceId: key,
              deviceName: typeof meta?.deviceName === 'string' ? meta.deviceName : undefined,
              lastSeen: new Date().toISOString(),
            });
          }
          for (const key of Object.keys(leaves)) {
            if (key !== this.deviceId) this.presenceMap.delete(key);
          }
          this.emitPresence();
        }
      } catch {
        // ignore malformed frames
      }
    };

    this.ws.onclose = () => {
      this.pgJoined = false;
      this.bcJoined = false;
      this.clearHeartbeat();
      if (!this.closedManually) {
        this.callbacks.onStatus('disconnected');
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = () => {
      this.callbacks.onStatus('disconnected');
    };
  }

  public broadcastSyncUpdated(meta: { rev: number; mutationId: string; hash?: string }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.joinedBcTopic) return;
    this.send({
      topic: this.joinedBcTopic,
      event: 'broadcast',
      payload: {
        type: 'broadcast',
        event: 'sync_updated',
        payload: {
          deviceId: this.deviceId,
          deviceName: this.deviceName,
          rev: meta.rev,
          mutationId: meta.mutationId,
          ...(meta.hash ? { hash: meta.hash } : {}),
          sentAt: new Date().toISOString(),
        },
      },
    });
  }

  private sendPresencePing(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.joinedBcTopic) return;
    this.presenceMap.set(this.deviceId, {
      deviceId: this.deviceId,
      deviceName: this.deviceName,
      lastSeen: new Date().toISOString(),
    });
    this.emitPresence();
    this.send({
      topic: this.joinedBcTopic,
      event: 'presence',
      payload: {
        type: 'presence',
        event: 'track',
        payload: {
          deviceId: this.deviceId,
          deviceName: this.deviceName,
          onlineAt: new Date().toISOString(),
        },
      },
    });
    this.send({
      topic: this.joinedBcTopic,
      event: 'broadcast',
      payload: {
        type: 'broadcast',
        event: 'device_ping',
        payload: {
          deviceId: this.deviceId,
          deviceName: this.deviceName,
        },
      },
    });
  }

  private emitPresence(): void {
    const cutoff = Date.now() - 90_000;
    const list: RealtimePresenceDevice[] = [];
    for (const [k, v] of this.presenceMap.entries()) {
      if (k === this.deviceId || (Date.parse(v.lastSeen) || 0) >= cutoff) {
        list.push(v);
      } else {
        this.presenceMap.delete(k);
      }
    }
    this.callbacks.onPresenceChange(list);
  }

  private send(frame: { topic: string; event: string; payload: Record<string, unknown> }): string {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return '';
    const ref = String(this.refCounter++);
    try {
      this.ws.send(JSON.stringify({ ...frame, ref }));
      return ref;
    } catch {
      return '';
    }
  }

  private scheduleReconnect(): void {
    if (this.closedManually || this.reconnectTimer) return;
    const delay = Math.min(30000, 1000 * Math.pow(2, this.reconnectAttempts));
    this.reconnectAttempts = Math.min(this.reconnectAttempts + 1, 6);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private cleanupSocket(): void {
    this.clearHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }

  public disconnect(): void {
    this.closedManually = true;
    this.cleanupSocket();
  }
}


