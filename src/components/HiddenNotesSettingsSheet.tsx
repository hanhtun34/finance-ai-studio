import React, { useState } from 'react';
import { BottomSheet } from './UI';
import { MSym } from './MSym';
import { useFinance } from '../context/FinanceContext';
import {
  isHiddenNotesConfigured,
  validateHiddenNotesPinSetup,
  validateHiddenNotesSequence,
} from '../utils/hiddenNotesStealth';

export const HiddenNotesSettingsSheet: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const { data, lang, setPin, setHiddenNotesSequence, unlockWithPin } = useFinance();
  const configured = isHiddenNotesConfigured(data.settings);
  const pinAlreadyEnabled = Boolean(data.settings.pinEnabled && data.settings.pinHash);

  // First-time setup state
  const [step, setStep] = useState<'guide' | 'pin' | 'sequence'>('guide');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [seqDays, setSeqDays] = useState<number[]>([]);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Stealth neutral-sheet discreet owner access (only revealed after 3 taps on neutral footer)
  const [neutralTapCount, setNeutralTapCount] = useState(0);
  const [ownerVerified, setOwnerVerified] = useState(false);
  const [verifyPinInput, setVerifyPinInput] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [showDiscreetPrompt, setShowDiscreetPrompt] = useState(false);
  const [newSeqDays, setNewSeqDays] = useState<number[]>([]);

  const resetAll = () => {
    setStep('guide');
    setNewPin('');
    setConfirmPin('');
    setSeqDays([]);
    setSetupError(null);
    setBusy(false);
    setNeutralTapCount(0);
    setOwnerVerified(false);
    setVerifyPinInput('');
    setVerifyError(null);
    setShowDiscreetPrompt(false);
    setNewSeqDays([]);
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const toggleDayInList = (list: number[], day: number, setter: (v: number[]) => void) => {
    if (list.includes(day)) {
      setter(list.filter((d) => d !== day));
      return;
    }
    if (list.length >= 3) {
      setter([...list.slice(1), day]);
      return;
    }
    setter([...list, day]);
  };

  const handleEnableSubmit = async () => {
    setSetupError(null);
    const seqCheck = validateHiddenNotesSequence(seqDays, lang);
    if (!seqCheck.ok) {
      setSetupError(seqCheck.error || 'Error');
      return;
    }
    setBusy(true);
    try {
      if (!pinAlreadyEnabled) {
        const pinCheck = validateHiddenNotesPinSetup(newPin, confirmPin, lang);
        if (!pinCheck.ok) {
          setSetupError(pinCheck.error || 'Error');
          setStep('pin');
          setBusy(false);
          return;
        }
        const pinRes = await setPin(newPin);
        if (!pinRes.ok) {
          setSetupError(pinRes.error || 'PIN setup failed');
          setStep('pin');
          setBusy(false);
          return;
        }
      }
      await setHiddenNotesSequence(seqDays);
      handleClose();
    } finally {
      setBusy(false);
    }
  };

  const handleNeutralFooterTap = () => {
    const next = neutralTapCount + 1;
    if (next >= 3) {
      setNeutralTapCount(0);
      if (pinAlreadyEnabled) {
        setShowDiscreetPrompt(true);
      } else {
        setOwnerVerified(true);
      }
    } else {
      setNeutralTapCount(next);
    }
  };

  const handleOwnerPinVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError(null);
    const ok = await unlockWithPin(verifyPinInput);
    if (!ok) {
      setVerifyError(lang === 'en' ? 'Incorrect PIN.' : 'PIN မှားယွင်းနေပါသည်။');
      return;
    }
    setVerifyPinInput('');
    setShowDiscreetPrompt(false);
    setOwnerVerified(true);
  };

  const handleUpdateSequence = async () => {
    setVerifyError(null);
    const check = validateHiddenNotesSequence(newSeqDays, lang);
    if (!check.ok) {
      setVerifyError(check.error || 'Error');
      return;
    }
    setBusy(true);
    try {
      await setHiddenNotesSequence(newSeqDays);
      handleClose();
    } finally {
      setBusy(false);
    }
  };

  // --- STRICT STEALTH SHEET when already configured ---
  if (configured) {
    return (
      <BottomSheet
        open={open}
        onClose={handleClose}
        title={lang === 'en' ? 'Calendar Display' : 'ပြက္ခဒိန် ပြသမှု'}
      >
        {!ownerVerified && !showDiscreetPrompt ? (
          <div className="space-y-3 text-sm text-[#CBD5E1] leading-relaxed">
            <div className="rounded-2xl bg-[#15233E] border border-[rgba(148,163,184,0.16)] p-4 space-y-2">
              <div className="font-semibold text-[#E8EFF8]">
                {lang === 'en' ? 'Monthly Grid & Holidays' : 'လစဉ် ပြက္ခဒိန်နှင့် ရုံးပိတ်ရက်များ'}
              </div>
              <p className="text-xs text-[#9BB0C9] leading-relaxed">
                {lang === 'en'
                  ? 'Shows Myanmar & Japan public holidays, daily income/expense totals, and Myanmar lunar calendar dates offline.'
                  : 'မြန်မာနှင့် ဂျပန် ရုံးပိတ်ရက်များ၊ နေ့စဉ် ဝင်/ထွက် ပမာဏနှင့် မြန်မာလဆန်း/လဆုတ် ရက်စွဲများကို အော့ဖ်လိုင်း ပြသပေးပါသည်။'}
              </p>
            </div>
            <div className="rounded-2xl bg-[#15233E] border border-[rgba(148,163,184,0.16)] p-4 flex items-center justify-between gap-3">
              <span className="text-xs text-[#9BB0C9]">
                {lang === 'en' ? 'First day of week' : 'အပတ်စဉ် ပထမနေ့'}
              </span>
              <span className="text-xs font-medium text-[#E8EFF8]">
                {lang === 'en' ? 'Sunday' : 'တနင်္ဂနွေ'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleNeutralFooterTap}
              className="w-full py-2 text-center text-xs text-[#6C82A0] select-none cursor-default"
            >
              {lang === 'en' ? 'Offline calendar format v1' : 'အော့ဖ်လိုင်း ပြက္ခဒိန် ပုံစံ v1'}
            </button>
          </div>
        ) : showDiscreetPrompt && !ownerVerified ? (
          <form onSubmit={handleOwnerPinVerify} className="space-y-3">
            <div className="rounded-2xl bg-[#15233E] border border-[rgba(148,163,184,0.16)] px-4 py-3">
              <label className="text-xs text-[#B4C6DC]">
                {lang === 'en' ? 'Enter PIN to continue' : 'ဆက်လက်ရန် PIN ထည့်ပါ'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={verifyPinInput}
                onChange={(e) => setVerifyPinInput(e.target.value.replace(/\D/g, ''))}
                className="w-full bg-transparent text-lg font-bold tracking-widest text-[#E8EFF8] mt-1 focus:outline-none"
                autoFocus
              />
            </div>
            {verifyError && <p className="text-xs text-rose-300">{verifyError}</p>}
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold"
            >
              {lang === 'en' ? 'Continue' : 'အတည်ပြုမည်'}
            </button>
          </form>
        ) : (
          <div className="space-y-3.5">
            <p className="text-xs text-[#9BB0C9] leading-relaxed">
              {lang === 'en'
                ? 'Choose 3 new calendar day numbers (1–28) in order to update your unlock sequence. Existing notes are preserved.'
                : 'လျှို့ဝှက်သော့ ပြောင်းရန် ပြက္ခဒိန် ရက်စွဲ ၃ ခု (1–28) အစီအစဉ်လိုက် ရွေးချယ်ပါ။ ရှိပြီးသား မှတ်စုများ လုံးဝ မပျက်ပါ။'}
            </p>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => {
                const idx = newSeqDays.indexOf(day);
                const selected = idx >= 0;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDayInList(newSeqDays, day, setNewSeqDays)}
                    className={`min-h-[44px] rounded-xl text-xs font-semibold border tabular-nums transition-colors ${
                      selected
                        ? 'bg-cyan-400 text-[#061220] border-cyan-400'
                        : 'bg-[#15233E] text-[#CBD5E1] border-[rgba(148,163,184,0.16)]'
                    }`}
                  >
                    {selected ? `${day}` : day}
                  </button>
                );
              })}
            </div>
            {newSeqDays.length > 0 && (
              <div className="text-xs text-cyan-200 tabular-nums">
                {lang === 'en' ? 'Order' : 'အစီအစဉ်'}: {newSeqDays.join(' → ')}
              </div>
            )}
            {verifyError && <p className="text-xs text-rose-300">{verifyError}</p>}
            <button
              type="button"
              disabled={busy || newSeqDays.length < 3}
              onClick={handleUpdateSequence}
              className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold disabled:opacity-50"
            >
              {lang === 'en' ? 'Save Sequence' : 'သော့အသစ် သိမ်းဆည်းမည်'}
            </button>
          </div>
        )}
      </BottomSheet>
    );
  }

  // --- CLEAR FIRST-TIME SETUP GUIDE & WIZARD ---
  return (
    <BottomSheet
      open={open}
      onClose={handleClose}
      title={lang === 'en' ? 'Set up Hidden Notes' : 'လျှို့ဝှက်မှတ်စု သတ်မှတ်ရန်'}
    >
      <div className="space-y-4">
        {step === 'guide' && (
          <>
            <div className="rounded-2xl bg-[#15233E] border border-[rgba(148,163,184,0.16)] p-4 space-y-2.5 text-xs text-[#CBD5E1] leading-relaxed">
              <div className="font-semibold text-sm text-[#E8EFF8]">
                {lang === 'en' ? 'How to enable step-by-step' : 'အဆင့်ဆင့် ဖွင့်လှစ်နည်း'}
              </div>
              <div className="flex items-start gap-2.5">
                <span className="h-5 w-5 rounded-full bg-cyan-400/20 text-cyan-200 font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  1
                </span>
                <span>
                  {pinAlreadyEnabled
                    ? lang === 'en'
                      ? 'Your App PIN is already enabled — it will be kept safely.'
                      : 'App PIN ကို ဖွင့်ထားပြီးသားဖြစ်၍ လက်ရှိ PIN အတိုင်း ဆက်သုံးပါမည်။'
                    : lang === 'en'
                    ? 'Set a 4–6 digit PIN and confirm it to protect your account.'
                    : 'ဂဏန်း ၄–၆ လုံးပါ PIN တစ်ခု သတ်မှတ်ပြီး ထပ်မံအတည်ပြုပါ။'}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="h-5 w-5 rounded-full bg-cyan-400/20 text-cyan-200 font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  2
                </span>
                <span>
                  {lang === 'en'
                    ? 'Pick 3 calendar dates (1–28) in order as your secret unlock sequence.'
                    : 'ပြက္ခဒိန် ရက်စွဲ ၃ ခု (1–28) ကို အစီအစဉ်လိုက် ရွေးချယ်ပြီး လျှို့ဝှက်သော့ သတ်မှတ်ပါ။'}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="h-5 w-5 rounded-full bg-cyan-400/20 text-cyan-200 font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  3
                </span>
                <span>
                  {lang === 'en'
                    ? 'Once enabled, all badges, lock icons, counts, and labels disappear completely so nobody can tell it exists.'
                    : 'ဖွင့်ပြီးသည်နှင့် Settings နှင့် Calendar တွင် အမှတ်အသား၊ အစက်၊ သော့ပုံ၊ အရေအတွက်နှင့် "ဖွင့်ထား" စာသားများ လုံးဝ မပေါ်တော့ပါ။'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setStep(pinAlreadyEnabled ? 'sequence' : 'pin')}
              className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold flex items-center justify-center gap-2"
            >
              <MSym name="arrow_forward" size={18} />
              {lang === 'en' ? 'Start Setup' : 'စတင် သတ်မှတ်မည်'}
            </button>
          </>
        )}

        {step === 'pin' && (
          <div className="space-y-3">
            <div className="text-xs font-semibold text-cyan-200">
              {lang === 'en' ? 'Step 1 of 2 · Set & Confirm PIN' : 'အဆင့် ၁ / ၂ · PIN သတ်မှတ်ပြီး အတည်ပြုပါ'}
            </div>
            <div className="rounded-2xl bg-[#15233E] border border-[rgba(148,163,184,0.16)] px-4 py-3">
              <label className="text-xs text-[#B4C6DC]">
                {lang === 'en' ? 'New PIN (4–6 digits)' : 'PIN အသစ် (ဂဏန်း ၄–၆ လုံး)'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                className="w-full bg-transparent text-lg font-bold tracking-widest text-[#E8EFF8] mt-1 focus:outline-none"
                autoFocus
              />
            </div>
            <div className="rounded-2xl bg-[#15233E] border border-[rgba(148,163,184,0.16)] px-4 py-3">
              <label className="text-xs text-[#B4C6DC]">
                {lang === 'en' ? 'Confirm PIN' : 'PIN ထပ်မံ အတည်ပြုပါ'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                className="w-full bg-transparent text-lg font-bold tracking-widest text-[#E8EFF8] mt-1 focus:outline-none"
              />
            </div>
            {setupError && <p className="text-xs text-rose-300 leading-relaxed">{setupError}</p>}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSetupError(null);
                  setStep('guide');
                }}
                className="min-h-[46px] rounded-2xl bg-[#15233E] border border-[rgba(148,163,184,0.16)] text-sm font-medium text-[#CBD5E1]"
              >
                {lang === 'en' ? 'Back' : 'နောက်သို့'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const check = validateHiddenNotesPinSetup(newPin, confirmPin, lang);
                  if (!check.ok) {
                    setSetupError(check.error || 'Error');
                    return;
                  }
                  setSetupError(null);
                  setStep('sequence');
                }}
                className="min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold"
              >
                {lang === 'en' ? 'Next' : 'ရှေ့ဆက်မည်'}
              </button>
            </div>
          </div>
        )}

        {step === 'sequence' && (
          <div className="space-y-3">
            <div className="text-xs font-semibold text-cyan-200">
              {pinAlreadyEnabled
                ? lang === 'en'
                  ? 'Pick 3 Secret Calendar Days'
                  : 'ပြက္ခဒိန် ရက်စွဲ ၃ ခု အစီအစဉ်လိုက် ရွေးပါ'
                : lang === 'en'
                ? 'Step 2 of 2 · Pick 3 Secret Calendar Days'
                : 'အဆင့် ၂ / ၂ · ပြက္ခဒိန် ရက်စွဲ ၃ ခု အစီအစဉ်လိုက် ရွေးပါ'}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => {
                const selected = seqDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDayInList(seqDays, day, setSeqDays)}
                    className={`min-h-[44px] rounded-xl text-xs font-semibold border tabular-nums transition-colors ${
                      selected
                        ? 'bg-cyan-400 text-[#061220] border-cyan-400'
                        : 'bg-[#15233E] text-[#CBD5E1] border-[rgba(148,163,184,0.16)]'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            <div className="text-xs text-[#9BB0C9] tabular-nums">
              {seqDays.length > 0
                ? `${lang === 'en' ? 'Selected order' : 'ရွေးထားသော အစီအစဉ်'}: ${seqDays.join(' → ')}`
                : lang === 'en'
                ? 'Select 3 days in order (e.g. 5 → 12 → 20).'
                : 'ရက်စွဲ ၃ ခု ရွေးပါ (ဥပမာ: 5 → 12 → 20)။'}
            </div>
            {setupError && <p className="text-xs text-rose-300 leading-relaxed">{setupError}</p>}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSetupError(null);
                  setStep(pinAlreadyEnabled ? 'guide' : 'pin');
                }}
                className="min-h-[46px] rounded-2xl bg-[#15233E] border border-[rgba(148,163,184,0.16)] text-sm font-medium text-[#CBD5E1]"
              >
                {lang === 'en' ? 'Back' : 'နောက်သို့'}
              </button>
              <button
                type="button"
                disabled={busy || seqDays.length < 3}
                onClick={handleEnableSubmit}
                className="min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold disabled:opacity-50"
              >
                {busy
                  ? lang === 'en'
                    ? 'Saving...'
                    : 'သိမ်းဆည်းနေ...'
                  : lang === 'en'
                  ? 'Enable Hidden Notes'
                  : 'ဖွင့်မည် (Enable)'}
              </button>
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
