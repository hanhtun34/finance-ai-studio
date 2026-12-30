import React, { useEffect, useRef, useState } from 'react';
import { AnimatedAvatarId, AvatarType } from '../types';
import { useFinance } from '../context/FinanceContext';
import { AppLanguage, getText } from '../i18n/translations';
import { MSym } from './MSym';
import { AvatarDisplay } from './AvatarDisplay';
import { IconPickerSheet } from './IconPickerSheet';
import { PALETTE_COLORS } from '../utils/icons';
import { readSavedAvatarFromStorage, SavedAvatarPreference, saveAvatarToStorage } from '../utils/avatarStorage';

interface ProfileSheetProps {
  open: boolean;
  onClose: () => void;
}

const ANIMATED_OPTIONS: Array<{ id: AnimatedAvatarId; my: string; en: string }> = [
  { id: 'coin', my: 'ဒင်္ဂါး', en: 'Coin' },
  { id: 'wallet', my: 'ပိုက်ဆံအိတ်', en: 'Wallet' },
  { id: 'star', my: 'ကြယ်', en: 'Star' },
  { id: 'wave', my: 'လှိုင်း', en: 'Wave' },
];

const SPACE_AVATAR_OPTIONS: Array<{ id: AnimatedAvatarId; my: string; en: string }> = [
  { id: 'astronaut', my: 'အာကာသယာဉ်မှူး', en: 'Astronaut' },
  { id: 'rocket', my: 'ဒုံးပျံ', en: 'Rocket' },
  { id: 'saturn', my: 'စနေဂြိုဟ်', en: 'Saturn' },
  { id: 'moon', my: 'လ', en: 'Moon' },
  { id: 'space_star', my: 'ကြယ်ပွင့်', en: 'Star' },
  { id: 'comet', my: 'ကြယ်တံခွန်', en: 'Comet' },
  { id: 'ufo', my: 'အာကာသယာဉ်', en: 'UFO' },
  { id: 'robot', my: 'စက်ရုပ်', en: 'Robot' },
  { id: 'galaxy', my: 'ဂလက်ဆီ', en: 'Galaxy' },
  { id: 'telescope', my: 'မှန်ပြောင်း', en: 'Telescope' },
  { id: 'satellite', my: 'ဂြိုဟ်တု', en: 'Satellite' },
  { id: 'planet', my: 'ဂြိုဟ်', en: 'Planet' },
];

const CHARACTER_AVATAR_OPTIONS: Array<{ id: AnimatedAvatarId; my: string; en: string }> = [
  { id: 'neon_smile', my: 'Neon Smile', en: 'Neon Smile' },
  { id: 'minimal_robot', my: 'Minimal Robot', en: 'Minimal Robot' },
  { id: 'cool_glasses', my: 'Cool Glasses', en: 'Cool Glasses' },
  { id: 'cat', my: 'ကြောင်လေး', en: 'Cat' },
  { id: 'coin_buddy', my: 'Coin Buddy', en: 'Coin Buddy' },
];

