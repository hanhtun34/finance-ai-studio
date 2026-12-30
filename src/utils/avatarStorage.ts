import { AnimatedAvatarId, AvatarType, isValidAnimatedAvatarId } from '../types';

export const AVATAR_STORAGE_KEY = 'ngwe_profile_avatar_v1';

export interface SavedAvatarPreference {
  avatarType?: AvatarType;
  avatarAnimatedId?: AnimatedAvatarId;
  avatarIcon?: string;
  avatarColor?: string;
  avatarPhotoDataUrl?: string;
  avatarUpdatedAt?: string;
}

export function isValidAvatarType(value: unknown): value is AvatarType {
  return value === 'icon' || value === 'animated' || value === 'photo';
}

function normalizePhoto(value: unknown): string | undefined {
  if (typeof value === 'string' && value.startsWith('data:image/')) {
    return value;
  }
  return undefined;
}

function normalizeTimestamp(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return undefined;
  return new Date(parsed).toISOString();
}

export function extractValidAvatar(source: unknown): SavedAvatarPreference {
  if (!source || typeof source !== 'object') return {};
  const rec = source as Record<string, unknown>;
  const out: SavedAvatarPreference = {};
  if (isValidAvatarType(rec.avatarType)) {
    out.avatarType = rec.avatarType;
  }
  if (isValidAnimatedAvatarId(rec.avatarAnimatedId)) {
    out.avatarAnimatedId = rec.avatarAnimatedId;
  }
  if (typeof rec.avatarIcon === 'string' && rec.avatarIcon.trim()) {
    out.avatarIcon = rec.avatarIcon.trim();
  }
  if (typeof rec.avatarColor === 'string' && rec.avatarColor.trim()) {
    out.avatarColor = rec.avatarColor.trim();
  }
  const photo = normalizePhoto(rec.avatarPhotoDataUrl);
  if (photo) {
    out.avatarPhotoDataUrl = photo;
  }
  const ts = normalizeTimestamp(rec.avatarUpdatedAt);
  if (ts) {
    out.avatarUpdatedAt = ts;
  }
  return out;
}

export function hasAnyAvatarField(pref: SavedAvatarPreference): boolean {
  return Boolean(
    pref.avatarType ||
      pref.avatarAnimatedId ||
      pref.avatarIcon ||
      pref.avatarColor ||
      pref.avatarPhotoDataUrl
  );
}

export function readSavedAvatarFromStorage(): SavedAvatarPreference | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(AVATAR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const valid = extractValidAvatar(parsed);
    return hasAnyAvatarField(valid) ? valid : null;
  } catch {
    return null;
  }
}

export function saveAvatarToStorage(
  partial: Partial<SavedAvatarPreference>,
  opts?: { preserveTimestamp?: boolean; base?: SavedAvatarPreference | null }
): SavedAvatarPreference {
  const existing = opts?.base !== undefined ? (opts.base || {}) : (readSavedAvatarFromStorage() || {});
  const next: SavedAvatarPreference = { ...existing };

  if ('avatarType' in partial) {
    if (isValidAvatarType(partial.avatarType)) next.avatarType = partial.avatarType;
    else delete next.avatarType;
  }
  if ('avatarAnimatedId' in partial) {
    if (isValidAnimatedAvatarId(partial.avatarAnimatedId)) next.avatarAnimatedId = partial.avatarAnimatedId;
    else delete next.avatarAnimatedId;
  }
  if ('avatarIcon' in partial) {
    if (typeof partial.avatarIcon === 'string' && partial.avatarIcon.trim()) {
      next.avatarIcon = partial.avatarIcon.trim();
    } else {
      delete next.avatarIcon;
    }
  }
  if ('avatarColor' in partial) {
    if (typeof partial.avatarColor === 'string' && partial.avatarColor.trim()) {
      next.avatarColor = partial.avatarColor.trim();
    } else {
      delete next.avatarColor;
    }
  }
  if ('avatarPhotoDataUrl' in partial) {
    const photo = normalizePhoto(partial.avatarPhotoDataUrl);
    if (photo) next.avatarPhotoDataUrl = photo;
    else delete next.avatarPhotoDataUrl;
  }

  if (opts?.preserveTimestamp) {
    const ts = normalizeTimestamp(partial.avatarUpdatedAt ?? existing.avatarUpdatedAt);
    if (ts) next.avatarUpdatedAt = ts;
  } else {
    next.avatarUpdatedAt = normalizeTimestamp(partial.avatarUpdatedAt) || new Date().toISOString();
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota / privacy errors
  }

  return next;
}

/**
 * Resolves local vs. remote profile avatar using newest avatarUpdatedAt timestamp.
 * Legacy payloads missing avatarUpdatedAt never overwrite an explicitly saved local avatar.
 */
export function resolveNewestAvatar(
  localRaw: SavedAvatarPreference | null | undefined,
  remoteRaw: SavedAvatarPreference | null | undefined
): { winner: 'local' | 'remote'; avatar: SavedAvatarPreference } {
  const local = extractValidAvatar(localRaw);
  const remote = extractValidAvatar(remoteRaw);

  if (!hasAnyAvatarField(remote)) {
    return { winner: 'local', avatar: local };
  }
  if (!hasAnyAvatarField(local)) {
    return { winner: 'remote', avatar: remote };
  }

  const localMs = local.avatarUpdatedAt ? Date.parse(local.avatarUpdatedAt) : NaN;
  const remoteMs = remote.avatarUpdatedAt ? Date.parse(remote.avatarUpdatedAt) : NaN;
  const hasLocalTs = !Number.isNaN(localMs);
  const hasRemoteTs = !Number.isNaN(remoteMs);

  let winner: 'local' | 'remote';
  if (hasLocalTs && hasRemoteTs) {
    winner = remoteMs > localMs ? 'remote' : 'local';
  } else if (hasLocalTs && !hasRemoteTs) {
    // Never let legacy cloud avatar without timestamp overwrite explicitly picked local avatar
    winner = 'local';
  } else if (!hasLocalTs && hasRemoteTs) {
    winner = 'remote';
  } else {
    // Neither has a timestamp: preserve local explicit selection if present
    const localHasExplicit = Boolean(local.avatarType || local.avatarAnimatedId || local.avatarPhotoDataUrl);
    winner = localHasExplicit ? 'local' : 'remote';
  }

  if (winner === 'local') {
    return { winner: 'local', avatar: local };
  }

  // Remote wins: merge non-destructively so omitted local-only large photos (>40KB) are not wiped if remote type is photo
  const merged: SavedAvatarPreference = {
    avatarType: remote.avatarType ?? local.avatarType,
    avatarAnimatedId: remote.avatarAnimatedId ?? local.avatarAnimatedId,
    avatarIcon: remote.avatarIcon ?? local.avatarIcon,
    avatarColor: remote.avatarColor ?? local.avatarColor,
    avatarPhotoDataUrl:
      remote.avatarPhotoDataUrl ??
      (remote.avatarType === 'photo' ? local.avatarPhotoDataUrl : local.avatarPhotoDataUrl),
    avatarUpdatedAt: remote.avatarUpdatedAt ?? local.avatarUpdatedAt,
  };
  return { winner: 'remote', avatar: merged };
}

export function hasAvatarKeys(partial: Record<string, unknown>): boolean {
  return (
    'avatarType' in partial ||
    'avatarAnimatedId' in partial ||
    'avatarIcon' in partial ||
    'avatarColor' in partial ||
    'avatarPhotoDataUrl' in partial
  );
}
