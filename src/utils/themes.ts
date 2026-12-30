export type ThemeId =
  | 'cyan-navy'
  | 'emerald-dark'
  | 'violet-dark'
  | 'rose-dark'
  | 'cyan-silver'
  | 'ocean-dark'
  | 'teal-light'
  | 'cyan-light'
  | 'violet-light'
  | 'rose-light'
  | 'slate-mono'
  | 'system';

export type ResolvedThemeId = Exclude<ThemeId, 'system'>;
export type ThemeMode = 'dark' | 'light';

export interface ThemeDefinition {
  id: ThemeId;
  mode: ThemeMode | 'system';
  nameMy: string;
  nameEn: string;
  descMy: string;
  descEn: string;
  metaThemeColor: string;
  preview: {
    bg: string;
    card: string;
    elevated: string;
    accent: string;
    text: string;
    muted: string;
    border: string;
    positive: string;
    negative: string;
  };
}

export const THEME_STORAGE_KEY = 'ngwe_sayin_theme_v1';
export const DEFAULT_THEME_ID: ThemeId = 'cyan-navy';

export const THEMES: ThemeDefinition[] = [
  {
    id: 'cyan-navy',
    mode: 'dark',
    nameMy: 'Cyan Navy (မူလ)',
    nameEn: 'Cyan Navy (Default)',
    descMy: 'နက်ပြာနောက်ခံ · ဆိုင်ယန်နှင့် ငွေရောင်',
    descEn: 'Dark navy with cool cyan & silver',
    metaThemeColor: '#080E1A',
    preview: {
      bg: '#080E1A',
      card: '#101C32',
      elevated: '#15233E',
      accent: '#22D3EE',
      text: '#E8EFF8',
      muted: '#9BB0C9',
      border: 'rgba(148,163,184,0.16)',
      positive: '#34D399',
      negative: '#FB7185',
    },
  },
  {
    id: 'emerald-dark',
    mode: 'dark',
    nameMy: 'Emerald Dark (မြစိမ်း အနက်)',
    nameEn: 'Emerald Dark',
    descMy: 'အစိမ်းနက် နောက်ခံ · မြစိမ်းရောင်',
    descEn: 'Deep forest dark with emerald accent',
    metaThemeColor: '#071310',
    preview: {
      bg: '#071310',
      card: '#0D201B',
      elevated: '#143028',
      accent: '#2DD4BF',
      text: '#E6F5F0',
      muted: '#94BEB2',
      border: 'rgba(110,231,183,0.16)',
      positive: '#4ADE80',
      negative: '#FB7185',
    },
  },
  {
    id: 'violet-dark',
    mode: 'dark',
    nameMy: 'Violet Dark (ခရမ်းရောင် အနက်)',
    nameEn: 'Violet Dark',
    descMy: 'ခရမ်းနက် နောက်ခံ · လာဗင်ဒါရောင်',
    descEn: 'Deep midnight with soft violet accent',
    metaThemeColor: '#0D0A1A',
    preview: {
      bg: '#0D0A1A',
      card: '#17122D',
      elevated: '#231B42',
      accent: '#A78BFA',
      text: '#F0ECFA',
      muted: '#B2A8CF',
      border: 'rgba(167,139,250,0.2)',
      positive: '#34D399',
      negative: '#FB7185',
    },
  },
  {
    id: 'rose-dark',
    mode: 'dark',
    nameMy: 'Rose Dark (နှင်းဆီ အနက်)',
    nameEn: 'Rose Dark',
    descMy: 'အနီနက် နောက်ခံ · နှင်းဆီပန်းရောင်',
    descEn: 'Warm plum dark with berry-rose accent',
    metaThemeColor: '#160A11',
    preview: {
      bg: '#160A11',
      card: '#24121D',
      elevated: '#331A29',
      accent: '#F472B6',
      text: '#FBEAF2',
      muted: '#CCA3B7',
      border: 'rgba(244,114,182,0.2)',
      positive: '#34D399',
      negative: '#FF6B6B',
    },
  },
  {
    id: 'cyan-silver',
    mode: 'dark',
    nameMy: 'Cyan Silver (စိမ်းပြာ-ငွေရောင်)',
    nameEn: 'Cyan Silver',
    descMy: 'နက်ပြာနောက်ခံ · စိမ်းပြာနှင့် ငွေရောင်',
    descEn: 'Dark navy with cool cyan & silver',
    metaThemeColor: '#0A1222',
    preview: {
      bg: '#0A1222',
      card: '#111D33',
      elevated: '#192944',
      accent: '#67E8F9',
      text: '#EDF2F7',
      muted: '#A8B8CC',
      border: 'rgba(203,213,225,0.2)',
      positive: '#34D399',
      negative: '#FB7185',
    },
  },
  {
    id: 'ocean-dark',
    mode: 'dark',
    nameMy: 'Ocean Blue Dark (သမုဒ္ဒရာ ပြာနက်)',
    nameEn: 'Ocean Blue Dark',
    descMy: 'ရေနက်ပြာ နောက်ခံ · မိုးပြာရောင်',
    descEn: 'Deep abyss blue with sky accent',
    metaThemeColor: '#061124',
    preview: {
      bg: '#061124',
      card: '#0C1D3A',
      elevated: '#142C52',
      accent: '#38BDF8',
      text: '#E6F1FC',
      muted: '#93B2D4',
      border: 'rgba(56,189,248,0.2)',
      positive: '#34D399',
      negative: '#FB7185',
    },
  },
  {
    id: 'teal-light',
    mode: 'light',
    nameMy: 'Teal Light (စိမ်းပြာ အလင်း)',
    nameEn: 'Teal Light',
    descMy: 'အဖြူကြည် နောက်ခံ · စိမ်းပြာရောင်',
    descEn: 'Clean mint-white with deep teal',
    metaThemeColor: '#F0F7F6',
    preview: {
      bg: '#F0F7F6',
      card: '#FFFFFF',
      elevated: '#E2EFEC',
      accent: '#0F766E',
      text: '#0F2422',
      muted: '#486663',
      border: 'rgba(15,118,110,0.16)',
      positive: '#047857',
      negative: '#BE123C',
    },
  },
  {
    id: 'cyan-light',
    mode: 'light',
    nameMy: 'Cyan Light (ဆိုင်ယန် အလင်း)',
    nameEn: 'Cyan Light',
    descMy: 'အလင်းနောက်ခံ · ကြည်လင်သော ဆိုင်ယန်',
    descEn: 'Bright ice-white with crisp cyan',
    metaThemeColor: '#EFF6FA',
    preview: {
      bg: '#EFF6FA',
      card: '#FFFFFF',
      elevated: '#E2EEF5',
      accent: '#0891B2',
      text: '#0C1D2B',
      muted: '#476278',
      border: 'rgba(8,145,178,0.16)',
      positive: '#047857',
      negative: '#BE123C',
    },
  },
  {
    id: 'violet-light',
    mode: 'light',
    nameMy: 'Violet Light (ခရမ်းရောင် အလင်း)',
    nameEn: 'Violet Light',
    descMy: 'လာဗင်ဒါ အဖြူနောက်ခံ · ခရမ်းရောင်',
    descEn: 'Soft lavender-white with violet accent',
    metaThemeColor: '#F5F2FB',
    preview: {
      bg: '#F5F2FB',
      card: '#FFFFFF',
      elevated: '#EBE5F7',
      accent: '#7C3AED',
      text: '#1C1430',
      muted: '#5D5278',
      border: 'rgba(124,58,237,0.16)',
      positive: '#047857',
      negative: '#BE123C',
    },
  },
  {
    id: 'rose-light',
    mode: 'light',
    nameMy: 'Rose Light (နှင်းဆီ အလင်း)',
    nameEn: 'Rose Light',
    descMy: 'ပန်းဖြူနောက်ခံ · နှင်းဆီရောင်',
    descEn: 'Soft blush-white with berry-rose accent',
    metaThemeColor: '#FBF2F6',
    preview: {
      bg: '#FBF2F6',
      card: '#FFFFFF',
      elevated: '#F5E4EC',
      accent: '#BE185D',
      text: '#2B101D',
      muted: '#734B5E',
      border: 'rgba(190,24,93,0.16)',
      positive: '#047857',
      negative: '#DC2626',
    },
  },
  {
    id: 'slate-mono',
    mode: 'light',
    nameMy: 'Slate Monochrome (ခဲရောင် မိုနိုခရုမ်း)',
    nameEn: 'Slate Monochrome',
    descMy: 'ရှင်းလင်းသော ခဲရောင်နှင့် အဖြူ/အနက်',
    descEn: 'Minimal light slate monochrome',
    metaThemeColor: '#F2F4F7',
    preview: {
      bg: '#F2F4F7',
      card: '#FFFFFF',
      elevated: '#E5E9EF',
      accent: '#1E293B',
      text: '#0F172A',
      muted: '#475569',
      border: 'rgba(15,23,42,0.14)',
      positive: '#047857',
      negative: '#BE123C',
    },
  },
  {
    id: 'system',
    mode: 'system',
    nameMy: 'System (စက်အတိုင်း)',
    nameEn: 'System (Auto)',
    descMy: 'ဖုန်း/ကွန်ပျူတာ Dark/Light အတိုင်း အလိုအလျောက် ပြောင်းမည်',
    descEn: 'Automatically follow device dark or light mode',
    metaThemeColor: '#08101E',
    preview: {
      bg: 'linear-gradient(135deg, #08101E 50%, #EFF6FA 50%)',
      card: '#0F1A2E',
      elevated: '#E2EEF5',
      accent: '#0891B2',
      text: '#E8EFF8',
      muted: '#9BB0C9',
      border: 'rgba(148,163,184,0.35)',
      positive: '#10B981',
      negative: '#E11D48',
    },
  },
];

