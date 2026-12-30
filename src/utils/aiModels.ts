export type AiModelTier = 'fast' | 'balanced' | 'deep';
export type AiModelMode = 'auto' | 'manual';

export interface CachedGeminiModel {
  id: string;
  displayName: string;
  tier: AiModelTier;
}

export interface AiModelPref {
  mode: AiModelMode;
  manualModel: string;
}

export interface AiModelsCache {
  models: CachedGeminiModel[];
  fetchedAt: string;
}

export interface AiCallMeta {
  model: string;
  tier: AiModelTier;
  mode: AiModelMode;
  elapsedMs: number;
  fallbackUsed?: boolean;
}

export const FAST_MODEL = 'gemini-3.5-flash-lite';
export const BALANCED_MODEL = 'gemini-helium';
export const DEEP_MODELS = ['gemini-4-neon', 'gemini-4-carbon'] as const;

export const AI_MODEL_PREF_KEY = 'ngwe_ai_model_pref_v1';
export const AI_MODELS_CACHE_KEY = 'ngwe_ai_models_cache_v1';
export const AI_MODELS_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export const BASELINE_MODELS: CachedGeminiModel[] = [
  { id: FAST_MODEL, displayName: 'Gemini 3.5 Flash-Lite (Fast)', tier: 'fast' },
  { id: BALANCED_MODEL, displayName: 'Gemini Helium (Balanced)', tier: 'balanced' },
];

const DEPRECATED_MODEL_PATTERNS = [
  /^gemini-1\.0/i,
  /^gemini-1\.5/i,
  /^gemini-2\.0/i,
  /^gemini-pro(?:-|$)/i,
  /^gemini-flash(?:-|$)/i,
  /thinking-exp/i,
];

const EXCLUDED_SPECIALIZED_PATTERN =
  /(image|imagen|video|veo|audio|tts|speech|lyria|music|embed|embedding|decision|live|genie|antigravity|deep-research|whisper|aqa|robotics|computer-use|learnlm|nano-banana|transcribe|tuning|bison|gecko)/i;

