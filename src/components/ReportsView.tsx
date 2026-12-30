import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { useFinance } from '../context/FinanceContext';
import { addDays, computeUniformKsAxis, formatMoney, getAmountToneClass, MYANMAR_MONTHS_SHORT, todayDateStr } from '../utils/format';
import { getPeriodRange, isDateInRange, shiftPeriodAnchor } from '../utils/period';
import { exportMonthlyPeriodToCsv, triggerFileDownload } from '../utils/importExport';
import { formatOriginalCurrency } from '../utils/currency';
import { PeriodSwitcher } from './SharedFinance';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';
import { getEffectiveAiGoals, NOVA_TONE_PRESETS } from '../utils/aiMemory';

const EN_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const TooltipStyle = {
  backgroundColor: 'var(--chart-tooltip-bg)',
  border: '1px solid var(--chart-tooltip-border)',
  borderRadius: '14px',
  color: 'var(--text-primary)',
  fontSize: '12px',
};

export const ReportsView: React.FC<{ onOpenForecast: () => void }> = ({ onOpenForecast }) => {
  const {
    data,
    lang,
    walletBalances,
    netWorth,
    currentPeriod,
    periodAnchor,
    periodIncome,
    periodExpense,
    prevPeriodIncome,
    prevPeriodExpense,
    aiMemory,
    aiMemoryActive,
    showSnackbar,
  } = useFinance();

  const fmtMoney = (n: number, signed = false) => formatMoney(n, lang, signed);
  const today = todayDateStr();

  // 1. 6-month Income vs Expense Bar Data
  const monthlyBarData = useMemo(() => {
    const out = [];
    for (let i = 5; i >= 0; i--) {
      const anchor = shiftPeriodAnchor(periodAnchor, -i, data.settings.salaryDay, data.settings.useSalaryPeriod);
      const range = getPeriodRange(anchor, data.settings.salaryDay, data.settings.useSalaryPeriod);
      let inc = 0,
        exp = 0;
      for (const tx of data.transactions) {
        if (tx.type === 'transfer' || !isDateInRange(tx.date, range)) continue;
        if (tx.type === 'income') inc += tx.amount;
        else exp += tx.amount;
      }
      const mIdx = Number(range.startDate.slice(5, 7)) - 1;
      out.push({
        label: lang === 'en' ? EN_MONTHS_SHORT[mIdx] || range.startDate.slice(5, 7) : MYANMAR_MONTHS_SHORT[mIdx] || range.startDate.slice(5, 7),
        income: inc,
        expense: exp,
      });
    }
    return out;
  }, [data.transactions, periodAnchor, data.settings.salaryDay, data.settings.useSalaryPeriod, lang]);

  // 2. Expense by Category Donut Data
  const categoryData = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const tx of data.transactions) {
      if (tx.type !== 'expense' || !isDateInRange(tx.date, currentPeriod)) continue;
      const cid = tx.categoryId || 'c_other_exp';
      totals[cid] = (totals[cid] ?? 0) + tx.amount;
    }
    return Object.entries(totals)
      .map(([cid, value]) => {
        const cat = data.categories.find((c) => c.id === cid);
        return {
          id: cid,
          name: cat?.name || (lang === 'en' ? 'Other' : 'အထွေထွေ'),
          value,
          color: cat?.color || '#94A3B8',
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [data.transactions, data.categories, currentPeriod, lang]);

  // 3. Wallet Distribution (keep signed values so negative wallets render red bars left of 0)
  const walletDistData = useMemo(
    () =>
      data.wallets.map((w) => ({
        name: w.name,
        balance: Math.round(walletBalances[w.id] ?? 0) || 0,
      })),
    [data.wallets, walletBalances]
  );

  const walletAxis = useMemo(
    () => computeUniformKsAxis(walletDistData.map((w) => w.balance), 5),
    [walletDistData]
  );

  const periodTransactions = useMemo(
    () =>
      data.transactions
        .filter((tx) => isDateInRange(tx.date, currentPeriod))
        .sort((a, b) => (a.date === b.date ? (a.time || '').localeCompare(b.time || '') : a.date.localeCompare(b.date))),
    [data.transactions, currentPeriod]
  );

  const handleExportMonthlyCsv = () => {
    const csv = exportMonthlyPeriodToCsv(data, currentPeriod);
    const safeStart = currentPeriod.startDate.replace(/[^0-9-]/g, '');
    const safeEnd = currentPeriod.endDate.replace(/[^0-9-]/g, '');
    triggerFileDownload(csv, `ngwesayin-report-${safeStart}-to-${safeEnd}.csv`, 'text/csv;charset=utf-8;');
    showSnackbar(
      lang === 'en'
        ? `Exported ${periodTransactions.length} entries as CSV`
        : `${currentPeriod.label} စာရင်း ${periodTransactions.length} ခုကို CSV ထုတ်ယူပြီးပါပြီ`,
      'success'
    );
  };

  const handleExportMonthlyPdf = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  // 4. Daily Income & Expense Trend (continuous days inside Current Period; missing days = 0)
  const dailyTrendData = useMemo(() => {
    const map: Record<string, { income: number; expense: number }> = {};
    for (const tx of data.transactions) {
      if (tx.type === 'transfer' || !isDateInRange(tx.date, currentPeriod)) continue;
      if (!map[tx.date]) map[tx.date] = { income: 0, expense: 0 };
      if (tx.type === 'income') map[tx.date].income += tx.amount;
      else map[tx.date].expense += tx.amount;
    }
    const endCap =
      currentPeriod.startDate <= today && today <= currentPeriod.endDate
        ? today
        : currentPeriod.endDate;
    const out: { day: string; income: number; expense: number }[] = [];
    let cursor = currentPeriod.startDate;
    let safety = 0;
    while (cursor <= endCap && safety < 40) {
      const bucket = map[cursor] || { income: 0, expense: 0 };
      out.push({
        day: cursor.slice(8, 10),
        income: Math.round(bucket.income),
        expense: Math.round(bucket.expense),
      });
      cursor = addDays(cursor, 1);
      safety++;
    }
    return out;
  }, [data.transactions, currentPeriod, today]);

  // 5. 6-month Net Worth Trend (always 6 continuous months including 0; exclude future-dated txs)
  const netWorthTrendData = useMemo(() => {
    const points: { month: string; netWorth: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const anchor = shiftPeriodAnchor(new Date(), -i, data.settings.salaryDay, data.settings.useSalaryPeriod);
      const range = getPeriodRange(anchor, data.settings.salaryDay, data.settings.useSalaryPeriod);
      const afterDelta = data.transactions
        .filter((tx) => tx.type !== 'transfer' && tx.date > range.endDate && tx.date <= today)
        .reduce((sum, tx) => sum + (tx.type === 'income' ? tx.amount : -tx.amount), 0);
      const mIdx = Number(range.startDate.slice(5, 7)) - 1;
      points.push({
        month:
          lang === 'en'
            ? EN_MONTHS_SHORT[mIdx] || range.startDate.slice(5, 7)
            : MYANMAR_MONTHS_SHORT[mIdx] || range.startDate.slice(5, 7),
        netWorth: Math.round(netWorth - afterDelta) || 0,
      });
    }
    return points;
  }, [data.transactions, data.settings.salaryDay, data.settings.useSalaryPeriod, netWorth, lang, today]);

  const monthlyBarAxis = useMemo(
    () =>
      computeUniformKsAxis(
        monthlyBarData.flatMap((d) => [d.income, d.expense]),
        5
      ),
    [monthlyBarData]
  );

  const netWorthAxis = useMemo(
    () => computeUniformKsAxis(netWorthTrendData.map((d) => d.netWorth), 5),
    [netWorthTrendData]
  );

  const dailyTrendAxis = useMemo(
    () =>
      computeUniformKsAxis(
        dailyTrendData.flatMap((d) => [d.income, d.expense]),
        5
      ),
    [dailyTrendData]
  );

  const totalCatExp = categoryData.reduce((s, c) => s + c.value, 0);
  const netCurr = periodIncome - periodExpense;
  const netPrev = prevPeriodIncome - prevPeriodExpense;
  const incDelta = periodIncome - prevPeriodIncome;
  const expDelta = periodExpense - prevPeriodExpense;
  const pctChange = (curr: number, prev: number) => {
    if (prev === 0) return Math.round(curr) > 0 ? '+100%' : '0%';
    const pct = Math.round(((curr - prev) / prev) * 100) || 0;
    return pct === 0 ? '0%' : `${pct > 0 ? '+' : ''}${pct}%`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <h1 className="text-lg font-bold text-[#E8EFF8]">{getText(lang, 'reportsTitle')}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportMonthlyCsv}
            className="min-h-[44px] px-3 rounded-2xl bg-[#0F1A2E] border border-slate-400/20 text-[#E8EFF8] hover:border-cyan-400/45 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
            aria-label={lang === 'en' ? 'Export monthly CSV' : 'လစဉ် CSV ထုတ်ယူမည်'}
          >
            <MSym name="download" size={16} className="text-emerald-400" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportMonthlyPdf}
            className="min-h-[44px] px-3 rounded-2xl bg-[#0F1A2E] border border-slate-400/20 text-[#E8EFF8] hover:border-cyan-400/45 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
            aria-label={lang === 'en' ? 'Print or save monthly PDF' : 'လစဉ် PDF ထုတ်ယူမည်'}
          >
            <MSym name="picture_as_pdf" size={16} className="text-rose-400" />
            PDF
          </button>
          <button
            type="button"
            onClick={onOpenForecast}
            className="min-h-[44px] px-3 rounded-2xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
          >
            <MSym name="trending_up" size={16} /> {getText(lang, 'forecast')} <MSym name="chevron_right" size={16} />
          </button>
        </div>
      </div>

      {/* Print-only executive header & monthly transaction summary for crisp PDF export */}
      <div className="hidden print:block print-report-sheet text-black bg-white space-y-4">
        <div className="border-b-2 border-slate-800 pb-3">
          <h1 className="text-xl font-bold text-slate-900">
            {lang === 'en' ? 'Ngwesayin Monthly Report' : 'ငွေစာရင်း လစဉ် အစီရင်ခံစာ'}
          </h1>
          <p className="text-xs text-slate-700 mt-1">
            {currentPeriod.label} ({currentPeriod.startDate} ~ {currentPeriod.endDate})
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="border border-slate-300 rounded-lg p-2.5">
            <div className="text-slate-600">{lang === 'en' ? 'Income' : 'စုစုပေါင်း ဝင်ငွေ'}</div>
            <div className="text-sm font-bold text-emerald-700 mt-0.5">{fmtMoney(periodIncome)}</div>
          </div>
          <div className="border border-slate-300 rounded-lg p-2.5">
            <div className="text-slate-600">{lang === 'en' ? 'Expense' : 'စုစုပေါင်း ထွက်ငွေ'}</div>
            <div className="text-sm font-bold text-rose-700 mt-0.5">{fmtMoney(periodExpense)}</div>
          </div>
          <div className="border border-slate-300 rounded-lg p-2.5">
            <div className="text-slate-600">{lang === 'en' ? 'Net Balance' : 'အသားတင် လက်ကျန်'}</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">{fmtMoney(netCurr, true)}</div>
          </div>
        </div>
        {periodTransactions.length > 0 && (
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-400 text-left">
                <th className="py-1.5 pr-2">{lang === 'en' ? 'Date' : 'ရက်စွဲ'}</th>
                <th className="py-1.5 pr-2">{lang === 'en' ? 'Type' : 'အမျိုးအစား'}</th>
                <th className="py-1.5 pr-2">{lang === 'en' ? 'Wallet' : 'ပိုက်ဆံအိတ်'}</th>
                <th className="py-1.5 pr-2">{lang === 'en' ? 'Note' : 'မှတ်ချက်'}</th>
                <th className="py-1.5 text-right">{lang === 'en' ? 'Amount (MMK)' : 'ပမာဏ (ကျပ်)'}</th>
              </tr>
            </thead>
            <tbody>
              {periodTransactions.slice(0, 120).map((tx) => {
                const wName = data.wallets.find((w) => w.id === tx.walletId)?.name || '';
                const cName = tx.categoryId ? data.categories.find((c) => c.id === tx.categoryId)?.name || '' : '';
                const isFx = tx.currency && tx.currency !== 'MMK' && tx.originalAmount;
                return (
                  <tr key={tx.id} className="border-b border-slate-200">
                    <td className="py-1 pr-2 whitespace-nowrap">{tx.date}</td>
                    <td className="py-1 pr-2">{tx.type === 'income' ? (lang === 'en' ? 'Income' : 'ဝင်ငွေ') : tx.type === 'expense' ? (lang === 'en' ? 'Expense' : 'ထွက်ငွေ') : (lang === 'en' ? 'Transfer' : 'လွှဲပြောင်း')}</td>
                    <td className="py-1 pr-2">{wName}</td>
                    <td className="py-1 pr-2">{tx.note || cName || '—'}</td>
                    <td className="py-1 text-right whitespace-nowrap">
                      {fmtMoney(tx.amount)}
                      {isFx ? ` (${formatOriginalCurrency(tx.originalAmount!, tx.currency!)})` : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="no-print">
        <PeriodSwitcher compact />
      </div>

      {/* Period Comparison */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 p-4">
          <div className="text-xs text-[#9BB0C9]">{getText(lang, 'incomeComparison')}</div>
          <div className="text-lg font-bold text-emerald-400 tabular-nums mt-1">{fmtMoney(periodIncome)}</div>
          <div className="text-xs text-[#B4C6DC] mt-1 flex items-center gap-1 tabular-nums">
            <MSym
              name={incDelta >= 0 ? 'north_east' : 'south_east'}
              size={14}
              className={incDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}
            />
            {lang === 'en' ? `vs prev ${pctChange(periodIncome, prevPeriodIncome)}` : `ယခင်ကာလထက် ${pctChange(periodIncome, prevPeriodIncome)}`}
          </div>
        </div>
        <div className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 p-4">
          <div className="text-xs text-[#9BB0C9]">{getText(lang, 'expenseComparison')}</div>
          <div className="text-lg font-bold text-rose-400 tabular-nums mt-1">{fmtMoney(periodExpense)}</div>
          <div className="text-xs text-[#B4C6DC] mt-1 flex items-center gap-1 tabular-nums">
            <MSym
              name={expDelta > 0 ? 'north_east' : 'south_east'}
              size={14}
              className={expDelta > 0 ? 'text-rose-400' : 'text-emerald-400'}
            />
            {lang === 'en' ? `vs prev ${pctChange(periodExpense, prevPeriodExpense)}` : `ယခင်ကာလထက် ${pctChange(periodExpense, prevPeriodExpense)}`}
          </div>
        </div>
        <div className="rounded-2xl bg-[#0F1A2E] border border-slate-400/12 p-4">
          <div className="text-xs text-[#9BB0C9]">{getText(lang, 'netBalance')}</div>
          <div className={`text-lg font-bold tabular-nums mt-1 ${getAmountToneClass(netCurr, 'text-emerald-400', 'text-[#CBD5E1]')}`}>
            {fmtMoney(netCurr, true)}
          </div>
          <div className="text-xs text-[#B4C6DC] mt-1 tabular-nums">
            {lang === 'en' ? `Prev: ${fmtMoney(netPrev, true)}` : `ယခင်ကာလ: ${fmtMoney(netPrev, true)}`}
          </div>
        </div>
      </section>

      {/* Personalized General Advisor Card (active only when logged in AND AI Memory is enabled) */}
      {aiMemoryActive && (() => {
        const toneMeta = NOVA_TONE_PRESETS.find((t) => t.id === aiMemory.novaTone) || NOVA_TONE_PRESETS[0];
        const goals = getEffectiveAiGoals(aiMemory, data.savingsGoals);
        const topCat = categoryData[0];
        const savingsRate = periodIncome > 0 ? Math.round((netCurr / periodIncome) * 100) : 0;
        const adviceText = (() => {
          if (aiMemory.novaTone === 'strict_saver') {
            if (netCurr < 0) {
              return lang === 'en'
                ? `Overspent by ${fmtMoney(Math.abs(netCurr))}. Cut non-essential spending${topCat ? ` (top: ${topCat.name})` : ''} immediately.`
                : `ယခုကာလတွင် ${fmtMoney(Math.abs(netCurr))} အနုတ်ဖြစ်နေပါသည်။ ${topCat ? `အများဆုံးသုံးထားသော ${topCat.name} နှင့် ` : ''}မလိုအပ်သော အသုံးစရိတ်များကို ချက်ချင်းလျှော့ပါ။`;
            }
            return lang === 'en'
              ? `Savings rate is ${savingsRate}%. Target 25%+${topCat ? ` by trimming ${topCat.name}` : ''}.`
              : `လက်ရှိ စုငွေရာခိုင်နှုန်း ${savingsRate}% ရှိပါသည်။ ${topCat ? `${topCat.name} ကို ထိန်းသိမ်းပြီး ` : ''}အနည်းဆုံး 25%+ စုနိုင်အောင် ကြိုးစားပါ။`;
          }
          if (aiMemory.novaTone === 'concise') {
            return lang === 'en'
              ? `Net: ${fmtMoney(netCurr, true)} (${savingsRate}%) · Top: ${topCat ? `${topCat.name} ${fmtMoney(topCat.value)}` : '—'}`
              : `အသားတင်: ${fmtMoney(netCurr, true)} (${savingsRate}%) · အများဆုံး: ${topCat ? `${topCat.name} (${fmtMoney(topCat.value)})` : '—'}`;
          }
          if (netCurr >= 0) {
            return lang === 'en'
              ? `Great work! You saved ${fmtMoney(netCurr)} (${savingsRate}% of income)${topCat ? `, with ${topCat.name} as your top category.` : '.'}`
              : `ကောင်းမွန်ပါသည် — ယခုကာလတွင် ${fmtMoney(netCurr)} (${savingsRate}%) စုနိုင်ပါသည်။${topCat ? ` အများဆုံးသုံးထားသော အမျိုးအစားမှာ ${topCat.name} ဖြစ်ပါသည်။` : ''}`;
          }
          return lang === 'en'
            ? `Expenses are above income by ${fmtMoney(Math.abs(netCurr))}.${topCat ? ` Consider reviewing ${topCat.name} gently this week.` : ' Review your upcoming bills to rebalance.'}`
            : `ယခုကာလ အသုံးစရိတ်က ဝင်ငွေထက် ${fmtMoney(Math.abs(netCurr))} ပိုများနေပါသည်။${topCat ? ` ${topCat.name} အသုံးစရိတ်ကို နည်းနည်းပြန်စစ်ကြည့်ရန် အကြံပြုပါသည်။` : ''}`;
        })();
        return (
          <section className="rounded-[24px] bg-gradient-to-r from-[#112441] to-[#0F1A2E] border border-cyan-400/25 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-cyan-400/15 text-cyan-300 flex items-center justify-center shrink-0">
                  <MSym name="auto_awesome" size={19} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#E8EFF8] truncate">
                    {lang === 'en' ? 'General Advisor Insight' : 'အထွေထွေ အကြံပေးချက်'}
                  </div>
                  <div className="text-xs text-cyan-300/90">
                    {lang === 'en' ? toneMeta.labelEn : toneMeta.labelMy}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenForecast}
                className="min-h-[36px] px-3 rounded-xl bg-[#16243D] border border-cyan-400/25 text-xs font-medium text-cyan-200 hover:bg-[#1D2E4D] shrink-0"
              >
                {lang === 'en' ? 'Forecast' : 'ခန့်မှန်းချက်'}
              </button>
            </div>
            <p className="text-xs text-[#E8EFF8] leading-relaxed break-words">{adviceText}</p>
            {aiMemory.customInstruction && (
              <div className="text-xs text-[#9BB0C9] rounded-xl bg-[#0B1426] border border-slate-400/12 px-3 py-2 break-words">
                <span className="text-cyan-300 font-medium">{lang === 'en' ? 'Instruction: ' : 'ညွှန်ကြားချက်: '}</span>
                {aiMemory.customInstruction}
              </div>
            )}
            {goals.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {goals.slice(0, 4).map((g) => (
                  <span
                    key={g}
                    className="inline-flex items-center px-2.5 py-1 rounded-xl bg-cyan-400/10 border border-cyan-400/20 text-xs text-cyan-100 break-words max-w-full"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}
          </section>
        );
      })()}

      {/* Monthly Income vs Expense Bar Chart */}
      <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 sm:p-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-sm font-semibold text-[#E8EFF8]">{getText(lang, 'monthlyBarTitle')}</h2>
            {(lang === 'en' ? monthlyBarAxis.suffixEn : monthlyBarAxis.suffixMy) && (
              <span className="text-xs text-[#9BB0C9] tabular-nums shrink-0">
                {lang === 'en' ? `(${monthlyBarAxis.suffixEn})` : `(${monthlyBarAxis.suffixMy})`}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs text-[#CBD5E1] shrink-0">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: 'var(--income)' }} />
              {getText(lang, 'income')}
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: 'var(--expense)' }} />
              {getText(lang, 'expense')}
            </span>
          </div>
        </div>
        <div className="h-[220px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyBarData} margin={{ top: 8, right: 16, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="label" interval={0} padding={{ left: 10, right: 10 }} tick={{ fill: 'var(--chart-axis)', fontSize: 12, fontFamily: 'var(--font-sans)' }} axisLine={false} tickLine={false} />
              <YAxis
                width={62}
                domain={monthlyBarAxis.domain}
                ticks={monthlyBarAxis.ticks}
                tickFormatter={(v) => monthlyBarAxis.formatTick(Number(v), lang)}
                tick={{ fill: 'var(--chart-axis)', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip contentStyle={TooltipStyle} itemStyle={{ color: 'var(--text-primary)' }} labelStyle={{ color: 'var(--text-secondary)' }} formatter={(val) => fmtMoney(Number(val))} />
              <Bar dataKey="income" name={getText(lang, 'income')} fill="var(--income)" radius={[6, 6, 0, 0]} maxBarSize={24} />
              <Bar dataKey="expense" name={getText(lang, 'expense')} fill="var(--expense)" radius={[6, 6, 0, 0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 6-Month Net Worth Trend */}
      <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 sm:p-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-sm font-semibold text-[#E8EFF8] min-w-0">{getText(lang, 'netWorthTrendTitle')}</h2>
            {(lang === 'en' ? netWorthAxis.suffixEn : netWorthAxis.suffixMy) && (
              <span className="text-xs text-[#9BB0C9] tabular-nums shrink-0">
                {lang === 'en' ? `(${netWorthAxis.suffixEn})` : `(${netWorthAxis.suffixMy})`}
              </span>
            )}
          </div>
          <span className={`text-xs font-bold tabular-nums shrink-0 ${getAmountToneClass(netWorth, 'text-cyan-300', 'text-[#CBD5E1]')}`}>{fmtMoney(netWorth)}</span>
        </div>
        <div className="h-[205px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={netWorthTrendData} margin={{ top: 10, right: 18, left: 8, bottom: 4 }}>
              <defs>
                <linearGradient id="reportNwGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="var(--accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="month" interval={0} padding={{ left: 14, right: 14 }} tick={{ fill: 'var(--chart-axis)', fontSize: 12, fontFamily: 'var(--font-sans)' }} axisLine={false} tickLine={false} />
              <YAxis
                width={62}
                domain={netWorthAxis.domain}
                ticks={netWorthAxis.ticks}
                tickFormatter={(v) => netWorthAxis.formatTick(Number(v), lang)}
                tick={{ fill: 'var(--chart-axis)', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <ReferenceLine y={0} stroke="var(--chart-axis)" strokeOpacity={0.45} strokeDasharray="3 3" />
              <Tooltip contentStyle={TooltipStyle} itemStyle={{ color: 'var(--text-primary)' }} labelStyle={{ color: 'var(--text-secondary)' }} formatter={(val) => fmtMoney(Number(val))} />
              <Area
                type="monotone"
                dataKey="netWorth"
                name={getText(lang, 'netWorth')}
                stroke="var(--accent)"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#reportNwGrad)"
                connectNulls
                dot={{ r: 3.5, fill: 'var(--accent)', strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Donut & Top Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-[#E8EFF8] mb-3">{getText(lang, 'categoryDonutTitle')}</h2>
          {categoryData.length === 0 ? (
            <p className="text-xs text-[#9BB0C9] py-12 text-center">
              {lang === 'en' ? 'No expenses in this period.' : 'ဤကာလတွင် အသုံးစရိတ် မရှိသေးပါ။'}
            </p>
          ) : (
            <div className="relative h-[228px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={92}
                    paddingAngle={2}
                    stroke="none"
                  >
                    {categoryData.map((entry) => (
                      <Cell key={entry.id} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TooltipStyle} itemStyle={{ color: 'var(--text-primary)' }} formatter={(val) => fmtMoney(Number(val))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
                <span className="text-xs font-medium text-[#B4C6DC] leading-tight">
                  {lang === 'en' ? 'Total Spent' : 'စုစုပေါင်း'}
                </span>
                <span className="text-[13px] sm:text-sm font-bold text-[#F1F5F9] tabular-nums leading-snug mt-0.5 max-w-[116px] break-words">
                  {fmtMoney(totalCatExp)}
                </span>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-[#E8EFF8] mb-3">{getText(lang, 'topCategoriesTitle')}</h2>
          {categoryData.length === 0 ? (
            <p className="text-xs text-[#9BB0C9] py-12 text-center">
              {lang === 'en' ? 'No data yet.' : 'မှတ်တမ်း မရှိသေးပါ။'}
            </p>
          ) : (
            <div className="space-y-3">
              {categoryData.slice(0, 6).map((c) => {
                const pct = totalCatExp > 0 ? Math.round((c.value / totalCatExp) * 100) : 0;
                return (
                  <div key={c.id}>
                    <div className="flex items-center justify-between text-xs mb-1 gap-2">
                      <span className="text-[#E8EFF8] truncate">{c.name}</span>
                      <span className="text-[#CBD5E1] tabular-nums whitespace-nowrap">
                        {fmtMoney(c.value)} · {pct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#192844] overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: c.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Trend Line + Wallet Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 sm:p-5 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-[#E8EFF8]">{getText(lang, 'dailyTrendTitle')}</h2>
            {(lang === 'en' ? dailyTrendAxis.suffixEn : dailyTrendAxis.suffixMy) && (
              <span className="text-xs text-[#9BB0C9] tabular-nums shrink-0">
                {lang === 'en' ? `Unit: ${dailyTrendAxis.suffixEn}` : `ယူနစ်: ${dailyTrendAxis.suffixMy}`}
              </span>
            )}
          </div>
          {dailyTrendData.length === 0 ? (
            <p className="text-xs text-[#9BB0C9] py-12 text-center">
              {lang === 'en' ? 'No data yet.' : 'မှတ်တမ်း မရှိသေးပါ။'}
            </p>
          ) : (
            <div className="h-[210px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyTrendData} margin={{ top: 8, right: 16, left: 8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="day" minTickGap={14} padding={{ left: 12, right: 12 }} tick={{ fill: 'var(--chart-axis)', fontSize: 12, fontFamily: 'var(--font-sans)' }} axisLine={false} tickLine={false} />
                  <YAxis
                    width={62}
                    domain={dailyTrendAxis.domain}
                    ticks={dailyTrendAxis.ticks}
                    tickFormatter={(v) => dailyTrendAxis.formatTick(Number(v), lang)}
                    tick={{ fill: 'var(--chart-axis)', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={TooltipStyle} itemStyle={{ color: 'var(--text-primary)' }} labelStyle={{ color: 'var(--text-secondary)' }} formatter={(val) => fmtMoney(Number(val))} />
                  <Line type="monotone" dataKey="income" name={getText(lang, 'income')} stroke="var(--income)" strokeWidth={2.5} dot={{ r: 2 }} activeDot={{ r: 4 }} />
                  <Line type="monotone" dataKey="expense" name={getText(lang, 'expense')} stroke="var(--expense)" strokeWidth={2.5} dot={{ r: 2 }} activeDot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 sm:p-5 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-[#E8EFF8]">{getText(lang, 'walletDistTitle')}</h2>
            {(lang === 'en' ? walletAxis.suffixEn : walletAxis.suffixMy) && (
              <span className="text-xs text-[#9BB0C9] tabular-nums shrink-0">
                {lang === 'en' ? `Unit: ${walletAxis.suffixEn}` : `ယူနစ်: ${walletAxis.suffixMy}`}
              </span>
            )}
          </div>
          <div className="h-[220px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={walletDistData} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                <XAxis
                  type="number"
                  domain={walletAxis.domain}
                  ticks={walletAxis.ticks}
                  padding={{ left: 8, right: 12 }}
                  tickFormatter={(v) => walletAxis.formatTick(Number(v), lang)}
                  tick={{ fill: 'var(--chart-axis)', fontSize: 12, fontFamily: 'var(--font-sans)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={80}
                  tick={{ fill: 'var(--text-primary)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine x={0} stroke="#CBD5E1" strokeOpacity={0.9} strokeWidth={2} />
                <Tooltip contentStyle={TooltipStyle} itemStyle={{ color: 'var(--text-primary)' }} labelStyle={{ color: 'var(--text-secondary)' }} formatter={(val) => fmtMoney(Number(val))} />
                <Bar dataKey="balance" name={lang === 'en' ? 'Balance' : 'လက်ကျန်'} radius={5} maxBarSize={22}>
                  {walletDistData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.balance < 0 ? 'var(--expense)' : 'var(--income)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
};
