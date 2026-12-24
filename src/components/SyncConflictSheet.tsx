import React, { useEffect, useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { SyncResolutionChoice, SyncSidePreview } from '../types';
import { formatBurmeseDateTime, formatMoney, getAmountToneClass } from '../utils/format';
import { BottomSheet, ConfirmDialog } from './UI';
import { MSym } from './MSym';

const WalletPreviewRow: React.FC<{
  preview: SyncSidePreview;
  lang: 'my' | 'en';
}> = ({ preview, lang }) => {
  if (preview.walletBalances.length === 0) return null;
  return (
    <div className="mt-2 pt-2 border-t border-slate-400/12 grid grid-cols-2 gap-x-2.5 gap-y-1 text-[11px]">
      {preview.walletBalances.map((w) => (
        <div key={w.id} className="flex items-center justify-between gap-1 min-w-0">
          <span className="text-[#9BB0C9] truncate">{w.name}</span>
          <span
            className={`font-semibold tabular-nums shrink-0 ${getAmountToneClass(
              w.balance,
              'text-emerald-400',
              'text-[#E8EFF8]'
            )}`}
          >
            {formatMoney(w.balance, lang)}
          </span>
        </div>
      ))}
    </div>
  );
};

export const SyncConflictSheet: React.FC = () => {
  const {
    lang,
    pendingSyncConflict,
    syncConflictSheetOpen,
    syncConflictBusy,
    closeSyncConflictSheet,
    resolvePendingSyncConflict,
  } = useFinance();

  const [confirmChoice, setConfirmChoice] = useState<'cloud' | 'local' | null>(null);
  const [showWalletDetail, setShowWalletDetail] = useState(false);

  useEffect(() => {
    if (!syncConflictSheetOpen) {
      setConfirmChoice(null);
      setShowWalletDetail(false);
    }
  }, [syncConflictSheetOpen]);

  if (!pendingSyncConflict) return null;

  const { local, cloud, merged } = pendingSyncConflict;

  const fmtTime = (iso: string | null) => {
    if (!iso) return lang === 'en' ? 'Unknown' : 'မသိရှိပါ';
    return lang === 'en' ? new Date(iso).toLocaleString() : formatBurmeseDateTime(iso);
  };

  const handleChoose = async (choice: SyncResolutionChoice) => {
    if (syncConflictBusy) return;
    if (choice === 'cloud' || choice === 'local') {
      setConfirmChoice(choice);
      return;
    }
    await resolvePendingSyncConflict('merge');
  };

  const handleConfirmDestructive = async () => {
    if (!confirmChoice || syncConflictBusy) return;
    const chosen = confirmChoice;
    setConfirmChoice(null);
    await resolvePendingSyncConflict(chosen);
  };

  const triggerLabel = (() => {
    switch (pendingSyncConflict.trigger) {
      case 'login':
        return lang === 'en' ? 'On sign-in pull' : 'အကောင့်ဝင်ချိန် ဆွဲယူမှု';
      case 'pull':
        return lang === 'en' ? 'On cloud pull' : 'Cloud မှ ဆွဲယူချိန်';
      case 'push_conflict':
        return lang === 'en' ? 'Cloud changed before push' : 'မပို့မီ Cloud ပြောင်းလဲသွားသည်';
      default:
        return lang === 'en' ? 'On Sync now' : 'Sync now ချိန်';
    }
  })();

  return (
    <>
      <BottomSheet
        open={syncConflictSheetOpen}
        onClose={() => {
          if (!syncConflictBusy) closeSyncConflictSheet();
        }}
        title={lang === 'en' ? 'Choose Sync Data' : 'Sync ဒေတာ ရွေးချယ်ပါ'}
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-3.5">
          {/* Header notice */}
          <div className="rounded-2xl bg-amber-500/12 border border-amber-400/35 p-3 flex items-start gap-2.5">
            <MSym name="warning" size={18} className="text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0 text-xs leading-relaxed">
              <div className="font-semibold text-amber-200">
                {lang === 'en'
                  ? `Local and cloud data differ (${triggerLabel})`
                  : `ဒီဖုန်းနှင့် Cloud ဒေတာ ကွဲလွဲနေပါသည် (${triggerLabel})`}
              </div>
              <p className="text-amber-100/85 mt-0.5">
                {lang === 'en'
                  ? 'Nothing has been changed yet. Pick one option below — the result is saved to the single finance_web_v1 copy.'
                  : 'မည်သည့်ဒေတာမျှ မပြောင်းသေးပါ။ အောက်ပါ တစ်ခုကို ရွေးချယ်ပါ — finance_web_v1 တစောင်တည်းသို့သာ သိမ်းဆည်းပါမည်။'}
              </p>
            </div>
          </div>

          {/* Local vs Cloud quick comparison */}
          <div className="rounded-2xl bg-[#0B1426] border border-slate-400/15 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#9BB0C9]">
                {lang === 'en' ? 'Current comparison' : 'လက်ရှိ နှိုင်းယှဉ်ချက်'}
              </span>
              <button
                type="button"
                onClick={() => setShowWalletDetail((v) => !v)}
                className="text-[11px] font-medium text-cyan-300 hover:underline whitespace-nowrap"
              >
                {showWalletDetail
                  ? lang === 'en' ? 'Hide wallets' : 'အိတ်များ ပိတ်မည်'
                  : lang === 'en' ? 'Show wallets' : 'အိတ်လက်ကျန် ကြည့်မည်'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {/* Local */}
              <div className="rounded-xl bg-[#101C32] border border-slate-400/12 p-2.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E8EFF8]">
                  <MSym name="smartphone" size={15} className="text-cyan-300 shrink-0" />
                  <span className="truncate">{lang === 'en' ? 'This device' : 'ဒီဖုန်း'}</span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-[11px] text-[#9BB0C9] tabular-nums">
                    {local.txCount} {lang === 'en' ? 'txs' : 'စာရင်း'}
                  </span>
                  <span
                    className={`text-xs font-bold tabular-nums ${getAmountToneClass(
                      local.totalBalance,
                      'text-emerald-400',
                      'text-[#E8EFF8]'
                    )}`}
                  >
                    {formatMoney(local.totalBalance, lang)}
                  </span>
                </div>
                <div className="mt-1 text-[10px] text-[#6C82A0] truncate tabular-nums">
                  {fmtTime(local.lastModified)}
                </div>
                {showWalletDetail && <WalletPreviewRow preview={local} lang={lang} />}
              </div>

              {/* Cloud */}
              <div className="rounded-xl bg-[#101C32] border border-slate-400/12 p-2.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E8EFF8]">
                  <MSym name="cloud_sync" size={15} className="text-cyan-300 shrink-0" />
                  <span className="truncate">Cloud (finance_web_v1)</span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-[11px] text-[#9BB0C9] tabular-nums">
                    {cloud.txCount} {lang === 'en' ? 'txs' : 'စာရင်း'}
                  </span>
                  <span
                    className={`text-xs font-bold tabular-nums ${getAmountToneClass(
                      cloud.totalBalance,
                      'text-emerald-400',
                      'text-[#E8EFF8]'
                    )}`}
                  >
                    {formatMoney(cloud.totalBalance, lang)}
                  </span>
                </div>
                <div className="mt-1 text-[10px] text-[#6C82A0] truncate tabular-nums">
                  {fmtTime(cloud.lastModified)}
                </div>
                {showWalletDetail && <WalletPreviewRow preview={cloud} lang={lang} />}
              </div>
            </div>
          </div>

          {/* 3 Explicit User Choices */}
          <div className="space-y-2.5">
            {/* Option 1: Merge (Safe default highlighted, still requires tap) */}
            <button
              type="button"
              disabled={syncConflictBusy}
              onClick={() => void handleChoose('merge')}
              className="w-full text-left rounded-2xl bg-cyan-400/10 border-2 border-cyan-400/55 hover:bg-cyan-400/15 active:scale-[0.99] transition-all p-3.5 disabled:opacity-50"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="h-9 w-9 rounded-xl bg-cyan-400/20 text-cyan-300 flex items-center justify-center shrink-0">
                    <MSym name="swap_horiz" size={20} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-[#F1F5F9]">
                        {lang === 'en' ? 'Merge' : 'ပေါင်းမည် (Merge)'}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-cyan-400/20 text-cyan-200 whitespace-nowrap">
                        {lang === 'en' ? 'Recommended' : 'အကြံပြုချက်'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#9BB0C9] mt-0.5 leading-snug">
                      {lang === 'en'
                        ? 'Combine both sides and skip duplicate IDs.'
                        : 'နှစ်ခုလုံးကို ပေါင်းစပ်ပြီး ID ထပ်တူများကို ကျော်သွားမည်။'}
                    </div>
                  </div>
                </div>
                {syncConflictBusy && (
                  <MSym name="sync" size={18} className="text-cyan-300 animate-spin shrink-0 mt-1" />
                )}
              </div>

              <div className="mt-2.5 pt-2 border-t border-cyan-400/20 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] tabular-nums">
                <span className="text-[#CBD5E1]">
                  {lang === 'en' ? 'Est. result:' : 'ခန့်မှန်းရလဒ်:'}{' '}
                  <strong className="text-[#F1F5F9]">
                    {merged.txCount} {lang === 'en' ? 'txs' : 'စာရင်း'}
                  </strong>
                  {typeof merged.addedFromCloudCount === 'number' && ` (+${merged.addedFromCloudCount})`}
                  {typeof merged.duplicateSkippedCount === 'number' && merged.duplicateSkippedCount > 0 && (
                    <span className="text-[#9BB0C9]">
                      {' '}
                      · {lang === 'en' ? `${merged.duplicateSkippedCount} dup skipped` : `ထပ်တူ ${merged.duplicateSkippedCount} ကျော်`}
                    </span>
                  )}
                </span>
                <span
                  className={`font-bold ${getAmountToneClass(
                    merged.totalBalance,
                    'text-emerald-400',
                    'text-[#E8EFF8]'
                  )}`}
                >
                  {formatMoney(merged.totalBalance, lang)}
                </span>
              </div>
              {showWalletDetail && <WalletPreviewRow preview={merged} lang={lang} />}
            </button>

            {/* Option 2: Use cloud (destructive to local — asks confirmation) */}
            <button
              type="button"
              disabled={syncConflictBusy}
              onClick={() => void handleChoose('cloud')}
              className="w-full text-left rounded-2xl bg-[#16243D]/80 border border-slate-400/20 hover:border-amber-400/45 active:scale-[0.99] transition-all p-3.5 disabled:opacity-50"
            >
              <div className="flex items-start gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-amber-500/15 text-amber-300 flex items-center justify-center shrink-0">
                  <MSym name="download" size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-[#E8EFF8]">
                    {lang === 'en' ? 'Use cloud' : 'Cloud ကယူမည် (Use cloud)'}
                  </div>
                  <div className="text-[11px] text-[#9BB0C9] mt-0.5 leading-snug">
                    {lang === 'en'
                      ? 'Replace this device with the cloud copy.'
                      : 'ဒီဖုန်းက စာရင်းများကို Cloud ဒေတာဖြင့် အစားထိုးမည်။'}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] tabular-nums">
                    <span className="text-[#CBD5E1]">
                      {cloud.txCount} {lang === 'en' ? 'txs' : 'စာရင်း'} · {fmtTime(cloud.lastModified)}
                    </span>
                    <span
                      className={`font-bold ${getAmountToneClass(
                        cloud.totalBalance,
                        'text-emerald-400',
                        'text-[#E8EFF8]'
                      )}`}
                    >
                      {formatMoney(cloud.totalBalance, lang)}
                    </span>
                  </div>
                </div>
              </div>
            </button>

            {/* Option 3: Keep this device (destructive to cloud — asks confirmation) */}
            <button
              type="button"
              disabled={syncConflictBusy}
              onClick={() => void handleChoose('local')}
              className="w-full text-left rounded-2xl bg-[#16243D]/80 border border-slate-400/20 hover:border-rose-400/45 active:scale-[0.99] transition-all p-3.5 disabled:opacity-50"
            >
              <div className="flex items-start gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-rose-500/15 text-rose-300 flex items-center justify-center shrink-0">
                  <MSym name="upload" size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-[#E8EFF8]">
                    {lang === 'en' ? 'Keep this device' : 'ဒီဖုန်းကဟာ ထားမည်'}
                  </div>
                  <div className="text-[11px] text-[#9BB0C9] mt-0.5 leading-snug">
                    {lang === 'en'
                      ? 'Push local data and overwrite the single cloud record.'
                      : 'ဒီဖုန်းက ဒေတာဖြင့် Cloud finance_web_v1 ကို အစားထိုးမည်။'}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] tabular-nums">
                    <span className="text-[#CBD5E1]">
                      {local.txCount} {lang === 'en' ? 'txs' : 'စာရင်း'} · {fmtTime(local.lastModified)}
                    </span>
                    <span
                      className={`font-bold ${getAmountToneClass(
                        local.totalBalance,
                        'text-emerald-400',
                        'text-[#E8EFF8]'
                      )}`}
                    >
                      {formatMoney(local.totalBalance, lang)}
                    </span>
                  </div>
                </div>
              </div>
            </button>
          </div>

          {/* Cancel / pause without changing anything */}
          <button
            type="button"
            disabled={syncConflictBusy}
            onClick={closeSyncConflictSheet}
            className="w-full min-h-[44px] rounded-2xl bg-slate-400/10 hover:bg-slate-400/18 text-[#CBD5E1] text-sm font-medium transition-colors disabled:opacity-50"
          >
            {lang === 'en' ? 'Cancel (pause sync)' : 'ပယ်ဖျက်မည် (Sync ခဏရပ်ထားမည်)'}
          </button>
        </div>
      </BottomSheet>

      {/* One confirmation warning for destructive choices */}
      <ConfirmDialog
        open={confirmChoice !== null}
        title={
          confirmChoice === 'cloud'
            ? lang === 'en' ? 'Replace local data?' : 'ဒီဖုန်းက ဒေတာကို အစားထိုးမလား?'
            : lang === 'en' ? 'Overwrite cloud copy?' : 'Cloud ဒေတာကို အစားထိုးမလား?'
        }
        message={
          confirmChoice === 'cloud'
            ? lang === 'en'
              ? `This will replace ${local.txCount} local transaction(s) (${formatMoney(local.totalBalance, lang)}) with the cloud copy (${cloud.txCount} txs, ${formatMoney(cloud.totalBalance, lang)}). This cannot be undone automatically.`
              : `ဒီဖုန်းရှိ စာရင်း ${local.txCount} ခု (${formatMoney(local.totalBalance, lang)}) ကို Cloud ဒေတာ (${cloud.txCount} ခု၊ ${formatMoney(cloud.totalBalance, lang)}) ဖြင့် အစားထိုးပါမည်။`
            : lang === 'en'
            ? `This will overwrite the single cloud finance_web_v1 copy (${cloud.txCount} txs, ${formatMoney(cloud.totalBalance, lang)}) with this device's data (${local.txCount} txs, ${formatMoney(local.totalBalance, lang)}).`
            : `Cloud ရှိ finance_web_v1 တစောင်တည်း (${cloud.txCount} ခု၊ ${formatMoney(cloud.totalBalance, lang)}) ကို ဒီဖုန်းရှိ ဒေတာ (${local.txCount} ခု၊ ${formatMoney(local.totalBalance, lang)}) ဖြင့် အစားထိုးပါမည်။`
        }
        confirmLabel={
          confirmChoice === 'cloud'
            ? lang === 'en' ? 'Use cloud' : 'Cloud ကယူမည်'
            : lang === 'en' ? 'Keep this device' : 'ဒီဖုန်းကဟာ ထားမည်'
        }
        cancelLabel={lang === 'en' ? 'Back' : 'နောက်သို့'}
        danger
        onConfirm={() => {
          void handleConfirmDestructive();
        }}
        onCancel={() => setConfirmChoice(null)}
      />
    </>
  );
};
