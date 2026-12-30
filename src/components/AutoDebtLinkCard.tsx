import React from 'react';
import type { DebtAutoLinkKind } from '../utils/financeHelpers';
import { MSym } from './MSym';

interface AutoDebtLinkCardProps {
  mode: DebtAutoLinkKind;
  lang: 'my' | 'en';
  enabled: boolean;
  onToggle: (next: boolean) => void;
  person: string;
  onPersonChange: (val: string) => void;
  dueDate: string;
  onDueDateChange: (val: string) => void;
  idPrefix: string;
  hasExistingPayments?: boolean;
}

export const AutoDebtLinkCard: React.FC<AutoDebtLinkCardProps> = ({
  mode,
  lang,
  enabled,
  onToggle,
  person,
  onPersonChange,
  dueDate,
  onDueDateChange,
  idPrefix,
  hasExistingPayments = false,
}) => {
  const isReceivable = mode === 'receivable';

  return (
    <div className="rounded-2xl bg-[#15233E] border border-cyan-400/30 p-3.5 space-y-3 max-w-full overflow-hidden">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={() => onToggle(!enabled)}
        className="m3-state-layer w-full min-h-[44px] flex items-center justify-between gap-3 text-left"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
              isReceivable
                ? 'bg-emerald-500/18 text-emerald-300'
                : 'bg-amber-500/18 text-amber-300'
            }`}
          >
            <MSym name="handshake" size={19} filled />
          </div>
          <span className="text-xs font-semibold text-[#E8EFF8] leading-relaxed break-words">
            {isReceivable
              ? lang === 'en'
                ? 'Auto-add to Debts (Receivable)'
                : 'အကြွေးစာရင်း (ရရန်) ထဲ အလိုအလျောက် ထည့်မည်'
              : lang === 'en'
              ? 'Auto-add to Debts (Payable)'
              : 'အကြွေးစာရင်း (ပေးရန်) ထဲ အလိုအလျောက် ထည့်မည်'}
          </span>
        </div>
        <span
          className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
            enabled ? 'bg-cyan-400 justify-end' : 'bg-slate-600 justify-start'
          }`}
        >
          <span className="h-5 w-5 rounded-full bg-[#080E1A] shadow" />
        </span>
      </button>

      {enabled ? (
        <div className="space-y-2.5 pt-2.5 border-t border-[rgba(148,163,184,0.16)]">
          <div>
            <label
              htmlFor={`${idPrefix}-debt-person`}
              className="block text-xs text-[#B4C6DC] leading-relaxed mb-1"
            >
              {lang === 'en' ? 'Person Name' : 'လူအမည်'}
            </label>
            <input
              id={`${idPrefix}-debt-person`}
              type="text"
              value={person}
              onChange={(e) => onPersonChange(e.target.value)}
              placeholder={
                lang === 'en'
                  ? 'e.g., Ko Aung / Ma May'
                  : 'ဥပမာ: ကိုအောင် / မမေ'
              }
              maxLength={80}
              className="w-full min-w-0 min-h-[44px] rounded-xl bg-[#101C32] border border-[rgba(148,163,184,0.18)] px-3.5 text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400/60 placeholder:text-[#6C82A0]"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-debt-due`}
              className="block text-xs text-[#B4C6DC] leading-relaxed mb-1"
            >
              {lang === 'en'
                ? 'Due Date (Optional)'
                : 'ပြန်ဆပ်ရမည့်ရက် (ရွေးချယ်နိုင်သည်)'}
            </label>
            <input
              id={`${idPrefix}-debt-due`}
              type="date"
              value={dueDate}
              onChange={(e) => onDueDateChange(e.target.value)}
              className="w-full min-w-0 min-h-[44px] rounded-xl bg-[#101C32] border border-[rgba(148,163,184,0.18)] px-3.5 text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400/60"
            />
          </div>
          <p className="text-xs text-[#9BB0C9] leading-relaxed">
            {isReceivable
              ? lang === 'en'
                ? 'Wallet is deducted once only. No double counting.'
                : 'ပိုက်ဆံအိတ်မှ တစ်ကြိမ်သာ နုတ်ပြီး အကြွေး (ရရန်) တွင် ချိတ်ဆက်သိမ်းပေးပါမည်။'
              : lang === 'en'
              ? 'Wallet is added once only. No double counting.'
              : 'ပိုက်ဆံအိတ်သို့ တစ်ကြိမ်သာ ပေါင်းပြီး အကြွေး (ပေးရန်) တွင် ချိတ်ဆက်သိမ်းပေးပါမည်။'}
          </p>
        </div>
      ) : hasExistingPayments ? (
        <p className="text-xs text-amber-200/90 leading-relaxed pt-1 border-t border-[rgba(148,163,184,0.16)]">
          {lang === 'en'
            ? 'Repayments exist on the linked debt, so saving will only unlink it without deleting payment history.'
            : 'ပြန်ဆပ်မှုမှတ်တမ်း ရှိပြီးသားဖြစ်၍ သိမ်းဆည်းပါက ချိတ်ဆက်မှုကိုသာ ဖြုတ်ပေးပြီး အကြွေးမှတ်တမ်းကို မဖျက်ပါ။'}
        </p>
      ) : null}
    </div>
  );
};
