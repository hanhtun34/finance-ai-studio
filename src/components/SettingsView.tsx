import React, { useState } from 'react';
import { SubSection } from '../types';
import { useFinance } from '../context/FinanceContext';
import { formatBurmeseDateTime } from '../utils/format';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { BottomSheet, ConfirmDialog } from './UI';
import { AvatarDisplay } from './AvatarDisplay';
import { ThemePickerSheet } from './ThemePickerSheet';
import { AppIconPickerSheet } from './AppIconPickerSheet';
import { getThemeName, normalizeThemeId } from '../utils/themes';
import { getAppIconMeta, normalizeAppIconId } from '../utils/appIcons';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';
import { GeminiRotateError } from '../utils/apiKeys';
import { AiMemoryCard } from './AiMemoryCard';
import { FxRatesCard } from './FxRatesCard';
import { HiddenNotesSettingsSheet } from './HiddenNotesSettingsSheet';
import { getHiddenNotesSettingsRowMeta } from '../utils/hiddenNotesStealth';
import { getSyncErrorReasonTitle } from '../utils/syncQueueHelpers';
import {
  BALANCED_MODEL,
  BASELINE_MODELS,
  FAST_MODEL,
  getTierLabel,
  readAiModelPref,
  readAiModelsCache,
  saveAiModelPref,
  saveAiModelsCache,
  type AiModelMode,
  type CachedGeminiModel,
} from '../utils/aiModels';

