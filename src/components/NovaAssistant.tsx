import React, { useEffect, useRef, useState } from 'react';
import { MainTab, NovaAction, NovaMessage, SubSection } from '../types';
import { useFinance } from '../context/FinanceContext';
import { generateId } from '../utils/format';
import { GeminiRotateError } from '../utils/apiKeys';
import { TransactionPreset } from './TransactionFormSheet';
import { ApiKeyDrawer } from './ApiKeyDrawer';
import { MSym } from './MSym';
import { AvatarDisplay } from './AvatarDisplay';
import { SpaceIconSVG } from './SpaceIcons';
import { NovaAvatar } from './NovaAvatar';
import { getText } from '../i18n/translations';

const FINANCE_CHIPS = {
  my: [
    'ဒီလ ဘယ်အမျိုးအစားမှာ အများဆုံး သုံးထားလဲ?',
    'လက်ကျန်ငွေ၊ အသားတင်ပိုင်ဆိုင်မှုနှင့် လကုန်ခန့်မှန်း ပြောပြပါ',
    'ဘတ်ဂျက်နှင့် အကြွေးအခြေအနေ စစ်ဆေးပေးပါ',
  ],
  en: [
    'What is my top spending category?',
    'Show my exact balance, net worth, and forecast',
    'Check my budgets and debts status',
  ],
};

const GENERAL_CHIPS = {
  my: [
    'ငွေစုနည်း အကြံဉာဏ် ၃ ချက် ပေးပါ',
    'နေ့စဉ် အချိန်စီမံခန့်ခွဲနည်း ပြောပြပါ',
    'မြန်မာလို အီးမေးလ် တိုတိုလေး ရေးပေးပါ',
  ],
  en: [
    'Give me 3 practical saving habits',
    'Explain the 50/30/20 rule simply',
    'Help me draft a polite short email',
  ],
};