async function cropAndCompressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const sx = Math.floor((img.width - side) / 2);
        const sy = Math.floor((img.height - side) / 2);
        const target = 256;
        const canvas = document.createElement('canvas');
        canvas.width = target;
        canvas.height = target;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);
        // Compress progressively to try fitting within 40KB sync threshold
        let quality = 0.72;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 38000 && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const ProfileSheet: React.FC<ProfileSheetProps> = ({ open, onClose }) => {
  const { data, updateSettings, showSnackbar } = useFinance();
  const lang: AppLanguage = data.settings.language || 'my';

  const [name, setName] = useState('');
  const [avatarType, setAvatarType] = useState<AvatarType>(() => {
    const saved = readSavedAvatarFromStorage();
    return saved?.avatarType || data.settings.avatarType || 'animated';
  });
  const [avatarIcon, setAvatarIcon] = useState(() => {
    const saved = readSavedAvatarFromStorage();
    return saved?.avatarIcon || data.settings.avatarIcon || 'wallet';
  });
  const [avatarAnimatedId, setAvatarAnimatedId] = useState<AnimatedAvatarId>(() => {
    const saved = readSavedAvatarFromStorage();
    return saved?.avatarAnimatedId || data.settings.avatarAnimatedId || 'coin';
  });
  const [avatarPhotoDataUrl, setAvatarPhotoDataUrl] = useState<string>(() => {
    const saved = readSavedAvatarFromStorage();
    return saved?.avatarPhotoDataUrl || data.settings.avatarPhotoDataUrl || '';
  });
  const [avatarColor, setAvatarColor] = useState(() => {
    const saved = readSavedAvatarFromStorage();
    return saved?.avatarColor || data.settings.avatarColor || '#22D3EE';
  });
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  // Initialize local preview ONLY when sheet transitions from closed -> open
  // so background cloud sync updates never wipe the user's active selection.
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const saved = readSavedAvatarFromStorage();
      setName(data.settings.profileName || data.settings.syncAccountName || '');
      setAvatarType(saved?.avatarType || data.settings.avatarType || 'animated');
      setAvatarIcon(saved?.avatarIcon || data.settings.avatarIcon || 'wallet');
      setAvatarAnimatedId(saved?.avatarAnimatedId || data.settings.avatarAnimatedId || 'coin');
      setAvatarPhotoDataUrl(saved?.avatarPhotoDataUrl || data.settings.avatarPhotoDataUrl || '');
      setAvatarColor(saved?.avatarColor || data.settings.avatarColor || '#22D3EE');
    }
    wasOpenRef.current = open;
  }, [open, data.settings]);

  if (!open) return null;

  const persistAvatarPatch = (patch: Partial<SavedAvatarPreference>) => {
    const saved = saveAvatarToStorage(patch);
    updateSettings({
      ...patch,
      avatarUpdatedAt: saved.avatarUpdatedAt,
    });
  };

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showSnackbar(lang === 'en' ? 'Please choose an image file.' : 'ပုံဖိုင်ကိုသာ ရွေးချယ်ပါ။', 'error');
      return;
    }
    setUploading(true);
    try {
      const compressed = await cropAndCompressImage(file);
      setAvatarPhotoDataUrl(compressed);
      setAvatarType('photo');
      persistAvatarPatch({ avatarType: 'photo', avatarPhotoDataUrl: compressed });
    } catch {
      showSnackbar(lang === 'en' ? 'Could not process image.' : 'ပုံကို ပြင်ဆင်၍ မရပါ။', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = () => {
    const finalType: AvatarType = avatarType === 'photo' && !avatarPhotoDataUrl ? 'animated' : avatarType;
    const saved = saveAvatarToStorage({
      avatarType: finalType,
      avatarIcon,
      avatarAnimatedId,
      avatarPhotoDataUrl: avatarPhotoDataUrl || undefined,
      avatarColor,
    });
    updateSettings({
      profileName: name.trim(),
      avatarType: finalType,
      avatarIcon,
      avatarAnimatedId,
      avatarPhotoDataUrl: avatarPhotoDataUrl || undefined,
      avatarColor,
      avatarUpdatedAt: saved.avatarUpdatedAt,
    });
    showSnackbar(lang === 'en' ? 'Profile saved' : 'ကိုယ်ရေးအချက်အလက် သိမ်းဆည်းပြီးပါပြီ', 'success');
    onClose();
  };

  const photoIsSyncable = avatarPhotoDataUrl.length > 0 && avatarPhotoDataUrl.length <= 40000;

  return (
    <>
      <div
        className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
        style={{
          backgroundColor: 'var(--bg-overlay, rgba(3, 7, 16, 0.72))',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
        }}
        onClick={onClose}
      >
        <div
          data-modal-surface="true"
          style={{
            backgroundColor: 'var(--bg-dialog, #101C32)',
            borderColor: 'var(--modal-border, rgba(34, 211, 238, 0.22))',
          }}
          className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-[#101C32] border border-[rgba(34,211,238,0.22)] shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden animate-sheet-up pb-safe"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 pt-4 pb-3 border-b border-[rgba(148,163,184,0.16)] flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-100 leading-relaxed">{getText(lang, 'profileTitle')}</h3>
            <button
              type="button"
              onClick={onClose}
              className="m3-state-layer min-w-[44px] min-h-[44px] rounded-full bg-[#15233E] text-slate-300 flex items-center justify-center hover:bg-slate-700"
              aria-label={getText(lang, 'cancel')}
            >
              <MSym name="close" size={18} />
            </button>
          </div>

          <div className="p-5 space-y-5 overflow-y-auto flex-1 min-h-0 overscroll-contain touch-pan-y">
            {/* Live preview */}
            <div className="flex flex-col items-center gap-2.5 py-2">
              <AvatarDisplay
                avatarType={avatarType}
                avatarIcon={avatarIcon}
                avatarAnimatedId={avatarAnimatedId}
                avatarPhotoDataUrl={avatarPhotoDataUrl}
                avatarColor={avatarColor}
                size={84}
                roundedClass="rounded-3xl"
                className="shadow-lg shadow-cyan-950/50"
              />
              <div className="text-sm font-bold text-slate-100 truncate max-w-full">
                {name.trim() || getText(lang, 'appSubtitle')}
              </div>
            </div>

            {/* Profile Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                {getText(lang, 'profileNameLabel')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
                placeholder={getText(lang, 'profileNamePlaceholder')}
                className="w-full px-4 py-2.5 rounded-2xl bg-[#16243D] border border-slate-700/60 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            {/* Avatar Mode Tabs */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">
                {lang === 'en' ? 'Avatar Style' : 'အိုင်ကွန် ပုံစံ'}
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#0A1324] border border-slate-700/50">
                {(
                  [
                    { id: 'animated', label: getText(lang, 'avatarModeAnimated'), icon: 'auto_awesome' },
                    { id: 'icon', label: getText(lang, 'avatarModeIcon'), icon: 'face' },
                    { id: 'photo', label: getText(lang, 'avatarModePhoto'), icon: 'photo_camera' },
                  ] as const
                ).map((tab) => {
                  const active = avatarType === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setAvatarType(tab.id);
                        if (tab.id === 'animated') {
                          persistAvatarPatch({ avatarType: 'animated', avatarAnimatedId });
                        } else if (tab.id === 'icon') {
                          persistAvatarPatch({ avatarType: 'icon', avatarIcon });
                        } else if (tab.id === 'photo' && avatarPhotoDataUrl) {
                          persistAvatarPatch({ avatarType: 'photo', avatarPhotoDataUrl });
                        }
                      }}
                      className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      <MSym name={tab.icon} size={15} />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mode Content */}
            {avatarType === 'animated' && (
              <div className="space-y-4">
                {/* Reset to default / none */}
                <button
                  type="button"
                  onClick={() => {
                    setAvatarType('icon');
                    setAvatarIcon('account_balance_wallet');
                    setAvatarColor('#22D3EE');
                    persistAvatarPatch({
                      avatarType: 'icon',
                      avatarIcon: 'account_balance_wallet',
                      avatarColor: '#22D3EE',
                    });
                  }}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#16243D]/60 border border-slate-700/50 hover:border-slate-500 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AvatarDisplay
                      avatarType="icon"
                      avatarIcon="account_balance_wallet"
                      avatarColor="#22D3EE"
                      size={32}
                      roundedClass="rounded-xl"
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-200 truncate">
                        {lang === 'en' ? 'None / Default Icon' : 'မူလအတိုင်း / မရွေးပါ'}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {lang === 'en' ? 'Switch back to static wallet icon' : 'ရိုးရှင်းသော မူလအိုင်ကွန်သို့ ပြန်ပြောင်းမည်'}
                      </div>
                    </div>
                  </div>
                  <MSym name="restart_alt" size={18} className="text-slate-400 shrink-0" />
                </button>

                {/* Character Animated Avatars (Neon Smile, Minimal Robot, Cool Glasses, Cat, Coin Buddy) */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-cyan-200">
                      {lang === 'en' ? 'Character Avatars' : 'ဇာတ်ကောင် အဗတာ'}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {CHARACTER_AVATAR_OPTIONS.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {CHARACTER_AVATAR_OPTIONS.map((opt) => {
                      const active = avatarAnimatedId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setAvatarType('animated');
                            setAvatarAnimatedId(opt.id);
                            persistAvatarPatch({ avatarType: 'animated', avatarAnimatedId: opt.id });
                          }}
                          className={`relative p-2 rounded-2xl border flex flex-col items-center gap-1.5 min-w-0 transition-colors ${
                            active
                              ? 'bg-[var(--m3-secondary-container)]/35 border-cyan-400/75 text-cyan-100'
                              : 'bg-[#16243D]/70 border-slate-700/50 text-slate-300 hover:bg-[#1D2E4D]'
                          }`}
                          aria-pressed={active}
                        >
                          {active && (
                            <span className="absolute top-1 right-1 text-cyan-300">
                              <MSym name="check_circle" size={14} filled />
                            </span>
                          )}
                          <AvatarDisplay
                            avatarType="animated"
                            avatarAnimatedId={opt.id}
                            avatarColor={avatarColor}
                            size={44}
                            roundedClass="rounded-xl"
                          />
                          <span className="text-[10px] leading-tight font-medium text-center w-full truncate">
                            {lang === 'en' ? opt.en : opt.my}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Space Animated Avatars (12) */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-cyan-200">
                      {lang === 'en' ? 'Space Avatars' : 'အာကာသ အဗတာ'}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {SPACE_AVATAR_OPTIONS.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {SPACE_AVATAR_OPTIONS.map((opt) => {
                      const active = avatarAnimatedId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setAvatarType('animated');
                            setAvatarAnimatedId(opt.id);
                            persistAvatarPatch({ avatarType: 'animated', avatarAnimatedId: opt.id });
                          }}
                          className={`relative p-2 rounded-2xl border flex flex-col items-center gap-1.5 min-w-0 transition-colors ${
                            active
                              ? 'bg-[var(--m3-secondary-container)]/35 border-cyan-400/75 text-cyan-100'
                              : 'bg-[#16243D]/70 border-slate-700/50 text-slate-300 hover:bg-[#1D2E4D]'
                          }`}
                          aria-pressed={active}
                        >
                          {active && (
                            <span className="absolute top-1 right-1 text-cyan-300">
                              <MSym name="check_circle" size={14} filled />
                            </span>
                          )}
                          <AvatarDisplay
                            avatarType="animated"
                            avatarAnimatedId={opt.id}
                            avatarColor={avatarColor}
                            size={44}
                            roundedClass="rounded-xl"
                          />
                          <span className="text-[10px] sm:text-[11px] leading-tight font-medium text-center w-full truncate">
                            {lang === 'en' ? opt.en : opt.my}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Classic Animated Avatars (4 existing) */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-300">
                      {lang === 'en' ? 'Classic Avatars' : 'မူလ အဗတာ'}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {ANIMATED_OPTIONS.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {ANIMATED_OPTIONS.map((opt) => {
                      const active = avatarAnimatedId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setAvatarType('animated');
                            setAvatarAnimatedId(opt.id);
                            persistAvatarPatch({ avatarType: 'animated', avatarAnimatedId: opt.id });
                          }}
                          className={`relative p-2.5 rounded-2xl border flex flex-col items-center gap-1.5 min-w-0 transition-colors ${
                            active
                              ? 'bg-[var(--m3-secondary-container)]/35 border-cyan-400/75 text-cyan-100'
                              : 'bg-[#16243D]/70 border-slate-700/50 text-slate-300 hover:bg-[#1D2E4D]'
                          }`}
                          aria-pressed={active}
                        >
                          {active && (
                            <span className="absolute top-1 right-1 text-cyan-300">
                              <MSym name="check_circle" size={14} filled />
                            </span>
                          )}
                          <AvatarDisplay
                            avatarType="animated"
                            avatarAnimatedId={opt.id}
                            avatarColor={avatarColor}
                            size={42}
                            roundedClass="rounded-xl"
                          />
                          <span className="text-[11px] leading-tight font-semibold text-center w-full truncate">
                            {lang === 'en' ? opt.en : opt.my}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {avatarType === 'icon' && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setIconPickerOpen(true)}
                  className="w-full py-3 px-4 rounded-2xl bg-[#16243D] border border-slate-700/60 hover:border-cyan-400/50 flex items-center justify-between"
                >
                  <div className="flex items-center gap-3">
                    <AvatarDisplay
                      avatarType="icon"
                      avatarIcon={avatarIcon}
                      avatarColor={avatarColor}
                      size={36}
                      roundedClass="rounded-xl"
                    />
                    <span className="text-sm font-semibold text-slate-100 capitalize">
                      {avatarIcon.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1">
                    {lang === 'en' ? 'Change' : 'ပြောင်းမည်'}
                    <MSym name="chevron_right" size={16} />
                  </span>
                </button>
              </div>
            )}

            {avatarType === 'photo' && (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoPick}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 py-3 px-4 rounded-2xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-cyan-500/25 disabled:opacity-50"
                  >
                    <MSym name="photo_camera" size={18} />
                    {uploading ? (lang === 'en' ? 'Processing...' : 'လုပ်ဆောင်နေသည်...') : getText(lang, 'avatarUploadPhoto')}
                  </button>
                  {avatarPhotoDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarPhotoDataUrl('');
                        setAvatarType('animated');
                        persistAvatarPatch({
                          avatarType: 'animated',
                          avatarAnimatedId,
                          avatarPhotoDataUrl: undefined,
                        });
                      }}
                      className="px-4 py-3 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-rose-500/25"
                    >
                      <MSym name="delete" size={18} />
                      {getText(lang, 'avatarRemovePhoto')}
                    </button>
                  )}
                </div>
                {avatarPhotoDataUrl && (
                  <p className="text-xs text-slate-400 leading-relaxed flex items-start gap-1.5">
                    <MSym name="info" size={14} className="text-cyan-400 mt-0.5 shrink-0" />
                    <span>
                      {photoIsSyncable ? getText(lang, 'avatarPhotoSyncNote') : getText(lang, 'avatarPhotoLocalOnly')}
                    </span>
                  </p>
                )}
              </div>
            )}

            {/* Accent Color Swatches (for animated & icon) */}
            {avatarType !== 'photo' && (
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">
                  {lang === 'en' ? 'Accent Color' : 'အရောင်'}
                </div>
                <div className="flex flex-wrap gap-2">
                  {PALETTE_COLORS.map((hex) => {
                    const active = avatarColor.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => {
                          setAvatarColor(hex);
                          persistAvatarPatch({ avatarColor: hex });
                        }}
                        className={`w-8 h-8 rounded-xl border-2 transition-transform ${
                          active ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={hex}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="px-5 py-4 border-t border-slate-700/50 flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 rounded-2xl bg-slate-800/80 text-slate-300 text-sm font-semibold hover:bg-slate-700"
            >
              {getText(lang, 'cancel')}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex-[1.5] py-3 rounded-2xl bg-cyan-400 text-[#08101E] text-sm font-bold hover:bg-cyan-300"
            >
              {getText(lang, 'save')}
            </button>
          </div>
        </div>
      </div>

      <IconPickerSheet
        open={iconPickerOpen}
        value={avatarIcon}
        color={avatarColor}
        title={getText(lang, 'iconPickerTitle')}
        lang={lang}
        onSelect={(sym) => {
          setAvatarIcon(sym);
          setAvatarType('icon');
          persistAvatarPatch({ avatarType: 'icon', avatarIcon: sym });
        }}
        onClose={() => setIconPickerOpen(false)}
      />
    </>
  );
};
