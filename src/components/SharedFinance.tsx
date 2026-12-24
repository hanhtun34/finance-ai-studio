import React from 'react';
import { Transaction } from '../types';
import { useFinance } from '../context/FinanceContext';
import { formatKs, formatShortBurmeseDate } from '../utils/format';
import { shiftPeriodAnchor } from '../utils/period';
import { DynamicIcon } from '../utils/icons';
import { MSym } from './MSym';

export const PeriodSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { currentPeriod, periodAnchor, setPeriodAnchor, data, lang } = useFinance();

  const shift = (delta: number) => {
    setPeriodAnchor(shiftPeriodAnchor(periodAnchor, delta, data.settings.salaryDay, data.settings.useSalaryPeriod));
  };

  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#0F1A2E] border border-slate-400/12 px-2 py-1.5">
      <button
        type="button"
        onClick={() => shift(-1)}
        aria-label={lang === 'en' ? 'Previous period' : 'ယခင်ကာလ'}
        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#CBD5E1] hover:bg-slate-400/10 transition-colors shrink-0"
      >
        <MSym name="chevron_left" size={20} />
      </button>
      <div className="text-center min-w-0">
        <div className={`${compact ? 'text-xs' : 'text-sm'} font-semibold text-[#E8EFF8] truncate`}>
          {currentPeriod.label}
        </div>
        {data.settings.useSalaryPeriod && (
          <div className="text-[10px] text-cyan-300/90 truncate">
            {lang === 'en' ? `Salary day ${data.settings.salaryDay} period` : `လစာရက် ${data.settings.salaryDay} ရက် ကာလ`}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => shift(1)}
        aria-label={lang === 'en' ? 'Next period' : 'နောက်ကာလ'}
        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#CBD5E1] hover:bg-slate-400/10 transition-colors shrink-0"
      >
        <MSym name="chevron_right" size={20} />
      </button>
    </div>
  );
};

export const TransactionRow: React.FC<{
  tx: Transaction;
  onClick?: () => void;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}> = ({ tx, onClick, selectable = false, selected = false, onToggleSelect }) => {
  const { data, lang } = useFinance();
  const wallet = data.wallets.find((w) => w.id === tx.walletId);
  const toWallet = tx.toWalletId ? data.wallets.find((w) => w.id === tx.toWalletId) : undefined;
  const category = tx.categoryId ? data.categories.find((c) => c.id === tx.categoryId) : undefined;
  const tagNames = tx.tagIds
    .map((id) => data.tags.find((t) => t.id === id)?.name)
    .filter((n): n is string => Boolean(n));

  const title =
    tx.type === 'transfer'
      ? `${lang === 'en' ? 'Transfer' : 'လွှဲပြောင်းမှု'} · ${wallet?.name || ''} → ${toWallet?.name || ''}`
      : category?.name || (tx.type === 'income' ? (lang === 'en' ? 'Income' : 'ဝင်ငွေ') : (lang === 'en' ? 'Expense' : 'အသုံးစရိတ်'));

  const color =
    tx.type === 'transfer' ? '#22D3EE' : category?.color || (tx.type === 'income' ? '#34D399' : '#FB7185');

  const amountClass =
    tx.type === 'income' ? 'text-emerald-400' : tx.type === 'expense' ? 'text-rose-400' : 'text-cyan-300';

  const dateLabel = lang === 'en' ? tx.date : formatShortBurmeseDate(tx.date);
  const metaParts: string[] = [dateLabel, tx.time];
  if (tx.type !== 'transfer' && wallet?.name) metaParts.push(wallet.name);
  if (tagNames.length > 0) metaParts.push(tagNames.join(', '));

  const currency = lang === 'en' ? 'Ks' : 'ကျပ်';

  return (
    <button
      type="button"
      onClick={selectable && onToggleSelect ? onToggleSelect : onClick}
      className={`w-full min-h-[64px] flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl transition-colors text-left ${
        selectable && selected
          ? 'bg-cyan-400/12 hover:bg-cyan-400/16'
          : 'hover:bg-[#16243D]/80 active:bg-[#16243D]'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {selectable && (
          <MSym
            name={selected ? 'check_box' : 'check_box_outline_blank'}
            size={21}
            filled={selected}
            className={selected ? 'text-cyan-300 shrink-0' : 'text-slate-500 shrink-0'}
          />
        )}
        <div
          className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: `${color}1F`, color }}
        >
          {tx.type === 'transfer' ? <MSym name="swap_horiz" size={20} /> : <DynamicIcon name={category?.icon} size={20} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-[#E8EFF8] truncate">{tx.note || title}</div>
          <div className="text-xs text-[#9BB0C9] truncate mt-0.5">
            {tx.note ? `${title} · ` : ''}
            {metaParts.join(' · ')}
          </div>
        </div>
      </div>
      <div className={`text-sm font-semibold tabular-nums whitespace-nowrap shrink-0 ${amountClass}`}>
        {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
        {formatKs(tx.amount).replace(' ကျပ်', '')}
        <span className="text-[11px] font-normal text-[#9BB0C9] ml-1">{currency}</span>
      </div>
    </button>
  );
};
