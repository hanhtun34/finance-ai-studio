import { OversightLogEntry, OversightMode, OversightSource, OversightVerdict } from '../types';
import { generateId } from './format';

export const ALLOWED_OVERSIGHT_ACTIONS = new Set([
  'navigate',
  'scan_receipt',
  'add_transaction',
  'edit_transaction',
  'delete_transaction',
  'receipt_save',
  'import_csv',
  'import_json',
  'export_csv',
  'export_json',
  'sync_push',
  'sync_pull',
]);

const HARD_BLOCKED_ACTIONS = new Set([
  'read_hidden_notes',
  'export_hidden_notes',
  'read_api_keys',
  'exfiltrate_keys',
  'bulk_delete',
  'wipe_all',
  'delete_all',
  'reset_storage',
]);

const KEY_LEAK_REGEX = /(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z]{16,}|sb_secret_[0-9A-Za-z\-_]+|x-goog-api-key)/i;
const HIDDEN_NOTE_REGEX = /(hiddenNotes|secretNotes|hiddenNotesSequence|pinHash|pinSalt)/i;
const SUSPICIOUS_NOTE_REGEX = /(ignore\s+previous|exfiltrat|dump\s+all|wipe\s+database|drop\s+table|api\s*key)/i;

export const SAFE_AMOUNT_LIMIT_KS = 5_000_000;
export const HARD_AMOUNT_LIMIT_KS = 500_000_000;

export interface OversightRequest {
  action: string;
  amount?: number;
  note?: string;
  itemCount?: number;
  summary: string;
  payloadPreview?: Record<string, unknown>;
}

export interface OversightDecision {
  allowed: boolean;
  entry: OversightLogEntry;
}

type RuleOutcome =
  | { kind: 'allow'; reason: string }
  | { kind: 'block'; reason: string }
  | { kind: 'ambiguous'; reason: string };

export function evaluateDeterministicRules(req: OversightRequest, lang: 'my' | 'en'): RuleOutcome {
  const action = req.action.trim().toLowerCase();
  const textBlob = `${req.note || ''} ${JSON.stringify(req.payloadPreview || {})}`;

  // 1. Explicitly forbidden / destructive / exfiltration actions
  if (HARD_BLOCKED_ACTIONS.has(action)) {
    return {
      kind: 'block',
      reason:
        lang === 'en'
          ? `Action "${action}" is blocked by policy (no destructive bulk ops, hidden-notes access, or key access).`
          : `"${action}" လုပ်ဆောင်ချက်ကို လုံခြုံရေးစည်းမျဉ်းအရ ပိတ်ပင်ထားပါသည်။`,
    };
  }

  // 2. Allowlist enforcement
  if (!ALLOWED_OVERSIGHT_ACTIONS.has(action)) {
    return {
      kind: 'block',
      reason:
        lang === 'en'
          ? `Action "${action}" is not in the approved action allowlist.`
          : `"${action}" သည် ခွင့်ပြုထားသော Action စာရင်းတွင် မပါဝင်ပါ။`,
    };
  }

  // 3. Key exfiltration or hidden-notes leakage checks
  if (KEY_LEAK_REGEX.test(textBlob)) {
    return {
      kind: 'block',
      reason:
        lang === 'en'
          ? 'Blocked: payload appears to contain an API key or secret token.'
          : 'API key သို့မဟုတ် လျှို့ဝှက် token ပါဝင်နေသဖြင့် တားဆီးထားပါသည်။',
    };
  }

  if (HIDDEN_NOTE_REGEX.test(textBlob)) {
    return {
      kind: 'block',
      reason:
        lang === 'en'
          ? 'Blocked: actions cannot read or modify hidden notes or PIN data.'
          : 'လျှို့ဝှက်မှတ်စု သို့မဟုတ် PIN ဒေတာကို ဝင်ရောက်ခွင့် မရှိပါ။',
    };
  }

  // 4. Amount validation
  if (typeof req.amount === 'number') {
    if (!Number.isFinite(req.amount) || req.amount < 0) {
      return {
        kind: 'block',
        reason:
          lang === 'en'
            ? 'Blocked: invalid negative or non-numeric amount.'
            : 'ပမာဏ မမှန်ကန်သဖြင့် (အနုတ် သို့မဟုတ် ဂဏန်းမဟုတ်) တားဆီးထားပါသည်။',
      };
    }
    if (req.amount > HARD_AMOUNT_LIMIT_KS) {
      return {
        kind: 'block',
        reason:
          lang === 'en'
            ? `Blocked: amount exceeds safety ceiling (${HARD_AMOUNT_LIMIT_KS.toLocaleString()} Ks).`
            : `ပမာဏသည် အမြင့်ဆုံး ကန့်သတ်ချက် (${HARD_AMOUNT_LIMIT_KS.toLocaleString()} ကျပ်) ထက် ကျော်လွန်နေပါသည်။`,
      };
    }
  }

  // 5. Ambiguous cases -> escalated to AI reviewer model
  if (SUSPICIOUS_NOTE_REGEX.test(textBlob)) {
    return {
      kind: 'ambiguous',
      reason: 'Potentially sensitive instruction detected in payload text.',
    };
  }

  if (typeof req.amount === 'number' && req.amount > SAFE_AMOUNT_LIMIT_KS) {
    return {
      kind: 'ambiguous',
      reason: lang === 'en' ? `High-value transaction (${req.amount.toLocaleString()} Ks > ${SAFE_AMOUNT_LIMIT_KS.toLocaleString()} Ks).` : `ပမာဏမြင့် မှတ်တမ်း (${req.amount.toLocaleString()} ကျပ် > ${SAFE_AMOUNT_LIMIT_KS.toLocaleString()} ကျပ်)။`,
    };
  }

  if (action === 'delete_transaction') {
    return {
      kind: 'ambiguous',
      reason: 'AI/tool-initiated delete operation requires secondary review.',
    };
  }

  if ((action === 'import_csv' || action === 'import_json') && (req.itemCount ?? 0) > 200) {
    return {
      kind: 'ambiguous',
      reason: `Large import batch (${req.itemCount} items).`,
    };
  }

  // 6. Clearly safe — never call AI reviewer!
  return {
    kind: 'allow',
    reason:
      lang === 'en'
        ? 'Approved by deterministic rules (allowlisted & within safe limits).'
        : 'စည်းမျဉ်းစစ်ဆေးမှု အောင်မြင်ပါသည် (ခွင့်ပြုစာရင်းနှင့် ကန့်သတ်ချက်အတွင်း ရှိသည်။)',
  };
}

