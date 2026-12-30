import React, { useEffect, useRef, useState } from 'react';
import { MainTab, NovaAction, NovaMessage, SubSection } from '../types';
import { useFinance } from '../context/FinanceContext';
import { generateId } from '../utils/format';
import { GeminiRotateError } from '../utils/apiKeys';
import {
  formatAiLatencyPill,
  isSlowConnection,
  readAiModelPref,
  readAiModelsCache,
  type AiCallMeta,
} from '../utils/aiModels';
import { buildNovaPromptMemoryContext } from '../utils/aiMemory';
import { TransactionPreset } from './TransactionFormSheet';
import { ApiKeyDrawer } from './ApiKeyDrawer';
import { MSym } from './MSym';
import { AvatarDisplay } from './AvatarDisplay';
import { SpaceIconSVG } from './SpaceIcons';
import { NovaAvatar } from './NovaAvatar';
import { getText } from '../i18n/translations';
import { parseSafeNovaBlocks, type SafeInlineToken } from '../utils/safeSanitize';

function renderSafeInlineTokens(tokens: SafeInlineToken[]) {
  return tokens.map((tok, idx) => {
    if (tok.type === 'bold') {
      return (
        <strong key={idx} className="font-semibold text-white">
          {tok.value}
        </strong>
      );
    }
    if (tok.type === 'italic') {
      return (
        <em key={idx} className="italic">
          {tok.value}
        </em>
      );
    }
    if (tok.type === 'code') {
      return (
        <code key={idx} className="rounded bg-black/35 px-1.5 py-0.5 font-mono text-xs text-cyan-200">
          {tok.value}
        </code>
      );
    }
    if (tok.type === 'link') {
      return (
        <a
          key={idx}
          href={tok.href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-300 underline underline-offset-2 hover:text-cyan-200 break-all"
        >
          {tok.label}
        </a>
      );
    }
    return <React.Fragment key={idx}>{tok.value}</React.Fragment>;
  });
}

function renderSafeNovaText(text: string) {
  const blocks = parseSafeNovaBlocks(text);
  if (blocks.length === 0) return text;
  return (
    <div className="space-y-1.5">
      {blocks.map((block, bIdx) => {
        if (block.type === 'codeblock') {
          return (
            <pre
              key={bIdx}
              className="overflow-x-auto rounded-xl bg-black/40 p-2.5 font-mono text-xs leading-relaxed text-cyan-100"
            >
              <code>{block.value}</code>
            </pre>
          );
        }
        if (block.type === 'list') {
          return (
            <ul key={bIdx} className="list-disc space-y-1 pl-4">
              {block.items.map((item, iIdx) => (
                <li key={iIdx} className="break-words">
                  {renderSafeInlineTokens(item)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bIdx} className="whitespace-pre-wrap break-words">
            {renderSafeInlineTokens(block.tokens)}
          </p>
        );
      })}
    </div>
  );
}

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
    aiMemory,
    aiMemoryActive,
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
      const aiPref = readAiModelPref();
      const cachedModels = readAiModelsCache();
      const basePayload: Record<string, unknown> = {
        message: clean,
        mode,
        language: lang,
        aiModelMode: aiPref.mode,
        aiModelOverride: aiPref.mode === 'manual' ? aiPref.manualModel : undefined,
        availableModels: cachedModels?.models.map((m) => m.id) || [],
        slowConnection: isSlowConnection(),
        history: messages
          .filter((m) => m.mode === mode)
          .slice(-6)
          .map((m) => ({ role: m.role, text: m.text })),
      };

      if (aiMemoryActive) {
        basePayload.aiMemory = buildNovaPromptMemoryContext({
          memory: aiMemory,
          savingsGoals: data.savingsGoals,
          transactions: data.transactions,
          wallets: data.wallets,
          categories: data.categories,
        });
      }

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
          aiMeta: json.meta as AiCallMeta | undefined,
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
          className="m3-tonal-chip m3-state-layer fixed bottom-[calc(var(--bottom-nav-h)+var(--action-bar-h)+var(--safe-b)+10px)] right-4 lg:bottom-5 lg:right-5 z-40 h-11 pl-2 pr-3.5 rounded-full shadow-xl shadow-black/45 border border-cyan-400/35 backdrop-blur-xl flex items-center gap-2"
        >
          <NovaAvatar size={30} thinking={loading} />
          <span className="text-xs font-semibold whitespace-nowrap">{getText(lang, 'novaTitle')}</span>
        </button>
      )}

      {/* Space-Style Nova Popup */}
      {open && (
        <div
          data-modal-surface="true"
          style={{
            backgroundColor: 'var(--bg-dialog, #101C32)',
            borderColor: 'var(--modal-border, rgba(34, 211, 238, 0.22))',
          }}
          className="nova-dialog fixed sm:inset-x-auto sm:right-6 sm:bottom-[calc(var(--bottom-nav-h)+var(--action-bar-h)+env(safe-area-inset-bottom,0px)+12px)] lg:bottom-[calc(88px+env(safe-area-inset-bottom,0px))] z-50 sm:w-[410px] sm:max-w-[calc(100vw-1.25rem)] sm:h-[68vh] sm:max-h-[calc(100dvh-110px-env(safe-area-inset-bottom,0px))] flex flex-col rounded-2xl bg-[#101C32] border border-[rgba(34,211,238,0.22)] shadow-2xl shadow-black/70 overflow-hidden animate-sheet-up"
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
                  <div className="text-xs text-[#B4C6DC] truncate">
                    {mode === 'finance' ? getText(lang, 'novaFinanceSub') : getText(lang, 'novaGeneralSub')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setKeyDrawerOpen((v) => !v)}
                  aria-label={getText(lang, 'novaKeyDrawer')}
                  className={`min-h-[44px] px-2.5 flex items-center gap-1 rounded-xl transition-colors text-xs font-mono ${
                    keyDrawerOpen ? 'bg-cyan-400/20 text-cyan-200' : 'text-slate-200 hover:bg-slate-400/10'
                  }`}
                >
                  <MSym name="key" size={16} />
                  <span>{activeNovaKeyMask || 'Server'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={getText(lang, 'close')}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-400/10"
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
                className={`m3-state-layer min-h-[44px] rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  mode === 'finance' ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]' : 'text-[var(--m3-on-surface-variant)] hover:text-white'
                }`}
              >
                <MSym name="account_balance_wallet" size={16} filled={mode === 'finance'} />
                {getText(lang, 'novaFinanceMode')}
              </button>
              <button
                type="button"
                onClick={() => setMode('general')}
                className={`m3-state-layer min-h-[44px] rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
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
            <div className="px-3.5 py-1.5 bg-amber-500/12 border-b border-amber-400/25 text-xs text-amber-200 flex items-center justify-between gap-2 shrink-0">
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
                        <div className="text-xs text-[#B4C6DC] truncate">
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
                  <div className="text-xs text-cyan-300/95 flex items-center gap-1.5 px-1">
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
                  {m.role === 'assistant' ? renderSafeNovaText(m.text) : m.text}
                </div>
                {m.role === 'assistant' && m.aiMeta && (
                  <span className="mt-1 px-1.5 text-xs font-mono text-[#7C93B0] tabular-nums">
                    {formatAiLatencyPill(m.aiMeta, lang)}
                  </span>
                )}
                {m.actions && m.actions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2 max-w-[92%]">
                    {m.actions.map((act, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleActionClick(act)}
                        className="min-h-[44px] px-3 rounded-xl bg-cyan-400/15 border border-cyan-400/35 text-cyan-200 text-xs font-medium flex items-center gap-1 hover:bg-cyan-400/25"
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
              className="flex-1 min-w-0 min-h-[44px] rounded-2xl bg-[#14233C] border border-slate-400/15 px-3.5 text-[16px] sm:text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400 placeholder:text-[#6C82A0]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-cyan-400 text-[#061220] hover:bg-cyan-300 disabled:opacity-40 shrink-0"
            >
              <MSym name="send" size={19} />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
