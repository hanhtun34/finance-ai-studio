import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import {
  getCooldownMinutesLeft,
  getEffectiveKeyStatus,
  maskApiKey,
  MAX_GEMINI_KEYS,
} from '../utils/apiKeys';
import { formatBurmeseDate } from '../utils/format';
import { ConfirmDialog } from './UI';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';

export const ApiKeyDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  compact?: boolean;
}> = ({ open, onClose, compact = false }) => {
  const {
    lang,
    novaKeyEntries,
    activeNovaKeyIndex,
    activeNovaKeyMask,
    addNovaKey,
    deleteNovaKey,
    setActiveNovaKey,
    resetNovaKeyStatus,
  } = useFinance();

  const [newKeyInput, setNewKeyInput] = useState('');
  const [keyErr, setKeyErr] = useState<string | null>(null);
  const [deletePickerOpen, setDeletePickerOpen] = useState(false);
  const [selectedDeleteId, setSelectedDeleteId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!open) return null;

  const isFull = novaKeyEntries.length >= MAX_GEMINI_KEYS;

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    setKeyErr(null);
    const res = addNovaKey(newKeyInput);
    if (!res.ok) {
      setKeyErr(res.error || (lang === 'en' ? 'Could not save key.' : 'Key သိမ်းဆည်းမရပါ။'));
    } else {
      setNewKeyInput('');
    }
  };

  const formatAddedDate = (iso: string) => {
    const d = iso.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      return lang === 'en' ? d : formatBurmeseDate(d);
    }
    return '';
  };

  const openDeleteChooser = (preselectId?: string) => {
    setDeletePickerOpen(true);
    setSelectedDeleteId(preselectId || novaKeyEntries[activeNovaKeyIndex]?.id || novaKeyEntries[0]?.id || null);
  };

  const targetToConfirm = confirmDeleteId
    ? novaKeyEntries.find((k) => k.id === confirmDeleteId) || null
    : null;

  return (
    <div
      className={`${
        compact ? 'rounded-2xl border border-cyan-400/25 p-3' : 'px-4 py-3 border-b border-cyan-400/20'
      } bg-[#091426] space-y-2.5 shrink-0`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <MSym name="vpn_key" size={15} className="text-cyan-300 shrink-0" />
          <span className="text-xs font-semibold text-cyan-200 truncate">
            {getText(lang, 'novaKeyDrawer')}
          </span>
          <span className="text-[10px] font-mono text-[#9BB0C9] shrink-0 tabular-nums">
            ({novaKeyEntries.length}/{MAX_GEMINI_KEYS})
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {novaKeyEntries.length > 0 && (
            <button
              type="button"
              onClick={() => openDeleteChooser()}
              className="text-[11px] font-medium text-rose-300 hover:text-rose-200 whitespace-nowrap"
            >
              {lang === 'en' ? 'Remove…' : 'ဖျက်ရန်…'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] text-[#9BB0C9] hover:text-[#E8EFF8] whitespace-nowrap"
          >
            {getText(lang, 'close')}
          </button>
        </div>
      </div>

      {/* Active key & privacy note */}
      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-[#9BB0C9]">
        <span className="leading-snug">{getText(lang, 'novaKeyDrawerDesc')}</span>
        <span className="font-mono text-cyan-300 shrink-0">
          {lang === 'en' ? 'Active:' : 'အသုံးပြုနေ:'}{' '}
          {activeNovaKeyMask || (lang === 'en' ? 'Server' : 'Server Key')}
        </span>
      </div>

      {/* Add Key Form (password-masked while typing, max 5) */}
      <form onSubmit={handleSaveKey} className="flex gap-2">
        <input
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          value={newKeyInput}
          onChange={(e) => {
            setNewKeyInput(e.target.value);
            if (keyErr) setKeyErr(null);
          }}
          placeholder={
            isFull
              ? lang === 'en'
                ? 'Limit reached (5/5)'
                : 'အများဆုံး ၅ ခု ပြည့်ပါပြီ'
              : lang === 'en'
              ? 'Add Gemini API key…'
              : 'Gemini API Key ထည့်ရန်…'
          }
          className="flex-1 min-w-0 min-h-[38px] rounded-xl bg-[#13223D] border border-slate-400/20 px-3 text-xs text-[#E8EFF8] focus:outline-none focus:border-cyan-400"
        />
        <button
          type="submit"
          disabled={!newKeyInput.trim()}
          className="min-h-[38px] px-3 rounded-xl bg-cyan-400 text-[#061220] text-xs font-bold shrink-0 disabled:opacity-45"
        >
          {getText(lang, 'save')}
        </button>
      </form>
      {keyErr && (
        <p className="text-[11px] text-rose-300 flex items-start gap-1 leading-snug" role="alert">
          <MSym name="error" size={14} className="shrink-0 mt-0.5" />
          <span>{keyErr}</span>
        </p>
      )}

      {/* Key List (masked last-4 ONLY, added date, active status, cooldown/invalid badge) */}
      {novaKeyEntries.length > 0 ? (
        <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
          {novaKeyEntries.map((entry, idx) => {
            const mask = maskApiKey(entry.key);
            const isActive = idx === activeNovaKeyIndex;
            const status = getEffectiveKeyStatus(entry);
            const minsLeft = getCooldownMinutesLeft(entry);

            return (
              <div
                key={entry.id}
                className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs border transition-colors ${
                  isActive
                    ? 'bg-cyan-400/10 border-cyan-400/40'
                    : 'bg-[#122038] border-slate-400/12'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveNovaKey(idx)}
                  className="flex items-center gap-2 text-left min-w-0 flex-1"
                >
                  <MSym
                    name={isActive ? 'radio_button_checked' : 'radio_button_unchecked'}
                    size={16}
                    className={isActive ? 'text-cyan-300 shrink-0' : 'text-slate-500 shrink-0'}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold text-[#E8EFF8] tracking-wider">
                        {mask}
                      </span>
                      {isActive && (
                        <span className="text-[9.5px] font-semibold text-cyan-300">
                          {lang === 'en' ? 'Active' : 'လက်ရှိ'}
                        </span>
                      )}
                      {status === 'ready' && (
                        <span className="text-[9.5px] font-medium text-emerald-400">
                          {lang === 'en' ? 'Ready' : 'အသင့်'}
                        </span>
                      )}
                      {status === 'limited' && (
                        <span className="text-[9.5px] font-semibold text-amber-300 tabular-nums">
                          {lang === 'en'
                            ? `Limited (${minsLeft}m)`
                            : `Limit ပြည့် (${minsLeft}မိနစ်)`}
                        </span>
                      )}
                      {status === 'invalid' && (
                        <span className="text-[9.5px] font-semibold text-rose-400">
                          {lang === 'en' ? 'Invalid' : 'မမှန်ကန်'}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#6C82A0] truncate tabular-nums">
                      {formatAddedDate(entry.addedAt)}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-0.5 shrink-0">
                  {status !== 'ready' && (
                    <button
                      type="button"
                      onClick={() => resetNovaKeyStatus(entry.id)}
                      title={lang === 'en' ? 'Re-enable key' : 'ပြန်ဖွင့်မည်'}
                      aria-label={lang === 'en' ? `Reset ${mask}` : `${mask} ပြန်ဖွင့်မည်`}
                      className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-amber-300 hover:bg-amber-400/15"
                    >
                      <MSym name="sync" size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openDeleteChooser(entry.id)}
                    aria-label={lang === 'en' ? `Delete ${mask}` : `${mask} ဖျက်ရန်`}
                    className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-rose-300 hover:bg-rose-500/15"
                  >
                    <MSym name="delete" size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-[11px] text-[#6C82A0] py-0.5">
          {lang === 'en'
            ? 'Using built-in server key when none saved locally.'
            : 'စက်တွင်း Key မရှိပါက built-in Server Key ကို အသုံးပြုပါမည်။'}
        </div>
      )}

      {/* Delete-with-choice panel (choose EXACTLY which key to delete — no delete-all!) */}
      {deletePickerOpen && novaKeyEntries.length > 0 && (
        <div className="rounded-xl bg-[#111E36] border border-rose-400/35 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-rose-200">
              {lang === 'en' ? 'Select which key to delete' : 'ဖျက်မည့် Key ကို ရွေးချယ်ပါ'}
            </span>
            <button
              type="button"
              onClick={() => setDeletePickerOpen(false)}
              className="text-[10px] text-[#9BB0C9] hover:text-[#E8EFF8]"
            >
              {getText(lang, 'cancel')}
            </button>
          </div>

          <div className="space-y-1 max-h-28 overflow-y-auto">
            {novaKeyEntries.map((entry, idx) => {
              const mask = maskApiKey(entry.key);
              const selected = selectedDeleteId === entry.id;
              const isActive = idx === activeNovaKeyIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelectedDeleteId(entry.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] border text-left transition-colors ${
                    selected
                      ? 'bg-rose-500/15 border-rose-400/45 text-rose-100'
                      : 'bg-[#0B1426] border-slate-400/12 text-[#CBD5E1]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <MSym
                      name={selected ? 'radio_button_checked' : 'radio_button_unchecked'}
                      size={14}
                      className={selected ? 'text-rose-300 shrink-0' : 'text-slate-500 shrink-0'}
                    />
                    <span className="font-mono font-semibold">{mask}</span>
                    {isActive && (
                      <span className="text-[9.5px] text-cyan-300">
                        ({lang === 'en' ? 'Active' : 'လက်ရှိ'})
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-[#6C82A0] truncate tabular-nums">
                    {formatAddedDate(entry.addedAt)}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={!selectedDeleteId}
            onClick={() => {
              if (selectedDeleteId) setConfirmDeleteId(selectedDeleteId);
            }}
            className="w-full min-h-[34px] rounded-lg bg-rose-500 text-white text-[11px] font-semibold disabled:opacity-45 hover:bg-rose-600 transition-colors"
          >
            {lang === 'en' ? 'Delete selected key' : 'ရွေးထားသော Key ဖျက်မည်'}
          </button>
        </div>
      )}

      {/* One confirmation dialog showing ONLY the masked last-4 */}
      <ConfirmDialog
        open={targetToConfirm !== null}
        title={lang === 'en' ? 'Delete API key?' : 'API Key ဖျက်မလား?'}
        message={
          targetToConfirm
            ? lang === 'en'
              ? `Remove only key ${maskApiKey(targetToConfirm.key)} from this device? Other saved keys will stay unchanged.`
              : `Key ${maskApiKey(targetToConfirm.key)} တစ်ခုတည်းကိုသာ ဒီဖုန်းမှ ဖျက်ပါမည်။ အခြား Key များ မထိခိုက်ပါ။`
            : ''
        }
        confirmLabel={getText(lang, 'delete')}
        cancelLabel={getText(lang, 'cancel')}
        danger
        onConfirm={() => {
          if (targetToConfirm) {
            deleteNovaKey(targetToConfirm.id);
          }
          setConfirmDeleteId(null);
          setDeletePickerOpen(false);
          setSelectedDeleteId(null);
        }}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </div>
  );
};
