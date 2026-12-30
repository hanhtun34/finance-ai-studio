import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CurrencyCode, Transaction, TransactionType } from '../types';
import { useFinance } from '../context/FinanceContext';
import { BottomSheet, ConfirmDialog, FieldPickerButton } from './UI';
import { CalculatorSheet } from './CalculatorSheet';
import { currentTimeStr, formatBurmeseDate, formatMoney, safeParseNumber, todayDateStr } from '../utils/format';
import {
  checkBudgetOverpay,
  type DebtAutoLinkOptions,
  findDuplicateByTransactionNo,
  findDuplicateTransaction,
  findOriginatingLinkedDebt,
  generateClientRequestId,
  getAutoDebtMode,
  getTransactionNo,
} from '../utils/financeHelpers';
import { convertToMmk, SUPPORTED_CURRENCIES } from '../utils/currency';
import { DynamicIcon, WalletIconChip } from '../utils/icons';
import { MSym } from './MSym';
import { AutoDebtLinkCard } from './AutoDebtLinkCard';
import { getText } from '../i18n/translations';
import {
  buildDuplicateDraft,
  getDefaultCategoryForType,
  getDefaultWalletForType,
  getRecentNotes,
  yangonCurrentTimeStr,
  yangonTodayDateStr,
} from '../utils/entryHelpers';
import { TemplateDraft } from './TemplatesSheet';

export interface TransactionPreset {
  type?: TransactionType;
  amount?: number;
  walletId?: string;
  toWalletId?: string;
  categoryId?: string;
  date?: string;
  time?: string;
  note?: string;
  transactionNo?: string;
  tagIds?: string[];
}

