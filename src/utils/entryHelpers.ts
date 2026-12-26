import {
  Category,
  EntryMemory,
  EntryTypeMemory,
  Transaction,
  TransactionTemplate,
  TransactionType,
  Wallet,
} from '../types';

export const QUICK_AMOUNTS = [1000, 5000, 10000, 50000, 100000] as const;

const MYANMAR_DIGITS = '၀၁၂၃၄၅၆၇၈၉';

export function normalizeMyanmarDigits(input: string): string {
  return input.replace(/[၀-၉]/g, (ch) => String(MYANMAR_DIGITS.indexOf(ch)));
}

/**
 * Current date in Asia/Yangon timezone (YYYY-MM-DD).
 */
export function yangonTodayDateStr(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Yangon',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to local date if Intl timezone unavailable
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Current 24-hour time in Asia/Yangon timezone (HH:mm).
 */
export function yangonCurrentTimeStr(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Yangon',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    let h = parts.find((p) => p.type === 'hour')?.value;
    const m = parts.find((p) => p.type === 'minute')?.value;
    if (h === '24') h = '00';
    if (h && m) return `${h}:${m}`;
  } catch {
    // Fallback to local time if Intl timezone unavailable
  }
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function createEmptyEntryMemory(): EntryMemory {
  return {
    byType: {},
    recentNotes: [],
  };
}

export function normalizeEntryMemory(raw: unknown): EntryMemory {
  if (!raw || typeof raw !== 'object') return createEmptyEntryMemory();
  const obj = raw as Record<string, unknown>;
  const rawByType = obj.byType && typeof obj.byType === 'object' ? (obj.byType as Record<string, unknown>) : {};

  const normCounts = (c: unknown): Record<string, number> | undefined => {
    if (!c || typeof c !== 'object') return undefined;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(c as Record<string, unknown>)) {
      const n = Number(v);
      if (k && Number.isFinite(n) && n > 0) out[k] = Math.round(n);
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };

  const normType = (t: unknown): EntryTypeMemory | undefined => {
    if (!t || typeof t !== 'object') return undefined;
    const o = t as Record<string, unknown>;
    const mem: EntryTypeMemory = {};
    if (typeof o.lastCategoryId === 'string' && o.lastCategoryId) mem.lastCategoryId = o.lastCategoryId;
    if (typeof o.lastWalletId === 'string' && o.lastWalletId) mem.lastWalletId = o.lastWalletId;
    if (typeof o.lastToWalletId === 'string' && o.lastToWalletId) mem.lastToWalletId = o.lastToWalletId;
    const cc = normCounts(o.categoryCounts);
    const wc = normCounts(o.walletCounts);
    const twc = normCounts(o.toWalletCounts);
    if (cc) mem.categoryCounts = cc;
    if (wc) mem.walletCounts = wc;
    if (twc) mem.toWalletCounts = twc;
    return Object.keys(mem).length > 0 ? mem : undefined;
  };

  const byType: EntryMemory['byType'] = {};
  const inc = normType(rawByType.income);
  const exp = normType(rawByType.expense);
  const tr = normType(rawByType.transfer);
  if (inc) byType.income = inc;
  if (exp) byType.expense = exp;
  if (tr) byType.transfer = tr;

  const recentNotes = Array.isArray(obj.recentNotes)
    ? obj.recentNotes
        .filter((x): x is string => typeof x === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
        .filter((s, idx, arr) => arr.findIndex((a) => a.toLowerCase() === s.toLowerCase()) === idx)
        .slice(0, 30)
    : [];

  return {
    byType,
    recentNotes,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export function normalizeTemplates(raw: unknown): TransactionTemplate[] {
  if (!Array.isArray(raw)) return [];
  const out: TransactionTemplate[] = [];
  const seen = new Set<string>();
  const nowIso = new Date().toISOString();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : '';
    const name = typeof o.name === 'string' ? o.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const type: TransactionType =
      o.type === 'income' || o.type === 'transfer' ? o.type : 'expense';
    const rawAmt = Number(o.amount);
    const amount = Number.isFinite(rawAmt) && rawAmt > 0 ? Math.round(rawAmt) : undefined;
    out.push({
      id,
      name: name.slice(0, 60),
      type,
      amount,
      walletId: typeof o.walletId === 'string' && o.walletId ? o.walletId : undefined,
      toWalletId: type === 'transfer' && typeof o.toWalletId === 'string' && o.toWalletId ? o.toWalletId : undefined,
      categoryId: type !== 'transfer' && typeof o.categoryId === 'string' && o.categoryId ? o.categoryId : undefined,
      note: typeof o.note === 'string' ? o.note.trim().slice(0, 160) : undefined,
      sortOrder: Number.isFinite(Number(o.sortOrder)) ? Number(o.sortOrder) : i,
      createdAt: typeof o.createdAt === 'string' ? o.createdAt : nowIso,
      updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : nowIso,
    });
  }
  return out.sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Updates recent/frequent entry memory after saving a transaction.
 */
export function recordTransactionMemory(
  prev: EntryMemory | undefined,
  tx: Pick<Transaction, 'type' | 'walletId' | 'toWalletId' | 'categoryId' | 'note'>,
  nowIso: string = new Date().toISOString()
): EntryMemory {
  const base = prev ? normalizeEntryMemory(prev) : createEmptyEntryMemory();
  const prevType = base.byType[tx.type] || {};
  const nextType: EntryTypeMemory = {
    ...prevType,
    categoryCounts: { ...(prevType.categoryCounts || {}) },
    walletCounts: { ...(prevType.walletCounts || {}) },
    toWalletCounts: { ...(prevType.toWalletCounts || {}) },
  };

  if (tx.walletId) {
    nextType.lastWalletId = tx.walletId;
    nextType.walletCounts![tx.walletId] = (nextType.walletCounts![tx.walletId] || 0) + 1;
  }
  if (tx.type === 'transfer' && tx.toWalletId) {
    nextType.lastToWalletId = tx.toWalletId;
    nextType.toWalletCounts![tx.toWalletId] = (nextType.toWalletCounts![tx.toWalletId] || 0) + 1;
  }
  if (tx.type !== 'transfer' && tx.categoryId) {
    nextType.lastCategoryId = tx.categoryId;
    nextType.categoryCounts![tx.categoryId] = (nextType.categoryCounts![tx.categoryId] || 0) + 1;
  }

  let recentNotes = [...base.recentNotes];
  const trimmedNote = (tx.note || '').trim();
  if (trimmedNote) {
    recentNotes = [
      trimmedNote,
      ...recentNotes.filter((n) => n.toLowerCase() !== trimmedNote.toLowerCase()),
    ].slice(0, 30);
  }

  return {
    byType: {
      ...base.byType,
      [tx.type]: nextType,
    },
    recentNotes,
    updatedAt: nowIso,
  };
}

/**
 * Merges two EntryMemory objects (for cloud sync merge resolution).
 */
export function mergeEntryMemory(a?: EntryMemory, b?: EntryMemory): EntryMemory {
  const ma = normalizeEntryMemory(a);
  const mb = normalizeEntryMemory(b);
  const aTime = ma.updatedAt ? Date.parse(ma.updatedAt) : 0;
  const bTime = mb.updatedAt ? Date.parse(mb.updatedAt) : 0;
  const newer = bTime > aTime ? mb : ma;
  const older = bTime > aTime ? ma : mb;

  const mergeCounts = (
    x?: Record<string, number>,
    y?: Record<string, number>
  ): Record<string, number> | undefined => {
    const out: Record<string, number> = { ...(x || {}) };
    for (const [k, v] of Object.entries(y || {})) {
      out[k] = Math.max(out[k] || 0, v);
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };

  const mergeTypeMem = (type: TransactionType): EntryTypeMemory | undefined => {
    const n = newer.byType[type];
    const o = older.byType[type];
    if (!n && !o) return undefined;
    return {
      lastCategoryId: n?.lastCategoryId || o?.lastCategoryId,
      lastWalletId: n?.lastWalletId || o?.lastWalletId,
      lastToWalletId: n?.lastToWalletId || o?.lastToWalletId,
      categoryCounts: mergeCounts(o?.categoryCounts, n?.categoryCounts),
      walletCounts: mergeCounts(o?.walletCounts, n?.walletCounts),
      toWalletCounts: mergeCounts(o?.toWalletCounts, n?.toWalletCounts),
    };
  };

  const seenNotes = new Set<string>();
  const recentNotes: string[] = [];
  for (const n of [...newer.recentNotes, ...older.recentNotes]) {
    const k = n.toLowerCase();
    if (!seenNotes.has(k)) {
      seenNotes.add(k);
      recentNotes.push(n);
    }
    if (recentNotes.length >= 30) break;
  }

  return {
    byType: {
      ...(mergeTypeMem('income') ? { income: mergeTypeMem('income') } : {}),
      ...(mergeTypeMem('expense') ? { expense: mergeTypeMem('expense') } : {}),
      ...(mergeTypeMem('transfer') ? { transfer: mergeTypeMem('transfer') } : {}),
    },
    recentNotes,
    updatedAt: newer.updatedAt || older.updatedAt,
  };
}

/**
 * Ranks categories for a type: last-used first, then most-used, then original order.
 */
export function getRankedCategories(
  categories: Category[],
  memory: EntryMemory | undefined,
  type: 'income' | 'expense'
): Category[] {
  const pool = categories.filter((c) => c.type === type);
  const typeMem = memory?.byType[type];
  if (!typeMem) return pool;
  const lastId = typeMem.lastCategoryId;
  const counts = typeMem.categoryCounts || {};
  return [...pool].sort((a, b) => {
    if (a.id === lastId && b.id !== lastId) return -1;
    if (b.id === lastId && a.id !== lastId) return 1;
    const ca = counts[a.id] || 0;
    const cb = counts[b.id] || 0;
    if (cb !== ca) return cb - ca;
    return 0;
  });
}

/**
 * Ranks wallets for a type & role ('from' | 'to'): last-used first, then most-used, then original order.
 */
export function getRankedWallets(
  wallets: Wallet[],
  memory: EntryMemory | undefined,
  type: TransactionType,
  role: 'from' | 'to' = 'from'
): Wallet[] {
  const typeMem = memory?.byType[type];
  if (!typeMem) return wallets;
  const lastId = role === 'to' ? typeMem.lastToWalletId : typeMem.lastWalletId;
  const counts = (role === 'to' ? typeMem.toWalletCounts : typeMem.walletCounts) || {};
  return [...wallets].sort((a, b) => {
    if (a.id === lastId && b.id !== lastId) return -1;
    if (b.id === lastId && a.id !== lastId) return 1;
    const ca = counts[a.id] || 0;
    const cb = counts[b.id] || 0;
    if (cb !== ca) return cb - ca;
    return 0;
  });
}

export function getDefaultWalletForType(
  wallets: Wallet[],
  memory: EntryMemory | undefined,
  type: TransactionType,
  role: 'from' | 'to' = 'from',
  excludeId?: string
): string {
  const ranked = getRankedWallets(wallets, memory, type, role).filter(
    (w) => !excludeId || w.id !== excludeId
  );
  return ranked[0]?.id || wallets.find((w) => !excludeId || w.id !== excludeId)?.id || '';
}

export function getDefaultCategoryForType(
  categories: Category[],
  memory: EntryMemory | undefined,
  type: TransactionType
): string {
  if (type === 'transfer') return '';
  const ranked = getRankedCategories(categories, memory, type);
  return ranked[0]?.id || '';
}

export function getRecentNotes(
  memory: EntryMemory | undefined,
  transactions: Transaction[],
  limit = 10
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (note?: string) => {
    const t = (note || '').trim();
    if (!t) return;
    const k = t.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(t);
  };
  for (const n of memory?.recentNotes || []) {
    push(n);
    if (out.length >= limit) return out;
  }
  const sorted = [...transactions].sort((a, b) =>
    `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
  );
  for (const tx of sorted) {
    push(tx.note);
    if (out.length >= limit) return out;
  }
  return out;
}

export interface ParsedBulkRow {
  raw: string;
  type: TransactionType;
  amount: number;
  categoryId?: string;
  walletId: string;
  toWalletId?: string;
  note: string;
  date: string;
  valid: boolean;
}

const WALLET_SYNONYMS: Record<string, string[]> = {
  w_cash: ['cash', 'ငွေသား', 'လက်ငင်း'],
  w_kpay: ['kpay', 'kbzpay', 'kbz', 'k pay'],
  w_wave: ['wave', 'wavepay', 'w pay', 'wave money'],
  w_bank: ['bank', 'ဘဏ်', 'aya', 'cb', 'kbzbank', 'mab', 'uab', 'yoma'],
};

const CATEGORY_KEYWORDS: Array<{ idHint: string[]; words: string[]; type: 'income' | 'expense' }> = [
  { idHint: ['c_food'], words: ['food', 'lunch', 'dinner', 'breakfast', 'coffee', 'tea', 'eat', 'meal', 'restaurant', 'နေ့လယ်စာ', 'မနက်စာ', 'ညစာ', 'ထမင်း', 'ကော်ဖီ', 'လက်ဖက်ရည်', 'စား', 'မုန့်'], type: 'expense' },
  { idHint: ['c_transport'], words: ['grab', 'taxi', 'bus', 'car', 'fuel', 'gas', 'transport', 'uber', 'ကားခ', 'ဓာတ်ဆီ', 'ဆီ', 'ဘတ်စ်', 'ခရီး'], type: 'expense' },
  { idHint: ['c_bills'], words: ['bill', 'electric', 'water', 'internet', 'wifi', 'phone', 'bill', 'data', 'topup', 'ဖုန်းဘေ', 'မီးခ', 'ရေခ', 'အင်တာနက်', 'လျှပ်စစ်'], type: 'expense' },
  { idHint: ['c_shopping'], words: ['shop', 'buy', 'clothes', 'market', 'grocer', 'citymart', 'ဈေး', 'ဝယ်', 'အဝတ်', 'ပစ္စည်း'], type: 'expense' },
  { idHint: ['c_health'], words: ['health', 'doctor', 'clinic', 'hospital', 'medicine', 'ဆေး', 'ဆေးရုံ', 'ဆေးခန်း'], type: 'expense' },
  { idHint: ['c_rent'], words: ['rent', 'house', 'apartment', 'room', 'အိမ်လခ', 'အခန်းခ'], type: 'expense' },
  { idHint: ['c_edu'], words: ['edu', 'school', 'course', 'book', 'class', 'သင်တန်း', 'ကျောင်း', 'စာအုပ်'], type: 'expense' },
  { idHint: ['c_entertain'], words: ['movie', 'game', 'fun', 'netflix', 'spotify', 'ရုပ်ရှင်', 'ဂိမ်း', 'အပန်းဖြေ'], type: 'expense' },
  { idHint: ['c_salary'], words: ['salary', 'wage', 'paycheck', 'pay', 'လစာ', 'လုပ်ခ'], type: 'income' },
  { idHint: ['c_bonus'], words: ['bonus', 'gift', 'commission', 'ဆုကြေး', 'ဘောနပ်', 'လက်ဆောင်'], type: 'income' },
  { idHint: ['c_business', 'c_side'], words: ['sale', 'sell', 'profit', 'freelance', 'project', 'ရောင်း', 'အမြတ်', 'စီးပွား'], type: 'income' },
];

/**
 * Simple paste-import parser for rapid bulk entry.
 * Supports lines like:
 *   "5000 lunch"
 *   "12,000 coffee kpay"
 *   "+500000 salary bank"
 *   "၃၅၀၀ ကားခ wave"
 *   "transfer 20000 kpay cash"
 */
export function parseBulkLines(
  text: string,
  categories: Category[],
  wallets: Wallet[],
  memory: EntryMemory | undefined,
  defaultDate: string = yangonTodayDateStr()
): ParsedBulkRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((raw) => {
    const normalized = normalizeMyanmarDigits(raw);
    const lower = normalized.toLowerCase();

    // Detect explicit type sign or keyword
    let type: TransactionType = 'expense';
    if (/^\s*\+/.test(normalized) || /\b(income|salary|bonus|လစာ|ဝင်ငွေ)\b/i.test(lower)) {
      type = 'income';
    } else if (/^\s*(transfer|trf|လွှဲ)\b/i.test(lower) || /->|→/.test(normalized)) {
      type = 'transfer';
    }

    // Extract first numeric amount (supports commas & optional k/ks suffix)
    const amtMatch = normalized.match(/[+-]?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k\b|ks\b|ကျပ်)?/i);
    let amount = 0;
    let remaining = normalized;
    if (amtMatch) {
      let base = Number(amtMatch[1].replace(/,/g, ''));
      if (amtMatch[2] && amtMatch[2].toLowerCase() === 'k' && base < 10000) {
        base *= 1000;
      }
      if (Number.isFinite(base) && base > 0) {
        amount = Math.round(base);
      }
      remaining = (
        normalized.slice(0, amtMatch.index ?? 0) +
        ' ' +
        normalized.slice((amtMatch.index ?? 0) + amtMatch[0].length)
      )
        .replace(/^\s*(transfer|trf|လွှဲ)\b/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    // Detect matching wallets ordered by first appearance in the text
    const matchedWalletHits: Array<{ id: string; pos: number }> = [];
    for (const w of wallets) {
      const wn = w.name.toLowerCase();
      const syns = WALLET_SYNONYMS[w.id] || [];
      let bestPos = -1;
      const candidates = [wn, ...syns].filter(Boolean);
      for (const s of candidates) {
        const idx = lower.indexOf(s);
        if (idx >= 0 && (bestPos < 0 || idx < bestPos)) {
          bestPos = idx;
        }
      }
      if (bestPos >= 0) {
        matchedWalletHits.push({ id: w.id, pos: bestPos });
      }
    }
    matchedWalletHits.sort((a, b) => a.pos - b.pos);
    const matchedWalletIds = matchedWalletHits.map((h) => h.id);

    let walletId =
      matchedWalletIds[0] ||
      getDefaultWalletForType(wallets, memory, type, 'from');
    let toWalletId: string | undefined;
    if (type === 'transfer') {
      toWalletId =
        matchedWalletIds.find((id) => id !== walletId) ||
        getDefaultWalletForType(wallets, memory, 'transfer', 'to', walletId);
    }

    // Detect matching category (skip for transfer)
    let categoryId: string | undefined;
    if (type !== 'transfer') {
      const pool = categories.filter((c) => c.type === type);
      const exactMatch = pool.find((c) => lower.includes(c.name.toLowerCase()));
      if (exactMatch) {
        categoryId = exactMatch.id;
      } else {
        for (const rule of CATEGORY_KEYWORDS) {
          if (rule.words.some((w) => lower.includes(w))) {
            const cat =
              pool.find((c) => rule.idHint.includes(c.id)) ||
              categories.find((c) => rule.idHint.includes(c.id));
            if (cat) {
              categoryId = cat.id;
              if (cat.type !== type && !/^[+-]/.test(normalized)) {
                type = cat.type;
              }
              break;
            }
          }
        }
      }
      if (!categoryId) {
        categoryId = getDefaultCategoryForType(categories, memory, type);
      }
      // If keyword flipped type to income, re-check default wallet if none explicitly matched
      if (matchedWalletIds.length === 0) {
        walletId = getDefaultWalletForType(wallets, memory, type, 'from');
      }
    }

    // Strip matched wallet keywords from note only if other text remains
    let note = remaining.replace(/^[-:–•*]\s*/, '').trim();
    if (matchedWalletIds.length > 0 && type !== 'transfer') {
      const stripped = wallets.reduce((acc, w) => {
        const syns = [w.name, ...(WALLET_SYNONYMS[w.id] || [])];
        let out = acc;
        for (const s of syns) {
          if (!s) continue;
          const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          out = out.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'gi'), ' ');
        }
        return out;
      }, note).replace(/\s+/g, ' ').trim();
      if (stripped) note = stripped;
    }

    const valid =
      amount > 0 &&
      Boolean(walletId) &&
      (type === 'transfer' ? Boolean(toWalletId && toWalletId !== walletId) : Boolean(categoryId));

    return {
      raw,
      type,
      amount,
      categoryId: type === 'transfer' ? undefined : categoryId,
      walletId,
      toWalletId: type === 'transfer' ? toWalletId : undefined,
      note,
      date: defaultDate,
      valid,
    };
  });
}

/**
 * Computes non-negative totals per type (never produces -0).
 */
export function computeEntryTotals(
  rows: Array<{ type: TransactionType; amount: number }>
): { income: number; expense: number; transfer: number; count: number } {
  let income = 0;
  let expense = 0;
  let transfer = 0;
  let count = 0;
  for (const r of rows) {
    const amt = Number(r.amount);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const rounded = Math.round(amt);
    if (r.type === 'income') income += rounded;
    else if (r.type === 'expense') expense += rounded;
    else transfer += rounded;
    count++;
  }
  return {
    income: income || 0,
    expense: expense || 0,
    transfer: transfer || 0,
    count,
  };
}

/**
 * Builds a prefilled duplicate draft dated today (Asia/Yangon).
 */
export function buildDuplicateDraft(
  tx: Transaction,
  now: Date = new Date()
): Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    type: tx.type,
    amount: Math.max(0, Math.round(Number(tx.amount) || 0)),
    walletId: tx.walletId,
    toWalletId: tx.type === 'transfer' ? tx.toWalletId : undefined,
    categoryId: tx.type !== 'transfer' ? tx.categoryId : undefined,
    date: yangonTodayDateStr(now),
    time: yangonCurrentTimeStr(now),
    note: tx.note || '',
    tagIds: Array.isArray(tx.tagIds) ? [...tx.tagIds] : [],
  };
}
