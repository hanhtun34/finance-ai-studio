import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createEmptyState, EMPTY_DEFAULT_WALLETS } from '../src/data/seedData';
import {
  LIGHT_CHECK_SELECT,
  SYNC_FOCUS_STALE_MS,
  SYNC_POLL_INTERVAL_MS,
  SYNC_PUSH_DEBOUNCE_MS,
  checkAndPullIfChanged,
  computeCanonicalContentHash,
  createPushDebouncer,
  extractPostgresChangesMeta,
  fetchSupabaseLightMeta,
  hasRemoteChanged,
  pushFinanceWebV1,
  recordLocalMutationId,
  shouldCheckOnFocus,
  shouldIgnoreRealtimeEvent,
  shouldSkipUnchangedPush,
  toFinanceWebV1Envelope,
  type RemoteLightMeta,
} from '../src/utils/supabaseSync';
import type { AuthSession, Transaction } from '../src/types';

// In-memory localStorage polyfill for Node test runtime (dummy data only; never writes to real Supabase)
const memStore = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => (memStore.has(k) ? memStore.get(k)! : null),
    setItem: (k: string, v: string) => {
      memStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      memStore.delete(k);
    },
    clear: () => memStore.clear(),
  },
});

const DUMMY_SESSION: AuthSession = {
  access_token: 'DUMMY_ACCESS_TOKEN',
  refresh_token: 'DUMMY_REFRESH_TOKEN',
  user: { id: 'DUMMY_USER_EGRESS', email: 'dummy@example.com' },
};

function makeDummyTx(id: string, amount: number): Transaction {
  return {
    id,
    type: 'expense',
    amount,
    walletId: 'w_cash',
    categoryId: 'c_food',
    date: '2026-12-30',
    time: '12:00',
    note: 'DUMMY egress test tx',
    tagIds: [],
    createdAt: '2026-12-30T05:00:00.000Z',
    updatedAt: '2026-12-30T05:00:00.000Z',
  };
}

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

