import React, { useMemo, useState } from 'react';
import { Transaction, TransactionType } from '../types';
import { useFinance } from '../context/FinanceContext';
import { formatBurmeseDate, formatMoney } from '../utils/format';
import { isDateInRange } from '../utils/period';
import { PeriodSwitcher, TransactionRow } from './SharedFinance';
import { BottomSheet, ConfirmDialog, EmptyState } from './UI';
import { DynamicIcon, WalletIconChip } from '../utils/icons';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';

export const TransactionsView: React.FC<{
  onEditTx: (tx: Transaction) => void;
  onDuplicateTx: (tx: Transaction) => void;
  onAddNew: () => void;
  onOpenQuickAdd: () => void;
  onOpenBulkAdd: () => void;
}> = ({ onEditTx, onDuplicateTx, onAddNew, onOpenQuickAdd, onOpenBulkAdd }) => {
  const { data, currentPeriod, lang, bulkDeleteTransactions, bulkUpdateTransactions } = useFinance();

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [walletFilter, setWalletFilter] = useState<string>('');
  const [tagFilter, setTagFilter] = useState<string>('');
  const [scopeAllPeriods, setScopeAllPeriods] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // Bulk selection state
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkSheet, setBulkSheet] = useState<null | 'category' | 'wallet' | 'tag'>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const fmtMoney = (n: number) => formatMoney(n, lang);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...data.transactions]
      .filter((tx) => {
        if (!scopeAllPeriods && !isDateInRange(tx.date, currentPeriod)) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (walletFilter && tx.walletId !== walletFilter && tx.toWalletId !== walletFilter) return false;
        if (tagFilter && !tx.tagIds.includes(tagFilter)) return false;
        if (!q) return true;
        const wName = data.wallets.find((w) => w.id === tx.walletId)?.name.toLowerCase() || '';
        const cName = tx.categoryId ? data.categories.find((c) => c.id === tx.categoryId)?.name.toLowerCase() || '' : '';
        const tNames = tx.tagIds
          .map((id) => data.tags.find((t) => t.id === id)?.name.toLowerCase() || '')
          .join(' ');
        return (
          (tx.note || '').toLowerCase().includes(q) ||
          (tx.transactionNo || tx.txNo || '').toLowerCase().includes(q) ||
          wName.includes(q) ||
          cName.includes(q) ||
          tNames.includes(q) ||
          String(tx.amount).includes(q.replace(/,/g, ''))
        );
      })
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  }, [data, currentPeriod, scopeAllPeriods, typeFilter, walletFilter, tagFilter, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of filtered) {
      const list = map.get(tx.date) || [];
      list.push(tx);
      map.set(tx.date, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) + (walletFilter ? 1 : 0) + (tagFilter ? 1 : 0) + (scopeAllPeriods ? 1 : 0);

  const totals = useMemo(() => {
    let inc = 0,
      exp = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') inc += tx.amount;
      else if (tx.type === 'expense') exp += tx.amount;
    }
    return { inc, exp };
  }, [filtered]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exitBulkMode = () => {
    setBulkMode(false);
    setSelectedIds(new Set());
    setBulkSheet(null);
  };

  const selectedArray = useMemo(() => Array.from(selectedIds), [selectedIds]);
  const allFilteredSelected = filtered.length > 0 && filtered.every((t) => selectedIds.has(t.id));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h1 className="text-lg font-bold text-[#E8EFF8]">
          {lang === 'en' ? 'Transactions' : 'မှတ်တမ်းများ'}
        </h1>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenQuickAdd}
            aria-label={lang === 'en' ? 'Quick Add' : 'အမြန်ထည့်'}
            title={lang === 'en' ? 'Quick Add' : 'အမြန်ထည့်'}
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-[#101C32] text-cyan-300 border border-cyan-400/25 hover:bg-[#15233E] flex items-center justify-center shrink-0"
          >
            <MSym name="bolt" size={18} filled />
          </button>
          <button
            type="button"
            onClick={onOpenBulkAdd}
            aria-label={lang === 'en' ? 'Bulk Add' : 'စုပြုံထည့်'}
            title={lang === 'en' ? 'Bulk Add' : 'စုပြုံထည့်'}
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-[#101C32] text-[#CBD5E1] border border-[rgba(148,163,184,0.16)] hover:bg-[#15233E] flex items-center justify-center shrink-0"
          >
            <MSym name="playlist_add" size={19} />
          </button>
          <button
            type="button"
            onClick={() => (bulkMode ? exitBulkMode() : setBulkMode(true))}
            className={`min-h-[44px] px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
              bulkMode
                ? 'bg-cyan-400 text-[#061220] border-cyan-400'
                : 'bg-[#101C32] text-[#CBD5E1] border-[rgba(148,163,184,0.16)] hover:bg-[#15233E]'
            }`}
          >
            <MSym name={bulkMode ? 'close' : 'check_box'} size={16} />
            {bulkMode ? getText(lang, 'cancel') : getText(lang, 'bulkSelect')}
          </button>
          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            className={`min-h-[44px] px-3.5 rounded-2xl text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
              activeFilterCount > 0
                ? 'bg-cyan-400/15 text-cyan-200 border-cyan-400/40'
                : 'bg-[#101C32] text-[#CBD5E1] border-[rgba(148,163,184,0.16)] hover:bg-[#15233E]'
            }`}
          >
            <MSym name="tune" size={16} />
            {getText(lang, 'filter')}
            {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
        </div>
      </div>

      {bulkMode && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-cyan-400/10 border border-cyan-400/30 px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-cyan-100 tabular-nums">
            {getText(lang, 'bulkSelected')}: {selectedIds.size}
          </span>
          <button
            type="button"
            onClick={() => {
              if (allFilteredSelected) setSelectedIds(new Set());
              else setSelectedIds(new Set(filtered.map((t) => t.id)));
            }}
            className="text-cyan-300 font-semibold flex items-center gap-1 hover:text-cyan-200"
          >
            <MSym name="select_all" size={16} />
            {allFilteredSelected ? getText(lang, 'bulkClear') : getText(lang, 'bulkSelectAll')}
          </button>
        </div>
      )}

      {/* Search */}
      <div className="flex items-center gap-2.5 min-h-[46px] px-4 rounded-2xl bg-[#0F1A2E] border border-slate-400/15 focus-within:border-cyan-400/55 transition-colors">
        <MSym name="search" size={19} className="text-cyan-300 shrink-0" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={getText(lang, 'searchHomePlaceholder')}
          className="w-full min-w-0 bg-transparent text-sm text-[#E8EFF8] placeholder:text-[#6C82A0] focus:outline-none"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label={getText(lang, 'close')} className="text-slate-400 hover:text-slate-100">
            <MSym name="close" size={18} />
          </button>
        )}
      </div>

      {!scopeAllPeriods && <PeriodSwitcher compact />}

      {/* Compact summary strip */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 px-4 py-3 min-w-0">
          <div className="text-xs text-[#B4C6DC] truncate">
            {getText(lang, 'income')} ({filtered.filter((t) => t.type === 'income').length})
          </div>
          <div className="text-sm sm:text-base font-bold text-emerald-400 tabular-nums mt-0.5 truncate">
            {Math.round(totals.inc) > 0 ? `+${fmtMoney(totals.inc)}` : fmtMoney(totals.inc)}
          </div>
        </div>
        <div className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 px-4 py-3 min-w-0">
          <div className="text-xs text-[#B4C6DC] truncate">
            {getText(lang, 'expense')} ({filtered.filter((t) => t.type === 'expense').length})
          </div>
          <div className="text-sm sm:text-base font-bold text-rose-400 tabular-nums mt-0.5 truncate">
            {Math.round(totals.exp) > 0 ? `-${fmtMoney(totals.exp)}` : fmtMoney(totals.exp)}
          </div>
        </div>
      </div>

      {/* Grouped list */}
      {grouped.length === 0 ? (
        <EmptyState
          icon={<MSym name="filter_list" size={28} />}
          title={lang === 'en' ? 'No matching records' : 'မှတ်တမ်း မတွေ့ရှိပါ'}
          description={
            lang === 'en'
              ? 'No transactions match the selected filter or period.'
              : 'ရွေးချယ်ထားသော စစ်ထုတ်မှု သို့မဟုတ် ကာလအတွင်း မှတ်တမ်း မရှိသေးပါ။'
          }
          actionLabel={getText(lang, 'addRecord')}
          onAction={onAddNew}
        />
      ) : (
        <div className="space-y-3">
          {grouped.map(([dateKey, items]) => {
            const dayInc = items.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
            const dayExp = items.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
            return (
              <section key={dateKey} className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-400/10 bg-[#132038]/60">
                  <span className="text-xs font-semibold text-[#CBD5E1] truncate">
                    {lang === 'en' ? dateKey : formatBurmeseDate(dateKey)}
                  </span>
                  <span className="text-xs tabular-nums text-[#B4C6DC] whitespace-nowrap">
                    {dayInc > 0 && <span className="text-emerald-400 mr-2">+{dayInc.toLocaleString()}</span>}
                    {dayExp > 0 && <span className="text-rose-400">-{dayExp.toLocaleString()}</span>}
                  </span>
                </div>
                <div className="divide-y divide-slate-400/10">
                  {items.map((tx) => (
                    <TransactionRow
                      key={tx.id}
                      tx={tx}
                      selectable={bulkMode}
                      selected={selectedIds.has(tx.id)}
                      onToggleSelect={() => toggleSelect(tx.id)}
                      onClick={() => onEditTx(tx)}
                      onDuplicate={onDuplicateTx}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Filter Bottom Sheet */}
      <BottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title={lang === 'en' ? 'Filter Transactions' : 'စစ်ထုတ်မှု ရွေးချယ်ရန်'}
      >
        <div className="space-y-5">
          <div>
            <div className="text-xs text-[#9BB0C9] mb-2">{lang === 'en' ? 'Range' : 'ကာလ'}</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScopeAllPeriods(false)}
                className={`min-h-[42px] rounded-xl text-xs font-medium border ${
                  !scopeAllPeriods ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200' : 'bg-[#16243D] border-slate-400/15 text-[#CBD5E1]'
                }`}
              >
                {lang === 'en' ? 'Current Period' : 'လက်ရှိကာလသာ'}
              </button>
              <button
                type="button"
                onClick={() => setScopeAllPeriods(true)}
                className={`min-h-[42px] rounded-xl text-xs font-medium border ${
                  scopeAllPeriods ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200' : 'bg-[#16243D] border-slate-400/15 text-[#CBD5E1]'
                }`}
              >
                {lang === 'en' ? 'All Records' : 'မှတ်တမ်းအားလုံး'}
              </button>
            </div>
          </div>

          <div>
            <div className="text-xs text-[#9BB0C9] mb-2">{lang === 'en' ? 'Type' : 'အမျိုးအစားပုံစံ'}</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'all', label: getText(lang, 'all') },
                  { id: 'expense', label: getText(lang, 'expense') },
                  { id: 'income', label: getText(lang, 'income') },
                  { id: 'transfer', label: getText(lang, 'transfer') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTypeFilter(opt.id)}
                  className={`min-h-[42px] rounded-xl text-xs font-medium border flex items-center justify-center gap-1.5 ${
                    typeFilter === opt.id ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200' : 'bg-[#16243D] border-slate-400/15 text-[#CBD5E1]'
                  }`}
                >
                  {typeFilter === opt.id && <MSym name="check" size={16} />}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-[#9BB0C9] mb-2">{getText(lang, 'wallets')}</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setWalletFilter('')}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-medium border ${
                  !walletFilter ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200' : 'bg-[#16243D] border-slate-400/15 text-[#CBD5E1]'
                }`}
              >
                {getText(lang, 'all')}
              </button>
              {data.wallets.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWalletFilter(w.id)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-medium border flex items-center gap-1.5 ${
                    walletFilter === w.id ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200' : 'bg-[#16243D] border-slate-400/15 text-[#CBD5E1]'
                  }`}
                >
                  <WalletIconChip wallet={w} sizeClass="h-5 w-5" roundedClass="rounded-md" iconSize={13} filled />
                  {w.name}
                </button>
              ))}
            </div>
          </div>

          {data.tags.length > 0 && (
            <div>
              <div className="text-xs text-[#9BB0C9] mb-2">{getText(lang, 'tags')}</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setTagFilter('')}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-medium border ${
                    !tagFilter ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200' : 'bg-[#16243D] border-slate-400/15 text-[#CBD5E1]'
                  }`}
                >
                  {getText(lang, 'all')}
                </button>
                {data.tags.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTagFilter(t.id)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-medium border ${
                      tagFilter === t.id ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200' : 'bg-[#16243D] border-slate-400/15 text-[#CBD5E1]'
                    }`}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setTypeFilter('all');
                setWalletFilter('');
                setTagFilter('');
                setScopeAllPeriods(false);
              }}
              className="flex-1 min-h-[44px] rounded-2xl bg-slate-400/10 text-[#CBD5E1] text-xs font-semibold hover:bg-slate-400/20"
            >
              {getText(lang, 'reset')}
            </button>
            <button
              type="button"
              onClick={() => setFilterSheetOpen(false)}
              className="flex-1 min-h-[44px] rounded-2xl bg-cyan-400 text-[#061220] text-xs font-bold hover:bg-cyan-300"
            >
              {getText(lang, 'apply')}
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Sticky Bulk Action Bar */}
      {bulkMode && selectedIds.size > 0 && (
        <div className="fixed bottom-[136px] lg:bottom-20 inset-x-0 z-30 flex justify-center px-3 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#0D1A30]/95 backdrop-blur-md border border-cyan-400/35 shadow-2xl shadow-black/50 max-w-full overflow-x-auto">
            <button
              type="button"
              onClick={() => setBulkSheet('category')}
              className="min-h-[38px] px-2.5 rounded-xl bg-[#16243D] text-[#E8EFF8] text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <MSym name="category" size={15} className="text-cyan-300" />
              {getText(lang, 'bulkCategory')}
            </button>
            <button
              type="button"
              onClick={() => setBulkSheet('wallet')}
              className="min-h-[38px] px-2.5 rounded-xl bg-[#16243D] text-[#E8EFF8] text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <MSym name="account_balance_wallet" size={15} className="text-cyan-300" />
              {getText(lang, 'bulkWallet')}
            </button>
            <button
              type="button"
              onClick={() => setBulkSheet('tag')}
              className="min-h-[38px] px-2.5 rounded-xl bg-[#16243D] text-[#E8EFF8] text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <MSym name="label" size={15} className="text-cyan-300" />
              {getText(lang, 'bulkTag')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmBulkDelete(true)}
              className="min-h-[38px] px-2.5 rounded-xl bg-rose-500/20 border border-rose-400/35 text-rose-200 text-xs font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <MSym name="delete" size={15} />
              {getText(lang, 'delete')} ({selectedIds.size})
            </button>
          </div>
        </div>
      )}

      {/* Bulk Category Sheet */}
      <BottomSheet
        open={bulkSheet === 'category'}
        onClose={() => setBulkSheet(null)}
        title={getText(lang, 'bulkCategory')}
      >
        <div className="grid grid-cols-2 gap-2">
          {data.categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                bulkUpdateTransactions(selectedArray, { categoryId: c.id });
                exitBulkMode();
              }}
              className="min-h-[52px] p-3 rounded-2xl bg-[#16243D] border border-slate-400/12 hover:border-cyan-400/45 flex items-center gap-2 text-left"
            >
              <div className="h-9 w-9 rounded-2xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${c.color}24`, color: c.color }}>
                <DynamicIcon name={c.icon} size={19} filled />
              </div>
              <span className="text-xs text-[#E8EFF8] truncate">{c.name}</span>
            </button>
          ))}
        </div>
      </BottomSheet>

      {/* Bulk Wallet Sheet */}
      <BottomSheet
        open={bulkSheet === 'wallet'}
        onClose={() => setBulkSheet(null)}
        title={getText(lang, 'bulkWallet')}
      >
        <div className="space-y-2">
          {data.wallets.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => {
                bulkUpdateTransactions(selectedArray, { walletId: w.id });
                exitBulkMode();
              }}
              className="w-full min-h-[52px] p-3 rounded-2xl bg-[#16243D] border border-slate-400/12 hover:border-cyan-400/45 flex items-center gap-3 text-left"
            >
              <WalletIconChip wallet={w} sizeClass="h-10 w-10" roundedClass="rounded-2xl" iconSize={22} filled />
              <span className="text-sm text-[#E8EFF8] truncate">{w.name}</span>
            </button>
          ))}
        </div>
      </BottomSheet>

      {/* Bulk Tag Sheet */}
      <BottomSheet
        open={bulkSheet === 'tag'}
        onClose={() => setBulkSheet(null)}
        title={getText(lang, 'bulkTag')}
      >
        {data.tags.length === 0 ? (
          <p className="text-xs text-[#9BB0C9] py-6 text-center">
            {lang === 'en' ? 'No tags created yet.' : 'Tag မဖန်တီးရသေးပါ။'}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {data.tags.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  bulkUpdateTransactions(selectedArray, { tagIdAdd: t.id });
                  exitBulkMode();
                }}
                className="min-h-[42px] px-3.5 rounded-2xl bg-[#16243D] border border-slate-400/15 hover:border-cyan-400/45 text-xs font-medium text-[#E8EFF8] flex items-center gap-1.5"
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                {t.name}
              </button>
            ))}
          </div>
        )}
      </BottomSheet>

      <ConfirmDialog
        open={confirmBulkDelete}
        title={getText(lang, 'bulkDeleteTitle')}
        message={
          lang === 'en'
            ? `Delete ${selectedIds.size} selected transactions? You can undo from the snackbar or History.`
            : `ရွေးထားသော မှတ်တမ်း ${selectedIds.size} ခုကို ဖျက်မည်လား? Undo ဖြင့် ပြန်ယူနိုင်ပါသည်။`
        }
        confirmLabel={`${getText(lang, 'delete')} (${selectedIds.size})`}
        onConfirm={() => {
          bulkDeleteTransactions(selectedArray);
          setConfirmBulkDelete(false);
          exitBulkMode();
        }}
        onCancel={() => setConfirmBulkDelete(false)}
      />
    </div>
  );
};