export function normalizeModelId(raw: string): string {
  return String(raw || '').trim().replace(/^models\//i, '');
}

export function isAllowedTextVisionModel(rawName: string, supportedActions?: string[]): boolean {
  const id = normalizeModelId(rawName);
  if (!id || !/^gemini-/i.test(id)) return false;
  if (DEPRECATED_MODEL_PATTERNS.some((re) => re.test(id))) return false;
  if (EXCLUDED_SPECIALIZED_PATTERN.test(id)) return false;
  if (Array.isArray(supportedActions) && supportedActions.length > 0) {
    return supportedActions.some((a) => String(a).toLowerCase() === 'generatecontent');
  }
  return true;
}

export function classifyModelTier(modelId: string): AiModelTier {
  const id = normalizeModelId(modelId).toLowerCase();
  if (id === FAST_MODEL || id.includes('flash-lite') || id.includes('-lite')) return 'fast';
  if (
    (DEEP_MODELS as readonly string[]).includes(id) ||
    id.includes('neon') ||
    id.includes('carbon') ||
    id.includes('ultra')
  ) {
    return 'deep';
  }
  return 'balanced';
}

export function getTierLabel(tier: AiModelTier): string {
  if (tier === 'fast') return 'Fast';
  if (tier === 'deep') return 'Deep';
  return 'Balanced';
}

export function formatAiLatencyPill(meta: AiCallMeta, lang: 'my' | 'en' = 'my'): string {
  const modePrefix = meta.mode === 'manual' ? (lang === 'en' ? 'Manual' : 'Manual') : 'Auto';
  const tierLabel = getTierLabel(meta.tier);
  const seconds = `${Math.max(0.1, meta.elapsedMs / 1000).toFixed(1)}s`;
  const fbMark = meta.fallbackUsed ? ' ↺' : '';
  return `${modePrefix} · ${tierLabel} (${meta.model})${fbMark} · ${seconds}`;
}

export function sortCachedModels(models: CachedGeminiModel[]): CachedGeminiModel[] {
  const tierOrder: Record<AiModelTier, number> = { fast: 0, balanced: 1, deep: 2 };
  const byId = new Map<string, CachedGeminiModel>();
  for (const m of models) {
    const id = normalizeModelId(m.id);
    if (!isAllowedTextVisionModel(id)) continue;
    byId.set(id, {
      id,
      displayName: m.displayName?.trim() || id,
      tier: m.tier || classifyModelTier(id),
    });
  }
  return Array.from(byId.values()).sort((a, b) => {
    if (a.id === FAST_MODEL) return -1;
    if (b.id === FAST_MODEL) return 1;
    if (a.id === BALANCED_MODEL) return -1;
    if (b.id === BALANCED_MODEL) return 1;
    const td = tierOrder[a.tier] - tierOrder[b.tier];
    if (td !== 0) return td;
    return a.id.localeCompare(b.id);
  });
}

const DEEP_TASK_REGEX =
  /(multi[- ]?month|last\s+\d+\s+months?|three\s+months?|six\s+months?|twelve\s+months?|yearly\s+summary|annual\s+report|debt\s+payoff|payoff\s+plan|repayment\s+plan|compare|comparison|deep\s+analysis|detailed\s+analysis|comprehensive|forecast|projection|financial\s+plan|နှိုင်းယှဉ်|လအလိုက်|အသေးစိတ်|သုံးသပ်|အကြွေးဆပ်နည်း|အစီအစဉ်|ခန့်မှန်း|၆\s*လ|၃\s*လ|၁၂\s*လ|တစ်နှစ်|စုစုပေါင်း.*လ)/i;

const FAST_TASK_REGEX =
  /(categoriz|which\s+category|what\s+category|quick\s+check|receipt|scan|balance\s*\?|အမျိုးအစား|ဘယ်ခေါင်းစဉ်|ပြေစာ|စကန်|အမြန်)/i;

export function classifyNovaTaskTier(params: {
  message: string;
  historyLen?: number;
  slowConnection?: boolean;
}): AiModelTier {
  if (params.slowConnection) return 'fast';
  const msg = String(params.message || '').trim();
  if (DEEP_TASK_REGEX.test(msg) || msg.length > 260) {
    return 'deep';
  }
  if (FAST_TASK_REGEX.test(msg) && msg.length <= 120) {
    return 'fast';
  }
  if (msg.length <= 40 && (params.historyLen ?? 0) <= 2 && /[\?？]$/.test(msg)) {
    return 'fast';
  }
  return 'balanced';
}

export function buildFallbackChain(params: {
  mode?: AiModelMode;
  manualModel?: string;
  taskTier: AiModelTier;
  availableModels?: string[];
  forceFastFirst?: boolean;
}): string[] {
  const mode: AiModelMode = params.mode === 'manual' ? 'manual' : 'auto';
  const availableSet = new Set(
    (params.availableModels || [])
      .map((m) => normalizeModelId(m))
      .filter((m) => isAllowedTextVisionModel(m))
  );

  const chain: string[] = [];
  const pushUnique = (id?: string) => {
    if (!id) return;
    const clean = normalizeModelId(id);
    if (!isAllowedTextVisionModel(clean)) return;
    if (!chain.includes(clean)) chain.push(clean);
  };

  if (mode === 'manual' && params.manualModel) {
    pushUnique(params.manualModel);
  }

  if (params.forceFastFirst || params.taskTier === 'fast') {
    pushUnique(FAST_MODEL);
    pushUnique(BALANCED_MODEL);
    return chain;
  }

  if (params.taskTier === 'deep') {
    // Only pick deep models automatically when confirmed available on the active key
    for (const deepId of DEEP_MODELS) {
      if (availableSet.has(deepId)) {
        pushUnique(deepId);
      }
    }
    pushUnique(BALANCED_MODEL);
    pushUnique(FAST_MODEL);
    return chain;
  }

  // Balanced everyday
  pushUnique(BALANCED_MODEL);
  pushUnique(FAST_MODEL);
  return chain;
}

export function readAiModelPref(): AiModelPref {
  if (typeof window === 'undefined') {
    return { mode: 'auto', manualModel: BALANCED_MODEL };
  }
  try {
    const raw = window.localStorage.getItem(AI_MODEL_PREF_KEY);
    if (!raw) return { mode: 'auto', manualModel: BALANCED_MODEL };
    const parsed = JSON.parse(raw) as Partial<AiModelPref>;
    const mode: AiModelMode = parsed.mode === 'manual' ? 'manual' : 'auto';
    const manualModel =
      typeof parsed.manualModel === 'string' && isAllowedTextVisionModel(parsed.manualModel)
        ? normalizeModelId(parsed.manualModel)
        : BALANCED_MODEL;
    return { mode, manualModel };
  } catch {
    return { mode: 'auto', manualModel: BALANCED_MODEL };
  }
}

export function saveAiModelPref(pref: AiModelPref): AiModelPref {
  const clean: AiModelPref = {
    mode: pref.mode === 'manual' ? 'manual' : 'auto',
    manualModel: isAllowedTextVisionModel(pref.manualModel)
      ? normalizeModelId(pref.manualModel)
      : BALANCED_MODEL,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AI_MODEL_PREF_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors
    }
  }
  return clean;
}

export function readAiModelsCache(): AiModelsCache | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AI_MODELS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AiModelsCache>;
    if (!Array.isArray(parsed.models) || typeof parsed.fetchedAt !== 'string') return null;
    const cleaned = sortCachedModels(parsed.models);
    if (cleaned.length === 0) return null;
    return { models: cleaned, fetchedAt: parsed.fetchedAt };
  } catch {
    return null;
  }
}

export function saveAiModelsCache(models: CachedGeminiModel[], fetchedAt = new Date().toISOString()): AiModelsCache {
  const merged = sortCachedModels([...BASELINE_MODELS, ...models]);
  const entry: AiModelsCache = { models: merged, fetchedAt };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AI_MODELS_CACHE_KEY, JSON.stringify(entry));
    } catch {
      // Ignore storage quota errors
    }
  }
  return entry;
}

export function isAiModelsCacheFresh(cache: AiModelsCache | null, nowMs = Date.now()): boolean {
  if (!cache || !cache.fetchedAt) return false;
  const ts = Date.parse(cache.fetchedAt);
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts < AI_MODELS_CACHE_TTL_MS;
}

export function isSlowConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    connection?: { effectiveType?: string; saveData?: boolean };
  };
  const conn = nav.connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  const eff = String(conn.effectiveType || '').toLowerCase();
  return eff === 'slow-2g' || eff === '2g' || eff === '3g';
}
