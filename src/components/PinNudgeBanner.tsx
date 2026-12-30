import React from 'react';
import { ShieldAlert, X, ChevronRight } from 'lucide-react';

interface PinNudgeBannerProps {
  onOpenPinSettings: () => void;
  onDismiss: () => void;
}

export const PinNudgeBanner: React.FC<PinNudgeBannerProps> = ({
  onOpenPinSettings,
  onDismiss,
}) => {
  return (
    <div
      role="region"
      aria-label="PIN လော့ခ် အကြံပြုချက်"
      data-testid="pin-nudge-banner"
      className="mx-auto mb-3 w-full max-w-full rounded-2xl border border-amber-400/30 bg-[#101C32] px-3 py-2.5 shadow-sm transition-colors duration-150"
    >
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenPinSettings}
          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 py-1 text-left transition-transform duration-150 hover:bg-white/5 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/10 text-amber-300">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold leading-[1.55] text-amber-200">
              PIN လော့ခ် မဖွင့်ထားသေးပါ
            </span>
            <span className="block text-xs leading-[1.55] text-slate-300">
              ကိုယ်ပိုင်ငွေစာရင်းများ လုံခြုံစေရန် နှိပ်၍ PIN သတ်မှတ်ပါ။
            </span>
          </span>
          <ChevronRight
            className="h-4 w-4 shrink-0 text-amber-300/80"
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="PIN လော့ခ် အကြံပြုချက်ကို ပိတ်မည်"
          title="၇ ရက် ပိတ်ထားမည်"
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-400/20 bg-white/5 text-slate-300 transition-colors duration-150 hover:bg-white/10 hover:text-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
