export const PIN_NUDGE_DISMISS_KEY = 'ngwe_pin_nudge_dismissed_at_v1';
export const PIN_NUDGE_RESHOW_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface PinNudgeInput {
  pinEnabled: boolean;
  pinHash?: string;
  hasRealData: boolean;
  syncConfigured: boolean;
  syncAuthenticated: boolean;
  lastSyncedAt?: string | null;
  dismissedAtMs?: number | null;
  nowMs?: number;
}

export function getPinNudgeDismissedAt(storage?: Pick<Storage, 'getItem'> | null): number | null {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!target) return null;
    const raw = target.getItem(PIN_NUDGE_DISMISS_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function isPinNudgeDismissed(
  dismissedAtMs: number | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!dismissedAtMs || !Number.isFinite(dismissedAtMs) || dismissedAtMs <= 0) {
    return false;
  }
  const elapsed = nowMs - dismissedAtMs;
  if (elapsed < 0) return false;
  return elapsed < PIN_NUDGE_RESHOW_MS;
}

export function dismissPinNudge(
  storage?: Pick<Storage, 'setItem'> | null,
  nowMs: number = Date.now()
): number {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (target) {
      target.setItem(PIN_NUDGE_DISMISS_KEY, String(nowMs));
    }
  } catch {
    // ignore storage quota errors
  }
  return nowMs;
}

export function clearPinNudgeDismissal(storage?: Pick<Storage, 'removeItem'> | null): void {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (target) {
      target.removeItem(PIN_NUDGE_DISMISS_KEY);
    }
  } catch {
    // ignore
  }
}

export function shouldShowPinNudge(input: PinNudgeInput): boolean {
  const isPinActive = Boolean(input.pinEnabled && input.pinHash);
  if (isPinActive) return false;

  const isSyncActive =
    (input.syncConfigured && input.syncAuthenticated) || Boolean(input.lastSyncedAt);

  if (!input.hasRealData && !isSyncActive) return false;

  const now = input.nowMs ?? Date.now();
  if (isPinNudgeDismissed(input.dismissedAtMs, now)) return false;

  return true;
}

export interface RealDataSnapshot {
  transactions?: Array<{ isDemo?: boolean }>;
  debts?: Array<{ isDemo?: boolean }>;
  recurringRules?: Array<{ isDemo?: boolean }>;
  budgets?: Array<{ isDemo?: boolean }>;
  savingsGoals?: Array<{ isDemo?: boolean }>;
  wallets?: Array<{ openingBalance?: number; demoOpeningApplied?: boolean }>;
}

export function hasRealFinanceData(data: RealDataSnapshot | null | undefined): boolean {
  if (!data) return false;
  if ((data.transactions || []).some((item) => !item.isDemo)) return true;
  if ((data.debts || []).some((item) => !item.isDemo)) return true;
  if ((data.recurringRules || []).some((item) => !item.isDemo)) return true;
  if ((data.budgets || []).some((item) => !item.isDemo)) return true;
  if ((data.savingsGoals || []).some((item) => !item.isDemo)) return true;
  if (
    (data.wallets || []).some(
      (wallet) => !wallet.demoOpeningApplied && Number(wallet.openingBalance || 0) !== 0
    )
  ) {
    return true;
  }
  return false;
}
