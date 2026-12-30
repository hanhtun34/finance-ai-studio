export const MAX_GEMINI_KEYS = 5;
export const KEY_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes cooldown on 429/quota

export type GeminiKeyStatus = 'ready' | 'limited' | 'invalid';

export interface StoredGeminiKey {
  id: string;
  key: string;
  addedAt: string;
  status: GeminiKeyStatus;
  limitedUntil?: number;
  lastErrorAt?: string;
}

export interface StoredGeminiKeyState {
  keys: StoredGeminiKey[];
  activeIndex: number;
}

export function maskApiKey(key: string): string {
  const clean = (key || '').trim();
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

function makeKeyId(indexHint = 0): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `gk_${crypto.randomUUID().slice(0, 10)}`;
  }
  return `gk_${Date.now().toString(36)}_${indexHint}_${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeStoredKeys(raw: unknown): StoredGeminiKeyState {
  if (!raw || typeof raw !== 'object') return { keys: [], activeIndex: 0 };
  const parsed = raw as { keys?: unknown; activeIndex?: unknown };
  const rawList = Array.isArray(parsed.keys) ? parsed.keys : [];
  const seen = new Set<string>();
  const keys: StoredGeminiKey[] = [];

  for (let i = 0; i < rawList.length && keys.length < MAX_GEMINI_KEYS; i++) {
    const item = rawList[i];
    if (typeof item === 'string') {
      const clean = item.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      keys.push({
        id: makeKeyId(i),
        key: clean,
        addedAt: new Date().toISOString(),
        status: 'ready',
      });
    } else if (item && typeof item === 'object') {
      const obj = item as Partial<StoredGeminiKey>;
      const clean = typeof obj.key === 'string' ? obj.key.trim() : '';
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      const status: GeminiKeyStatus =
        obj.status === 'limited' || obj.status === 'invalid' ? obj.status : 'ready';
      keys.push({
        id: typeof obj.id === 'string' && obj.id ? obj.id : makeKeyId(i),
        key: clean,
        addedAt:
          typeof obj.addedAt === 'string' && obj.addedAt
            ? obj.addedAt
            : new Date().toISOString(),
        status,
        limitedUntil:
          typeof obj.limitedUntil === 'number' && Number.isFinite(obj.limitedUntil)
            ? obj.limitedUntil
            : undefined,
        lastErrorAt: typeof obj.lastErrorAt === 'string' ? obj.lastErrorAt : undefined,
      });
    }
  }

  const activeIndex =
    typeof parsed.activeIndex === 'number' &&
    parsed.activeIndex >= 0 &&
    parsed.activeIndex < keys.length
      ? parsed.activeIndex
      : 0;

  return { keys, activeIndex };
}

export function isKeyAvailable(entry: StoredGeminiKey, nowMs = Date.now()): boolean {
  if (entry.status === 'invalid') return false;
  if (entry.status === 'limited') {
    if (!entry.limitedUntil) return false;
    return nowMs >= entry.limitedUntil;
  }
  return true;
}

export function getEffectiveKeyStatus(
  entry: StoredGeminiKey,
  nowMs = Date.now()
): GeminiKeyStatus {
  if (entry.status === 'limited' && entry.limitedUntil && nowMs >= entry.limitedUntil) {
    return 'ready';
  }
  return entry.status;
}

export function getCooldownMinutesLeft(
  entry: StoredGeminiKey,
  nowMs = Date.now()
): number {
  if (entry.status !== 'limited' || !entry.limitedUntil || nowMs >= entry.limitedUntil) {
    return 0;
  }
  return Math.max(1, Math.ceil((entry.limitedUntil - nowMs) / 60000));
}

export function addKeyToState(
  state: StoredGeminiKeyState,
  rawKey: string,
  nowIso = new Date().toISOString()
):
  | { ok: true; state: StoredGeminiKeyState; addedMask: string }
  | { ok: false; reason: 'invalid_format' | 'max_reached' | 'duplicate' } {
  const clean = rawKey.trim();
  if (clean.length < 20 || /\s/.test(clean)) {
    return { ok: false, reason: 'invalid_format' };
  }
  if (state.keys.some((k) => k.key === clean)) {
    return { ok: false, reason: 'duplicate' };
  }
  if (state.keys.length >= MAX_GEMINI_KEYS) {
    return { ok: false, reason: 'max_reached' };
  }
  const entry: StoredGeminiKey = {
    id: makeKeyId(state.keys.length),
    key: clean,
    addedAt: nowIso,
    status: 'ready',
  };
  const nextKeys = [...state.keys, entry];
  return {
    ok: true,
    addedMask: maskApiKey(clean),
    state: {
      keys: nextKeys,
      activeIndex: nextKeys.length - 1,
    },
  };
}

export function deleteKeyFromState(
  state: StoredGeminiKeyState,
  idOrIndex: string | number
): { state: StoredGeminiKeyState; removedMask: string | null } {
  const idx =
    typeof idOrIndex === 'number'
      ? idOrIndex
      : state.keys.findIndex((k) => k.id === idOrIndex);
  if (idx < 0 || idx >= state.keys.length) {
    return { state, removedMask: null };
  }
  const removedMask = maskApiKey(state.keys[idx].key);
  const nextKeys = state.keys.filter((_, i) => i !== idx);
  let nextActive = state.activeIndex;
  if (nextKeys.length === 0) {
    nextActive = 0;
  } else if (idx < state.activeIndex) {
    nextActive = state.activeIndex - 1;
  } else if (idx === state.activeIndex) {
    nextActive = Math.min(state.activeIndex, nextKeys.length - 1);
  }
  return {
    removedMask,
    state: {
      keys: nextKeys,
      activeIndex: nextActive,
    },
  };
}

export function resetKeyStatusInState(
  state: StoredGeminiKeyState,
  idOrIndex: string | number
): StoredGeminiKeyState {
  const idx =
    typeof idOrIndex === 'number'
      ? idOrIndex
      : state.keys.findIndex((k) => k.id === idOrIndex);
  if (idx < 0 || idx >= state.keys.length) return state;
  const nextKeys = state.keys.map((k, i) =>
    i === idx
      ? {
          ...k,
          status: 'ready' as const,
          limitedUntil: undefined,
          lastErrorAt: undefined,
        }
      : k
  );
  return { ...state, keys: nextKeys };
}

export function markKeyFailureInState(
  state: StoredGeminiKeyState,
  index: number,
  kind: 'limited' | 'invalid',
  nowMs = Date.now()
): StoredGeminiKeyState {
  if (index < 0 || index >= state.keys.length) return state;
  const iso = new Date(nowMs).toISOString();
  const nextKeys = state.keys.map((k, i) =>
    i === index
      ? {
          ...k,
          status: kind,
          limitedUntil: kind === 'limited' ? nowMs + KEY_COOLDOWN_MS : undefined,
          lastErrorAt: iso,
        }
      : k
  );
  return { ...state, keys: nextKeys };
}

export function getNextAvailableKeyIndex(
  state: StoredGeminiKeyState,
  excludeIndices: Set<number>,
  startIndex = state.activeIndex,
  nowMs = Date.now()
): number | null {
  const n = state.keys.length;
  if (n === 0) return null;
  for (let offset = 0; offset < n; offset++) {
    const idx = (startIndex + offset + n) % n;
    if (excludeIndices.has(idx)) continue;
    if (isKeyAvailable(state.keys[idx], nowMs)) return idx;
  }
  return null;
}

export function classifyGeminiFailure(
  status: number,
  errorText = '',
  errorCode = ''
): 'limited' | 'invalid' | 'timeout' | 'other' {
  const code = errorCode.toUpperCase();
  const msg = errorText.toLowerCase();
  if (code === 'CANCELLED') {
    return 'other';
  }
  if (
    code === 'TIMEOUT' ||
    status === 408 ||
    status === 504 ||
    msg.includes('timed out') ||
    msg.includes('timeout')
  ) {
    return 'timeout';
  }
  if (
    code === 'RATE_LIMIT' ||
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  ) {
    return 'limited';
  }
  if (
    code === 'INVALID_KEY' ||
    status === 401 ||
    status === 403 ||
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('api key rejected') ||
    msg.includes('permission_denied') ||
    msg.includes('invalid api key')
  ) {
    return 'invalid';
  }
  return 'other';
}

export interface GeminiRotateError extends Error {
  status?: number;
  code?: string;
}

export function formatAllKeysExhaustedError(lang: 'my' | 'en'): string {
  return lang === 'en'
    ? 'All saved API keys are rate-limited or invalid. Wait for cooldown, reset a key, or add another key.'
    : 'သိမ်းထားသော API Key အားလုံး Limit ပြည့် သို့မဟုတ် အသုံးမပြုနိုင်ပါ။ Cooldown စောင့်ပါ၊ Reset နှိပ်ပါ သို့မဟုတ် Key အသစ်ထည့်ပါ။';
}

export function formatKeyRotateNotice(
  fromMask: string,
  toMask: string,
  reason: 'limited' | 'invalid' | 'timeout',
  lang: 'my' | 'en'
): string {
  if (reason === 'timeout') {
    return lang === 'en'
      ? `Key ${fromMask} timed out — trying ${toMask}`
      : `Key ${fromMask} အချိန်ကျော်သွားသည် — ${toMask} သို့ ပြောင်းစမ်းနေသည်`;
  }
  if (reason === 'invalid') {
    return lang === 'en'
      ? `Key ${fromMask} invalid — switched to ${toMask}`
      : `Key ${fromMask} မမှန်ကန် — ${toMask} သို့ ပြောင်းသုံးနေသည်`;
  }
  return lang === 'en'
    ? `Key ${fromMask} limit reached — switched to ${toMask}`
    : `Key ${fromMask} limit ပြည့် — ${toMask} သို့ ပြောင်းသုံးနေသည်`;
}

// Executes a Gemini request with automatic per-key rotation on 429/quota or invalid-key errors.
// Tries each available key at most once. Falls back to server key (undefined) if no user keys exist.
// NEVER prints or returns full API key strings.
export async function executeWithKeyRotation<T>(params: {
  initialState: StoredGeminiKeyState;
  onStateChange: (next: StoredGeminiKeyState) => void;
  onRotate?: (fromMask: string, toMask: string, reason: 'limited' | 'invalid' | 'timeout') => void;
  lang: 'my' | 'en';
  nowMs?: () => number;
  executor: (customApiKey: string | undefined, meta: { keyIndex: number; mask: string }) => Promise<T>;
}): Promise<{ result: T; usedMask: string; rotated: boolean }> {
  const getNow = params.nowMs || (() => Date.now());
  let current = params.initialState;

  // No user keys stored -> fall back to server/environment key as before
  if (current.keys.length === 0) {
    const result = await params.executor(undefined, { keyIndex: -1, mask: 'Server' });
    return { result, usedMask: 'Server', rotated: false };
  }

  const tried = new Set<number>();
  let idx = getNextAvailableKeyIndex(current, tried, current.activeIndex, getNow());
  if (idx === null) {
    throw new Error(formatAllKeysExhaustedError(params.lang));
  }

  let rotated = false;
  // If active key was already limited/invalid, switch to first available key and notify
  if (idx !== current.activeIndex) {
    const prevEntry = current.keys[current.activeIndex];
    const fromMask = prevEntry ? maskApiKey(prevEntry.key) : '••••';
    const toMask = maskApiKey(current.keys[idx].key);
    const reason: 'limited' | 'invalid' =
      prevEntry?.status === 'invalid' ? 'invalid' : 'limited';
    current = { ...current, activeIndex: idx };
    params.onStateChange(current);
    params.onRotate?.(fromMask, toMask, reason);
    rotated = true;
  }

  while (idx !== null) {
    tried.add(idx);
    const activeEntry = current.keys[idx];
    const currentMask = maskApiKey(activeEntry.key);

    try {
      const result = await params.executor(activeEntry.key, {
        keyIndex: idx,
        mask: currentMask,
      });
      // If a previously-limited key succeeded after cooldown expired, restore status to ready
      if (activeEntry.status !== 'ready') {
        current = resetKeyStatusInState(current, idx);
        params.onStateChange(current);
      }
      return { result, usedMask: currentMask, rotated };
    } catch (err) {
      const e = err as GeminiRotateError;
      const failureKind = classifyGeminiFailure(e?.status || 0, e?.message || '', e?.code || '');
      if (failureKind === 'other') {
        throw err;
      }

      // On timeout, rotate immediately without cooling down the timed-out key for 10 min
      if (failureKind === 'timeout') {
        const nextIdx = getNextAvailableKeyIndex(current, tried, idx + 1, getNow());
        if (nextIdx === null) {
          throw err;
        }
        const nextMask = maskApiKey(current.keys[nextIdx].key);
        current = { ...current, activeIndex: nextIdx };
        params.onStateChange(current);
        params.onRotate?.(currentMask, nextMask, 'timeout');
        rotated = true;
        idx = nextIdx;
        continue;
      }

      // Mark failed key as limited (cooldown) or invalid
      current = markKeyFailureInState(current, idx, failureKind, getNow());
      const nextIdx = getNextAvailableKeyIndex(current, tried, idx + 1, getNow());

      if (nextIdx === null) {
        params.onStateChange(current);
        throw new Error(formatAllKeysExhaustedError(params.lang));
      }

      const nextMask = maskApiKey(current.keys[nextIdx].key);
      current = { ...current, activeIndex: nextIdx };
      params.onStateChange(current);
      params.onRotate?.(currentMask, nextMask, failureKind);
      rotated = true;
      idx = nextIdx;
    }
  }

  throw new Error(formatAllKeysExhaustedError(params.lang));
}
