import React, { useState } from 'react';
import { Debt, RecurringFrequency, RecurringRule, SavingsGoal } from '../types';
import { useFinance } from '../context/FinanceContext';
import { daysBetween, formatBurmeseDate, formatMoney, getAmountToneClass, safeParseNumber, todayDateStr } from '../utils/format';
import { checkDebtOverpay, checkGoalContributionWarning } from '../utils/financeHelpers';
import { buildDebtReminderText, copyTextToClipboard } from '../utils/currency';
import { DynamicIcon, PALETTE_COLORS } from '../utils/icons';
import { BottomSheet, ConfirmDialog, EmptyState, FieldPickerButton } from './UI';
import { PeriodSwitcher } from './SharedFinance';
import { CalculatorSheet } from './CalculatorSheet';
import { ReceiptScanSheet } from './ReceiptScanSheet';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';

const SubHeader: React.FC<{
  title: string;
  onBack: () => void;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, onBack, actionLabel, onAction }) => {
  const { lang } = useFinance();
  return (
    <div className="flex items-center justify-between gap-2 mb-4">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onBack}
          aria-label={getText(lang, 'back')}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#101C32] border border-[rgba(148,163,184,0.16)] text-[#CBD5E1] hover:text-cyan-300 shrink-0"
        >
          <MSym name="arrow_back" size={20} />
        </button>
        <h1 className="text-base sm:text-lg font-bold text-[#E8EFF8] leading-relaxed truncate">{title}</h1>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="min-h-[44px] px-3.5 rounded-2xl bg-cyan-400 text-[#061220] text-xs font-bold flex items-center gap-1 hover:bg-cyan-300 whitespace-nowrap shrink-0"
        >
          <MSym name="add" size={16} /> {actionLabel}
        </button>
      )}
    </div>
  );
};