async function run() {
  // (a) Unchanged rev/hash light check => 0 full pulls
  await test('(a) Unchanged rev/hash light check => 1 light request, 0 full pulls', async () => {
    const originalFetch = globalThis.fetch;
    let lightCalls = 0;
    let fullCalls = 0;

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('select=data%2Cupdated_at') || url.includes('select=data,updated_at')) {
        fullCalls += 1;
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('select=')) {
        lightCalls += 1;
        return new Response(
          JSON.stringify([
            {
              updated_at: '2026-12-30T10:00:00.000Z',
              rev: '5',
              hash: 'hash_v5',
              mutationId: 'mut_5',
              deviceId: 'dev_other',
              savedAt: '2026-12-30T10:00:00.000Z',
            },
          ]),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    }) as typeof fetch;

    try {
      const result = await checkAndPullIfChanged({
        session: DUMMY_SESSION,
        onSessionUpdate: () => {},
        baseline: { rev: 5, hash: 'hash_v5', savedAt: '2026-12-30T10:00:00.000Z' },
      });
      assert.equal(result.action, 'unchanged');
      assert.equal(result.row, null);
      assert.equal(lightCalls, 1);
      assert.equal(fullCalls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  // (b) Changed rev/hash => exactly 1 full pull (and first boot with no baseline => 1 full pull)
  await test('(b) Changed rev/hash or missing baseline => exactly 1 full pull', async () => {
    let lightCalls = 0;
    let fullCalls = 0;

    const fakeLight = async (): Promise<RemoteLightMeta> => {
      lightCalls += 1;
      return {
        exists: true,
        rev: 6,
        hash: 'hash_v6',
        updatedAt: '2026-12-30T11:00:00.000Z',
        savedAt: '2026-12-30T11:00:00.000Z',
        mutationId: 'mut_6',
        deviceId: 'dev_other',
        selectUsed: LIGHT_CHECK_SELECT,
      };
    };
    const fakeFull = async () => {
      fullCalls += 1;
      return { data: {}, updated_at: '2026-12-30T11:00:00.000Z' };
    };

    const changedRes = await checkAndPullIfChanged({
      session: DUMMY_SESSION,
      onSessionUpdate: () => {},
      baseline: { rev: 5, hash: 'hash_v5', savedAt: '2026-12-30T10:00:00.000Z' },
      fetchLightMeta: fakeLight,
      fetchFullRow: fakeFull,
    });
    assert.equal(changedRes.action, 'pulled');
    assert.equal(lightCalls, 1);
    assert.equal(fullCalls, 1);

    // No baseline yet (first login/boot) -> 1 full pull
    const firstBootRes = await checkAndPullIfChanged({
      session: DUMMY_SESSION,
      onSessionUpdate: () => {},
      baseline: null,
      fetchLightMeta: fakeLight,
      fetchFullRow: fakeFull,
    });
    assert.equal(firstBootRes.action, 'pulled');
    assert.equal(lightCalls, 2);
    assert.equal(fullCalls, 2);
  });

  // (b-extra) Light check HTTP 400 safely falls back to updated_at-only select
  await test('(b-extra) Light check HTTP 400 falls back to select=updated_at without pulling full data', async () => {
    const originalFetch = globalThis.fetch;
    const requestedUrls: string[] = [];

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      requestedUrls.push(url);
      if (requestedUrls.length === 1) {
        return new Response(JSON.stringify({ message: 'bad json path' }), { status: 400 });
      }
      return new Response(JSON.stringify([{ updated_at: '2026-12-30T10:00:00.000Z' }]), {
        status: 200,
      });
    }) as typeof fetch;

    try {
      const meta = await fetchSupabaseLightMeta(DUMMY_SESSION, () => {});
      assert.equal(meta.selectUsed, 'updated_at');
      assert.equal(meta.exists, true);
      assert.equal(hasRemoteChanged(meta, { savedAt: '2026-12-30T10:00:00.000Z' }), false);
      assert.equal(hasRemoteChanged(meta, { savedAt: '2026-12-30T09:00:00.000Z' }), true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  // (c) Focus within 60s => 0 requests
  await test('(c) Focus/visibility/online within 60s => 0 requests', async () => {
    const now = Date.UTC(2026, 11, 30, 12, 0, 0);
    const lastCheck = now - 30_000; // 30s ago
    let lightCalls = 0;
    let fullCalls = 0;

    if (shouldCheckOnFocus(lastCheck, now)) {
      await checkAndPullIfChanged({
        session: DUMMY_SESSION,
        onSessionUpdate: () => {},
        baseline: { rev: 5, hash: 'hash_v5' },
        fetchLightMeta: async () => {
          lightCalls += 1;
          return {
            exists: true,
            rev: 5,
            hash: 'hash_v5',
            updatedAt: null,
            savedAt: null,
            mutationId: null,
            deviceId: null,
            selectUsed: LIGHT_CHECK_SELECT,
          };
        },
        fetchFullRow: async () => {
          fullCalls += 1;
          return null;
        },
      });
    }

    assert.equal(SYNC_FOCUS_STALE_MS, 60_000);
    assert.equal(lightCalls, 0);
    assert.equal(fullCalls, 0);
  });

  // (d) Focus after >60s unchanged => light check only, 0 full pulls
  await test('(d) Focus after >60s unchanged => 1 light check, 0 full pulls', async () => {
    const now = Date.UTC(2026, 11, 30, 12, 2, 0);
    const lastCheck = now - 65_000; // 65s ago (>60s)
    let lightCalls = 0;
    let fullCalls = 0;

    if (shouldCheckOnFocus(lastCheck, now)) {
      const res = await checkAndPullIfChanged({
        session: DUMMY_SESSION,
        onSessionUpdate: () => {},
        baseline: { rev: 5, hash: 'hash_v5', savedAt: '2026-12-30T10:00:00.000Z' },
        fetchLightMeta: async () => {
          lightCalls += 1;
          return {
            exists: true,
            rev: 5,
            hash: 'hash_v5',
            updatedAt: '2026-12-30T10:00:00.000Z',
            savedAt: '2026-12-30T10:00:00.000Z',
            mutationId: 'mut_5',
            deviceId: 'dev_a',
            selectUsed: LIGHT_CHECK_SELECT,
          };
        },
        fetchFullRow: async () => {
          fullCalls += 1;
          return null;
        },
      });
      assert.equal(res.action, 'unchanged');
    }

    assert.equal(lightCalls, 1);
    assert.equal(fullCalls, 0);
  });

  // (e) Poll interval is 60s not 8s
  await test('(e) Poll interval is 60s (SYNC_POLL_INTERVAL_MS === 60000), not 8s', () => {
    assert.equal(SYNC_POLL_INTERVAL_MS, 60_000);
    assert.equal(SYNC_PUSH_DEBOUNCE_MS, 3_000);
    const ctxSrc = fs.readFileSync('src/context/FinanceContext.tsx', 'utf8');
    assert.match(ctxSrc, /\}, SYNC_POLL_INTERVAL_MS\);/);
    assert.equal(/\},\s*8000\);/.test(ctxSrc), false);
    assert.equal(/<\s*20000/.test(ctxSrc), false);
    assert.match(ctxSrc, /\}, SYNC_PUSH_DEBOUNCE_MS\);/);
  });

  // (f) Several rapid edits => 1 debounced push (latest state only, single in-flight)
  await test('(f) Several rapid edits => 1 debounced push with latest state only', async () => {
    const pushedValues: number[] = [];
    const debouncer = createPushDebouncer<number>(async (val) => {
      pushedValues.push(val);
    }, 40);

    debouncer.schedule(1);
    debouncer.schedule(2);
    debouncer.schedule(3);
    debouncer.schedule(4);

    await new Promise((r) => setTimeout(r, 90));
    assert.deepEqual(pushedValues, [4]);

    // In-flight coalescing: multiple schedules while busy coalesce into 1 follow-up with newest value
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const seqPushes: number[] = [];
    const inFlightDebouncer = createPushDebouncer<number>(async (val) => {
      seqPushes.push(val);
      if (val === 10) await firstGate;
    }, 25);

    inFlightDebouncer.schedule(10);
    await new Promise((r) => setTimeout(r, 40)); // first push now in-flight
    assert.equal(inFlightDebouncer.isInFlight(), true);
    inFlightDebouncer.schedule(11);
    inFlightDebouncer.schedule(12);
    inFlightDebouncer.schedule(13);
    releaseFirst();
    await new Promise((r) => setTimeout(r, 70));
    assert.deepEqual(seqPushes, [10, 13]);
  });

  // (g) Unchanged hash => 0 pushes
  await test('(g) Unchanged canonical content hash => 0 pushes', async () => {
    const state = createEmptyState();
    state.transactions = [makeDummyTx('tx_1', 5000)];
    const contentHash = computeCanonicalContentHash(state);
    assert.equal(shouldSkipUnchangedPush(contentHash, contentHash), true);

    const existingEnvelope = toFinanceWebV1Envelope(state, { rev: 2, mutationId: 'mut_2' });
    const existingRow = {
      data: { finance_web_v1: existingEnvelope },
      updated_at: existingEnvelope.savedAt,
    };

    const originalFetch = globalThis.fetch;
    let writeCalls = 0;
    globalThis.fetch = (async () => {
      writeCalls += 1;
      throw new Error('Should not write when hash is unchanged');
    }) as typeof fetch;

    try {
      const res = await pushFinanceWebV1(DUMMY_SESSION, () => {}, state, existingRow, {
        expectedRev: 2,
      });
      assert.equal(res.skippedUnchanged, true);
      assert.equal(writeCalls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  // (h) Realtime own-echo / same-rev => 0 pulls; other-device new rev => 1 pull
  await test('(h) Realtime own-echo / same-rev => 0 pulls, other-device new rev => 1 pull', () => {
    const selfDev = 'dev_self';
    const baseline = { rev: 10, hash: 'hash_10' };

    // Own device echo -> ignore
    assert.equal(
      shouldIgnoreRealtimeEvent(
        { source: 'broadcast', deviceId: selfDev, rev: 11, hash: 'hash_11' },
        selfDev,
        baseline
      ),
      true
    );

    // Own mutation echo -> ignore
    recordLocalMutationId('mut_own_99');
    assert.equal(
      shouldIgnoreRealtimeEvent(
        { source: 'postgres_changes', deviceId: 'dev_other', mutationId: 'mut_own_99', rev: 11, hash: 'hash_11' },
        selfDev,
        baseline
      ),
      true
    );

    // Same hash -> ignore
    assert.equal(
      shouldIgnoreRealtimeEvent(
        { source: 'broadcast', deviceId: 'dev_other', rev: 11, hash: 'hash_10' },
        selfDev,
        baseline
      ),
      true
    );

    // Same or older rev (no hash) -> ignore
    assert.equal(
      shouldIgnoreRealtimeEvent(
        { source: 'postgres_changes', deviceId: 'dev_other', rev: 10 },
        selfDev,
        baseline
      ),
      true
    );
    assert.equal(
      shouldIgnoreRealtimeEvent(
        { source: 'postgres_changes', deviceId: 'dev_other', rev: 9 },
        selfDev,
        baseline
      ),
      true
    );

    // Other device with new rev/hash -> DO pull (not ignored)
    assert.equal(
      shouldIgnoreRealtimeEvent(
        { source: 'postgres_changes', deviceId: 'dev_other', rev: 11, hash: 'hash_11' },
        selfDev,
        baseline
      ),
      false
    );

    // Verify extractPostgresChangesMeta parses real Supabase postgres_changes shape
    const parsed = extractPostgresChangesMeta({
      data: {
        table: 'ai_studio_sync',
        type: 'UPDATE',
        record: {
          updated_at: '2026-12-30T12:00:00.000Z',
          data: {
            finance_web_v1: {
              rev: 12,
              hash: 'hash_12',
              deviceId: 'dev_other',
              mutationId: 'mut_other_12',
            },
          },
        },
      },
    });
    assert.equal(parsed.rev, 12);
    assert.equal(parsed.hash, 'hash_12');
    assert.equal(parsed.deviceId, 'dev_other');
    assert.equal(parsed.mutationId, 'mut_other_12');
  });

  // Invariants
  await test('Invariants: 4 wallets, SW v35 synced, BLOCK_NONE, seedData & pages workflow intact', () => {
    assert.deepEqual(
      EMPTY_DEFAULT_WALLETS.map((w) => w.name),
      ['ငွေသား', 'KPay', 'Wave', 'ဘဏ်']
    );
    assert.equal(createEmptyState().demoStatus, 'none');
    assert.match(fs.readFileSync('public/sw.js', 'utf8'), /ngwe-sayin-finance-v35/);
    assert.match(fs.readFileSync('src/main.tsx', 'utf8'), /ngwe-sayin-finance-v35/);
    assert.match(fs.readFileSync('server.ts', 'utf8'), /BLOCK_NONE/);
    assert.equal(fs.existsSync('src/data/seedData.ts'), true);
    assert.equal(fs.existsSync('.github/workflows/pages.yml'), true);
    assert.match(fs.readFileSync('.gitignore', 'utf8'), /!src\/data\/seedData\.ts/);
  });

  console.log(`\nALL ${passed} EGRESS OPTIMIZATION TESTS PASSED`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
