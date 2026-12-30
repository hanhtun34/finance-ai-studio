export function formatKs(amount: number, showSign = false): string {
  const safe = Number.isFinite(amount) ? (Math.round(amount) || 0) : 0;
  const abs = Math.abs(safe).toLocaleString('en-US');
  const sign = safe < 0 ? '-' : showSign && safe > 0 ? '+' : '';
  return `${sign}${abs} ကျပ်`;
}

export function formatNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? (Math.round(amount) || 0) : 0;
  return safe.toLocaleString('en-US');
}

export function formatMoney(amount: number, lang: 'my' | 'en', showSign = false): string {
  const safe = Number.isFinite(amount) ? (Math.round(amount) || 0) : 0;
  const abs = Math.abs(safe).toLocaleString('en-US');
  const sign = safe < 0 ? '-' : showSign && safe > 0 ? '+' : '';
  return lang === 'en' ? `${sign}${abs} Ks` : `${sign}${abs} ကျပ်`;
}

export function getAmountToneClass(
  amount: number,
  positiveClass = 'text-emerald-400',
  zeroClass = 'text-[#E8EFF8]'
): string {
  const safe = Number.isFinite(amount) ? (Math.round(amount) || 0) : 0;
  if (safe < 0) return 'text-rose-400';
  if (safe > 0) return positiveClass;
  return zeroClass;
}

export function formatCompactKs(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const rounded = Math.round(safe) || 0;
  const abs = Math.abs(rounded);
  const sign = rounded < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}သန်း`;
  }
  if (abs >= 100_000) {
    return `${sign}${(abs / 100_000).toFixed(1)}သိန်း`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}k`;
  }
  return `${sign}${abs}`;
}

export type UniformKsUnit = 'million' | 'lakh' | 'thousand' | 'ks';

export interface UniformKsAxis {
  unit: UniformKsUnit;
  divisor: number;
  suffixMy: string;
  suffixEn: string;
  domain: [number, number];
  ticks: number[];
  formatTick: (value: number, lang?: 'my' | 'en') => string;
}

function niceStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const frac = rawStep / pow;
  if (frac <= 1) return 1 * pow;
  if (frac <= 2) return 2 * pow;
  if (frac <= 2.5) return 2.5 * pow;
  if (frac <= 5) return 5 * pow;
  return 10 * pow;
}

/**
 * Generates strictly ascending, evenly-spaced axis ticks that ALWAYS share
 * a single uniform unit (e.g., all သန်း OR all သိန်း) so mixed labels like
 * `-1.0သန်း` and `9.5သိန်း` never appear on the same axis.
 */
