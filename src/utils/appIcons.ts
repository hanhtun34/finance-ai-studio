export type AppIconId =
  | 'default'
  | 'rocket'
  | 'saturn'
  | 'astronaut'
  | 'coin'
  | 'kpay_blue'
  | 'wave_yellow'
  | 'nova';

export interface AppIconDesign {
  id: AppIconId;
  en: string;
  my: string;
  descEn: string;
  descMy: string;
  accent: string;
  bgPreview: string;
  manifestHref: string;
  icon192: string;
  icon512: string;
  maskable512: string;
  appleTouch180: string;
  faviconSvg: string;
}

export const APP_ICON_STORAGE_KEY = 'ngwe_sayin_app_icon_v1';
export const APP_BADGE_STORAGE_KEY = 'ngwe_sayin_app_badge_v1';
export const DEFAULT_APP_ICON_ID: AppIconId = 'default';

export const APP_ICON_DESIGNS: readonly AppIconDesign[] = [
  {
    id: 'default',
    en: 'Classic Finance',
    my: 'မူလ ငွေစာရင်း',
    descEn: 'Original dark navy wallet icon',
    descMy: 'မူလ နက်ပြာ ပိုက်ဆံအိတ် အိုင်ကွန်',
    accent: '#22D3EE',
    bgPreview: '#08101E',
    manifestHref: '/manifests/manifest-default.webmanifest',
    icon192: '/pwa-192x192.png',
    icon512: '/pwa-512x512.png',
    maskable512: '/pwa-maskable-512x512.png',
    appleTouch180: '/apple-touch-icon.png',
    faviconSvg: '/icon.svg',
  },
  {
    id: 'rocket',
    en: 'Rocket',
    my: 'ဒုံးပျံ',
    descEn: 'Space launch cyan badge',
    descMy: 'အာကာသ ဒုံးပျံ အိုင်ကွန်',
    accent: '#38BDF8',
    bgPreview: '#0A192F',
    manifestHref: '/manifests/manifest-rocket.webmanifest',
    icon192: '/app-icons/rocket/pwa-192x192.png',
    icon512: '/app-icons/rocket/pwa-512x512.png',
    maskable512: '/app-icons/rocket/pwa-maskable-512x512.png',
    appleTouch180: '/app-icons/rocket/apple-touch-icon.png',
    faviconSvg: '/app-icons/rocket/icon.svg',
  },
  {
    id: 'saturn',
    en: 'Saturn',
    my: 'စေတန်ဂြိုဟ်',
    descEn: 'Orbit ring planet emblem',
    descMy: 'ဂြိုဟ်ကွင်းပါ စေတန် အိုင်ကွန်',
    accent: '#67E8F9',
    bgPreview: '#0C142B',
    manifestHref: '/manifests/manifest-saturn.webmanifest',
    icon192: '/app-icons/saturn/pwa-192x192.png',
    icon512: '/app-icons/saturn/pwa-512x512.png',
    maskable512: '/app-icons/saturn/pwa-maskable-512x512.png',
    appleTouch180: '/app-icons/saturn/apple-touch-icon.png',
    faviconSvg: '/app-icons/saturn/icon.svg',
  },
  {
    id: 'astronaut',
    en: 'Astronaut',
    my: 'အာကာသယာဉ်မှူး',
    descEn: 'Space visor silver emblem',
    descMy: 'အာကာသဦးထုပ် အိုင်ကွန်',
    accent: '#CBD5E1',
    bgPreview: '#0B162C',
    manifestHref: '/manifests/manifest-astronaut.webmanifest',
    icon192: '/app-icons/astronaut/pwa-192x192.png',
    icon512: '/app-icons/astronaut/pwa-512x512.png',
    maskable512: '/app-icons/astronaut/pwa-maskable-512x512.png',
    appleTouch180: '/app-icons/astronaut/apple-touch-icon.png',
    faviconSvg: '/app-icons/astronaut/icon.svg',
  },
  {
    id: 'coin',
    en: 'Kyat Coin',
    my: 'ဒင်္ဂါး',
    descEn: 'Gold-cyan Kyat coin badge',
    descMy: 'ရွှေရောင် ဒင်္ဂါး အိုင်ကွန်',
    accent: '#FBBF24',
    bgPreview: '#0E243B',
    manifestHref: '/manifests/manifest-coin.webmanifest',
    icon192: '/app-icons/coin/pwa-192x192.png',
    icon512: '/app-icons/coin/pwa-512x512.png',
    maskable512: '/app-icons/coin/pwa-maskable-512x512.png',
    appleTouch180: '/app-icons/coin/apple-touch-icon.png',
    faviconSvg: '/app-icons/coin/icon.svg',
  },
  {
    id: 'kpay_blue',
    en: 'Blue K Pay',
    my: 'အပြာ K',
    descEn: 'Stylized K monogram on blue (not official logo)',
    descMy: 'အပြာရောင် K စာလုံး (တရားဝင် logo မဟုတ်)',
    accent: '#60A5FA',
    bgPreview: '#0B57A4',
    manifestHref: '/manifests/manifest-kpay_blue.webmanifest',
    icon192: '/app-icons/kpay_blue/pwa-192x192.png',
    icon512: '/app-icons/kpay_blue/pwa-512x512.png',
    maskable512: '/app-icons/kpay_blue/pwa-maskable-512x512.png',
    appleTouch180: '/app-icons/kpay_blue/apple-touch-icon.png',
    faviconSvg: '/app-icons/kpay_blue/icon.svg',
  },
  {
    id: 'wave_yellow',
    en: 'Yellow W Pay',
    my: 'အဝါ W',
    descEn: 'Stylized W monogram on yellow (not official logo)',
    descMy: 'အဝါရောင် W စာလုံး (တရားဝင် logo မဟုတ်)',
    accent: '#FACC15',
    bgPreview: '#F5C400',
    manifestHref: '/manifests/manifest-wave_yellow.webmanifest',
    icon192: '/app-icons/wave_yellow/pwa-192x192.png',
    icon512: '/app-icons/wave_yellow/pwa-512x512.png',
    maskable512: '/app-icons/wave_yellow/pwa-maskable-512x512.png',
    appleTouch180: '/app-icons/wave_yellow/apple-touch-icon.png',
    faviconSvg: '/app-icons/wave_yellow/icon.svg',
  },
  {
    id: 'nova',
    en: 'Nova Star',
    my: 'Nova ကြယ်',
    descEn: 'Four-point cyan star emblem',
    descMy: 'ဆိုင်ယန် Nova ကြယ် အိုင်ကွန်',
    accent: '#22D3EE',
    bgPreview: '#0D1C34',
    manifestHref: '/manifests/manifest-nova.webmanifest',
    icon192: '/app-icons/nova/pwa-192x192.png',
    icon512: '/app-icons/nova/pwa-512x512.png',
    maskable512: '/app-icons/nova/pwa-maskable-512x512.png',
    appleTouch180: '/app-icons/nova/apple-touch-icon.png',
    faviconSvg: '/app-icons/nova/icon.svg',
  },
] as const;

