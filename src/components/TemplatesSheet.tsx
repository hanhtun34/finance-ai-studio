import React, { useEffect, useState } from 'react';
import { TransactionTemplate, TransactionType } from '../types';
import { useFinance } from '../context/FinanceContext';
import { BottomSheet, ConfirmDialog } from './UI';
import { MSym } from './MSym';
import { DynamicIcon, WalletIconChip } from '../utils/icons';
import { formatMoney, safeParseNumber } from '../utils/format';

export interface TemplateDraft {
  name?: string;
  type: TransactionType;
  amount?: number;
  walletId?: string;
  toWalletId?: string;
  categoryId?: string;
  note?: string;
}

export const TemplatesSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  initialDraft?: TemplateDraft | null;
  onApplyTemplate: (tpl: TransactionTemplate) => void;
}> = ({ open, onClose, initialDraft, onApplyTemplate }) => {
  const { data, lang, templates, saveTemplate, deleteTemplate, reorderTemplates } = useFinance();

  const tr = (my: string, en: string) => (lang === 'en' ? en : my);

  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<TransactionType>('expense');
  const [amountRaw, setAmountRaw] = useState('');
  const [walletId, setWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const startForm = (draft?: TemplateDraft | null, id: string | null = null) => {
    const nextType: TransactionType = draft?.type || 'expense';
    setEditingId(id);
    setName(draft?.name || draft?.note || '');
    setType(nextType);
    setAmountRaw(draft?.amount && draft.amount > 0 ? String(Math.round(draft.amount)) : '');
    const defW = draft?.walletId || data.wallets[0]?.id || '';
    setWalletId(defW);
    setToWalletId(
      draft?.toWalletId || data.wallets.find((w) => w.id !== defW)?.id || ''
    );
    const catPool = data.categories.filter((c) => c.type === (nextType === 'income' ? 'income' : 'expense'));
    setCategoryId(draft?.categoryId || catPool[0]?.id || '');
    setNote(draft?.note || '');
    setError(null);
    setMode('form');
  };

  useEffect(() => {
    if (!open) return;
    if (initialDraft) {
      startForm(initialDraft, null);
    } else {
      setMode('list');
      setEditingId(null);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialDraft]);

  const catPool = data.categories.filter((c) => c.type === (type === 'income' ? 'income' : 'expense'));

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(tr('Template အမည် ထည့်ပေးပါ။', 'Please enter a template name.'));
      return;
    }
    if (type === 'transfer' && (!toWalletId || toWalletId === walletId)) {
      setError(tr('ပိုက်ဆံအိတ် နှစ်ခု မတူညီအောင် ရွေးပါ။', 'Choose two different wallets.'));
      return;
    }
    const amt = amountRaw.trim() ? Math.round(safeParseNumber(amountRaw)) : undefined;
    saveTemplate({
      id: editingId || undefined,
      name: trimmedName,
      type,
      amount: amt && amt > 0 ? amt : undefined,
      walletId: walletId || undefined,
      toWalletId: type === 'transfer' ? toWalletId || undefined : undefined,
      categoryId: type !== 'transfer' ? categoryId || undefined : undefined,
      note: note.trim() || undefined,
    });
    setMode('list');
    setEditingId(null);
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= templates.length) return;
    const ids = templates.map((t) => t.id);
    const [item] = ids.splice(index, 1);
    ids.splice(target, 0, item);
    reorderTemplates(ids);
  };

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        title={
          mode === 'form'
            ? editingId
              ? tr('Template ပြင်ဆင်ရန်', 'Edit Template')
              : tr('Template အသစ်သိမ်းရန်', 'New Template')
            : tr('Templates စီမံရန်', 'Transaction Templates')
        }
      >
        {mode === 'list' ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => startForm(null, null)}
              className="w-full min-h-[44px] rounded-2xl bg-cyan-400/15 border border-cyan-400/35 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-cyan-400/22"
            >
              <MSym name="add" size={18} />
              {tr('Template အသစ် ထည့်မည်', 'Add new template')}
            </button>

            {templates.length === 0 ? (
              <div className="rounded-2xl bg-[#111E34] border border-slate-400/12 px-4 py-8 text-center">
                <MSym name="bookmarks" size={28} className="text-slate-500 mx-auto mb-2" />
                <div className="text-sm font-medium text-[#CBD5E1]">
                  {tr('Template မရှိသေးပါ', 'No templates yet')}
                </div>
                <div className="text-xs text-[#9BB0C9] mt-1">
                  {tr(
                    'နေ့စဉ် သုံးနေကျ (ဥပမာ - နေ့လယ်စာ 5,000 KPay) ကို သိမ်းထားပြီး တစ်ချက်နှိပ် ထည့်နိုင်ပါသည်။',
                    'Save frequent entries (e.g. Lunch 5,000 KPay) to add them in one tap.'
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {templates.map((tpl, idx) => {
                  const cat = tpl.categoryId
                    ? data.categories.find((c) => c.id === tpl.categoryId)
                    : undefined;
                  const w = tpl.walletId ? data.wallets.find((x) => x.id === tpl.walletId) : undefined;
                  const tw = tpl.toWalletId ? data.wallets.find((x) => x.id === tpl.toWalletId) : undefined;
                  const color =
                    tpl.type === 'transfer'
                      ? '#22D3EE'
                      : cat?.color || (tpl.type === 'income' ? '#34D399' : '#FB7185');
                  return (
                    <div
                      key={tpl.id}
                      className="rounded-2xl bg-[#111E34] border border-slate-400/12 p-3 flex items-center gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onApplyTemplate(tpl);
                          onClose();
                        }}
                        className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                      >
                        <div
                          className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `${color}24`, color }}
                        >
                          {tpl.type === 'transfer' ? (
                            <MSym name="swap_horiz" size={19} filled />
                          ) : (
                            <DynamicIcon name={cat?.icon || 'bookmark'} size={18} filled />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#E8EFF8] truncate">{tpl.name}</div>
                          <div className="text-[11px] text-[#9BB0C9] truncate">
                            {tpl.amount ? `${formatMoney(tpl.amount, lang)} · ` : ''}
                            {tpl.type === 'transfer'
                              ? `${w?.name || ''} → ${tw?.name || ''}`
                              : [cat?.name, w?.name].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveItem(idx, -1)}
                          disabled={idx === 0}
                          aria-label={tr('အပေါ်ရွှေ့', 'Move up')}
                          className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-100 disabled:opacity-25"
                        >
                          <MSym name="arrow_upward" size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveItem(idx, 1)}
                          disabled={idx === templates.length - 1}
                          aria-label={tr('အောက်ရွှေ့', 'Move down')}
                          className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-100 disabled:opacity-25"
                        >
                          <MSym name="arrow_downward" size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            startForm(
                              {
                                name: tpl.name,
                                type: tpl.type,
                                amount: tpl.amount,
                                walletId: tpl.walletId,
                                toWalletId: tpl.toWalletId,
                                categoryId: tpl.categoryId,
                                note: tpl.note,
                              },
                              tpl.id
                            )
                          }
                          aria-label={tr('ပြင်ရန်', 'Edit')}
                          className="h-7 w-7 rounded-lg flex items-center justify-center text-cyan-300 hover:bg-cyan-400/15"
                        >
                          <MSym name="edit" size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(tpl.id)}
                          aria-label={tr('ဖျက်ရန်', 'Delete')}
                          className="h-7 w-7 rounded-lg flex items-center justify-center text-rose-300 hover:bg-rose-500/15"
                        >
                          <MSym name="delete" size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-3">
            <div>
              <label className="block text-[11px] text-[#9BB0C9] mb-1">
                {tr('Template အမည် *', 'Template name *')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr('ဥပမာ - နေ့လယ်စာ KPay', 'e.g., Lunch KPay')}
                maxLength={60}
                className="w-full min-h-[44px] rounded-2xl bg-[#16243D] border border-slate-400/18 px-3.5 text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400/60"
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#0B1526] border border-slate-400/12">
              {(
                [
                  { id: 'expense', label: tr('ငွေထွက်', 'Expense') },
                  { id: 'income', label: tr('ငွေဝင်', 'Income') },
                  { id: 'transfer', label: tr('ငွေလွှဲ', 'Transfer') },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setType(item.id);
                    if (item.id !== 'transfer') {
                      const pool = data.categories.filter((c) => c.type === item.id);
                      if (!pool.some((c) => c.id === categoryId)) setCategoryId(pool[0]?.id || '');
                    } else if (!toWalletId || toWalletId === walletId) {
                      setToWalletId(data.wallets.find((w) => w.id !== walletId)?.id || '');
                    }
                  }}
                  className={`min-h-[36px] rounded-xl text-xs font-semibold transition-colors ${
                    type === item.id
                      ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/35'
                      : 'text-[#9BB0C9]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[11px] text-[#9BB0C9] mb-1">
                {tr('ပမာဏ (ရွေးချယ်နိုင်သည်)', 'Amount (optional)')}
              </label>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                value={amountRaw}
                onChange={(e) => setAmountRaw(e.target.value)}
                placeholder={tr('မထည့်လည်း ရပါသည်', 'Leave blank to fill each time')}
                className="w-full min-h-[44px] rounded-2xl bg-[#16243D] border border-slate-400/18 px-3.5 text-sm text-[#E8EFF8] tabular-nums focus:outline-none focus:border-cyan-400/60"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#9BB0C9] mb-1">
                {type === 'transfer' ? tr('လွှဲထုတ်မည့် ပိုက်ဆံအိတ်', 'From Wallet') : tr('ပိုက်ဆံအိတ်', 'Wallet')}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {data.wallets.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setWalletId(w.id)}
                    className={`min-h-[34px] pl-1.5 pr-2.5 rounded-full text-xs flex items-center gap-1.5 border ${
                      walletId === w.id
                        ? 'bg-cyan-400/18 border-cyan-400/45 text-cyan-100 font-semibold'
                        : 'bg-[#16243D] border-slate-400/12 text-[#CBD5E1]'
                    }`}
                  >
                    <WalletIconChip wallet={w} sizeClass="h-5 w-5" roundedClass="rounded-full" iconSize={12} filled />
                    {w.name}
                  </button>
                ))}
              </div>
            </div>

            {type === 'transfer' ? (
              <div>
                <label className="block text-[11px] text-[#9BB0C9] mb-1">
                  {tr('လက်ခံမည့် ပိုက်ဆံအိတ်', 'To Wallet')}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {data.wallets
                    .filter((w) => w.id !== walletId)
                    .map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setToWalletId(w.id)}
                        className={`min-h-[34px] pl-1.5 pr-2.5 rounded-full text-xs flex items-center gap-1.5 border ${
                          toWalletId === w.id
                            ? 'bg-cyan-400/18 border-cyan-400/45 text-cyan-100 font-semibold'
                            : 'bg-[#16243D] border-slate-400/12 text-[#CBD5E1]'
                        }`}
                      >
                        <WalletIconChip wallet={w} sizeClass="h-5 w-5" roundedClass="rounded-full" iconSize={12} filled />
                        {w.name}
                      </button>
                    ))}
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] text-[#9BB0C9] mb-1">
                  {tr('အမျိုးအစား', 'Category')}
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[44px] rounded-2xl bg-[#16243D] border border-slate-400/18 px-3 text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400/60"
                >
                  {catPool.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] text-[#9BB0C9] mb-1">
                {tr('မှတ်ချက် (ရွေးချယ်နိုင်သည်)', 'Note (optional)')}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={160}
                className="w-full min-h-[42px] rounded-2xl bg-[#16243D] border border-slate-400/18 px-3.5 text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400/60"
              />
            </div>

            {error && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMode('list')}
                className="min-h-[44px] rounded-2xl bg-slate-400/12 text-[#CBD5E1] text-xs font-semibold"
              >
                {tr('မလုပ်တော့ပါ', 'Cancel')}
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-2xl bg-cyan-400 text-[#061220] text-xs font-bold hover:bg-cyan-300"
              >
                {tr('သိမ်းဆည်းမည်', 'Save template')}
              </button>
            </div>
          </form>
        )}
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title={tr('Template ဖျက်ရန်', 'Delete Template')}
        message={tr('ဤ Template ကို ဖျက်မည်လား?', 'Remove this template?')}
        confirmLabel={tr('ဖျက်မည်', 'Delete')}
        onConfirm={() => {
          if (confirmDeleteId) deleteTemplate(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </>
  );
};
