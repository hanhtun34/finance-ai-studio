import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TransactionType } from '../types';
import { useFinance } from '../context/FinanceContext';
import { BottomSheet } from './UI';
import { MSym } from './MSym';
import { formatMoney, generateId, safeParseNumber } from '../utils/format';
import { generateClientRequestId } from '../utils/financeHelpers';
import {
  computeEntryTotals,
  getDefaultCategoryForType,
  getDefaultWalletForType,
  parseBulkLines,
  yangonCurrentTimeStr,
  yangonTodayDateStr,
} from '../utils/entryHelpers';

interface BulkRowState {
  rowId: string;
  type: TransactionType;
  amountRaw: string;
  categoryId: string;
  walletId: string;
  toWalletId: string;
  note: string;
  date: string;
}

export const BulkAddSheet: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const { data, lang, entryMemory, saveTransactionsBulk } = useFinance();
  const tr = (my: string, en: string) => (lang === 'en' ? en : my);

  const makeEmptyRow = (type: TransactionType = 'expense'): BulkRowState => {
    const walletId = getDefaultWalletForType(data.wallets, entryMemory, type, 'from');
    return {
      rowId: generateId('brow'),
      type,
      amountRaw: '',
      categoryId: type === 'transfer' ? '' : getDefaultCategoryForType(data.categories, entryMemory, type),
      walletId,
      toWalletId:
        type === 'transfer'
          ? getDefaultWalletForType(data.wallets, entryMemory, 'transfer', 'to', walletId)
          : '',
      note: '',
      date: yangonTodayDateStr(),
    };
  };

  const [rows, setRows] = useState<BulkRowState[]>([]);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [submittedAttempt, setSubmittedAttempt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    savingRef.current = false;
    setSubmittedAttempt(false);
    setError(null);
    setPasteOpen(false);
    setPasteText('');
    setRows([makeEmptyRow('expense'), makeEmptyRow('expense'), makeEmptyRow('expense')]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const parsedPreview = useMemo(() => {
    if (!pasteOpen || !pasteText.trim()) return [];
    return parseBulkLines(pasteText, data.categories, data.wallets, entryMemory, yangonTodayDateStr());
  }, [pasteOpen, pasteText, data.categories, data.wallets, entryMemory]);

  const rowChecks = useMemo(() => {
    return rows.map((r) => {
      const amt = Math.round(safeParseNumber(r.amountRaw));
      const isEmpty = !r.amountRaw.trim() && !r.note.trim();
      const missingAmount = !isEmpty && amt <= 0;
      const missingWallet = !isEmpty && !r.walletId;
      const badTransfer =
        !isEmpty && r.type === 'transfer' && (!r.toWalletId || r.toWalletId === r.walletId);
      const missingCategory = !isEmpty && r.type !== 'transfer' && !r.categoryId;
      const valid = !isEmpty && !missingAmount && !missingWallet && !badTransfer && !missingCategory;
      return { amt, isEmpty, valid, incomplete: !isEmpty && !valid };
    });
  }, [rows]);

  const totals = useMemo(() => {
    return computeEntryTotals(
      rows
        .map((r, i) => ({ type: r.type, amount: rowChecks[i]?.valid ? rowChecks[i].amt : 0 }))
    );
  }, [rows, rowChecks]);

  const updateRow = (rowId: string, patch: Partial<BulkRowState>) => {
    setError(null);
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r;
        const next = { ...r, ...patch };
        if (patch.type && patch.type !== r.type) {
          if (patch.type === 'transfer') {
            next.categoryId = '';
            next.toWalletId = getDefaultWalletForType(
              data.wallets,
              entryMemory,
              'transfer',
              'to',
              next.walletId
            );
          } else {
            next.toWalletId = '';
            next.categoryId = getDefaultCategoryForType(
              data.categories,
              entryMemory,
              patch.type
            );
          }
        }
        return next;
      })
    );
  };

  const cloneRow = (row: BulkRowState) => {
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.rowId === row.rowId);
      const copy = { ...row, rowId: generateId('brow') };
      if (idx < 0) return [...prev, copy];
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const removeRow = (rowId: string) => {
    setRows((prev) => (prev.length <= 1 ? [makeEmptyRow()] : prev.filter((r) => r.rowId !== rowId)));
  };

  const handleAppendParsed = () => {
    const validParsed = parsedPreview.filter((p) => p.amount > 0);
    if (validParsed.length === 0) return;
    const appended: BulkRowState[] = validParsed.map((p) => ({
      rowId: generateId('brow'),
      type: p.type,
      amountRaw: String(p.amount),
      categoryId: p.categoryId || '',
      walletId: p.walletId,
      toWalletId: p.toWalletId || '',
      note: p.note,
      date: p.date,
    }));
    setRows((prev) => {
      const nonEmpty = prev.filter((r) => r.amountRaw.trim() || r.note.trim());
      return [...nonEmpty, ...appended];
    });
    setPasteText('');
    setPasteOpen(false);
    setError(null);
  };

  const handleSaveAll = () => {
    if (savingRef.current) return;
    setSubmittedAttempt(true);
    const hasIncomplete = rowChecks.some((c) => c.incomplete);
    if (hasIncomplete) {
      setError(
        tr(
          'မပြည့်စုံသေးသော အတန်းများကို ပြင်ဆင်ပေးပါ (သို့) ဖျက်ပေးပါ။',
          'Please complete or remove highlighted rows before saving.'
        )
      );
      return;
    }

    const timeNow = yangonCurrentTimeStr();
    const payload = rows
      .map((r, i) => ({ r, c: rowChecks[i] }))
      .filter(({ c }) => c.valid)
      .map(({ r, c }) => ({
        type: r.type,
        amount: c.amt,
        walletId: r.walletId,
        toWalletId: r.type === 'transfer' ? r.toWalletId : undefined,
        categoryId: r.type !== 'transfer' ? r.categoryId : undefined,
        date: r.date || yangonTodayDateStr(),
        time: timeNow,
        note: r.note.trim(),
        tagIds: [],
        clientRequestId: generateClientRequestId('btx'),
      }));

    if (payload.length === 0) {
      setError(tr('အနည်းဆုံး မှတ်တမ်း ၁ ခု ဖြည့်ပေးပါ။', 'Enter at least 1 valid row.'));
      return;
    }

    savingRef.current = true;
    saveTransactionsBulk(payload);
    onClose();
    window.setTimeout(() => {
      savingRef.current = false;
    }, 150);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={tr('စုပြုံထည့်သွင်းရန် (Bulk Add)', 'Bulk Add Transactions')}
    >
      <div className="space-y-3">
        {/* Running Totals Strip (never -0) */}
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#111E34] border border-slate-400/12 p-2.5 text-center">
          <div>
            <div className="text-[10px] text-[#9BB0C9]">{tr('ငွေဝင်', 'Income')}</div>
            <div className="text-xs font-bold text-emerald-400 tabular-nums truncate">
              {totals.income > 0 ? `+${formatMoney(totals.income, lang)}` : formatMoney(0, lang)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#9BB0C9]">{tr('ငွေထွက်', 'Expense')}</div>
            <div className="text-xs font-bold text-rose-400 tabular-nums truncate">
              {totals.expense > 0 ? `-${formatMoney(totals.expense, lang)}` : formatMoney(0, lang)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#9BB0C9]">{tr('ငွေလွှဲ', 'Transfer')}</div>
            <div className="text-xs font-bold text-cyan-300 tabular-nums truncate">
              {formatMoney(totals.transfer, lang)}
            </div>
          </div>
        </div>

        {/* Collapsible Paste Importer */}
        <div className="rounded-2xl bg-[#111E34] border border-slate-400/12 overflow-hidden">
          <button
            type="button"
            onClick={() => setPasteOpen((p) => !p)}
            className="w-full min-h-[40px] px-3.5 flex items-center justify-between text-xs font-semibold text-cyan-200 hover:bg-[#16243D]"
          >
            <span className="flex items-center gap-1.5">
              <MSym name="content_paste" size={16} />
              {tr('စာသားကူးထည့် (Paste import)', 'Paste lines to import')}
            </span>
            <MSym name={pasteOpen ? 'expand_less' : 'expand_more'} size={18} />
          </button>
          {pasteOpen && (
            <div className="p-3 pt-1 space-y-2 border-t border-slate-400/10">
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={tr(
                  'တစ်ကြောင်း ၁ ခု ထည့်ပါ:\n5000 နေ့လယ်စာ kpay\n3500 ကားခ\n+500000 လစာ bank',
                  'One per line:\n5000 lunch kpay\n3500 grab\n+500000 salary bank'
                )}
                className="w-full rounded-xl bg-[#0B1526] border border-slate-400/18 p-2.5 text-xs text-[#E8EFF8] placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
              />
              {parsedPreview.length > 0 && (
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {parsedPreview.map((p, idx) => {
                    const cat = p.categoryId ? data.categories.find((c) => c.id === p.categoryId) : undefined;
                    const w = data.wallets.find((x) => x.id === p.walletId);
                    return (
                      <div
                        key={idx}
                        className={`text-[11px] px-2.5 py-1 rounded-lg flex items-center justify-between gap-2 ${
                          p.valid ? 'bg-emerald-500/10 text-emerald-100' : 'bg-rose-500/10 text-rose-200'
                        }`}
                      >
                        <span className="truncate">
                          {p.type === 'income' ? '+' : p.type === 'expense' ? '-' : '⇄'}{' '}
                          {p.amount.toLocaleString()} · {p.note || cat?.name || p.raw}
                        </span>
                        <span className="text-[10px] opacity-80 shrink-0">{w?.name}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                onClick={handleAppendParsed}
                disabled={parsedPreview.filter((p) => p.amount > 0).length === 0}
                className="w-full min-h-[38px] rounded-xl bg-cyan-400/20 border border-cyan-400/35 text-cyan-200 text-xs font-semibold disabled:opacity-40"
              >
                {tr(
                  `အတန်း ${parsedPreview.filter((p) => p.amount > 0).length} ခု ထပ်ထည့်မည်`,
                  `Append ${parsedPreview.filter((p) => p.amount > 0).length} rows`
                )}
              </button>
            </div>
          )}
        </div>

        {/* Rows List */}
        <div className="space-y-2.5">
          {rows.map((row, idx) => {
            const check = rowChecks[idx];
            const catPool = data.categories.filter((c) => c.type === (row.type === 'income' ? 'income' : 'expense'));
            return (
              <div
                key={row.rowId}
                className={`rounded-2xl p-2.5 space-y-2 border ${
                  submittedAttempt && check?.incomplete
                    ? 'bg-rose-500/8 border-rose-400/55'
                    : 'bg-[#111E34] border-slate-400/12'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-[10.5px] text-[#9BB0C9] font-semibold mr-1">#{idx + 1}</span>
                    {(
                      [
                        { id: 'expense', label: tr('ထွက်', 'Exp'), cls: 'bg-rose-500/22 text-rose-200' },
                        { id: 'income', label: tr('ဝင်', 'Inc'), cls: 'bg-emerald-500/22 text-emerald-200' },
                        { id: 'transfer', label: tr('လွှဲ', 'Trf'), cls: 'bg-cyan-500/22 text-cyan-200' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => updateRow(row.rowId, { type: t.id })}
                        className={`min-h-[26px] px-2 rounded-lg text-[10.5px] font-semibold ${
                          row.type === t.id ? t.cls : 'bg-[#16243D] text-[#9BB0C9]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => cloneRow(row)}
                      aria-label={tr('မိတ္တူကူး', 'Clone row')}
                      className="h-7 w-7 rounded-lg bg-[#16243D] text-cyan-300 flex items-center justify-center"
                    >
                      <MSym name="content_copy" size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRow(row.rowId)}
                      aria-label={tr('ဖျက်ရန်', 'Remove row')}
                      className="h-7 w-7 rounded-lg bg-[#16243D] text-rose-300 flex items-center justify-center"
                    >
                      <MSym name="close" size={14} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={row.amountRaw}
                    onChange={(e) => updateRow(row.rowId, { amountRaw: e.target.value })}
                    placeholder={tr('ပမာဏ (ကျပ်)', 'Amount (Ks)')}
                    className="min-h-[38px] rounded-xl bg-[#16243D] border border-slate-400/15 px-2.5 text-xs font-bold text-[#E8EFF8] tabular-nums focus:outline-none focus:border-cyan-400/60"
                  />
                  <input
                    type="date"
                    value={row.date}
                    onChange={(e) => updateRow(row.rowId, { date: e.target.value })}
                    className="min-h-[38px] rounded-xl bg-[#16243D] border border-slate-400/15 px-2 text-[11px] text-[#E8EFF8] focus:outline-none focus:border-cyan-400/60"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={row.walletId}
                    onChange={(e) => updateRow(row.rowId, { walletId: e.target.value })}
                    className="min-h-[36px] rounded-xl bg-[#16243D] border border-slate-400/15 px-2 text-[11.5px] text-[#E8EFF8] focus:outline-none"
                  >
                    {data.wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                  {row.type === 'transfer' ? (
                    <select
                      value={row.toWalletId}
                      onChange={(e) => updateRow(row.rowId, { toWalletId: e.target.value })}
                      className="min-h-[36px] rounded-xl bg-[#16243D] border border-slate-400/15 px-2 text-[11.5px] text-[#E8EFF8] focus:outline-none"
                    >
                      {data.wallets
                        .filter((w) => w.id !== row.walletId)
                        .map((w) => (
                          <option key={w.id} value={w.id}>
                            → {w.name}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <select
                      value={row.categoryId}
                      onChange={(e) => updateRow(row.rowId, { categoryId: e.target.value })}
                      className="min-h-[36px] rounded-xl bg-[#16243D] border border-slate-400/15 px-2 text-[11.5px] text-[#E8EFF8] focus:outline-none"
                    >
                      {catPool.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <input
                  type="text"
                  value={row.note}
                  onChange={(e) => updateRow(row.rowId, { note: e.target.value })}
                  placeholder={tr('မှတ်ချက် (ရွေးချယ်နိုင်သည်)', 'Note (optional)')}
                  maxLength={120}
                  className="w-full min-h-[34px] rounded-xl bg-[#16243D] border border-slate-400/12 px-2.5 text-[11.5px] text-[#E8EFF8] placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
                />
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setRows((prev) => [...prev, makeEmptyRow()])}
          className="w-full min-h-[40px] rounded-2xl bg-[#16243D] border border-dashed border-slate-400/25 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-1"
        >
          <MSym name="add" size={17} />
          {tr('အတန်း ထပ်ထည့်မည်', 'Add row')}
        </button>

        {error && (
          <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={handleSaveAll}
          className="w-full min-h-[48px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300 active:scale-[0.99] transition-all flex items-center justify-center gap-1.5"
        >
          <MSym name="done_all" size={19} />
          {tr(`အားလုံး သိမ်းမည် (${totals.count})`, `Save all (${totals.count})`)}
        </button>
      </div>
    </BottomSheet>
  );
};
