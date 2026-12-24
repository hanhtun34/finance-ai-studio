import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const ACTIVE_CACHE = 'ngwe-sayin-finance-v13';

if ('caches' in window) {
  caches
    .keys()
    .then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('ngwe-sayin-finance-') && k !== ACTIVE_CACHE)
          .map((k) => caches.delete(k))
      )
    )
    .catch(() => {
      // ignore cache cleanup issues
    });
}

if ('serviceWorker' in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    // Only auto-reload when the user explicitly triggered an update
    if ((window as unknown as { __swUserReload?: boolean }).__swUserReload) {
      refreshing = true;
      window.location.reload();
    }
  });

  const notifyWaiting = (reg: ServiceWorkerRegistration) => {
    if (reg.waiting && navigator.serviceWorker.controller) {
      window.dispatchEvent(new CustomEvent('app-sw-update', { detail: { registration: reg } }));
    }
  };

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        notifyWaiting(reg);

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed') {
              notifyWaiting(reg);
            }
          });
        });

        reg.update().catch(() => {});

        // Re-check for new builds whenever user switches back to the app on mobile
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {
        // Service worker registration skipped in restricted preview contexts
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