export const NovaAssistant: React.FC<{
  onNavigate: (tab: MainTab, section?: SubSection) => void;
  onAddPreset: (preset: TransactionPreset) => void;
  onOpenReceiptScan: () => void;
}> = ({ onNavigate, onAddPreset, onOpenReceiptScan }) => {
  const {
    lang,
    data,
    isOnline,
    buildNovaRawSnapshot,
    runOversightCheck,
    activeNovaKeyMask,
    runWithGeminiKeyRotation,
    showSnackbar,
  } = useFinance();

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'finance' | 'general'>('finance');
  const [keyDrawerOpen, setKeyDrawerOpen] = useState(false);
  const [rotateNotice, setRotateNotice] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastServerBadge, setLastServerBadge] = useState<string | null>(null);
  const [messages, setMessages] = useState<NovaMessage[]>([]);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const scrollToEnd = () => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    };
    scrollToEnd();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', scrollToEnd);
    return () => {
      vv?.removeEventListener('resize', scrollToEnd);
    };
  }, [open, messages, loading]);

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;

    const userMsg: NovaMessage = {
      id: generateId('nm'),
      role: 'user',
      text: clean,
      mode,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');

    if (!isOnline) {
      setMessages((prev) => [
        ...prev,
        {
          id: generateId('nm'),
          role: 'assistant',
          mode,
          text:
            lang === 'en'
              ? 'Nova is offline right now. Please reconnect to chat.'
              : 'အော့ဖ်လိုင်း ဖြစ်နေသောကြောင့် Nova ချိတ်ဆက်မရပါ။ အင်တာနက် ပြန်ရချိန်တွင် ထပ်မံမေးမြန်းနိုင်ပါသည်။',
          timestamp: new Date().toISOString(),
        },
      ]);
      return;
    }

    setLoading(true);
    setRotateNotice(null);
    try {
      const basePayload: Record<string, unknown> = {
        message: clean,
        mode,
        language: lang,
        history: messages
          .filter((m) => m.mode === mode)
          .slice(-6)
          .map((m) => ({ role: m.role, text: m.text })),
      };

      // Finance mode ONLY: send raw snapshot (server computes exact figures). General mode sends ZERO finance data!
      if (mode === 'finance') {
        basePayload.rawSnapshot = buildNovaRawSnapshot();
      }

      const { result: json } = await runWithGeminiKeyRotation(
        async (customApiKey) => {
          const res = await fetch('/api/gemini/nova', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...basePayload, customApiKey }),
          });
          const dataJson = await res.json().catch(() => ({}));
          if (!res.ok) {
            const err = new Error(dataJson.error || 'Nova request failed.') as GeminiRotateError;
            err.status = res.status;
            err.code = dataJson.code;
            throw err;
          }
          return dataJson;
        },
        (notice) => setRotateNotice(notice)
      );

      if (mode === 'finance' && json.serverComputed) {
        setLastServerBadge(
          `${Number(json.serverComputed.totalWalletBalanceKs).toLocaleString()} Ks`
        );
      }

      setMessages((prev) => [
        ...prev,
        {
          id: generateId('nm'),
          role: 'assistant',
          mode,
          text: json.reply || '',
          actions: mode === 'finance' && Array.isArray(json.actions) ? json.actions : [],
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: generateId('nm'),
          role: 'assistant',
          mode,
          text: err instanceof Error ? err.message : 'Nova error.',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Every Nova action call MUST pass Security Oversight!
  const handleActionClick = async (action: NovaAction) => {
    const ov = await runOversightCheck({
      action: action.type,
      amount: action.presetAmount,
      note: action.presetNote,
      summary: `Nova action: ${action.label} (${action.type})`,
    });

    if (!ov.allowed) {
      setMessages((prev) => [
        ...prev,
        {
          id: generateId('nm'),
          role: 'assistant',
          mode,
          text: `${getText(lang, 'novaBlockedTitle')}\n${ov.entry.reason}`,
          timestamp: new Date().toISOString(),
        },
      ]);
      showSnackbar(ov.entry.reason, 'error');
      return;
    }

    if (ov.entry.verdict === 'monitored') {
      showSnackbar(
        lang === 'en' ? 'Action allowed (Monitor mode logged)' : 'ခွင့်ပြုပြီး (Monitor မှတ်တမ်းတင်ထား)',
        'default'
      );
    }

    setOpen(false);
    if (action.type === 'scan_receipt') {
      onOpenReceiptScan();
      return;
    }
    if (action.type === 'add_transaction') {
      const matchedCat = action.presetCategoryName
        ? data.categories.find((c) => c.name.includes(action.presetCategoryName!))
        : undefined;
      onAddPreset({
        type: action.presetType || 'expense',
        amount: action.presetAmount,
        note: action.presetNote,
        categoryId: matchedCat?.id,
      });
      return;
    }
    if (action.type === 'navigate') {
      onNavigate(action.tab || 'home', action.section);
      return;
    }
    if (action.type === 'export_csv' || action.type === 'export_json') {
      onNavigate('settings', 'importExport');
      return;
    }
    if (action.type === 'sync_push' || action.type === 'sync_pull') {
      onNavigate('settings');
    }
  };

  const chips = mode === 'finance' ? FINANCE_CHIPS[lang] : GENERAL_CHIPS[lang];
  const visibleMessages = messages.filter((m) => (m.mode || 'finance') === mode);

  return (
    <>
      {/* Floating Nova Space Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Nova Assistant"
          className="m3-tonal-chip m3-state-layer fixed bottom-[calc(var(--bottom-nav-h)+var(--action-bar-h)+var(--safe-b)+10px)] right-4 lg:bottom-5 lg:right-6 z-40 h-11 pl-2 pr-3.5 rounded-full shadow-lg shadow-black/40 border border-cyan-400/35 backdrop-blur-md flex items-center gap-2"
        >
          <NovaAvatar size={30} thinking={loading} />
          <span className="text-xs font-semibold whitespace-nowrap">{getText(lang, 'novaTitle')}</span>
        </button>
      )}

      {/* Space-Style Nova Popup */}
      {open && (
        <div
          className="nova-dialog fixed sm:inset-x-auto sm:right-6 sm:bottom-[calc(var(--bottom-nav-h)+var(--action-bar-h)+var(--safe-b)+12px)] lg:bottom-20 z-50 sm:w-[410px] sm:h-[68vh] sm:max-h-[600px] flex flex-col rounded-[28px] bg-[#0B1528] border border-cyan-400/35 shadow-2xl shadow-black/70 overflow-hidden animate-sheet-up"
          role="dialog"
          aria-label="Nova Assistant"
        >
          {/* Header with Material avatar & Key Drawer toggle */}
          <div className="px-4 py-3 border-b border-slate-400/15 bg-gradient-to-r from-[#10213E] via-[#0F1E37] to-[#0B192E] shrink-0 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-10 w-10 rounded-2xl bg-[#08172B] border border-cyan-400/35 flex items-center justify-center shrink-0">
                  <NovaAvatar size={34} thinking={loading} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-[#F1F5F9]">{getText(lang, 'novaTitle')}</span>
                    <MSym name="verified_user" size={14} filled className="text-cyan-300" />
                  </div>
                  <div className="text-[10px] text-[#9BB0C9] truncate">
                    {mode === 'finance' ? getText(lang, 'novaFinanceSub') : getText(lang, 'novaGeneralSub')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setKeyDrawerOpen((v) => !v)}
                  aria-label={getText(lang, 'novaKeyDrawer')}
                  className={`min-h-[34px] px-2 flex items-center gap-1 rounded-xl transition-colors text-[10px] font-mono ${
                    keyDrawerOpen ? 'bg-cyan-400/20 text-cyan-200' : 'text-slate-300 hover:bg-slate-400/10'
                  }`}
                >
                  <MSym name="key" size={16} />
                  <span>{activeNovaKeyMask || 'Server'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={getText(lang, 'close')}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-400/10"
                >
                  <MSym name="close" size={20} />
                </button>
              </div>
            </div>

            {/* Mode Toggle: Finance / General */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#071020]">
              <button
                type="button"
                onClick={() => setMode('finance')}
                className={`m3-state-layer min-h-[34px] rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  mode === 'finance' ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]' : 'text-[var(--m3-on-surface-variant)] hover:text-white'
                }`}
              >
                <MSym name="account_balance_wallet" size={16} filled={mode === 'finance'} />
                {getText(lang, 'novaFinanceMode')}
              </button>
              <button
                type="button"
                onClick={() => setMode('general')}
                className={`m3-state-layer min-h-[34px] rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  mode === 'general' ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]' : 'text-[var(--m3-on-surface-variant)] hover:text-white'
                }`}
              >
                <MSym name="chat_bubble" size={16} filled={mode === 'general'} />
                {getText(lang, 'novaGeneralMode')}
              </button>
            </div>
          </div>

          {/* Shared API Key Drawer (Hidden until tapped; ALWAYS masked to last 4 chars only!) */}
          <ApiKeyDrawer open={keyDrawerOpen} onClose={() => setKeyDrawerOpen(false)} />

          {rotateNotice && (
            <div className="px-3.5 py-1.5 bg-amber-500/12 border-b border-amber-400/25 text-[11px] text-amber-200 flex items-center justify-between gap-2 shrink-0">
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                <MSym name="sync" size={13} className="shrink-0" />
                <span className="truncate">{rotateNotice}</span>
              </span>
              <button
                type="button"
                onClick={() => setRotateNotice(null)}
                className="text-amber-300 hover:text-amber-100 shrink-0"
                aria-label={getText(lang, 'close')}
              >
                <MSym name="close" size={13} />
              </button>
            </div>
          )}

          {/* Chat Area */}
          <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 space-y-3">
            {visibleMessages.length === 0 && !loading && (
              <div className="space-y-3 pt-1">
                <div className="rounded-2xl bg-[#13223D] border border-slate-400/12 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarDisplay
                        avatarType={data.settings.avatarType}
                        avatarIcon={data.settings.avatarIcon}
                        avatarAnimatedId={data.settings.avatarAnimatedId}
                        avatarPhotoDataUrl={data.settings.avatarPhotoDataUrl}
                        avatarColor={data.settings.avatarColor}
                        size={42}
                        roundedClass="rounded-2xl"
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#F1F5F9] truncate">
                          {lang === 'en'
                            ? `Hi${data.settings.profileName?.trim() ? `, ${data.settings.profileName.trim()}` : ''}! I'm Nova.`
                            : `မင်္ဂလာပါ${data.settings.profileName?.trim() ? ` ${data.settings.profileName.trim()}` : ''} · Nova ပါ`}
                        </div>
                        <div className="text-[11px] text-[#9BB0C9] truncate">
                          {mode === 'finance'
                            ? lang === 'en'
                              ? 'Your space finance companion'
                              : 'သင့်အာကာသ ဘဏ္ဍာရေးလက်ထောက်'
                            : lang === 'en'
                            ? 'Ask anything in general mode'
                            : 'အထွေထွေ မေးမြန်းနိုင်ပါသည်'}
                        </div>
                      </div>
                    </div>
                    <SpaceIconSVG name="space_galaxy" size={22} className="text-cyan-300 shrink-0" />
                  </div>
                  <p className="text-xs text-[#CBD5E1] leading-relaxed">
                    {mode === 'finance'
                      ? lang === 'en'
                        ? 'Finance mode uses server-computed exact figures from your snapshot.'
                        : 'ဘဏ္ဍာရေးမုဒ်တွင် Server မှ အတိအကျ တွက်ချက်ထားသော ကိန်းဂဏန်းများကိုသာ ကိုးကားဖြေဆိုပါမည်။'
                      : lang === 'en'
                      ? 'General mode sends zero financial data — just a clean general assistant.'
                      : 'အထွေထွေမုဒ်တွင် ဘဏ္ဍာရေးဒေတာ လုံးဝ မပေးပို့ဘဲ ရိုးရိုးစကားပြောဆိုနိုင်ပါသည်။'}
                  </p>
                </div>

                {mode === 'finance' && lastServerBadge && (
                  <div className="text-[11px] text-cyan-300/90 flex items-center gap-1.5 px-1">
                    <MSym name="verified" size={14} />
                    {lang === 'en' ? `Last server-computed balance: ${lastServerBadge}` : `နောက်ဆုံး Server တွက်ချက်မှု: ${lastServerBadge}`}
                  </div>
                )}

                <div className="space-y-1.5">
                  {chips.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="w-full text-left text-xs text-cyan-200/95 bg-[#12203A] hover:bg-[#1A2F52] border border-slate-400/12 rounded-xl px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="min-w-0">{q}</span>
                      <MSym name="arrow_forward" size={15} className="shrink-0 text-cyan-400/70" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {visibleMessages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                    m.role === 'user'
                      ? 'bg-cyan-400 text-[#061220] font-medium rounded-br-md'
                      : 'bg-[#152542] text-[#E8EFF8] border border-slate-400/12 rounded-bl-md'
                  }`}
                >
                  {m.text}
                </div>
                {m.actions && m.actions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2 max-w-[92%]">
                    {m.actions.map((act, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleActionClick(act)}
                        className="min-h-[34px] px-3 rounded-xl bg-cyan-400/15 border border-cyan-400/35 text-cyan-200 text-xs font-medium flex items-center gap-1 hover:bg-cyan-400/25"
                      >
                        {act.label}
                        <MSym name="arrow_outward" size={14} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2.5 text-xs text-cyan-200 bg-[#152542] border border-cyan-400/25 rounded-2xl px-3.5 py-2 w-fit">
                <NovaAvatar size={26} thinking />
                <span>{lang === 'en' ? 'Thinking...' : 'စဉ်းစားနေပါသည်...'}</span>
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-3 border-t border-slate-400/15 bg-[#091224] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onFocus={() => {
                setTimeout(() => {
                  if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
                }, 220);
              }}
              placeholder={mode === 'finance' ? getText(lang, 'novaPlaceholderFin') : getText(lang, 'novaPlaceholderGen')}
              className="flex-1 min-w-0 min-h-[42px] rounded-2xl bg-[#14233C] border border-slate-400/15 px-3.5 text-[16px] sm:text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400 placeholder:text-[#6C82A0]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send"
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-2xl bg-cyan-400 text-[#061220] hover:bg-cyan-300 disabled:opacity-40 shrink-0"
            >
              <MSym name="send" size={19} />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
