import type { AppDataState, SyncErrorReason, SyncQueueItem } from '../types';

export const NON_SYNCABLE_ENTITY_IDS = new Set([
  'demo_data',
  'demo_load',
  'sync_conflict',
  'sync_conflict_backup',
  'sync_ai_decision',
]);

const SPECIAL_REAL_ENTITY_IDS = new Set([
  'bulk_tx',
  'csv_import',
  'json_import',
  'profile_settings',
  'sync_backup_restore',
]);

export interface ReconcileSyncQueueResult {
  queue: SyncQueueItem[];
  removedCount: number;
  keptRealCount: number;
  removedReasons: {
    meta: number;
    dummy: number;
    orphan: number;
    duplicate: number;
  };
}

export type SyncQueueableState = Pick<
  AppDataState,
  | 'syncQueue'
  | 'wallets'
  | 'transactions'
  | 'debts'
  | 'recurringRules'
  | 'budgets'
  | 'savingsGoals'
  | 'categories'
  | 'tags'
  | 'tombstones'
>;

export function isDemoOrDummyQueueId(entityId: string | undefined | null): boolean {
  if (!entityId) return false;
  const id = String(entityId).trim();
  return /^(demo_|dummy_|test_demo_)/i.test(id);
}

export function isNonSyncableMetaQueueItem(item: Pick<SyncQueueItem, 'entityType' | 'entityId'>): boolean {
  const entityId = String(item.entityId || '').trim();
  if (!entityId) return true;
  if (NON_SYNCABLE_ENTITY_IDS.has(entityId)) return true;
  if (isDemoOrDummyQueueId(entityId)) return true;
  return false;
}

function getCollectionKeyForEntityType(
  entityType: string
):
  | 'wallets'
  | 'transactions'
  | 'debts'
  | 'recurringRules'
  | 'budgets'
  | 'savingsGoals'
  | 'categories'
  | 'tags'
  | null {
  switch (entityType) {
    case 'wallet':
      return 'wallets';
    case 'transaction':
      return 'transactions';
    case 'debt':
      return 'debts';
    case 'recurring':
      return 'recurringRules';
    case 'budget':
      return 'budgets';
    case 'goal':
      return 'savingsGoals';
    case 'category':
      return 'categories';
    case 'tag':
      return 'tags';
    default:
      return null;
  }
}

/**
 * Safely reconciles the pending syncQueue:
 * - Removes non-syncable meta entries (demo_load, demo_data, sync_conflict*, sync_ai_decision)
 * - Removes dummy/demo-only entries (and create/update entries targeting isDemo records)
 * - Removes orphan non-delete entries whose target record no longer exists (unless delete with tombstone)
 * - Deduplicates multiple edits to the same (entityType, entityId), keeping the newest mutation
 * NEVER drops real unsynced user mutations.
 */
