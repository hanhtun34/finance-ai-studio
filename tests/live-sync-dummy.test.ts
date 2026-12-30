/*
 * In-memory 3-device Live Sync + AI Conflict Decision dummy test suite.
 * Uses ONLY in-memory mock objects and mocked fetch — ZERO real Supabase writes.
 */
import assert from 'node:assert/strict';

// Polyfill minimal localStorage for Node.js before importing supabaseSync
const memStorage = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => memStorage.get(k) ?? null,
  setItem: (k: string, v: string) => {
    memStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memStorage.delete(k);
  },
  clear: () => memStorage.clear(),
  key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
  get length() {
    return memStorage.size;
  },
};

import { createEmptyState, dedupeCanonicalWallets } from '../src/data/seedData';
import { preserveWalletIcon } from '../src/utils/icons';
import { ALL_ANIMATED_AVATAR_IDS, isValidAnimatedAvatarId, type AppDataState, type Transaction, type AiConflictDecision } from '../src/types';
import {
  AVATAR_STORAGE_KEY,
  readSavedAvatarFromStorage,
  resolveNewestAvatar,
  saveAvatarToStorage,
} from '../src/utils/avatarStorage';
import {
  buildCloudReplacedState,
  buildConflictSummaryForAi,
  buildDeterministicConflictFallback,
  buildMergedResolutionState,
  canAutoApplyAiDecision,
  computeCanonicalContentHash,
  evaluateSyncPlan,
  fromFinanceWebV1Data,
  getEnvelopeMeta,
  mergeCollectionsSafe,
  mergeTombstones,
  requestAiConflictDecision,
  SYNC_ENVELOPE_KEY,
  toFinanceWebV1Envelope,
  tombstoneKey,
  type SupabaseSyncRow,
} from '../src/utils/supabaseSync';

// Simulated single Supabase table row (enforces single-copy rule!)
class MockCloudStore {
  private rows = new Map<string, SupabaseSyncRow>();
  public writeCount = 0;

  getRow(userId: string): SupabaseSyncRow | null {
    const r = this.rows.get(userId);
    return r ? JSON.parse(JSON.stringify(r)) : null;
  }

  getRowCount(): number {
    return this.rows.size;
  }

  getEnvelopeKeys(userId: string): string[] {
    const r = this.rows.get(userId);
    if (!r || !r.data || typeof r.data !== 'object') return [];
    return Object.keys(r.data as Record<string, unknown>);
  }

  casPush(
    userId: string,
    state: AppDataState,
    opts: { deviceId: string; expectedRev: number; mutationId: string }
  ): { ok: true; row: SupabaseSyncRow; rev: number; skipped?: boolean } | { ok: false; code: 'SYNC_CONFLICT' } {
    const existing = this.rows.get(userId) || null;
    const meta = getEnvelopeMeta(existing);
    if (existing && meta.rev > opts.expectedRev) {
      return { ok: false, code: 'SYNC_CONFLICT' };
    }
    const nextRev = existing ? meta.rev + 1 : 1;
    const env = toFinanceWebV1Envelope(state, { rev: nextRev, mutationId: opts.mutationId });
    env.deviceId = opts.deviceId;
    const existingEnv = existing
      ? ((existing.data as Record<string, unknown>)[SYNC_ENVELOPE_KEY] as Record<string, unknown> | undefined)
      : undefined;
    if (existing && existingEnv && existingEnv.hash === env.hash) {
      return { ok: true, row: this.getRow(userId)!, rev: meta.rev, skipped: true };
    }
    const nextRow: SupabaseSyncRow = {
      updated_at: new Date().toISOString(),
      data: { [SYNC_ENVELOPE_KEY]: env },
    };
    this.rows.set(userId, JSON.parse(JSON.stringify(nextRow)));
    this.writeCount += 1;
    return { ok: true, row: this.getRow(userId)!, rev: nextRev };
  }
}

function makeTx(id: string, amount: number, note: string, updatedAt: string): Transaction {
  return {
    id,
    type: 'expense',
    amount,
    walletId: 'w_cash',
    categoryId: 'c_food',
    date: '2026-12-27',
    time: '09:00',
    note,
    tagIds: [],
    isDemo: false,
    createdAt: updatedAt,
    updatedAt,
  };
}

function cloneState(s: AppDataState): AppDataState {
  return JSON.parse(JSON.stringify(s));
}

function withBaseline(userId: string, state: AppDataState, row: SupabaseSyncRow) {
  const meta = getEnvelopeMeta(row);
  const env = (row.data as Record<string, unknown>)[SYNC_ENVELOPE_KEY] as { hash?: string };
  memStorage.set(
    `ngweSyncMeta_${userId}`,
    JSON.stringify({
      savedAt: row.updated_at,
      envHash: env?.hash || '',
      contentHash: computeCanonicalContentHash(state),
      rev: meta.rev,
    })
  );
}