const THEME_ID_SET = new Set<string>(THEMES.map((t) => t.id));

const LEGACY_THEME_MIGRATIONS: Record<string, ThemeId> = {
  'amber-dark': 'cyan-silver',
  amber: 'cyan-silver',
  gold: 'cyan-silver',
  'gold-dark': 'cyan-silver',
};

export function isValidThemeId(val: unknown): val is ThemeId {
  return typeof val === 'string' && THEME_ID_SET.has(val);
}

export function isRecognizedThemeId(val: unknown): boolean {
  return typeof val === 'string' && (THEME_ID_SET.has(val) || Object.prototype.hasOwnProperty.call(LEGACY_THEME_MIGRATIONS, val));
}

export function normalizeThemeId(val: unknown): ThemeId {
  if (typeof val === 'string') {
    if (THEME_ID_SET.has(val)) return val as ThemeId;
    if (Object.prototype.hasOwnProperty.call(LEGACY_THEME_MIGRATIONS, val)) {
      return LEGACY_THEME_MIGRATIONS[val];
    }
  }
  return DEFAULT_THEME_ID;
}

export function getThemeDefinition(id: ThemeId | string | undefined): ThemeDefinition {
  const norm = normalizeThemeId(id);
  return THEMES.find((t) => t.id === norm) || THEMES[0];
}

export function getThemeName(id: ThemeId | string | undefined, lang: 'my' | 'en'): string {
  const def = getThemeDefinition(id);
  return lang === 'en' ? def.nameEn : def.nameMy;
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveThemeId(themeId: ThemeId | string | undefined, prefersDark?: boolean): ResolvedThemeId {
  const norm = normalizeThemeId(themeId);
  if (norm === 'system') {
    const dark = typeof prefersDark === 'boolean' ? prefersDark : getSystemPrefersDark();
    return dark ? 'cyan-navy' : 'cyan-light';
  }
  return norm;
}

export function applyThemeToDocument(themeId: ThemeId | string | undefined): ResolvedThemeId {
  const resolved = resolveThemeId(themeId);
  const def = getThemeDefinition(resolved);
  const mode: ThemeMode = def.mode === 'light' ? 'light' : 'dark';

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-theme-mode', mode);
    root.classList.toggle('dark', mode === 'dark');
    root.classList.toggle('light', mode === 'light');
    root.style.colorScheme = mode;

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', def.metaThemeColor);
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, normalizeThemeId(themeId));
    }
  } catch {
    // ignore storage quota errors
  }

  return resolved;
}
