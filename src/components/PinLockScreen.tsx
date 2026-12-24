import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { MSym } from './MSym';

export const PinLockScreen: React.FC = () => {
  const { data, isPinLocked, pinCooldownSec, unlockWithPin, lang } = useFinance();
  const [entered, setEntered] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shake, setShake] = useState(false);

  if (!isPinLocked) return null;

  const targetLen = data.settings.pinLength || 4;

  const submitPin = async (pinStr: string) => {
    if (pinCooldownSec > 0) return;
    const ok = await unlockWithPin(pinStr);
    if (!ok) {
      setErrorMsg(lang === 'en' ? 'Incorrect PIN. Please try again.' : 'PIN မှားယွင်းနေပါသည်။ ထပ်မံကြိုးစားပါ။');
      setShake(true);
      window.setTimeout(() => {
        setShake(false);
        setEntered('');
      }, 400);
    } else {
      setEntered('');
      setErrorMsg(null);
    }
  };

  const handleDigit = (d: string) => {
    if (pinCooldownSec > 0) return;
    if (entered.length >= 6) return;
    setErrorMsg(null);
    const next = entered + d;
    setEntered(next);
    if (next.length === targetLen && targetLen >= 4) {
      submitPin(next);
    }
  };

  const handleDelete = () => {
    setEntered((prev) => prev.slice(0, -1));
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[#060D1A] flex flex-col items-center justify-center p-6">
      <div className={`w-full max-w-xs flex flex-col items-center ${shake ? 'animate-shake' : ''}`}>
        <div className="h-14 w-14 rounded-2xl bg-cyan-400/15 border border-cyan-400/35 text-cyan-300 flex items-center justify-center mb-4">
          <MSym name="lock" size={28} />
        </div>
        <h1 className="text-lg font-bold text-[#E8EFF8]">ငွေစာရင်း Finance</h1>
        <p className="text-xs text-[#9BB0C9] mt-1">
          {lang === 'en' ? 'Enter PIN to unlock' : 'ဝင်ရောက်ရန် PIN ရိုက်ထည့်ပါ'}
        </p>

        <div className="flex items-center gap-3 my-7">
          {Array.from({ length: targetLen }).map((_, i) => (
            <span
              key={i}
              className={`h-3.5 w-3.5 rounded-full border transition-all ${
                i < entered.length ? 'bg-cyan-400 border-cyan-400 scale-110' : 'border-slate-500/60 bg-transparent'
              }`}
            />
          ))}
        </div>

        {pinCooldownSec > 0 ? (
          <p className="text-xs text-amber-300 mb-4 tabular-nums">
            {lang === 'en'
              ? `Locked temporarily · Wait ${pinCooldownSec}s`
              : `ခေတ္တပိတ်ထားပါသည် · ${pinCooldownSec} စက္ကန့် စောင့်ဆိုင်းပါ`}
          </p>
        ) : errorMsg ? (
          <p className="text-xs text-rose-300 mb-4">{errorMsg}</p>
        ) : (
          <div className="h-5 mb-4" />
        )}

        <div className="grid grid-cols-3 gap-3 w-full">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              disabled={pinCooldownSec > 0}
              onClick={() => handleDigit(d)}
              className="h-16 rounded-2xl bg-[#101C32] border border-slate-400/15 text-xl font-semibold text-[#E8EFF8] hover:bg-[#192A47] active:scale-95 transition-all disabled:opacity-40"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            disabled={pinCooldownSec > 0 || entered.length === 0}
            onClick={handleDelete}
            aria-label={lang === 'en' ? 'Delete' : 'ဖျက်မည်'}
            className="h-16 rounded-2xl bg-[#0D1729] text-slate-300 flex items-center justify-center hover:bg-[#16243D] disabled:opacity-40"
          >
            <MSym name="backspace" size={22} />
          </button>
          <button
            type="button"
            disabled={pinCooldownSec > 0}
            onClick={() => handleDigit('0')}
            className="h-16 rounded-2xl bg-[#101C32] border border-slate-400/15 text-xl font-semibold text-[#E8EFF8] hover:bg-[#192A47] active:scale-95 transition-all disabled:opacity-40"
          >
            0
          </button>
          <button
            type="button"
            disabled={pinCooldownSec > 0 || entered.length < 4}
            onClick={() => submitPin(entered)}
            aria-label={lang === 'en' ? 'Confirm' : 'အတည်ပြုမည်'}
            className="h-16 rounded-2xl bg-cyan-400/20 border border-cyan-400/40 text-cyan-200 flex items-center justify-center hover:bg-cyan-400/30 disabled:opacity-40"
          >
            <MSym name="check" size={24} />
          </button>
        </div>
      </div>
    </div>
  );
};
