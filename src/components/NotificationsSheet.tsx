import React, { useMemo, useState } from 'react';
import { MainTab, SubSection } from '../types';
import { useFinance } from '../context/FinanceContext';
import { daysBetween, formatMoney, todayDateStr } from '../utils/format';
import { BottomSheet } from './UI';
import { Bell } from 'lucide-react';
import { MSym } from './MSym';

export interface AppNotificationItem {
  id: string;
  severity: 'danger' | 'warning' | 'info';
  icon: string;
  title: string;
  message: string;
  actionLabel?: string;
  targetTab: MainTab;
  targetSection?: SubSection;
}

export function useAppNotifications(): AppNotificationItem[] {
  const { data, lang, budgetUsages, dueRecurringRules, walletBalances, aiMemory, aiMemoryActive } = useFinance();

  return useMemo(() => {
    const items: Array<AppNotificationItem & { priority: number }> = [];
    const today = todayDateStr();
    const fmt = (n: number) => formatMoney(n, lang);
    const rules = aiMemoryActive ? aiMemory.notificationRules : null;

    // 1. Overspent (>= 100%) or near-limit budgets (>= 80% respects budgetWarn80 rule)
    for (const b of budgetUsages) {
      if (b.overspent) {
        items.push({
          id: `budget_over_${b.budget.id}`,
          severity: 'danger',
          priority: 90,
          icon: 'warning',
          title:
            lang === 'en'
              ? `Budget exceeded: ${b.category?.name || 'Category'}`
              : `ဘတ်ဂျက် ကျော်လွန်နေပါသည်: ${b.category?.name || 'အမျိုးအစား'}`,
          message:
            lang === 'en'
              ? `Spent ${fmt(b.spent)} of ${fmt(b.effectiveLimit)} (${Math.round(b.percent)}%).`
              : `သတ်မှတ် ${fmt(b.effectiveLimit)} အနက် ${fmt(b.spent)} (${Math.round(b.percent)}%) သုံးပြီးပါပြီ။`,
          actionLabel: lang === 'en' ? 'View Budgets' : 'ဘတ်ဂျက်ကြည့်',
          targetTab: 'settings',
          targetSection: 'budgets',
        });
      } else if (b.percent >= 80 && b.effectiveLimit > 0 && (!rules || rules.budgetWarn80)) {
        items.push({
          id: `budget_warn_${b.budget.id}`,
          severity: 'warning',
          priority: 65,
          icon: 'pie_chart',
          title:
            lang === 'en'
              ? `Budget nearing limit: ${b.category?.name || 'Category'}`
              : `ဘတ်ဂျက် ကုန်ခါနီးပါပြီ: ${b.category?.name || 'အမျိုးအစား'}`,
          message:
            lang === 'en'
              ? `${Math.round(b.percent)}% used (${fmt(b.spent)} / ${fmt(b.effectiveLimit)}).`
              : `${Math.round(b.percent)}% သုံးပြီးပါပြီ (${fmt(b.spent)} / ${fmt(b.effectiveLimit)})။`,
          actionLabel: lang === 'en' ? 'View Budgets' : 'ဘတ်ဂျက်ကြည့်',
          targetTab: 'settings',
          targetSection: 'budgets',
        });
      }
    }

    // 2. Due recurring rules (respects recurringBillSoon rule)
    if (!rules || rules.recurringBillSoon) {
      for (const r of dueRecurringRules) {
        const diff = daysBetween(today, r.nextDueDate);
        items.push({
          id: `rec_${r.id}`,
          severity: diff < 0 ? 'danger' : 'warning',
          priority: diff < 0 ? 85 : 60,
          icon: 'repeat',
          title:
            lang === 'en'
              ? `Recurring due: ${r.title}`
              : `ပုံမှန်စာရင်း ရက်ရောက်ပါပြီ: ${r.title}`,
          message:
            lang === 'en'
              ? `${fmt(r.amount)} · Due ${r.nextDueDate}`
              : `${fmt(r.amount)} · သတ်မှတ်ရက် ${r.nextDueDate}`,
          actionLabel: lang === 'en' ? 'Open Recurring' : 'ပုံမှန်စာရင်းသို့',
          targetTab: 'settings',
          targetSection: 'recurring',
        });
      }
    }

    // 3. Due or overdue debts (within 3 days; respects priorityDebtDue rule)
    for (const d of data.debts) {
      if (d.settled) continue;
      const remain = Math.max(0, d.amount - d.paidAmount);
      if (remain <= 0 || !d.dueDate) continue;
      const diff = daysBetween(today, d.dueDate);
      if (diff <= 3) {
        const isOverdue = diff < 0;
        if (rules && !rules.priorityDebtDue && !isOverdue) continue;
        const typeLabel =
          d.type === 'receivable'
            ? lang === 'en'
              ? 'Receivable'
              : 'ရရန်'
            : lang === 'en'
            ? 'Payable'
            : 'ပေးရန်';
        const dayText = isOverdue
          ? lang === 'en'
            ? `${Math.abs(diff)}d overdue`
            : `${Math.abs(diff)} ရက် ကျော်လွန်`
          : diff === 0
          ? lang === 'en'
            ? 'Due today'
            : 'ယနေ့ ပေးချေရန်'
          : lang === 'en'
          ? `Due in ${diff}d`
          : `${diff} ရက်အတွင်း`;
        items.push({
          id: `debt_${d.id}`,
          severity: isOverdue ? 'danger' : 'warning',
          priority: rules?.priorityDebtDue ? (isOverdue ? 100 : 88) : isOverdue ? 80 : 50,
          icon: 'account_balance_wallet',
          title: `${typeLabel}: ${d.person} (${dayText})`,
          message:
            lang === 'en'
              ? `Remaining ${fmt(remain)} · Due ${d.dueDate}`
              : `ကျန်ငွေ ${fmt(remain)} · သတ်မှတ်ရက် ${d.dueDate}`,
          actionLabel: lang === 'en' ? 'Open Debts' : 'အကြွေးစာရင်းသို့',
          targetTab: 'settings',
          targetSection: 'debts',
        });
      }
    }

    // 4. Negative wallet balance warning
    for (const w of data.wallets) {
      const bal = walletBalances[w.id] ?? 0;
      if (bal < 0) {
        items.push({
          id: `wallet_neg_${w.id}`,
          severity: 'warning',
          priority: 55,
          icon: 'account_balance',
          title:
            lang === 'en'
              ? `Negative balance: ${w.name}`
              : `လက်ကျန်ငွေ အနုတ်ဖြစ်နေပါသည်: ${w.name}`,
          message:
            lang === 'en'
              ? `Current balance is ${fmt(bal)}. Please review transactions or transfer funds.`
              : `လက်ရှိ လက်ကျန်ငွေ ${fmt(bal)} ဖြစ်နေပါသည်။ စာရင်း သို့မဟုတ် ငွေလွှဲမှု ပြန်စစ်ပါ။`,
          actionLabel: lang === 'en' ? 'View Home' : 'ပင်မသို့',
          targetTab: 'home',
        });
      }
    }

    const filtered = rules?.quietMode ? items.filter((it) => it.severity === 'danger') : items;
    return filtered
      .sort((a, b) => b.priority - a.priority)
      .map(({ priority: _p, ...rest }) => rest);
  }, [data.debts, data.wallets, lang, budgetUsages, dueRecurringRules, walletBalances, aiMemory, aiMemoryActive]);
}

