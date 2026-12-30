import type { AppSettings } from '../types';

export interface HiddenNotesSettingsMeta {
  configured: boolean;
  showSetupGuide: boolean;
  title: string;
  subtitle: string;
  icon: string;
  /** Always false when configured — zero visible sign to casual viewers */
  showBadge: false;
  /** Always null when configured — zero dot, lock icon, count, or enabled label */
  badgeText: null;
  rightText: null;
  showLockIcon: false;
  showDot: false;
  showCount: false;
}

export function isHiddenNotesConfigured(
  settings: Pick<AppSettings, 'hiddenNotesSequenceHash' | 'hiddenNotesSequenceLength'>
): boolean {
  return Boolean(settings.hiddenNotesSequenceHash && settings.hiddenNotesSequenceLength > 0);
}

/**
 * Computes the Settings entry appearance for Hidden Notes.
 * - Before setup: clear Burmese/English label explaining step-by-step PIN + secret sequence setup.
 * - After setup (STRICT STEALTH): completely innocuous neutral calendar/display entry with
 *   NO badge, NO dot, NO lock icon, NO "enabled" label, NO count, and NO changed styling.
 */
export function getHiddenNotesSettingsRowMeta(
  settings: Pick<AppSettings, 'hiddenNotesSequenceHash' | 'hiddenNotesSequenceLength' | 'pinEnabled' | 'pinHash'>,
  lang: 'my' | 'en'
): HiddenNotesSettingsMeta {
  const configured = isHiddenNotesConfigured(settings);

  if (!configured) {
    return {
      configured: false,
      showSetupGuide: true,
      title: lang === 'en' ? 'Set up Hidden Notes' : 'လျှို့ဝှက်မှတ်စု သတ်မှတ်ရန်',
      subtitle:
        lang === 'en'
          ? 'Step-by-step: set PIN, confirm PIN & enable secret unlock'
          : 'PIN သတ်မှတ်ခြင်း၊ အတည်ပြုခြင်းနှင့် ဖွင့်နည်း အဆင့်ဆင့်',
      icon: 'note_add',
      showBadge: false,
      badgeText: null,
      rightText: null,
      showLockIcon: false,
      showDot: false,
      showCount: false,
    };
  }

  // STRICT STEALTH: innocuous neutral row with zero visual hints that Hidden Notes exist or are enabled
  return {
    configured: true,
    showSetupGuide: false,
    title: lang === 'en' ? 'Calendar Display' : 'ပြက္ခဒိန် ပြသမှု',
    subtitle:
      lang === 'en'
        ? 'Monthly layout and date display preferences'
        : 'လစဉ် ပြက္ခဒိန်နှင့် ရက်စွဲ ပြသပုံ ဆက်တင်',
    icon: 'calendar_month',
    showBadge: false,
    badgeText: null,
    rightText: null,
    showLockIcon: false,
    showDot: false,
    showCount: false,
  };
}

export interface PinSetupValidationResult {
  ok: boolean;
  error?: string;
}

export function validateHiddenNotesPinSetup(
  pin: string,
  confirmPin: string,
  lang: 'my' | 'en'
): PinSetupValidationResult {
  if (!/^\d{4,6}$/.test(pin)) {
    return {
      ok: false,
      error:
        lang === 'en'
          ? 'PIN must be 4 to 6 digits.'
          : 'PIN သည် ဂဏန်း ၄ လုံးမှ ၆ လုံးအတွင်း ဖြစ်ရပါမည်။',
    };
  }
  if (pin !== confirmPin) {
    return {
      ok: false,
      error:
        lang === 'en'
          ? 'PIN and Confirm PIN do not match.'
          : 'PIN နှင့် အတည်ပြု PIN တူညီမှု မရှိပါ။',
    };
  }
  return { ok: true };
}

export function validateHiddenNotesSequence(
  days: number[],
  lang: 'my' | 'en'
): PinSetupValidationResult {
  if (!Array.isArray(days) || days.length < 3) {
    return {
      ok: false,
      error:
        lang === 'en'
          ? 'Choose 3 calendar days (1–28).'
          : 'ပြက္ခဒိန် ရက်စွဲ ၃ ခု (1–28) ရွေးချယ်ပါ။',
    };
  }
  const invalid = days.some((d) => !Number.isInteger(d) || d < 1 || d > 28);
  if (invalid) {
    return {
      ok: false,
      error:
        lang === 'en'
          ? 'Each day number must be between 1 and 28.'
          : 'ရက်စွဲဂဏန်း တစ်ခုချင်းစီသည် 1 မှ 28 အတွင်း ဖြစ်ရပါမည်။',
    };
  }
  return { ok: true };
}