const APP_ICON_ID_SET = new Set<string>(APP_ICON_DESIGNS.map((d) => d.id));

export function isValidAppIconId(value: unknown): value is AppIconId {
  return typeof value === 'string' && APP_ICON_ID_SET.has(value);
}

export function normalizeAppIconId(value?: unknown): AppIconId {
  return isValidAppIconId(value) ? value : DEFAULT_APP_ICON_ID;
}

export function getAppIconMeta(id?: unknown): AppIconDesign {
  const normalized = normalizeAppIconId(id);
  return APP_ICON_DESIGNS.find((d) => d.id === normalized) ?? APP_ICON_DESIGNS[0];
}

export function getStoredAppIconId(): AppIconId {
  if (typeof window === 'undefined') return DEFAULT_APP_ICON_ID;
  try {
    const direct = window.localStorage.getItem(APP_ICON_STORAGE_KEY);
    if (isValidAppIconId(direct)) return direct;
    const raw = window.localStorage.getItem('ngwe_sayin_finance_data_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as { settings?: { appIconId?: unknown } };
      if (isValidAppIconId(parsed?.settings?.appIconId)) {
        return parsed.settings.appIconId;
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_APP_ICON_ID;
}

export function setStoredAppIconId(id: AppIconId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APP_ICON_STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export function getStoredBadgeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(APP_BADGE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setStoredBadgeEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APP_BADGE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

/**
 * Updates <link rel="manifest">, <link rel="icon">, and <link rel="apple-touch-icon">
 * in document.head to point to the chosen static icon design & pre-generated manifest.
 * Note: Android Chrome / iOS Safari read manifest and apple-touch-icon statically;
 * already-installed home-screen icons usually require removing & re-adding the app.
 */
export function applyAppIconToDocument(id?: unknown): AppIconDesign {
  const meta = getAppIconMeta(id);
  if (typeof document === 'undefined') return meta;

  const upsertLink = (rel: string, href: string, extraAttrs?: Record<string, string>) => {
    let el = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
    if (!el) {
      el = document.createElement('link');
      el.rel = rel;
      document.head.appendChild(el);
    }
    if (el.getAttribute('href') !== href) {
      el.setAttribute('href', href);
    }
    if (extraAttrs) {
      Object.entries(extraAttrs).forEach(([k, v]) => el!.setAttribute(k, v));
    }
  };

  upsertLink('manifest', meta.manifestHref);
  upsertLink('icon', meta.faviconSvg, { type: 'image/svg+xml' });
  upsertLink('apple-touch-icon', meta.appleTouch180);

  return meta;
}

interface BadgeNavigator {
  setAppBadge?: (contents?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
}

export function isAppBadgeSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as unknown as BadgeNavigator;
  return typeof nav.setAppBadge === 'function' && typeof nav.clearAppBadge === 'function';
}

/**
 * Safely updates or clears the PWA home-screen numeric badge via the Badging API.
 * Silently no-ops on browsers/platforms where Badging API is unavailable or blocked.
 */
export async function syncAppBadge(count: number, enabled: boolean): Promise<void> {
  if (!isAppBadgeSupported()) return;
  const nav = navigator as unknown as BadgeNavigator;
  try {
    if (!enabled || count <= 0) {
      await nav.clearAppBadge?.();
    } else {
      await nav.setAppBadge?.(Math.min(99, Math.max(1, Math.floor(count))));
    }
  } catch {
    // Badging API may reject when not installed as PWA or in restricted iframes
  }
}