export const TransactionFormSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  editingTx?: Transaction | null;
  preset?: TransactionPreset | null;
  onOpenReceiptScan?: () => void;
  onDuplicatePrefill?: (preset: TransactionPreset) => void;
  onSaveAsTemplate?: (draft: TemplateDraft) => void;
}> = ({
  open,
  onClose,
  editingTx,
  preset,
  onOpenReceiptScan,
  onDuplicatePrefill,
  onSaveAsTemplate,
}) => {
  const {
    data,
    lang,
    walletBalances,
    budgetUsages,
    entryMemory,
    saveTransaction,
    duplicateTransactionToday,
    deleteTransaction,
    saveTag,
    remoteUpdateNotice,
  } = useFinance();

  const fmtMoney = (n: number) => formatMoney(n, lang);

  const [type, setType] = useState<TransactionType>('expense');
  const [amountRaw, setAmountRaw] = useState('');
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>('MMK');
  const [walletId, setWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(todayDateStr());
  const [time, setTime] = useState(currentTimeStr());
  const [note, setNote] = useState('');
  const [transactionNo, setTransactionNo] = useState('');
  const [copiedTxNo, setCopiedTxNo] = useState(false);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [autoLinkDebtEnabled, setAutoLinkDebtEnabled] = useState(true);
  const [debtPerson, setDebtPerson] = useState('');
  const [debtDueDate, setDebtDueDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [warningDialog, setWarningDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    pending: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };
    autoLinkDebt?: DebtAutoLinkOptions;
  } | null>(null);
  const clientRequestIdRef = useRef<string>('');
  const savingRef = useRef(false);
  const wasOpenRef = useRef(false);
  const lastEditIdRef = useRef<string | null>(null);
  const openRemoteCountRef = useRef<number>(0);
  const [remoteStaleWhileOpen, setRemoteStaleWhileOpen] = useState(false);

  // Hidden-until-tapped chooser sheets
  const [pickerOpen, setPickerOpen] = useState<null | 'type' | 'wallet' | 'toWallet' | 'category' | 'date' | 'tags'>(null);
  const [newTagName, setNewTagName] = useState('');

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      lastEditIdRef.current = null;
      setRemoteStaleWhileOpen(false);
      return;
    }
    const nextEditId = editingTx?.id || null;
    if (wasOpenRef.current && lastEditIdRef.current === nextEditId) {
      return;
    }
    wasOpenRef.current = true;
    lastEditIdRef.current = nextEditId;
    openRemoteCountRef.current = remoteUpdateNotice?.count ?? 0;
    setRemoteStaleWhileOpen(false);

    setError(null);
    setPickerOpen(null);
    setCalcOpen(false);
    setWarningDialog(null);
    savingRef.current = false;
    clientRequestIdRef.current = generateClientRequestId('txreq');
    if (editingTx) {
      setType(editingTx.type);
      const txCur: CurrencyCode = editingTx.currency || 'MMK';
      setSelectedCurrency(txCur);
      setAmountRaw(
        txCur !== 'MMK' && editingTx.originalAmount
          ? String(editingTx.originalAmount)
          : String(editingTx.amount)
      );
      setWalletId(editingTx.walletId);
      setToWalletId(editingTx.toWalletId || '');
      setCategoryId(editingTx.categoryId || '');
      setDate(editingTx.date);
      setTime(editingTx.time || currentTimeStr());
      setNote(editingTx.note || '');
      setTransactionNo(getTransactionNo(editingTx));
      setCopiedTxNo(false);
      setTagIds(editingTx.tagIds || []);
      const linkedDebt = findOriginatingLinkedDebt(data.debts, editingTx);
      setAutoLinkDebtEnabled(Boolean(linkedDebt));
      setDebtPerson(linkedDebt?.person || '');
      setDebtDueDate(linkedDebt?.dueDate || '');
    } else {
      const nextType = preset?.type || 'expense';
      setType(nextType);
      setSelectedCurrency('MMK');
      setAmountRaw(preset?.amount && preset.amount > 0 ? String(Math.round(preset.amount)) : '');
      const defaultW =
        preset?.walletId ||
        getDefaultWalletForType(data.wallets, entryMemory, nextType, 'from');
      setWalletId(defaultW);
      const otherW =
        preset?.toWalletId ||
        getDefaultWalletForType(data.wallets, entryMemory, 'transfer', 'to', defaultW);
      setToWalletId(otherW);
      setCategoryId(
        preset?.categoryId ||
          getDefaultCategoryForType(data.categories, entryMemory, nextType)
      );
      setDate(preset?.date || yangonTodayDateStr());
      setTime(preset?.time || yangonCurrentTimeStr());
      setNote(preset?.note || '');
      setTransactionNo(preset?.transactionNo || '');
      setCopiedTxNo(false);
      setTagIds(preset?.tagIds || []);
      setAutoLinkDebtEnabled(true);
      setDebtPerson('');
      setDebtDueDate('');
    }
  }, [open, editingTx, preset, data.wallets, data.categories, data.debts, entryMemory, remoteUpdateNotice?.count]);

  useEffect(() => {
    if (!open || !remoteUpdateNotice) return;
    if (remoteUpdateNotice.count > openRemoteCountRef.current) {
      setRemoteStaleWhileOpen(true);
    }
  }, [open, remoteUpdateNotice]);

  const selectedWallet = data.wallets.find((w) => w.id === walletId);
  const selectedToWallet = data.wallets.find((w) => w.id === toWalletId);
  const selectedCategory = data.categories.find((c) => c.id === categoryId);
  const debtAutoLinkKind = useMemo(
    () => getAutoDebtMode(selectedCategory, type),
    [selectedCategory, type]
  );
  const existingLinkedDebt = useMemo(() => {
    if (!editingTx) return undefined;
    return findOriginatingLinkedDebt(data.debts, editingTx);
  }, [editingTx, data.debts]);
  const existingLinkedHasPayments = Boolean(
    existingLinkedDebt &&
      ((existingLinkedDebt.payments || []).length > 0 || (Number(existingLinkedDebt.paidAmount) || 0) > 0)
  );
  const filteredCategories = useMemo(
    () => data.categories.filter((c) => c.type === (type === 'income' ? 'income' : 'expense')),
    [data.categories, type]
  );

  const noteSuggestions = useMemo(() => {
    const all = getRecentNotes(entryMemory, data.transactions, 10);
    const q = note.trim().toLowerCase();
    if (!q) return all.slice(0, 6);
    return all.filter((n) => n.toLowerCase().includes(q) && n.toLowerCase() !== q).slice(0, 5);
  }, [entryMemory, data.transactions, note]);

  const selectedTagNames = tagIds
    .map((id) => data.tags.find((t) => t.id === id)?.name)
    .filter((n): n is string => Boolean(n));

  const dupTxNoMatch = useMemo(
    () => findDuplicateByTransactionNo(transactionNo, data.transactions, editingTx?.id),
    [transactionNo, data.transactions, editingTx?.id]
  );

  const handleCopyTxNo = async () => {
    const val = transactionNo.trim();
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedTxNo(true);
      window.setTimeout(() => setCopiedTxNo(false), 1600);
    } catch {
      // Fallback for older webviews
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedTxNo(true);
      window.setTimeout(() => setCopiedTxNo(false), 1600);
    }
  };

  const typeLabel =
    type === 'income' ? getText(lang, 'income') : type === 'expense' ? getText(lang, 'expense') : getText(lang, 'transfer');
  const typeColor = type === 'income' ? '#34D399' : type === 'expense' ? '#FB7185' : '#22D3EE';

  const commitSave = (
    payload: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    autoLinkDebt?: DebtAutoLinkOptions
  ) => {
    if (savingRef.current) return;
    savingRef.current = true;
    saveTransaction(payload, autoLinkDebt ? { autoLinkDebt } : undefined);
    setWarningDialog(null);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const amount = safeParseNumber(amountRaw);
    if (amount <= 0) {
      setError(lang === 'en' ? 'Amount must be greater than 0.' : 'ပမာဏသည် ၀ ထက် ကြီးရပါမည်။');
      return;
    }
    if (!walletId) {
      setError(lang === 'en' ? 'Please select a wallet.' : 'ပိုက်ဆံအိတ် ရွေးချယ်ပေးပါ။');
      return;
    }
    if (type === 'transfer') {
      if (!toWalletId || toWalletId === walletId) {
        setError(lang === 'en' ? 'Please choose two different wallets.' : 'လွှဲပြောင်းမည့် ပိုက်ဆံအိတ် မတူညီအောင် ရွေးချယ်ပါ။');
        return;
      }
    } else if (!categoryId) {
      setError(lang === 'en' ? 'Please select a category.' : 'အမျိုးအစား ရွေးချယ်ပေးပါ။');
      return;
    }

    const converted = convertToMmk(amount, selectedCurrency, data.settings.fxRates);
    const payload: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string } = {
      id: editingTx?.id,
      type,
      amount: converted.amountMmk,
      currency: converted.currency !== 'MMK' ? converted.currency : undefined,
      originalAmount: converted.currency !== 'MMK' ? converted.originalAmount : undefined,
      fxRateToMmk: converted.currency !== 'MMK' ? converted.rateUsed : undefined,
      walletId,
      toWalletId: type === 'transfer' ? toWalletId : undefined,
      categoryId: type !== 'transfer' ? categoryId : undefined,
      date: date || todayDateStr(),
      time: time || currentTimeStr(),
      note: note.trim(),
      transactionNo: transactionNo.trim() || undefined,
      txNo: transactionNo.trim() || undefined,
      tagIds,
      clientRequestId: editingTx?.id ? undefined : clientRequestIdRef.current || generateClientRequestId('txreq'),
    };

    const warnings: string[] = [];
    const dup = findDuplicateTransaction(
      data.transactions,
      {
        type: payload.type,
        amount: payload.amount,
        walletId: payload.walletId,
        toWalletId: payload.toWalletId,
        categoryId: payload.categoryId,
        date: payload.date,
        note: payload.note,
      },
      editingTx?.id
    );
    if (dup) {
      warnings.push(
        lang === 'en'
          ? `A similar ${type} (${fmtMoney(dup.amount)}) already exists on ${dup.date}.`
          : `${dup.date} တွင် တူညီသော ${typeLabel} (${fmtMoney(dup.amount)}) ရှိပြီးသား ဖြစ်နေပါသည်။`
      );
    }

    if (payload.type === 'expense' && payload.categoryId) {
      const prevSameCat =
        editingTx && editingTx.type === 'expense' && editingTx.categoryId === payload.categoryId
          ? editingTx.amount
          : 0;
      const budgetCheck = checkBudgetOverpay(
        budgetUsages,
        payload.categoryId,
        payload.amount,
        prevSameCat
      );
      if (budgetCheck.willOverspend) {
        const catName = selectedCategory?.name || '';
        warnings.push(
          lang === 'en'
            ? `This exceeds your ${catName} budget by ${fmtMoney(budgetCheck.overBy)}.`
            : `ဤအသုံးစရိတ်သည် ${catName} ဘတ်ဂျက်ထက် ${fmtMoney(budgetCheck.overBy)} ကျော်လွန်သွားပါမည်။`
        );
      }
    }

    const autoLinkDebt: DebtAutoLinkOptions | undefined =
      debtAutoLinkKind || existingLinkedDebt
        ? {
            enabled: Boolean(debtAutoLinkKind && autoLinkDebtEnabled),
            person: debtPerson.trim(),
            dueDate: debtDueDate.trim(),
          }
        : undefined;

    if (warnings.length > 0) {
      setWarningDialog({
        title: dup ? getText(lang, 'dupWarningTitle') : getText(lang, 'overpayWarningTitle'),
        message: warnings.join('\n\n'),
        confirmLabel: getText(lang, 'saveAnyway'),
        pending: payload,
        autoLinkDebt,
      });
      return;
    }

    commitSave(payload, autoLinkDebt);
  };

  const handleQuickAddTag = () => {
    const trimmed = newTagName.trim();
    if (!trimmed) return;
    const existing = data.tags.find((t) => t.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      if (!tagIds.includes(existing.id)) setTagIds((prev) => [...prev, existing.id]);
    } else {
      const created = saveTag({ name: trimmed, color: '#22D3EE' });
      setTagIds((prev) => [...prev, created.id]);
    }
    setNewTagName('');
  };

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        title={
          editingTx
            ? lang === 'en' ? 'Edit Transaction' : 'မှတ်တမ်း ပြင်ဆင်ရန်'
            : lang === 'en' ? 'New Transaction' : 'မှတ်တမ်းအသစ် ထည့်ရန်'
        }
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {remoteStaleWhileOpen && (
            <div className="rounded-2xl bg-amber-500/14 border border-amber-400/40 px-3 py-2.5 flex items-start gap-2 text-xs text-amber-100" role="status">
              <MSym name="sync" size={16} className="text-amber-300 shrink-0 mt-0.5" />
              <div className="min-w-0 leading-snug">
                {getText(lang, 'syncEditFormStale')}
              </div>
            </div>
          )}

          {!editingTx && onOpenReceiptScan && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenReceiptScan();
              }}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-2xl bg-cyan-400/10 border border-cyan-400/25 text-cyan-300 text-xs font-semibold hover:bg-cyan-400/15 transition-colors"
            >
              <MSym name="document_scanner" size={18} />
              {lang === 'en' ? 'Scan receipt image to fill' : 'ပြေစာဓာတ်ပုံ စကန်ဖတ်ပြီး ထည့်မည်'}
            </button>
          )}

          {/* Amount input with currency picker & tap-to-open Calculator keypad */}
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-3 focus-within:border-cyan-400/60 transition-colors space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs text-[#9BB0C9]">
                {selectedCurrency === 'MMK'
                  ? lang === 'en' ? 'Amount (Ks) *' : 'ပမာဏ (ကျပ်) *'
                  : lang === 'en' ? `Amount (${selectedCurrency}) *` : `ပမာဏ (${selectedCurrency}) *`}
              </label>
              <div className="flex items-center gap-1 flex-wrap">
                {SUPPORTED_CURRENCIES.map((cur) => {
                  const active = selectedCurrency === cur;
                  return (
                    <button
                      key={cur}
                      type="button"
                      onClick={() => setSelectedCurrency(cur)}
                      className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-cyan-400 text-[#061220] border-cyan-400'
                          : 'bg-[#0F1A2E] text-[#CBD5E1] border-slate-400/15 hover:border-cyan-400/40'
                      }`}
                    >
                      {cur}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                value={amountRaw}
                onChange={(e) => {
                  setAmountRaw(e.target.value);
                  setError(null);
                }}
                placeholder="0"
                aria-label={lang === 'en' ? `Amount in ${selectedCurrency}` : `ပမာဏ (${selectedCurrency})`}
                className="flex-1 min-w-0 bg-transparent text-2xl font-bold text-[#E8EFF8] tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-lg placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setCalcOpen(true)}
                aria-label={getText(lang, 'calculatorTitle')}
                className="h-11 w-11 rounded-xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center hover:bg-cyan-400/25 shrink-0"
              >
                <MSym name="calculate" size={20} />
              </button>
            </div>
            {selectedCurrency !== 'MMK' && (() => {
              const rawAmt = safeParseNumber(amountRaw);
              const conv = convertToMmk(rawAmt, selectedCurrency, data.settings.fxRates);
              return (
                <div className="text-xs text-cyan-300 tabular-nums pt-0.5">
                  {rawAmt > 0
                    ? `≈ ${fmtMoney(conv.amountMmk)} (1 ${selectedCurrency} = ${conv.rateUsed} ${lang === 'en' ? 'Ks' : 'ကျပ်'})`
                    : `1 ${selectedCurrency} = ${conv.rateUsed} ${lang === 'en' ? 'Ks' : 'ကျပ်'}`}
                </div>
              );
            })()}
          </div>

          {/* All pickers hidden until tapped */}
          <FieldPickerButton
            label={lang === 'en' ? 'Type' : 'အမျိုးအစားပုံစံ'}
            valueText={typeLabel}
            accentColor={typeColor}
            icon={<MSym name={type === 'income' ? 'south_west' : type === 'expense' ? 'north_east' : 'swap_horiz'} size={20} />}
            onClick={() => setPickerOpen('type')}
          />

          <FieldPickerButton
            label={
              type === 'transfer'
                ? lang === 'en' ? 'From Wallet *' : 'လွှဲထုတ်မည့် ပိုက်ဆံအိတ် *'
                : lang === 'en' ? 'Wallet *' : 'ပိုက်ဆံအိတ် *'
            }
            valueText={selectedWallet ? `${selectedWallet.name} (${fmtMoney(walletBalances[selectedWallet.id] ?? 0)})` : ''}
            accentColor={selectedWallet?.color}
            rawIcon
            icon={<WalletIconChip wallet={selectedWallet} sizeClass="h-10 w-10" roundedClass="rounded-2xl" iconSize={22} filled />}
            onClick={() => setPickerOpen('wallet')}
          />

          {type === 'transfer' ? (
            <div className="space-y-1.5">
              <FieldPickerButton
                label={lang === 'en' ? 'To Wallet *' : 'လက်ခံမည့် ပိုက်ဆံအိတ် *'}
                valueText={selectedToWallet ? `${selectedToWallet.name} (${fmtMoney(walletBalances[selectedToWallet.id] ?? 0)})` : ''}
                accentColor={selectedToWallet?.color}
                rawIcon
                icon={<WalletIconChip wallet={selectedToWallet} sizeClass="h-10 w-10" roundedClass="rounded-2xl" iconSize={22} filled />}
                onClick={() => setPickerOpen('toWallet')}
              />
              {walletId && toWalletId && walletId === toWalletId && (
                <p role="alert" className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2">
                  {lang === 'en'
                    ? 'Source and destination wallets cannot be the same.'
                    : 'လွှဲထုတ်မည့် အကောင့်နှင့် လက်ခံမည့် အကောင့် တူညီ၍ မရပါ။'}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <FieldPickerButton
                label={lang === 'en' ? 'Category *' : 'အသုံးစရိတ် / ဝင်ငွေ အမျိုးအစား *'}
                valueText={selectedCategory?.name || ''}
                accentColor={selectedCategory?.color}
                icon={<DynamicIcon name={selectedCategory?.icon || 'layers'} size={22} filled />}
                onClick={() => setPickerOpen('category')}
              />

              {/* Auto-link lending/borrowing inline card */}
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
                  idPrefix="tx"
                  hasExistingPayments={existingLinkedHasPayments}
                />
              )}
            </div>
          )}

          <FieldPickerButton
            label={lang === 'en' ? 'Date & Time *' : 'ရက်စွဲနှင့် အချိန် *'}
            valueText={`${lang === 'en' ? date : formatBurmeseDate(date)} · ${time}`}
            icon={<MSym name="calendar_today" size={19} className="text-cyan-300" />}
            onClick={() => setPickerOpen('date')}
          />

          {/* Optional Transaction No. card right below Date & Time */}
          <div className="space-y-1.5">
            <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 pl-4 pr-2 py-2.5 focus-within:border-cyan-400/60 transition-colors flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="tx-form-transaction-no"
                  className="block text-xs text-[#9BB0C9] mb-1"
                >
                  {lang === 'en' ? 'Transaction No. (Optional)' : 'Transaction No. (ရွေးချယ်နိုင်သည်)'}
                </label>
                <input
                  id="tx-form-transaction-no"
                  type="text"
                  value={transactionNo}
                  onChange={(e) => {
                    setTransactionNo(e.target.value);
                    setCopiedTxNo(false);
                  }}
                  placeholder={lang === 'en' ? 'e.g., 01004379030348812033' : 'ဥပမာ: 01004379030348812033'}
                  maxLength={80}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-w-0 bg-transparent text-sm font-mono tabular-nums text-[#E8EFF8] focus:outline-none placeholder:text-slate-500"
                />
              </div>
              {transactionNo.trim().length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyTxNo}
                  aria-label={copiedTxNo ? (lang === 'en' ? 'Copied' : 'ကူးပြီးပါပြီ') : (lang === 'en' ? 'Copy Transaction No.' : 'Transaction No. ကူးမည်')}
                  title={copiedTxNo ? (lang === 'en' ? 'Copied' : 'ကူးပြီးပါပြီ') : (lang === 'en' ? 'Copy' : 'ကူးမည်')}
                  className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors shrink-0 border ${
                    copiedTxNo
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                      : 'bg-[#0F1A2E] border-slate-400/20 text-cyan-300 hover:bg-cyan-400/15 hover:border-cyan-400/40'
                  }`}
                >
                  <MSym name={copiedTxNo ? 'check' : 'content_copy'} size={18} />
                </button>
              )}
            </div>
            {dupTxNoMatch && (
              <div
                role="alert"
                className="rounded-xl bg-amber-500/15 border border-amber-400/45 px-3 py-2 flex items-start gap-2 text-xs text-amber-100"
              >
                <MSym name="warning" size={16} filled className="text-amber-300 shrink-0 mt-0.5" />
                <div className="min-w-0 break-words leading-relaxed">
                  <div className="font-semibold">
                    {lang === 'en'
                      ? '⚠ This Transaction No. is already recorded'
                      : '⚠ ဒီ Transaction No. ကို စာရင်းသွင်းပြီးသား ဖြစ်နေပါသည်'}
                  </div>
                  <div className="text-xs text-amber-200/85 tabular-nums mt-0.5">
                    {dupTxNoMatch.date} · {fmtMoney(dupTxNoMatch.amount)}
                  </div>
                </div>
              </div>
            )}
          </div>

          <FieldPickerButton
            label={lang === 'en' ? 'Tags (Optional)' : 'Tag များ (ရွေးချယ်နိုင်သည်)'}
            valueText={selectedTagNames.join(', ')}
            placeholder={lang === 'en' ? 'Tap to select tags' : 'Tag ရွေးချယ်ရန် နှိပ်ပါ'}
            icon={<MSym name="label" size={19} className="text-slate-300" />}
            onClick={() => setPickerOpen('tags')}
          />

          {/* Note input with recent-note autocomplete chips */}
          <div className="space-y-1.5">
            <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-3 focus-within:border-cyan-400/60 transition-colors">
              <label className="block text-[11px] text-[#9BB0C9] mb-1">
                {lang === 'en' ? 'Note' : 'မှတ်ချက်'}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={lang === 'en' ? 'e.g., Lunch, Taxi...' : 'ဥပမာ - နေ့လည်စာ၊ ကားခ...'}
                aria-label={lang === 'en' ? 'Note' : 'မှတ်ချက်'}
                maxLength={160}
                className="w-full bg-transparent text-sm text-[#E8EFF8] focus:outline-none placeholder:text-slate-600"
              />
            </div>
            {noteSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                {noteSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setNote(s)}
                    className="min-h-[28px] px-2.5 rounded-full bg-[#111E34] border border-slate-400/15 text-[11px] text-[#CBD5E1] hover:border-cyan-400/40 whitespace-nowrap shrink-0"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {editingTx && (onDuplicatePrefill || onSaveAsTemplate) && (
            <div className="grid grid-cols-3 gap-1.5 pt-0.5">
              {onDuplicatePrefill && (
                <button
                  type="button"
                  onClick={() => {
                    const draft = buildDuplicateDraft(editingTx);
                    onClose();
                    onDuplicatePrefill(draft);
                  }}
                  className="min-h-[38px] px-1.5 rounded-xl bg-[#16243D] border border-slate-400/15 text-cyan-200 text-[11px] font-semibold flex items-center justify-center gap-1 hover:border-cyan-400/40"
                >
                  <MSym name="content_copy" size={14} />
                  <span className="truncate">{lang === 'en' ? 'Duplicate' : 'မိတ္တူကူး'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  duplicateTransactionToday(editingTx.id);
                  onClose();
                }}
                className="min-h-[38px] px-1.5 rounded-xl bg-[#16243D] border border-slate-400/15 text-emerald-300 text-[11px] font-semibold flex items-center justify-center gap-1 hover:border-emerald-400/40"
              >
                <MSym name="today" size={14} />
                <span className="truncate">{lang === 'en' ? 'Copy today' : 'ဒီနေ့ကူး'}</span>
              </button>
              {onSaveAsTemplate && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSaveAsTemplate({
                      name: editingTx.note || selectedCategory?.name || '',
                      type: editingTx.type,
                      amount: editingTx.amount,
                      walletId: editingTx.walletId,
                      toWalletId: editingTx.toWalletId,
                      categoryId: editingTx.categoryId,
                      note: editingTx.note,
                    });
                  }}
                  className="min-h-[38px] px-1.5 rounded-xl bg-[#16243D] border border-slate-400/15 text-amber-200 text-[11px] font-semibold flex items-center justify-center gap-1 hover:border-amber-400/40"
                >
                  <MSym name="bookmark_add" size={15} />
                  <span className="truncate">{lang === 'en' ? 'Template' : 'Template'}</span>
                </button>
              )}
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-2">
            {editingTx && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label={getText(lang, 'delete')}
                className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 transition-colors shrink-0"
              >
                <MSym name="delete" size={20} />
              </button>
            )}
            <button
              type="submit"
              disabled={type === 'transfer' && Boolean(walletId && toWalletId && walletId === toWalletId)}
              className="flex-1 min-h-[48px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300 active:scale-[0.99] transition-all disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {getText(lang, 'save')}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Type Picker Sheet */}
      <BottomSheet open={pickerOpen === 'type'} onClose={() => setPickerOpen(null)} title={lang === 'en' ? 'Select Type' : 'အမျိုးအစားပုံစံ ရွေးပါ'}>
        <div className="space-y-2">
          {(
            [
              { val: 'expense', title: getText(lang, 'expense'), desc: lang === 'en' ? 'Money out from wallet' : 'ပိုက်ဆံအိတ်မှ ထွက်ငွေ', color: '#FB7185', icon: 'north_east' },
              { val: 'income', title: getText(lang, 'income'), desc: lang === 'en' ? 'Money into wallet' : 'ပိုက်ဆံအိတ်သို့ ဝင်ငွေ', color: '#34D399', icon: 'south_west' },
              { val: 'transfer', title: getText(lang, 'transfer'), desc: lang === 'en' ? 'Excluded from income/expense totals' : 'ဝင်ငွေ/အသုံးစရိတ်တွင် မထည့်သွင်းပါ', color: '#22D3EE', icon: 'swap_horiz' },
            ] as const
          ).map((item) => {
            const isSelected = type === item.val;
            return (
              <button
                key={item.val}
                type="button"
                onClick={() => {
                  setType(item.val);
                  if (item.val !== 'transfer') {
                    const pool = data.categories.filter((c) => c.type === item.val);
                    if (!pool.some((c) => c.id === categoryId)) {
                      setCategoryId(pool[0]?.id || '');
                    }
                  }
                  setPickerOpen(null);
                }}
                className={`m3-state-layer w-full min-h-[60px] flex items-center justify-between gap-3 p-3.5 rounded-2xl transition-colors text-left ${
                  isSelected
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                    : 'bg-[#16243D] hover:bg-[#1D2E4D]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${item.color}24`, color: item.color }}>
                    <MSym name={item.icon} size={22} filled={isSelected} />
                  </div>
                  <div className="min-w-0">
                    <div className={`text-sm ${isSelected ? 'font-semibold' : 'font-medium'} text-[#E8EFF8]`}>{item.title}</div>
                    <div className="text-xs text-[#9BB0C9]">{item.desc}</div>
                  </div>
                </div>
                {isSelected && <MSym name="check_circle" size={20} filled className="text-cyan-300 shrink-0" />}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Wallet Picker Sheet */}
      <BottomSheet
        open={pickerOpen === 'wallet' || pickerOpen === 'toWallet'}
        onClose={() => setPickerOpen(null)}
        title={pickerOpen === 'toWallet' ? (lang === 'en' ? 'Select Destination Wallet' : 'လက်ခံမည့် ပိုက်ဆံအိတ် ရွေးပါ') : (lang === 'en' ? 'Select Wallet' : 'ပိုက်ဆံအိတ် ရွေးပါ')}
      >
        <div className="space-y-2">
          {data.wallets.map((w) => {
            const isSelected = pickerOpen === 'toWallet' ? toWalletId === w.id : walletId === w.id;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  if (pickerOpen === 'toWallet') setToWalletId(w.id);
                  else setWalletId(w.id);
                  setPickerOpen(null);
                }}
                className={`m3-state-layer w-full min-h-[58px] flex items-center justify-between gap-3 p-3.5 rounded-2xl transition-colors text-left ${
                  isSelected
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                    : 'bg-[#16243D] hover:bg-[#1D2E4D]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <WalletIconChip wallet={w} sizeClass="h-10 w-10" roundedClass="rounded-2xl" iconSize={22} filled />
                  <div className="min-w-0">
                    <div className={`text-sm ${isSelected ? 'font-semibold' : 'font-medium'} text-[#E8EFF8] truncate`}>{w.name}</div>
                    <div className="text-xs text-[#9BB0C9] tabular-nums">{fmtMoney(walletBalances[w.id] ?? 0)}</div>
                  </div>
                </div>
                {isSelected && <MSym name="check_circle" size={20} filled className="text-cyan-300 shrink-0" />}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Category Picker Sheet */}
      <BottomSheet open={pickerOpen === 'category'} onClose={() => setPickerOpen(null)} title={lang === 'en' ? 'Select Category' : 'အမျိုးအစား ရွေးပါ'}>
        <div className="grid grid-cols-2 gap-2.5">
          {filteredCategories.map((c) => {
            const isSelected = categoryId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCategoryId(c.id);
                  setPickerOpen(null);
                }}
                className={`m3-state-layer min-h-[58px] flex items-center gap-2.5 p-3 rounded-2xl transition-colors text-left ${
                  isSelected
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                    : 'bg-[#16243D] hover:bg-[#1D2E4D]'
                }`}
              >
                <div className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${c.color}24`, color: c.color }}>
                  <DynamicIcon name={c.icon} size={20} filled={isSelected} />
                </div>
                <span className={`text-xs ${isSelected ? 'font-semibold' : 'font-medium'} text-[#E8EFF8] leading-snug break-words min-w-0 flex-1`}>
                  {c.name}
                </span>
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Date & Time Picker Sheet */}
      <BottomSheet open={pickerOpen === 'date'} onClose={() => setPickerOpen(null)} title={lang === 'en' ? 'Select Date & Time' : 'ရက်စွဲနှင့် အချိန် ရွေးပါ'}>
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: lang === 'en' ? 'Today' : 'ယနေ့', offset: 0 },
              { label: lang === 'en' ? 'Yesterday' : 'မနေ့က', offset: -1 },
              { label: lang === 'en' ? '2 days ago' : 'တစ်နေ့က', offset: -2 },
            ].map((q) => {
              const d = new Date();
              d.setDate(d.getDate() + q.offset);
              const val = d.toISOString().slice(0, 10);
              return (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => setDate(val)}
                  className={`min-h-[40px] rounded-xl text-xs font-medium border transition-colors ${
                    date === val ? 'bg-cyan-400 text-[#061220] border-cyan-400' : 'bg-[#16243D] text-[#CBD5E1] border-slate-400/15 hover:bg-[#1D2E4D]'
                  }`}
                >
                  {q.label}
                </button>
              );
            })}
          </div>
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs text-[#9BB0C9] flex items-center gap-1.5 mb-1.5">
                <MSym name="calendar_today" size={15} /> {lang === 'en' ? 'Date' : 'ရက်စွဲ'}
              </span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[46px] rounded-2xl bg-[#16243D] border border-slate-400/20 px-4 text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block">
              <span className="text-xs text-[#9BB0C9] flex items-center gap-1.5 mb-1.5">
                <MSym name="schedule" size={15} /> {lang === 'en' ? 'Time' : 'အချိန်'}
              </span>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[46px] rounded-2xl bg-[#16243D] border border-slate-400/20 px-4 text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => setPickerOpen(null)}
            className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-semibold hover:bg-cyan-300"
          >
            {getText(lang, 'confirm')}
          </button>
        </div>
      </BottomSheet>

      {/* Tags Multi-Select Picker Sheet */}
      <BottomSheet open={pickerOpen === 'tags'} onClose={() => setPickerOpen(null)} title={lang === 'en' ? 'Select Tags' : 'Tag များ ရွေးပါ'}>
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              placeholder={lang === 'en' ? 'New tag name...' : 'Tag အသစ်အမည်...'}
              className="flex-1 min-w-0 min-h-[44px] rounded-2xl bg-[#16243D] border border-slate-400/20 px-3.5 text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={handleQuickAddTag}
              className="min-h-[44px] px-4 rounded-2xl bg-cyan-400/15 text-cyan-300 text-xs font-semibold flex items-center gap-1 hover:bg-cyan-400/25 shrink-0"
            >
              <MSym name="add" size={16} /> {getText(lang, 'add')}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.tags.map((tag) => {
              const active = tagIds.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() =>
                    setTagIds((prev) =>
                      prev.includes(tag.id) ? prev.filter((id) => id !== tag.id) : [...prev, tag.id]
                    )
                  }
                  className={`min-h-[40px] px-3.5 rounded-2xl text-xs font-medium border flex items-center gap-1.5 transition-colors ${
                    active ? 'bg-cyan-400/20 text-cyan-200 border-cyan-400/50' : 'bg-[#16243D] text-[#CBD5E1] border-slate-400/15 hover:bg-[#1D2E4D]'
                  }`}
                >
                  {active && <MSym name="check" size={15} />}
                  {tag.name}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setPickerOpen(null)}
            className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-semibold hover:bg-cyan-300"
          >
            {getText(lang, 'confirm')}
          </button>
        </div>
      </BottomSheet>

      <ConfirmDialog
        open={confirmDelete}
        title={lang === 'en' ? 'Delete Transaction' : 'မှတ်တမ်း ဖျက်ရန်'}
        message={
          existingLinkedDebt
            ? existingLinkedHasPayments
              ? lang === 'en'
                ? `Delete this transaction? The linked Debt (${existingLinkedDebt.person}) has repayment history, so it will only be unlinked and kept.`
                : `ဤမှတ်တမ်းကို ဖျက်လိုက်ပါမည်။ ချိတ်ဆက်ထားသော အကြွေး (${existingLinkedDebt.person}) တွင် ပြန်ဆပ်မှုမှတ်တမ်းရှိသဖြင့် ချိတ်ဆက်မှုသာ ဖြုတ်ပေးပါမည်။`
              : lang === 'en'
              ? `Delete this transaction and its linked Debt entry (${existingLinkedDebt.person})?`
              : `ဤမှတ်တမ်းနှင့် ချိတ်ဆက်ထားသော အကြွေးစာရင်း (${existingLinkedDebt.person}) ကိုပါ အတူဖျက်လိုက်ပါမည်။`
            : lang === 'en'
            ? 'Delete this transaction? You can undo from the snackbar or History.'
            : 'ဤမှတ်တမ်းကို ဖျက်လိုက်ပါမည်။ ပြန်ယူမည် (Undo) ဖြင့် ပြန်ယူနိုင်ပါသည်။'
        }
        onConfirm={() => {
          if (editingTx) {
            deleteTransaction(editingTx.id);
            onClose();
          }
        }}
        onCancel={() => setConfirmDelete(false)}
      />

      <ConfirmDialog
        open={Boolean(warningDialog)}
        title={warningDialog?.title || ''}
        message={warningDialog?.message || ''}
        confirmLabel={warningDialog?.confirmLabel || getText(lang, 'confirm')}
        onConfirm={() => {
          if (warningDialog) commitSave(warningDialog.pending, warningDialog.autoLinkDebt);
        }}
        onCancel={() => setWarningDialog(null)}
      />

      <CalculatorSheet
        open={calcOpen}
        initialValue={amountRaw}
        currency={lang === 'en' ? 'Ks' : 'ကျပ်'}
        lang={lang}
        onApply={(val) => {
          setAmountRaw(val);
          setError(null);
          setCalcOpen(false);
        }}
        onClose={() => setCalcOpen(false)}
      />
    </>
  );
};
