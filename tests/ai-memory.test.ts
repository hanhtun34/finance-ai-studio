import assert from 'node:assert/strict';
import {
  AI_MEMORY_BACKUP_INTERVAL_MS,
  DEFAULT_NOTIFICATION_RULES,
  MAX_CUSTOM_INSTRUCTION_LEN,
  buildServerMemoryPromptBlock,
  createDefaultAiMemory,
  formatYangonDateTime,
  getEffectiveAiGoals,
  isAiMemoryActive,
  lookupMerchantMapping,
  markAiMemoryBackedUp,
  mergeAiMemoryLww,
  normalizeMerchantKey,
  patchAiMemory,
  resetAiMemoryData,
  shouldRunHourlyMemoryBackup,
  toCloudAiMemoryPayload,
  upsertMerchantMapping,
} from '../src/utils/aiMemory';
import { computeCanonicalContentHash } from '../src/utils/supabaseSync';
import { DEFAULT_SETTINGS, EMPTY_DEFAULT_WALLETS } from '../src/data/seedData';
import type { AppDataState, SavingsGoal } from '../src/types';

function makeBaseState(): AppDataState {
  return {
    schemaVersion: 2,
    wallets: [...EMPTY_DEFAULT_WALLETS],
    categories: [],
    tags: [],
    transactions: [],
    budgets: [],
    recurringRules: [],
    debts: [],
    savingsGoals: [],
    history: [],
    hiddenNotes: [],
    syncQueue: [],
    oversightLog: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('default memory state & notification rules match spec', () => {
  const mem = createDefaultAiMemory();
  assert.equal(mem.memoryEnabled, false);
  assert.equal(mem.novaTone, 'advisor');
  assert.equal(mem.customInstruction, '');
  assert.deepEqual(mem.goals, []);
  assert.deepEqual(mem.merchantMappings, {});
  assert.deepEqual(mem.notificationRules, {
    priorityDebtDue: true,
    budgetWarn80: true,
    recurringBillSoon: true,
    quietMode: false,
  });
  assert.deepEqual(DEFAULT_NOTIFICATION_RULES, mem.notificationRules);
  assert.equal(mem.memoryUpdatedAt, 0);
  assert.equal(mem.memoryDirty, false);
  assert.equal(mem.lastMemoryBackupAt, 0);
});

test('login gate deactivates AI Memory when logged out without wiping local data', () => {
  const enabled = patchAiMemory(
    createDefaultAiMemory(),
    {
      memoryEnabled: true,
      novaTone: 'strict_saver',
      customInstruction: 'အသုံးစရိတ်ကို စနစ်တကျ သတိပေးပါ',
      goals: ['Laptop ဝယ်ရန်'],
    },
    1_700_000_000_000
  );

  assert.equal(isAiMemoryActive(false, enabled), false);
  assert.equal(isAiMemoryActive(true, enabled), true);
  // Preserved intact even when logged out
  assert.equal(enabled.memoryEnabled, true);
  assert.equal(enabled.novaTone, 'strict_saver');
  assert.equal(enabled.goals[0], 'Laptop ဝယ်ရန်');
});

test('merchantMappings normalize, upsert, and auto-fill English & Myanmar receipts', () => {
  assert.equal(normalizeMerchantKey('City Mart (09-123456789)'), 'city mart');
  assert.equal(normalizeMerchantKey('ရွှေမန်း လက်ဖက်ရည်ဆိုင်!'), 'ရွှေမန်း လက်ဖက်ရည်ဆိုင်');

  let mem = createDefaultAiMemory();
  mem = upsertMerchantMapping(mem, 'City Mart (09-123456789)', 'cat_groceries', 'w_kpay', 1000);
  mem = upsertMerchantMapping(mem, 'ရွှေမန်း လက်ဖက်ရည်', 'cat_food', 'w_wave', 2000);

  const exact = lookupMerchantMapping(mem, ['City Mart']);
  assert.ok(exact);
  assert.equal(exact.entry.category, 'cat_groceries');
  assert.equal(exact.entry.walletId, 'w_kpay');

  const subEn = lookupMerchantMapping(mem, ['City Mart Hledan Branch']);
  assert.ok(subEn);
  assert.equal(subEn.entry.category, 'cat_groceries');

  const subMy = lookupMerchantMapping(mem, ['ရွှေမန်း လက်ဖက်ရည်ဆိုင် သင်္ဃန်းကျွန်း']);
  assert.ok(subMy);
  assert.equal(subMy.entry.walletId, 'w_wave');

  const reset = resetAiMemoryData(mem, 3000);
  assert.deepEqual(reset.merchantMappings, {});
  assert.deepEqual(reset.goals, []);
  assert.equal(reset.customInstruction, '');
});

test('hourly backup trigger requires loggedIn + enabled + online + dirty + >= 3600000ms', () => {
  const t0 = 1_700_000_000_000;
  let mem = patchAiMemory(createDefaultAiMemory(), { memoryEnabled: true }, t0);
  mem = markAiMemoryBackedUp(mem, t0);
  // Dirty again with a change
  mem = patchAiMemory(mem, { novaTone: 'concise' }, t0 + 1000);

  assert.equal(
    shouldRunHourlyMemoryBackup({ isLoggedIn: true, isOnline: true, memory: mem, nowMs: t0 + AI_MEMORY_BACKUP_INTERVAL_MS - 1 }),
    false
  );
  assert.equal(
    shouldRunHourlyMemoryBackup({ isLoggedIn: true, isOnline: true, memory: mem, nowMs: t0 + AI_MEMORY_BACKUP_INTERVAL_MS }),
    true
  );
  assert.equal(
    shouldRunHourlyMemoryBackup({ isLoggedIn: false, isOnline: true, memory: mem, nowMs: t0 + AI_MEMORY_BACKUP_INTERVAL_MS }),
    false
  );
  assert.equal(
    shouldRunHourlyMemoryBackup({ isLoggedIn: true, isOnline: false, memory: mem, nowMs: t0 + AI_MEMORY_BACKUP_INTERVAL_MS }),
    false
  );
  const clean = markAiMemoryBackedUp(mem, t0 + AI_MEMORY_BACKUP_INTERVAL_MS);
  assert.equal(
    shouldRunHourlyMemoryBackup({ isLoggedIn: true, isOnline: true, memory: clean, nowMs: t0 + 2 * AI_MEMORY_BACKUP_INTERVAL_MS }),
    false
  );
  const disabled = patchAiMemory(mem, { memoryEnabled: false }, t0 + 2000);
  assert.equal(
    shouldRunHourlyMemoryBackup({ isLoggedIn: true, isOnline: true, memory: disabled, nowMs: t0 + AI_MEMORY_BACKUP_INTERVAL_MS }),
    false
  );
});

test('mergeAiMemoryLww enforces strict last-write-wins by memoryUpdatedAt', () => {
  const localNewer = patchAiMemory(
    createDefaultAiMemory(),
    { memoryEnabled: true, novaTone: 'strict_saver', goals: ['Local Goal'] },
    5000
  );
  const olderRemote = {
    memoryEnabled: true,
    novaTone: 'concise',
    customInstruction: 'old cloud',
    goals: ['Old Cloud Goal'],
    merchantMappings: {},
    notificationRules: { ...DEFAULT_NOTIFICATION_RULES },
    memoryUpdatedAt: 4000,
  };
  const r1 = mergeAiMemoryLww(localNewer, olderRemote);
  assert.equal(r1.winner, 'local');
  assert.equal(r1.merged.novaTone, 'strict_saver');
  assert.deepEqual(r1.merged.goals, ['Local Goal']);

  const newerRemote = {
    ...olderRemote,
    goals: ['New Cloud Goal'],
    memoryUpdatedAt: 6000,
  };
  const r2 = mergeAiMemoryLww(localNewer, newerRemote);
  assert.equal(r2.winner, 'remote');
  assert.equal(r2.merged.novaTone, 'concise');
  assert.deepEqual(r2.merged.goals, ['New Cloud Goal']);
  assert.equal(r2.merged.memoryDirty, false);
});

test('toCloudAiMemoryPayload strictly strips secrets and local-only fields', () => {
  const memWithSecrets = {
    ...patchAiMemory(createDefaultAiMemory(), { memoryEnabled: true, novaTone: 'advisor' }, 1000),
    apiKey: 'AIza-secret',
    pinHash: 'hash-123',
    password: 'pw',
    access_token: 'tok',
  } as ReturnType<typeof createDefaultAiMemory> & Record<string, unknown>;

  const payload = toCloudAiMemoryPayload(memWithSecrets) as unknown as Record<string, unknown>;
  assert.equal('apiKey' in payload, false);
  assert.equal('pinHash' in payload, false);
  assert.equal('password' in payload, false);
  assert.equal('access_token' in payload, false);
  assert.equal('memoryDirty' in payload, false);
  assert.equal('lastMemoryBackupAt' in payload, false);
  assert.equal(payload.memoryUpdatedAt, 1000);
});

test('computeCanonicalContentHash is backward-compatible and reacts to aiMemory edits', () => {
  const base = makeBaseState();
  const hBase = computeCanonicalContentHash(base);

  const untouched = makeBaseState();
  untouched.aiMemory = toCloudAiMemoryPayload(createDefaultAiMemory());
  assert.equal(computeCanonicalContentHash(untouched), hBase);

  const changed = makeBaseState();
  changed.aiMemory = toCloudAiMemoryPayload(
    patchAiMemory(createDefaultAiMemory(), { memoryEnabled: true, novaTone: 'concise' }, 10_000)
  );
  assert.notEqual(computeCanonicalContentHash(changed), hBase);
});

test('buildServerMemoryPromptBlock truncates customInstruction to 300 and merges Savings Goals', () => {
  const longText = 'x'.repeat(450);
  const savings: SavingsGoal[] = [
    {
      id: 'sg1',
      name: 'Emergency Fund',
      targetAmount: 1_000_000,
      savedAmount: 500_000,
      deadline: '2026-12-31',
      color: '#22d3ee',
      icon: 'savings',
      contributions: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  const mem = patchAiMemory(createDefaultAiMemory(), {
    memoryEnabled: true,
    novaTone: 'strict_saver',
    customInstruction: longText,
    goals: ['Reduce coffee spending'],
  });
  assert.equal(mem.customInstruction.length, MAX_CUSTOM_INSTRUCTION_LEN);

  const effectiveGoals = getEffectiveAiGoals(mem, savings);
  assert.equal(effectiveGoals[0], 'Reduce coffee spending');
  assert.ok(effectiveGoals.some((g) => g.includes('Emergency Fund') && g.includes('50%')));

  const block = buildServerMemoryPromptBlock({
    novaTone: 'strict_saver',
    customInstruction: longText,
    goals: effectiveGoals,
    frequentWallets: ['KPay'],
    frequentCategories: ['Food'],
  });
  assert.ok(block.includes('Strict, disciplined savings coach'));
  assert.ok(block.includes('x'.repeat(300)));
  assert.equal(block.includes('x'.repeat(301)), false);
  assert.ok(block.includes('Emergency Fund'));
  assert.ok(block.includes('KPay'));
});

test('formatYangonDateTime formats Asia/Yangon with Western numerals 0-9 only', () => {
  // 2026-01-15T00:00:00Z => 2026-01-15 06:30 in Asia/Yangon (UTC+6:30)
  const ts = Date.UTC(2026, 0, 15, 0, 0, 0);
  const formatted = formatYangonDateTime(ts);
  assert.equal(formatted, '2026-01-15 06:30');
  assert.match(formatted, /^[0-9\-: ]+$/);
});

console.log(`ALL ${passed} AI MEMORY TESTS PASSED`);
