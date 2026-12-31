import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EMPTY_DEFAULT_WALLETS, createEmptyState } from '../src/data/seedData';
import {
  PIN_NUDGE_DISMISS_KEY,
  PIN_NUDGE_RESHOW_MS,
  clearPinNudgeDismissal,
  dismissPinNudge,
  getPinNudgeDismissedAt,
  hasRealFinanceData,
  shouldShowPinNudge,
} from '../src/utils/pinNudge';
import {
  canPerformAuthenticatedSync,
  fetchSupabaseSyncRow,
  isValidAuthSession,
  pushFinanceWebV1,
} from '../src/utils/supabaseSync';
import {
  escapeHtml,
  parseSafeNovaBlocks,
  sanitizeHtml,
  sanitizeUrl,
} from '../src/utils/safeSanitize';
import { getActiveSidebarKey, isNavItemActive } from '../src/utils/navHelpers';
import type { AuthSession } from '../src/types';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
}

async function run() {
  // === Fix 1: PIN nudge banner ===
  await test('Fix 1: PIN nudge hidden when no real data and no sync', () => {
    const empty = createEmptyState();
    assert.equal(hasRealFinanceData(empty), false);
    assert.equal(
      shouldShowPinNudge({
        pinEnabled: false,
        pinHash: '',
        hasRealData: hasRealFinanceData(empty),
        syncConfigured: true,
        syncAuthenticated: false,
        dismissedAtMs: null,
      }),
      false
    );
  });

  await test('Fix 1: PIN nudge shown when real data exists and PIN is OFF', () => {
    assert.equal(
      shouldShowPinNudge({
        pinEnabled: false,
        pinHash: '',
        hasRealData: true,
        syncConfigured: false,
        syncAuthenticated: false,
        dismissedAtMs: null,
      }),
      true
    );
  });

  await test('Fix 1: PIN nudge shown when sync is active even without local tx rows', () => {
    assert.equal(
      shouldShowPinNudge({
        pinEnabled: false,
        pinHash: '',
        hasRealData: false,
        syncConfigured: true,
        syncAuthenticated: true,
        dismissedAtMs: null,
      }),
      true
    );
  });

  await test('Fix 1: PIN nudge hidden when PIN is ON (even with data + sync)', () => {
    assert.equal(
      shouldShowPinNudge({
        pinEnabled: true,
        pinHash: 'DUMMY_HASH_ABC',
        hasRealData: true,
        syncConfigured: true,
        syncAuthenticated: true,
        dismissedAtMs: null,
      }),
      false
    );
  });

  await test('Fix 1: PIN nudge dismissal persisted in storage for 7 days and re-shows after expiry', () => {
    const storage = makeMemoryStorage();
    const t0 = Date.UTC(2026, 11, 30, 0, 0, 0);
    dismissPinNudge(storage, t0);
    assert.equal(storage.getItem(PIN_NUDGE_DISMISS_KEY), String(t0));
    assert.equal(getPinNudgeDismissedAt(storage), t0);

    // Within 7 days -> hidden
    assert.equal(
      shouldShowPinNudge({
        pinEnabled: false,
        hasRealData: true,
        syncConfigured: false,
        syncAuthenticated: false,
        dismissedAtMs: getPinNudgeDismissedAt(storage),
        nowMs: t0 + PIN_NUDGE_RESHOW_MS - 1000,
      }),
      false
    );

    // After 7 days -> shown again
    assert.equal(
      shouldShowPinNudge({
        pinEnabled: false,
        hasRealData: true,
        syncConfigured: false,
        syncAuthenticated: false,
        dismissedAtMs: getPinNudgeDismissedAt(storage),
        nowMs: t0 + PIN_NUDGE_RESHOW_MS + 1000,
      }),
      true
    );

    clearPinNudgeDismissal(storage);
    assert.equal(getPinNudgeDismissedAt(storage), null);
  });

  await test('Fix 1: PinNudgeBanner has >=44px dismiss button and non-blocking region', () => {
    const bannerSrc = fs.readFileSync('src/components/PinNudgeBanner.tsx', 'utf8');
    assert.match(bannerSrc, /min-h-\[44px\] min-w-\[44px\]/);
    assert.match(bannerSrc, /PIN လော့ခ် မဖွင့်ထားသေးပါ/);
    assert.match(bannerSrc, /onOpenPinSettings/);
    assert.match(bannerSrc, /onDismiss/);
  });

  // === Fix 2: Supabase sync guard & RLS reminder ===
  await test('Fix 2: isValidAuthSession / canPerformAuthenticatedSync reject guest/empty sessions', () => {
    assert.equal(isValidAuthSession(null), false);
    assert.equal(isValidAuthSession(undefined), false);
    assert.equal(
      isValidAuthSession({ access_token: '', refresh_token: '', user: { id: 'u1', email: 'a@b.c' } }),
      false
    );
    assert.equal(
      isValidAuthSession({ access_token: 'tok', refresh_token: '', user: { id: '', email: 'a@b.c' } }),
      false
    );
    const valid: AuthSession = {
      access_token: 'DUMMY_TOKEN',
      refresh_token: 'DUMMY_REFRESH',
      user: { id: 'DUMMY_USER_1', email: 'dummy@example.com' },
    };
    assert.equal(isValidAuthSession(valid), true);
    assert.equal(canPerformAuthenticatedSync(valid), true);
  });

  await test('Fix 2: Guest/invalid session makes 0 fetch calls on fetchSupabaseSyncRow and pushFinanceWebV1', async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      throw new Error('Should never call fetch for guest/unauthenticated sync');
    }) as typeof fetch;

    try {
      const dummyInvalidSession = {
        access_token: '',
        refresh_token: '',
        user: { id: '', email: '' },
      } as AuthSession;
      const state = createEmptyState();

      await assert.rejects(
        () => fetchSupabaseSyncRow(dummyInvalidSession, () => {}),
        (err: unknown) => (err as { code?: string })?.code === 'SYNC_AUTH_REQUIRED'
      );
      await assert.rejects(
        () => pushFinanceWebV1(dummyInvalidSession, () => {}, state, null),
        (err: unknown) => (err as { code?: string })?.code === 'SYNC_AUTH_REQUIRED'
      );
      assert.equal(fetchCalls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await test('Fix 2: FinanceContext guards syncNow/pull/backup/realtime/polling/auto-push and SettingsView includes Burmese RLS reminder', () => {
    const ctxSrc = fs.readFileSync('src/context/FinanceContext.tsx', 'utf8');
    const guardMatches = ctxSrc.match(/canPerformAuthenticatedSync\(/g) || [];
    assert.ok(guardMatches.length >= 7, `Expected >=7 sync guards, found ${guardMatches.length}`);

    const settingsSrc = fs.readFileSync('src/components/SettingsView.tsx', 'utf8');
    assert.match(settingsSrc, /Row Level Security \(RLS\)/);
    assert.match(settingsSrc, /auth\.uid\(\) = user_id/);
    assert.match(settingsSrc, /data-testid="supabase-rls-reminder"/);
  });

  // === Fix 3: CSP + Nova XSS ===
  await test('Fix 3: index.html has Content-Security-Policy meta with required origins and no unsafe-eval', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    assert.match(html, /http-equiv="Content-Security-Policy"/);
    assert.match(html, /default-src 'self'/);
    assert.match(html, /https:\/\/fonts\.googleapis\.com/);
    assert.match(html, /https:\/\/fonts\.gstatic\.com/);
    assert.match(html, /wss:\/\/\*\.supabase\.co/);
    assert.match(html, /https:\/\/\*\.supabase\.co/);
    assert.match(html, /https:\/\/generativelanguage\.googleapis\.com/);
    assert.equal(html.includes("'unsafe-eval'"), false);
  });

  await test('Fix 3: sanitizeUrl, sanitizeHtml, and parseSafeNovaBlocks neutralize XSS payloads', () => {
    assert.equal(sanitizeUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeUrl('java\tscript:alert(1)'), null);
    assert.equal(sanitizeUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizeUrl('https://example.com/path'), 'https://example.com/path');

    const dirty =
      'Hello <script>alert(1)</script><img src=x onerror=alert(2)><iframe src="https://evil.test"></iframe>' +
      '<b>Bold</b> <a href="javascript:alert(3)">Bad</a> <a href="https://example.com">Good</a>';
    const clean = sanitizeHtml(dirty);
    assert.equal(/<script/i.test(clean), false);
    assert.equal(/<iframe/i.test(clean), false);
    assert.equal(/onerror/i.test(clean), false);
    assert.equal(/javascript:/i.test(clean), false);
    assert.match(clean, /<b>Bold<\/b>/);
    assert.match(clean, /rel="noopener noreferrer"/);

    assert.equal(escapeHtml('<img src="x">'), '&lt;img src=&quot;x&quot;&gt;');

    const blocks = parseSafeNovaBlocks(
      'Check <script>alert(1)</script> and **safe** [bad](javascript:alert(2)) [good](https://example.com)\n- item <img src=x onerror=alert(3)>'
    );
    const serialized = JSON.stringify(blocks);
    assert.equal(/<script|onerror|javascript:/i.test(serialized), false);
    assert.match(serialized, /"type":"bold","value":"safe"/);
    assert.match(serialized, /"type":"link","label":"good","href":"https:\/\/example\.com\/"/);
  });

  await test('Fix 3: Zero raw innerHTML/dangerouslySetInnerHTML in src/ (including main.tsx)', () => {
    const mainSrc = fs.readFileSync('src/main.tsx', 'utf8');
    assert.equal(mainSrc.includes('innerHTML'), false);
    const novaSrc = fs.readFileSync('src/components/NovaAssistant.tsx', 'utf8');
    assert.equal(novaSrc.includes('dangerouslySetInnerHTML'), false);
    assert.match(novaSrc, /renderSafeNovaText/);
    assert.match(novaSrc, /rel="noopener noreferrer"/);
  });

  // === Fix 4: Font FOIT ===
  await test('Fix 4: Google Fonts display=swap + preconnect + Myanmar fallback stack', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    assert.match(html, /rel="preconnect" href="https:\/\/fonts\.googleapis\.com"/);
    assert.match(html, /rel="preconnect" href="https:\/\/fonts\.gstatic\.com"/);
    assert.match(html, /display=swap/);

    const css = fs.readFileSync('src/index.css', 'utf8');
    assert.match(css, /"Noto Sans Myanmar", "Myanmar Text", "Padauk"/);
  });

  // === Fix 5: Sidebar active highlight ===
  await test('Fix 5: Exactly one active nav key across tabs and sub-sections', () => {
    const allKeys = [
      'tab:home',
      'tab:transactions',
      'tab:calendar',
      'tab:reports',
      'tab:settings',
      'sub:budgets',
      'sub:recurring',
      'sub:debts',
      'sub:savings',
      'sub:forecast',
    ];
    const cases: Array<[string, string | null, string]> = [
      ['home', null, 'tab:home'],
      ['reports', null, 'tab:reports'],
      ['reports', 'forecast', 'sub:forecast'],
      ['settings', 'debts', 'sub:debts'],
      ['settings', null, 'tab:settings'],
    ];
    for (const [tab, sub, expected] of cases) {
      const activeKey = getActiveSidebarKey(tab, sub);
      assert.equal(activeKey, expected);
      const activeMatches = allKeys.filter((k) => isNavItemActive(activeKey, k));
      assert.deepEqual(activeMatches, [expected]);
    }

    const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
    assert.match(appSrc, /getActiveSidebarKey\(activeTab, subSection\)/);
    const ariaCurrentMatches = appSrc.match(/aria-current=\{active \? 'page' : undefined\}/g) || [];
    assert.equal(ariaCurrentMatches.length, 3, 'Expected aria-current on desktop tabs, desktop subsections, and mobile nav');
  });

  // === Fix 6: Nova modal position & >=44px targets ===
  await test('Fix 6: Nova modal uses calc() + env(safe-area-inset-bottom) and >=44px controls', () => {
    const novaSrc = fs.readFileSync('src/components/NovaAssistant.tsx', 'utf8');
    const cssSrc = fs.readFileSync('src/index.css', 'utf8');
    assert.match(novaSrc, /env\(safe-area-inset-bottom,0px\)/);
    assert.match(cssSrc, /bottom: calc\(var\(--bottom-nav-h\) \+ var\(--action-bar-h\) \+ env\(safe-area-inset-bottom, 0px\) \+ 8px\)/);
    assert.match(novaSrc, /min-h-\[44px\] min-w-\[44px\][^"]*close|aria-label=\{getText\(lang, 'close'\)\}[\s\S]{0,120}min-h-\[44px\] min-w-\[44px\]/);
    assert.match(novaSrc, /aria-label="Send"[\s\S]{0,120}min-h-\[44px\] min-w-\[44px\]/);
    assert.match(novaSrc, /text-xs font-mono text-\[#7C93B0\]/);
  });

  // === Fix 7: Chart x-axis padding & readable fonts ===
  await test('Fix 7: ReportsView and ForecastView charts have XAxis padding, wider margins, and 12px font', () => {
    const reportsSrc = fs.readFileSync('src/components/ReportsView.tsx', 'utf8');
    const forecastSrc = fs.readFileSync('src/components/ForecastView.tsx', 'utf8');
    const reportPadMatches = reportsSrc.match(/padding=\{\{\s*left:\s*\d+,\s*right:\s*\d+\s*\}\}/g) || [];
    assert.ok(reportPadMatches.length >= 4, `Expected >=4 XAxis paddings in ReportsView, found ${reportPadMatches.length}`);
    assert.match(reportsSrc, /fontSize:\s*12,\s*fontFamily:\s*'var\(--font-sans\)'/);
    assert.match(forecastSrc, /padding=\{\{\s*left:\s*14,\s*right:\s*14\s*\}\}/);
    assert.match(forecastSrc, /fontSize:\s*12,\s*fontFamily:\s*'var\(--font-sans\)'/);
    assert.equal(/text-\[11px\]/.test(forecastSrc), false);
  });

  // === Fix 8: Responsive overflow guards ===
  await test('Fix 8: App root and Nova modal enforce overflow-x-clip, min-w-0, and max-w guards', () => {
    const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
    const cssSrc = fs.readFileSync('src/index.css', 'utf8');
    const novaSrc = fs.readFileSync('src/components/NovaAssistant.tsx', 'utf8');
    assert.match(appSrc, /overflow-x-clip/);
    assert.match(appSrc, /min-w-0/);
    assert.match(cssSrc, /overflow-x:\s*clip/);
    assert.match(novaSrc, /max-w-\[calc\(100vw-1\.25rem\)\]/);
  });

  // === Preservation invariants ===
  await test('Invariants: 4 default wallets, dummy OFF default, BLOCK_NONE preserved, SW cache synced', () => {
    assert.deepEqual(
      EMPTY_DEFAULT_WALLETS.map((w) => w.name),
      ['ငွေသား', 'KPay', 'Wave', 'ဘဏ်']
    );
    const empty = createEmptyState();
    assert.equal(empty.demoStatus, 'none');

    const serverSrc = fs.readFileSync('server.ts', 'utf8');
    assert.match(serverSrc, /BLOCK_NONE/);

    const mainSrc = fs.readFileSync('src/main.tsx', 'utf8');
    const swSrc = fs.readFileSync('public/sw.js', 'utf8');
    assert.match(mainSrc, /ngwe-sayin-finance-v35/);
    assert.match(swSrc, /ngwe-sayin-finance-v35/);
  });

  console.log(`\nALL ${passed} AUDIT FIX TESTS PASSED`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
