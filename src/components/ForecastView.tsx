import React, { useMemo } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { useFinance } from '../context/FinanceContext';
import { computeUniformKsAxis, formatMoney, getAmountToneClass, MYANMAR_MONTHS_SHORT, todayDateStr } from '../utils/format';
import { getPeriodRange, shiftPeriodAnchor } from '../utils/period';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';

const EN_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const ForecastView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const {
    data,
    lang,
    totalWalletBalance,
    totalSavings,
    totalReceivable,
    totalPayable,
    netWorth,
    projectedEndBalance,
  } = useFinance();

  const fmtMoney = (n: number) => formatMoney(n, lang);

  const today = todayDateStr();
  const activeRange = useMemo(
    () => getPeriodRange(new Date(), data.settings.salaryDay, data.settings.useSalaryPeriod),
    [data.settings.salaryDay, data.settings.useSalaryPeriod]
  );

  // Build 6-month estimated net worth trend working backward from current netWorth
  const netWorthTrend = useMemo(() => {
    const points: { month: string; netWorth: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const anchor = shiftPeriodAnchor(new Date(), -i, data.settings.salaryDay, data.settings.useSalaryPeriod);
      const range = getPeriodRange(anchor, data.settings.salaryDay, data.settings.useSalaryPeriod);
      const afterDelta = data.transactions
        .filter((tx) => tx.type !== 'transfer' && tx.date > range.endDate && tx.date <= today)
        .reduce((sum, tx) => sum + (tx.type === 'income' ? tx.amount : -tx.amount), 0);
      const mIdx = Number(range.startDate.slice(5, 7)) - 1;
      points.push({
        month: lang === 'en' ? EN_MONTHS_SHORT[mIdx] || range.startDate.slice(5, 7) : MYANMAR_MONTHS_SHORT[mIdx] || range.startDate.slice(5, 7),
        netWorth: Math.round(netWorth - afterDelta) || 0,
      });
    }
    return points;
  }, [data.transactions, data.settings.salaryDay, data.settings.useSalaryPeriod, netWorth, lang, today]);

  const netWorthAxis = useMemo(
    () => computeUniformKsAxis(netWorthTrend.map((d) => d.netWorth), 5),
    [netWorthTrend]
  );

  const elapsedDays = Math.max(
    1,
    Math.round((new Date(today).getTime() - new Date(activeRange.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1
  );
  const remainingDays = Math.max(
    0,
    Math.round((new Date(activeRange.endDate).getTime() - new Date(today).getTime()) / (1000 * 60 * 60 * 24))
  );
  const spentSoFar = data.transactions
    .filter((tx) => tx.type === 'expense' && !tx.linkedRecurringId && tx.date >= activeRange.startDate && tx.date <= today)
    .reduce((s, tx) => s + tx.amount, 0);
  const avgDailySpend = Math.round(spentSoFar / elapsedDays);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 mb-2">
        <button
          type="button"
          onClick={onBack}
          aria-label={getText(lang, 'back')}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#0F1A2E] border border-slate-400/15 text-[#CBD5E1] hover:text-cyan-300"
        >
          <MSym name="arrow_back" size={20} />
        </button>
        <h1 className="text-base sm:text-lg font-bold text-[#E8EFF8]">
          {lang === 'en' ? 'Forecast & Net Worth' : 'ခန့်မှန်းချက်နှင့် အသားတင် ပိုင်ဆိုင်မှု'}
        </h1>
      </div>

      {/* Projected end-of-month balance */}
      <section className="rounded-[28px] bg-gradient-to-br from-[#122646] to-[#0D1A30] border border-cyan-400/25 p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs text-cyan-300 font-medium">
          <MSym name="trending_up" size={18} />
          {lang === 'en' ? 'Projected End-of-Period Balance' : 'ကာလကုန် ခန့်မှန်း လက်ကျန်ငွေ'}
        </div>
        <div className={`text-3xl font-bold tabular-nums ${getAmountToneClass(projectedEndBalance, 'text-[#F1F5F9]', 'text-[#CBD5E1]')}`}>{fmtMoney(projectedEndBalance)}</div>
        <div className="text-xs text-[#9BB0C9] leading-relaxed">
          {lang === 'en'
            ? `Based on ${remainingDays} remaining days in ${activeRange.label}, average daily spend of ${fmtMoney(avgDailySpend)}, and upcoming recurring rules.`
            : `${activeRange.label} အတွင်း ကျန်ရက် ${remainingDays} ရက် · ပျမ်းမျှနေ့စဉ်အသုံး ${fmtMoney(avgDailySpend)} နှင့် ပုံမှန်စာရင်းများကို အခြေခံ၍ တွက်ချက်ထားပါသည်။`}
        </div>
      </section>

      {/* Net Worth breakdown */}
      <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-5 space-y-4">
        <div>
          <div className="text-xs text-[#9BB0C9]">{getText(lang, 'netWorth')}</div>
          <div className={`text-2xl font-bold tabular-nums mt-1 ${getAmountToneClass(netWorth, 'text-cyan-300', 'text-[#CBD5E1]')}`}>{fmtMoney(netWorth)}</div>
          <div className="text-xs text-[#6C82A0] mt-0.5">
            {lang === 'en'
              ? 'Wallets + Savings + Receivable − Payable'
              : 'ပိုက်ဆံအိတ်များ + စုငွေပန်းတိုင်များ + ရရန် − ပေးရန်'}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-2xl bg-[#16243D] p-3">
            <div className="flex items-center gap-1.5 text-[#9BB0C9]">
              <MSym name="account_balance_wallet" size={15} /> {getText(lang, 'wallets')}
            </div>
            <div className={`font-bold tabular-nums mt-1 ${getAmountToneClass(totalWalletBalance, 'text-emerald-400', 'text-[#CBD5E1]')}`}>
              {totalWalletBalance > 0 ? `+${fmtMoney(totalWalletBalance)}` : fmtMoney(totalWalletBalance)}
            </div>
          </div>
          <div className="rounded-2xl bg-[#16243D] p-3">
            <div className="flex items-center gap-1.5 text-[#9BB0C9]">
              <MSym name="savings" size={15} /> {lang === 'en' ? 'Savings' : 'စုငွေ'}
            </div>
            <div className="font-bold text-emerald-400 tabular-nums mt-1">
              {Math.round(totalSavings) > 0 ? `+${fmtMoney(totalSavings)}` : fmtMoney(totalSavings)}
            </div>
          </div>
          <div className="rounded-2xl bg-[#16243D] p-3">
            <div className="flex items-center gap-1.5 text-[#9BB0C9]">
              <MSym name="call_received" size={15} /> {lang === 'en' ? 'Receivable' : 'ရရန်'}
            </div>
            <div className="font-bold text-sky-300 tabular-nums mt-1">
              {Math.round(totalReceivable) > 0 ? `+${fmtMoney(totalReceivable)}` : fmtMoney(totalReceivable)}
            </div>
          </div>
          <div className="rounded-2xl bg-[#16243D] p-3">
            <div className="flex items-center gap-1.5 text-[#9BB0C9]">
              <MSym name="call_made" size={15} /> {lang === 'en' ? 'Payable' : 'ပေးရန်'}
            </div>
            <div className="font-bold text-rose-400 tabular-nums mt-1">
              {Math.round(totalPayable) > 0 ? `-${fmtMoney(totalPayable)}` : fmtMoney(totalPayable)}
            </div>
          </div>
        </div>
      </section>

      {/* Net Worth Trend Chart */}
      <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 sm:p-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-[#E8EFF8]">
            {lang === 'en' ? '6-Month Net Worth Trend' : '၆ လအတွင်း အသားတင် ပိုင်ဆိုင်မှု ပြောင်းလဲမှု'}
          </h2>
          {(lang === 'en' ? netWorthAxis.suffixEn : netWorthAxis.suffixMy) && (
            <span className="text-xs text-[#9BB0C9] tabular-nums shrink-0">
              {lang === 'en' ? `Unit: ${netWorthAxis.suffixEn}` : `ယူနစ်: ${netWorthAxis.suffixMy}`}
            </span>
          )}
        </div>
        <div className="h-[220px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={netWorthTrend} margin={{ top: 8, right: 18, left: 8, bottom: 4 }}>
              <defs>
                <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.4} />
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
              <Tooltip
                contentStyle={{ backgroundColor: 'var(--chart-tooltip-bg)', border: '1px solid var(--chart-tooltip-border)', borderRadius: '14px', color: 'var(--text-primary)', fontSize: '12px' }}
                itemStyle={{ color: 'var(--text-primary)' }}
                labelStyle={{ color: 'var(--text-secondary)' }}
                formatter={(val) => fmtMoney(Number(val))}
              />
              <Area
                type="monotone"
                dataKey="netWorth"
                name={getText(lang, 'netWorth')}
                stroke="var(--accent)"
                strokeWidth={2.5}
                fill="url(#nwGrad)"
                dot={{ r: 3.5, fill: 'var(--accent)', strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
};
