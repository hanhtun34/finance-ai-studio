import type { CurrencyCode, Debt, FxRates } from '../types';
import { formatBurmeseDate, formatMoney } from './format';

export const SUPPORTED_CURRENCIES: readonly CurrencyCode[] = ['MMK', 'JPY', 'THB', 'USD'] as const;

// Default approximate FX rates -> MMK (editable anytime by the user in Settings)
export const DEFAULT_FX_RATES: FxRates = {
  JPY: 29,
  THB: 130,
  USD: 4400,
};

export const CURRENCY_META: Record<
  CurrencyCode,
  {
    code: CurrencyCode;
    symbol: string;
    labelMy: string;
    labelEn: string;
    allowDecimals: boolean;
  }
> = {
  MMK: { code: 'MMK', symbol: 'Ks', labelMy: 'ကျပ် (MMK)', labelEn: 'MMK (Ks)', allowDecimals: false },
  JPY: { code: 'JPY', symbol: '¥', labelMy: 'ယန်း (JPY)', labelEn: 'JPY (¥)', allowDecimals: false },
  THB: { code: 'THB', symbol: '฿', labelMy: 'ဘတ် (THB)', labelEn: 'THB (฿)', allowDecimals: true },
  USD: { code: 'USD', symbol: '$', labelMy: 'ဒေါ်လာ (USD)', labelEn: 'USD ($)', allowDecimals: true },
};

export function isValidCurrencyCode(raw: unknown): raw is CurrencyCode {
  return raw === 'MMK' || raw === 'JPY' || raw === 'THB' || raw === 'USD';
}

export function normalizeFxRates(raw?: Partial<FxRates> | null): FxRates {
  const safePositive = (val: unknown, fallback: number): number => {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) return fallback;
    return Math.round(num * 100) / 100;
  };
  return {
    JPY: safePositive(raw?.JPY, DEFAULT_FX_RATES.JPY),
    THB: safePositive(raw?.THB, DEFAULT_FX_RATES.THB),
    USD: safePositive(raw?.USD, DEFAULT_FX_RATES.USD),
  };
}

export function getFxRateToMmk(currency: CurrencyCode | undefined, fxRates?: Partial<FxRates> | null): number {
  if (!currency || currency === 'MMK') return 1;
  const rates = normalizeFxRates(fxRates);
  return rates[currency];
}

export function convertToMmk(
  originalAmount: number,
  currency: CurrencyCode | undefined,
  fxRates?: Partial<FxRates> | null,
  explicitRate?: number
): { amountMmk: number; rateUsed: number; currency: CurrencyCode; originalAmount: number } {
  const cur: CurrencyCode = isValidCurrencyCode(currency) ? currency : 'MMK';
  const safeOrig = Number.isFinite(originalAmount) && originalAmount > 0 ? originalAmount : 0;
  if (cur === 'MMK') {
    const rounded = Math.round(safeOrig);
    return { amountMmk: rounded, rateUsed: 1, currency: 'MMK', originalAmount: rounded };
  }
  const rateUsed =
    explicitRate && Number.isFinite(explicitRate) && explicitRate > 0
      ? Math.round(explicitRate * 100) / 100
      : getFxRateToMmk(cur, fxRates);
  return {
    amountMmk: Math.round(safeOrig * rateUsed),
    rateUsed,
    currency: cur,
    originalAmount: CURRENCY_META[cur].allowDecimals
      ? Math.round(safeOrig * 100) / 100
      : Math.round(safeOrig),
  };
}

export function formatOriginalCurrency(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  if (currency === 'MMK') {
    return `${Math.round(safe).toLocaleString('en-US')} ကျပ်`;
  }
  const hasDecimals = CURRENCY_META[currency].allowDecimals && !Number.isInteger(safe);
  const formatted = safe.toLocaleString('en-US', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: CURRENCY_META[currency].allowDecimals ? 2 : 0,
  });
  return `${currency} ${formatted}`;
}

export function buildDebtReminderText(
  debt: Pick<Debt, 'type' | 'person' | 'amount' | 'paidAmount' | 'dueDate'>,
  lang: 'my' | 'en' = 'my'
): string {
  const remaining = Math.max(0, Math.round(debt.amount - debt.paidAmount));
  const amtText = formatMoney(remaining, lang);
  if (lang === 'en') {
    if (debt.type === 'receivable') {
      return `Hi ${debt.person}, just a friendly reminder about the remaining balance of ${amtText} due on ${debt.dueDate}. Thank you!`;
    }
    return `Hi ${debt.person}, reminder for my upcoming payment of ${amtText} due on ${debt.dueDate}. Thank you for your patience!`;
  }
  const dueText = formatBurmeseDate(debt.dueDate);
  if (debt.type === 'receivable') {
    return `မင်္ဂလာပါ ${debt.person}။ ကျန်ရှိနေသော ငွေပမာဏ ${amtText} ကို နောက်ဆုံးရက် ${dueText} မတိုင်မီ ပြန်လည်ပေးချေပေးပါရန် ယဉ်ကျေးစွာ သတိပေးအပ်ပါသည်။ ကျေးဇူးတင်ပါသည်။`;
  }
  return `မင်္ဂလာပါ ${debt.person}။ ကျွန်တော်/ကျွန်မ ပေးရန် ကျန်ရှိနေသော ငွေပမာဏ ${amtText} ကို နောက်ဆုံးရက် ${dueText} တွင် ပေးချေရန် မှတ်သားထားပါသည်။ ကျေးဇူးတင်ပါသည်။`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return Boolean(ok);
  } catch {
    return false;
  }
}