export function computeUniformKsAxis(values: number[], targetTicks = 5): UniformKsAxis {
  const finite = values.filter((v) => Number.isFinite(v)).map((v) => Math.round(v));
  const rawMin = Math.min(0, ...finite);
  const rawMax = Math.max(0, ...finite);
  const maxAbs = Math.max(Math.abs(rawMin), Math.abs(rawMax));

  let unit: UniformKsUnit = 'ks';
  let divisor = 1;
  let suffixMy = '';
  let suffixEn = '';

  if (maxAbs >= 1_000_000) {
    unit = 'million';
    divisor = 1_000_000;
    suffixMy = 'သန်း';
    suffixEn = 'M';
  } else if (maxAbs >= 100_000) {
    unit = 'lakh';
    divisor = 100_000;
    suffixMy = 'သိန်း';
    suffixEn = 'L';
  } else if (maxAbs >= 1_000) {
    unit = 'thousand';
    divisor = 1_000;
    suffixMy = 'k';
    suffixEn = 'k';
  }

  const effectiveMax = maxAbs === 0 ? 1000 : maxAbs;
  const minScaled = rawMin === 0 ? 0 : rawMin / divisor;
  const maxScaled = rawMax === 0 ? (rawMin === 0 ? effectiveMax / divisor : 0) : rawMax / divisor;
  const spanScaled = Math.max(0.001, maxScaled - minScaled);
  const stepCount = Math.max(2, targetTicks - 1);
  const stepScaled = niceStep(spanScaled / stepCount);

  const loTickScaled = minScaled < 0 ? Math.floor(minScaled / stepScaled) * stepScaled : 0;
  const hiTickScaled = maxScaled > 0 ? Math.ceil(maxScaled / stepScaled) * stepScaled : 0;

  const ticks: number[] = [];
  const safeLo = loTickScaled;
  const safeHi = hiTickScaled === safeLo ? safeLo + stepScaled : hiTickScaled;
  for (let i = 0; i <= 20; i++) {
    const scaledVal = safeLo + i * stepScaled;
    if (scaledVal > safeHi + stepScaled * 0.001) break;
    const rawTick = Math.round(scaledVal * divisor);
    if (ticks.length === 0 || rawTick > ticks[ticks.length - 1]) {
      ticks.push(Object.is(rawTick, -0) ? 0 : rawTick);
    }
  }

  // Ensure 0 is included if domain spans across zero
  if (safeLo < 0 && safeHi > 0 && !ticks.includes(0)) {
    ticks.push(0);
    ticks.sort((a, b) => a - b);
  }

  const domainMin = ticks[0];
  const domainMax = ticks[ticks.length - 1];

  const decimals = stepScaled < 1 ? 1 : Number.isInteger(stepScaled) ? 0 : 1;
  const formatTick = (value: number, lang: 'my' | 'en' = 'my'): string => {
    const num = Number(value);
    if (!Number.isFinite(num) || Math.round(num) === 0) return '0';
    const scaled = num / divisor;
    const fixed = scaled.toFixed(decimals);
    const cleaned = fixed.endsWith('.0') && stepScaled >= 1 ? fixed.slice(0, -2) : fixed;
    const suffix = lang === 'en' ? suffixEn : suffixMy;
    return `${cleaned}${suffix}`;
  };

  return {
    unit,
    divisor,
    suffixMy,
    suffixEn,
    domain: [domainMin, domainMax],
    ticks,
    formatTick,
  };
}

export const MYANMAR_MONTHS = [
  'ဇန်နဝါရီ',
  'ဖေဖော်ဝါရီ',
  'မတ်',
  'ဧပြီ',
  'မေ',
  'ဇွန်',
  'ဇူလိုင်',
  'သြဂုတ်',
  'စက်တင်ဘာ',
  'အောက်တိုဘာ',
  'နိုဝင်ဘာ',
  'ဒီဇင်ဘာ',
];

export const MYANMAR_MONTHS_SHORT = [
  'ဇန်',
  'ဖေ',
  'မတ်',
  'ဧပြီ',
  'မေ',
  'ဇွန်',
  'ဇူ',
  'သြ',
  'စက်',
  'အောက်',
  'နို',
  'ဒီ',
];

export const MYANMAR_WEEKDAYS_SHORT = ['တနင်္ဂနွေ', 'တနင်္လာ', 'အင်္ဂါ', 'ဗုဒ္ဓဟူး', 'ကြာသပတေး', 'သောကြာ', 'စနေ'];
export const MYANMAR_WEEKDAYS_TINY = ['နွေ', 'လာ', 'ဂါ', 'ဟူး', 'တေး', 'ကြာ', 'နေ'];