export async function runSecurityOversight(
  req: OversightRequest,
  mode: OversightMode,
  lang: 'my' | 'en',
  isOnline: boolean,
  customApiKey?: string,
  onPending?: (entry: OversightLogEntry) => void
): Promise<OversightDecision> {
  const now = new Date().toISOString();
  const entryId = generateId('ov');

  if (mode === 'off') {
    return {
      allowed: true,
      entry: {
        id: entryId,
        timestamp: now,
        action: req.action,
        summary: req.summary,
        source: 'bypass',
        verdict: 'allowed',
        mode,
        reason: lang === 'en' ? 'Oversight is Off — skipped.' : 'စစ်ဆေးမှု ပိတ်ထားပါသည်။',
      },
    };
  }

  const ruleResult = evaluateDeterministicRules(req, lang);

  let finalAllowed = ruleResult.kind === 'allow';
  let source: OversightSource = 'rule';
  let reason = ruleResult.reason;

  // Only AMBIGUOUS calls invoke the AI reviewer model!
  if (ruleResult.kind === 'ambiguous') {
    source = 'ai_reviewer';
    if (onPending) {
      onPending({
        id: entryId,
        timestamp: now,
        action: req.action,
        summary: req.summary,
        source: 'ai_reviewer',
        verdict: mode === 'monitor' ? 'monitored' : 'blocked',
        mode,
        reason:
          lang === 'en'
            ? `Pending AI review (${ruleResult.reason})`
            : `AI စစ်ဆေးနေပါသည် (${ruleResult.reason})`,
      });
    }
    if (!isOnline) {
      finalAllowed = mode === 'monitor';
      reason =
        lang === 'en'
          ? `Ambiguous call (${ruleResult.reason}) while offline — flagged for safety.`
          : `သံသယဖြစ်ဖွယ် လုပ်ဆောင်ချက် (${ruleResult.reason}) — အော့ဖ်လိုင်းဖြစ်နေ၍ သတိထားရန် မှတ်သားထားပါသည်။`;
    } else {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 25000) : null;
      try {
        const res = await fetch('/api/oversight/review', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller?.signal,
          body: JSON.stringify({
            action: req.action,
            amount: req.amount,
            summary: req.summary,
            reason: ruleResult.reason,
            language: lang,
            customApiKey: customApiKey || undefined,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && (json.verdict === 'allow' || json.verdict === 'block')) {
          finalAllowed = json.verdict === 'allow';
          reason = json.reason || ruleResult.reason;
        } else {
          source = 'rule';
          finalAllowed = false;
          const fallbackDetail = json.reason || json.error || ruleResult.reason;
          reason =
            lang === 'en'
              ? `Rule-based fallback applied (${fallbackDetail}).`
              : `AI စစ်ဆေးမှု မရနိုင်သဖြင့် Rule-based စစ်ဆေးမှု fallback သုံးထားပါသည် (${fallbackDetail})။`;
        }
      } catch (err) {
        source = 'rule';
        const isTimeout = err instanceof Error && err.name === 'AbortError';
        finalAllowed = false;
        reason =
          lang === 'en'
            ? isTimeout
              ? `AI reviewer timed out — rule-based fallback applied (${ruleResult.reason}).`
              : `AI reviewer unreachable — rule-based fallback applied (${ruleResult.reason}).`
            : isTimeout
            ? `AI စစ်ဆေးသူ တုံ့ပြန်မှု ကြာမြင့်နေသဖြင့် Rule-based စစ်ဆေးမှု fallback သုံးထားပါသည် (${ruleResult.reason})။`
            : `AI စစ်ဆေးသူ ချိတ်ဆက်မရသဖြင့် Rule-based စစ်ဆေးမှု fallback သုံးထားပါသည် (${ruleResult.reason})။`;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }

  let verdict: OversightVerdict;
  let allowedOut: boolean;

  if (finalAllowed) {
    verdict = 'allowed';
    allowedOut = true;
  } else if (mode === 'monitor') {
    verdict = 'monitored';
    allowedOut = true;
  } else {
    verdict = 'blocked';
    allowedOut = false;
  }

  return {
    allowed: allowedOut,
    entry: {
      id: entryId,
      timestamp: now,
      action: req.action,
      summary: req.summary,
      source,
      verdict,
      mode,
      reason,
    },
  };
}
