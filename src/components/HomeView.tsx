import React, { useMemo, useState } from 'react';
import { MainTab, SubSection, Transaction } from '../types';
import { useFinance } from '../context/FinanceContext';
import { formatMoney, formatShortBurmeseDate, getAmountToneClass } from '../utils/format';
import { DynamicIcon } from '../utils/icons';
import { PeriodSwitcher, TransactionRow } from './SharedFinance';
import { AvatarDisplay } from './AvatarDisplay';
import { ConfirmDialog, EmptyState } from './UI';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';

export const HomeView: React.FC<{
  onEditTx: (tx: Transaction) => void;
  onNavigate: (tab: MainTab, section?: SubSection) => void;
  onOpenReceiptScan: () => void;
  onOpenProfile: () => void;
}> = ({ onEditTx, onNavigate, onOpenReceiptScan, onOpenProfile }) => {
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
  } = useFinance();

  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDemoDeleteOpen, setConfirmDemoDeleteOpen] = useState(false);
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

  return (
    <div className="space-y-5">
      {/* Profile greeting chip */}
      <button
        type="button"
        onClick={onOpenProfile}
        className="w-full flex items-center justify-between gap-3 rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 px-3.5 py-2.5 text-left transition-colors"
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
            <div className="text-[11px] text-[#9BB0C9] leading-tight">
              {lang === 'en' ? 'Welcome back' : 'မင်္ဂလာပါ'}
            </div>
            <div className="text-sm font-bold text-[#E8EFF8] truncate">{profileName}</div>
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
            className="w-full min-w-0 bg-transparent text-sm text-[#E8EFF8] placeholder:text-[#6C82A0] focus:outline-none"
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
        <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-3">
          <div className="flex items-center justify-between px-2 pb-2 text-xs text-[#9BB0C9]">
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
                <TransactionRow key={tx.id} tx={tx} onClick={() => onEditTx(tx)} />
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          {/* 1. Hero Total Balance Card */}
          <section className="rounded-[26px] bg-gradient-to-br from-[#122544] via-[#0F1C33] to-[#0B1629] border border-cyan-400/20 p-4 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-[#9BB0C9]">{getText(lang, 'totalWalletBalance')}</div>
                <div className={`mt-1 text-2xl sm:text-4xl font-bold tabular-nums tracking-tight break-words ${getAmountToneClass(totalWalletBalance, 'text-[#F1F5F9]', 'text-[#CBD5E1]')}`}>
                  {fmtMoney(totalWalletBalance)}
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenReceiptScan}
                className="min-h-[40px] px-3 rounded-2xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-cyan-400/25 transition-colors whitespace-nowrap shrink-0"
              >
                <MSym name="document_scanner" size={16} />
                {getText(lang, 'receiptScan')}
              </button>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-[#0B1426]/80 px-3 py-2.5 min-w-0">
                <div className="flex items-center gap-1 text-[11px] text-[#9BB0C9]">
                  <MSym name="south_west" size={14} className="text-emerald-400 shrink-0" />
                  <span className="truncate">{getText(lang, 'periodIncome')}</span>
                </div>
                <div className="mt-0.5 text-sm sm:text-lg font-semibold text-emerald-400 tabular-nums truncate">
                  +{fmtMoney(periodIncome)}
                </div>
              </div>
              <div className="rounded-2xl bg-[#0B1426]/80 px-3 py-2.5 min-w-0">
                <div className="flex items-center gap-1 text-[11px] text-[#9BB0C9]">
                  <MSym name="north_east" size={14} className="text-rose-400 shrink-0" />
                  <span className="truncate">{getText(lang, 'periodExpense')}</span>
                </div>
                <div className="mt-0.5 text-sm sm:text-lg font-semibold text-rose-400 tabular-nums truncate">
                  -{fmtMoney(periodExpense)}
                </div>
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-400/12 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-[#9BB0C9]">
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
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              {data.wallets.map((w) => {
                const bal = walletBalances[w.id] ?? 0;
                return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onNavigate('settings', 'wallets')}
                  className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 px-3 py-3 text-left transition-colors min-w-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="h-8 w-8 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${w.color}20`, color: w.color }}
                    >
                      <DynamicIcon name={w.icon} size={17} />
                    </div>
                    <span className="text-xs font-medium text-[#CBD5E1] truncate">{w.name}</span>
                  </div>
                  <div className={`mt-2 text-sm font-bold tabular-nums truncate ${getAmountToneClass(bal, 'text-emerald-400', 'text-[#CBD5E1]')}`}>
                    {fmtMoney(bal)}
                  </div>
                </button>
                );
              })}
            </div>
          </section>

          {/* Prominent Demo Data Banner (below balance/wallets; disappears when no demo data) */}
          {demoItemCount > 0 && (
            <section
              className="rounded-2xl bg-amber-500/12 border border-amber-400/35 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              role="region"
              aria-label={getText(lang, 'demoBannerTitle')}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                  <MSym name="info" size={18} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-amber-100 leading-snug">
                    {getText(lang, 'demoBannerTitle')}{' '}
                    <span className="tabular-nums text-xs text-amber-300/90">({demoItemCount})</span>
                  </div>
                  <div className="text-[11px] text-amber-200/80 mt-0.5 leading-snug">
                    {getText(lang, 'demoBannerDesc')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDemoDeleteOpen(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-rose-500/90 hover:bg-rose-500 active:scale-95 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0"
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
                className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 p-3.5 text-left transition-colors flex flex-col justify-between min-w-0"
              >
                <MSym name="pie_chart" size={20} className="text-cyan-300" />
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
                className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 p-3.5 text-left transition-colors flex flex-col justify-between min-w-0"
              >
                <MSym name="savings" size={20} className="text-emerald-400" />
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
                className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 p-3.5 text-left transition-colors flex flex-col justify-between min-w-0"
              >
                <MSym name="account_balance_wallet" size={20} className="text-amber-400" />
                <div className="mt-2.5 min-w-0">
                  <div className="text-xs text-[#9BB0C9] truncate">{getText(lang, 'debtsShort')}</div>
                  <div className="text-xs font-semibold text-[#E8EFF8] tabular-nums mt-0.5 truncate">
                    +{totalReceivable.toLocaleString()} / -{totalPayable.toLocaleString()}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings', 'forecast')}
                className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/35 p-3.5 text-left transition-colors flex flex-col justify-between min-w-0"
              >
                <MSym name="trending_up" size={20} className="text-sky-300" />
                <div className="mt-2.5 min-w-0">
                  <div className="text-xs text-[#9BB0C9] truncate">{getText(lang, 'forecast')}</div>
                  <div className="text-sm font-semibold text-cyan-300 mt-0.5 truncate">{getText(lang, 'viewDetails')}</div>
                </div>
              </button>
            </div>
          </div>

          {/* 4. Alerts: Due recurring & Overspent budgets */}
          {(dueRecurringRules.length > 0 || overspentBudgets.length > 0) && (
            <section className="space-y-2.5">
              {dueRecurringRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-amber-500/10 border border-amber-400/25 px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MSym name="repeat" size={20} className="text-amber-300 shrink-0" />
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
                    className="min-h-[38px] px-3 rounded-xl bg-amber-400 text-[#0B1220] text-xs font-semibold hover:bg-amber-300 flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <MSym name="check_circle" size={16} />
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
                    <MSym name="warning" size={20} className="text-rose-400 shrink-0" />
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
                icon={<MSym name="account_balance_wallet" size={24} />}
                title={getText(lang, 'noTransactionsTitle')}
                description={getText(lang, 'noTransactionsDesc')}
                actionLabel={getText(lang, 'loadDemoData')}
                onAction={loadDemoData}
              />
            ) : (
              <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 divide-y divide-slate-400/10 overflow-hidden">
                {recentTx.map((tx) => (
                  <TransactionRow key={tx.id} tx={tx} onClick={() => onEditTx(tx)} />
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