export function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toTimeStr(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function parseDateStr(dateStr: string): Date {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return new Date();
  }
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function formatBurmeseDate(dateStr: string): string {
  const d = parseDateStr(dateStr);
  return `${d.getDate()} ${MYANMAR_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatShortBurmeseDate(dateStr: string): string {
  const d = parseDateStr(dateStr);
  return `${d.getDate()} ${MYANMAR_MONTHS[d.getMonth()]}`;
}

export function formatBurmeseDateTime(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return `${d.getDate()} ${MYANMAR_MONTHS[d.getMonth()]} ${d.getFullYear()} · ${toTimeStr(d)}`;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function todayDateStr(): string {
  return toDateStr(new Date());
}

export function currentTimeStr(): string {
  return toTimeStr(new Date());
}

export function addDays(dateStr: string, days: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

export function daysBetween(startDateStr: string, endDateStr: string): number {
  const a = parseDateStr(startDateStr);
  const b = parseDateStr(endDateStr);
  a.setHours(0, 0, 0, 0);
  b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export function safeParseNumber(raw: string): number {
  const cleaned = raw.replace(/,/g, '').replace(/[^\d.-]/g, '');
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : 0;
}

const MYANMAR_DIGITS = '၀၁၂၃၄၅၆၇၈၉';

function toAsciiDigits(input: string): string {
  return input.replace(/[၀-၉]/g, (ch) => String(MYANMAR_DIGITS.indexOf(ch)));
}

/**
 * Parses a receipt time string in English or Myanmar (12h/24h, optional seconds, ":" or "." separator)
 * into normalized 24-hour "HH:MM" format. Returns null if missing, unreadable, or out of range.
 */
export function parseReceiptTime(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const lower = toAsciiDigits(trimmed).toLowerCase().replace(/\s+/g, ' ');

  // Match hours (1-2 digits), separator (: or .), minutes (2 digits), optional :seconds, optional meridiem
  const match = lower.match(
    /(?:^|\s|t)(\d{1,2})\s*[:.]\s*(\d{2})(?:\s*[:.]\s*(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?|နံနက်|မနက်|နေ့လယ်|ညနေ|ည|သန်းခေါင်)?(?:$|\s)/i
  );
  if (!match) return null;

  // Also check if Myanmar meridiem prefix appeared before the time (e.g. "နံနက် 9:30", "ညနေ 2:35")
  let meridiem = (match[4] || '').replace(/\./g, '').replace(/\s+/g, '').toLowerCase();
  if (!meridiem) {
    if (/သန်းခေါင်/.test(lower)) meridiem = 'သန်းခေါင်';
    else if (/နံနက်|မနက်/.test(lower)) meridiem = 'နံနက်';
    else if (/နေ့လယ်/.test(lower)) meridiem = 'နေ့လယ်';
    else if (/ညနေ/.test(lower)) meridiem = 'ညနေ';
    else if (/ည/.test(lower)) meridiem = 'ည';
    else if (/\ba\.?\s*m\.?\b/i.test(lower)) meridiem = 'am';
    else if (/\bp\.?\s*m\.?\b/i.test(lower)) meridiem = 'pm';
  }

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] !== undefined ? Number(match[3]) : 0;

  if (!Number.isInteger(hour) || !Number.isInteger(minute) || !Number.isInteger(second)) {
    return null;
  }
  if (minute < 0 || minute > 59 || second < 0 || second > 59) {
    return null;
  }

  const isAm = meridiem === 'am' || meridiem === 'နံနက်' || meridiem === 'မနက်';
  const isPm = meridiem === 'pm' || meridiem === 'နေ့လယ်' || meridiem === 'ညနေ';
  const isNight = meridiem === 'ည' || meridiem === 'သန်းခေါင်';

  if (isAm) {
    if (hour < 1 || hour > 12) return null;
    if (hour === 12) hour = 0;
  } else if (isPm) {
    if (hour < 1 || hour > 12) return null;
    if (hour < 12) hour += 12;
  } else if (isNight) {
    if (hour < 1 || hour > 12) return null;
    if (hour === 12) hour = 0;
    else hour += 12;
  } else {
    if (hour < 0 || hour > 23) return null;
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function resolveScanTime(
  rawTime: unknown,
  fallbackDate?: Date
): { time: string; fromReceipt: boolean } {
  const parsed = parseReceiptTime(rawTime);
  if (parsed) {
    return { time: parsed, fromReceipt: true };
  }
  return { time: toTimeStr(fallbackDate ?? new Date()), fromReceipt: false };
}
