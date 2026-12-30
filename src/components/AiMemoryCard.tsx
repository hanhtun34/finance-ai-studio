import React, { useMemo, useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import {
  addMemoryGoal,
  deleteMerchantMapping,
  formatYangonDateTime,
  MAX_CUSTOM_INSTRUCTION_LEN,
  MAX_GOAL_TEXT_LEN,
  NOVA_TONE_PRESETS,
  removeMemoryGoal,
  resetAiMemoryData,
} from '../utils/aiMemory';
import { ConfirmDialog } from './UI';
import { MSym } from './MSym';

export const AiMemoryCard: React.FC<{
  onRequestLogin: () => void;
}> = ({ onRequestLogin }) => {
  const {
    data,
    lang,
    isOnline,
    authSession,
    aiMemory,
    aiMemoryBackupBusy,
    updateAiMemory,
    backupAiMemoryNow,
  } = useFinance();

  const [goalDraft, setGoalDraft] = useState('');
  const [showMemoryList, setShowMemoryList] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const browserOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;
  const offlineNow = !isOnline || browserOffline;

  const merchantEntries = useMemo(
    () =>
      Object.entries(aiMemory.merchantMappings).sort(
        (a, b) => b[1].updatedAt - a[1].updatedAt
      ),
    [aiMemory.merchantMappings]
  );

  const activeSavingsGoalNames = useMemo(
    () =>
      data.savingsGoals
        .filter((g) => g.targetAmount > 0 && g.savedAmount < g.targetAmount)
        .slice(0, 6)
        .map((g) => {
          const pct = Math.min(100, Math.round((g.savedAmount / g.targetAmount) * 100));
          return `${g.name} (${pct}%)`;
        }),
    [data.savingsGoals]
  );

  const walletNameById = useMemo(
    () => new Map(data.wallets.map((w) => [w.id, w.name])),
    [data.wallets]
  );

  const lastBackupText = aiMemory.lastMemoryBackupAt > 0
    ? `${formatYangonDateTime(aiMemory.lastMemoryBackupAt)} (Asia/Yangon)`
    : lang === 'en'
    ? 'Not backed up yet'
    : 'Backup မလုပ်ရသေးပါ';

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = goalDraft.trim();
    if (!clean) return;
    updateAiMemory((prev) => addMemoryGoal(prev, clean, Date.now()));
    setGoalDraft('');
  };

  // Logged-out state: hide interactive AI Memory ON/OFF toggle and show clean locked card (never deletes saved local memory)
  if (!authSession) {
    return (
      <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/15 p-4 space-y-3 overflow-hidden">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-11 w-11 rounded-2xl bg-slate-500/15 text-slate-300 flex items-center justify-center shrink-0">
            <MSym name="lock" size={22} />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-sm font-semibold text-[#E8EFF8]">
              {lang === 'en' ? 'AI Memory' : 'AI Memory'}
            </div>
            <p className="text-xs text-[#CBD5E1] leading-relaxed break-words">
              AI Memory ကို အသုံးပြုရန် အကောင့် အရင်ဝင်ပါ
            </p>
            <p className="text-xs text-[#9BB0C9] leading-relaxed break-words">
              {lang === 'en'
                ? 'Your locally saved memory stays safe and resumes automatically after sign-in.'
                : 'စက်တွင်းသိမ်းထားသော memory များကို မဖျက်ပစ်ဘဲ အကောင့်ဝင်လိုက်သည်နှင့် ပြန်လည်အသုံးပြုနိုင်ပါမည်။'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRequestLogin}
          className="w-full min-h-[44px] px-4 rounded-2xl bg-cyan-400/15 border border-cyan-400/35 text-cyan-200 text-xs font-semibold hover:bg-cyan-400/25 transition-colors flex items-center justify-center gap-2"
        >
          <MSym name="login" size={18} />
          <span>{lang === 'en' ? 'Sign in to unlock AI Memory' : 'အကောင့်ဝင်ရန်'}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-[24px] bg-[#0F1A2E] border border-cyan-400/20 p-4 space-y-4 overflow-hidden">
      {/* Header + Master ON/OFF Toggle */}
      <div className="flex items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="m3-tonal-chip h-11 w-11 rounded-2xl flex items-center justify-center shrink-0">
            <MSym name="psychology" size={22} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#E8EFF8] truncate">
              {lang === 'en' ? 'AI Memory' : 'AI Memory'}
            </div>
            <div className="text-xs text-[#9BB0C9] break-words">
              {aiMemory.memoryEnabled
                ? lang === 'en'
                  ? 'Active across Nova, Advisor, Scanner & Alerts'
                  : 'Nova၊ အကြံပေး၊ ပြေစာစကန် နှင့် သတိပေးချက်များတွင် အသုံးပြုနေသည်'
                : lang === 'en'
                ? 'Paused (turn on to personalize)'
                : 'ပိတ်ထားသည် (ဖွင့်ပါက စိတ်ကြိုက်သုံးနိုင်မည်)'}
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={aiMemory.memoryEnabled}
          aria-label="Toggle AI Memory"
          onClick={() => updateAiMemory({ memoryEnabled: !aiMemory.memoryEnabled })}
          className={`relative inline-flex h-11 w-16 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
            aiMemory.memoryEnabled
              ? 'bg-cyan-400/25 border-cyan-300'
              : 'bg-[#192844] border-slate-400/25'
          }`}
        >
          <span
            className={`inline-block h-7 w-7 rounded-full transition-transform shadow-sm ${
              aiMemory.memoryEnabled
                ? 'translate-x-7 bg-cyan-300'
                : 'translate-x-1.5 bg-slate-300'
            }`}
          />
        </button>
      </div>

      {/* Nova Tone Presets (3 pills, >= 44px touch target) */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-[#CBD5E1]">
          {lang === 'en' ? 'Nova Tone Presets' : 'Nova စကားပြောပုံစံ'}
        </div>
        <div className="flex flex-wrap gap-2">
          {NOVA_TONE_PRESETS.map((preset) => {
            const active = aiMemory.novaTone === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => updateAiMemory({ novaTone: preset.id })}
                className={`min-h-[44px] px-3.5 py-2 rounded-2xl border text-xs font-semibold transition-colors whitespace-normal text-left ${
                  active
                    ? 'bg-cyan-400/20 border-cyan-400/60 text-cyan-100'
                    : 'bg-[#16243D] border-slate-400/18 text-[#CBD5E1] hover:bg-[#1D2E4D]'
                }`}
              >
                {lang === 'en' ? preset.labelEn : preset.labelMy}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Instruction textarea (max 300 chars) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="ngwe-ai-custom-instruction" className="text-xs font-semibold text-[#CBD5E1]">
            ကိုယ်ပိုင် ညွှန်ကြားချက်
          </label>
          <span className="text-xs text-[#9BB0C9] tabular-nums shrink-0">
            {aiMemory.customInstruction.length}/{MAX_CUSTOM_INSTRUCTION_LEN}
          </span>
        </div>
        <textarea
          id="ngwe-ai-custom-instruction"
          rows={3}
          maxLength={MAX_CUSTOM_INSTRUCTION_LEN}
          value={aiMemory.customInstruction}
          onChange={(e) =>
            updateAiMemory({
              customInstruction: e.target.value.slice(0, MAX_CUSTOM_INSTRUCTION_LEN),
            })
          }
          placeholder={
            lang === 'en'
              ? 'e.g. Always remind me to set aside rent first.'
              : 'ဥပမာ - အိမ်လခအတွက် အရင်ဖယ်ထားဖို့ အမြဲသတိပေးပါ။'
          }
          className="w-full min-h-[76px] rounded-2xl bg-[#0B1426] border border-slate-400/20 px-3.5 py-2.5 text-xs text-[#E8EFF8] placeholder:text-[#7C93B0] focus:outline-none focus:border-cyan-400 resize-y"
        />
      </div>

      {/* Manual Goals Input + Combined Savings Goals preview */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-[#CBD5E1]">
          {lang === 'en' ? 'Remembered Financial Goals' : 'ဘဏ္ဍာရေး ရည်မှန်းချက်များ (Goals)'}
        </div>
        <form onSubmit={handleAddGoal} className="flex items-center gap-2 min-w-0">
          <input
            type="text"
            maxLength={MAX_GOAL_TEXT_LEN}
            value={goalDraft}
            onChange={(e) => setGoalDraft(e.target.value)}
            placeholder={
              lang === 'en'
                ? 'Add a goal (e.g. Save 500k/mo)'
                : 'ရည်မှန်းချက် ထည့်ရန် (ဥပမာ - လစဉ် ၃ သိန်းစု)'
            }
            className="flex-1 min-w-0 min-h-[44px] rounded-2xl bg-[#0B1426] border border-slate-400/20 px-3.5 text-xs text-[#E8EFF8] placeholder:text-[#7C93B0] focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={!goalDraft.trim()}
            className="min-h-[44px] px-4 rounded-2xl bg-cyan-400 text-[#061220] text-xs font-bold hover:bg-cyan-300 disabled:opacity-45 shrink-0"
          >
            {lang === 'en' ? 'Add' : 'ထည့်'}
          </button>
        </form>
        {activeSavingsGoalNames.length > 0 && (
          <div className="flex flex-wrap gap-1.5 items-center">
            <span className="text-xs text-[#9BB0C9]">
              {lang === 'en' ? 'Linked Savings:' : 'Savings မှ:'}
            </span>
            {activeSavingsGoalNames.map((sg) => (
              <span
                key={sg}
                className="px-2.5 py-1 rounded-xl bg-emerald-500/12 border border-emerald-400/25 text-xs text-emerald-200 break-words max-w-full"
              >
                {sg}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Notification Rules Toggles */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-[#CBD5E1]">
          {lang === 'en' ? 'Notification Rules' : 'သတိပေးချက် စည်းမျဉ်းများ'}
        </div>
        <div className="rounded-2xl bg-[#0B1426] border border-slate-400/12 divide-y divide-slate-400/10 overflow-hidden">
          {(
            [
              {
                key: 'priorityDebtDue',
                my: 'အကြွေးရက်နီး/ကျော်လွန် ဦးစားပေး',
                en: 'Prioritize due debts',
              },
              {
                key: 'budgetWarn80',
                my: 'ဘတ်ဂျက် 80% သတိပေးချက်',
                en: 'Budget 80% warning',
              },
              {
                key: 'recurringBillSoon',
                my: 'ပုံမှန်စာရင်း ရက်နီးသတိပေး',
                en: 'Upcoming recurring bills',
              },
              {
                key: 'quietMode',
                my: 'Quiet Mode (အရေးကြီးဆုံးသာ ပြ)',
                en: 'Quiet Mode (critical alerts only)',
              },
            ] as const
          ).map((rule) => {
            const checked = aiMemory.notificationRules[rule.key];
            return (
              <button
                key={rule.key}
                type="button"
                role="switch"
                aria-checked={checked}
                onClick={() =>
                  updateAiMemory({
                    notificationRules: {
                      ...aiMemory.notificationRules,
                      [rule.key]: !checked,
                    },
                  })
                }
                className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#16243D]/55 transition-colors"
              >
                <span className="text-xs text-[#E8EFF8] min-w-0 break-words">
                  {lang === 'en' ? rule.en : rule.my}
                </span>
                <span
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                    checked ? 'bg-cyan-400 border-cyan-300' : 'bg-[#192844] border-slate-400/25'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full transition-transform ${
                      checked ? 'translate-x-5 bg-[#061220]' : 'translate-x-1 bg-slate-300'
                    }`}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* View / Clear Memory */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMemoryList((v) => !v)}
            className="min-h-[44px] px-3.5 rounded-2xl bg-[#16243D] border border-slate-400/18 text-xs font-semibold text-[#E8EFF8] hover:bg-[#1D2E4D] flex items-center gap-1.5"
          >
            <MSym name={showMemoryList ? 'expand_less' : 'visibility'} size={18} />
            <span>
              {lang === 'en' ? 'View Memory' : 'Memory ကြည့်ရန်'} ({aiMemory.goals.length + merchantEntries.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="min-h-[44px] px-3.5 rounded-2xl bg-rose-500/12 border border-rose-400/30 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 flex items-center gap-1.5"
          >
            <MSym name="delete_sweep" size={18} />
            <span>{lang === 'en' ? 'Clear All' : 'အားလုံးဖျက်'}</span>
          </button>
        </div>

        {showMemoryList && (
          <div className="rounded-2xl bg-[#0B1426] border border-slate-400/12 p-3 space-y-3">
            {/* Manual Goals */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#9BB0C9]">
                {lang === 'en' ? `Goals (${aiMemory.goals.length})` : `ရည်မှန်းချက်များ (${aiMemory.goals.length})`}
              </div>
              {aiMemory.goals.length === 0 ? (
                <p className="text-xs text-[#7C93B0]">
                  {lang === 'en' ? 'No custom goals yet.' : 'ကိုယ်ပိုင် ရည်မှန်းချက် မရှိသေးပါ။'}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {aiMemory.goals.map((g, idx) => (
                    <div
                      key={`${g}_${idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#101C32] border border-slate-400/12 px-3 py-2 min-w-0"
                    >
                      <span className="text-xs text-[#E8EFF8] break-words min-w-0 flex-1">{g}</span>
                      <button
                        type="button"
                        aria-label={`Delete goal ${g}`}
                        onClick={() => updateAiMemory((prev) => removeMemoryGoal(prev, idx, Date.now()))}
                        className="min-h-[44px] min-w-[44px] rounded-xl text-rose-300 hover:bg-rose-500/15 flex items-center justify-center shrink-0"
                      >
                        <MSym name="close" size={18} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Merchant Mappings */}
            <div className="space-y-1.5 pt-2 border-t border-slate-400/10">
              <div className="text-xs font-semibold text-[#9BB0C9]">
                {lang === 'en'
                  ? `Saved Merchants (${merchantEntries.length})`
                  : `မှတ်ထားသော ဆိုင်/Merchant များ (${merchantEntries.length})`}
              </div>
              {merchantEntries.length === 0 ? (
                <p className="text-xs text-[#7C93B0]">
                  {lang === 'en'
                    ? 'Confirm a scanned receipt to save merchant defaults.'
                    : 'ပြေစာစကန်ကို အတည်ပြုသိမ်းဆည်းပါက ဤနေရာတွင် အလိုအလျောက် မှတ်ထားပေးပါမည်။'}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {merchantEntries.map(([key, entry]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#101C32] border border-slate-400/12 px-3 py-2 min-w-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#E8EFF8] break-words">{key}</div>
                        <div className="text-xs text-[#9BB0C9] break-words">
                          {entry.category || '—'} · {walletNameById.get(entry.walletId) || entry.walletId || '—'}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete merchant ${key}`}
                        onClick={() => updateAiMemory((prev) => deleteMerchantMapping(prev, key, Date.now()))}
                        className="min-h-[44px] min-w-[44px] rounded-xl text-rose-300 hover:bg-rose-500/15 flex items-center justify-center shrink-0"
                      >
                        <MSym name="close" size={18} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Backup Status Strip */}
      <div className="rounded-2xl bg-[#0B1426] border border-slate-400/12 p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-xs text-[#CBD5E1] tabular-nums break-words">
            {lang === 'en' ? 'Last backup: ' : 'နောက်ဆုံး Backup: '}
            <span className="text-[#E8EFF8] font-medium">{lastBackupText}</span>
          </div>
          {offlineNow ? (
            <div className="text-xs text-amber-300 flex items-center gap-1.5 break-words">
              <MSym name="cloud_off" size={16} className="shrink-0" />
              <span>လိုင်းမရသေးပါ · နောက်မှ backup လုပ်မည်</span>
            </div>
          ) : (
            <div className="text-xs text-[#9BB0C9]">
              {aiMemory.memoryDirty
                ? lang === 'en'
                  ? 'Unsaved changes · auto-backup checks hourly'
                  : 'ပြောင်းလဲမှုအသစ်ရှိ · 1 နာရီတစ်ကြိမ် အလိုအလျောက် backup လုပ်မည်'
                : lang === 'en'
                ? 'Synced with finance_web_v1'
                : 'finance_web_v1 နှင့် ချိတ်ဆက်ပြီး'}
            </div>
          )}
        </div>
        <button
          type="button"
          disabled={aiMemoryBackupBusy || !aiMemory.memoryEnabled || offlineNow}
          onClick={() => void backupAiMemoryNow({ silent: false })}
          className="min-h-[44px] px-4 rounded-2xl bg-cyan-400/15 border border-cyan-400/35 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/25 disabled:opacity-45 shrink-0 flex items-center gap-1.5"
        >
          <MSym name="cloud_upload" size={18} className={aiMemoryBackupBusy ? 'animate-pulse' : ''} />
          <span>Backup Now</span>
        </button>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        title={lang === 'en' ? 'Clear AI Memory?' : 'AI Memory အားလုံး ဖျက်မလား?'}
        message={
          lang === 'en'
            ? 'This removes custom instructions, remembered goals, and saved merchant mappings.'
            : 'ကိုယ်ပိုင် ညွှန်ကြားချက်၊ ရည်မှန်းချက်များနှင့် မှတ်ထားသော merchant mapping များကို ဖျက်ပစ်ပါမည်။'
        }
        confirmLabel={lang === 'en' ? 'Clear All' : 'အားလုံးဖျက်မည်'}
        onConfirm={() => {
          updateAiMemory((prev) => resetAiMemoryData(prev, Date.now()));
          setConfirmResetOpen(false);
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
};
