import React from 'react';
import { BottomSheet } from './UI';
import { MSym } from './MSym';
import { AvatarDisplay } from './AvatarDisplay';
import { AnimatedWalletIconSVG } from './AnimatedWalletIcons';
import { useFinance } from '../context/FinanceContext';
import {
  APP_ICON_DESIGNS,
  AppIconId,
  DEFAULT_APP_ICON_ID,
  applyAppIconToDocument,
  getAppIconMeta,
  getStoredBadgeEnabled,
  isAppBadgeSupported,
  normalizeAppIconId,
  setStoredAppIconId,
  setStoredBadgeEnabled,
  syncAppBadge,
} from '../utils/appIcons';

const AnimatedInAppPreview: React.FC<{ id: AppIconId }> = ({ id }) => {
  if (id === 'kpay_blue') {
    return (
      <div
        className="w-16 h-16 rounded-2xl flex items-center justify-center shadow-inner overflow-hidden"
        style={{ backgroundColor: '#0B57A4', color: '#FFFFFF' }}
      >
        <AnimatedWalletIconSVG name="wanim_kpay_pulse" size={44} />
      </div>
    );
  }
  if (id === 'wave_yellow') {
    return (
      <div
        className="w-16 h-16 rounded-2xl flex items-center justify-center shadow-inner overflow-hidden"
        style={{ backgroundColor: '#F5C400', color: '#0A2540' }}
      >
        <AnimatedWalletIconSVG name="wanim_wave_ripple" size={44} />
      </div>
    );
  }

  const avatarMap: Record<
    Exclude<AppIconId, 'kpay_blue' | 'wave_yellow'>,
    { animatedId: 'wallet' | 'rocket' | 'saturn' | 'astronaut' | 'coin' | 'space_star'; accent: string }
  > = {
    default: { animatedId: 'wallet', accent: '#22D3EE' },
    rocket: { animatedId: 'rocket', accent: '#38BDF8' },
    saturn: { animatedId: 'saturn', accent: '#67E8F9' },
    astronaut: { animatedId: 'astronaut', accent: '#CBD5E1' },
    coin: { animatedId: 'coin', accent: '#FBBF24' },
    nova: { animatedId: 'space_star', accent: '#22D3EE' },
  };

  const cfg = avatarMap[id];
  return (
    <AvatarDisplay
      avatarType="animated"
      avatarAnimatedId={cfg.animatedId}
      avatarColor={cfg.accent}
      size={64}
      roundedClass="rounded-2xl"
    />
  );
};