// --- 1. Budgets Manager ---
export const BudgetsManager: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, lang, budgetUsages, saveBudget, deleteBudget } = useFinance();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [catId, setCatId] = useState('');
  const [limitRaw, setLimitRaw] = useState('');
  const [carryOver, setCarryOver] = useState(true);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [catPicker, setCatPicker] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);

  const expenseCats = data.categories.filter((c) => c.type === 'expense');
  const fmtMoney = (n: number, signed = false) => formatMoney(n, lang, signed);

  const openNew = () => {
    setEditingId(undefined);
    setCatId(expenseCats[0]?.id || '');
    setLimitRaw('');
    setCarryOver(data.settings.budgetCarryOverDefault);
    setSheetOpen(true);
  };

  const openEdit = (id: string, cId: string, limit: number, co: boolean) => {
    setEditingId(id);
    setCatId(cId);
    setLimitRaw(String(limit));
    setCarryOver(co);
    setSheetOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const limit = safeParseNumber(limitRaw);
    if (!catId || limit <= 0) return;
    saveBudget({ id: editingId, categoryId: catId, monthlyLimit: limit, carryOverEnabled: carryOver });
    setSheetOpen(false);
  };

  return (
    <div className="space-y-4">
      <SubHeader title={getText(lang, 'budgets')} onBack={onBack} actionLabel={getText(lang, 'add')} onAction={openNew} />
      <PeriodSwitcher compact />

      {budgetUsages.length === 0 ? (
        <EmptyState
          icon={<MSym name="pie_chart" size={28} />}
          title={lang === 'en' ? 'No budgets yet' : 'ဘတ်ဂျက် မသတ်မှတ်ရသေးပါ'}
          description={lang === 'en' ? 'Set monthly spending limits per category with carry-over.' : 'အမျိုးအစားအလိုက် လစဉ်သုံးစွဲခွင့် သတ်မှတ်ပြီး အလိုအလျောက် စောင့်ကြည့်နိုင်ပါသည်။'}
          actionLabel={getText(lang, 'add')}
          onAction={openNew}
        />
      ) : (
        <div className="space-y-3">
          {budgetUsages.map((b) => {
            const pct = Math.min(100, Math.round(b.percent));
            return (
              <div key={b.budget.id} className={`rounded-2xl bg-[#101C32] border p-4 space-y-3 ${b.overspent ? 'border-rose-400/45' : 'border-[rgba(148,163,184,0.16)]'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${b.category.color}24`, color: b.category.color }}
                    >
                      <DynamicIcon name={b.category.icon} size={22} filled />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#E8EFF8] truncate">{b.category.name}</div>
                      <div className="text-[11px] text-[#9BB0C9]">
                        {lang === 'en' ? 'Base' : 'အခြေခံ'} {fmtMoney(b.baseLimit)}
                        {b.budget.carryOverEnabled && b.carryOver !== 0 && (
                          <span className={b.carryOver > 0 ? ' text-emerald-400' : ' text-rose-400'}>
                            {' '}· {lang === 'en' ? 'Carry' : 'လက်ကျန်လွှဲ'} {fmtMoney(b.carryOver, true)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => openEdit(b.budget.id, b.budget.categoryId, b.budget.monthlyLimit, b.budget.carryOverEnabled)} aria-label={getText(lang, 'edit')} className="p-2 rounded-xl text-slate-300 hover:bg-slate-400/15">
                      <MSym name="edit" size={17} />
                    </button>
                    <button type="button" onClick={() => setDeletingId(b.budget.id)} aria-label={getText(lang, 'delete')} className="p-2 rounded-xl text-rose-300 hover:bg-rose-500/15">
                      <MSym name="delete" size={17} />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5 tabular-nums">
                    <span className={b.overspent ? 'text-rose-300 font-semibold' : 'text-[#CBD5E1]'}>
                      {getText(lang, 'spentLabel')}: {fmtMoney(b.spent)}
                    </span>
                    <span className="text-[#9BB0C9]">
                      {getText(lang, 'limitLabel')}: {fmtMoney(b.effectiveLimit)} ({Math.round(b.percent)}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#192844] overflow-hidden">
                    <div className={`h-full rounded-full transition-all duration-300 ${b.overspent ? 'bg-rose-500' : b.percent >= 80 ? 'bg-amber-400' : 'bg-cyan-400'}`} style={{ width: `${pct}%` }} />
                  </div>
                  {b.overspent && (
                    <div className="mt-2 flex items-center gap-1.5 text-xs text-rose-300">
                      <MSym name="warning" size={15} className="shrink-0" />
                      <span>
                        {lang === 'en'
                          ? `Over budget by ${fmtMoney(b.spent - b.effectiveLimit)}`
                          : `ဘတ်ဂျက်ထက် ${fmtMoney(b.spent - b.effectiveLimit)} ကျော်လွန်နေပါသည်`}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={lang === 'en' ? 'Set Budget' : 'ဘတ်ဂျက် သတ်မှတ်ရန်'}>
        <form onSubmit={handleSave} className="space-y-3.5">
          <FieldPickerButton label={lang === 'en' ? 'Category *' : 'အမျိုးအစား *'} valueText={data.categories.find((c) => c.id === catId)?.name || ''} onClick={() => setCatPicker(true)} icon={<DynamicIcon name={data.categories.find((c) => c.id === catId)?.icon} size={20} />} />
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5 flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Monthly Limit (Ks) *' : 'လစဉ် ကန့်သတ်ပမာဏ (ကျပ်) *'}</label>
              <input type="number" inputMode="decimal" min="1" value={limitRaw} onChange={(e) => setLimitRaw(e.target.value)} placeholder="300000" className="w-full bg-transparent text-xl font-bold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none" />
            </div>
            <button type="button" onClick={() => setCalcOpen(true)} aria-label={getText(lang, 'calculatorTitle')} className="h-10 w-10 rounded-xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 flex items-center justify-center shrink-0 hover:bg-cyan-400/25">
              <MSym name="calculate" size={19} />
            </button>
          </div>
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-3.5 cursor-pointer">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#E8EFF8]">{lang === 'en' ? 'Carry over unused/overspent' : 'လက်ကျန်/ကျော်ငွေ နောက်လသို့ လွှဲမည်'}</div>
              <div className="text-xs text-[#9BB0C9]">{lang === 'en' ? 'Roll previous period balance into this month' : 'မသုံးဖြစ်သော သို့မဟုတ် ကျော်သွားသော ပမာဏကို ပေါင်း/နုတ်ပေးမည်'}</div>
            </div>
            <input type="checkbox" checked={carryOver} onChange={(e) => setCarryOver(e.target.checked)} className="h-5 w-5 accent-cyan-400 shrink-0" />
          </label>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300">{getText(lang, 'save')}</button>
        </form>
      </BottomSheet>

      <BottomSheet open={catPicker} onClose={() => setCatPicker(false)} title={lang === 'en' ? 'Select Category' : 'အသုံးစရိတ် အမျိုးအစား ရွေးပါ'}>
        <div className="grid grid-cols-2 gap-2">
          {expenseCats.map((c) => (
            <button key={c.id} type="button" onClick={() => { setCatId(c.id); setCatPicker(false); }} className={`min-h-[52px] p-3 rounded-2xl border flex items-center gap-2 text-left ${catId === c.id ? 'bg-cyan-400/15 border-cyan-400/50' : 'bg-[#16243D] border-slate-400/12'}`}>
              <DynamicIcon name={c.icon} size={18} />
              <span className="text-xs text-[#E8EFF8] truncate">{c.name}</span>
            </button>
          ))}
        </div>
      </BottomSheet>

      <ConfirmDialog open={Boolean(deletingId)} title={lang === 'en' ? 'Delete Budget' : 'ဘတ်ဂျက် ဖျက်ရန်'} message={lang === 'en' ? 'Delete this budget rule?' : 'ဤဘတ်ဂျက် သတ်မှတ်ချက်ကို ဖျက်မည်လား?'} onConfirm={() => deletingId && deleteBudget(deletingId)} onCancel={() => setDeletingId(null)} />
      <CalculatorSheet open={calcOpen} initialValue={limitRaw} currency={lang === 'en' ? 'Ks' : 'ကျပ်'} lang={lang} onApply={(val) => setLimitRaw(val)} onClose={() => setCalcOpen(false)} />
    </div>
  );
};

// --- 2. Recurring Rules Manager ---
const FREQ_LABELS: Record<'my' | 'en', Record<RecurringFrequency, string>> = {
  my: { daily: 'နေ့စဉ်', weekly: 'အပတ်စဉ်', monthly: 'လစဉ်', yearly: 'နှစ်စဉ်' },
  en: { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' },
};

export const RecurringManager: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, lang, saveRecurring, deleteRecurring, postRecurringRule } = useFinance();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [amountRaw, setAmountRaw] = useState('');
  const [walletId, setWalletId] = useState(data.wallets[0]?.id || '');
  const [categoryId, setCategoryId] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [nextDueDate, setNextDueDate] = useState(todayDateStr());
  const [mode, setMode] = useState<'remind' | 'auto'>('remind');
  const [picker, setPicker] = useState<null | 'type' | 'wallet' | 'category' | 'freq' | 'date'>(null);
  const [deleting, setDeleting] = useState<RecurringRule | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);

  const fmtMoney = (n: number) => formatMoney(n, lang);

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setType('expense');
    setAmountRaw('');
    setWalletId(data.wallets[0]?.id || '');
    setCategoryId(data.categories.find((c) => c.type === 'expense')?.id || '');
    setFrequency('monthly');
    setNextDueDate(todayDateStr());
    setMode('remind');
    setSheetOpen(true);
  };

  const openEdit = (r: RecurringRule) => {
    setEditing(r);
    setTitle(r.title);
    setType(r.type === 'income' ? 'income' : 'expense');
    setAmountRaw(String(r.amount));
    setWalletId(r.walletId);
    setCategoryId(r.categoryId || '');
    setFrequency(r.frequency);
    setNextDueDate(r.nextDueDate);
    setMode(r.mode);
    setSheetOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = safeParseNumber(amountRaw);
    if (!title.trim() || amount <= 0 || !walletId) return;
    saveRecurring({
      id: editing?.id,
      title: title.trim(),
      type,
      amount,
      walletId,
      categoryId,
      frequency,
      nextDueDate,
      mode,
      active: editing ? editing.active : true,
      tagIds: editing?.tagIds || [],
    });
    setSheetOpen(false);
  };

  const sorted = [...data.recurringRules].sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  const today = todayDateStr();

  return (
    <div className="space-y-4">
      <SubHeader title={getText(lang, 'recurring')} onBack={onBack} actionLabel={getText(lang, 'add')} onAction={openNew} />

      {sorted.length === 0 ? (
        <EmptyState icon={<MSym name="repeat" size={28} />} title={lang === 'en' ? 'No recurring rules' : 'ပုံမှန်စာရင်း မရှိသေးပါ'} description={lang === 'en' ? 'Schedule rent, bills, or salary automatically.' : 'အိမ်လခ၊ ဘေလ် သို့မဟုတ် လစာကဲ့သို့ ပုံမှန်စာရင်းများကို သတ်မှတ်ထားနိုင်ပါသည်။'} actionLabel={getText(lang, 'add')} onAction={openNew} />
      ) : (
        <div className="space-y-2.5">
          {sorted.map((r) => {
            const isDue = r.active && r.nextDueDate <= today;
            return (
              <div key={r.id} className={`rounded-[24px] bg-[#0F1A2E] border p-4 space-y-3 ${!r.active ? 'opacity-60 border-slate-400/10' : isDue ? 'border-amber-400/40' : 'border-slate-400/12'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#E8EFF8] truncate">{r.title}</div>
                    <div className="text-xs text-[#9BB0C9] mt-0.5">
                      {FREQ_LABELS[lang][r.frequency]} · {r.mode === 'auto' ? (lang === 'en' ? 'Auto-post' : 'အလိုအလျောက်') : (lang === 'en' ? 'Remind' : 'သတိပေး')} · {lang === 'en' ? `Due ${r.nextDueDate}` : `နောက်တစ်ကြိမ် ${formatBurmeseDate(r.nextDueDate)}`}
                    </div>
                  </div>
                  <div className={`text-sm font-bold tabular-nums whitespace-nowrap ${r.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {Math.round(r.amount) > 0 ? (r.type === 'income' ? '+' : '-') : ''}{fmtMoney(Math.abs(r.amount))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-slate-400/10">
                  <div className="flex items-center gap-1.5">
                    {r.active && (
                      <button type="button" onClick={() => postRecurringRule(r.id)} className="min-h-[34px] px-3 rounded-xl bg-cyan-400/15 text-cyan-200 text-xs font-semibold flex items-center gap-1">
                        <MSym name="check_circle" size={15} /> {getText(lang, 'postNow')}
                      </button>
                    )}
                    <button type="button" onClick={() => saveRecurring({ ...r, active: !r.active })} className="min-h-[34px] px-3 rounded-xl bg-slate-400/10 text-[#CBD5E1] text-xs font-medium flex items-center gap-1">
                      <MSym name={r.active ? 'pause' : 'play_arrow'} size={15} />
                      {r.active ? (lang === 'en' ? 'Pause' : 'ခဏရပ်') : (lang === 'en' ? 'Resume' : 'ပြန်ဖွင့်')}
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => openEdit(r)} aria-label={getText(lang, 'edit')} className="p-2 rounded-xl text-slate-300 hover:bg-slate-400/15"><MSym name="edit" size={17} /></button>
                    <button type="button" onClick={() => setDeleting(r)} aria-label={getText(lang, 'delete')} className="p-2 rounded-xl text-rose-300 hover:bg-rose-500/15"><MSym name="delete" size={17} /></button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={editing ? (lang === 'en' ? 'Edit Rule' : 'ပုံမှန်စာရင်း ပြင်ဆင်ရန်') : (lang === 'en' ? 'New Recurring Rule' : 'ပုံမှန်စာရင်း အသစ်')}>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Title *' : 'ခေါင်းစဉ် *'}</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={lang === 'en' ? 'e.g., Rent' : 'ဥပမာ - အိမ်လခ'} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5 flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Amount (Ks) *' : 'ပမာဏ (ကျပ်) *'}</label>
              <input type="number" inputMode="decimal" value={amountRaw} onChange={(e) => setAmountRaw(e.target.value)} placeholder="0" className="w-full bg-transparent text-xl font-bold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none" />
            </div>
            <button type="button" onClick={() => setCalcOpen(true)} aria-label={getText(lang, 'calculatorTitle')} className="h-10 w-10 rounded-xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 flex items-center justify-center shrink-0 hover:bg-cyan-400/25">
              <MSym name="calculate" size={19} />
            </button>
          </div>
          <FieldPickerButton label={lang === 'en' ? 'Type' : 'ပုံစံ'} valueText={type === 'income' ? getText(lang, 'income') : getText(lang, 'expense')} onClick={() => setPicker('type')} />
          <FieldPickerButton label={lang === 'en' ? 'Wallet' : 'ပိုက်ဆံအိတ်'} valueText={data.wallets.find((w) => w.id === walletId)?.name || ''} onClick={() => setPicker('wallet')} icon={<MSym name="account_balance_wallet" size={18} />} />
          <FieldPickerButton label={lang === 'en' ? 'Category' : 'အမျိုးအစား'} valueText={data.categories.find((c) => c.id === categoryId)?.name || ''} onClick={() => setPicker('category')} />
          <FieldPickerButton label={lang === 'en' ? 'Frequency' : 'ကြိမ်နှုန်း'} valueText={FREQ_LABELS[lang][frequency]} onClick={() => setPicker('freq')} icon={<MSym name="repeat" size={18} />} />
          <FieldPickerButton label={lang === 'en' ? 'Next Due Date' : 'နောက်တစ်ကြိမ် ရက်စွဲ'} valueText={lang === 'en' ? nextDueDate : formatBurmeseDate(nextDueDate)} onClick={() => setPicker('date')} icon={<MSym name="calendar_today" size={18} />} />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMode('remind')} className={`min-h-[42px] rounded-2xl text-xs font-semibold border ${mode === 'remind' ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200' : 'bg-[#16243D] border-slate-400/12 text-[#CBD5E1]'}`}>{lang === 'en' ? 'Remind' : 'သတိပေးရန်'}</button>
            <button type="button" onClick={() => setMode('auto')} className={`min-h-[42px] rounded-2xl text-xs font-semibold border ${mode === 'auto' ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200' : 'bg-[#16243D] border-slate-400/12 text-[#CBD5E1]'}`}>{lang === 'en' ? 'Auto-post' : 'အလိုအလျောက် ထည့်'}</button>
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300">{getText(lang, 'save')}</button>
        </form>
      </BottomSheet>

      <BottomSheet open={picker === 'type'} onClose={() => setPicker(null)} title={lang === 'en' ? 'Type' : 'ပုံစံ ရွေးပါ'}>
        <div className="space-y-2">
          {(['expense', 'income'] as const).map((t) => (
            <button key={t} type="button" onClick={() => { setType(t); setCategoryId(data.categories.find((c) => c.type === t)?.id || ''); setPicker(null); }} className="w-full min-h-[48px] px-4 rounded-2xl bg-[#16243D] text-left text-sm text-[#E8EFF8]">
              {t === 'income' ? getText(lang, 'income') : getText(lang, 'expense')}
            </button>
          ))}
        </div>
      </BottomSheet>
      <BottomSheet open={picker === 'wallet'} onClose={() => setPicker(null)} title={lang === 'en' ? 'Wallet' : 'ပိုက်ဆံအိတ် ရွေးပါ'}>
        <div className="space-y-2">
          {data.wallets.map((w) => (
            <button key={w.id} type="button" onClick={() => { setWalletId(w.id); setPicker(null); }} className="w-full min-h-[48px] px-4 rounded-2xl bg-[#16243D] text-left text-sm text-[#E8EFF8]">{w.name}</button>
          ))}
        </div>
      </BottomSheet>
      <BottomSheet open={picker === 'category'} onClose={() => setPicker(null)} title={lang === 'en' ? 'Category' : 'အမျိုးအစား ရွေးပါ'}>
        <div className="grid grid-cols-2 gap-2">
          {data.categories.filter((c) => c.type === type).map((c) => (
            <button key={c.id} type="button" onClick={() => { setCategoryId(c.id); setPicker(null); }} className="min-h-[46px] px-3 rounded-2xl bg-[#16243D] text-left text-xs text-[#E8EFF8]">{c.name}</button>
          ))}
        </div>
      </BottomSheet>
      <BottomSheet open={picker === 'freq'} onClose={() => setPicker(null)} title={lang === 'en' ? 'Frequency' : 'ကြိမ်နှုန်း ရွေးပါ'}>
        <div className="space-y-2">
          {(['daily', 'weekly', 'monthly', 'yearly'] as RecurringFrequency[]).map((f) => (
            <button key={f} type="button" onClick={() => { setFrequency(f); setPicker(null); }} className="w-full min-h-[48px] px-4 rounded-2xl bg-[#16243D] text-left text-sm text-[#E8EFF8]">{FREQ_LABELS[lang][f]}</button>
          ))}
        </div>
      </BottomSheet>
      <BottomSheet open={picker === 'date'} onClose={() => setPicker(null)} title={lang === 'en' ? 'Next Due Date' : 'ရက်စွဲ ရွေးပါ'}>
        <input type="date" value={nextDueDate} onChange={(e) => { setNextDueDate(e.target.value); setPicker(null); }} className="w-full min-h-[48px] rounded-2xl bg-[#16243D] border border-slate-400/20 px-4 text-sm text-[#E8EFF8]" />
      </BottomSheet>
      <ConfirmDialog open={Boolean(deleting)} title={lang === 'en' ? 'Delete Rule' : 'ပုံမှန်စာရင်း ဖျက်ရန်'} message={lang === 'en' ? `Delete "${deleting?.title || ''}"?` : `"${deleting?.title || ''}" ကို ဖျက်မည်လား?`} onConfirm={() => deleting && deleteRecurring(deleting.id)} onCancel={() => setDeleting(null)} />
      <CalculatorSheet open={calcOpen} initialValue={amountRaw} currency={lang === 'en' ? 'Ks' : 'ကျပ်'} lang={lang} onApply={(val) => setAmountRaw(val)} onClose={() => setCalcOpen(false)} />
    </div>
  );
};

// --- 3. Debts Manager ---
export const DebtsManager: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, lang, saveDebt, deleteDebt, recordDebtPayment, settleDebt, totalReceivable, totalPayable, showSnackbar } = useFinance();
  const [filter, setFilter] = useState<'all' | 'payable' | 'receivable'>('all');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Debt | null>(null);
  const [type, setType] = useState<'payable' | 'receivable'>('payable');
  const [person, setPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [dueDate, setDueDate] = useState(todayDateStr());
  const [walletId, setWalletId] = useState(data.wallets[0]?.id || '');
  const [note, setNote] = useState('');

  const [payDebt, setPayDebt] = useState<Debt | null>(null);
  const [payAmtRaw, setPayAmtRaw] = useState('');
  const [payWalletId, setPayWalletId] = useState(data.wallets[0]?.id || '');
  const [scanDebt, setScanDebt] = useState<Debt | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [deleting, setDeleting] = useState<Debt | null>(null);
  const [calcTarget, setCalcTarget] = useState<null | 'amount' | 'pay'>(null);
  const [overpayConfirm, setOverpayConfirm] = useState<{ debtId: string; amt: number; msg: string } | null>(null);

  const fmtMoney = (n: number) => formatMoney(n, lang);
  const getWalletName = (id?: string) => (id ? data.wallets.find((w) => w.id === id)?.name || '' : '');
  const today = todayDateStr();
  const list = data.debts.filter((d) => filter === 'all' || d.type === filter);

  const openNew = () => {
    setEditing(null);
    setType('payable');
    setPerson('');
    setPhone('');
    setAmountRaw('');
    setDueDate(todayDateStr());
    setWalletId(data.wallets[0]?.id || '');
    setNote('');
    setSheetOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = safeParseNumber(amountRaw);
    if (!person.trim() || amount <= 0) return;
    saveDebt({ id: editing?.id, type, person: person.trim(), phone: phone.trim() || undefined, amount, dueDate, walletId, note: note.trim() });
    setSheetOpen(false);
  };

  const handlePaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payDebt) return;
    const amt = safeParseNumber(payAmtRaw);
    if (amt <= 0) return;
    const check = checkDebtOverpay(payDebt, amt);
    if (check.isOverpay) {
      setOverpayConfirm({
        debtId: payDebt.id,
        amt: check.remaining,
        msg: `${getText(lang, 'debtOverpayWarn')} (${fmtMoney(check.remaining)})`,
      });
      return;
    }
    recordDebtPayment(payDebt.id, amt, payWalletId, undefined, Boolean(payWalletId));
    setPayDebt(null);
  };

  return (
    <div className="space-y-4">
      <SubHeader title={getText(lang, 'debts')} onBack={onBack} actionLabel={getText(lang, 'add')} onAction={openNew} />

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#0F1A2E] border border-emerald-400/20 p-4">
          <div className="text-xs text-[#9BB0C9]">{lang === 'en' ? 'Receivable' : 'ရရန် ကျန်ငွေ'}</div>
          <div className="text-base font-bold text-emerald-400 tabular-nums mt-1">{fmtMoney(totalReceivable)}</div>
        </div>
        <div className="rounded-2xl bg-[#0F1A2E] border border-rose-400/20 p-4">
          <div className="text-xs text-[#9BB0C9]">{lang === 'en' ? 'Payable' : 'ပေးရန် ကျန်ငွေ'}</div>
          <div className="text-base font-bold text-rose-400 tabular-nums mt-1">{fmtMoney(totalPayable)}</div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#0F1A2E] border border-slate-400/12">
        {([['all', getText(lang, 'all')], ['receivable', lang === 'en' ? 'Receivable' : 'ရရန်'], ['payable', lang === 'en' ? 'Payable' : 'ပေးရန်']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setFilter(id)} className={`min-h-[38px] rounded-xl text-xs font-semibold ${filter === id ? 'bg-cyan-400/20 text-cyan-200' : 'text-[#9BB0C9]'}`}>{label}</button>
        ))}
      </div>

      {list.length === 0 ? (
        <EmptyState icon={<MSym name="payments" size={28} />} title={lang === 'en' ? 'No debts yet' : 'အကြွေးစာရင်း မရှိသေးပါ'} description={lang === 'en' ? 'Track money to pay or receive.' : 'ပေးရန် သို့မဟုတ် ရရန် ငွေများကို မှတ်တမ်းတင်နိုင်ပါသည်။'} />
      ) : (
        <div className="space-y-3">
          {list.map((d) => {
            const remaining = Math.max(0, d.amount - d.paidAmount);
            const overdue = !d.settled && d.dueDate < today;
            const pct = d.amount > 0 ? Math.min(100, Math.round((d.paidAmount / d.amount) * 100)) : 0;
            const wName = getWalletName(d.walletId);
            const settledLabel =
              d.type === 'receivable'
                ? lang === 'en' ? 'Received' : 'ရပြီး'
                : lang === 'en' ? 'Paid' : 'ဆပ်ပြီး';
            return (
              <div key={d.id} className={`rounded-2xl bg-[#101C32] border p-4 space-y-3 ${d.settled ? 'border-emerald-400/25 opacity-80' : overdue ? 'border-rose-400/50' : 'border-[rgba(148,163,184,0.16)]'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#E8EFF8] leading-relaxed break-words">
                      {d.person}{d.phone ? <span className="text-xs font-normal text-[#9BB0C9] ml-1.5 tabular-nums">({d.phone})</span> : null} · {d.type === 'receivable' ? (lang === 'en' ? 'Receivable' : 'ရရန်') : (lang === 'en' ? 'Payable' : 'ပေးရန်')}
                    </div>
                    <div className={`text-xs leading-relaxed mt-0.5 break-words ${overdue ? 'text-rose-300 font-medium' : 'text-[#9BB0C9]'}`}>
                      {d.settled ? settledLabel : (lang === 'en' ? `Due ${d.dueDate}` : `နောက်ဆုံးရက် ${formatBurmeseDate(d.dueDate)}`)}
                      {overdue ? (lang === 'en' ? ' · Overdue' : ' · ရက်လွန်နေပါသည်') : ''}
                      {wName ? ` · ${wName}` : ''}
                    </div>
                    {(d.linkedTxId || d.transactionNo) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {d.linkedTxId && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-400/12 border border-cyan-400/25 text-xs font-medium text-cyan-200">
                            <MSym name="handshake" size={13} />
                            {lang === 'en' ? 'Linked Tx' : 'မှတ်တမ်းချိတ်ဆက်ပြီး'}
                          </span>
                        )}
                        {d.transactionNo && (
                          <span className="text-xs font-mono text-[#9BB0C9] tabular-nums truncate max-w-full">
                            Tx: {d.transactionNo}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-sm font-bold tabular-nums ${d.type === 'receivable' ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtMoney(remaining)}</div>
                    <div className="text-xs text-[#9BB0C9] tabular-nums">
                      {d.paidAmount > 0
                        ? `${settledLabel} ${fmtMoney(d.paidAmount)} / ${fmtMoney(d.amount)}`
                        : `${lang === 'en' ? 'Total' : 'စုစုပေါင်း'} ${fmtMoney(d.amount)}`}
                    </div>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-[#192844] overflow-hidden">
                  <div className={`h-full rounded-full ${d.settled ? 'bg-emerald-400' : 'bg-cyan-400'}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {!d.settled ? (
                    <div className="flex gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => { setPayDebt(d); setPayAmtRaw(String(remaining)); setPayWalletId(d.walletId || data.wallets[0]?.id || ''); }}
                        className="min-h-[44px] px-3 rounded-xl bg-cyan-400/15 text-cyan-200 text-xs font-semibold"
                      >
                        {d.type === 'receivable'
                          ? (lang === 'en' ? 'Receive Repayment' : 'အကြွေးပြန်ရရန်')
                          : (lang === 'en' ? 'Pay Debt' : 'အကြွေးဆပ်ရန်')}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setScanDebt(d); setScanOpen(true); }}
                        className="min-h-[44px] px-3 rounded-xl bg-[#16243D] border border-cyan-400/30 text-cyan-200 text-xs font-semibold flex items-center gap-1"
                      >
                        <MSym name="document_scanner" size={16} />
                        {lang === 'en' ? 'Scan' : 'ပြေစာစကန်'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const msg = buildDebtReminderText(d, lang);
                          const ok = await copyTextToClipboard(msg);
                          showSnackbar(
                            ok
                              ? lang === 'en'
                                ? `Reminder copied for ${d.person}`
                                : `${d.person} အတွက် သတိပေးစာ ကူးယူပြီးပါပြီ`
                              : lang === 'en'
                                ? 'Could not copy reminder'
                                : 'သတိပေးစာ ကူးယူ၍ မရပါ',
                            ok ? 'success' : 'error'
                          );
                        }}
                        className="min-h-[44px] px-3 rounded-xl bg-[#16243D] border border-slate-400/20 text-[#E8EFF8] hover:border-cyan-400/40 text-xs font-semibold flex items-center gap-1"
                      >
                        <MSym name="content_copy" size={15} className="text-amber-300" />
                        {lang === 'en' ? 'Copy Reminder' : 'သတိပေးစာ ကူးမည်'}
                      </button>
                      <button type="button" onClick={() => settleDebt(d.id)} className="min-h-[44px] px-3 rounded-xl bg-emerald-500/15 text-emerald-300 text-xs font-semibold">
                        {lang === 'en' ? 'Settle' : 'ကျေအေးပြီး'}
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-emerald-400 flex items-center gap-1"><MSym name="check_circle" size={16} filled /> {settledLabel}</span>
                  )}
                  <button type="button" onClick={() => setDeleting(d)} aria-label={getText(lang, 'delete')} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-rose-300 hover:bg-rose-500/15"><MSym name="delete" size={18} /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={lang === 'en' ? 'New Debt' : 'အကြွေးစာရင်း အသစ်'}>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setType('payable')} className={`min-h-[42px] rounded-2xl text-xs font-semibold border ${type === 'payable' ? 'bg-rose-500/20 border-rose-400/50 text-rose-200' : 'bg-[#16243D] border-slate-400/12 text-[#CBD5E1]'}`}>{lang === 'en' ? 'Payable' : 'ပေးရန်'}</button>
            <button type="button" onClick={() => setType('receivable')} className={`min-h-[42px] rounded-2xl text-xs font-semibold border ${type === 'receivable' ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200' : 'bg-[#16243D] border-slate-400/12 text-[#CBD5E1]'}`}>{lang === 'en' ? 'Receivable' : 'ရရန်'}</button>
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Person *' : 'လူအမည် *'}</label>
            <input type="text" value={person} onChange={(e) => setPerson(e.target.value)} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Phone (Optional)' : 'ဖုန်းနံပါတ် (ထည့်နိုင်)'}</label>
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09..." className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none tabular-nums" />
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5 flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Amount (Ks) *' : 'ပမာဏ (ကျပ်) *'}</label>
              <input type="number" inputMode="decimal" value={amountRaw} onChange={(e) => setAmountRaw(e.target.value)} placeholder="0" className="w-full bg-transparent text-xl font-bold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none" />
            </div>
            <button type="button" onClick={() => setCalcTarget('amount')} aria-label={getText(lang, 'calculatorTitle')} className="h-10 w-10 rounded-xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 flex items-center justify-center shrink-0 hover:bg-cyan-400/25">
              <MSym name="calculate" size={19} />
            </button>
          </div>
          <label className="block rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <span className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Wallet / Payment Method' : 'ဘာနဲ့ပေး/ရလဲ (ပိုက်ဆံအိတ်)'}</span>
            <select value={walletId} onChange={(e) => setWalletId(e.target.value)} className="w-full bg-[#16243D] text-sm text-[#E8EFF8] mt-1 focus:outline-none">
              {data.wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </label>
          <label className="block rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <span className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Due Date' : 'နောက်ဆုံးရက်'}</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </label>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Note' : 'မှတ်ချက်'}</label>
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold">{getText(lang, 'save')}</button>
        </form>
      </BottomSheet>

      <BottomSheet
        open={Boolean(payDebt)}
        onClose={() => setPayDebt(null)}
        title={
          payDebt?.type === 'receivable'
            ? (lang === 'en' ? 'Receive Repayment' : 'အကြွေးပြန်ရရန်')
            : (lang === 'en' ? 'Pay Debt' : 'အကြွေးဆပ်ရန်')
        }
      >
        <form onSubmit={handlePaySubmit} className="space-y-3.5">
          <div className="text-xs text-[#9BB0C9] break-words">
            {payDebt?.person} · {lang === 'en' ? 'Remaining' : 'လက်ကျန်'} {fmtMoney(payDebt ? Math.max(0, payDebt.amount - payDebt.paidAmount) : 0)}
          </div>
          <button
            type="button"
            onClick={() => {
              if (!payDebt) return;
              const target = payDebt;
              setPayDebt(null);
              setScanDebt(target);
              setScanOpen(true);
            }}
            className="w-full min-h-[44px] rounded-2xl bg-[#16243D] border border-cyan-400/35 hover:bg-[#1D2E4D] text-cyan-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <MSym name="document_scanner" size={18} />
            {lang === 'en' ? 'Scan Receipt (AI Vision)' : 'ပြေစာ စကန်ဖတ်ရန် (AI Vision)'}
          </button>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5 flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Amount (Ks)' : 'ပေး/ရ ပမာဏ (ကျပ်)'}</label>
              <input type="number" inputMode="decimal" value={payAmtRaw} onChange={(e) => setPayAmtRaw(e.target.value)} className="w-full bg-transparent text-xl font-bold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none" />
            </div>
            <button type="button" onClick={() => setCalcTarget('pay')} aria-label={getText(lang, 'calculatorTitle')} className="h-10 w-10 rounded-xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 flex items-center justify-center shrink-0 hover:bg-cyan-400/25">
              <MSym name="calculate" size={19} />
            </button>
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Wallet / Payment Method' : 'ဘာနဲ့ပေး/ရလဲ (ပိုက်ဆံအိတ်)'}</label>
            <select value={payWalletId} onChange={(e) => setPayWalletId(e.target.value)} className="w-full bg-[#16243D] text-sm text-[#E8EFF8] mt-1 focus:outline-none">
              {data.wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold">{getText(lang, 'confirm')}</button>
        </form>
      </BottomSheet>

      <ReceiptScanSheet
        open={scanOpen}
        onClose={() => {
          setScanOpen(false);
          setScanDebt(null);
        }}
        initialDebt={scanDebt}
        initialDirection={scanDebt?.type === 'receivable' ? 'income' : scanDebt?.type === 'payable' ? 'expense' : null}
      />

      <ConfirmDialog open={Boolean(deleting)} title={lang === 'en' ? 'Delete Debt' : 'အကြွေး ဖျက်ရန်'} message={lang === 'en' ? `Delete record for "${deleting?.person || ''}"?` : `"${deleting?.person || ''}" ၏ အကြွေးစာရင်းကို ဖျက်မည်လား?`} onConfirm={() => deleting && deleteDebt(deleting.id)} onCancel={() => setDeleting(null)} />
      <ConfirmDialog
        open={Boolean(overpayConfirm)}
        title={getText(lang, 'overpayWarningTitle')}
        message={overpayConfirm?.msg || ''}
        confirmLabel={getText(lang, 'saveAnyway')}
        onConfirm={() => {
          if (overpayConfirm && overpayConfirm.amt > 0) {
            recordDebtPayment(overpayConfirm.debtId, overpayConfirm.amt, payWalletId, undefined, Boolean(payWalletId));
          }
          setOverpayConfirm(null);
          setPayDebt(null);
        }}
        onCancel={() => setOverpayConfirm(null)}
      />
      <CalculatorSheet
        open={Boolean(calcTarget)}
        initialValue={calcTarget === 'pay' ? payAmtRaw : amountRaw}
        currency={lang === 'en' ? 'Ks' : 'ကျပ်'}
        lang={lang}
        onApply={(val) => {
          if (calcTarget === 'pay') setPayAmtRaw(val);
          else setAmountRaw(val);
        }}
        onClose={() => setCalcTarget(null)}
      />
    </div>
  );
};

// --- 4. Savings Goals Manager ---
const ProgressRing: React.FC<{ percent: number; color: string }> = ({ percent, color }) => {
  const r = 24;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, percent));
  const dash = (clamped / 100) * c;
  return (
    <svg width="60" height="60" className="shrink-0 -rotate-90">
      <circle cx="30" cy="30" r={r} fill="none" stroke="#1B2A47" strokeWidth="6" />
      <circle cx="30" cy="30" r={r} fill="none" stroke={color} strokeWidth="6" strokeDasharray={`${dash} ${c}`} strokeLinecap="round" />
    </svg>
  );
};

export const SavingsManager: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, lang, totalSavings, saveGoal, deleteGoal, contributeGoal } = useFinance();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [name, setName] = useState('');
  const [targetRaw, setTargetRaw] = useState('');
  const [savedRaw, setSavedRaw] = useState('0');
  const [deadline, setDeadline] = useState(todayDateStr());
  const [color, setColor] = useState('#22D3EE');

  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribType, setContribType] = useState<'deposit' | 'withdraw'>('deposit');
  const [contribAmtRaw, setContribAmtRaw] = useState('');
  const [contribWalletId, setContribWalletId] = useState(data.wallets[0]?.id || '');
  const [deleting, setDeleting] = useState<SavingsGoal | null>(null);
  const [calcTarget, setCalcTarget] = useState<null | 'target' | 'saved' | 'contrib'>(null);
  const [goalWarn, setGoalWarn] = useState<{ goalId: string; type: 'deposit' | 'withdraw'; amt: number; msg: string } | null>(null);

  const fmtMoney = (n: number) => formatMoney(n, lang);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const target = safeParseNumber(targetRaw);
    if (!name.trim() || target <= 0) return;
    saveGoal({
      name: name.trim(),
      targetAmount: target,
      savedAmount: Math.max(0, safeParseNumber(savedRaw)),
      deadline,
      color,
      icon: 'savings',
      walletId: data.wallets[0]?.id,
    });
    setSheetOpen(false);
    setName('');
    setTargetRaw('');
    setSavedRaw('0');
  };

  const handleContrib = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal) return;
    const amt = safeParseNumber(contribAmtRaw);
    if (amt <= 0 || !contribWalletId) return;
    const warn = checkGoalContributionWarning(contribGoal, contribType, amt);
    if (warn.kind === 'over_withdraw') {
      const capped = Math.max(0, contribGoal.savedAmount);
      setGoalWarn({
        goalId: contribGoal.id,
        type: contribType,
        amt: capped,
        msg: `${getText(lang, 'goalOverWithdrawWarn')} (${fmtMoney(capped)})`,
      });
      return;
    }
    if (warn.kind === 'over_target') {
      setGoalWarn({
        goalId: contribGoal.id,
        type: contribType,
        amt,
        msg: `${getText(lang, 'goalOverDepositWarn')} (+${fmtMoney(warn.diff)})`,
      });
      return;
    }
    contributeGoal(contribGoal.id, contribType, amt, contribWalletId);
    setContribGoal(null);
    setContribAmtRaw('');
  };

  return (
    <div className="space-y-4">
      <SubHeader title={getText(lang, 'savingsGoals')} onBack={onBack} actionLabel={getText(lang, 'add')} onAction={() => setSheetOpen(true)} />
      <div className="rounded-[24px] bg-gradient-to-r from-[#122544] to-[#0F1C33] border border-cyan-400/20 p-5">
        <div className="text-xs text-[#9BB0C9]">{lang === 'en' ? 'Total Saved' : 'စုစုပေါင်း စုငွေ'}</div>
        <div className={`text-2xl font-bold tabular-nums mt-1 ${getAmountToneClass(totalSavings, 'text-[#F1F5F9]', 'text-[#CBD5E1]')}`}>{fmtMoney(totalSavings)}</div>
      </div>

      {data.savingsGoals.length === 0 ? (
        <EmptyState icon={<MSym name="savings" size={28} />} title={lang === 'en' ? 'No savings goals yet' : 'စုငွေပန်းတိုင် မရှိသေးပါ'} description={lang === 'en' ? 'Create a goal and contribute from any wallet.' : 'ပန်းတိုင်အသစ် ဖန်တီးပြီး ပိုက်ဆံအိတ်မှ စုဆောင်းနိုင်ပါသည်။'} />
      ) : (
        <div className="space-y-3">
          {data.savingsGoals.map((g) => {
            const pct = g.targetAmount > 0 ? Math.min(100, Math.round((g.savedAmount / g.targetAmount) * 100)) : 0;
            const daysLeft = daysBetween(todayDateStr(), g.deadline);
            return (
              <div key={g.id} className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 space-y-3">
                <div className="flex items-center gap-3.5">
                  <div className="relative flex items-center justify-center">
                    <ProgressRing percent={pct} color={g.color} />
                    <span className="absolute text-[11px] font-bold text-[#E8EFF8] tabular-nums">{pct}%</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#E8EFF8] truncate">{g.name}</div>
                    <div className="text-xs text-[#9BB0C9] tabular-nums mt-0.5">{fmtMoney(g.savedAmount)} / {fmtMoney(g.targetAmount)}</div>
                    <div className="text-[11px] text-[#6C82A0] mt-0.5">
                      {daysLeft >= 0 ? (lang === 'en' ? `${daysLeft} days left` : `နောက်ထပ် ${daysLeft} ရက်ကျန်`) : (lang === 'en' ? 'Past due' : 'ရက်လွန်')} · {lang === 'en' ? g.deadline : formatBurmeseDate(g.deadline)}
                    </div>
                  </div>
                  <button type="button" onClick={() => setDeleting(g)} aria-label={getText(lang, 'delete')} className="p-2 rounded-xl text-rose-300 hover:bg-rose-500/15 shrink-0">
                    <MSym name="delete" size={17} />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => { setContribGoal(g); setContribType('deposit'); setContribWalletId(data.wallets[0]?.id || ''); }} className="min-h-[38px] rounded-xl bg-cyan-400/15 text-cyan-200 text-xs font-semibold">
                    {lang === 'en' ? '+ Add' : '+ ငွေထည့်မည်'}
                  </button>
                  <button type="button" onClick={() => { setContribGoal(g); setContribType('withdraw'); setContribWalletId(data.wallets[0]?.id || ''); }} className="min-h-[38px] rounded-xl bg-slate-400/10 text-[#CBD5E1] text-xs font-semibold">
                    {lang === 'en' ? '− Withdraw' : '− ထုတ်ယူမည်'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={lang === 'en' ? 'New Savings Goal' : 'စုငွေပန်းတိုင် အသစ်'}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Goal Name *' : 'ပန်းတိုင်အမည် *'}</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5 flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Target Amount (Ks) *' : 'ရည်မှန်းပမာဏ (ကျပ်) *'}</label>
              <input type="number" inputMode="decimal" value={targetRaw} onChange={(e) => setTargetRaw(e.target.value)} placeholder="1000000" className="w-full bg-transparent text-xl font-bold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none" />
            </div>
            <button type="button" onClick={() => setCalcTarget('target')} aria-label={getText(lang, 'calculatorTitle')} className="h-10 w-10 rounded-xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 flex items-center justify-center shrink-0 hover:bg-cyan-400/25">
              <MSym name="calculate" size={19} />
            </button>
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5 flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Already Saved (Ks)' : 'လက်ရှိစုထားငွေ (ကျပ်)'}</label>
              <input type="number" inputMode="decimal" value={savedRaw} onChange={(e) => setSavedRaw(e.target.value)} className="w-full bg-transparent text-base font-semibold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none" />
            </div>
            <button type="button" onClick={() => setCalcTarget('saved')} aria-label={getText(lang, 'calculatorTitle')} className="h-9 w-9 rounded-xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 flex items-center justify-center shrink-0 hover:bg-cyan-400/25">
              <MSym name="calculate" size={17} />
            </button>
          </div>
          <label className="block rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <span className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Target Date' : 'ရည်မှန်းရက်စွဲ'}</span>
            <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </label>
          <div className="flex flex-wrap gap-2 py-1">
            {PALETTE_COLORS.slice(0, 7).map((c) => (
              <button key={c} type="button" onClick={() => setColor(c)} className={`h-7 w-7 rounded-full border-2 ${color === c ? 'border-white' : 'border-transparent'}`} style={{ backgroundColor: c }} />
            ))}
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold">{getText(lang, 'save')}</button>
        </form>
      </BottomSheet>

      <BottomSheet open={Boolean(contribGoal)} onClose={() => setContribGoal(null)} title={contribType === 'deposit' ? (lang === 'en' ? 'Add to Savings' : 'စုငွေ ထည့်သွင်းရန်') : (lang === 'en' ? 'Withdraw from Savings' : 'စုငွေ ထုတ်ယူရန်')}>
        <form onSubmit={handleContrib} className="space-y-3.5">
          <div className="text-xs text-[#9BB0C9]">{contribGoal?.name}</div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5 flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Amount (Ks)' : 'ပမာဏ (ကျပ်)'}</label>
              <input type="number" inputMode="decimal" value={contribAmtRaw} onChange={(e) => setContribAmtRaw(e.target.value)} placeholder="50000" className="w-full bg-transparent text-xl font-bold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none" />
            </div>
            <button type="button" onClick={() => setCalcTarget('contrib')} aria-label={getText(lang, 'calculatorTitle')} className="h-10 w-10 rounded-xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 flex items-center justify-center shrink-0 hover:bg-cyan-400/25">
              <MSym name="calculate" size={19} />
            </button>
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Linked Wallet' : 'ချိတ်ဆက်မည့် ပိုက်ဆံအိတ်'}</label>
            <select value={contribWalletId} onChange={(e) => setContribWalletId(e.target.value)} className="w-full bg-[#16243D] text-sm text-[#E8EFF8] mt-1 focus:outline-none">
              {data.wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold">{getText(lang, 'confirm')}</button>
        </form>
      </BottomSheet>

      <ConfirmDialog open={Boolean(deleting)} title={lang === 'en' ? 'Delete Savings Goal' : 'စုငွေပန်းတိုင် ဖျက်ရန်'} message={lang === 'en' ? `Delete "${deleting?.name || ''}"?` : `"${deleting?.name || ''}" ကို ဖျက်မည်လား?`} onConfirm={() => deleting && deleteGoal(deleting.id)} onCancel={() => setDeleting(null)} />
      <ConfirmDialog
        open={Boolean(goalWarn)}
        title={getText(lang, 'overpayWarningTitle')}
        message={goalWarn?.msg || ''}
        confirmLabel={getText(lang, 'saveAnyway')}
        onConfirm={() => {
          if (goalWarn && goalWarn.amt > 0) {
            contributeGoal(goalWarn.goalId, goalWarn.type, goalWarn.amt, contribWalletId);
          }
          setGoalWarn(null);
          setContribGoal(null);
          setContribAmtRaw('');
        }}
        onCancel={() => setGoalWarn(null)}
      />
      <CalculatorSheet
        open={Boolean(calcTarget)}
        initialValue={calcTarget === 'target' ? targetRaw : calcTarget === 'saved' ? savedRaw : contribAmtRaw}
        currency={lang === 'en' ? 'Ks' : 'ကျပ်'}
        lang={lang}
        onApply={(val) => {
          if (calcTarget === 'target') setTargetRaw(val);
          else if (calcTarget === 'saved') setSavedRaw(val);
          else setContribAmtRaw(val);
        }}
        onClose={() => setCalcTarget(null)}
      />
    </div>
  );
};
