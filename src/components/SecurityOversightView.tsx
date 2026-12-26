import React, { useState } from 'react';
import { OversightMode } from '../types';
import { useFinance } from '../context/FinanceContext';
import { getText } from '../i18n/translations';
import { formatBurmeseDateTime } from '../utils/format';
import { BottomSheet, EmptyState, FieldPickerButton } from './UI';
import { MSym } from './MSym';

export const SecurityOversightView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, updateSettings, clearOversightLog, runOversightCheck } = useFinance();
  const lang = data.settings.language || 'my';
  const mode = data.settings.oversightMode || 'enforce';
  const [modePickerOpen, setModePickerOpen] = useState(false);
  const [testingAi, setTestingAi] = useState(false);

  const modeLabel = (m: OversightMode) =>
    m === 'enforce'
      ? getText(lang, 'oversightEnforce')
      : m === 'monitor'
      ? getText(lang, 'oversightMonitor')
      : getText(lang, 'oversightOff');

  const modeDesc = (m: OversightMode) =>
    m === 'enforce'
      ? getText(lang, 'oversightEnforceDesc')
      : m === 'monitor'
      ? getText(lang, 'oversightMonitorDesc')
      : getText(lang, 'oversightOffDesc');

  const handleTestRule = async (kind: 'safe' | 'blocked' | 'ambiguous') => {
    try {
      if (kind === 'safe') {
        await runOversightCheck({
          action: 'export_csv',
          summary: lang === 'en' ? 'Self-check: Safe CSV export' : 'စမ်းသပ်ချက်: လုံခြုံသော CSV ထုတ်ယူမှု',
        });
      } else if (kind === 'blocked') {
        await runOversightCheck({
          action: 'bulk_delete',
          summary: lang === 'en' ? 'Self-check: Bulk delete protection' : 'စမ်းသပ်ချက်: အစုလိုက် ဖျက်ခြင်း တားဆီးမှု',
        });
      } else {
        if (testingAi) return;
        setTestingAi(true);
        await runOversightCheck({
          action: 'add_transaction',
          amount: 25_000_000,
          note: 'High-value transfer check',
          summary: lang === 'en' ? 'Self-check: Ambiguous 25,000,000 Ks entry' : 'စမ်းသပ်ချက်: 25,000,000 ကျပ် ပမာဏကြီး စစ်ဆေးမှု',
        });
      }
    } finally {
      if (kind === 'ambiguous') setTestingAi(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label={getText(lang, 'back')}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#0F1A2E] border border-slate-400/15 text-[#CBD5E1] hover:text-cyan-300 shrink-0"
          >
            <MSym name="arrow_back" size={20} />
          </button>
          <h1 className="text-base sm:text-lg font-bold text-[#E8EFF8] truncate">
            {getText(lang, 'securityOversight')}
          </h1>
        </div>
      </div>

      {/* Mode Selector (hidden until tapped!) */}
      <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 space-y-3">
        <FieldPickerButton
          label={getText(lang, 'oversightMode')}
          valueText={modeLabel(mode)}
          accentColor={mode === 'enforce' ? '#22D3EE' : mode === 'monitor' ? '#FBBF24' : '#94A3B8'}
          icon={<MSym name={mode === 'enforce' ? 'verified_user' : mode === 'monitor' ? 'visibility' : 'gpp_maybe'} size={20} />}
          onClick={() => setModePickerOpen(true)}
        />
        <p className="text-xs text-[#9BB0C9] leading-relaxed px-1">{modeDesc(mode)}</p>

        <div className="pt-2 border-t border-slate-400/10 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleTestRule('safe')}
            className="min-h-[34px] px-3 rounded-xl bg-emerald-500/12 text-emerald-300 text-xs font-medium hover:bg-emerald-500/20"
          >
            {lang === 'en' ? 'Test Safe Rule' : 'လုံခြုံ စမ်းသပ်'}
          </button>
          <button
            type="button"
            onClick={() => handleTestRule('blocked')}
            className="min-h-[34px] px-3 rounded-xl bg-rose-500/12 text-rose-300 text-xs font-medium hover:bg-rose-500/20"
          >
            {lang === 'en' ? 'Test Blocked Rule' : 'တားဆီး စမ်းသပ်'}
          </button>
          <button
            type="button"
            disabled={testingAi}
            onClick={() => handleTestRule('ambiguous')}
            className="min-h-[34px] px-3 rounded-xl bg-amber-500/12 text-amber-200 text-xs font-medium hover:bg-amber-500/20 disabled:opacity-60"
          >
            {testingAi
              ? lang === 'en' ? 'Checking AI...' : 'စစ်ဆေးနေသည်...'
              : lang === 'en' ? 'Test AI Review' : 'AI စစ်ဆေးမှု စမ်းသပ်'}
          </button>
        </div>
      </section>

      {/* Oversight Log */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold text-[#9BB0C9]">
            {getText(lang, 'oversightLog')} ({data.oversightLog.length})
          </h2>
          {data.oversightLog.length > 0 && (
            <button
              type="button"
              onClick={clearOversightLog}
              className="text-xs text-rose-300 hover:text-rose-200 font-medium"
            >
              {getText(lang, 'oversightClearLog')}
            </button>
          )}
        </div>

        {data.oversightLog.length === 0 ? (
          <EmptyState
            icon={<MSym name="policy" size={24} />}
            title={getText(lang, 'oversightNoLog')}
            description={
              lang === 'en'
                ? 'Every Nova, receipt-save, import, export, and sync action checked by Security Oversight appears here.'
                : 'Nova၊ ပြေစာသိမ်းဆည်းမှု၊ Import/Export နှင့် Sync လုပ်ဆောင်ချက် စစ်ဆေးမှုမှတ်တမ်းများ ဤနေရာတွင် ပေါ်ပါမည်။'
            }
          />
        ) : (
          <div className="space-y-2">
            {data.oversightLog.map((entry) => {
              const colorClass =
                entry.verdict === 'blocked'
                  ? 'border-rose-400/35 bg-rose-500/8'
                  : entry.verdict === 'monitored'
                  ? 'border-amber-400/35 bg-amber-500/8'
                  : 'border-slate-400/12 bg-[#0F1A2E]';
              const verdictColor =
                entry.verdict === 'blocked'
                  ? 'text-rose-300'
                  : entry.verdict === 'monitored'
                  ? 'text-amber-300'
                  : 'text-emerald-400';
              const srcLabel =
                entry.source === 'ai_reviewer'
                  ? 'AI Reviewer'
                  : entry.source === 'bypass'
                  ? 'Bypass'
                  : 'Rule';

              return (
                <div key={entry.id} className={`rounded-2xl border p-3.5 space-y-1 ${colorClass}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-[#E8EFF8] break-words min-w-0">
                      {entry.action}
                    </span>
                    <span className={`text-xs font-bold uppercase shrink-0 ${verdictColor}`}>
                      {entry.verdict}
                    </span>
                  </div>
                  <div className="text-xs text-[#CBD5E1] break-words">{entry.reason}</div>
                  <div className="text-[11px] text-[#9BB0C9] tabular-nums">
                    {formatBurmeseDateTime(entry.timestamp)} · {srcLabel} · {entry.mode}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Mode Picker Bottom Sheet */}
      <BottomSheet
        open={modePickerOpen}
        onClose={() => setModePickerOpen(false)}
        title={getText(lang, 'oversightMode')}
      >
        <div className="space-y-2">
          {(['enforce', 'monitor', 'off'] as OversightMode[]).map((m) => {
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  updateSettings({ oversightMode: m });
                  setModePickerOpen(false);
                }}
                className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 ${
                  active ? 'bg-cyan-400/15 border-cyan-400/45' : 'bg-[#16243D] border-slate-400/12'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#E8EFF8]">{modeLabel(m)}</div>
                  <div className="text-xs text-[#9BB0C9] mt-0.5">{modeDesc(m)}</div>
                </div>
                {active && <MSym name="check" size={20} className="text-cyan-300" />}
              </button>
            );
          })}
        </div>
      </BottomSheet>
    </div>
  );
};
