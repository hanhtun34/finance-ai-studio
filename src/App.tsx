import React, { useState } from 'react';
import { MainTab, SubSection, Transaction } from './types';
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
import { ReceiptScanSheet } from './components/ReceiptScanSheet';
import { NovaAssistant } from './components/NovaAssistant';
import { PinLockScreen } from './components/PinLockScreen';
import { ProfileSheet } from './components/ProfileSheet';
import { SyncConflictSheet } from './components/SyncConflictSheet';
import { AvatarDisplay } from './components/AvatarDisplay';
import { Snackbar } from './components/UI';
import { AppUpdateToast } from './components/AppUpdateToast';
import { MSym } from './components/MSym';
import { getText, StringKey } from './i18n/translations';

const NAV_ITEMS: Array<{ id: MainTab; labelKey: StringKey; icon: string }> = [
  { id: 'home', labelKey: 'navHome', icon: 'home' },
  { id: 'transactions', labelKey: 'navTransactions', icon: 'receipt_long' },
  { id: 'calendar', labelKey: 'navCalendar', icon: 'calendar_month' },
  { id: 'reports', labelKey: 'navReports', icon: 'bar_chart' },
  { id: 'settings', labelKey: 'navSettings', icon: 'settings' },
];

const AppShell: React.FC = () => {
  const { isOnline, data, lang } = useFinance();

  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [subSection, setSubSection] = useState<SubSection>(null);

  // Transaction sheet state
  const [txSheetOpen, setTxSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txPreset, setTxPreset] = useState<TransactionPreset | null>(null);

  // Receipt scan sheet state
  const [receiptOpen, setReceiptOpen] = useState(false);

  // Profile sheet state
  const [profileOpen, setProfileOpen] = useState(false);
  const profileLabel = data.settings.profileName?.trim() || data.settings.syncAccountName?.trim() || getText(lang, 'appSubtitle');

  const handleNavigate = (tab: MainTab, section?: SubSection) => {
    setActiveTab(tab);
    setSubSection(section ?? null);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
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
            onNavigate={handleNavigate}
            onOpenReceiptScan={() => setReceiptOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
          />
        );
      case 'transactions':
        return <TransactionsView onEditTx={openEditTx} onAddNew={() => openNewTx()} />;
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
    <div className="min-h-screen bg-[#08101E] text-[#E8EFF8] flex flex-col lg:flex-row overflow-x-hidden">
      {/* Desktop Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-[#0B1526] border-r border-slate-400/12 px-4 py-6">
        <div className="px-2 mb-6">
          <div className="text-lg font-extrabold tracking-tight text-[#F1F5F9] whitespace-nowrap px-1">
            {getText(lang, 'appName')}
          </div>
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="mt-3 w-full p-2 rounded-2xl bg-[#0F1A2E] border border-slate-400/12 hover:border-cyan-400/40 flex items-center gap-2.5 text-left transition-colors"
          >
            <AvatarDisplay
              avatarType={data.settings.avatarType}
              avatarIcon={data.settings.avatarIcon}
              avatarAnimatedId={data.settings.avatarAnimatedId}
              avatarPhotoDataUrl={data.settings.avatarPhotoDataUrl}
              avatarColor={data.settings.avatarColor}
              size={36}
              roundedClass="rounded-xl"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#E8EFF8] truncate">{profileLabel}</div>
              <div className="text-[10px] text-cyan-300/90 truncate">{getText(lang, 'profileTitle')}</div>
            </div>
          </button>
        </div>

        <nav className="space-y-1.5 flex-1">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id && !subSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full min-h-[46px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-cyan-400/15 text-cyan-200 border border-cyan-400/30'
                    : 'text-[#9BB0C9] hover:text-[#E8EFF8] hover:bg-[#13223D] border border-transparent'
                }`}
              >
                <MSym name={item.icon} size={20} filled={active} />
                {getText(lang, item.labelKey)}
              </button>
            );
          })}

          <div className="pt-5 mt-5 border-t border-slate-400/10 space-y-1">
            {(
              [
                ['budgets', 'budgets'],
                ['recurring', 'recurring'],
                ['debts', 'debts'],
                ['savings', 'savingsGoals'],
                ['history', 'history'],
                ['oversight', 'securityOversight'],
              ] as Array<[Exclude<SubSection, null>, StringKey]>
            ).map(([sec, key]) => (
              <button
                key={sec}
                type="button"
                onClick={() => handleNavigate('settings', sec)}
                className={`w-full min-h-[38px] px-3.5 rounded-xl text-left text-xs font-medium transition-colors truncate ${
                  subSection === sec ? 'bg-cyan-400/12 text-cyan-200' : 'text-[#9BB0C9] hover:text-[#E8EFF8] hover:bg-[#13223D]/70'
                }`}
              >
                {getText(lang, key)}
              </button>
            ))}
          </div>
        </nav>

        <div className="space-y-2 pt-4 border-t border-slate-400/10">
          <button
            type="button"
            onClick={() => setReceiptOpen(true)}
            className="w-full min-h-[42px] rounded-2xl bg-[#14233C] border border-slate-400/15 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[#1B2F52]"
          >
            <MSym name="document_scanner" size={18} /> {getText(lang, 'receiptScan')}
          </button>
          <button
            type="button"
            onClick={() => openNewTx()}
            className="w-full min-h-[44px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold flex items-center justify-center gap-2 hover:bg-cyan-300"
          >
            <MSym name="add" size={20} /> {getText(lang, 'addRecord')}
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Mobile Top Header */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-[#08101E]/90 backdrop-blur-md border-b border-slate-400/10 flex items-center justify-between gap-2">
          <span className="text-base font-extrabold text-[#F1F5F9] tracking-tight whitespace-nowrap truncate">
            {getText(lang, 'appName')}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="flex items-center gap-1 text-[11px] font-medium text-amber-300 whitespace-nowrap shrink-0">
                <MSym name="wifi_off" size={14} /> {getText(lang, 'offline')}
                {data.syncQueue.length > 0 ? ` (${data.syncQueue.length})` : ''}
              </span>
            )}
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
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-44 lg:pb-24 min-w-0">
          {renderMainContent()}
        </main>
      </div>

      {/* Desktop Always-Visible Quick Action Bar (Income / Expense / Transfer) */}
      <div className="hidden lg:flex fixed bottom-5 left-64 right-0 justify-center z-30 pointer-events-none px-4">
        <div
          className="pointer-events-auto flex items-center gap-2 p-1.5 rounded-2xl bg-[#0C1729]/95 backdrop-blur-md border border-slate-400/20 shadow-2xl shadow-black/50"
          role="group"
          aria-label={getText(lang, 'addRecord')}
        >
          <button
            type="button"
            onClick={() => openNewTx({ type: 'income' })}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 hover:bg-emerald-500/25 active:scale-95 transition-all flex items-center gap-1.5 text-xs font-bold whitespace-nowrap"
          >
            <MSym name="add" size={17} />
            {getText(lang, 'quickIncome')}
          </button>
          <button
            type="button"
            onClick={() => openNewTx({ type: 'expense' })}
            className="min-h-[42px] px-4 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200 hover:bg-rose-500/25 active:scale-95 transition-all flex items-center gap-1.5 text-xs font-bold whitespace-nowrap"
          >
            <MSym name="remove" size={17} />
            {getText(lang, 'quickExpense')}
          </button>
          <button
            type="button"
            onClick={() => openNewTx({ type: 'transfer' })}
            className="min-h-[42px] px-4 rounded-xl bg-cyan-400/15 border border-cyan-400/35 text-cyan-200 hover:bg-cyan-400/25 active:scale-95 transition-all flex items-center gap-1.5 text-xs font-bold whitespace-nowrap"
          >
            <MSym name="swap_horiz" size={17} />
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

      {/* Mobile Always-Visible Dock: Quick Action Bar (Income / Expense / Transfer) + Bottom Navigation */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B1526]/95 backdrop-blur-md border-t border-slate-400/15 pb-safe">
        <div
          className="grid grid-cols-3 gap-1.5 px-2.5 pt-2 pb-1.5 border-b border-slate-400/10"
          role="group"
          aria-label={getText(lang, 'addRecord')}
        >
          <button
            type="button"
            onClick={() => openNewTx({ type: 'income' })}
            className="min-h-[40px] px-2 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 active:scale-95 transition-all flex items-center justify-center gap-1 text-[12px] font-bold min-w-0"
          >
            <MSym name="add" size={16} />
            <span className="truncate">{getText(lang, 'quickIncome')}</span>
          </button>
          <button
            type="button"
            onClick={() => openNewTx({ type: 'expense' })}
            className="min-h-[40px] px-2 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200 active:scale-95 transition-all flex items-center justify-center gap-1 text-[12px] font-bold min-w-0"
          >
            <MSym name="remove" size={16} />
            <span className="truncate">{getText(lang, 'quickExpense')}</span>
          </button>
          <button
            type="button"
            onClick={() => openNewTx({ type: 'transfer' })}
            className="min-h-[40px] px-2 rounded-xl bg-cyan-400/15 border border-cyan-400/35 text-cyan-200 active:scale-95 transition-all flex items-center justify-center gap-1 text-[12px] font-bold min-w-0"
          >
            <MSym name="swap_horiz" size={16} />
            <span className="truncate">{getText(lang, 'quickTransfer')}</span>
          </button>
        </div>

        <nav
          className="min-h-[64px] py-1 grid grid-cols-5 items-stretch"
          aria-label="Main navigation"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id && !subSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`min-h-[56px] px-0.5 py-1 flex flex-col items-center justify-center gap-0.5 transition-colors min-w-0 ${
                  active ? 'text-cyan-300' : 'text-[#8FA5C1] hover:text-[#E8EFF8]'
                }`}
              >
                <div
                  className={`px-2.5 py-0.5 rounded-full transition-colors flex items-center justify-center ${
                    active ? 'bg-cyan-400/18' : 'bg-transparent'
                  }`}
                >
                  <MSym name={item.icon} size={20} filled={active} />
                </div>
                <span className="text-[9.5px] leading-[1.15] font-medium text-center whitespace-normal break-words max-w-full">
                  {getText(lang, item.labelKey)}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Sheets & Global Overlays */}
      <TransactionFormSheet
        open={txSheetOpen}
        onClose={() => setTxSheetOpen(false)}
        editingTx={editingTx}
        preset={txPreset}
        onOpenReceiptScan={() => setReceiptOpen(true)}
      />
      <ReceiptScanSheet open={receiptOpen} onClose={() => setReceiptOpen(false)} />
      <ProfileSheet open={profileOpen} onClose={() => setProfileOpen(false)} />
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
