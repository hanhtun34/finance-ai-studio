import React, { useMemo, useState } from 'react';
import { MainTab, SubSection, Transaction, TransactionTemplate } from '../types';
import { useFinance } from '../context/FinanceContext';
import { daysBetween, formatMoney, formatNumber, formatShortBurmeseDate, getAmountToneClass, todayDateStr } from '../utils/format';
import { WalletIconChip } from '../utils/icons';
import { PeriodSwitcher, TransactionRow } from './SharedFinance';
import { AvatarDisplay } from './AvatarDisplay';
import { ConfirmDialog, EmptyState } from './UI';
import { MSym } from './MSym';
import { SpaceIconSVG } from './SpaceIcons';
import { getText } from '../i18n/translations';

export const HomeView: React.FC<{
  onEditTx: (tx: Transaction) => void;
  onDuplicateTx: (tx: Transaction) => void;
  onNavigate: (tab: MainTab, section?: SubSection) => void;
  onOpenReceiptScan: () => void;
  onOpenProfile: () => void;
  onOpenQuickAdd: (initial?: { template?: TransactionTemplate }) => void;
  onOpenBulkAdd: () => void;
  onOpenTemplates: () => void;
}> = ({
  onEditTx,
  onDuplicateTx,
  onNavigate,
  onOpenReceiptScan,
  onOpenProfile,
  onOpenQuickAdd,
  onOpenBulkAdd,
  onOpenTemplates,
}) => {
  const {
    data,
    lang,
    walletBalances,
    totalWalletBalance,
    periodIncome,
    periodExpense,
    netWorth,
    projectedEndBalance,
    budgetUsages,
    dueRecurringRules,
    postRecurringRule,
    totalReceivable,
    totalPayable,
    demoItemCount,
    loadDemoData,
    deleteDemoData,
    templates,
    lastTransaction,
    duplicateTransactionToday,
  } = useFinance();

  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDemoDeleteOpen, setConfirmDemoDeleteOpen] = useState(false);
  const [expandedWalletId, setExpandedWalletId] = useState<string | null>(null);
  const currency = lang === 'en' ? 'Ks' : 'ကျပ်';

  const fmtMoney = (n: number) => formatMoney(n, lang);
  const profileName = data.settings.profileName?.trim() || data.settings.syncAccountName?.trim() || getText(lang, 'appSubtitle');

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return [...data.transactions]
      .filter((tx) => {
        const walletName = data.wallets.find((w) => w.id === tx.walletId)?.name.toLowerCase() || '';
        const toWalletName = tx.toWalletId
          ? data.wallets.find((w) => w.id === tx.toWalletId)?.name.toLowerCase() || ''
          : '';
        const catName = tx.categoryId
          ? data.categories.find((c) => c.id === tx.categoryId)?.name.toLowerCase() || ''
          : '';
        const tagText = tx.tagIds
          .map((id) => data.tags.find((t) => t.id === id)?.name.toLowerCase() || '')
          .join(' ');
        const amtText = String(tx.amount);
        return (
          (tx.note || '').toLowerCase().includes(q) ||
          (tx.transactionNo || tx.txNo || '').toLowerCase().includes(q) ||
          catName.includes(q) ||
          walletName.includes(q) ||
          toWalletName.includes(q) ||
          tagText.includes(q) ||
          amtText.includes(q.replace(/,/g, ''))
        );
      })
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  }, [searchQuery, data]);

  const recentTx = useMemo(
    () =>
      [...data.transactions]
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
        .slice(0, 6),
    [data.transactions]
  );

  const overspentBudgets = budgetUsages.filter((b) => b.overspent);
  const dueDebts = useMemo(() => {
    const today = todayDateStr();
    return data.debts
      .filter((d) => !d.settled && d.amount - d.paidAmount > 0 && d.dueDate)
      .map((d) => ({ debt: d, diff: daysBetween(today, d.dueDate) }))
      .filter((x) => x.diff <= 3)
      .sort((a, b) => a.diff - b.diff);
  }, [data.debts]);

  return (
    <div className="space-y-4">
      {/* Profile greeting chip */}
      <button
        type="button"
        onClick={onOpenProfile}
        className="m3-state-layer w-full min-h-[56px] flex items-center justify-between gap-3 rounded-2xl bg-[#101C32] border border-[rgba(148,163,184,0.16)] hover:border-cyan-400/35 px-4 py-3 text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <AvatarDisplay
            avatarType={data.settings.avatarType}
            avatarIcon={data.settings.avatarIcon}
            avatarAnimatedId={data.settings.avatarAnimatedId}
            avatarPhotoDataUrl={data.settings.avatarPhotoDataUrl}
            avatarColor={data.settings.avatarColor}
            size={38}
            roundedClass="rounded-xl"
          />
          <div className="min-w-0">
            <div className="text-xs text-[#B4C6DC] leading-relaxed">
              {lang === 'en' ? 'Welcome back' : 'မင်္ဂလာပါ'}
            </div>
            <div className="text-sm font-bold text-[#F1F5F9] leading-relaxed truncate">{profileName}</div>
          </div>
        </div>
        <MSym name="chevron_right" size={18} className="text-slate-400 shrink-0" />
      </button>

      {/* Search bar at the very top of Home */}
      <div className="relative">
        <div className="flex items-center gap-2.5 min-h-[48px] px-4 rounded-2xl bg-[#0F1A2E] border border-slate-400/18 focus-within:border-cyan-400/60 transition-colors">
          <MSym name="search" size={20} className="text-cyan-300 shrink-0" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={getText(lang, 'searchHomePlaceholder')}
            aria-label={getText(lang, 'searchHomePlaceholder')}
            className="w-full min-w-0 bg-transparent text-sm text-[#E8EFF8] placeholder:text-[#8DA2BE] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={getText(lang, 'close')}
              className="p-1 rounded-full text-slate-400 hover:text-slate-100 shrink-0"
            >
              <MSym name="close" size={18} />
            </button>
          )}
        </div>
      </div>

      {/* Live Search Results */}
      {searchQuery.trim() ? (
        <section className="rounded-2xl bg-[#101C32] border border-[rgba(148,163,184,0.16)] p-4">
          <div className="flex items-center justify-between px-1 pb-2 text-xs text-[#9BB0C9]">
            <span>{getText(lang, 'searchResults')}</span>
            <span className="tabular-nums">
              {searchResults.length} {lang === 'en' ? 'items' : 'ခု'}
            </span>
          </div>
          {searchResults.length === 0 ? (
            <p className="text-center text-sm text-[#9BB0C9] py-8">{getText(lang, 'noSearchMatch')}</p>
          ) : (
            <div className="divide-y divide-slate-400/10">
              {searchResults.map((tx) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  onClick={() => onEditTx(tx)}
                  onDuplicate={onDuplicateTx}
                />
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          {/* 1. Hero Total Balance Card */}
          <section className="card-hero-elevated rounded-2xl bg-gradient-to-br from-[#15233E] via-[#101C32] to-[#0B1629] border border-[rgba(34,211,238,0.24)] p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-xs font-medium text-[#CBD5E1] leading-relaxed">{getText(lang, 'totalWalletBalance')}</h1>
                <div className={`mt-1 text-2xl sm:text-4xl font-bold tabular-nums tracking-tight break-words ${getAmountToneClass(totalWalletBalance, 'text-[#F1F5F9]', 'text-[#CBD5E1]')}`}>
                  {fmtMoney(totalWalletBalance)}
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenReceiptScan}
                className="m3-state-layer min-h-[44px] px-4 rounded-full bg-cyan-400 text-[#061220] hover:bg-cyan-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <MSym name="document_scanner" size={18} />
                {getText(lang, 'receiptScan')}
              </button>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-[#0B1426]/80 px-3 py-2.5 min-w-0">
                <div className="flex items-center gap-1 text-xs text-[#B4C6DC]">
                  <MSym name="south_west" size={14} className="text-emerald-400 shrink-0" />
                  <span className="truncate">{getText(lang, 'periodIncome')}</span>
                </div>
                <div className="mt-0.5 text-sm sm:text-lg font-semibold text-emerald-400 tabular-nums truncate">
                  {Math.round(periodIncome) > 0 ? `+${fmtMoney(periodIncome)}` : fmtMoney(periodIncome)}
                </div>
              </div>
              <div className="rounded-2xl bg-[#0B1426]/80 px-3 py-2.5 min-w-0">
                <div className="flex items-center gap-1 text-xs text-[#B4C6DC]">
                  <MSym name="north_east" size={14} className="text-rose-400 shrink-0" />
                  <span className="truncate">{getText(lang, 'periodExpense')}</span>
                </div>
                <div className="mt-0.5 text-sm sm:text-lg font-semibold text-rose-400 tabular-nums truncate">
                  {Math.round(periodExpense) > 0 ? `-${fmtMoney(periodExpense)}` : fmtMoney(periodExpense)}
                </div>
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-400/14 flex flex-wrap items-center justify-between gap-2 text-xs text-[#B4C6DC]">
              <span>
                {getText(lang, 'netWorth')}:{' '}
                <strong className={`tabular-nums ${getAmountToneClass(netWorth, 'text-emerald-400', 'text-[#CBD5E1]')}`}>
                  {fmtMoney(netWorth)}
                </strong>
              </span>
              <span>
                {getText(lang, 'projectedEnd')}:{' '}
                <strong className={`tabular-nums ${getAmountToneClass(projectedEndBalance, 'text-cyan-300', 'text-[#CBD5E1]')}`}>
                  {fmtMoney(projectedEndBalance)}
                </strong>
              </span>
            </div>
          </section>

          {/* 2. Wallets Section — Directly below Total Balance Card! */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-[#E8EFF8]">{getText(lang, 'wallets')}</h2>
              <button
                type="button"
                onClick={() => onNavigate('settings', 'wallets')}
                className="text-xs text-cyan-300 hover:text-cyan-200 font-medium flex items-center gap-0.5 shrink-0"
              >
                {getText(lang, 'manage')} <MSym name="chevron_right" size={16} />
              </button>
            </div>
            {data.wallets
              .filter((w) => (walletBalances[w.id] ?? 0) < 0)
              .map((w) => (
                <div
                  key={'neg-' + w.id}
                  role="alert"
                  className="mb-2 rounded-xl border border-amber-400/25 bg-amber-500/8 px-3 py-1.5 text-xs font-medium text-amber-200/90 leading-relaxed flex items-center gap-2"
                >
                  <MSym name="warning" size={14} className="text-amber-300 shrink-0" />
                  <span className="min-w-0 truncate">
                    {w.name}: <strong className="tabular-nums">{fmtMoney(walletBalances[w.id] ?? 0)}</strong> —{' '}
                    {lang === 'en' ? 'Negative balance, check entries' : 'လက်ကျန် အနှုတ်ဖြစ်နေသည်'}
                  </span>
                </div>
              ))}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 items-stretch">
              {data.wallets.map((w) => {
                const bal = walletBalances[w.id] ?? 0;
                const openingBal = w.openingBalance || 0;
                const netBal = bal - openingBal;
                const isExpanded = expandedWalletId === w.id;
                return (
                  <div
                    key={w.id}
                    className="card-wallet-elevated rounded-2xl bg-[#101C32] border border-[rgba(148,163,184,0.16)] hover:border-[rgba(34,211,238,0.32)] px-3 py-3 text-left min-w-0 h-full flex flex-col justify-start"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate('settings', 'wallets')}
                      className="w-full text-left min-w-0 active:opacity-85 transition-opacity duration-150"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <WalletIconChip wallet={w} sizeClass="h-9 w-9" roundedClass="rounded-xl" iconSize={20} filled />
                        <span className="text-[13px] font-semibold text-[#E8EFF8] truncate">{w.name}</span>
                      </div>
                      <div className={`mt-2 text-sm font-bold tabular-nums whitespace-nowrap overflow-hidden text-ellipsis ${getAmountToneClass(bal, 'text-emerald-400', 'text-[#E2E8F0]')}`}>
                        {fmtMoney(bal)}
                      </div>
                    </button>
                    <div className="mt-auto pt-2.5">
                      <div className="pt-2 border-t border-slate-400/12 flex items-center justify-between gap-1.5 min-w-0">
                        {bal < 0 ? (
                          <span className="text-xs font-semibold text-amber-300 whitespace-nowrap">
                            ⚠ {lang === 'en' ? 'Negative' : 'အနှုတ်'}
                          </span>
                        ) : (
                          <span className="text-xs text-emerald-300/90 inline-flex items-center gap-1 whitespace-nowrap">
                            <span aria-hidden="true">✓</span> {lang === 'en' ? 'Matched' : 'ကိုက်ညီ'}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedWalletId(isExpanded ? null : w.id);
                          }}
                          aria-expanded={isExpanded}
                          aria-label={lang === 'en' ? `Calculation details for ${w.name}` : `${w.name} တွက်ချက်မှု အသေးစိတ်`}
                          className="text-xs font-medium text-[#C5D5E8] hover:text-cyan-200 inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
                        >
                          <span>{lang === 'en' ? 'Calc' : 'တွက်ချက်မှု'}</span>
                          <MSym name={isExpanded ? 'expand_less' : 'expand_more'} size={15} />
                        </button>
                      </div>
                      {isExpanded && (
                        <div className="mt-2 pt-2 border-t border-slate-400/12 text-xs leading-relaxed text-[#D1DEEE] tabular-nums space-y-0.5">
                          <div>
                            {lang === 'en' ? 'Opening' : 'ကနဦး'}: <span className="text-[#F1F5F9]">{fmtMoney(openingBal)}</span>
                          </div>
                          <div>
                            {lang === 'en' ? 'Net' : 'အသားတင်'}:{' '}
                            <span className={netBal >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                              {netBal >= 0 ? '+' : '−'}{fmtMoney(Math.abs(netBal))}
                            </span>
                          </div>
                          <div className="font-semibold text-[#F1F5F9] inline-flex items-center gap-1 whitespace-nowrap">
                            <span>= {lang === 'en' ? 'Now' : 'လက်ရှိ'} {fmtMoney(bal)}</span>
                            <span className="text-emerald-400" aria-hidden="true">✓</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Fast Entry Strip (Quick Add / Repeat Last / Bulk Add / Templates) */}
          <section className="space-y-2">
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => onOpenQuickAdd()}
                className="m3-state-layer min-h-[52px] px-1 rounded-2xl bg-[#0F1A2E] border border-cyan-400/25 hover:border-cyan-400/50 flex flex-col items-center justify-center gap-0.5 text-cyan-200"
              >
                <MSym name="bolt" size={18} filled />
                <span className="text-xs font-semibold leading-tight truncate max-w-full">
                  {lang === 'en' ? 'Quick' : 'အမြန်'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (lastTransaction) duplicateTransactionToday(lastTransaction.id);
                  else onOpenQuickAdd();
                }}
                disabled={!lastTransaction}
                className="m3-state-layer min-h-[54px] px-1 rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 disabled:opacity-45 flex flex-col items-center justify-center gap-0.5 text-[#D1DEEE]"
              >
                <MSym name="replay" size={18} />
                <span className="text-xs font-medium leading-tight truncate max-w-full">
                  {lang === 'en' ? 'Repeat' : 'ထပ်ထည့်'}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenBulkAdd}
                className="m3-state-layer min-h-[54px] px-1 rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 flex flex-col items-center justify-center gap-0.5 text-[#D1DEEE]"
              >
                <MSym name="playlist_add" size={19} />
                <span className="text-xs font-medium leading-tight truncate max-w-full">
                  {lang === 'en' ? 'Bulk' : 'စုပြုံ'}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenTemplates}
                className="m3-state-layer min-h-[54px] px-1 rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 flex flex-col items-center justify-center gap-0.5 text-[#D1DEEE]"
              >
                <MSym name="bookmarks" size={17} />
                <span className="text-xs font-medium leading-tight truncate max-w-full">
                  {lang === 'en' ? 'Templates' : 'ပုံစံတူ'}
                </span>
              </button>
            </div>

            {templates.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {templates.slice(0, 10).map((tpl) => {
                  const w = tpl.walletId ? data.wallets.find((x) => x.id === tpl.walletId) : undefined;
                  const accent =
                    tpl.type === 'income'
                      ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
                      : tpl.type === 'transfer'
                      ? 'bg-cyan-500/12 border-cyan-400/30 text-cyan-200'
                      : 'bg-rose-500/12 border-rose-400/25 text-rose-100';
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => onOpenQuickAdd({ template: tpl })}
                      className={`min-h-[44px] px-3 rounded-full border text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 ${accent}`}
                    >
                      <MSym name="bolt" size={13} filled />
                      <span>{tpl.name}</span>
                      {tpl.amount ? (
                        <span className="tabular-nums opacity-85">{formatNumber(tpl.amount)}</span>
                      ) : null}
                      {w ? <span className="opacity-70">{w.name}</span> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Compact Sample Data Notice (visually secondary below balance & wallets) */}
          {demoItemCount > 0 && (
            <section
              className="rounded-2xl bg-[#101C32] border border-amber-400/25 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
              role="region"
              aria-label={getText(lang, 'demoBannerTitle')}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-xl bg-amber-400/12 text-amber-300 flex items-center justify-center shrink-0">
                  <MSym name="info" size={18} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-amber-100 leading-relaxed truncate">
                    {getText(lang, 'demoBannerTitle')}{' '}
                    <span className="tabular-nums text-amber-300/85">({demoItemCount})</span>
                  </div>
                  <div className="text-xs text-[#9BB0C9] leading-snug truncate">
                    {getText(lang, 'demoBannerDesc')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDemoDeleteOpen(true)}
                className="m3-state-layer min-h-[44px] px-3 rounded-xl bg-rose-500/14 border border-rose-400/35 hover:bg-rose-500/22 text-rose-200 text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
              >
                <MSym name="delete_sweep" size={16} />
                {getText(lang, 'deleteDemoData')}
              </button>
            </section>
          )}

          {/* 3. Period Switcher & Quick Overview Grid */}
          <div className="space-y-3">
            <PeriodSwitcher />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('settings', 'budgets')}
                className="m3-state-layer rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 p-3.5 text-left transition-colors flex flex-col justify-between min-w-0"
              >
                <div className="h-10 w-10 rounded-2xl flex items-center justify-center bg-cyan-400/16 text-cyan-300">
                  <MSym name="pie_chart" size={22} filled />
                </div>
                <div className="mt-2.5 min-w-0">
                  <div className="text-xs text-[#9BB0C9] truncate">{getText(lang, 'budgets')}</div>
                  <div className="text-sm font-semibold text-[#E8EFF8] tabular-nums mt-0.5 truncate">
                    {budgetUsages.length} {lang === 'en' ? '' : 'ခု'}
                    {overspentBudgets.length > 0 ? ` · ${lang === 'en' ? 'over' : 'ကျော်'} ${overspentBudgets.length}` : ''}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings', 'savings')}
                className="m3-state-layer rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 p-3.5 text-left transition-colors flex flex-col justify-between min-w-0"
              >
                <div className="h-10 w-10 rounded-2xl flex items-center justify-center bg-emerald-400/16 text-emerald-300">
                  <MSym name="savings" size={22} filled />
                </div>
                <div className="mt-2.5 min-w-0">
                  <div className="text-xs text-[#9BB0C9] truncate">{getText(lang, 'savingsGoals')}</div>
                  <div className="text-sm font-semibold text-[#E8EFF8] tabular-nums mt-0.5 truncate">
                    {data.savingsGoals.length} {lang === 'en' ? 'goals' : 'ခု'}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings', 'debts')}
                className="m3-state-layer rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 p-3.5 text-left transition-colors flex flex-col justify-between min-w-0"
              >
                <div className="h-10 w-10 rounded-2xl flex items-center justify-center bg-amber-400/16 text-amber-300">
                  <MSym name="account_balance_wallet" size={22} filled />
                </div>
                <div className="mt-2.5 min-w-0">
                  <div className="text-xs text-[#B4C6DC] truncate">{getText(lang, 'debtsShort')}</div>
                  <div className="text-xs font-semibold tabular-nums mt-0.5 leading-snug flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-1.5">
                    <span className="text-emerald-300 whitespace-nowrap">
                      {Math.round(totalReceivable) > 0 ? `+${formatNumber(totalReceivable)}` : '0'} {currency}
                    </span>
                    <span className="hidden sm:inline text-[#8DA2BE]" aria-hidden="true">/</span>
                    <span className="text-rose-300 whitespace-nowrap">
                      {Math.round(totalPayable) > 0 ? `-${formatNumber(totalPayable)}` : '0'} {currency}
                    </span>
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings', 'forecast')}
                className="m3-state-layer rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 p-3.5 text-left transition-colors flex flex-col justify-between min-w-0"
              >
                <div className="h-10 w-10 rounded-2xl flex items-center justify-center bg-sky-400/16 text-sky-300">
                  <MSym name="trending_up" size={22} filled />
                </div>
                <div className="mt-2.5 min-w-0">
                  <div className="text-xs text-[#9BB0C9] truncate">{getText(lang, 'forecast')}</div>
                  <div className="text-sm font-semibold text-cyan-300 mt-0.5 truncate">{getText(lang, 'viewDetails')}</div>
                </div>
              </button>
            </div>
          </div>

          {/* 4. Alerts: Due recurring, Due/Overdue debts & Overspent budgets */}
          {(dueRecurringRules.length > 0 || dueDebts.length > 0 || overspentBudgets.length > 0) && (
            <section className="space-y-2.5">
              {dueDebts.map(({ debt, diff }) => {
                const isOverdue = diff < 0;
                const rem = Math.max(0, debt.amount - debt.paidAmount);
                return (
                  <button
                    key={debt.id}
                    type="button"
                    onClick={() => onNavigate('settings', 'debts')}
                    className={`w-full flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors ${
                      isOverdue
                        ? 'bg-rose-500/10 border-rose-400/35 hover:bg-rose-500/15'
                        : 'bg-amber-500/10 border-amber-400/30 hover:bg-amber-500/15'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <MSym name="event_upcoming" size={22} filled className={isOverdue ? 'text-rose-400 shrink-0' : 'text-amber-300 shrink-0'} />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#E8EFF8] truncate">
                          {debt.person} · {debt.type === 'receivable' ? (lang === 'en' ? 'Receivable' : 'ရရန်') : (lang === 'en' ? 'Payable' : 'ပေးရန်')}
                        </div>
                        <div className={`text-xs tabular-nums truncate ${isOverdue ? 'text-rose-200/90' : 'text-amber-200/85'}`}>
                          {isOverdue
                            ? (lang === 'en' ? `Overdue ${Math.abs(diff)}d` : `${Math.abs(diff)} ရက် ကျော်လွန်`)
                            : diff === 0
                            ? (lang === 'en' ? 'Due today' : 'ယနေ့ နောက်ဆုံးရက်')
                            : (lang === 'en' ? `Due in ${diff}d` : `${diff} ရက်အတွင်း`)} · {fmtMoney(rem)}
                        </div>
                      </div>
                    </div>
                    <MSym name="chevron_right" size={18} className="text-slate-300 shrink-0" />
                  </button>
                );
              })}
              {dueRecurringRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-amber-500/10 border border-amber-400/25 px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MSym name="repeat" size={22} className="text-amber-300 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#E8EFF8] truncate">{rule.title}</div>
                      <div className="text-xs text-amber-200/80 tabular-nums truncate">
                        {lang === 'en' ? rule.nextDueDate : formatShortBurmeseDate(rule.nextDueDate)} · {fmtMoney(rule.amount)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => postRecurringRule(rule.id)}
                    className="m3-state-layer min-h-[44px] px-3.5 rounded-full bg-amber-400 text-[#0B1220] text-xs font-semibold hover:bg-amber-300 flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <MSym name="check_circle" size={16} filled />
                    {getText(lang, 'postNow')}
                  </button>
                </div>
              ))}
              {overspentBudgets.map((b) => (
                <button
                  key={b.budget.id}
                  type="button"
                  onClick={() => onNavigate('settings', 'budgets')}
                  className="w-full flex items-center justify-between gap-3 rounded-2xl bg-rose-500/10 border border-rose-400/25 px-4 py-3 text-left hover:bg-rose-500/15 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MSym name="warning" size={22} filled className="text-rose-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#E8EFF8] truncate">
                        {b.category.name} · {getText(lang, 'budgetOverspent')}
                      </div>
                      <div className="text-xs text-rose-200/80 tabular-nums truncate">
                        {getText(lang, 'spentLabel')} {b.spent.toLocaleString()} / {getText(lang, 'limitLabel')} {b.effectiveLimit.toLocaleString()} {currency}
                      </div>
                    </div>
                  </div>
                  <MSym name="chevron_right" size={18} className="text-rose-300 shrink-0" />
                </button>
              ))}
            </section>
          )}

          {/* Recent Transactions */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-[#E8EFF8]">{getText(lang, 'recentTransactions')}</h2>
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="text-xs text-cyan-300 hover:text-cyan-200 font-medium flex items-center gap-0.5"
              >
                {getText(lang, 'viewAll')} <MSym name="chevron_right" size={16} />
              </button>
            </div>
            {recentTx.length === 0 ? (
              <EmptyState
                icon={<SpaceIconSVG name="space_moon" size={30} />}
                title={getText(lang, 'noTransactionsTitle')}
                description={getText(lang, 'noTransactionsDesc')}
                actionLabel={demoItemCount === 0 ? getText(lang, 'loadDemoData') : undefined}
                onAction={demoItemCount === 0 ? loadDemoData : undefined}
              />
            ) : (
              <div className="rounded-2xl bg-[#101C32] border border-[rgba(148,163,184,0.16)] divide-y divide-slate-400/10 overflow-hidden">
                {recentTx.map((tx) => (
                  <TransactionRow
                    key={tx.id}
                    tx={tx}
                    onClick={() => onEditTx(tx)}
                    onDuplicate={onDuplicateTx}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={confirmDemoDeleteOpen}
        title={getText(lang, 'deleteDemoConfirmTitle')}
        message={getText(lang, 'deleteDemoConfirmMsg')}
        confirmLabel={getText(lang, 'deleteDemoData')}
        onConfirm={() => {
          deleteDemoData();
          setConfirmDemoDeleteOpen(false);
        }}
        onCancel={() => setConfirmDemoDeleteOpen(false)}
      />
    </div>
  );
};
