import React, { useRef, useState } from 'react';
import { Category, Tag, Wallet } from '../types';
import { useFinance } from '../context/FinanceContext';
import { formatBurmeseDateTime, formatMoney, getAmountToneClass, safeParseNumber } from '../utils/format';
import { DynamicIcon, PALETTE_COLORS, WalletIconChip } from '../utils/icons';
import {
  exportTransactionsToCsv,
  parseCsvImport,
  parseJsonImport,
  triggerFileDownload,
} from '../utils/importExport';
import { BottomSheet, ConfirmDialog, EmptyState, FieldPickerButton } from './UI';
import { IconPickerSheet } from './IconPickerSheet';
import { getAnimatedWalletIconMeta, isAnimatedWalletIcon } from './AnimatedWalletIcons';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';

const SectionHeader: React.FC<{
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

// --- 1. Wallets Manager ---
export const WalletsManager: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, lang, walletBalances, totalWalletBalance, saveWallet, deleteWallet, reconcileWalletBalance } = useFinance();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Wallet | null>(null);
  const [name, setName] = useState('');
  const [openingRaw, setOpeningRaw] = useState('0');
  const [icon, setIcon] = useState('wallet');
  const [color, setColor] = useState('#22D3EE');
  const [note, setNote] = useState('');
  const [pickerOpen, setPickerOpen] = useState<null | 'icon' | 'color'>(null);
  const [deleting, setDeleting] = useState<Wallet | null>(null);
  const [adjustWallet, setAdjustWallet] = useState<Wallet | null>(null);
  const [actualBalRaw, setActualBalRaw] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const fmtMoney = (n: number) => formatMoney(n, lang);

  const openNew = () => {
    setEditing(null);
    setName('');
    setOpeningRaw('0');
    setIcon('wallet');
    setColor('#22D3EE');
    setNote('');
    setErr(null);
    setSheetOpen(true);
  };

  const openEdit = (w: Wallet) => {
    setEditing(w);
    setName(w.name);
    setOpeningRaw(String(w.openingBalance));
    setIcon(w.icon && w.icon.trim() ? w.icon : 'account_balance_wallet');
    setColor(w.color);
    setNote(w.note || '');
    setErr(null);
    setSheetOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr(lang === 'en' ? 'Enter a wallet name.' : 'ပိုက်ဆံအိတ်အမည် ထည့်သွင်းပါ။');
      return;
    }
    saveWallet({
      id: editing?.id,
      name: name.trim(),
      icon: icon && icon.trim() ? icon.trim() : 'account_balance_wallet',
      color,
      openingBalance: safeParseNumber(openingRaw),
      note: note.trim(),
      updatedAt: new Date().toISOString(),
    });
    setSheetOpen(false);
  };

  return (
    <div>
      <SectionHeader title={getText(lang, 'wallets')} onBack={onBack} actionLabel={getText(lang, 'add')} onAction={openNew} />
      <div className="rounded-2xl bg-gradient-to-r from-[#15233E] to-[#101C32] border border-cyan-400/20 p-4 mb-4">
        <div className="text-xs text-[#9BB0C9]">{getText(lang, 'totalWalletBalance')}</div>
        <div className={`text-2xl font-bold tabular-nums mt-1 ${getAmountToneClass(totalWalletBalance, 'text-cyan-300', 'text-[#CBD5E1]')}`}>
          {fmtMoney(totalWalletBalance)}
        </div>
      </div>

      <div className="space-y-2.5">
        {data.wallets.map((w) => {
          const bal = walletBalances[w.id] ?? 0;
          return (
          <div key={w.id} className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <WalletIconChip wallet={w} sizeClass="h-11 w-11" roundedClass="rounded-2xl" iconSize={22} filled />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#E8EFF8] truncate">{w.name}</div>
                <div className="text-xs text-[#9BB0C9] tabular-nums">
                  {lang === 'en' ? 'Balance' : 'လက်ကျန်'}{' '}
                  <span className={`font-semibold ${getAmountToneClass(bal, 'text-emerald-400', 'text-[#CBD5E1]')}`}>
                    {fmtMoney(bal)}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setAdjustWallet(w);
                  setActualBalRaw(String(Math.round(bal)));
                  setAdjustNote('');
                }}
                aria-label={lang === 'en' ? 'Adjust balance' : 'လက်ကျန်ညှိရန်'}
                title={lang === 'en' ? 'Adjust Balance' : 'လက်ကျန်ညှိရန်'}
                className="min-h-[44px] px-2.5 rounded-xl bg-cyan-400/12 border border-cyan-400/25 text-cyan-200 text-xs font-semibold flex items-center gap-1 hover:bg-cyan-400/20"
              >
                <MSym name="tune" size={15} />
                <span className="hidden sm:inline">{lang === 'en' ? 'Adjust' : 'လက်ကျန်ညှိ'}</span>
              </button>
              <button type="button" onClick={() => openEdit(w)} aria-label={getText(lang, 'edit')} className="p-2 rounded-xl text-slate-300 hover:bg-slate-400/15">
                <MSym name="edit" size={18} />
              </button>
              <button type="button" onClick={() => setDeleting(w)} aria-label={getText(lang, 'delete')} className="p-2 rounded-xl text-rose-300 hover:bg-rose-500/15">
                <MSym name="delete" size={18} />
              </button>
            </div>
          </div>
          );
        })}
      </div>

      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={editing ? (lang === 'en' ? 'Edit Wallet' : 'ပိုက်ဆံအိတ် ပြင်ဆင်ရန်') : (lang === 'en' ? 'New Wallet' : 'ပိုက်ဆံအိတ် အသစ်')}>
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Name *' : 'အမည် *'}</label>
            <input type="text" value={name} onChange={(e) => { setName(e.target.value); setErr(null); }} placeholder="AYA Pay, CB Bank" className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Opening Balance (Ks)' : 'ကနဦး လက်ကျန်ငွေ (ကျပ်)'}</label>
            <input type="number" inputMode="decimal" value={openingRaw} onChange={(e) => setOpeningRaw(e.target.value)} className="w-full bg-transparent text-lg font-semibold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none" />
          </div>
          <FieldPickerButton
            label={lang === 'en' ? 'Icon' : 'အိုင်ကွန်'}
            valueText={
              isAnimatedWalletIcon(icon)
                ? (() => {
                    const m = getAnimatedWalletIconMeta(icon);
                    return m ? (lang === 'en' ? m.en : m.my) : icon;
                  })()
                : icon
            }
            accentColor={color}
            icon={
              <WalletIconChip
                wallet={{ id: editing?.id, name: name || editing?.name, icon, color }}
                sizeClass="h-7 w-7"
                roundedClass="rounded-lg"
                iconSize={18}
                filled
              />
            }
            onClick={() => setPickerOpen('icon')}
          />
          <FieldPickerButton label={lang === 'en' ? 'Color' : 'အရောင်'} valueText={color} accentColor={color} icon={<span className="h-4 w-4 rounded-full" style={{ backgroundColor: color }} />} onClick={() => setPickerOpen('color')} />
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Note' : 'မှတ်ချက်'}</label>
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder={lang === 'en' ? 'Optional' : 'ရွေးချယ်နိုင်သည်'} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </div>
          {err && <p className="text-xs text-rose-300">{err}</p>}
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300">{getText(lang, 'save')}</button>
        </form>
      </BottomSheet>

      <IconPickerSheet
        open={pickerOpen === 'icon'}
        value={icon}
        color={color}
        title={getText(lang, 'iconPickerTitle')}
        lang={lang}
        showAnimatedWallets
        defaultIcon={editing?.icon && editing.icon.trim() ? editing.icon : 'account_balance_wallet'}
        onSelect={(sym) => setIcon(sym)}
        onClose={() => setPickerOpen(null)}
      />

      <BottomSheet open={pickerOpen === 'color'} onClose={() => setPickerOpen(null)} title={lang === 'en' ? 'Select Color' : 'အရောင် ရွေးပါ'}>
        <div className="grid grid-cols-5 gap-3 py-2">
          {PALETTE_COLORS.map((c) => (
            <button key={c} type="button" onClick={() => { setColor(c); setPickerOpen(null); }} className="h-12 rounded-2xl flex items-center justify-center border border-white/10" style={{ backgroundColor: c }}>
              {color === c && <MSym name="check" size={20} className="text-[#061220]" />}
            </button>
          ))}
        </div>
      </BottomSheet>

      <BottomSheet
        open={Boolean(adjustWallet)}
        onClose={() => setAdjustWallet(null)}
        title={lang === 'en' ? 'Adjust Balance' : 'လက်ကျန်ညှိရန် (Adjust Balance)'}
      >
        {adjustWallet && (() => {
          const curBal = Math.round(walletBalances[adjustWallet.id] ?? 0);
          const actualBal = Number.isFinite(Number(actualBalRaw)) && actualBalRaw.trim() !== '' ? Math.round(Number(actualBalRaw)) : curBal;
          const diff = actualBal - curBal;
          return (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                reconcileWalletBalance(adjustWallet.id, actualBal, adjustNote);
                setAdjustWallet(null);
              }}
              className="space-y-3.5"
            >
              <div className="rounded-2xl bg-[#0B1426] border border-slate-400/12 px-4 py-3 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#9BB0C9]">{adjustWallet.name} · {lang === 'en' ? 'App Balance' : 'အက်ပ် လက်ကျန်'}</span>
                <span className="font-bold text-[#E8EFF8] tabular-nums">{fmtMoney(curBal)}</span>
              </div>
              <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
                <label className="text-[11px] text-[#9BB0C9]">
                  {lang === 'en' ? 'Actual Real Balance (Ks)' : 'အပြင် လက်ကျန်အစစ် (ကျပ်)'}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  value={actualBalRaw}
                  onChange={(e) => setActualBalRaw(e.target.value)}
                  className="w-full bg-transparent text-xl font-bold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none"
                />
              </div>
              <div className="rounded-2xl bg-[#0B1426] border border-slate-400/12 px-4 py-2.5 flex items-center justify-between text-xs">
                <span className="text-[#9BB0C9]">{lang === 'en' ? 'Adjustment Difference' : 'ကွာဟချက်'}</span>
                <span className={`font-bold tabular-nums ${diff > 0 ? 'text-emerald-400' : diff < 0 ? 'text-rose-400' : 'text-[#9BB0C9]'}`}>
                  {diff > 0 ? '+' : ''}{fmtMoney(diff)}
                </span>
              </div>
              <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
                <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Note (Optional)' : 'မှတ်ချက် (ထည့်နိုင်)'}</label>
                <input
                  type="text"
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder={lang === 'en' ? 'Cash count check' : 'လက်ကျန် စစ်ဆေးညှိနှိုင်းချက်'}
                  className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none"
                />
              </div>
              <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300">
                {getText(lang, 'confirm')}
              </button>
            </form>
          );
        })()}
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={lang === 'en' ? 'Delete Wallet' : 'ပိုက်ဆံအိတ် ဖျက်ရန်'}
        message={lang === 'en' ? `Delete "${deleting?.name || ''}"?` : `"${deleting?.name || ''}" ကို ဖျက်မည်လား?`}
        onConfirm={() => deleting && deleteWallet(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

// --- 2. Categories Manager ---
export const CategoriesManager: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, lang, saveCategory, deleteCategory } = useFinance();
  const [tab, setTab] = useState<'expense' | 'income'>('expense');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [icon, setIcon] = useState('tag');
  const [color, setColor] = useState('#22D3EE');
  const [pickerOpen, setPickerOpen] = useState<null | 'icon' | 'color'>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);

  const list = data.categories.filter((c) => c.type === tab);

  const openNew = () => {
    setEditing(null);
    setName('');
    setType(tab);
    setIcon('tag');
    setColor(tab === 'income' ? '#34D399' : '#FB7185');
    setSheetOpen(true);
  };

  const openEdit = (c: Category) => {
    setEditing(c);
    setName(c.name);
    setType(c.type);
    setIcon(c.icon);
    setColor(c.color);
    setSheetOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    saveCategory({ id: editing?.id, name: name.trim(), type, icon, color });
    setSheetOpen(false);
  };

  return (
    <div>
      <SectionHeader title={getText(lang, 'categories')} onBack={onBack} actionLabel={getText(lang, 'add')} onAction={openNew} />
      <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#0F1A2E] mb-4">
        <button type="button" onClick={() => setTab('expense')} className={`m3-state-layer min-h-[40px] rounded-full text-xs font-semibold transition-colors ${tab === 'expense' ? 'bg-rose-500/20 text-rose-200' : 'text-[var(--m3-on-surface-variant)]'}`}>
          {getText(lang, 'expense')} ({data.categories.filter((c) => c.type === 'expense').length})
        </button>
        <button type="button" onClick={() => setTab('income')} className={`m3-state-layer min-h-[40px] rounded-full text-xs font-semibold transition-colors ${tab === 'income' ? 'bg-emerald-500/20 text-emerald-200' : 'text-[var(--m3-on-surface-variant)]'}`}>
          {getText(lang, 'income')} ({data.categories.filter((c) => c.type === 'income').length})
        </button>
      </div>

      <div className="space-y-2">
        {list.map((c) => (
          <div key={c.id} className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: `${c.color}24`, color: c.color }}
              >
                <DynamicIcon name={c.icon} size={22} filled />
              </div>
              <span className="text-sm font-medium text-[#E8EFF8] truncate">{c.name}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button type="button" onClick={() => openEdit(c)} aria-label={getText(lang, 'edit')} className="p-2 rounded-xl text-slate-300 hover:bg-slate-400/15">
                <MSym name="edit" size={18} />
              </button>
              <button type="button" onClick={() => setDeleting(c)} aria-label={getText(lang, 'delete')} className="p-2 rounded-xl text-rose-300 hover:bg-rose-500/15">
                <MSym name="delete" size={18} />
              </button>
            </div>
          </div>
        ))}
        {list.length === 0 && (
          <EmptyState icon={<MSym name="category" size={28} />} title={lang === 'en' ? 'No categories yet' : 'အမျိုးအစား မရှိသေးပါ'} description={lang === 'en' ? 'Tap Add above to create one.' : 'အပေါ်ရှိ ထည့်မည် ခလုတ်ဖြင့် ဖန်တီးနိုင်ပါသည်။'} />
        )}
      </div>

      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={editing ? (lang === 'en' ? 'Edit Category' : 'အမျိုးအစား ပြင်ဆင်ရန်') : (lang === 'en' ? 'New Category' : 'အမျိုးအစား အသစ်')}>
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#16243D] border border-slate-400/15">
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`m3-state-layer min-h-[38px] rounded-full text-xs font-semibold transition-colors ${
                type === 'expense'
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                  : 'text-[var(--m3-on-surface-variant)]'
              }`}
            >
              {getText(lang, 'expense')}
            </button>
            <button
              type="button"
              onClick={() => setType('income')}
              className={`m3-state-layer min-h-[38px] rounded-full text-xs font-semibold transition-colors ${
                type === 'income'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  : 'text-[var(--m3-on-surface-variant)]'
              }`}
            >
              {getText(lang, 'income')}
            </button>
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Name *' : 'အမည် *'}</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={lang === 'en' ? 'Category name' : 'အမျိုးအစားအမည်'} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </div>
          <FieldPickerButton label={lang === 'en' ? 'Icon' : 'အိုင်ကွန်'} valueText={icon} accentColor={color} icon={<DynamicIcon name={icon} size={20} />} onClick={() => setPickerOpen('icon')} />
          <FieldPickerButton label={lang === 'en' ? 'Color' : 'အရောင်'} valueText={color} accentColor={color} icon={<span className="h-4 w-4 rounded-full" style={{ backgroundColor: color }} />} onClick={() => setPickerOpen('color')} />
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300">{getText(lang, 'save')}</button>
        </form>
      </BottomSheet>

      <IconPickerSheet
        open={pickerOpen === 'icon'}
        value={icon}
        color={color}
        title={getText(lang, 'iconPickerTitle')}
        lang={lang}
        onSelect={(sym) => setIcon(sym)}
        onClose={() => setPickerOpen(null)}
      />

      <BottomSheet open={pickerOpen === 'color'} onClose={() => setPickerOpen(null)} title={lang === 'en' ? 'Select Color' : 'အရောင် ရွေးပါ'}>
        <div className="grid grid-cols-5 gap-3 py-2">
          {PALETTE_COLORS.map((c) => (
            <button key={c} type="button" onClick={() => { setColor(c); setPickerOpen(null); }} className="h-12 rounded-2xl flex items-center justify-center border border-white/10" style={{ backgroundColor: c }}>
              {color === c && <MSym name="check" size={20} className="text-[#061220]" />}
            </button>
          ))}
        </div>
      </BottomSheet>

      <ConfirmDialog open={Boolean(deleting)} title={lang === 'en' ? 'Delete Category' : 'အမျိုးအစား ဖျက်ရန်'} message={lang === 'en' ? `Delete "${deleting?.name || ''}"?` : `"${deleting?.name || ''}" ကို ဖျက်မည်လား?`} onConfirm={() => deleting && deleteCategory(deleting.id)} onCancel={() => setDeleting(null)} />
    </div>
  );
};