const MenuRow: React.FC<{
  icon: string;
  title: string;
  subtitle?: string;
  onClick: () => void;
  rightText?: string;
}> = ({ icon, title, subtitle, onClick, rightText }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#16243D]/70 transition-colors text-left"
  >
    <div className="flex items-center gap-3 min-w-0">
      <div className="m3-tonal-chip h-10 w-10 rounded-2xl flex items-center justify-center shrink-0">
        <MSym name={icon} size={22} />
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium text-[#E8EFF8] truncate">{title}</div>
        {subtitle && <div className="text-xs text-[#9BB0C9] truncate">{subtitle}</div>}
      </div>
    </div>
    <div className="flex items-center gap-1.5 shrink-0 max-w-[46%]">
      {rightText && <span className="text-xs text-[#9BB0C9] tabular-nums truncate">{rightText}</span>}
      <MSym name="chevron_right" size={18} className="text-slate-500 shrink-0" />
    </div>
  </button>
);

export const SettingsView: React.FC<{
  onOpenSection: (section: Exclude<SubSection, null>) => void;
  onOpenReceiptScan: () => void;
  onOpenProfile: () => void;
}> = ({ onOpenSection, onOpenReceiptScan, onOpenProfile }) => {
  const {
    data,
    lang,
    updateSettings,
    setPin,
    disablePin,
    lockAppNow,
    authSession,
    syncStatus,
    syncError,
    syncDiagnostics,
    syncConflicts,
    pendingSyncConflict,
    openSyncConflictSheet,
    resolveSyncConflict,
    registerSyncAccount,
    loginSyncAccount,
    logoutSyncAccount,
    syncNow,
    pullCloudBackup,
    cleanStalePendingQueue,
    demoItemCount,
    loadDemoData,
    deleteDemoData,
    runWithGeminiKeyRotation,
    isOnline,
  } = useFinance();

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  // Hidden-until-tapped choosers
  const [langSheetOpen, setLangSheetOpen] = useState(false);
  const [themeSheetOpen, setThemeSheetOpen] = useState(false);
  const [iconSheetOpen, setIconSheetOpen] = useState(false);
  const [aiModelSheetOpen, setAiModelSheetOpen] = useState(false);
  const [salarySheet, setSalarySheet] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [confirmDemoDeleteOpen, setConfirmDemoDeleteOpen] = useState(false);
  const [confirmCleanPendingOpen, setConfirmCleanPendingOpen] = useState(false);
  const [hiddenNotesSheetOpen, setHiddenNotesSheetOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Auto AI Model Router state (persisted synchronously in localStorage)
  const [aiModelPref, setAiModelPref] = useState(() => readAiModelPref());
  const [cachedModelsInfo, setCachedModelsInfo] = useState(() => readAiModelsCache());
  const [modelsRefreshing, setModelsRefreshing] = useState(false);
  const [modelsFeedback, setModelsFeedback] = useState<string | null>(null);

  const availableAiModels: CachedGeminiModel[] = cachedModelsInfo?.models.length
    ? cachedModelsInfo.models
    : BASELINE_MODELS;

  const updateAiPref = (next: { mode: AiModelMode; manualModel: string }) => {
    const saved = saveAiModelPref(next);
    setAiModelPref(saved);
    updateSettings({
      aiModelMode: saved.mode,
      aiModelOverride: saved.mode === 'manual' ? saved.manualModel : undefined,
    });
  };

  const handleRefreshAiModels = async () => {
    if (modelsRefreshing) return;
    if (!isOnline) {
      setModelsFeedback(lang === 'en' ? 'Offline — using cached models.' : 'အော့ဖ်လိုင်း ဖြစ်နေသောကြောင့် သိမ်းထားသော Model စာရင်းကို အသုံးပြုနေပါသည်။');
      return;
    }
    setModelsRefreshing(true);
    setModelsFeedback(null);
    try {
      const { result } = await runWithGeminiKeyRotation(async (customApiKey) => {
        const res = await fetch('/api/gemini/models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ customApiKey, forceRefresh: true }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          const err = new Error(json.error || 'Could not refresh models.') as GeminiRotateError;
          err.status = res.status;
          err.code = json.code;
          throw err;
        }
        return json as { models?: CachedGeminiModel[]; fetchedAt?: string; liveChecked?: boolean };
      });
      if (Array.isArray(result.models) && result.models.length > 0) {
        const saved = saveAiModelsCache(result.models, result.fetchedAt);
        setCachedModelsInfo(saved);
        setModelsFeedback(
          lang === 'en'
            ? `${saved.models.length} active model(s) cached.`
            : `အသုံးပြုနိုင်သော Model ${saved.models.length} ခုကို အပ်ဒိတ်လုပ်ပြီးပါပြီ။`
        );
      }
    } catch (err) {
      setModelsFeedback(
        err instanceof Error
          ? err.message
          : lang === 'en'
          ? 'Failed to refresh models.'
          : 'Model စာရင်း ပြန်ယူ၍ မရပါ။'
      );
    } finally {
      setModelsRefreshing(false);
    }
  };

  // PIN sheet state
  const [pinSheet, setPinSheet] = useState<null | 'setup' | 'change' | 'disable'>(null);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinErr, setPinErr] = useState<string | null>(null);

  // Supabase account sync sheet state
  const [authSheet, setAuthSheet] = useState<null | 'login' | 'register'>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinErr(null);
    if (pinSheet === 'disable') {
      const res = await disablePin(currentPin);
      if (!res.ok) setPinErr(res.error || 'Error');
      else { setPinSheet(null); setCurrentPin(''); }
      return;
    }
    const res = await setPin(newPin, pinSheet === 'change' ? currentPin : undefined);
    if (!res.ok) setPinErr(res.error || 'Error');
    else { setPinSheet(null); setCurrentPin(''); setNewPin(''); }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    setAuthMsg(null);
    setAuthLoading(true);
    const res =
      authSheet === 'register'
        ? await registerSyncAccount(email, password, displayName)
        : await loginSyncAccount(email, password);
    setAuthLoading(false);
    if (!res.ok) setAuthErr(res.error || 'Auth failed');
    else if ('message' in res && typeof res.message === 'string' && res.message) {
      setAuthMsg(res.message);
      setPassword('');
    } else {
      setAuthSheet(null);
      setPassword('');
    }
  };

  const syncStatusLabel =
    syncStatus === 'syncing'
      ? lang === 'en' ? 'Syncing...' : 'Sync လုပ်နေသည်...'
      : syncStatus === 'conflict'
      ? lang === 'en' ? 'Conflict' : 'ပဋိပက္ခ'
      : syncStatus === 'live'
      ? getText(lang, 'syncLive')
      : syncStatus === 'polling'
      ? getText(lang, 'syncPolling')
      : syncStatus === 'synced'
      ? lang === 'en' ? 'Synced' : 'ချိတ်ဆက်ပြီး'
      : syncStatus === 'error'
      ? lang === 'en' ? 'Sync error' : 'Sync အမှား'
      : syncStatus === 'offline'
      ? lang === 'en' ? 'Network unreachable' : 'ကွန်ရက် ချိတ်ဆက်မရပါ'
      : lang === 'en' ? 'Ready' : 'အသင့်ရှိသည်';

  const syncBadgeTone =
    syncStatus === 'live'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
      : syncStatus === 'polling'
      ? 'bg-cyan-400/15 text-cyan-200 border-cyan-400/30'
      : syncStatus === 'synced'
      ? 'bg-emerald-500/12 text-emerald-300 border-emerald-400/25'
      : syncStatus === 'syncing'
      ? 'bg-cyan-400/15 text-cyan-200 border-cyan-400/30'
      : syncStatus === 'conflict'
      ? 'bg-amber-500/15 text-amber-200 border-amber-400/35'
      : syncStatus === 'error' || syncStatus === 'offline'
      ? 'bg-rose-500/15 text-rose-200 border-rose-400/35'
      : 'bg-slate-400/12 text-[#CBD5E1] border-slate-400/20';

  const syncErrorReasonLabel = getSyncErrorReasonTitle(syncDiagnostics.lastErrorReason, lang);

  const pendingConflictCount = (pendingSyncConflict ? 1 : 0) + syncConflicts.length;

  const oversightBadge =
    data.settings.oversightMode === 'enforce'
      ? 'Enforce'
      : data.settings.oversightMode === 'monitor'
      ? 'Monitor'
      : 'Off';

  const q = searchQuery.trim().toLowerCase();
  const matches = (...terms: Array<string | undefined>) =>
    !q || terms.some((t) => (t || '').toLowerCase().includes(q));

  const profileName = data.settings.profileName?.trim() || data.settings.syncAccountName?.trim() || getText(lang, 'appSubtitle');
  const pinStatusText = data.settings.pinEnabled ? (lang === 'en' ? 'On' : 'ဖွင့်ထား') : (lang === 'en' ? 'Off' : 'ပိတ်ထား');
  const hiddenNotesMeta = getHiddenNotesSettingsRowMeta(data.settings, lang);

  const currentThemeId = normalizeThemeId(data.settings.themeId);
  const currentThemeName = getThemeName(currentThemeId, lang);

  const currentAppIconId = normalizeAppIconId(data.settings.appIconId);
  const currentAppIconMeta = getAppIconMeta(currentAppIconId);
  const currentAppIconName = lang === 'en' ? currentAppIconMeta.en : currentAppIconMeta.my;

  const aiModelBadge =
    aiModelPref.mode === 'manual' ? aiModelPref.manualModel : lang === 'en' ? 'Auto' : 'Auto (အလိုအလျောက်)';

  const showProfile = matches(getText(lang, 'profileTitle'), profileName, 'profile avatar name ကိုယ်ရေး အမည်');
  const showOversight = matches(getText(lang, 'securityOversight'), 'security oversight nova ai', oversightBadge);
  const showAiModel = matches('AI Model', 'Auto', 'gemini', 'refresh models', aiModelBadge, 'nova receipt မော်ဒယ် အလိုအလျောက်');
  const showLang = matches(getText(lang, 'language'), 'language myanmar english ဘာသာစကား');
  const showTheme = matches(getText(lang, 'theme'), currentThemeName, 'theme color dark light mode palette အရောင် အပြင်အဆင်');
  const showAppIcon = matches('App icon', 'အက်ပ် အိုင်ကွန်', currentAppIconName, 'app icon home screen logo shortcut badge အိုင်ကွန် ပုံ');
  const showPwa = matches(getText(lang, 'pwaInstall'), 'pwa install app offline');
  const showAppGroup = showOversight || showAiModel || showLang || showTheme || showAppIcon || showPwa;

  const financeRows: Array<{
    key: string;
    icon: string;
    title: string;
    subtitle?: string;
    rightText: string;
    kw: string;
    onClick: () => void;
  }> = [
    { key: 'wallets', icon: 'account_balance_wallet', title: getText(lang, 'wallets'), rightText: `${data.wallets.length}`, kw: 'wallet kpay wave bank cash ပိုက်ဆံအိတ်', onClick: () => onOpenSection('wallets') },
    {
      key: 'categories',
      icon: 'category',
      title: getText(lang, 'categories'),
      subtitle: lang === 'en' ? 'Add & edit custom categories' : 'ကိုယ်ပိုင် အမျိုးအစား ထပ်တိုး/ပြင်ဆင်ရန်',
      rightText: `${data.categories.length}`,
      kw: 'category custom debt lend အမျိုးအစား ကိုယ်ပိုင် အကြွေးဆပ် ငွေချေး အကြွေးပြန်ရ',
      onClick: () => onOpenSection('categories'),
    },
    { key: 'budgets', icon: 'pie_chart', title: getText(lang, 'budgets'), rightText: `${data.budgets.length}`, kw: 'budget carry over ဘတ်ဂျက်', onClick: () => onOpenSection('budgets') },
    { key: 'recurring', icon: 'repeat', title: getText(lang, 'recurring'), rightText: `${data.recurringRules.length}`, kw: 'recurring schedule yearly ပုံမှန်', onClick: () => onOpenSection('recurring') },
    { key: 'debts', icon: 'payments', title: getText(lang, 'debts'), rightText: `${data.debts.length}`, kw: 'debt payable receivable အကြွေး', onClick: () => onOpenSection('debts') },
    { key: 'savings', icon: 'savings', title: getText(lang, 'savingsGoals'), rightText: `${data.savingsGoals.length}`, kw: 'savings goal စုငွေ', onClick: () => onOpenSection('savings') },
    { key: 'tags', icon: 'label', title: getText(lang, 'tags'), rightText: `${data.tags.length}`, kw: 'tag label', onClick: () => onOpenSection('tags') },
    { key: 'forecast', icon: 'trending_up', title: getText(lang, 'forecast'), rightText: lang === 'en' ? '6 mo' : '၆ လ', kw: 'forecast net worth ခန့်မှန်း', onClick: () => onOpenSection('forecast') },
    { key: 'receipt', icon: 'document_scanner', title: getText(lang, 'receiptScan'), rightText: '', kw: 'receipt scan ocr ပြေစာ', onClick: onOpenReceiptScan },
  ].filter((r) => matches(r.title, r.subtitle || '', r.kw));

  const showSyncGroup = matches(
    getText(lang, 'groupSync'),
    'sync supabase cloud backup login account finance_web_v1 ai memory nova tone notification rules မှတ်ဉာဏ် အကြံပေး',
    authSession?.user.email || ''
  );
  const showFxGroup = matches('multi-currency fx rates exchange jpy thb usd mmk', 'ငွေကြေး ငွေလဲနှုန်း ယန်း ဘတ် ဒေါ်လာ ကျပ်');
  const showSecurityGroup = matches(getText(lang, 'groupSecurity'), getText(lang, 'pinEnable'), getText(lang, 'pinChange'), 'pin lock security သော့');
  const showPeriodGroup = matches(getText(lang, 'groupPeriod'), getText(lang, 'salaryPeriodToggle'), getText(lang, 'salaryDayPick'), 'salary period month လစာ');
  const showDataGroup = matches(getText(lang, 'groupData'), getText(lang, 'importExport'), getText(lang, 'history'), getText(lang, 'deleteDemoData'), getText(lang, 'loadDemoData'), 'csv json export import demo undo');
  const hasAnyMatch = showProfile || showAppGroup || financeRows.length > 0 || showFxGroup || showSyncGroup || showSecurityGroup || showPeriodGroup || showDataGroup;

  return (
    <div className="space-y-5">
      <h1 className="text-lg font-bold text-[#E8EFF8]">{getText(lang, 'settingsTitle')}</h1>

      {/* Settings Search Bar at top */}
      <div className="flex items-center gap-2.5 min-h-[46px] px-4 rounded-2xl bg-[#0F1A2E] border border-slate-400/18 focus-within:border-cyan-400/60 transition-colors">
        <MSym name="search" size={19} className="text-cyan-300 shrink-0" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={getText(lang, 'settingsSearchPlaceholder')}
          className="w-full min-w-0 bg-transparent text-sm text-[#E8EFF8] placeholder:text-[#6C82A0] focus:outline-none"
        />
        {searchQuery && (
          <button type="button" onClick={() => setSearchQuery('')} aria-label={getText(lang, 'close')} className="p-1 text-slate-400 hover:text-slate-100 shrink-0">
            <MSym name="close" size={17} />
          </button>
        )}
      </div>

      {/* Profile Card at top */}
      {showProfile && (
        <button
          type="button"
          onClick={onOpenProfile}
          className="w-full rounded-[24px] bg-gradient-to-r from-[#122544] to-[#0F1C33] border border-cyan-400/20 hover:border-cyan-400/45 p-4 flex items-center justify-between gap-3 text-left transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <AvatarDisplay
              avatarType={data.settings.avatarType}
              avatarIcon={data.settings.avatarIcon}
              avatarAnimatedId={data.settings.avatarAnimatedId}
              avatarPhotoDataUrl={data.settings.avatarPhotoDataUrl}
              avatarColor={data.settings.avatarColor}
              size={52}
              roundedClass="rounded-2xl"
            />
            <div className="min-w-0 flex-1">
              <div className="text-base font-bold text-[#F1F5F9] leading-snug break-words">{profileName}</div>
              <div className="text-xs text-cyan-300/90 mt-1 flex flex-wrap items-center gap-1.5">
                <span>{getText(lang, 'profileTitle')}</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-400/15 border border-cyan-400/30 text-xs font-semibold text-cyan-200 whitespace-nowrap">
                  <MSym name="auto_awesome" size={12} />
                  {lang === 'en' ? 'Change Photo' : 'ပရိုဖိုင်ပုံ ပြောင်းရန်'}
                </span>
              </div>
            </div>
          </div>
          <MSym name="chevron_right" size={20} className="text-cyan-300/80 shrink-0" />
        </button>
      )}

      {!hasAnyMatch && (
        <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-8 text-center text-sm text-[#9BB0C9]">
          {getText(lang, 'settingsNoMatch')}
        </div>
      )}

      {/* 1. APP Section (Security Oversight + Language + PWA Install) */}
      {showAppGroup && (
      <section>
        <h2 className="text-xs font-semibold text-[#9BB0C9] px-2 mb-2">{getText(lang, 'groupApp')}</h2>
        <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 divide-y divide-slate-400/10 overflow-hidden">
          {showOversight && (
            <MenuRow
              icon="shield_lock"
              title={getText(lang, 'securityOversight')}
              subtitle={getText(lang, 'securityOversightSub')}
              rightText={oversightBadge}
              onClick={() => onOpenSection('oversight')}
            />
          )}
          {showAiModel && (
            <MenuRow
              icon="auto_awesome"
              title={lang === 'en' ? 'AI Model Routing' : 'AI Model ရွေးချယ်မှု'}
              subtitle={
                aiModelPref.mode === 'manual'
                  ? lang === 'en'
                    ? 'Manual override with automatic fallback'
                    : 'Manual ရွေးချယ်ထား (မရလျှင် အလိုအလျောက် ပြောင်း)'
                  : lang === 'en'
                  ? 'Fast for scans, balanced for chat, deep for reports'
                  : 'ပြေစာစကန်မြန်ဆန် · Chat မျှတ · သုံးသပ်ချက် အသေးစိတ်'
              }
              rightText={aiModelBadge}
              onClick={() => {
                setModelsFeedback(null);
                setAiModelSheetOpen(true);
              }}
            />
          )}
          {showLang && (
            <MenuRow
              icon="language"
              title={getText(lang, 'language')}
              subtitle={lang === 'en' ? 'Switch interface language' : 'မြန်မာ / English ရွေးချယ်ရန်'}
              rightText={lang === 'en' ? 'English' : 'မြန်မာ'}
              onClick={() => setLangSheetOpen(true)}
            />
          )}
          {showTheme && (
            <MenuRow
              icon="palette"
              title={getText(lang, 'theme')}
              subtitle={getText(lang, 'themeSub')}
              rightText={currentThemeName}
              onClick={() => setThemeSheetOpen(true)}
            />
          )}
          {showAppIcon && (
            <MenuRow
              icon="apps"
              title={lang === 'en' ? 'App icon' : 'App icon / အိုင်ကွန်'}
              subtitle={lang === 'en' ? 'Home screen icon & live badge' : 'Home screen အိုင်ကွန်နှင့် badge ရွေးချယ်ရန်'}
              rightText={currentAppIconName}
              onClick={() => setIconSheetOpen(true)}
            />
          )}
          {showPwa && !isInstalled && isInstallable && (
            <MenuRow
              icon="install_mobile"
              title={getText(lang, 'pwaInstall')}
              subtitle={getText(lang, 'pwaInstallSub')}
              onClick={() => install()}
            />
          )}
          {showPwa && !isInstalled && !isInstallable && isIOS && (
            <MenuRow
              icon="smartphone"
              title={getText(lang, 'pwaInstall')}
              subtitle="Safari Share → Add to Home Screen"
              onClick={() => setIosGuideOpen(true)}
            />
          )}
          {showPwa && !isInstalled && !isInstallable && !isIOS && (
            <MenuRow
              icon="install_mobile"
              title={getText(lang, 'pwaInstall')}
              subtitle={
                lang === 'en'
                  ? 'Browser menu → Install app / Add to Home Screen'
                  : 'Browser Menu → Install app / Add to Home Screen'
              }
              onClick={() => setIosGuideOpen(true)}
            />
          )}
          {showPwa && isInstalled && (
            <div className="px-4 py-3.5 flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-emerald-400/16 text-emerald-300 flex items-center justify-center shrink-0">
                <MSym name="check_circle" size={22} filled />
              </div>
              <div className="text-sm font-medium text-[#E8EFF8]">{getText(lang, 'pwaInstalled')}</div>
            </div>
          )}
        </div>
      </section>
      )}

      {/* 2. Finance Management Shortcuts */}
      {financeRows.length > 0 && (
      <section>
        <h2 className="text-xs font-semibold text-[#9BB0C9] px-2 mb-2">{getText(lang, 'groupFinance')}</h2>
        <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 divide-y divide-slate-400/10 overflow-hidden">
          {financeRows.map((row) => (
            <MenuRow
              key={row.key}
              icon={row.icon}
              title={row.title}
              subtitle={row.subtitle}
              rightText={row.rightText || undefined}
              onClick={row.onClick}
            />
          ))}
        </div>
      </section>
      )}

      {/* 2b. Multi-Currency FX Rates */}
      {showFxGroup && (
      <section>
        <h2 className="text-xs font-semibold text-[#9BB0C9] px-2 mb-2">
          {lang === 'en' ? 'Multi-Currency' : 'ငွေကြေးစနစ် (Multi-Currency)'}
        </h2>
        <FxRatesCard />
      </section>
      )}

      {/* 3. Account & Sync — Supabase (finance_web_v1) */}
      {showSyncGroup && (
      <section>
        <h2 className="text-xs font-semibold text-[#9BB0C9] px-2 mb-2">{getText(lang, 'groupSync')}</h2>
        <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${syncStatus === 'error' || syncStatus === 'offline' ? 'bg-amber-500/16 text-amber-300' : 'm3-tonal-chip'}`}>
                <MSym name={syncStatus === 'error' || syncStatus === 'offline' ? 'cloud_off' : 'cloud_sync'} size={22} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#E8EFF8] truncate">
                  {authSession
                    ? authSession.user.email || data.settings.syncAccountEmail || 'Supabase User'
                    : lang === 'en'
                    ? 'Local only (Optional sign in)'
                    : 'Local သိမ်းဆည်းမှု (အကောင့်မဝင်ရသေး)'}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-semibold ${syncBadgeTone}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${syncStatus === 'live' ? 'bg-emerald-400 animate-pulse' : syncStatus === 'polling' || syncStatus === 'syncing' ? 'bg-cyan-300' : syncStatus === 'conflict' ? 'bg-amber-400' : syncStatus === 'error' ? 'bg-rose-400' : 'bg-slate-400'}`} />
                    {syncStatusLabel}
                  </span>
                  <span className="text-xs text-[#9BB0C9] tabular-nums">
                    {getText(lang, 'syncPending')} {data.syncQueue.length}
                  </span>
                  {pendingConflictCount > 0 && (
                    <button
                      type="button"
                      onClick={openSyncConflictSheet}
                      className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-200 border border-amber-400/30 hover:bg-amber-500/25 tabular-nums"
                    >
                      {getText(lang, 'syncConflictCount')}: {pendingConflictCount}
                    </button>
                  )}
                </div>
                <div className="text-xs font-mono text-cyan-300/90 mt-1 break-words">
                  ai_studio_sync · finance_web_v1
                  {typeof syncDiagnostics.lastRevision === 'number' && syncDiagnostics.lastRevision > 0
                    ? ` · rev #${syncDiagnostics.lastRevision}`
                    : ''}
                  {' · '}
                  {lang === 'en' ? '1 copy' : 'တစောင်တည်း'}
                </div>
                {!syncDiagnostics.configMissing && (
                  <div className="text-xs text-emerald-300/85 mt-0.5 flex items-center gap-1">
                    <MSym name="verified" size={14} className="shrink-0" />
                    <span>
                      {lang === 'en'
                        ? 'Built-in Supabase ready (no env vars needed)'
                        : 'မူလ Supabase အသင့်ရှိသည် (env ထည့်ရန် မလိုပါ)'}
                    </span>
                  </div>
                )}
                {data.settings.lastSyncedAt && (
                  <div className="text-xs text-[#9BB0C9] mt-0.5 tabular-nums">
                    {getText(lang, 'syncLast')}:{' '}
                    {lang === 'en' ? new Date(data.settings.lastSyncedAt).toLocaleString() : formatBurmeseDateTime(data.settings.lastSyncedAt)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Missing Supabase env warning */}
          {syncDiagnostics.configMissing && (
            <div className="rounded-2xl bg-rose-500/12 border border-rose-400/35 p-3 flex items-start gap-2 text-xs text-rose-100">
              <MSym name="error" size={16} className="text-rose-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-bold text-rose-200">{getText(lang, 'syncConfigMissing')}</div>
                <div className="mt-0.5 break-words">
                  {syncDiagnostics.configMissingDetail ||
                    (lang === 'en'
                      ? 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable cloud sync.'
                      : 'Cloud Sync အသုံးပြုရန် VITE_SUPABASE_URL နှင့် VITE_SUPABASE_ANON_KEY ထည့်သွင်းပေးပါ။')}
                </div>
              </div>
            </div>
          )}

          {/* Guest / local-only sync status */}
          {!syncDiagnostics.configMissing && !authSession && (
            <div className="rounded-2xl bg-slate-500/12 border border-slate-400/25 p-3 flex items-start gap-2 text-xs leading-[1.55] text-slate-200">
              <MSym name="cloud_off" size={16} className="text-cyan-300 shrink-0 mt-0.5" />
              <div className="min-w-0 break-words">
                {lang === 'en'
                  ? 'Signed out — changes are queued on this device only. Cloud writes are blocked until you sign in.'
                  : 'အကောင့်မဝင်ထားသေးပါ — ပြောင်းလဲမှုများကို ဤစက်ထဲတွင်သာ သိမ်းဆည်းထားပြီး အကောင့်ဝင်ပြီးမှသာ Supabase သို့ Sync လုပ်ပါမည်။'}
              </div>
            </div>
          )}

          {/* Inline Burmese RLS security reminder (guidance only; does not modify Supabase) */}
          <div
            data-testid="supabase-rls-reminder"
            className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3 flex items-start gap-2 text-xs leading-[1.55] text-amber-100"
          >
            <MSym name="shield" size={16} className="text-amber-300 shrink-0 mt-0.5" />
            <div className="min-w-0 break-words">
              {lang === 'en'
                ? 'Security reminder: Enable Row Level Security (RLS) on ai_studio_sync in Supabase Dashboard with a per-user policy (auth.uid() = user_id).'
                : 'လုံခြုံရေး အကြံပြုချက် — Supabase Dashboard → Table Editor → ai_studio_sync တွင် Row Level Security (RLS) ဖွင့်ပြီး အသုံးပြုသူတစ်ဦးချင်းသာ ဖတ်/ရေးနိုင်သည့် per-user policy (auth.uid() = user_id) သတ်မှတ်ထားရန် အကြံပြုပါသည်။'}
            </div>
          </div>

          {/* Online devices presence strip */}
          {authSession && syncDiagnostics.onlineDevices && syncDiagnostics.onlineDevices.length > 0 && (
            <div className="rounded-xl bg-[#0B1426] border border-emerald-400/15 px-3 py-2 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2 text-[#B4C6DC]">
                <span className="flex items-center gap-1.5 font-medium">
                  <MSym name="devices" size={15} className="text-emerald-300" />
                  {getText(lang, 'syncOnlineDevices')}
                </span>
                <span className="font-semibold text-emerald-300 tabular-nums">
                  {syncDiagnostics.onlineDevices.length}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {syncDiagnostics.onlineDevices.map((d) => (
                  <span
                    key={d.deviceId}
                    className="px-2 py-0.5 rounded-lg bg-[#101C32] border border-slate-400/15 text-[#CBD5E1] text-xs"
                  >
                    {d.deviceName || d.deviceId.slice(0, 8)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Single-copy record counts */}
          <div className="rounded-xl bg-[#0B1426] border border-slate-400/10 px-3 py-2 text-xs text-[#B4C6DC] flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
            <span>{lang === 'en' ? 'Wallets' : 'အိတ်'}: <strong className="text-[#E8EFF8]">{data.wallets.length}</strong></span>
            <span>{lang === 'en' ? 'Txs' : 'စာရင်း'}: <strong className="text-[#E8EFF8]">{data.transactions.length}</strong></span>
            <span>{lang === 'en' ? 'Debts' : 'အကြွေး'}: <strong className="text-[#E8EFF8]">{data.debts.length}</strong></span>
            <span>{lang === 'en' ? 'Recurring' : 'ပုံမှန်'}: <strong className="text-[#E8EFF8]">{data.recurringRules.length}</strong></span>
            <span>{lang === 'en' ? 'Budgets' : 'ဘတ်ဂျက်'}: <strong className="text-[#E8EFF8]">{data.budgets.length}</strong></span>
            <span>{lang === 'en' ? 'Goals' : 'စုငွေ'}: <strong className="text-[#E8EFF8]">{data.savingsGoals.length}</strong></span>
          </div>

          {/* Clear Sync Status Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <div className="rounded-xl bg-[#0B1426] border border-slate-400/10 px-2.5 py-2 min-w-0">
              <div className="text-[#8BA2BE] truncate">{getText(lang, 'syncPulled')}</div>
              <div className="text-sm font-bold text-[#E8EFF8] tabular-nums mt-0.5">
                {syncDiagnostics.lastPulledCount}
              </div>
            </div>
            <div className="rounded-xl bg-[#0B1426] border border-slate-400/10 px-2.5 py-2 min-w-0">
              <div className="text-[#8BA2BE] truncate">{getText(lang, 'syncPushed')}</div>
              <div className="text-sm font-bold text-[#E8EFF8] tabular-nums mt-0.5">
                {syncDiagnostics.lastPushedCount}
              </div>
            </div>
            <div className="rounded-xl bg-[#0B1426] border border-slate-400/10 px-2.5 py-2 min-w-0 col-span-2 sm:col-span-1">
              <div className="text-[#8BA2BE] truncate">{getText(lang, 'syncPending')}</div>
              <div className="text-sm font-bold text-cyan-300 tabular-nums mt-0.5">
                {data.syncQueue.length}
                {syncDiagnostics.lastDemoStrippedCount > 0 && (
                  <span className="text-xs font-medium text-amber-300 ml-1.5">
                    ({getText(lang, 'syncDemoStripped')}: {syncDiagnostics.lastDemoStrippedCount})
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Last AI conflict decision summary */}
          {syncDiagnostics.lastAiDecision && (
            <div className="rounded-xl bg-[#0B1426] border border-cyan-400/18 px-3 py-2 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-cyan-200 flex items-center gap-1.5">
                  <MSym name={syncDiagnostics.lastAiDecision.source === 'ai' ? 'auto_awesome' : 'shield'} size={14} className="text-cyan-300" />
                  {lang === 'en' ? 'Last AI decision' : 'နောက်ဆုံး AI ဆုံးဖြတ်ချက်'}
                </span>
                <span className="text-[#CBD5E1] tabular-nums">
                  {syncDiagnostics.lastAiDecision.decision} · {Math.round(syncDiagnostics.lastAiDecision.confidence * 100)}% ({syncDiagnostics.lastAiDecision.source})
                </span>
              </div>
              <div className="text-[#9BB0C9] leading-snug break-words">
                {lang === 'en' ? syncDiagnostics.lastAiDecision.reason_en : syncDiagnostics.lastAiDecision.reason_my}
              </div>
            </div>
          )}

          {/* Sync Envelope / Parse Log */}
          {(syncDiagnostics.lastEnvelopeVariant || syncDiagnostics.parseWarnings.length > 0) && (
            <div className="rounded-xl bg-[#0B1426] border border-slate-400/10 px-3 py-2 text-xs space-y-1">
              {syncDiagnostics.lastEnvelopeVariant && (
                <div className="text-[#B4C6DC] flex items-center justify-between gap-2">
                  <span>{getText(lang, 'syncFormat')}</span>
                  <span className="font-mono text-cyan-300/90 truncate">{syncDiagnostics.lastEnvelopeVariant}</span>
                </div>
              )}
              {syncDiagnostics.parseWarnings.length > 0 && (
                <div className="pt-1 border-t border-slate-400/10 space-y-0.5">
                  <div className="text-amber-300 font-semibold flex items-center gap-1">
                    <MSym name="warning" size={14} />
                    {getText(lang, 'syncParseLog')} ({syncDiagnostics.parseWarnings.length})
                  </div>
                  <div className="max-h-24 overflow-y-auto text-xs text-amber-200/90 space-y-0.5 break-words">
                    {syncDiagnostics.parseWarnings.map((w, idx) => (
                      <div key={idx}>• {w}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pending Conflict Choice Banner (reopen after cancel/dismiss) */}
          {pendingSyncConflict && (
            <div
              className="rounded-2xl bg-amber-500/12 border border-amber-400/40 p-3 space-y-2.5"
              role="alert"
            >
              <div className="flex items-start gap-2 min-w-0">
                <MSym name="warning" size={18} className="text-amber-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-200">
                    {lang === 'en' ? 'Sync paused — conflict - choose' : 'Sync ရပ်ဆိုင်းထားသည် — ရွေးချယ်ရန် လိုအပ်'}
                  </div>
                  <p className="text-xs text-amber-100/90 leading-relaxed mt-0.5 break-words">
                    {lang === 'en'
                      ? `Local (${pendingSyncConflict.local.txCount} txs) and cloud (${pendingSyncConflict.cloud.txCount} txs) differ. Choose Merge, Use cloud, or Keep this device.`
                      : `ဒီဖုန်း (${pendingSyncConflict.local.txCount} စာရင်း) နှင့် Cloud (${pendingSyncConflict.cloud.txCount} စာရင်း) ကွဲလွဲနေပါသည်။`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={openSyncConflictSheet}
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-amber-400 text-[#061220] text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-amber-300 transition-colors"
              >
                <MSym name="swap_horiz" size={16} />
                {lang === 'en' ? 'Choose sync option' : 'ရွေးချယ်မှု ဖွင့်မည်'}
              </button>
            </div>
          )}

          {/* Clear Bilingual Error Alert with Exact Last Error & Retry */}
          {(syncError || syncDiagnostics.lastErrorMessage) && !pendingSyncConflict && (
            <div
              className="rounded-2xl bg-rose-500/12 border border-rose-400/35 p-3 space-y-2"
              role="alert"
            >
              <div className="flex items-start gap-2 min-w-0">
                <MSym name="error" size={17} className="text-rose-400 shrink-0 mt-0.5" filled />
                <div className="min-w-0">
                  {syncErrorReasonLabel && (
                    <div className="text-xs font-bold text-rose-200">{syncErrorReasonLabel}</div>
                  )}
                  <p className="text-xs text-rose-100/90 leading-relaxed break-words mt-0.5">
                    {syncError || syncDiagnostics.lastErrorMessage}
                  </p>
                </div>
              </div>
              {authSession && (
                <button
                  type="button"
                  onClick={() =>
                    syncDiagnostics.lastAction === 'pull' ? pullCloudBackup() : syncNow()
                  }
                  disabled={syncStatus === 'syncing'}
                  className="min-h-[36px] px-3 rounded-xl bg-rose-500/25 border border-rose-400/40 text-rose-100 text-xs font-semibold flex items-center gap-1.5 hover:bg-rose-500/35 disabled:opacity-50"
                >
                  <MSym name="sync" size={14} className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
                  {getText(lang, 'syncRetry')}
                </button>
              )}
            </div>
          )}

          {authSession ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => syncNow()}
                disabled={syncStatus === 'syncing'}
                className="min-h-[42px] px-3.5 rounded-xl bg-cyan-400 text-[#061220] text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <MSym name="sync" size={16} className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
                {getText(lang, 'syncNow')}
              </button>
              <button
                type="button"
                onClick={() => pullCloudBackup()}
                disabled={syncStatus === 'syncing'}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#16243D] border border-slate-400/15 text-[#CBD5E1] text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
              >
                <MSym name="download" size={16} />
                {getText(lang, 'syncPull')}
              </button>
              <button
                type="button"
                onClick={() => logoutSyncAccount()}
                className="min-h-[42px] px-3 rounded-xl bg-rose-500/15 text-rose-300 text-xs font-medium flex items-center gap-1"
              >
                <MSym name="logout" size={16} /> {getText(lang, 'syncLogout')}
              </button>
              {data.syncQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmCleanPendingOpen(true)}
                  disabled={syncStatus === 'syncing'}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#16243D] border border-cyan-400/25 text-cyan-200 text-xs font-medium flex items-center gap-1.5 hover:border-cyan-400/45 disabled:opacity-50"
                >
                  <MSym name="cleaning_services" size={15} />
                  {getText(lang, 'syncCleanPending')}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {data.syncQueue.length > 0 && (
                <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/25 px-3 py-2 text-xs text-cyan-100 leading-relaxed">
                  {lang === 'en'
                    ? `${data.syncQueue.length} local change(s) saved safely. Sign in to pull cloud data and automatically upload them.`
                    : `စက်တွင်းပြောင်းလဲမှု ${data.syncQueue.length} ခုကို လုံခြုံစွာ သိမ်းထားပါသည်။ အကောင့်ဝင်လိုက်တာနဲ့ Cloud မှ ဆွဲယူပြီး အလိုအလျောက် တင်ပေးပါမည်။`}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => { setAuthErr(null); setAuthMsg(null); setAuthSheet('login'); }}
                  className="min-h-[42px] rounded-xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 text-xs font-semibold"
                >
                  {getText(lang, 'syncLogin')}
                </button>
                <button
                  type="button"
                  onClick={() => { setAuthErr(null); setAuthMsg(null); setAuthSheet('register'); }}
                  className="min-h-[42px] rounded-xl bg-[#16243D] border border-slate-400/15 text-[#CBD5E1] text-xs font-medium"
                >
                  {getText(lang, 'syncSignup')}
                </button>
              </div>
              {data.syncQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmCleanPendingOpen(true)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#16243D] border border-slate-400/20 text-[#CBD5E1] text-xs font-medium flex items-center justify-center gap-1.5 hover:border-cyan-400/35"
                >
                  <MSym name="cleaning_services" size={15} />
                  {getText(lang, 'syncCleanPending')}
                </button>
              )}
            </div>
          )}

          {/* Conflict Resolution Panel (never overwrites newer cloud data silently) */}
          {syncConflicts.length > 0 && (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 p-3 space-y-2">
              <div className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                <MSym name="warning" size={16} />
                {lang === 'en' ? `${syncConflicts.length} sync conflict(s) detected` : `Sync ပဋိပက္ခ ${syncConflicts.length} ခု တွေ့ရှိပါသည်`}
              </div>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {syncConflicts.map((c) => (
                  <div key={`${c.collection}_${c.id}`} className="rounded-xl bg-[#0B1426] p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 truncate text-[#E8EFF8]">
                      {c.collection}: {c.id}
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button type="button" onClick={() => resolveSyncConflict(c, 'local')} className="px-2.5 py-1 rounded-lg bg-slate-400/15 text-[#E8EFF8]">
                        Local
                      </button>
                      <button type="button" onClick={() => resolveSyncConflict(c, 'remote')} className="px-2.5 py-1 rounded-lg bg-cyan-400 text-[#061220] font-semibold">
                        Cloud
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="mt-3">
          <AiMemoryCard
            onRequestLogin={() => {
              setAuthErr(null);
              setAuthMsg(null);
              setAuthSheet('login');
            }}
          />
        </div>
      </section>
      )}

      {/* 4. Security (PIN Lock) */}
      {showSecurityGroup && (
      <section>
        <h2 className="text-xs font-semibold text-[#9BB0C9] px-2 mb-2">{getText(lang, 'groupSecurity')}</h2>
        <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 divide-y divide-slate-400/10 overflow-hidden">
          {!data.settings.pinEnabled ? (
            <MenuRow
              icon="lock"
              title={getText(lang, 'pinEnable')}
              subtitle={lang === 'en' ? 'Protect the app with a 4–6 digit PIN' : 'ဂဏန်း ၄–၆ လုံးဖြင့် အက်ပ်ကို ကာကွယ်ရန်'}
              rightText={pinStatusText}
              onClick={() => { setPinErr(null); setCurrentPin(''); setNewPin(''); setPinSheet('setup'); }}
            />
          ) : (
            <>
              <MenuRow
                icon="shield"
                title={getText(lang, 'pinChange')}
                rightText={pinStatusText}
                onClick={() => { setPinErr(null); setCurrentPin(''); setNewPin(''); setPinSheet('change'); }}
              />
              <MenuRow
                icon="lock_open"
                title={getText(lang, 'pinDisable')}
                onClick={() => { setPinErr(null); setCurrentPin(''); setPinSheet('disable'); }}
              />
              <MenuRow icon="lock" title={getText(lang, 'pinLockNow')} onClick={lockAppNow} />
            </>
          )}
          <MenuRow
            icon={hiddenNotesMeta.icon}
            title={hiddenNotesMeta.title}
            subtitle={hiddenNotesMeta.subtitle}
            onClick={() => setHiddenNotesSheetOpen(true)}
          />
        </div>
      </section>
      )}

      {/* 5. Period (Salary-day period) */}
      {showPeriodGroup && (
      <section>
        <h2 className="text-xs font-semibold text-[#9BB0C9] px-2 mb-2">{getText(lang, 'groupPeriod')}</h2>
        <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 divide-y divide-slate-400/10 overflow-hidden">
          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="m3-tonal-chip h-10 w-10 rounded-2xl flex items-center justify-center shrink-0">
                <MSym name="date_range" size={22} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#E8EFF8]">{getText(lang, 'salaryPeriodToggle')}</div>
                <div className="text-xs text-[#9BB0C9]">
                  {data.settings.useSalaryPeriod
                    ? lang === 'en' ? `Starts on day ${data.settings.salaryDay}` : `လစဉ် ${data.settings.salaryDay} ရက်နေ့မှ စတင်တွက်ချက်နေသည်`
                    : lang === 'en' ? 'Calendar month (1st to end)' : 'ပြက္ခဒိန်လ (၁ ရက်နေ့မှ လကုန်)'}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={data.settings.useSalaryPeriod}
              aria-label={getText(lang, 'salaryPeriodToggle')}
              onClick={() => updateSettings({ useSalaryPeriod: !data.settings.useSalaryPeriod })}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                data.settings.useSalaryPeriod
                  ? 'bg-cyan-400 border-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.4)]'
                  : 'bg-[#192844] border-slate-400/25'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full transition-transform duration-200 shadow-sm ${
                  data.settings.useSalaryPeriod
                    ? 'translate-x-6 bg-[#061220]'
                    : 'translate-x-1 bg-slate-300'
                }`}
              />
            </button>
          </div>
          <MenuRow
            icon="calendar_month"
            title={getText(lang, 'salaryDayPick')}
            rightText={lang === 'en' ? `Day ${data.settings.salaryDay}` : `${data.settings.salaryDay} ရက်`}
            onClick={() => setSalarySheet(true)}
          />
        </div>
      </section>
      )}

      {/* 6. Data */}
      {showDataGroup && (
      <section>
        <h2 className="text-xs font-semibold text-[#9BB0C9] px-2 mb-2">{getText(lang, 'groupData')}</h2>
        <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 divide-y divide-slate-400/10 overflow-hidden">
          <MenuRow icon="storage" title={getText(lang, 'importExport')} subtitle="CSV / JSON" onClick={() => onOpenSection('importExport')} />
          <MenuRow icon="history" title={getText(lang, 'history')} rightText={`${data.history.length}`} onClick={() => onOpenSection('history')} />
          <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmDemoDeleteOpen(true)}
              className="min-h-[46px] px-3.5 rounded-2xl bg-rose-500/12 border border-rose-400/30 text-rose-200 hover:bg-rose-500/20 transition-colors flex items-center justify-center gap-2 text-xs font-semibold min-w-0"
            >
              <MSym name="delete_sweep" size={18} className="shrink-0" />
              <span className="truncate">{getText(lang, 'deleteDemoData')}</span>
              {demoItemCount > 0 && (
                <span className="tabular-nums text-xs opacity-90 shrink-0">({demoItemCount})</span>
              )}
            </button>
            <button
              type="button"
              disabled={demoItemCount > 0}
              onClick={loadDemoData}
              className="min-h-[46px] px-3.5 rounded-2xl bg-cyan-400/12 border border-cyan-400/30 text-cyan-200 hover:bg-cyan-400/20 transition-colors flex items-center justify-center gap-2 text-xs font-semibold min-w-0 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <MSym name={demoItemCount > 0 ? 'check_circle' : 'playlist_add'} size={18} className="shrink-0" />
              <span className="truncate">
                {demoItemCount > 0
                  ? lang === 'en' ? 'Demo already loaded' : 'နမူနာဒေတာ ထည့်သွင်းပြီးသား'
                  : getText(lang, 'loadDemoData')}
              </span>
            </button>
          </div>
        </div>
      </section>
      )}

      {/* About card */}
      <div className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 px-4 py-3.5 flex items-center gap-3">
        <div className="m3-tonal-chip h-10 w-10 rounded-2xl flex items-center justify-center shrink-0">
          <MSym name="info" size={22} filled />
        </div>
        <div>
          <div className="text-sm font-medium text-[#E8EFF8]">ငွေစာရင်း Finance</div>
          <div className="text-xs text-[#9BB0C9]">MMK, JPY, THB, USD (ကျပ်) · {currentThemeName} · Supabase finance_web_v1</div>
        </div>
      </div>

      {/* Language Chooser Bottom Sheet (hidden until tapped) */}
      <BottomSheet open={langSheetOpen} onClose={() => setLangSheetOpen(false)} title={getText(lang, 'language')}>
        <div className="space-y-2.5">
          {(
            [
              { id: 'my', title: 'မြန်မာ (Burmese)', desc: 'မူလဘာသာစကား' },
              { id: 'en', title: 'English', desc: 'Switch all UI text to English' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                updateSettings({ language: opt.id });
                setLangSheetOpen(false);
              }}
              className={`w-full min-h-[60px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                lang === opt.id ? 'bg-cyan-400/12 border-cyan-400/50' : 'bg-[#16243D] border-slate-400/12 hover:bg-[#1D2E4D]'
              }`}
            >
              <div>
                <div className="text-sm font-semibold text-[#E8EFF8]">{opt.title}</div>
                <div className="text-xs text-[#9BB0C9]">{opt.desc}</div>
              </div>
              {lang === opt.id && <MSym name="check" size={20} className="text-cyan-300 shrink-0" />}
            </button>
          ))}
        </div>
      </BottomSheet>

      {/* Theme Chooser Bottom Sheet (hidden until tapped) */}
      <ThemePickerSheet
        open={themeSheetOpen}
        onClose={() => setThemeSheetOpen(false)}
        currentThemeId={currentThemeId}
        lang={lang}
        onSelectTheme={(id) => updateSettings({ themeId: id })}
      />

      {/* PWA App Icon Chooser Bottom Sheet */}
      <AppIconPickerSheet
        open={iconSheetOpen}
        onClose={() => setIconSheetOpen(false)}
      />

      {/* AI Model Router Bottom Sheet (Auto default + manual override + Refresh Models) */}
      <BottomSheet
        open={aiModelSheetOpen}
        onClose={() => setAiModelSheetOpen(false)}
        title={lang === 'en' ? 'AI Model Routing' : 'AI Model ရွေးချယ်မှု'}
      >
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => updateAiPref({ mode: 'auto', manualModel: aiModelPref.manualModel })}
            className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
              aiModelPref.mode === 'auto'
                ? 'bg-cyan-400/12 border-cyan-400/50'
                : 'bg-[#16243D] border-slate-400/12 hover:bg-[#1D2E4D]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-[#E8EFF8]">
                {lang === 'en' ? 'Auto (Recommended)' : 'Auto (အလိုအလျောက်)'}
              </div>
              {aiModelPref.mode === 'auto' && <MSym name="check" size={20} className="text-cyan-300 shrink-0" />}
            </div>
            <div className="mt-1.5 space-y-1 text-xs text-[#9BB0C9] leading-relaxed">
              <div>• Fast ({FAST_MODEL}): {lang === 'en' ? 'Receipt scan, quick checks' : 'ပြေစာစကန်၊ အမြန်မေးခွန်း'}</div>
              <div>• Balanced ({BALANCED_MODEL}): {lang === 'en' ? 'Normal Nova chat & advice' : 'Nova စကားပြော၊ နေ့စဉ်အကြံပြု'}</div>
              <div>• Deep: {lang === 'en' ? 'Multi-month analysis (falls back automatically)' : 'လအလိုက် သုံးသပ်ချက် (မရလျှင် အလိုအလျောက် ဆင်း)'}</div>
            </div>
          </button>

          <div
            className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
              aiModelPref.mode === 'manual'
                ? 'bg-cyan-400/12 border-cyan-400/50'
                : 'bg-[#16243D] border-slate-400/12'
            }`}
          >
            <button
              type="button"
              onClick={() => updateAiPref({ mode: 'manual', manualModel: aiModelPref.manualModel })}
              className="w-full flex items-center justify-between gap-2 text-left"
            >
              <div>
                <div className="text-sm font-semibold text-[#E8EFF8]">
                  {lang === 'en' ? 'Manual Override' : 'ကိုယ်တိုင် ရွေးချယ်ရန် (Manual)'}
                </div>
                <div className="text-xs text-[#9BB0C9]">
                  {lang === 'en'
                    ? 'Still falls back safely if unavailable or timed out.'
                    : 'အသုံးမပြုနိုင်ပါက အမြန်ဆုံး Model သို့ အလိုအလျောက် ပြောင်းပေးပါမည်။'}
                </div>
              </div>
              {aiModelPref.mode === 'manual' && <MSym name="check" size={20} className="text-cyan-300 shrink-0" />}
            </button>

            <select
              value={aiModelPref.manualModel}
              onChange={(e) => updateAiPref({ mode: 'manual', manualModel: e.target.value })}
              aria-label={lang === 'en' ? 'Select AI model' : 'AI Model ရွေးချယ်ပါ'}
              className="w-full min-h-[42px] rounded-xl bg-[#0F1A2E] border border-slate-400/20 px-3 text-xs text-[#E8EFF8] focus:outline-none focus:border-cyan-400"
            >
              {availableAiModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {getTierLabel(m.tier)} · {m.id}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-[#8BA2BE] truncate">
              {cachedModelsInfo?.fetchedAt
                ? `${lang === 'en' ? 'Cached:' : 'သိမ်းဆည်းချိန်:'} ${new Date(cachedModelsInfo.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : lang === 'en'
                ? 'Using built-in active models'
                : 'မူလ အသင့်သုံး Model စာရင်း'}
            </span>
            <button
              type="button"
              disabled={modelsRefreshing}
              onClick={handleRefreshAiModels}
              className="min-h-[34px] px-3 rounded-xl bg-[#16243D] border border-cyan-400/25 text-cyan-200 text-xs font-medium flex items-center gap-1.5 hover:bg-[#1D2E4D] disabled:opacity-50 shrink-0"
            >
              <MSym name="refresh" size={15} className={modelsRefreshing ? 'animate-spin' : ''} />
              {lang === 'en' ? 'Refresh Models' : 'Refresh Models'}
            </button>
          </div>

          {modelsFeedback && (
            <div className="rounded-xl bg-[#0B1426] border border-slate-400/15 px-3 py-2 text-xs text-[#CBD5E1]">
              {modelsFeedback}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Salary Day Picker Sheet */}
      <BottomSheet open={salarySheet} onClose={() => setSalarySheet(false)} title={getText(lang, 'salaryDayPick')}>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
            <button
              key={day}
              type="button"
              onClick={() => {
                updateSettings({ salaryDay: day, useSalaryPeriod: true });
                setSalarySheet(false);
              }}
              className={`h-11 rounded-xl text-xs font-semibold border tabular-nums ${
                data.settings.salaryDay === day ? 'bg-cyan-400 text-[#061220] border-cyan-400' : 'bg-[#16243D] text-[#CBD5E1] border-slate-400/12'
              }`}
            >
              {day}
            </button>
          ))}
        </div>
      </BottomSheet>

      {/* PIN Sheet */}
      <BottomSheet open={Boolean(pinSheet)} onClose={() => setPinSheet(null)} title={pinSheet === 'disable' ? getText(lang, 'pinDisable') : pinSheet === 'change' ? getText(lang, 'pinChange') : getText(lang, 'pinEnable')}>
        <form onSubmit={handlePinSubmit} className="space-y-3.5">
          {(pinSheet === 'change' || pinSheet === 'disable') && (
            <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
              <label className="text-xs text-[#B4C6DC]">{lang === 'en' ? 'Current PIN' : 'လက်ရှိ PIN'}</label>
              <input type="password" inputMode="numeric" maxLength={6} value={currentPin} onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))} className="w-full bg-transparent text-lg font-bold tracking-widest text-[#E8EFF8] mt-1 focus:outline-none" />
            </div>
          )}
          {pinSheet !== 'disable' && (
            <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
              <label className="text-xs text-[#B4C6DC]">{lang === 'en' ? 'New PIN (4–6 digits)' : 'PIN အသစ် (ဂဏန်း ၄ မှ ၆ လုံး)'}</label>
              <input type="password" inputMode="numeric" maxLength={6} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} className="w-full bg-transparent text-lg font-bold tracking-widest text-[#E8EFF8] mt-1 focus:outline-none" />
            </div>
          )}
          {pinErr && <p className="text-xs text-rose-300">{pinErr}</p>}
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold">{getText(lang, 'confirm')}</button>
        </form>
      </BottomSheet>

      {/* Supabase Auth Sheet */}
      <BottomSheet open={Boolean(authSheet)} onClose={() => setAuthSheet(null)} title={authSheet === 'register' ? getText(lang, 'syncSignup') : getText(lang, 'syncLogin')}>
        <form onSubmit={handleAuthSubmit} className="space-y-3">
          {authSheet === 'register' && (
            <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
              <label className="text-xs text-[#B4C6DC]">{lang === 'en' ? 'Display Name' : 'အမည်'}</label>
              <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
            </div>
          )}
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-xs text-[#B4C6DC]">{lang === 'en' ? 'Email *' : 'အီးမေးလ် *'}</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </div>
          <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
            <label className="text-xs text-[#B4C6DC]">{lang === 'en' ? 'Password (min 6 chars) *' : 'စကားဝှက် (အနည်းဆုံး ၆ လုံး) *'}</label>
            <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
          </div>
          {authErr && <p className="text-xs text-rose-300">{authErr}</p>}
          {authMsg && <p className="text-xs text-emerald-300">{authMsg}</p>}
          <button type="submit" disabled={authLoading} className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold disabled:opacity-50">
            {authLoading ? (lang === 'en' ? 'Connecting...' : 'ချိတ်ဆက်နေသည်...') : authSheet === 'register' ? getText(lang, 'syncSignup') : getText(lang, 'syncLogin')}
          </button>
        </form>
      </BottomSheet>

      <BottomSheet
        open={iosGuideOpen}
        onClose={() => setIosGuideOpen(false)}
        title={getText(lang, 'pwaInstall')}
      >
        <div className="space-y-3 text-sm text-[#CBD5E1] leading-relaxed">
          {isIOS ? (
            <p>
              {lang === 'en' ? (
                <>
                  1. Tap <strong>Share</strong> in Safari.<br />
                  2. Scroll down and select <strong>Add to Home Screen</strong>.
                </>
              ) : (
                <>
                  ၁။ Safari ရှိ <strong>Share</strong> ခလုတ်ကို နှိပ်ပါ။<br />
                  ၂။ အောက်သို့ ဆင်းပြီး <strong>Add to Home Screen</strong> ကို ရွေးပါ။
                </>
              )}
            </p>
          ) : (
            <p>
              {lang === 'en' ? (
                <>
                  1. Open your browser menu (three dots or address bar icon).<br />
                  2. Select <strong>Install app</strong> or <strong>Add to Home Screen</strong>.
                </>
              ) : (
                <>
                  ၁။ Browser Menu (အစက် ၃ စက် သို့မဟုတ် Address Bar အိုင်ကွန်) ကို ဖွင့်ပါ။<br />
                  ၂။ <strong>Install app</strong> သို့မဟုတ် <strong>Add to Home Screen</strong> ကို ရွေးပါ။
                </>
              )}
            </p>
          )}
        </div>
      </BottomSheet>
      <ConfirmDialog
        open={confirmDemoDeleteOpen}
        title={getText(lang, 'deleteDemoConfirmTitle')}
        message={getText(lang, 'deleteDemoConfirmMsg')}
        confirmLabel={getText(lang, 'deleteDemoData')}
        onConfirm={() => {
          deleteDemoData();
          setConfirmDemoDeleteOpen(false);
        }}
        onCancel={() => setConfirmDemoDeleteOpen(false)}
      />
      <ConfirmDialog
        open={confirmCleanPendingOpen}
        title={getText(lang, 'syncCleanConfirmTitle')}
        message={getText(lang, 'syncCleanConfirmMsg')}
        confirmLabel={getText(lang, 'syncCleanPending')}
        onConfirm={() => {
          setConfirmCleanPendingOpen(false);
          cleanStalePendingQueue();
          if (authSession) {
            void syncNow();
          }
        }}
        onCancel={() => setConfirmCleanPendingOpen(false)}
      />
      <HiddenNotesSettingsSheet
        open={hiddenNotesSheetOpen}
        onClose={() => setHiddenNotesSheetOpen(false)}
      />
    </div>
  );
};