export function reconcileSyncQueue(state: SyncQueueableState): ReconcileSyncQueueResult {
  const rawQueue = Array.isArray(state.syncQueue) ? state.syncQueue : [];
  const removedReasons = { meta: 0, dummy: 0, orphan: 0, duplicate: 0 };

  if (rawQueue.length === 0) {
    return { queue: [], removedCount: 0, keptRealCount: 0, removedReasons };
  }

  const recordMapByColl = {
    wallets: new Map(state.wallets.map((r) => [r.id, r as { id: string; isDemo?: boolean }])),
    transactions: new Map(state.transactions.map((r) => [r.id, r as { id: string; isDemo?: boolean }])),
    debts: new Map(state.debts.map((r) => [r.id, r as { id: string; isDemo?: boolean }])),
    recurringRules: new Map(state.recurringRules.map((r) => [r.id, r as { id: string; isDemo?: boolean }])),
    budgets: new Map(state.budgets.map((r) => [r.id, r as { id: string; isDemo?: boolean }])),
    savingsGoals: new Map(state.savingsGoals.map((r) => [r.id, r as { id: string; isDemo?: boolean }])),
    categories: new Map(state.categories.map((r) => [r.id, r as { id: string; isDemo?: boolean }])),
    tags: new Map(state.tags.map((r) => [r.id, r as { id: string; isDemo?: boolean }])),
  };
  const tombstones = state.tombstones || {};

  // Walk newest-first so deduplication keeps the latest mutation per (entityType, entityId)
  const seenKeys = new Set<string>();
  const keptReversed: SyncQueueItem[] = [];

  for (let i = rawQueue.length - 1; i >= 0; i--) {
    const item = rawQueue[i];
    if (!item || typeof item !== 'object') {
      removedReasons.orphan += 1;
      continue;
    }
    const entityId = String(item.entityId || '').trim();
    if (!entityId) {
      removedReasons.orphan += 1;
      continue;
    }
    if (NON_SYNCABLE_ENTITY_IDS.has(entityId)) {
      removedReasons.meta += 1;
      continue;
    }
    if (isDemoOrDummyQueueId(entityId)) {
      removedReasons.dummy += 1;
      continue;
    }

    const coll = getCollectionKeyForEntityType(item.entityType);
    if (coll && !SPECIAL_REAL_ENTITY_IDS.has(entityId)) {
      const existing = recordMapByColl[coll].get(entityId);
      if (item.action === 'delete') {
        const hasTombstone = Boolean(tombstones[`${coll}:${entityId}`]);
        if (existing) {
          // Record still exists locally (e.g., undone delete or re-created) -> stale delete queue item
          removedReasons.orphan += 1;
          continue;
        }
        if (!hasTombstone) {
          // Deleted item without a tombstone (likely already cleaned or demo/orphan)
          removedReasons.orphan += 1;
          continue;
        }
      } else {
        // create / update / import
        if (!existing) {
          // Orphan entry: target record no longer exists locally and this isn't a delete
          removedReasons.orphan += 1;
          continue;
        }
        if (existing.isDemo) {
          // Demo records are never synced to cloud
          removedReasons.dummy += 1;
          continue;
        }
      }
    }

    const dedupeKey = `${item.entityType}:${entityId}`;
    if (seenKeys.has(dedupeKey)) {
      removedReasons.duplicate += 1;
      continue;
    }
    seenKeys.add(dedupeKey);
    keptReversed.push(item);
  }

  const queue = keptReversed.reverse();
  const removedCount = rawQueue.length - queue.length;
  return {
    queue,
    removedCount,
    keptRealCount: queue.length,
    removedReasons,
  };
}

/**
 * Enqueues a sync mutation while ignoring non-syncable meta/demo IDs
 * and deduplicating redundant entries for the same (entityType, entityId).
 */
export function enqueueSyncItem(currentQueue: SyncQueueItem[], item: SyncQueueItem): SyncQueueItem[] {
  if (isNonSyncableMetaQueueItem(item)) {
    return currentQueue;
  }
  const key = `${item.entityType}:${item.entityId}`;
  const filtered = currentQueue.filter((q) => `${q.entityType}:${q.entityId}` !== key);
  return [...filtered, item];
}

/**
 * Removes only queue items whose IDs were acknowledged as part of a successful cloud sync snapshot.
 * Any brand-new real mutation queued while the push was in flight is preserved safely.
 */
export function ackSyncedQueueItems(
  currentQueue: SyncQueueItem[],
  ackedIds: ReadonlySet<string>
): SyncQueueItem[] {
  if (!ackedIds || ackedIds.size === 0) return currentQueue;
  return currentQueue.filter((item) => !ackedIds.has(item.id));
}

export function getSyncErrorReasonTitle(
  reason: SyncErrorReason | null | undefined,
  lang: 'my' | 'en'
): string | null {
  switch (reason) {
    case 'network':
      return lang === 'en' ? 'Offline / Network error' : 'အင်တာနက် / အော့ဖ်လိုင်း ပြဿနာ';
    case 'auth':
      return lang === 'en' ? 'Login expired / Auth failed' : 'အကောင့်ဝင်ရောက်မှု သက်တမ်းကုန်ဆုံး / မှားယွင်း';
    case 'server':
      return lang === 'en' ? 'Cloud server error (5xx)' : 'Cloud ဆာဗာ ယာယီအမှား (5xx)';
    case 'not_found':
      return lang === 'en' ? 'No cloud backup found' : 'Cloud တွင် ဒေတာ မတွေ့ပါ';
    case 'format':
      return lang === 'en' ? 'Invalid cloud data format' : 'ဒေတာပုံစံ မမှန်ကန်ပါ';
    case 'conflict':
      return lang === 'en' ? 'Sync conflict detected' : 'Cloud နှင့် ဒေတာ ပဋိပက္ခ ဖြစ်နေသည်';
    case 'oversight':
      return lang === 'en' ? 'Blocked by security oversight' : 'လုံခြုံရေး စစ်ဆေးမှုဖြင့် တားဆီးထားသည်';
    case 'config':
      return lang === 'en' ? 'Supabase config missing' : 'Supabase ချိတ်ဆက်မှု ဆက်တင် မပြည့်စုံပါ';
    case 'unknown':
      return lang === 'en' ? 'Sync failed' : 'Sync မအောင်မြင်ပါ';
    default:
      return null;
  }
}
