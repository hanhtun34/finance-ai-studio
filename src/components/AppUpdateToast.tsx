import React, { useEffect, useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { getText } from '../i18n/translations';
import { MSym } from './MSym';

export const AppUpdateToast: React.FC = () => {
  const { lang } = useFinance();
  const [waitingReg, setWaitingReg] = useState<ServiceWorkerRegistration | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onUpdate = (e: Event) => {
      const custom = e as CustomEvent<{ registration?: ServiceWorkerRegistration }>;
      if (custom.detail?.registration) {
        setWaitingReg(custom.detail.registration);
        setDismissed(false);
      }
    };
    window.addEventListener('app-sw-update', onUpdate);
    return () => window.removeEventListener('app-sw-update', onUpdate);
  }, []);

  if (!waitingReg || dismissed) return null;

  const handleReload = () => {
    (window as unknown as { __swUserReload?: boolean }).__swUserReload = true;
    const waiting = waitingReg.waiting;
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
      // Safe fallback in case controllerchange doesn't fire within 1.2s
      window.setTimeout(() => {
        window.location.reload();
      }, 1200);
    } else {
      window.location.reload();
    }
  };

  return (
    <div
      className="fixed top-16 lg:top-4 left-3 right-3 sm:left-auto sm:right-6 sm:max-w-sm z-[75] animate-sheet-up pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div className="pointer-events-auto flex items-center justify-between gap-2.5 rounded-2xl bg-[#102542] border border-cyan-400/45 px-3.5 py-2.5 shadow-2xl shadow-black/60">
        <div className="flex items-center gap-2 min-w-0">
          <MSym name="install_mobile" size={18} className="text-cyan-300 shrink-0" />
          <span className="text-xs font-medium text-[#E8EFF8] truncate">
            {getText(lang, 'updateAvailable')}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleReload}
            className="min-h-[32px] px-2.5 rounded-xl bg-cyan-400 text-[#061220] text-[11px] font-bold hover:bg-cyan-300 transition-colors whitespace-nowrap flex items-center gap-1"
          >
            <MSym name="sync" size={14} />
            {getText(lang, 'updateReload')}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label={getText(lang, 'close')}
            className="p-1 rounded-full text-slate-400 hover:text-slate-100"
          >
            <MSym name="close" size={15} />
          </button>
        </div>
      </div>
    </div>
  );
};