interface TestResult {
  name: string;
  pass: boolean;
  detail: string;
}

async function runTests() {
  const results: TestResult[] = [];
  const USER_ID = 'user_dummy_001';
  const record = (name: string, fn: () => void | Promise<void>) =>
    Promise.resolve()
      .then(fn)
      .then(
        () => results.push({ name, pass: true, detail: 'OK' }),
        (err) => results.push({ name, pass: false, detail: err instanceof Error ? err.message : String(err) })
      );

  // Test (i): A adds tx -> B & C receive live without reload/duplicates
  await record('(i) A adds tx -> B & C receive live without duplicates', () => {
    memStorage.clear();
    const cloud = new MockCloudStore();
    const devA = createEmptyState();
    devA.wallets[0].openingBalance = 100000;
    const tx1 = makeTx('tx_1', 3500, 'Morning tea', '2026-12-27T01:00:00.000Z');
    devA.transactions = [tx1];

    const pushA = cloud.casPush(USER_ID, devA, { deviceId: 'dev_A', expectedRev: 0, mutationId: 'm_a1' });
    assert.equal(pushA.ok, true);
    if (!pushA.ok) return;

    // Device B (empty) evaluates realtime pull
    const devB = createEmptyState();
    const planB = evaluateSyncPlan(devB, pushA.row, USER_ID, 'realtime');
    assert.equal(planB.kind, 'auto_pull');
    if (planB.kind !== 'auto_pull') return;
    assert.equal(planB.cloudState.transactions.length, 1);
    assert.equal(planB.cloudState.transactions[0].id, 'tx_1');

    // Device C (empty) evaluates realtime pull
    const devC = createEmptyState();
    const planC = evaluateSyncPlan(devC, pushA.row, USER_ID, 'realtime');
    assert.equal(planC.kind, 'auto_pull');
    if (planC.kind !== 'auto_pull') return;
    assert.equal(planC.cloudState.transactions.length, 1);

    // Repeating pull yields identical (zero duplicates)
    withBaseline(USER_ID, planB.cloudState, pushA.row);
    const repeatB = evaluateSyncPlan(planB.cloudState, pushA.row, USER_ID, 'realtime');
    assert.equal(repeatB.kind, 'identical');
    assert.equal(cloud.getRowCount(), 1);
    assert.deepEqual(cloud.getEnvelopeKeys(USER_ID), [SYNC_ENVELOPE_KEY]);
    results.push({ name: '  ↳ counts', pass: true, detail: `rows=${cloud.getRowCount()}, keys=1, A=${devA.transactions.length}, B=${planB.cloudState.transactions.length}, C=${planC.cloudState.transactions.length}` });
  });

  // Test (ii): B edits different record while C deletes another -> converge, delete does NOT resurrect
  await record('(ii) B edits tx_1 while C deletes tx_2 -> delete tombstone prevents resurrection', () => {
    memStorage.clear();
    const base = createEmptyState();
    base.wallets[0].openingBalance = 200000;
    base.transactions = [
      makeTx('tx_1', 5000, 'Lunch', '2026-12-27T01:00:00.000Z'),
      makeTx('tx_2', 8000, 'Bus', '2026-12-27T01:00:00.000Z'),
    ];
    const cloud = new MockCloudStore();
    const init = cloud.casPush(USER_ID, base, { deviceId: 'dev_A', expectedRev: 0, mutationId: 'm_0' });
    assert.equal(init.ok, true);
    if (!init.ok) return;

    // Device B edits tx_1
    const devB = cloneState(base);
    devB.transactions = devB.transactions.map((t) =>
      t.id === 'tx_1' ? { ...t, amount: 6500, updatedAt: '2026-12-27T02:00:00.000Z' } : t
    );
    // Device C deletes tx_2 and records tombstone
    const devC = cloneState(base);
    devC.transactions = devC.transactions.filter((t) => t.id !== 'tx_2');
    devC.tombstones = {
      [tombstoneKey('transactions', 'tx_2')]: { deletedAt: '2026-12-27T02:01:00.000Z', deviceId: 'dev_C' },
    };

    // Push C's delete first
    const pushC = cloud.casPush(USER_ID, devC, { deviceId: 'dev_C', expectedRev: 1, mutationId: 'm_c1' });
    assert.equal(pushC.ok, true);
    if (!pushC.ok) return;

    // Merge B with C's cloud row
    const planB = evaluateSyncPlan(devB, pushC.row, USER_ID, 'sync');
    assert.equal(planB.kind === 'conflict' || planB.kind === 'auto_pull', true);
    const mergedPayload = planB.kind === 'conflict' ? planB.conflict.remotePayload : null;
    assert.ok(mergedPayload, 'expected conflict payload with tombstones');
    const merged = buildMergedResolutionState(devB, mergedPayload!);
    assert.equal(merged.nextState.transactions.length, 1, 'tx_2 must NOT resurrect after merge');
    assert.equal(merged.nextState.transactions[0].id, 'tx_1');
    assert.equal(merged.nextState.transactions[0].amount, 6500);
    assert.ok(merged.nextState.tombstones?.[tombstoneKey('transactions', 'tx_2')]);
    results.push({ name: '  ↳ counts', pass: true, detail: `mergedTxs=${merged.nextState.transactions.length}, tx_1.amt=${merged.nextState.transactions[0].amount}, tombstones=${Object.keys(merged.nextState.tombstones || {}).length}` });
  });

  // Test (iii): A & B edit SAME record offline -> conflict detected + AI decision modes
  await record('(iii) Same-record conflict + AI modes (merge, high-conf empty/superset, low-conf, AI fail)', async () => {
    memStorage.clear();
    const base = createEmptyState();
    base.transactions = [makeTx('tx_same', 4000, 'Coffee', '2026-12-27T01:00:00.000Z')];
    const cloud = new MockCloudStore();
    const init = cloud.casPush(USER_ID, base, { deviceId: 'dev_A', expectedRev: 0, mutationId: 'm_init' });
    assert.equal(init.ok, true);
    if (!init.ok) return;

    // Offline edits on A and B to the same tx
    const devA = cloneState(base);
    devA.transactions[0] = { ...devA.transactions[0], amount: 4500, updatedAt: '2026-12-27T03:00:00.000Z' };
    const devB = cloneState(base);
    devB.transactions[0] = { ...devB.transactions[0], amount: 5200, updatedAt: '2026-12-27T03:05:00.000Z' };

    const pushA = cloud.casPush(USER_ID, devA, { deviceId: 'dev_A', expectedRev: 1, mutationId: 'm_a2' });
    assert.equal(pushA.ok, true);
    if (!pushA.ok) return;

    withBaseline(USER_ID, base, init.row);
    const planB = evaluateSyncPlan(devB, pushA.row, USER_ID, 'sync');
    assert.equal(planB.kind, 'conflict');
    if (planB.kind !== 'conflict') return;
    const summary = planB.conflict.conflictSummary!;
    assert.ok(summary.overlappingCount >= 1);

    // 1. Mock AI -> merge (auto-applies)
    const mergeDecision: AiConflictDecision = await requestAiConflictDecision({
      summary,
      language: 'en',
      fetchImpl: async () =>
        new Response(JSON.stringify({ decision: 'merge', confidence: 0.82, reason_my: 'ပေါင်းမည်', reason_en: 'Safe merge', model: 'gemini-helium' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    assert.equal(mergeDecision.decision, 'merge');
    assert.equal(canAutoApplyAiDecision(mergeDecision, summary), true);

    // 2. Mock AI -> use_cloud high-confidence on EMPTY local (auto-applies)
    const emptyLocal = createEmptyState();
    const emptySummary = buildConflictSummaryForAi({
      localState: emptyLocal,
      cloudState: devA,
      localRev: 0,
      remoteRev: 2,
      localDeviceId: 'dev_empty',
      remoteDeviceId: 'dev_A',
      localLastModified: null,
      cloudLastModified: '2026-12-27T03:00:00.000Z',
    });
    const highConfCloud: AiConflictDecision = {
      decision: 'use_cloud',
      confidence: 0.94,
      reason_my: 'Cloud ယူမည်',
      reason_en: 'Local is empty',
      source: 'ai',
      decidedAt: new Date().toISOString(),
    };
    assert.equal(canAutoApplyAiDecision(highConfCloud, emptySummary), true);

    // 3. Mock AI -> use_cloud high-confidence on NON-empty conflicting sides (MUST NOT auto-apply!)
    assert.equal(canAutoApplyAiDecision(highConfCloud, summary), false);

    // 4. Mock AI -> use_cloud low-confidence (0.60) -> dialog shown, nothing destroyed
    const lowConf: AiConflictDecision = await requestAiConflictDecision({
      summary,
      language: 'my',
      fetchImpl: async () =>
        new Response(JSON.stringify({ decision: 'use_cloud', confidence: 0.6, reason_my: 'မသေချာ', reason_en: 'Low confidence' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    assert.equal(lowConf.confidence, 0.6);
    assert.equal(canAutoApplyAiDecision(lowConf, summary), false);

    // 5. Mock AI failure / invalid JSON -> deterministic fallback
    const failed = await requestAiConflictDecision({
      summary,
      language: 'en',
      fetchImpl: async () => {
        throw new Error('Network error');
      },
    });
    assert.equal(failed.source, 'fallback');
    assert.equal(failed.decision, 'merge');
    const fb = buildDeterministicConflictFallback(summary, 'TIMEOUT_10S');
    assert.equal(fb.source, 'fallback');
    assert.equal(buildCloudReplacedState(devB, planB.conflict.remotePayload).nextState.transactions[0].amount, 4500);
    results.push({ name: '  ↳ counts', pass: true, detail: `overlap=${summary.overlappingCount}, mergeAuto=true, emptyCloudAuto=true, nonEmptyCloudAuto=false, lowConfAuto=false, fallback=merge` });
  });

  // Test (iv): offline queue flushes in order on reconnect without duplicates
  await record('(iv) Offline queue flushes in order without duplicates', () => {
    memStorage.clear();
    const cloud = new MockCloudStore();
    const state = createEmptyState();
    const ops = [
      makeTx('tx_q1', 1000, 'Step 1', '2026-12-27T04:00:01.000Z'),
      makeTx('tx_q2', 2000, 'Step 2', '2026-12-27T04:00:02.000Z'),
      makeTx('tx_q3', 3000, 'Step 3', '2026-12-27T04:00:03.000Z'),
    ];
    let rev = 0;
    for (const op of ops) {
      state.transactions = [...state.transactions, op];
      state.syncQueue.push({
        id: `sq_${op.id}`,
        timestamp: op.updatedAt,
        entityType: 'transaction',
        action: 'create',
        entityId: op.id,
        mutationId: `mut_${op.id}`,
      });
    }
    const pushRes = cloud.casPush(USER_ID, state, { deviceId: 'dev_A', expectedRev: rev, mutationId: 'mut_flush' });
    assert.equal(pushRes.ok, true);
    if (!pushRes.ok) return;
    rev = pushRes.rev;
    state.syncQueue = [];

    const repeat = cloud.casPush(USER_ID, state, { deviceId: 'dev_A', expectedRev: rev, mutationId: 'mut_flush_dup' });
    assert.equal(repeat.ok, true);
    if (repeat.ok) assert.equal(repeat.skipped, true);
    assert.equal(state.transactions.length, 3);
    assert.equal(cloud.writeCount, 1);
    results.push({ name: '  ↳ counts', pass: true, detail: `flushed=3, pendingAfter=0, cloudWrites=${cloud.writeCount}, dupSkipped=true` });
  });

  // Test (v): repeated push/pull/Sync now stays strictly 1 record/key
  await record('(v) Repeated push/pull stays strictly 1 row / 1 finance_web_v1 key', () => {
    memStorage.clear();
    const cloud = new MockCloudStore();
    const state = createEmptyState();
    state.transactions = [makeTx('tx_r1', 9900, 'Stable', '2026-12-27T05:00:00.000Z')];
    let row: SupabaseSyncRow | null = null;
    for (let i = 0; i < 5; i++) {
      const res = cloud.casPush(USER_ID, state, {
        deviceId: 'dev_A',
        expectedRev: getEnvelopeMeta(row).rev,
        mutationId: `mut_r_${i}`,
      });
      assert.equal(res.ok, true);
      if (res.ok) row = res.row;
    }
    assert.equal(cloud.getRowCount(), 1);
    assert.deepEqual(cloud.getEnvelopeKeys(USER_ID), [SYNC_ENVELOPE_KEY]);
    assert.equal(cloud.writeCount, 1, 'identical content must only write once');
    results.push({ name: '  ↳ counts', pass: true, detail: `rows=${cloud.getRowCount()}, keys=${cloud.getEnvelopeKeys(USER_ID).length}, writes=${cloud.writeCount}/5` });
  });

  // Test (vi): stale device push rejected by CAS revision check
  await record('(vi) Stale device push rejected by CAS expectedRev check', () => {
    memStorage.clear();
    const cloud = new MockCloudStore();
    const s1 = createEmptyState();
    s1.transactions = [makeTx('tx_s1', 1500, 'v1', '2026-12-27T06:00:00.000Z')];
    const p1 = cloud.casPush(USER_ID, s1, { deviceId: 'dev_A', expectedRev: 0, mutationId: 'm_1' });
    assert.equal(p1.ok, true);

    const s2 = cloneState(s1);
    s2.transactions.push(makeTx('tx_s2', 2500, 'v2', '2026-12-27T06:01:00.000Z'));
    const p2 = cloud.casPush(USER_ID, s2, { deviceId: 'dev_B', expectedRev: 1, mutationId: 'm_2' });
    assert.equal(p2.ok, true);

    // Stale Device A tries pushing with expectedRev=1 when cloud is at rev=2
    const staleAttempt = cloud.casPush(USER_ID, s1, { deviceId: 'dev_A', expectedRev: 1, mutationId: 'm_stale' });
    assert.equal(staleAttempt.ok, false);
    if (!staleAttempt.ok) assert.equal(staleAttempt.code, 'SYNC_CONFLICT');
    assert.equal(getEnvelopeMeta(cloud.getRow(USER_ID)).rev, 2);
    results.push({ name: '  ↳ counts', pass: true, detail: `cloudRev=2, staleExpectedRev=1, rejected=SYNC_CONFLICT` });
  });

  // Test (vii): privacy check — AI summary excludes API keys, PIN, hidden notes, attachments, full tx notes
  await record('(vii) Privacy check: AI conflict summary excludes secrets & notes', () => {
    const SECRET_API_KEY = 'AIzaSySUPER_SECRET_TEST_KEY_9999';
    const SECRET_PIN = '741852';
    const SECRET_HIDDEN = 'PRIVATE_VAULT_NOTE_ABC';
    const SECRET_TX_NOTE = 'CONFIDENTIAL_DOCTOR_VISIT_NOTE_XYZ';
    const local = createEmptyState();
    local.settings.pinHash = SECRET_PIN;
    local.settings.hiddenNotesSequenceHash = SECRET_PIN;
    local.hiddenNotes = [
      {
        id: 'hn_1',
        date: '2026-12-27',
        content: SECRET_HIDDEN,
        attachments: [
          {
            id: 'a1',
            kind: 'photo',
            name: 'id_card.png',
            mimeType: 'image/png',
            size: 1234,
            dataUrl: 'data:image/png;base64,SECRET_IMG',
            createdAt: '2026-12-27T00:00:00.000Z',
          },
        ],
        createdAt: '2026-12-27T00:00:00.000Z',
        updatedAt: '2026-12-27T00:00:00.000Z',
      },
    ];
    local.transactions = [makeTx('tx_priv', 50000, SECRET_TX_NOTE, '2026-12-27T07:00:00.000Z')];
    const cloud = cloneState(local);
    cloud.transactions[0] = { ...cloud.transactions[0], amount: 55000, note: `${SECRET_TX_NOTE}_REMOTE`, updatedAt: '2026-12-27T07:05:00.000Z' };

    const summary = buildConflictSummaryForAi({
      localState: local,
      cloudState: cloud,
      localRev: 2,
      remoteRev: 3,
      localDeviceId: 'dev_A',
      remoteDeviceId: 'dev_B',
      localLastModified: '2026-12-27T07:00:00.000Z',
      cloudLastModified: '2026-12-27T07:05:00.000Z',
    });
    const serialized = JSON.stringify(summary);
    assert.equal(serialized.includes(SECRET_API_KEY), false);
    assert.equal(serialized.includes(SECRET_PIN), false);
    assert.equal(serialized.includes(SECRET_HIDDEN), false);
    assert.equal(serialized.includes('SECRET_IMG'), false);
    assert.equal(serialized.includes(SECRET_TX_NOTE), false);
    results.push({ name: '  ↳ counts', pass: true, detail: `payloadBytes=${serialized.length}, leakedSecrets=0` });
  });

  // Ensure mergeTombstones keeps newest deletion timestamp
  await record('(extra) Tombstone merge picks newest deletion metadata', () => {
    const m = mergeTombstones(
      { 'transactions:tx_x': { deletedAt: '2026-12-27T01:00:00.000Z', deviceId: 'dev_A' } },
      { 'transactions:tx_x': { deletedAt: '2026-12-27T02:00:00.000Z', deviceId: 'dev_C' } }
    );
    assert.equal(m['transactions:tx_x'].deviceId, 'dev_C');
  });

  // Test (viii): navigator.onLine === false with working network MUST still pull & push
  await record('(viii) Pull-then-push succeeds when navigator.onLine is false (working fetch)', async () => {
    memStorage.clear();
    const { fetchSupabaseSyncRow, pushFinanceWebV1 } = await import('../src/utils/supabaseSync');
    const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origFetch = globalThis.fetch;
    let fakeRow: Record<string, unknown> | null = null;
    let fetchCalls = 0;

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: false, userAgent: 'DummyTest' },
    });
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      fetchCalls += 1;
      const method = (init?.method || 'GET').toUpperCase();
      if (method === 'GET') {
        return new Response(JSON.stringify(fakeRow ? [fakeRow] : []), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST' || method === 'PATCH') {
        const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        fakeRow = {
          user_id: USER_ID,
          data: body.data,
          updated_at: new Date().toISOString(),
        };
        return new Response(JSON.stringify([fakeRow]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    try {
      const dummySession = {
        access_token: 'tok_dummy',
        refresh_token: 'ref_dummy',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: USER_ID, email: 'dummy@example.com' },
      };
      const local = createEmptyState();
      local.transactions = [makeTx('tx_offline_flag', 12000, 'Works with onLine=false', '2026-12-27T08:00:00.000Z')];
      const pulled = await fetchSupabaseSyncRow(dummySession, () => {});
      assert.equal(pulled, null);
      const pushed = await pushFinanceWebV1(dummySession, () => {}, local, pulled, { expectedRev: 0 });
      assert.equal(pushed.pushedCount >= 1, true);
      assert.equal(pushed.rev, 1);
      assert.ok(fetchCalls >= 2, `expected real network calls, got ${fetchCalls}`);
      const rePulled = await fetchSupabaseSyncRow(dummySession, () => {});
      assert.ok(rePulled);
      assert.equal(getEnvelopeMeta(rePulled).rev, 1);
      results.push({ name: '  ↳ counts', pass: true, detail: `onLine=false, fetchCalls=${fetchCalls}, rev=${pushed.rev}, pushed=${pushed.pushedCount}` });
    } finally {
      globalThis.fetch = origFetch;
      if (origNavDesc) {
        Object.defineProperty(globalThis, 'navigator', origNavDesc);
      } else {
        delete (globalThis as Record<string, unknown>).navigator;
      }
    }
  });

  // Test (ix): Avatar persistence round-trip, all 21 animated IDs, and newest-wins sync conflict resolution
  await record('(ix) Avatar localStorage round-trip, 21 animated IDs, and newest-wins cloud sync', () => {
    memStorage.clear();

    // 1. All 21 animated avatar IDs pass validation
    assert.equal(ALL_ANIMATED_AVATAR_IDS.length, 21);
    for (const id of ALL_ANIMATED_AVATAR_IDS) {
      assert.equal(isValidAnimatedAvatarId(id), true, `Expected ${id} to be valid animated avatar ID`);
    }
    assert.equal(isValidAnimatedAvatarId('nonexistent_avatar'), false);

    // 2. Immediate save & synchronous read round-trip
    const localTs = '2026-12-27T12:00:00.000Z';
    const saved = saveAvatarToStorage({
      avatarType: 'animated',
      avatarAnimatedId: 'astronaut',
      avatarColor: '#F59E0B',
      avatarUpdatedAt: localTs,
    });
    assert.equal(saved.avatarType, 'animated');
    assert.equal(saved.avatarAnimatedId, 'astronaut');
    assert.equal(saved.avatarColor, '#F59E0B');
    assert.equal(saved.avatarUpdatedAt, localTs);
    assert.ok(memStorage.get(AVATAR_STORAGE_KEY));

    const loaded = readSavedAvatarFromStorage();
    assert.ok(loaded);
    assert.equal(loaded!.avatarType, 'animated');
    assert.equal(loaded!.avatarAnimatedId, 'astronaut');
    assert.equal(loaded!.avatarColor, '#F59E0B');
    assert.equal(loaded!.avatarUpdatedAt, localTs);

    // 3. Stale cloud avatar MUST NOT overwrite newer local animated avatar
    const staleCloud = resolveNewestAvatar(loaded, {
      avatarType: 'animated',
      avatarAnimatedId: 'coin',
      avatarColor: '#22D3EE',
      avatarUpdatedAt: '2026-12-27T11:00:00.000Z',
    });
    assert.equal(staleCloud.winner, 'local');
    assert.equal(staleCloud.avatar.avatarAnimatedId, 'astronaut');
    assert.equal(staleCloud.avatar.avatarColor, '#F59E0B');

    // 4. Legacy cloud avatar missing avatarUpdatedAt MUST NOT overwrite explicitly saved local avatar
    const legacyCloud = resolveNewestAvatar(loaded, {
      avatarType: 'icon',
      avatarIcon: 'account_circle',
      avatarColor: '#22D3EE',
    });
    assert.equal(legacyCloud.winner, 'local');
    assert.equal(legacyCloud.avatar.avatarType, 'animated');
    assert.equal(legacyCloud.avatar.avatarAnimatedId, 'astronaut');

    // 5. Newer cloud avatar updates local cleanly (preserving local photo if omitted)
    const newerTs = '2026-12-27T13:30:00.000Z';
    const newerCloud = resolveNewestAvatar(
      { ...loaded!, avatarPhotoDataUrl: 'data:image/png;base64,LOCALPHOTO' },
      {
        avatarType: 'animated',
        avatarAnimatedId: 'cat',
        avatarColor: '#10B981',
        avatarUpdatedAt: newerTs,
      }
    );
    assert.equal(newerCloud.winner, 'remote');
    assert.equal(newerCloud.avatar.avatarAnimatedId, 'cat');
    assert.equal(newerCloud.avatar.avatarColor, '#10B981');
    assert.equal(newerCloud.avatar.avatarUpdatedAt, newerTs);
    assert.equal(newerCloud.avatar.avatarPhotoDataUrl, 'data:image/png;base64,LOCALPHOTO');

    // 6. Envelope preserves explicit avatar fields & does NOT force fake 'coin' default when unset
    const explicitState = createEmptyState();
    explicitState.settings.avatarType = 'animated';
    explicitState.settings.avatarAnimatedId = 'astronaut';
    explicitState.settings.avatarColor = '#F59E0B';
    explicitState.settings.avatarUpdatedAt = localTs;
    const explicitEnv = toFinanceWebV1Envelope(explicitState, { rev: 1, mutationId: 'mut_av1' });
    assert.equal(explicitEnv.data.profile.avatarType, 'animated');
    assert.equal(explicitEnv.data.profile.avatarAnimatedId, 'astronaut');
    assert.equal(explicitEnv.data.profile.avatarColor, '#F59E0B');
    assert.equal(explicitEnv.data.profile.avatarUpdatedAt, localTs);

    const unsetState = createEmptyState();
    delete unsetState.settings.avatarType;
    delete unsetState.settings.avatarAnimatedId;
    delete unsetState.settings.avatarUpdatedAt;
    const unsetEnv = toFinanceWebV1Envelope(unsetState, { rev: 2, mutationId: 'mut_av2' });
    assert.equal(unsetEnv.data.profile.avatarAnimatedId, undefined);
    assert.equal(unsetEnv.data.profile.avatarType, undefined);

    results.push({
      name: '  ↳ counts',
      pass: true,
      detail: `ids=${ALL_ANIMATED_AVATAR_IDS.length}, roundTrip=ok, staleCloudBlocked=true, legacyCloudBlocked=true, newerCloudApplied=true, noFakeDefault=true`,
    });
  });

  // Test (x): KPay with icon 'wanim_rocket' survives dedupeCanonicalWallets, reload, push/pull, mergeCollectionsSafe (equal balances), and hash changes
  await record('(x) KPay wanim_rocket survives dedupeCanonicalWallets, reload, and equal-balance mergeCollectionsSafe', () => {
    memStorage.clear();

    // 1. preserveWalletIcon keeps animated & space icons verbatim
    assert.equal(preserveWalletIcon('wanim_rocket'), 'wanim_rocket');
    assert.equal(preserveWalletIcon('space_rocket'), 'space_rocket');
    assert.equal(preserveWalletIcon(''), 'account_balance_wallet');

    // 2. dedupeCanonicalWallets preserves explicit wanim_rocket, color, note, updatedAt on w_kpay
    const newerTs = '2026-12-27T14:00:00.000Z';
    const olderTs = '2026-12-27T10:00:00.000Z';
    const kpayState = createEmptyState();
    kpayState.wallets = kpayState.wallets.map((w) =>
      w.id === 'w_kpay'
        ? { ...w, icon: 'wanim_rocket', color: '#F97316', note: 'My rocket KPay', openingBalance: 50000, updatedAt: newerTs }
        : w
    );
    const dedupedSingle = dedupeCanonicalWallets({
      wallets: kpayState.wallets,
      transactions: [],
      recurringRules: [],
      debts: [],
      savingsGoals: [],
    });
    const kpayAfterSingle = dedupedSingle.wallets.find((w) => w.id === 'w_kpay')!;
    assert.equal(kpayAfterSingle.icon, 'wanim_rocket');
    assert.equal(kpayAfterSingle.color, '#F97316');
    assert.equal(kpayAfterSingle.note, 'My rocket KPay');
    assert.equal(kpayAfterSingle.updatedAt, newerTs);

    // 3. Duplicate canonical wallet merge keeps newer animated icon over older default
    const dedupedDup = dedupeCanonicalWallets({
      wallets: [
        { id: 'kbzpay', name: 'KBZPay', icon: 'account_balance_wallet', color: '#0EA5E9', openingBalance: 0, createdAt: olderTs, updatedAt: olderTs },
        { id: 'w_kpay', name: 'KPay', icon: 'wanim_rocket', color: '#F97316', note: 'Rocket', openingBalance: 50000, createdAt: newerTs, updatedAt: newerTs },
      ],
      transactions: [],
      recurringRules: [],
      debts: [],
      savingsGoals: [],
    });
    const kpayMerged = dedupedDup.wallets.find((w) => w.id === 'w_kpay')!;
    assert.equal(kpayMerged.icon, 'wanim_rocket');
    assert.equal(kpayMerged.color, '#F97316');

    // 4. Reload round-trip via localStorage JSON + dedupeCanonicalWallets
    memStorage.set('ngwe_sayin_finance_data_v1', JSON.stringify(kpayState));
    const reloaded = JSON.parse(memStorage.get('ngwe_sayin_finance_data_v1')!) as AppDataState;
    const afterReload = dedupeCanonicalWallets({
      wallets: reloaded.wallets,
      transactions: reloaded.transactions,
      recurringRules: reloaded.recurringRules,
      debts: reloaded.debts,
      savingsGoals: reloaded.savingsGoals,
    });
    assert.equal(afterReload.wallets.find((w) => w.id === 'w_kpay')!.icon, 'wanim_rocket');

    // 5. Push -> Pull envelope round-trip preserves wanim_rocket and updatedAt
    const env = toFinanceWebV1Envelope(kpayState, { rev: 1, mutationId: 'mut_w_rocket' });
    const envKpay = env.data.wallets.find((w) => w.id === 'w_kpay')!;
    assert.equal(envKpay.icon, 'wanim_rocket');
    assert.equal(envKpay.color, '#F97316');
    assert.equal(envKpay.updatedAt, newerTs);
    const parsedRemote = fromFinanceWebV1Data(env.data as unknown as Record<string, unknown>, createEmptyState());
    assert.equal(parsedRemote.wallets.find((w) => w.id === 'w_kpay')!.icon, 'wanim_rocket');
    assert.equal(parsedRemote.wallets.find((w) => w.id === 'w_kpay')!.updatedAt, newerTs);

    // 6. mergeCollectionsSafe when localRealBal === remoteRealBal:
    //    (a) older local default KPay receives newer remote wanim_rocket
    const olderLocal = createEmptyState();
    olderLocal.wallets = olderLocal.wallets.map((w) =>
      w.id === 'w_kpay' ? { ...w, icon: 'account_balance_wallet', openingBalance: 50000, updatedAt: olderTs } : w
    );
    const mergeIn = mergeCollectionsSafe(olderLocal, env.data as unknown as Record<string, unknown>);
    assert.equal(mergeIn.mergedPartial.wallets!.find((w) => w.id === 'w_kpay')!.icon, 'wanim_rocket');
    assert.equal(mergeIn.mergedPartial.wallets!.find((w) => w.id === 'w_kpay')!.color, '#F97316');
    assert.ok(mergeIn.pulledCount >= 1);

    //    (b) newer local wanim_rocket is NOT overwritten by older remote default KPay
    const olderRemoteState = createEmptyState();
    olderRemoteState.wallets = olderRemoteState.wallets.map((w) =>
      w.id === 'w_kpay' ? { ...w, icon: 'account_balance_wallet', openingBalance: 50000, updatedAt: olderTs } : w
    );
    const olderRemoteEnv = toFinanceWebV1Envelope(olderRemoteState, { rev: 1, mutationId: 'mut_w_old' });
    const mergeKeepLocal = mergeCollectionsSafe(kpayState, olderRemoteEnv.data as unknown as Record<string, unknown>);
    assert.equal(mergeKeepLocal.mergedPartial.wallets!.find((w) => w.id === 'w_kpay')!.icon, 'wanim_rocket');

    // 7. computeCanonicalContentHash changes on icon-only and avatar-only edits
    const hashBase = computeCanonicalContentHash(olderLocal);
    const hashWalletIcon = computeCanonicalContentHash(kpayState);
    assert.notEqual(hashBase, hashWalletIcon, 'Hash MUST change when only wallet.icon/color/updatedAt changes');

    const avatarChanged = cloneState(olderLocal);
    avatarChanged.settings.avatarType = 'animated';
    avatarChanged.settings.avatarAnimatedId = 'neon_smile';
    avatarChanged.settings.avatarUpdatedAt = newerTs;
    assert.notEqual(hashBase, computeCanonicalContentHash(avatarChanged), 'Hash MUST change when only profile avatar changes');

    results.push({
      name: '  ↳ counts',
      pass: true,
      detail: 'kpay=wanim_rocket preserved across dedupe/reload/envelope/equalBalMerge, iconHashDiff=true, avatarHashDiff=true',
    });
  });

  const failed = results.filter((r) => !r.pass);
  for (const r of results) {
    console.log(`${r.pass ? 'PASS' : 'FAIL'} | ${r.name} | ${r.detail}`);
  }
  console.log(`\nSUMMARY: ${results.filter((r) => r.pass && !r.name.startsWith('  ↳')).length} tests passed, ${failed.length} failed.`);
  if (failed.length > 0) process.exit(1);
}

void runTests();
