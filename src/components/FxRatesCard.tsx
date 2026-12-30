import React, { useEffect, useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { DEFAULT_FX_RATES, normalizeFxRates } from '../utils/currency';
import { MSym } from './MSym';

const FX_ROWS: Array<{
  code: 'JPY' | 'THB' | 'USD';
  flag: string;
  labelMy: string;
  labelEn: string;
}> = [
  { code: 'JPY', flag: '¥', labelMy: 'ဂျပန်ယန်း (1 JPY)', labelEn: 'Japanese Yen (1 JPY)' },
  { code: 'THB', flag: '฿', labelMy: 'ထိုင်းဘတ် (1 THB)', labelEn: 'Thai Baht (1 THB)' },
  { code: 'USD', flag: '$', labelMy: 'အမေရိကန်ဒေါ်လာ (1 USD)', labelEn: 'US Dollar (1 USD)' },
];

export const FxRatesCard: React.FC = () => {
  const { data, lang, updateSettings, showSnackbar } = useFinance();
  const savedRates = normalizeFxRates(data.settings.fxRates);

  const [jpyRaw, setJpyRaw] = useState(String(savedRates.JPY));
  const [thbRaw, setThbRaw] = useState(String(savedRates.THB));
  const [usdRaw, setUsdRaw] = useState(String(savedRates.USD));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const next = normalizeFxRates(data.settings.fxRates);
    setJpyRaw(String(next.JPY));
    setThbRaw(String(next.THB));
    setUsdRaw(String(next.USD));
  }, [data.settings.fxRates]);

  const getValue = (code: 'JPY' | 'THB' | 'USD') =>
    code === 'JPY' ? jpyRaw : code === 'THB' ? thbRaw : usdRaw;

  const setValue = (code: 'JPY' | 'THB' | 'USD', val: string) => {
    setError(null);
    if (code === 'JPY') setJpyRaw(val);
    else if (code === 'THB') setThbRaw(val);
    else setUsdRaw(val);
  };

  const handleSave = () => {
    const jpy = Number(jpyRaw);
    const thb = Number(thbRaw);
    const usd = Number(usdRaw);
    if (
      !Number.isFinite(jpy) || jpy <= 0 ||
      !Number.isFinite(thb) || thb <= 0 ||
      !Number.isFinite(usd) || usd <= 0
    ) {
      setError(
        lang === 'en'
          ? 'All FX rates must be positive numbers.'
          : 'FX Rate အားလုံးသည် ၀ ထက် ကြီးသော ကိန်းဂဏန်းများ ဖြစ်ရပါမည်။'
      );
      return;
    }
    const clean = normalizeFxRates({ JPY: jpy, THB: thb, USD: usd });
    updateSettings({ fxRates: clean });
    showSnackbar(
      lang === 'en'
        ? 'FX rates saved (MMK conversion updated).'
        : 'FX Rate နှုန်းထားများ သိမ်းဆည်းပြီးပါပြီ။',
      'success'
    );
  };

  const handleReset = () => {
    setError(null);
    setJpyRaw(String(DEFAULT_FX_RATES.JPY));
    setThbRaw(String(DEFAULT_FX_RATES.THB));
    setUsdRaw(String(DEFAULT_FX_RATES.USD));
    updateSettings({ fxRates: { ...DEFAULT_FX_RATES } });
    showSnackbar(
      lang === 'en'
        ? 'FX rates reset to defaults.'
        : 'FX Rate များကို မူလနှုန်းထားသို့ ပြန်ထားပြီးပါပြီ။',
      'default'
    );
  };

  return (
    <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 space-y-3">
      <div className="flex items-start gap-3">
        <div className="m3-tonal-chip h-10 w-10 rounded-2xl flex items-center justify-center shrink-0">
          <MSym name="currency_exchange" size={22} />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#E8EFF8]">
            {lang === 'en' ? 'Multi-Currency FX Rates' : 'Multi-Currency ငွေလဲနှုန်းများ (FX Rates)'}
          </h3>
          <p className="text-xs text-[#9BB0C9] mt-0.5 leading-snug">
            {lang === 'en'
              ? 'Default is MMK. Set manual rates to convert JPY, THB, and USD entries into MMK.'
              : 'မူလငွေကြေးမှာ ကျပ် (MMK) ဖြစ်ပါသည်။ JPY၊ THB၊ USD စာရင်းများကို ကျပ်သို့ ပြောင်းတွက်ရန် နှုန်းထား သတ်မှတ်နိုင်ပါသည်။'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {FX_ROWS.map((row) => (
          <label
            key={row.code}
            className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-3 py-2.5 focus-within:border-cyan-400/60 transition-colors block"
          >
            <span className="text-xs text-[#9BB0C9] flex items-center gap-1.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-cyan-400/15 text-cyan-300 font-bold text-xs shrink-0">
                {row.flag}
              </span>
              <span className="truncate">{lang === 'en' ? row.labelEn : row.labelMy}</span>
            </span>
            <div className="flex items-center gap-1.5 mt-1">
              <input
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                value={getValue(row.code)}
                onChange={(e) => setValue(row.code, e.target.value)}
                aria-label={`${row.code} to MMK rate`}
                className="w-full min-w-0 bg-transparent text-base font-bold text-[#E8EFF8] tabular-nums focus:outline-none"
              />
              <span className="text-xs text-[#9BB0C9] shrink-0">
                {lang === 'en' ? 'MMK' : 'ကျပ်'}
              </span>
            </div>
          </label>
        ))}
      </div>

      {error && (
        <div role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/25 rounded-xl px-3 py-2">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={handleSave}
          className="min-h-[44px] px-4 rounded-2xl bg-cyan-400 text-[#061220] text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-cyan-300 transition-colors"
        >
          <MSym name="save" size={16} />
          {lang === 'en' ? 'Save Rates' : 'နှုန်းထား သိမ်းမည်'}
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="min-h-[44px] px-4 rounded-2xl bg-[#16243D] border border-slate-400/20 text-[#CBD5E1] text-xs font-semibold hover:bg-[#1D2E4D] transition-colors"
        >
          {lang === 'en' ? 'Reset Defaults' : 'မူလနှုန်း ပြန်ထား'}
        </button>
      </div>
    </div>
  );
};
