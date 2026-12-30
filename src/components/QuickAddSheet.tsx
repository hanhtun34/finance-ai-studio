import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CurrencyCode, TransactionTemplate, TransactionType } from '../types';
import { useFinance } from '../context/FinanceContext';
import { BottomSheet } from './UI';
import { MSym } from './MSym';
import { DynamicIcon, WalletIconChip } from '../utils/icons';
import { formatMoney, formatNumber } from '../utils/format';
import { generateClientRequestId, getAutoDebtMode } from '../utils/financeHelpers';
import { AutoDebtLinkCard } from './AutoDebtLinkCard';
import { convertToMmk, SUPPORTED_CURRENCIES } from '../utils/currency';
import {
  QUICK_AMOUNTS,
  getDefaultCategoryForType,
  getDefaultWalletForType,
  getRankedCategories,
  getRankedWallets,
  getRecentNotes,
  yangonCurrentTimeStr,
  yangonTodayDateStr,
} from '../utils/entryHelpers';

export interface QuickAddInitial {
  type?: TransactionType;
  amount?: number;
  walletId?: string;
  toWalletId?: string;
  categoryId?: string;
  note?: string;
  template?: TransactionTemplate;
}

export const QuickAddSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  initial?: QuickAddInitial | null;
  onOpenTemplates: () => void;
  onOpenBulkAdd: () => void;
}> = ({ open, onClose, initial, onOpenTemplates, onOpenBulkAdd }) => {
  const {
    data,
    lang,
    templates,
    entryMemory,
    lastTransaction,
    saveTransaction,
  } = useFinance();

  const [type, setType] = useState<TransactionType>('expense');
  const [amountStr, setAmountStr] = useState('');
  const [walletId, setWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>('MMK');
  const [autoLinkDebtEnabled, setAutoLinkDebtEnabled] = useState(true);
  const [debtPerson, setDebtPerson] = useState('');
  const [debtDueDate, setDebtDueDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sessionCount, setSessionCount] = useState(0);

  const savingRef = useRef(false);
  const reqIdRef = useRef('');

  const tr = (my: string, en: string) => (lang === 'en' ? en : my);
  const currency = selectedCurrency === 'MMK' ? (lang === 'en' ? 'Ks' : 'ကျပ်') : selectedCurrency;

  const applyDefaultsForType = (
    nextType: TransactionType,
    override?: { walletId?: string; toWalletId?: string; categoryId?: string }
  ) => {
    const wId =
      override?.walletId && data.wallets.some((w) => w.id === override.walletId)
        ? override.walletId
        : getDefaultWalletForType(data.wallets, entryMemory, nextType, 'from');
    setWalletId(wId);
    if (nextType === 'transfer') {
      const twId =
        override?.toWalletId &&
        override.toWalletId !== wId &&
        data.wallets.some((w) => w.id === override.toWalletId)
          ? override.toWalletId
          : getDefaultWalletForType(data.wallets, entryMemory, 'transfer', 'to', wId);
      setToWalletId(twId);
      setCategoryId('');
    } else {
      const cId =
        override?.categoryId &&
        data.categories.some((c) => c.id === override.categoryId && c.type === nextType)
          ? override.categoryId
          : getDefaultCategoryForType(data.categories, entryMemory, nextType);
      setCategoryId(cId);
      setToWalletId('');
    }
  };

  useEffect(() => {
    if (!open) return;
    savingRef.current = false;
    reqIdRef.current = generateClientRequestId('qtx');
    setError(null);
    setSessionCount(0);

    const tpl = initial?.template;
    const nextType: TransactionType = tpl?.type || initial?.type || 'expense';
    setType(nextType);
    applyDefaultsForType(nextType, {
      walletId: tpl?.walletId || initial?.walletId,
      toWalletId: tpl?.toWalletId || initial?.toWalletId,
      categoryId: tpl?.categoryId || initial?.categoryId,
    });
    const presetAmt = tpl?.amount ?? initial?.amount;
    setAmountStr(presetAmt && presetAmt > 0 ? String(Math.round(presetAmt)) : '');
    const presetNote = tpl?.note ?? initial?.note ?? '';
    setNote(presetNote);
    setShowNote(Boolean(presetNote));
    setSelectedCurrency('MMK');
    setAutoLinkDebtEnabled(true);
    setDebtPerson('');
    setDebtDueDate('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial]);

  const rankedWallets = useMemo(
    () => getRankedWallets(data.wallets, entryMemory, type, 'from'),
    [data.wallets, entryMemory, type]
  );

  const rankedToWallets = useMemo(
    () =>
      getRankedWallets(data.wallets, entryMemory, 'transfer', 'to').filter(
        (w) => w.id !== walletId
      ),
    [data.wallets, entryMemory, walletId]
  );

  const rankedCategories = useMemo(
    () =>
      type === 'transfer'
        ? []
        : getRankedCategories(data.categories, entryMemory, type),
    [data.categories, entryMemory, type]
  );

  const selectedCategory = useMemo(
    () => data.categories.find((c) => c.id === categoryId),
    [data.categories, categoryId]
  );

  const debtAutoLinkKind = useMemo(
    () => getAutoDebtMode(selectedCategory, type),
    [selectedCategory, type]
  );

  const recentNotes = useMemo(
    () => getRecentNotes(entryMemory, data.transactions, 8),
    [entryMemory, data.transactions]
  );

  const filteredNoteSuggestions = useMemo(() => {
    const q = note.trim().toLowerCase();
    if (!q) return recentNotes.slice(0, 6);
    return recentNotes.filter((n) => n.toLowerCase().includes(q) && n.toLowerCase() !== q).slice(0, 5);
  }, [note, recentNotes]);

  const amountVal = useMemo(() => {
    const n = Number(amountStr);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }, [amountStr]);

  const fxPreview = useMemo(
    () => convertToMmk(amountVal, selectedCurrency, data.settings.fxRates),
    [amountVal, selectedCurrency, data.settings.fxRates]
  );

  const handleDigit = (d: string) => {
    setError(null);
    setAmountStr((prev) => {
      if (prev.length >= 10) return prev;
      if (prev === '0' || prev === '') {
        if (d === '0' || d === '00' || d === '000') return '';
        return d;
      }
      return (prev + d).slice(0, 10);
    });
  };

  const handleBackspace = () => {
    setError(null);
    setAmountStr((prev) => prev.slice(0, -1));
  };

  const handleQuickAmount = (val: number, additive = false) => {
    setError(null);
    setAmountStr((prev) => {
      const current = Number(prev) || 0;
      const next = additive ? current + val : val;
      return String(Math.min(9999999999, Math.round(next)));
    });
  };

  const handleSwitchType = (nextType: TransactionType) => {
    if (nextType === type) return;
    setError(null);
    setType(nextType);
    applyDefaultsForType(nextType);
  };

  const handleApplyTemplate = (tpl: TransactionTemplate) => {
    setError(null);
    setType(tpl.type);
    applyDefaultsForType(tpl.type, {
      walletId: tpl.walletId,
      toWalletId: tpl.toWalletId,
      categoryId: tpl.categoryId,
    });
    if (tpl.amount && tpl.amount > 0) setAmountStr(String(Math.round(tpl.amount)));
    if (tpl.note) {
      setNote(tpl.note);
      setShowNote(true);
    }
  };

  const handleRepeatLast = () => {
    if (!lastTransaction) return;
    setError(null);
    setType(lastTransaction.type);
    applyDefaultsForType(lastTransaction.type, {
      walletId: lastTransaction.walletId,
      toWalletId: lastTransaction.toWalletId,
      categoryId: lastTransaction.categoryId,
    });
    setAmountStr(String(Math.round(lastTransaction.amount)));
    setNote(lastTransaction.note || '');
    setShowNote(Boolean(lastTransaction.note));
  };

  const doSave = (keepOpen: boolean) => {
    if (savingRef.current) return;
    if (amountVal <= 0) {
      setError(tr('ပမာဏ ရိုက်ထည့်ပေးပါ။', 'Please enter an amount.'));
      return;
    }
    if (!walletId) {
      setError(tr('ပိုက်ဆံအိတ် ရွေးပေးပါ။', 'Please select a wallet.'));
      return;
    }
    if (type === 'transfer') {
      if (!toWalletId || toWalletId === walletId) {
        setError(tr('လွှဲပြောင်းမည့် ပိုက်ဆံအိတ် မတူညီအောင် ရွေးပါ။', 'Choose two different wallets.'));
        return;
      }
    } else if (!categoryId) {
      setError(tr('အမျိုးအစား ရွေးပေးပါ။', 'Please select a category.'));
      return;
    }

    savingRef.current = true;
    const reqId = reqIdRef.current || generateClientRequestId('qtx');
    const converted = convertToMmk(amountVal, selectedCurrency, data.settings.fxRates);
    saveTransaction(
      {
        type,
        amount: converted.amountMmk,
        currency: converted.currency !== 'MMK' ? converted.currency : undefined,
        originalAmount: converted.currency !== 'MMK' ? converted.originalAmount : undefined,
        fxRateToMmk: converted.currency !== 'MMK' ? converted.rateUsed : undefined,
        walletId,
        toWalletId: type === 'transfer' ? toWalletId : undefined,
        categoryId: type !== 'transfer' ? categoryId : undefined,
        date: yangonTodayDateStr(),
        time: yangonCurrentTimeStr(),
        note: note.trim(),
        tagIds: [],
        clientRequestId: reqId,
      },
      debtAutoLinkKind
        ? {
            autoLinkDebt: {
              enabled: autoLinkDebtEnabled,
              person: debtPerson.trim(),
              dueDate: debtDueDate.trim(),
            },
          }
        : undefined
    );

    if (keepOpen) {
      // Keep type, wallet, and category retained for rapid series entry!
      setAmountStr('');
      setNote('');
      setDebtPerson('');
      setDebtDueDate('');
      setAutoLinkDebtEnabled(true);
      setError(null);
      setSessionCount((c) => c + 1);
      reqIdRef.current = generateClientRequestId('qtx');
      window.setTimeout(() => {
        savingRef.current = false;
      }, 150);
    } else {
      onClose();
      window.setTimeout(() => {
        savingRef.current = false;
      }, 150);
    }
  };

  const typeColorClass =
    type === 'income'
      ? 'text-emerald-400'
      : type === 'expense'
      ? 'text-rose-400'
      : 'text-cyan-300';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={tr('အမြန်ထည့်သွင်းရန်', 'Quick Add')}
    >
      <div className="space-y-3">
        {/* Top shortcuts row: Repeat last, Templates, Bulk */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {lastTransaction && (
            <button
              type="button"
              onClick={handleRepeatLast}
              className="min-h-[32px] px-2.5 rounded-full bg-cyan-400/12 border border-cyan-400/25 text-cyan-200 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <MSym name="replay" size={14} />
              {tr('နောက်ဆုံးအတိုင်း', 'Repeat last')} · {formatNumber(lastTransaction.amount)}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTemplates();
            }}
            className="min-h-[32px] px-2.5 rounded-full bg-[#16243D] border border-slate-400/18 text-[#CBD5E1] text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <MSym name="bookmarks" size={14} />
            {tr('Templates', 'Templates')}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenBulkAdd();
            }}
            className="min-h-[32px] px-2.5 rounded-full bg-[#16243D] border border-slate-400/18 text-[#CBD5E1] text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <MSym name="playlist_add" size={15} />
            {tr('စုပြုံထည့်', 'Bulk')}
          </button>
          {sessionCount > 0 && (
            <span className="ml-auto text-[11px] text-emerald-300 font-semibold whitespace-nowrap shrink-0">
              {tr(`သိမ်းပြီး ${sessionCount}`, `Saved ${sessionCount}`)}
            </span>
          )}
        </div>

        {/* One-tap Template Chips */}
        {templates.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {templates.slice(0, 8).map((tpl) => {
              const wallet = data.wallets.find((w) => w.id === tpl.walletId);
              const accent =
                tpl.type === 'income'
                  ? 'border-emerald-400/30 text-emerald-200 bg-emerald-500/10'
                  : tpl.type === 'transfer'
                  ? 'border-cyan-400/30 text-cyan-200 bg-cyan-500/10'
                  : 'border-rose-400/25 text-rose-100 bg-rose-500/10';
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleApplyTemplate(tpl)}
                  className={`min-h-[32px] px-2.5 rounded-full border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 ${accent}`}
                >
                  <MSym name="bolt" size={13} filled />
                  <span>{tpl.name}</span>
                  {tpl.amount ? <span className="tabular-nums opacity-85">{formatNumber(tpl.amount)}</span> : null}
                  {wallet ? <span className="opacity-70">{wallet.name}</span> : null}
                </button>
              );
            })}
          </div>
        )}

        {/* Type Toggle */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#0B1526] border border-slate-400/12">
          {(
            [
              { id: 'expense', label: tr('ငွေထွက်', 'Expense'), active: 'bg-rose-500/22 text-rose-200 border border-rose-400/35' },
              { id: 'income', label: tr('ငွေဝင်', 'Income'), active: 'bg-emerald-500/22 text-emerald-200 border border-emerald-400/35' },
              { id: 'transfer', label: tr('ငွေလွှဲ', 'Transfer'), active: 'bg-cyan-500/22 text-cyan-200 border border-cyan-400/35' },
            ] as const
          ).map((item) => {
            const active = type === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSwitchType(item.id)}
                className={`min-h-[36px] rounded-xl text-xs font-semibold transition-colors ${
                  active ? item.active : 'text-[#9BB0C9] hover:text-[#E8EFF8]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Amount Display + Currency Toggle + Quick Amount Chips */}
        <div className="rounded-2xl bg-[#111E34] border border-slate-400/15 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <span className="text-xs text-[#9BB0C9]">{tr('ပမာဏ', 'Amount')}</span>
            <div className="flex items-center gap-1 flex-wrap">
              {SUPPORTED_CURRENCIES.map((cur) => {
                const active = selectedCurrency === cur;
                return (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setSelectedCurrency(cur)}
                    className={`min-h-[30px] px-2 rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-cyan-400 text-[#061220] border-cyan-400'
                        : 'bg-[#16243D] text-[#CBD5E1] border-slate-400/15 hover:border-cyan-400/35'
                    }`}
                  >
                    {cur}
                  </button>
                );
              })}
            </div>
            {amountStr && (
              <button
                type="button"
                onClick={() => setAmountStr('')}
                className="text-[11px] text-slate-400 hover:text-slate-100"
              >
                {tr('ရှင်းလင်း', 'Clear')}
              </button>
            )}
          </div>
          <div className={`mt-0.5 text-2xl font-extrabold tabular-nums tracking-tight flex items-baseline justify-end gap-1.5 ${typeColorClass}`}>
            <span>{amountVal > 0 ? formatNumber(amountVal) : '0'}</span>
            <span className="text-xs font-medium text-[#9BB0C9]">{currency}</span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {QUICK_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => handleQuickAmount(amt, false)}
                className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0 border transition-colors ${
                  amountVal === amt
                    ? 'bg-cyan-400 text-[#061220] border-cyan-400'
                    : 'bg-[#182946] text-[#CBD5E1] border-slate-400/15 hover:bg-[#1F355A]'
                }`}
              >
                {formatNumber(amt)}
              </button>
            ))}
          </div>
          {selectedCurrency !== 'MMK' && amountVal > 0 && (
            <div className="mt-1 text-xs text-cyan-300 tabular-nums">
              ≈ {formatMoney(fxPreview.amountMmk, lang)} (1 {selectedCurrency} = {fxPreview.rateUsed} ကျပ်)
            </div>
          )}
        </div>

        {/* Recent/Frequent Category Chips (wrapped so zero pills clip on the right edge) */}
        {type !== 'transfer' && (
          <div className="space-y-2.5">
            <div>
              <div className="text-xs text-[#9BB0C9] mb-1.5 px-0.5">
                {tr('အမျိုးအစား (အသုံးများရာ အရင်ပြ)', 'Category (recent & frequent first)')}
              </div>
              <div className="flex flex-wrap items-center gap-2 pb-1 pr-1">
                {rankedCategories.map((c) => {
                  const selected = categoryId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setCategoryId(c.id);
                        setError(null);
                      }}
                      className={`min-h-[44px] px-3 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap border transition-colors max-w-full ${
                        selected
                          ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] border-cyan-400/45 font-semibold'
                          : 'bg-[#16243D] text-[#CBD5E1] border-slate-400/12'
                      }`}
                    >
                      <span
                        className="h-5 w-5 rounded-full flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${c.color}28`, color: c.color }}
                      >
                        <DynamicIcon name={c.icon} size={13} filled={selected} />
                      </span>
                      <span className="truncate">{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {debtAutoLinkKind && (
              <AutoDebtLinkCard
                mode={debtAutoLinkKind}
                lang={lang}
                enabled={autoLinkDebtEnabled}
                onToggle={setAutoLinkDebtEnabled}
                person={debtPerson}
                onPersonChange={setDebtPerson}
                dueDate={debtDueDate}
                onDueDateChange={setDebtDueDate}
                idPrefix="qa"
              />
            )}
          </div>
        )}

        {/* Recent/Frequent Wallet Chips */}
        <div>
          <div className="text-xs text-[#9BB0C9] mb-1.5 px-0.5">
            {type === 'transfer'
              ? tr('လွှဲထုတ်မည့် ပိုက်ဆံအိတ်', 'From Wallet')
              : tr('ပိုက်ဆံအိတ်', 'Wallet')}
          </div>
          <div className="flex flex-wrap items-center gap-2 pb-1 pr-1">
            {rankedWallets.map((w) => {
              const selected = walletId === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    setWalletId(w.id);
                    if (type === 'transfer' && toWalletId === w.id) {
                      const nextTo = data.wallets.find((x) => x.id !== w.id)?.id || '';
                      setToWalletId(nextTo);
                    }
                    setError(null);
                  }}
                  className={`min-h-[40px] pl-1.5 pr-3 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap border transition-colors ${
                    selected
                      ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] border-cyan-400/45 font-semibold'
                      : 'bg-[#16243D] text-[#CBD5E1] border-slate-400/12'
                  }`}
                >
                  <WalletIconChip wallet={w} sizeClass="h-6 w-6" roundedClass="rounded-full" iconSize={13} filled />
                  {w.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* To Wallet Chips (transfer only) */}
        {type === 'transfer' && (
          <div>
            <div className="text-xs text-[#9BB0C9] mb-1.5 px-0.5">
              {tr('လက်ခံမည့် ပိုက်ဆံအိတ်', 'To Wallet')}
            </div>
            <div className="flex flex-wrap items-center gap-2 pb-1 pr-1">
              {rankedToWallets.map((w) => {
                const selected = toWalletId === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setToWalletId(w.id);
                      setError(null);
                    }}
                    className={`min-h-[40px] pl-1.5 pr-3 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap border transition-colors ${
                      selected
                        ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] border-cyan-400/45 font-semibold'
                        : 'bg-[#16243D] text-[#CBD5E1] border-slate-400/12'
                    }`}
                  >
                    <WalletIconChip wallet={w} sizeClass="h-6 w-6" roundedClass="rounded-full" iconSize={13} filled />
                    {w.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Optional Note toggle + Autocomplete */}
        {showNote ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 rounded-2xl bg-[#16243D] border border-slate-400/15 px-3 py-2 focus-within:border-cyan-400/55">
              <MSym name="edit_note" size={18} className="text-[#9BB0C9] shrink-0" />
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tr('မှတ်ချက် (ရွေးချယ်နိုင်သည်)', 'Note (optional)')}
                maxLength={160}
                className="flex-1 min-w-0 bg-transparent text-xs text-[#E8EFF8] placeholder:text-slate-500 focus:outline-none"
              />
              {note && (
                <button type="button" onClick={() => setNote('')} className="text-slate-400 hover:text-slate-200">
                  <MSym name="close" size={16} />
                </button>
              )}
            </div>
            {filteredNoteSuggestions.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {filteredNoteSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setNote(s)}
                    className="min-h-[26px] px-2.5 rounded-full bg-[#111E34] border border-slate-400/15 text-[10.5px] text-[#CBD5E1] whitespace-nowrap shrink-0"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowNote(true)}
            className="text-[11.5px] text-cyan-300 hover:text-cyan-200 flex items-center gap-1 px-0.5"
          >
            <MSym name="add_comment" size={15} />
            {tr('မှတ်ချက် ထည့်မည်', 'Add note')}
          </button>
        )}

        {/* Compact Keypad (no native keyboard jump!) */}
        <div className="grid grid-cols-4 gap-1.5">
          {['7', '8', '9'].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => handleDigit(k)}
              className="min-h-[42px] rounded-xl bg-[#16243D] hover:bg-[#1E3152] active:scale-[0.98] text-base font-bold text-[#E8EFF8] tabular-nums transition-transform"
            >
              {k}
            </button>
          ))}
          <button
            type="button"
            onClick={handleBackspace}
            aria-label={tr('ဖျက်ရန်', 'Backspace')}
            className="min-h-[42px] rounded-xl bg-[#1B2C4A] hover:bg-[#233960] active:scale-[0.98] text-slate-200 flex items-center justify-center transition-transform"
          >
            <MSym name="backspace" size={18} />
          </button>

          {['4', '5', '6'].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => handleDigit(k)}
              className="min-h-[42px] rounded-xl bg-[#16243D] hover:bg-[#1E3152] active:scale-[0.98] text-base font-bold text-[#E8EFF8] tabular-nums transition-transform"
            >
              {k}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleQuickAmount(1000, true)}
            className="min-h-[42px] rounded-xl bg-[#1B2C4A] hover:bg-[#233960] text-[11px] font-semibold text-cyan-200 tabular-nums"
          >
            +1,000
          </button>

          {['1', '2', '3'].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => handleDigit(k)}
              className="min-h-[42px] rounded-xl bg-[#16243D] hover:bg-[#1E3152] active:scale-[0.98] text-base font-bold text-[#E8EFF8] tabular-nums transition-transform"
            >
              {k}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleQuickAmount(5000, true)}
            className="min-h-[42px] rounded-xl bg-[#1B2C4A] hover:bg-[#233960] text-[11px] font-semibold text-cyan-200 tabular-nums"
          >
            +5,000
          </button>

          <button
            type="button"
            onClick={() => handleDigit('000')}
            className="min-h-[42px] rounded-xl bg-[#16243D] hover:bg-[#1E3152] active:scale-[0.98] text-sm font-bold text-[#CBD5E1] tabular-nums"
          >
            000
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="min-h-[42px] rounded-xl bg-[#16243D] hover:bg-[#1E3152] active:scale-[0.98] text-base font-bold text-[#E8EFF8] tabular-nums"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => handleDigit('00')}
            className="min-h-[42px] rounded-xl bg-[#16243D] hover:bg-[#1E3152] active:scale-[0.98] text-sm font-bold text-[#CBD5E1] tabular-nums"
          >
            00
          </button>
          <button
            type="button"
            onClick={() => setAmountStr('')}
            className="min-h-[42px] rounded-xl bg-[#1B2C4A] hover:bg-[#233960] text-xs font-semibold text-rose-300"
          >
            C
          </button>
        </div>

        {error && (
          <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        {/* Dual Save Actions */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => doSave(true)}
            className="min-h-[46px] px-2 rounded-2xl bg-[#16243D] border border-cyan-400/35 text-cyan-200 text-xs font-semibold hover:bg-[#1D2F50] active:scale-[0.99] transition-all flex items-center justify-center gap-1"
          >
            <MSym name="add_circle" size={16} />
            <span className="truncate">{tr('သိမ်းပြီး နောက်တစ်ခု', 'Save & another')}</span>
          </button>
          <button
            type="button"
            onClick={() => doSave(false)}
            className="min-h-[46px] px-2 rounded-2xl bg-cyan-400 text-[#061220] text-xs font-bold hover:bg-cyan-300 active:scale-[0.99] transition-all flex items-center justify-center gap-1"
          >
            <MSym name="check" size={18} />
            <span>
              {tr('သိမ်းမည်', 'Save')}
              {amountVal > 0 ? ` · ${formatMoney(amountVal, lang)}` : ''}
            </span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