export const NotificationsSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  items: AppNotificationItem[];
  onNavigate: (tab: MainTab, section?: SubSection) => void;
}> = ({ open, onClose, items, onNavigate }) => {
  const { lang } = useFinance();
  const [browserPerm, setBrowserPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [permMsg, setPermMsg] = useState<string | null>(null);

  const handleEnableBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPerm('unsupported');
      setPermMsg(
        lang === 'en'
          ? 'Browser notifications are not supported on this device.'
          : 'ဤစက်ပစ္စည်းတွင် Browser အသိပေးချက်ကို မပံ့ပိုးပါ။'
      );
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setBrowserPerm(result);
      if (result === 'granted') {
        setPermMsg(
          lang === 'en'
            ? 'Browser notifications enabled.'
            : 'Browser အသိပေးချက် ဖွင့်ပြီးပါပြီ။'
        );
        try {
          new Notification(lang === 'en' ? 'NgweSayin Finance' : 'ငွေစာရင်း Finance', {
            body:
              items.length > 0
                ? lang === 'en'
                  ? `You have ${items.length} active alert(s).`
                  : `လက်ရှိ အသိပေးချက် ${items.length} ခု ရှိပါသည်။`
                : lang === 'en'
                ? 'Notifications are now active.'
                : 'အသိပေးချက် စနစ် အလုပ်လုပ်နေပါပြီ။',
          });
        } catch {
          // Ignore if browser restricts constructor notifications
        }
      } else {
        setPermMsg(
          lang === 'en'
            ? 'Permission denied. You can enable it in browser settings.'
            : 'ခွင့်ပြုချက် ပိတ်ထားပါသည်။ Browser ဆက်တင်မှ ပြန်ဖွင့်နိုင်ပါသည်။'
        );
      }
    } catch {
      setPermMsg(
        lang === 'en'
          ? 'Could not request notification permission.'
          : 'အသိပေးချက် ခွင့်ပြုချက် တောင်းဆို၍ မရပါ။'
      );
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={lang === 'en' ? 'Notifications' : 'အသိပေးချက်များ'}
    >
      <div className="space-y-3">
        {/* Browser notification permission bar */}
        {browserPerm !== 'unsupported' && browserPerm !== 'granted' && (
          <div className="rounded-2xl bg-cyan-400/10 border border-cyan-400/25 p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-cyan-200">
                {lang === 'en' ? 'Browser Alerts' : 'Browser အသိပေးချက်'}
              </div>
              <p className="text-xs text-[#CBD5E1] mt-0.5 leading-snug">
                {lang === 'en'
                  ? 'Receive reminders when budgets or debts need attention.'
                  : 'ဘတ်ဂျက် သို့မဟုတ် အကြွေး ရက်နီးလာပါက သတိပေးချက် လက်ခံရန်။'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleEnableBrowserNotifications}
              className="min-h-[40px] px-3 rounded-xl bg-cyan-400 text-[#061220] text-xs font-semibold hover:bg-cyan-300 shrink-0 whitespace-nowrap"
            >
              {lang === 'en' ? 'Enable' : 'ဖွင့်မည်'}
            </button>
          </div>
        )}

        {permMsg && (
          <div className="rounded-xl bg-[#16243D] border border-slate-400/15 px-3 py-2 text-xs text-cyan-200">
            {permMsg}
          </div>
        )}

        {items.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-500/12 text-emerald-300 flex items-center justify-center">
              <Bell size={24} />
            </div>
            <div className="text-sm font-semibold text-[#E8EFF8]">
              {lang === 'en' ? 'All caught up' : 'လောလောဆယ် အသိပေးချက် မရှိပါ'}
            </div>
            <p className="text-xs text-[#9BB0C9] max-w-xs mx-auto leading-relaxed">
              {lang === 'en'
                ? 'Budgets, recurring bills, due debts, and wallet balance alerts will appear here.'
                : 'ဘတ်ဂျက်ကျော်လွန်မှု၊ ပုံမှန်စာရင်း၊ အကြွေးရက်နီးမှု နှင့် လက်ကျန်အနုတ် သတိပေးချက်များ ဤနေရာတွင် ပေါ်ပါမည်။'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => {
              const toneClass =
                item.severity === 'danger'
                  ? 'bg-rose-500/10 border-rose-500/25'
                  : item.severity === 'warning'
                  ? 'bg-amber-500/10 border-amber-400/25'
                  : 'bg-cyan-400/10 border-cyan-400/25';
              const iconClass =
                item.severity === 'danger'
                  ? 'bg-rose-500/20 text-rose-300'
                  : item.severity === 'warning'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-cyan-400/20 text-cyan-300';
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-3.5 flex items-start gap-3 ${toneClass}`}
                >
                  <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${iconClass}`}>
                    <MSym name={item.icon} size={20} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#F1F5F9] leading-snug">
                      {item.title}
                    </div>
                    <p className="text-xs text-[#CBD5E1] mt-1 leading-relaxed tabular-nums">
                      {item.message}
                    </p>
                    {item.actionLabel && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate(item.targetTab, item.targetSection);
                        }}
                        className="mt-2 min-h-[34px] px-3 rounded-xl bg-[#0F1A2E]/80 border border-slate-400/20 text-xs font-semibold text-cyan-200 hover:border-cyan-400/45 inline-flex items-center gap-1"
                      >
                        {item.actionLabel}
                        <MSym name="chevron_right" size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
