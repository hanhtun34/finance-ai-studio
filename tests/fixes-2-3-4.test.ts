import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createEmptyState, DEFAULT_SETTINGS, EMPTY_DEFAULT_WALLETS } from '../src/data/seedData';
import {
  ackSyncedQueueItems,
  enqueueSyncItem,
  getSyncErrorReasonTitle,
  reconcileSyncQueue,
} from '../src/utils/syncQueueHelpers';
import { classifySyncError } from '../src/utils/supabaseSync';
import {
  getHiddenNotesSettingsRowMeta,
  isHiddenNotesConfigured,
  validateHiddenNotesPinSetup,
  validateHiddenNotesSequence,
} from '../src/utils/hiddenNotesStealth';
import {
  isRecognizedThemeId,
  isValidThemeId,
  normalizeThemeId,
  THEMES,
} from '../src/utils/themes';
import type { SyncQueueItem, Transaction } from '../src/types';

function makeTx(id: string, isDemo = false): Transaction {
  return {
    id,
    type: 'expense',
    amount: 5000,
    walletId: 'w_cash',
    categoryId: 'c_food',
    date: '2026-12-30',
    time: '12:00',
    note: isDemo ? 'demo tx' : 'real tx',
    tagIds: [],
    createdAt: '2026-12-30T05:00:00.000Z',
    updatedAt: '2026-12-30T05:00:00.000Z',
    ...(isDemo ? { isDemo: true } : {}),
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// --- ITEM (2): PENDING SYNC QUEUE ---
test('Item 2a: Reconciles 17 stuck dummy/meta/orphan/duplicate entries cleanly while keeping real unsynced entries', () => {
  const base = createEmptyState();
  const realTx = makeTx('tx_real_1', false);
  const demoTx = makeTx('tx_demo_1', true);
  base.transactions = [realTx, demoTx];
  base.tombstones = {
    'transactions:tx_deleted_real': { deletedAt: '2026-12-30T05:10:00.000Z', deviceId: 'dev_1' },
  };

  const stuckQueue: SyncQueueItem[] = [
    // 5 non-syncable meta entries
    { id: 'sq1', timestamp: '2026-12-30T01:00:00Z', entityType: 'settings', action: 'create', entityId: 'demo_load' },
    { id: 'sq2', timestamp: '2026-12-30T01:01:00Z', entityType: 'settings', action: 'delete', entityId: 'demo_data' },
    { id: 'sq3', timestamp: '2026-12-30T01:02:00Z', entityType: 'settings', action: 'update', entityId: 'sync_ai_decision' },
    { id: 'sq4', timestamp: '2026-12-30T01:03:00Z', entityType: 'settings', action: 'import', entityId: 'sync_conflict' },
    { id: 'sq5', timestamp: '2026-12-30T01:04:00Z', entityType: 'settings', action: 'delete', entityId: 'sync_conflict_backup' },
    // 3 dummy/demo entries
    { id: 'sq6', timestamp: '2026-12-30T01:05:00Z', entityType: 'transaction', action: 'create', entityId: 'demo_tx_99' },
    { id: 'sq7', timestamp: '2026-12-30T01:06:00Z', entityType: 'transaction', action: 'create', entityId: 'dummy_tx_1' },
    { id: 'sq8', timestamp: '2026-12-30T01:07:00Z', entityType: 'transaction', action: 'update', entityId: 'tx_demo_1' },
    // 2 orphan entries (target gone, not delete with tombstone)
    { id: 'sq9', timestamp: '2026-12-30T01:08:00Z', entityType: 'transaction', action: 'update', entityId: 'tx_missing_ghost' },
    { id: 'sq10', timestamp: '2026-12-30T01:09:00Z', entityType: 'transaction', action: 'delete', entityId: 'tx_no_tombstone' },
    // 4 duplicate profile_settings entries -> should collapse to 1
    { id: 'sq11', timestamp: '2026-12-30T01:10:00Z', entityType: 'settings', action: 'update', entityId: 'profile_settings' },
    { id: 'sq12', timestamp: '2026-12-30T01:11:00Z', entityType: 'settings', action: 'update', entityId: 'profile_settings' },
    { id: 'sq13', timestamp: '2026-12-30T01:12:00Z', entityType: 'settings', action: 'update', entityId: 'profile_settings' },
    { id: 'sq14', timestamp: '2026-12-30T01:13:00Z', entityType: 'settings', action: 'update', entityId: 'profile_settings' },
    // 1 stale duplicate of real tx + 1 newest real tx + 1 real delete with tombstone
    { id: 'sq15', timestamp: '2026-12-30T01:14:00Z', entityType: 'transaction', action: 'create', entityId: 'tx_real_1' },
    { id: 'sq16', timestamp: '2026-12-30T01:15:00Z', entityType: 'transaction', action: 'update', entityId: 'tx_real_1' },
    { id: 'sq17', timestamp: '2026-12-30T01:16:00Z', entityType: 'transaction', action: 'delete', entityId: 'tx_deleted_real' },
  ];

  assert.equal(stuckQueue.length, 17);
  const res = reconcileSyncQueue({ ...base, syncQueue: stuckQueue });
  assert.equal(res.keptRealCount, 3, 'Should keep profile_settings, tx_real_1 (newest), tx_deleted_real (tombstone)');
  assert.equal(res.removedCount, 14);
  assert.deepEqual(
    res.queue.map((q) => q.id),
    ['sq14', 'sq16', 'sq17']
  );

  // Simulate successful cloud push acking those 3 snapshot IDs -> pending reaches 0!
  const snapshotIds = new Set(res.queue.map((q) => q.id));
  const afterSync = ackSyncedQueueItems(res.queue, snapshotIds);
  assert.equal(afterSync.length, 0, 'Pending count must decrement to 0 after successful sync');
});

test('Item 2b: In-flight new mutation survives ack of previous snapshot', () => {
  const initial: SyncQueueItem[] = [
    { id: 'sq_old', timestamp: '2026-12-30T01:00:00Z', entityType: 'transaction', action: 'create', entityId: 'tx_1' },
  ];
  const snapshotIds = new Set(initial.map((q) => q.id));
  const whileInFlight = enqueueSyncItem(initial, {
    id: 'sq_new',
    timestamp: '2026-12-30T01:00:05Z',
    entityType: 'transaction',
    action: 'create',
    entityId: 'tx_2',
  });
  const afterAck = ackSyncedQueueItems(whileInFlight, snapshotIds);
  assert.equal(afterAck.length, 1);
  assert.equal(afterAck[0].id, 'sq_new');
});

test('Item 2c: enqueueSyncItem skips demo/meta items and deduplicates same entityId', () => {
  let q: SyncQueueItem[] = [];
  q = enqueueSyncItem(q, { id: 'a', timestamp: 't1', entityType: 'settings', action: 'create', entityId: 'demo_load' });
  q = enqueueSyncItem(q, { id: 'b', timestamp: 't2', entityType: 'settings', action: 'update', entityId: 'sync_ai_decision' });
  assert.equal(q.length, 0);
  q = enqueueSyncItem(q, { id: 'c', timestamp: 't3', entityType: 'settings', action: 'update', entityId: 'profile_settings' });
  q = enqueueSyncItem(q, { id: 'd', timestamp: 't4', entityType: 'settings', action: 'update', entityId: 'profile_settings' });
  assert.equal(q.length, 1);
  assert.equal(q[0].id, 'd');
});

test('Item 2d: Sync failures return specific Burmese reasons (offline / auth / server 5xx / conflict) while keeping real entries', () => {
  const offlineErr = classifySyncError(new Error('Failed to fetch'), 'my');
  assert.equal(offlineErr.reason, 'network');
  assert.ok(offlineErr.message.includes('အော့ဖ်လိုင်း') || offlineErr.message.includes('အင်တာနက်'));
  assert.ok(getSyncErrorReasonTitle('network', 'my')?.includes('အော့ဖ်လိုင်း'));

  const authErr = classifySyncError(Object.assign(new Error('JWT expired'), { status: 401 }), 'my');
  assert.equal(authErr.reason, 'auth');
  assert.ok(authErr.message.includes('သက်တမ်းကုန်'));

  const serverErr = classifySyncError(Object.assign(new Error('Internal Server Error'), { status: 503 }), 'my');
  assert.equal(serverErr.reason, 'server');
  assert.ok(serverErr.message.includes('ဆာဗာ'));
  assert.ok(getSyncErrorReasonTitle('server', 'my')?.includes('ဆာဗာ'));

  const conflictErr = classifySyncError(Object.assign(new Error('SYNC_CONFLICT'), { code: 'SYNC_CONFLICT' }), 'my');
  assert.equal(conflictErr.reason, 'conflict');
  assert.ok(conflictErr.message.includes('ပဋိပက္ခ'));
});

// --- ITEM (3): HIDDEN NOTES SETUP & STEALTH ---
test('Item 3a: First-time Hidden Notes setup flow validates PIN + Confirm + 3-day sequence clearly', () => {
  const freshSettings = { ...DEFAULT_SETTINGS, pinEnabled: false, pinHash: '', hiddenNotesSequenceHash: '', hiddenNotesSequenceLength: 0 };
  assert.equal(isHiddenNotesConfigured(freshSettings), false);

  const preMeta = getHiddenNotesSettingsRowMeta(freshSettings, 'my');
  assert.equal(preMeta.configured, false);
  assert.equal(preMeta.showSetupGuide, true);
  assert.ok(preMeta.title.includes('လျှို့ဝှက်မှတ်စု'));
  assert.ok(preMeta.subtitle.includes('PIN'));

  assert.equal(validateHiddenNotesPinSetup('12', '12', 'my').ok, false);
  assert.equal(validateHiddenNotesPinSetup('1234', '5678', 'my').ok, false);
  assert.equal(validateHiddenNotesPinSetup('1234', '1234', 'my').ok, true);

  assert.equal(validateHiddenNotesSequence([5, 12], 'my').ok, false);
  assert.equal(validateHiddenNotesSequence([5, 12, 31], 'my').ok, false);
  assert.equal(validateHiddenNotesSequence([5, 12, 20], 'my').ok, true);
});

test('Item 3b: After PIN + Hidden Notes enabled, ZERO visible stealth indicators exist in Settings', () => {
  const enabledSettings = {
    ...DEFAULT_SETTINGS,
    pinEnabled: true,
    pinHash: 'hash_dummy',
    pinSalt: 'salt_dummy',
    hiddenNotesSequenceHash: 'seq_hash_dummy',
    hiddenNotesSequenceSalt: 'seq_salt_dummy',
    hiddenNotesSequenceLength: 3,
  };
  assert.equal(isHiddenNotesConfigured(enabledSettings), true);

  const postMy = getHiddenNotesSettingsRowMeta(enabledSettings, 'my');
  const postEn = getHiddenNotesSettingsRowMeta(enabledSettings, 'en');
  for (const meta of [postMy, postEn]) {
    assert.equal(meta.configured, true);
    assert.equal(meta.showSetupGuide, false);
    assert.equal(meta.showBadge, false);
    assert.equal(meta.badgeText, null);
    assert.equal(meta.rightText, null);
    assert.equal(meta.showLockIcon, false);
    assert.equal(meta.showDot, false);
    assert.equal(meta.showCount, false);
    assert.ok(!/lock|shield|key|secret/i.test(meta.icon), `Icon must be innocuous, got ${meta.icon}`);
    assert.ok(!/hidden|secret|enabled|လျှို့ဝှက်|ဖွင့်ထား/i.test(meta.title), `Title must be innocuous, got ${meta.title}`);
    assert.ok(!/hidden|secret|enabled|လျှို့ဝှက်|ဖွင့်ထား/i.test(meta.subtitle), `Subtitle must be innocuous, got ${meta.subtitle}`);
  }
});

// --- ITEM (4): THEME REPLACEMENT & MIGRATION ---
test('Item 4a: Theme count stays exactly 12, zero gold theme remains, replaced slot is Cyan Silver', () => {
  assert.equal(THEMES.length, 12, `Expected 12 themes, got ${THEMES.length}`);
  const goldMatches = THEMES.filter((t) =>
    /amber-dark|amber gold|ရွှေဝါ|ရွှေရောင်|\bgold\b/i.test(`${t.id} ${t.nameMy} ${t.nameEn} ${t.descMy} ${t.descEn}`)
  );
  assert.equal(goldMatches.length, 0, `Gold theme must be completely removed, found: ${JSON.stringify(goldMatches)}`);

  const cyanSilver = THEMES.find((t) => t.id === 'cyan-silver');
  assert.ok(cyanSilver, 'cyan-silver theme must exist');
  assert.equal(cyanSilver.mode, 'dark');
  assert.ok(cyanSilver.nameMy.includes('စိမ်းပြာ-ငွေရောင်'));
  assert.ok(cyanSilver.nameEn.includes('Cyan Silver'));
  assert.equal(cyanSilver.preview.accent.toUpperCase(), '#67E8F9');
});

test('Item 4b: Legacy amber-dark / gold theme IDs migrate safely to cyan-silver', () => {
  assert.equal(isValidThemeId('amber-dark'), false);
  assert.equal(isRecognizedThemeId('amber-dark'), true);
  assert.equal(normalizeThemeId('amber-dark'), 'cyan-silver');
  assert.equal(normalizeThemeId('gold'), 'cyan-silver');
  assert.equal(normalizeThemeId('gold-dark'), 'cyan-silver');
  assert.equal(normalizeThemeId('cyan-silver'), 'cyan-silver');
  assert.equal(normalizeThemeId('cyan-navy'), 'cyan-navy');
  assert.equal(normalizeThemeId('nonexistent'), 'cyan-navy');
});

test('Invariants: 4 canonical wallets, Dummy OFF by default, zero amber-dark in src/index.css or index.html', () => {
  assert.equal(EMPTY_DEFAULT_WALLETS.length, 4);
  assert.deepEqual(
    EMPTY_DEFAULT_WALLETS.map((w) => w.name),
    ['ငွေသား', 'KPay', 'Wave', 'ဘဏ်']
  );
  assert.equal(createEmptyState().demoStatus, 'none');

  const css = fs.readFileSync('src/index.css', 'utf8');
  assert.ok(!css.includes('data-theme="amber-dark"'), 'index.css must not keep amber-dark selector');
  assert.ok(css.includes('data-theme="cyan-silver"'), 'index.css must define cyan-silver selector');

  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes("'cyan-silver': '#0A1222'"), 'index.html must map cyan-silver');
});

console.log(`\nALL ${passed} TESTS PASSED.`);
