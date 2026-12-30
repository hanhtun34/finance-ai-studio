import React, { useEffect, useRef, useState } from 'react';
import { MainTab, SubSection, Transaction, TransactionType } from './types';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { HomeView } from './components/HomeView';
import { TransactionsView } from './components/TransactionsView';
import { CalendarView } from './components/CalendarView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import {
  WalletsManager,
  CategoriesManager,
  TagsManager,
  HistoryManager,
  ImportExportManager,
} from './components/ManageCoreViews';
import {
  BudgetsManager,
  RecurringManager,
  DebtsManager,
  SavingsManager,
} from './components/ManagePlanningViews';
import { ForecastView } from './components/ForecastView';
import { SecurityOversightView } from './components/SecurityOversightView';
import { TransactionFormSheet, TransactionPreset } from './components/TransactionFormSheet';
import { QuickAddInitial, QuickAddSheet } from './components/QuickAddSheet';
import { TemplateDraft, TemplatesSheet } from './components/TemplatesSheet';
import { BulkAddSheet } from './components/BulkAddSheet';
import { buildDuplicateDraft } from './utils/entryHelpers';
import { ReceiptScanSheet } from './components/ReceiptScanSheet';
import { NovaAssistant } from './components/NovaAssistant';
import { PinLockScreen } from './components/PinLockScreen';
import { ProfileSheet } from './components/ProfileSheet';
import { NotificationsSheet, useAppNotifications } from './components/NotificationsSheet';
import { SyncConflictSheet } from './components/SyncConflictSheet';
import { AvatarDisplay } from './components/AvatarDisplay';
import { Snackbar } from './components/UI';
import { AppUpdateToast } from './components/AppUpdateToast';
import { Bell } from 'lucide-react';
import { MSym } from './components/MSym';
import { getText, StringKey } from './i18n/translations';
import {
  applyAppIconToDocument,
  getStoredAppIconId,
  getStoredBadgeEnabled,
  setStoredAppIconId,
  syncAppBadge,
} from './utils/appIcons';
import { PinNudgeBanner } from './components/PinNudgeBanner';
import {
  dismissPinNudge,
  getPinNudgeDismissedAt,
  hasRealFinanceData,
  shouldShowPinNudge,
} from './utils/pinNudge';
import { getActiveSidebarKey } from './utils/navHelpers';
import { getSupabaseConfigStatus, isValidAuthSession } from './utils/supabaseSync';

const NAV_ITEMS: Array<{ id: MainTab; labelKey: StringKey; icon: string }> = [
  { id: 'home', labelKey: 'navHome', icon: 'home' },
  { id: 'transactions', labelKey: 'navTransactions', icon: 'receipt_long' },
  { id: 'calendar', labelKey: 'navCalendar', icon: 'calendar_month' },
  { id: 'reports', labelKey: 'navReports', icon: 'bar_chart' },
  { id: 'settings', labelKey: 'navSettings', icon: 'settings' },
];

