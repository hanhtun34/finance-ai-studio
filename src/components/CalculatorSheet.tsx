import React, { useEffect, useMemo, useState } from 'react';
import { MSym } from './MSym';
import { AppLanguage, getText } from '../i18n/translations';
import { evaluateCalculatorExpr } from '../utils/financeHelpers';

interface CalculatorSheetProps {
  open: boolean;
  initialValue?: string;
  currency?: string;
  lang: AppLanguage;
  onApply: (amount: string) => void;
  onClose: () => void;
}

const KEYS: Array<{ label: string; value: string; kind: 'num' | 'op' | 'clear' | 'back' | 'eq' }> = [
  { label: 'C', value: 'C', kind: 'clear' },
  { label: '⌫', value: 'BACK', kind: 'back' },
  { label: '÷', value: '÷', kind: 'op' },
  { label: '×', value: '×', kind: 'op' },
  { label: '7', value: '7', kind: 'num' },
  { label: '8', value: '8', kind: 'num' },
  { label: '9', value: '9', kind: 'num' },
  { label: '−', value: '−', kind: 'op' },
  { label: '4', value: '4', kind: 'num' },
  { label: '5', value: '5', kind: 'num' },
  { label: '6', value: '6', kind: 'num' },
  { label: '+', value: '+', kind: 'op' },
  { label: '1', value: '1', kind: 'num' },
  { label: '2', value: '2', kind: 'num' },
  { label: '3', value: '3', kind: 'num' },
  { label: '=', value: '=', kind: 'eq' },
  { label: '0', value: '0', kind: 'num' },
  { label: '000', value: '000', kind: 'num' },
  { label: '.', value: '.', kind: 'num' },
];

export const CalculatorSheet: React.FC<CalculatorSheetProps> = ({
  open,
  initialValue = '',
  currency = 'ကျပ်',
  lang,
  onApply,
  onClose,
}) => {
  const [expr, setExpr] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (open) {
      const cleaned = String(initialValue || '').replace(/[^\d.]/g, '');
      setExpr(cleaned && cleaned !== '0' ? cleaned : '');
      setErrorMsg('');
    }
  }, [open, initialValue]);

  const preview = useMemo(() => {
    if (!expr) return 0;
    return evaluateCalculatorExpr(expr);
  }, [expr]);

  if (!open) return null;

  const isOp = (ch: string) => ['+', '−', '×', '÷'].includes(ch);

  const handleKey = (k: typeof KEYS[number]) => {
    setErrorMsg('');
    if (k.kind === 'clear') {
      setExpr('');
      return;
    }
    if (k.kind === 'back') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (k.kind === 'eq') {
      if (!expr) return;
      const val = evaluateCalculatorExpr(expr);
      if (val === null || val < 0) {
        setErrorMsg(lang === 'en' ? 'Invalid calculation' : 'တွက်ချက်မှု မမှန်ကန်ပါ');
        return;
      }
      setExpr(String(val));
      return;
    }
    if (k.kind === 'op') {
      setExpr((prev) => {
        if (!prev) return k.value === '−' ? '' : '';
        if (isOp(prev.slice(-1))) return prev.slice(0, -1) + k.value;
        return prev + k.value;
      });
      return;
    }
    // Numeric / dot
    if (k.value === '.') {
      setExpr((prev) => {
        const parts = prev.split(/[+−×÷]/);
        const current = parts[parts.length - 1] || '';
        if (current.includes('.')) return prev;
        return prev ? prev + '.' : '0.';
      });
      return;
    }
    setExpr((prev) => prev + k.value);
  };

  const handleUseAmount = () => {
    if (!expr) {
      onClose();
      return;
    }
    const val = evaluateCalculatorExpr(expr);
    if (val === null || val <= 0) {
      setErrorMsg(lang === 'en' ? 'Enter a valid positive amount' : 'မှန်ကန်သော ပမာဏ ထည့်ပါ');
      return;
    }
    const rounded = Math.round(val);
    onApply(String(rounded));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[98] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      style={{
        backgroundColor: 'var(--bg-overlay, rgba(3, 7, 16, 0.72))',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
      }}
      onClick={onClose}
    >
      <div
        data-modal-surface="true"
        style={{
          backgroundColor: 'var(--bg-dialog, #101C32)',
          borderColor: 'var(--modal-border, rgba(34, 211, 238, 0.22))',
        }}
        className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl bg-[#101C32] border border-[rgba(34,211,238,0.22)] shadow-2xl overflow-hidden animate-sheet-up pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-4 pb-3 border-b border-[rgba(148,163,184,0.16)] flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-100 font-bold text-sm">
            <MSym name="calculate" size={18} className="text-cyan-400" />
            <span>{getText(lang, 'calculatorTitle')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="m3-state-layer min-w-[44px] min-h-[44px] rounded-full bg-[#15233E] text-slate-300 flex items-center justify-center hover:bg-slate-700"
            aria-label={getText(lang, 'cancel')}
          >
            <MSym name="close" size={18} />
          </button>
        </div>

        {/* Display */}
        <div className="px-5 py-4 bg-[#08101E] text-right">
          <div className="min-h-[24px] text-sm text-slate-400 font-mono truncate">
            {expr || '0'}
          </div>
          <div className="mt-1 text-3xl font-extrabold text-cyan-300 tabular-nums tracking-tight truncate">
            {preview !== null ? Math.round(preview).toLocaleString('en-US') : '—'}
            <span className="text-xs font-semibold text-slate-400 ml-1.5">{currency}</span>
          </div>
          {errorMsg && (
            <div className="mt-1 text-xs text-rose-400">{errorMsg}</div>
          )}
        </div>

        {/* Keypad */}
        <div className="p-4 grid grid-cols-4 gap-2">
          {KEYS.map((k) => {
            const isEq = k.kind === 'eq';
            const style =
              k.kind === 'clear'
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25'
                : k.kind === 'back'
                ? 'bg-slate-800 text-slate-200 border-slate-700/60 hover:bg-slate-700'
                : k.kind === 'op'
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30 hover:bg-cyan-500/25'
                : isEq
                ? 'bg-cyan-400 text-[#08101E] border-cyan-300 hover:bg-cyan-300 row-span-2'
                : 'bg-[#16243D] text-slate-100 border-slate-700/50 hover:bg-[#1D2E4D]';

            return (
              <button
                key={k.label}
                type="button"
                onClick={() => handleKey(k)}
                className={`rounded-2xl border font-bold text-lg flex items-center justify-center active:scale-95 transition-all ${
                  isEq ? 'min-h-[108px]' : 'h-12'
                } ${style}`}
              >
                {k.kind === 'back' ? <MSym name="backspace" size={20} /> : k.label}
              </button>
            );
          })}
        </div>

        <div className="px-4 pb-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-2xl bg-slate-800/80 text-slate-300 text-sm font-semibold hover:bg-slate-700"
          >
            {getText(lang, 'cancel')}
          </button>
          <button
            type="button"
            onClick={handleUseAmount}
            className="flex-[1.6] py-3 rounded-2xl bg-cyan-400 text-[#08101E] text-sm font-bold hover:bg-cyan-300 flex items-center justify-center gap-1.5"
          >
            <MSym name="check" size={18} />
            {getText(lang, 'calculatorUse')}
          </button>
        </div>
      </div>
    </div>
  );
};