// --- 3. Tags Manager (now with Rename / Edit!) ---
export const TagsManager: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, lang, saveTag, deleteTag } = useFinance();
  const [name, setName] = useState('');
  const [color, setColor] = useState('#22D3EE');
  const [editing, setEditing] = useState<Tag | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#22D3EE');
  const [deleting, setDeleting] = useState<Tag | null>(null);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    saveTag({ name: name.trim(), color });
    setName('');
  };

  const openEdit = (t: Tag) => {
    setEditing(t);
    setEditName(t.name);
    setEditColor(t.color);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editName.trim()) return;
    saveTag({ id: editing.id, name: editName.trim(), color: editColor });
    setEditing(null);
  };

  return (
    <div>
      <SectionHeader title={getText(lang, 'tags')} onBack={onBack} />
      <form onSubmit={handleAdd} className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 mb-4 space-y-3">
        <div className="flex gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={lang === 'en' ? 'New tag name (e.g., Travel)' : 'Tag အသစ်အမည် (ဥပမာ - ခရီးသွား)'}
            className="flex-1 min-w-0 min-h-[44px] rounded-2xl bg-[#16243D] border border-slate-400/15 px-3.5 text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400"
          />
          <button type="submit" className="min-h-[44px] px-4 rounded-2xl bg-cyan-400 text-[#061220] text-xs font-bold hover:bg-cyan-300 shrink-0">
            {getText(lang, 'add')}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {PALETTE_COLORS.slice(0, 8).map((c) => (
            <button key={c} type="button" onClick={() => setColor(c)} className={`h-7 w-7 rounded-full border-2 ${color === c ? 'border-white scale-110' : 'border-transparent'}`} style={{ backgroundColor: c }} aria-label={c} />
          ))}
        </div>
      </form>

      <div className="space-y-2">
        {data.tags.map((t) => {
          const count = data.transactions.filter((tx) => tx.tagIds.includes(t.id)).length;
          return (
            <div key={t.id} className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${t.color}24`, color: t.color }}
                >
                  <MSym name="label" size={20} filled />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#E8EFF8] truncate">{t.name}</div>
                  <div className="text-[11px] text-[#9BB0C9] tabular-nums">
                    {lang === 'en' ? `Used in ${count} records` : `မှတ်တမ်း ${count} ခုတွင် သုံးထား`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button type="button" onClick={() => openEdit(t)} aria-label={getText(lang, 'edit')} className="p-2 rounded-xl text-slate-300 hover:bg-slate-400/15">
                  <MSym name="edit" size={18} />
                </button>
                <button type="button" onClick={() => setDeleting(t)} aria-label={getText(lang, 'delete')} className="p-2 rounded-xl text-rose-300 hover:bg-rose-500/15">
                  <MSym name="delete" size={18} />
                </button>
              </div>
            </div>
          );
        })}
        {data.tags.length === 0 && (
          <EmptyState icon={<MSym name="label" size={28} />} title={lang === 'en' ? 'No tags yet' : 'Tag မရှိသေးပါ'} description={lang === 'en' ? 'Create tags to organize and filter records.' : 'မှတ်တမ်းများကို လွယ်ကူစွာ ရှာဖွေရန် Tag များ ဖန်တီးပါ။'} />
        )}
      </div>

      {/* Rename / Edit Tag Sheet */}
      <BottomSheet open={Boolean(editing)} onClose={() => setEditing(null)} title={lang === 'en' ? 'Edit Tag' : 'Tag ပြင်ဆင်ရန်'}>
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Tag Name *' : 'Tag အမည် *'}</label>
            <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-1 focus:outline-none" />
          </div>
          <div className="flex flex-wrap gap-2">
            {PALETTE_COLORS.slice(0, 8).map((c) => (
              <button key={c} type="button" onClick={() => setEditColor(c)} className={`h-8 w-8 rounded-full border-2 ${editColor === c ? 'border-white scale-110' : 'border-transparent'}`} style={{ backgroundColor: c }} aria-label={c} />
            ))}
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300">
            {getText(lang, 'save')}
          </button>
        </form>
      </BottomSheet>

      <ConfirmDialog open={Boolean(deleting)} title={lang === 'en' ? 'Delete Tag' : 'Tag ဖျက်ရန်'} message={lang === 'en' ? `Delete "${deleting?.name || ''}"?` : `"${deleting?.name || ''}" ကို ဖျက်မည်လား?`} onConfirm={() => deleting && deleteTag(deleting.id)} onCancel={() => setDeleting(null)} />
    </div>
  );
};

// --- 4. Change History + Undo ---
export const HistoryManager: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, lang, undoHistoryEntry } = useFinance();

  return (
    <div>
      <SectionHeader title={getText(lang, 'history')} onBack={onBack} />
      {data.history.length === 0 ? (
        <EmptyState icon={<MSym name="history" size={28} />} title={lang === 'en' ? 'No history yet' : 'မှတ်တမ်း မရှိသေးပါ'} description={lang === 'en' ? 'Create, edit, and delete actions will appear here.' : 'ထည့်သွင်းခြင်း၊ ပြင်ဆင်ခြင်း၊ ဖျက်ခြင်းများ ဤနေရာတွင် ပေါ်ပါမည်။'} />
      ) : (
        <div className="space-y-2.5">
          {data.history.map((h) => {
            const rawTrim = (h.summary || '').trim();
            let displaySummary = rawTrim;
            if (lang === 'my') {
              const onlyAmtMatch = rawTrim.match(/^([\d,]+(?:\.\d+)?)\s*(?:Ks|ကျပ်)$/i);
              if (h.action === 'delete' && onlyAmtMatch) {
                displaySummary = `ဖျက်ခဲ့သည် · ${onlyAmtMatch[1]} ကျပ်`;
              } else {
                displaySummary = rawTrim
                  .replace(/^Deleted\s*[·-]\s*/i, 'ဖျက်ခဲ့သည် · ')
                  .replace(/^Expense\s*[·-]\s*/i, 'အသုံးစရိတ် · ')
                  .replace(/^Income\s*[·-]\s*/i, 'ဝင်ငွေ · ')
                  .replace(/^Transfer\s*[·-]\s*/i, 'လွှဲပြောင်းမှု · ')
                  .replace(/\bKs\b/gi, 'ကျပ်');
                if (h.action === 'delete' && !/ဖျက်/.test(displaySummary)) {
                  displaySummary = `ဖျက်ခဲ့သည် · ${displaySummary}`;
                }
              }
            } else if (h.action === 'delete') {
              const onlyAmtMatch = rawTrim.match(/^([\d,]+(?:\.\d+)?)\s*(?:Ks|ကျပ်)$/i);
              if (onlyAmtMatch) {
                displaySummary = `Deleted · ${onlyAmtMatch[1]} Ks`;
              }
            }
            return (
            <div key={h.id} className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 p-4 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-[#E8EFF8] break-words">{displaySummary}</div>
                <div className="text-[11px] text-[#9BB0C9] mt-1 tabular-nums">
                  {lang === 'en' ? new Date(h.timestamp).toLocaleString() : formatBurmeseDateTime(h.timestamp)}
                  {h.undone ? (lang === 'en' ? ' · Undone' : ' · ပြန်ဖျက်ပြီး') : ''}
                </div>
              </div>
              {!h.undone && h.action !== 'import' && (
                <button
                  type="button"
                  onClick={() => undoHistoryEntry(h.id)}
                  className="min-h-[36px] px-3 rounded-xl bg-cyan-400/15 text-cyan-300 text-xs font-semibold flex items-center gap-1 hover:bg-cyan-400/25 shrink-0 whitespace-nowrap"
                >
                  <MSym name="undo" size={15} /> {getText(lang, 'undo')}
                </button>
              )}
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// --- 5. Import / Export (passed through Security Oversight) ---
export const ImportExportManager: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, lang, applyCsvImport, applyJsonImport, showSnackbar, runOversightCheck } = useFinance();
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [summaryModal, setSummaryModal] = useState<{
    title: string;
    imported: number;
    skipped: number;
    error?: string;
  } | null>(null);

  const handleExportCsv = async () => {
    const ov = await runOversightCheck({ action: 'export_csv', summary: `Export ${data.transactions.length} transactions to CSV` });
    if (!ov.allowed) {
      setSummaryModal({ title: getText(lang, 'novaBlockedTitle'), imported: 0, skipped: 0, error: ov.entry.reason });
      return;
    }
    const csv = exportTransactionsToCsv(data);
    triggerFileDownload(csv, `ngwe-sayin-transactions-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
    showSnackbar(lang === 'en' ? 'CSV file downloaded' : 'CSV ဖိုင် ဒေါင်းလုဒ်ဆွဲပြီးပါပြီ', 'success');
  };

  const handleExportJson = async () => {
    const ov = await runOversightCheck({ action: 'export_json', summary: 'Export backup JSON' });
    if (!ov.allowed) {
      setSummaryModal({ title: getText(lang, 'novaBlockedTitle'), imported: 0, skipped: 0, error: ov.entry.reason });
      return;
    }
    // Never include hidden notes, unlock sequence hashes, or PIN hashes in exported JSON backups
    const {
      hiddenNotes: _hn,
      ...restData
    } = data;
    const {
      hiddenNotesSequenceHash: _sh,
      hiddenNotesSequenceSalt: _ss,
      hiddenNotesSequenceLength: _sl,
      pinHash: _ph,
      pinSalt: _ps,
      ...safeSettings
    } = data.settings;
    void _hn; void _sh; void _ss; void _sl; void _ph; void _ps;
    const safeBackup = { ...restData, settings: safeSettings, oversightLog: data.oversightLog || [] };
    const payload = JSON.stringify(safeBackup, null, 2);
    triggerFileDownload(payload, `ngwe-sayin-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json;charset=utf-8;');
    showSnackbar(lang === 'en' ? 'JSON backup downloaded' : 'JSON အရန်ဖိုင် ဒေါင်းလုဒ်ဆွဲပြီးပါပြီ', 'success');
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result || '');
      const result = parseCsvImport(text, data);
      if (result.error) {
        setSummaryModal({ title: lang === 'en' ? 'CSV Import Error' : 'CSV တင်သွင်းမှု အမှား', imported: 0, skipped: 0, error: result.error });
        return;
      }
      const ov = await runOversightCheck({
        action: 'import_csv',
        itemCount: result.importedCount,
        summary: `Import CSV: ${result.importedCount} new, ${result.skippedCount} duplicate skipped`,
      });
      if (!ov.allowed) {
        setSummaryModal({ title: getText(lang, 'novaBlockedTitle'), imported: 0, skipped: 0, error: ov.entry.reason });
        return;
      }
      applyCsvImport(result);
      setSummaryModal({ title: lang === 'en' ? 'CSV Import Summary' : 'CSV တင်သွင်းမှု အနှစ်ချုပ်', imported: result.importedCount, skipped: result.skippedCount });
    };
    reader.readAsText(file);
  };

  const handleJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result || '');
      const result = parseJsonImport(text, data);
      if (result.error) {
        setSummaryModal({ title: lang === 'en' ? 'JSON Import Error' : 'JSON တင်သွင်းမှု အမှား', imported: 0, skipped: 0, error: result.error });
        return;
      }
      const ov = await runOversightCheck({
        action: 'import_json',
        itemCount: result.importedCount,
        summary: `Import JSON: ${result.importedCount} new, ${result.skippedCount} duplicate skipped`,
      });
      if (!ov.allowed) {
        setSummaryModal({ title: getText(lang, 'novaBlockedTitle'), imported: 0, skipped: 0, error: ov.entry.reason });
        return;
      }
      applyJsonImport(result);
      setSummaryModal({ title: lang === 'en' ? 'JSON Import Summary' : 'JSON တင်သွင်းမှု အနှစ်ချုပ်', imported: result.importedCount, skipped: result.skippedCount });
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      <SectionHeader title={getText(lang, 'importExport')} onBack={onBack} />

      <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#E8EFF8]">
          <MSym name="download" size={20} className="text-cyan-300" /> {lang === 'en' ? 'Export Data' : 'ဒေတာ ထုတ်ယူရန် (Export)'}
        </div>
        <p className="text-xs text-[#9BB0C9] leading-relaxed">
          {lang === 'en'
            ? 'CSV exports include UTF-8 BOM for proper Myanmar font rendering in Excel.'
            : 'CSV ဖိုင်တွင် မြန်မာစာ UTF-8 BOM ပါဝင်သောကြောင့် Excel တွင် ကောင်းမွန်စွာ ဖွင့်နိုင်ပါသည်။'}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button type="button" onClick={handleExportCsv} className="min-h-[48px] rounded-2xl bg-[#16243D] border border-slate-400/15 hover:border-cyan-400/40 text-sm font-medium text-[#E8EFF8] flex items-center justify-center gap-2">
            <MSym name="table_chart" size={20} className="text-emerald-400" /> {lang === 'en' ? 'Export CSV' : 'CSV ထုတ်ယူမည်'}
          </button>
          <button type="button" onClick={handleExportJson} className="min-h-[48px] rounded-2xl bg-[#16243D] border border-slate-400/15 hover:border-cyan-400/40 text-sm font-medium text-[#E8EFF8] flex items-center justify-center gap-2">
            <MSym name="data_object" size={20} className="text-cyan-300" /> {lang === 'en' ? 'Export JSON' : 'JSON အရန်သိမ်းမည်'}
          </button>
        </div>
      </section>

      <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#E8EFF8]">
          <MSym name="upload" size={20} className="text-cyan-300" /> {lang === 'en' ? 'Import Data' : 'ဒေတာ တင်သွင်းရန် (Import)'}
        </div>
        <p className="text-xs text-[#9BB0C9] leading-relaxed">
          {lang === 'en'
            ? 'Existing data is never wiped. Duplicate records are skipped automatically and counted in the summary.'
            : 'ရှိပြီးသား ဒေတာများကို ဘယ်တော့မှ မဖျက်ပါ။ ထပ်တူကျသော ဒေတာများကို အလိုအလျောက် ကျော်ပြီး အသစ်များကိုသာ ပေါင်းထည့်ပေးပါမည်။'}
        </p>
        <input ref={csvInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvFile} />
        <input ref={jsonInputRef} type="file" accept=".json,application/json" className="hidden" onChange={handleJsonFile} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button type="button" onClick={() => csvInputRef.current?.click()} className="min-h-[48px] rounded-2xl bg-cyan-400/15 border border-cyan-400/35 text-sm font-semibold text-cyan-200 flex items-center justify-center gap-2 hover:bg-cyan-400/20">
            <MSym name="table_chart" size={20} /> {lang === 'en' ? 'Import CSV' : 'CSV တင်သွင်းမည်'}
          </button>
          <button type="button" onClick={() => jsonInputRef.current?.click()} className="min-h-[48px] rounded-2xl bg-cyan-400/15 border border-cyan-400/35 text-sm font-semibold text-cyan-200 flex items-center justify-center gap-2 hover:bg-cyan-400/20">
            <MSym name="data_object" size={20} /> {lang === 'en' ? 'Import JSON' : 'JSON တင်သွင်းမည်'}
          </button>
        </div>
      </section>

      <BottomSheet open={Boolean(summaryModal)} onClose={() => setSummaryModal(null)} title={summaryModal?.title || 'Summary'}>
        {summaryModal && (
          <div className="space-y-4">
            {summaryModal.error ? (
              <p className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-2xl p-4">{summaryModal.error}</p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/25 p-4 text-center">
                  <div className="text-2xl font-bold text-emerald-400 tabular-nums">{summaryModal.imported}</div>
                  <div className="text-xs text-[#CBD5E1] mt-1">{lang === 'en' ? 'Imported' : 'တင်သွင်းပြီး'}</div>
                </div>
                <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-4 text-center">
                  <div className="text-2xl font-bold text-amber-300 tabular-nums">{summaryModal.skipped}</div>
                  <div className="text-xs text-[#CBD5E1] mt-1">{lang === 'en' ? 'Duplicates Skipped' : 'ထပ်တူကျ၍ ကျော်ပြီး'}</div>
                </div>
              </div>
            )}
            <button type="button" onClick={() => setSummaryModal(null)} className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold">
              OK
            </button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