const AppShell: React.FC = () => {
  const { isOnline, data, lang, dueRecurringRules, authSession } = useFinance();
  const notifications = useAppNotifications();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [pinNudgeDismissedAt, setPinNudgeDismissedAt] = useState<number | null>(() =>
    getPinNudgeDismissedAt()
  );

  useEffect(() => {
    const iconId = data.settings.appIconId || getStoredAppIconId();
    const applied = applyAppIconToDocument(iconId);
    setStoredAppIconId(applied.id);
  }, [data.settings.appIconId]);

  useEffect(() => {
    const badgeEnabled =
      typeof data.settings.appBadgeEnabled === 'boolean'
        ? data.settings.appBadgeEnabled
        : getStoredBadgeEnabled();
    void syncAppBadge(Math.max(dueRecurringRules.length, notifications.length), badgeEnabled);
  }, [dueRecurringRules.length, notifications.length, data.settings.appBadgeEnabled]);

  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [subSection, setSubSection] = useState<SubSection>(null);

  // Transaction sheet state
  const [txSheetOpen, setTxSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txPreset, setTxPreset] = useState<TransactionPreset | null>(null);

  // Fast entry sheets state
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddInitial, setQuickAddInitial] = useState<QuickAddInitial | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templateDraft, setTemplateDraft] = useState<TemplateDraft | null>(null);
  const [bulkAddOpen, setBulkAddOpen] = useState(false);

  // Long-press helper for floating action bar buttons (~450ms -> Quick Add)
  const lpTimerRef = useRef<number | null>(null);
  const lpTriggeredRef = useRef(false);
  const lpStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearLp = () => {
    if (lpTimerRef.current !== null) {
      window.clearTimeout(lpTimerRef.current);
      lpTimerRef.current = null;
    }
    lpStartRef.current = null;
  };

  const makeBarPressProps = (txType: TransactionType) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      lpTriggeredRef.current = false;
      lpStartRef.current = { x: e.clientX, y: e.clientY };
      clearLp();
      lpTimerRef.current = window.setTimeout(() => {
        lpTriggeredRef.current = true;
        setQuickAddInitial({ type: txType });
        setQuickAddOpen(true);
      }, 450);
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (!lpStartRef.current) return;
      if (
        Math.abs(e.clientX - lpStartRef.current.x) > 10 ||
        Math.abs(e.clientY - lpStartRef.current.y) > 10
      ) {
        clearLp();
      }
    },
    onPointerUp: clearLp,
    onPointerCancel: clearLp,
    onPointerLeave: clearLp,
    onClick: () => {
      if (lpTriggeredRef.current) {
        lpTriggeredRef.current = false;
        return;
      }
      openNewTx({ type: txType });
    },
  });

  // Receipt scan sheet state
  const [receiptOpen, setReceiptOpen] = useState(false);

  // Profile sheet state
  const [profileOpen, setProfileOpen] = useState(false);
  const profileLabel =
    data.settings.profileName?.trim() ||
    data.settings.syncAccountName?.trim() ||
    (lang === 'en' ? 'Personal Account' : 'ကိုယ်ပိုင် အကောင့်');

  const handleNavigate = (tab: MainTab, section?: SubSection) => {
    setActiveTab(tab);
    setSubSection(section ?? null);
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const activeSidebarKey = getActiveSidebarKey(activeTab, subSection);
  const showPinNudge = shouldShowPinNudge({
    pinEnabled: Boolean(data.settings.pinEnabled),
    pinHash: data.settings.pinHash,
    hasRealData: hasRealFinanceData(data),
    syncConfigured: getSupabaseConfigStatus().configured,
    syncAuthenticated: isValidAuthSession(authSession),
    lastSyncedAt: data.settings.lastSyncedAt,
    dismissedAtMs: pinNudgeDismissedAt,
  });

  const handleDismissPinNudge = () => {
    const savedAt = dismissPinNudge();
    setPinNudgeDismissedAt(savedAt);
  };

  const openNewTx = (preset?: TransactionPreset) => {
    setEditingTx(null);
    setTxPreset(preset ?? null);
    setTxSheetOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setTxPreset(null);
    setTxSheetOpen(true);
  };

  const openDuplicateTx = (tx: Transaction) => {
    openNewTx(buildDuplicateDraft(tx));
  };

  const openQuickAdd = (initial?: QuickAddInitial) => {
    setQuickAddInitial(initial ?? null);
    setQuickAddOpen(true);
  };

  const openTemplates = (draft?: TemplateDraft | null) => {
    setTemplateDraft(draft ?? null);
    setTemplatesOpen(true);
  };

  const renderMainContent = () => {
    if (subSection) {
      const goBack = () => setSubSection(null);
      switch (subSection) {
        case 'wallets':
          return <WalletsManager onBack={goBack} />;
        case 'categories':
          return <CategoriesManager onBack={goBack} />;
        case 'tags':
          return <TagsManager onBack={goBack} />;
        case 'history':
          return <HistoryManager onBack={goBack} />;
        case 'importExport':
          return <ImportExportManager onBack={goBack} />;
        case 'budgets':
          return <BudgetsManager onBack={goBack} />;
        case 'recurring':
          return <RecurringManager onBack={goBack} />;
        case 'debts':
          return <DebtsManager onBack={goBack} />;
        case 'savings':
          return <SavingsManager onBack={goBack} />;
        case 'forecast':
          return <ForecastView onBack={goBack} />;
        case 'oversight':
          return <SecurityOversightView onBack={goBack} />;
        default:
          break;
      }
    }

    switch (activeTab) {
      case 'home':
        return (
          <HomeView
            onEditTx={openEditTx}
            onDuplicateTx={openDuplicateTx}
            onNavigate={handleNavigate}
            onOpenReceiptScan={() => setReceiptOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
            onOpenQuickAdd={openQuickAdd}
            onOpenBulkAdd={() => setBulkAddOpen(true)}
            onOpenTemplates={() => openTemplates(null)}
          />
        );
      case 'transactions':
        return (
          <TransactionsView
            onEditTx={openEditTx}
            onDuplicateTx={openDuplicateTx}
            onAddNew={() => openNewTx()}
            onOpenQuickAdd={() => openQuickAdd()}
            onOpenBulkAdd={() => setBulkAddOpen(true)}
          />
        );
      case 'calendar':
        return (
          <CalendarView
            onEditTx={openEditTx}
            onAddTxForDate={(date) => openNewTx({ date })}
          />
        );
      case 'reports':
        return <ReportsView onOpenForecast={() => handleNavigate('reports', 'forecast')} />;
      case 'settings':
        return (
          <SettingsView
            onOpenSection={(section) => setSubSection(section)}
            onOpenReceiptScan={() => setReceiptOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#08101E] text-[#E8EFF8] flex flex-col lg:flex-row overflow-x-clip">
      {/* Desktop Sidebar Rail (fixed to viewport so it never scrolls off) */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-[272px] lg:h-[100dvh] lg:z-30 bg-[#0B1526] border-r border-slate-400/14 px-4 py-5">
        <div className="px-1 mb-5 shrink-0">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="text-lg font-extrabold tracking-tight text-[#F1F5F9] whitespace-nowrap truncate">
              {getText(lang, 'appName')}
            </div>
            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label={lang === 'en' ? 'Notifications' : 'အသိပေးချက်များ'}
              className="relative h-10 w-10 rounded-xl bg-[#0F1A2E] border border-slate-400/15 hover:border-cyan-400/45 flex items-center justify-center text-[#E8EFF8] shrink-0 transition-colors"
            >
              <Bell size={20} />
              {notifications.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 rounded-full bg-rose-500 text-white text-xs font-bold flex items-center justify-center leading-none tabular-nums">
                  {notifications.length > 9 ? '9+' : notifications.length}
                </span>
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="mt-3 w-full p-2.5 rounded-2xl bg-[#0F1A2E] border border-slate-400/14 hover:border-cyan-400/45 flex items-center gap-2.5 text-left transition-colors"
          >
            <AvatarDisplay
              avatarType={data.settings.avatarType}
              avatarIcon={data.settings.avatarIcon}
              avatarAnimatedId={data.settings.avatarAnimatedId}
              avatarPhotoDataUrl={data.settings.avatarPhotoDataUrl}
              avatarColor={data.settings.avatarColor}
              size={38}
              roundedClass="rounded-xl"
            />
            <div className="min-w-0 flex-1 pr-0.5">
              <div className="text-[13px] font-semibold text-[#F1F5F9] leading-snug truncate">
                {profileLabel}
              </div>
              <div className="text-xs text-cyan-300 leading-snug mt-0.5 whitespace-nowrap">
                {lang === 'en' ? 'Change Photo' : 'ပရိုဖိုင်ပုံ ပြောင်းရန်'}
              </div>
            </div>
            <MSym name="chevron_right" size={16} className="text-cyan-300/80 shrink-0" />
          </button>
        </div>

        <nav className="space-y-1 flex-1 overflow-y-auto min-h-0 pr-0.5">
          {NAV_ITEMS.map((item) => {
            const active = activeSidebarKey === `tab:${item.id}`;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleNavigate(item.id)}
                className={`m3-rail-item m3-state-layer w-full min-h-[48px] px-4 flex items-center gap-3 text-sm whitespace-nowrap ${
                  active ? 'm3-rail-item-active font-semibold' : 'font-medium text-[#D1DEEE] bg-transparent'
                }`}
              >
                <MSym name={item.icon} size={22} filled={active} />
                {getText(lang, item.labelKey)}
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-slate-400/12 space-y-1">
            {(
              [
                ['budgets', 'budgets'],
                ['recurring', 'recurring'],
                ['debts', 'debts'],
                ['savings', 'savingsGoals'],
              ] as Array<[Exclude<SubSection, null>, StringKey]>
            ).map(([sec, key]) => {
              const active = activeSidebarKey === `sub:${sec}`;
              return (
                <button
                  key={sec}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleNavigate('settings', sec)}
                  className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl text-left text-[13px] leading-relaxed transition-colors whitespace-normal break-words ${
                    active
                      ? 'bg-cyan-400/16 text-cyan-200 font-semibold'
                      : 'text-[#C2D2E6] font-medium bg-transparent hover:text-[#F1F5F9] hover:bg-[#15233E]/80'
                  }`}
                >
                  {getText(lang, key)}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="pt-4 mt-3 border-t border-slate-400/12 shrink-0">
          <button
            type="button"
            onClick={() => openNewTx()}
            className="m3-state-layer w-full min-h-[46px] rounded-full bg-cyan-400 text-[#061220] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-cyan-300"
          >
            <MSym name="add" size={22} /> {getText(lang, 'addRecord')}
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[272px]">
        {/* Compact Mobile Top Header */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-[#080E1A]/90 backdrop-blur-md border-b border-[rgba(148,163,184,0.16)] flex items-center justify-between gap-2">
          <span className="text-base font-extrabold text-[#F1F5F9] tracking-tight whitespace-nowrap truncate">
            {getText(lang, 'appName')}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="flex items-center gap-1 text-xs font-medium text-amber-300 whitespace-nowrap shrink-0">
                <MSym name="wifi_off" size={14} /> {getText(lang, 'offline')}
                {data.syncQueue.length > 0 ? ` (${data.syncQueue.length})` : ''}
              </span>
            )}
            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label={lang === 'en' ? 'Notifications' : 'အသိပေးချက်များ'}
              className="relative h-11 w-11 rounded-xl bg-[#101C32] border border-[rgba(148,163,184,0.16)] flex items-center justify-center text-[#E8EFF8] shrink-0 active:scale-95 transition-transform"
            >
              <Bell size={20} />
              {notifications.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 rounded-full bg-rose-500 text-white text-xs font-bold flex items-center justify-center leading-none tabular-nums">
                  {notifications.length > 9 ? '9+' : notifications.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              aria-label={getText(lang, 'profileTitle')}
              className="rounded-xl active:scale-95 transition-transform"
            >
              <AvatarDisplay
                avatarType={data.settings.avatarType}
                avatarIcon={data.settings.avatarIcon}
                avatarAnimatedId={data.settings.avatarAnimatedId}
                avatarPhotoDataUrl={data.settings.avatarPhotoDataUrl}
                avatarColor={data.settings.avatarColor}
                size={34}
                roundedClass="rounded-xl"
              />
            </button>
          </div>
        </header>

        {/* Desktop offline banner if offline */}
        {!isOnline && (
          <div className="hidden lg:flex items-center gap-2 px-6 py-2 bg-amber-500/12 border-b border-amber-400/25 text-xs text-amber-200">
            <MSym name="wifi_off" size={15} />
            {lang === 'en'
              ? `Offline mode · ${data.syncQueue.length} changes queued for sync.`
              : `အော့ဖ်လိုင်း မုဒ် · ပြောင်းလဲမှု ${data.syncQueue.length} ခု Sync လုပ်ရန် စောင့်ဆိုင်းနေပါသည်။`}
          </div>
        )}

        {/* Content Viewport */}
        <main className="app-main-content flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-56 lg:pb-36 min-w-0">
          {showPinNudge && (
            <PinNudgeBanner
              onOpenPinSettings={() => handleNavigate('settings')}
              onDismiss={handleDismissPinNudge}
            />
          )}
          {renderMainContent()}
        </main>
      </div>

      {/* Desktop Always-Visible Quick Action Bar (Income / Expense / Transfer) */}
      <div
        data-quick-action-bar="desktop"
        className="desktop-action-scrim hidden lg:flex fixed bottom-0 left-[272px] right-0 justify-center z-40 pointer-events-none px-4 pt-6 pb-5"
      >
        <div
          className="pointer-events-auto flex items-center gap-2 p-1.5 rounded-full bg-[#0C1729]/95 backdrop-blur-xl border border-slate-400/20 shadow-xl shadow-black/45"
          role="group"
          aria-label={getText(lang, 'addRecord')}
        >
          <button
            type="button"
            {...makeBarPressProps('income')}
            title={lang === 'en' ? 'Tap: full form · Hold: Quick Add' : 'နှိပ်: အပြည့်အစုံ · ဖိထား: အမြန်ထည့်'}
            className="m3-state-layer min-h-[44px] px-4 rounded-full bg-emerald-500/18 text-emerald-300 hover:bg-emerald-500/26 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap select-none"
          >
            <MSym name="add" size={18} />
            {getText(lang, 'quickIncome')}
          </button>
          <button
            type="button"
            {...makeBarPressProps('expense')}
            title={lang === 'en' ? 'Tap: full form · Hold: Quick Add' : 'နှိပ်: အပြည့်အစုံ · ဖိထား: အမြန်ထည့်'}
            className="m3-state-layer min-h-[44px] px-4 rounded-full bg-rose-500/18 text-rose-300 hover:bg-rose-500/26 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap select-none"
          >
            <MSym name="remove" size={18} />
            {getText(lang, 'quickExpense')}
          </button>
          <button
            type="button"
            {...makeBarPressProps('transfer')}
            title={lang === 'en' ? 'Tap: full form · Hold: Quick Add' : 'နှိပ်: အပြည့်အစုံ · ဖိထား: အမြန်ထည့်'}
            className="m3-state-layer min-h-[44px] px-4 rounded-full bg-cyan-400/18 text-cyan-200 hover:bg-cyan-400/26 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap select-none"
          >
            <MSym name="swap_horiz" size={18} />
            {getText(lang, 'quickTransfer')}
          </button>
        </div>
      </div>

      {/* Floating Nova AI Assistant */}
      <NovaAssistant
        onNavigate={handleNavigate}
        onAddPreset={(preset) => openNewTx(preset)}
        onOpenReceiptScan={() => setReceiptOpen(true)}
      />

      {/* Mobile Always-Visible 3-Button Quick Action Bar (fixed directly ABOVE bottom nav) */}
      <div
        data-quick-action-bar="mobile"
        className="lg:hidden fixed inset-x-0 z-[45] bg-[#0B1526]/95 backdrop-blur-md border-t border-slate-400/15 px-2.5 py-1.5 flex items-center shadow-[0_-4px_16px_rgba(0,0,0,0.35)]"
        role="group"
        aria-label={getText(lang, 'addRecord')}
      >
        <div className="grid grid-cols-3 gap-1.5 w-full">
          <button
            type="button"
            {...makeBarPressProps('income')}
            className="m3-state-layer min-h-[44px] px-1.5 rounded-full bg-emerald-500/18 text-emerald-300 flex items-center justify-center gap-1 text-[12px] font-semibold min-w-0 whitespace-nowrap select-none"
          >
            <MSym name="add" size={18} />
            <span className="leading-tight">{getText(lang, 'quickIncome')}</span>
          </button>
          <button
            type="button"
            {...makeBarPressProps('expense')}
            className="m3-state-layer min-h-[44px] px-1.5 rounded-full bg-rose-500/18 text-rose-300 flex items-center justify-center gap-1 text-[12px] font-semibold min-w-0 whitespace-nowrap select-none"
          >
            <MSym name="remove" size={18} />
            <span className="leading-tight">{getText(lang, 'quickExpense')}</span>
          </button>
          <button
            type="button"
            {...makeBarPressProps('transfer')}
            className="m3-state-layer min-h-[44px] px-1.5 rounded-full bg-cyan-400/18 text-cyan-200 flex items-center justify-center gap-1 text-[12px] font-semibold min-w-0 whitespace-nowrap select-none"
          >
            <MSym name="swap_horiz" size={18} />
            <span className="leading-tight">{getText(lang, 'quickTransfer')}</span>
          </button>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        data-bottom-nav="true"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B1526]/95 backdrop-blur-md border-t border-slate-400/12 py-1 grid grid-cols-5 items-stretch"
        aria-label="Main navigation"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeSidebarKey === `tab:${item.id}`;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => handleNavigate(item.id)}
              className="m3-state-layer min-h-[60px] px-0.5 py-1 flex flex-col items-center justify-center gap-1 min-w-0"
              style={{
                color: active ? 'var(--m3-on-secondary-container)' : 'var(--m3-on-surface-variant)',
              }}
            >
              <div className={`m3-nav-pill ${active ? 'm3-nav-pill-active' : ''}`}>
                <MSym name={item.icon} size={24} filled={active} />
              </div>
              <span
                className={`text-xs leading-[1.2] text-center whitespace-normal break-words max-w-full ${
                  active ? 'font-semibold' : 'font-medium'
                }`}
              >
                {getText(lang, item.labelKey)}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Sheets & Global Overlays */}
      <TransactionFormSheet
        open={txSheetOpen}
        onClose={() => setTxSheetOpen(false)}
        editingTx={editingTx}
        preset={txPreset}
        onOpenReceiptScan={() => setReceiptOpen(true)}
        onDuplicatePrefill={(draft) => {
          window.setTimeout(() => openNewTx(draft), 0);
        }}
        onSaveAsTemplate={(draft) => {
          window.setTimeout(() => openTemplates(draft), 0);
        }}
      />
      <QuickAddSheet
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        initial={quickAddInitial}
        onOpenTemplates={() => openTemplates(null)}
        onOpenBulkAdd={() => setBulkAddOpen(true)}
      />
      <TemplatesSheet
        open={templatesOpen}
        onClose={() => {
          setTemplatesOpen(false);
          setTemplateDraft(null);
        }}
        initialDraft={templateDraft}
        onApplyTemplate={(tpl) => {
          window.setTimeout(() => openQuickAdd({ template: tpl }), 0);
        }}
      />
      <BulkAddSheet open={bulkAddOpen} onClose={() => setBulkAddOpen(false)} />
      <ReceiptScanSheet open={receiptOpen} onClose={() => setReceiptOpen(false)} />
      <ProfileSheet open={profileOpen} onClose={() => setProfileOpen(false)} />
      <NotificationsSheet
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        items={notifications}
        onNavigate={handleNavigate}
      />
      <SyncConflictSheet />
      <AppUpdateToast />
      <Snackbar />
      <PinLockScreen />
    </div>
  );
};

export default function App() {
  return (
    <FinanceProvider>
      <AppShell />
    </FinanceProvider>
  );
}