export const AppIconPickerSheet: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const { data, lang, updateSettings, dueRecurringRules, showSnackbar } = useFinance();

  const currentIconId = normalizeAppIconId(data.settings.appIconId);
  const currentMeta = getAppIconMeta(currentIconId);
  const badgeSupported = isAppBadgeSupported();
  const badgeEnabled =
    typeof data.settings.appBadgeEnabled === 'boolean'
      ? data.settings.appBadgeEnabled
      : getStoredBadgeEnabled();
  const dueCount = dueRecurringRules.length;

  const handleSelectIcon = (id: AppIconId) => {
    setStoredAppIconId(id);
    applyAppIconToDocument(id);
    updateSettings({ appIconId: id });
    const meta = getAppIconMeta(id);
    showSnackbar(
      lang === 'en'
        ? `App icon switched to "${meta.en}". Remove & re-add to Home Screen to update an installed icon.`
        : `App icon "${meta.my}" ပြောင်းပြီးပါပြီ — installed icon အသစ်ရဖို့ home screen က ဖျက်ပြီး ပြန်ထည့်ပါ။`,
      'success'
    );
  };

  const handleToggleBadge = () => {
    const next = !badgeEnabled;
    setStoredBadgeEnabled(next);
    updateSettings({ appBadgeEnabled: next });
    void syncAppBadge(dueCount, next);
    if (!badgeSupported && next) {
      showSnackbar(
        lang === 'en'
          ? 'Saved preference, though this browser does not support home-screen badges yet.'
          : 'သိမ်းပြီးပါပြီ — လက်ရှိ browser က badge count မထောက်ပံ့သေးပါ။',
        'default'
      );
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={lang === 'en' ? 'App Icon' : 'အက်ပ် အိုင်ကွန်'}
    >
      <div className="space-y-4">
        {/* Side-by-side Live Animated vs Static Home-Screen Preview */}
        <div className="rounded-2xl bg-[#111F36] border border-slate-400/14 p-3.5">
          <div className="grid grid-cols-2 gap-3 items-center">
            <div className="flex flex-col items-center gap-2 text-center">
              <div className="p-2 rounded-2xl bg-[#091426] border border-cyan-400/25">
                <AnimatedInAppPreview id={currentIconId} />
              </div>
              <div className="text-[11px] font-semibold text-cyan-200 leading-tight">
                {lang === 'en' ? 'In-app animated' : 'အက်ပ်အတွင်း လှုပ်ရှား'}
              </div>
            </div>
            <div className="flex flex-col items-center gap-2 text-center">
              <div className="p-2 rounded-2xl bg-[#091426] border border-slate-400/20">
                <img
                  src={currentMeta.icon192}
                  alt={currentMeta.en}
                  width={64}
                  height={64}
                  className="w-16 h-16 rounded-2xl object-cover block"
                />
              </div>
              <div className="text-[11px] font-semibold text-[#CBD5E1] leading-tight">
                {lang === 'en' ? 'Home screen (static)' : 'Home screen (ပုံငြိမ်)'}
              </div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-400/10 text-center">
            <div className="text-xs font-semibold text-[#F1F5F9]">
              {lang === 'en' ? currentMeta.en : `${currentMeta.my} · ${currentMeta.en}`}
            </div>
            <div className="text-[11px] text-[#9BB0C9] mt-0.5">
              {lang === 'en' ? currentMeta.descEn : currentMeta.descMy}
            </div>
          </div>
        </div>

        {/* Honest Platform Limitation Notice */}
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3.5 space-y-2 text-[12px] leading-relaxed">
          <div className="flex items-start gap-2 text-amber-200 font-semibold">
            <MSym name="info" size={18} className="shrink-0 mt-0.5" />
            <span>
              {lang === 'en'
                ? 'Home screen icons are static only — Android/iOS do not support animated home-screen icons; remove and re-add the app to see a new icon.'
                : 'Home screen မှာ ပုံငြိမ်ပဲ ပေါ်ပါမယ် — Android/iOS က animated icon မထောက်ပံ့ပါ; icon အသစ် ရဖို့ app ကို home screen က ဖျက်ပြီး ပြန်ထည့်ပါ။'}
            </span>
          </div>
          <div className="text-[#CBD5E1] space-y-1 pl-6 text-[11.5px]">
            <p>
              <strong className="text-[#F1F5F9]">Android Chrome:</strong>{' '}
              {lang === 'en'
                ? 'Remove old shortcut → Menu (⋮) → Install app / Add to Home Screen.'
                : 'icon အဟောင်း ဖျက် → Menu (⋮) → Install app / Add to Home Screen။'}
            </p>
            <p>
              <strong className="text-[#F1F5F9]">iOS Safari:</strong>{' '}
              {lang === 'en'
                ? 'Remove old shortcut → Share button → Add to Home Screen.'
                : 'icon အဟောင်း ဖျက် → Share ခလုတ် → Add to Home Screen။'}
            </p>
            <p className="text-[#9BB0C9]">
              {lang === 'en'
                ? 'Animated GIF/WebP/APNG are intentionally skipped in the manifest because mobile browsers only render a static frame or warn during install.'
                : 'Manifest ထဲတွင် GIF/WebP/APNG animation များကို မထည့်ထားပါ (browser များက ပုံငြိမ်တစ်ချက်သာ ပြပြီး install error ဖြစ်နိုင်သောကြောင့်)။'}
            </p>
          </div>
        </div>

        {/* 8 Static Icon Designs Grid */}
        <div>
          <div className="text-xs font-semibold text-[#9BB0C9] mb-2 px-1">
            {lang === 'en' ? 'Choose design (8 static icons)' : 'ဒီဇိုင်း ရွေးချယ်ရန် (ပုံငြိမ် ၈ မျိုး)'}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {APP_ICON_DESIGNS.map((design) => {
              const selected = design.id === currentIconId;
              return (
                <button
                  key={design.id}
                  type="button"
                  onClick={() => handleSelectIcon(design.id)}
                  className={`relative rounded-2xl p-2.5 border flex flex-col items-center gap-2 text-center transition-colors min-w-0 ${
                    selected
                      ? 'bg-cyan-400/14 border-cyan-400/65 text-[#F1F5F9]'
                      : 'bg-[#13223A] border-slate-400/14 text-[#CBD5E1] hover:bg-[#1A2D4C]'
                  }`}
                >
                  {selected && (
                    <span className="absolute top-1.5 right-1.5 h-5 w-5 rounded-full bg-cyan-400 text-[#061220] flex items-center justify-center">
                      <MSym name="check" size={14} />
                    </span>
                  )}
                  <img
                    src={design.icon192}
                    alt={design.en}
                    width={52}
                    height={52}
                    className="w-[52px] h-[52px] rounded-xl object-cover shrink-0"
                  />
                  <span className="text-[11.5px] font-semibold leading-tight break-words w-full">
                    {lang === 'en' ? design.en : design.my}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Live Badging API Toggle */}
        <button
          type="button"
          onClick={handleToggleBadge}
          className="w-full rounded-2xl bg-[#13223A] border border-slate-400/14 px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#1A2D4C] transition-colors"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="m3-tonal-chip h-9 w-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5">
              <MSym name="notifications_active" size={20} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F1F5F9]">
                {lang === 'en' ? 'Live badge count (Badging API)' : 'အိုင်ကွန်ပေါ် အရေအတွက်ပြ (Badge)'}
              </div>
              <div className="text-[11px] text-[#9BB0C9] leading-snug mt-0.5">
                {badgeSupported
                  ? lang === 'en'
                    ? `Closest live feature: shows ${dueCount} due recurring items on supported installed icons.`
                    : `လက်တွေ့ အနီးစပ်ဆုံး live feature — အချိန်ကျ ပုံမှန်စာရင်း ${dueCount} ခုကို icon ပေါ် ပြပါမည်။`
                  : lang === 'en'
                  ? 'Not supported on this browser/preview (works on installed Android Chrome / desktop Chromium / newer iOS PWAs).'
                  : 'ယခု browser တွင် မထောက်ပံ့ပါ (installed Android Chrome / iOS PWA အချို့တွင်သာ အလုပ်လုပ်သည်)။'}
              </div>
            </div>
          </div>
          <span
            aria-hidden="true"
            className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
              badgeEnabled ? 'bg-cyan-400 justify-end' : 'bg-slate-600 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-[#08101E] block shadow" />
          </span>
        </button>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={currentIconId === DEFAULT_APP_ICON_ID}
            onClick={() => handleSelectIcon(DEFAULT_APP_ICON_ID)}
            className="flex-1 min-h-[44px] rounded-full border border-slate-400/20 bg-[#13223A] text-xs font-semibold text-[#CBD5E1] hover:bg-[#1A2D4C] disabled:opacity-40"
          >
            {lang === 'en' ? 'Reset to default' : 'မူလအတိုင်း ပြန်ထား'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-full bg-cyan-400 text-[#061220] text-xs font-semibold hover:bg-cyan-300"
          >
            {lang === 'en' ? 'Done' : 'ပြီးပါပြီ'}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
