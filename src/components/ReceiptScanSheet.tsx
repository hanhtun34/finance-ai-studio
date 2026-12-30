import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Debt, ReceiptScanResult, Transaction, TransactionType, Wallet } from '../types';
import { useFinance } from '../context/FinanceContext';
import { currentTimeStr, formatKs, formatMoney, parseReceiptTime, resolveScanTime, safeParseNumber, todayDateStr } from '../utils/format';
import {
  type DebtAutoLinkKind,
  type DebtAutoLinkOptions,
  findDuplicateByTransactionNo,
  generateClientRequestId,
  getAutoDebtMode,
} from '../utils/financeHelpers';
import { GeminiRotateError } from '../utils/apiKeys';
import {
  FAST_MODEL,
  classifyModelTier,
  formatAiLatencyPill,
  readAiModelPref,
  type AiCallMeta,
} from '../utils/aiModels';
import { lookupMerchantMapping } from '../utils/aiMemory';
import { BottomSheet } from './UI';
import { ApiKeyDrawer } from './ApiKeyDrawer';
import { AutoDebtLinkCard } from './AutoDebtLinkCard';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';

const WALLET_ALIAS_GROUPS: Array<{ canonicalId: string; walletAliases: string[]; hintAliases: string[] }> = [
  {
    canonicalId: 'w_kpay',
    walletAliases: ['w_kpay', 'kpay', 'k pay', 'kbzpay', 'kbz pay', 'kbz_pay', 'ကေပေး', 'ကေပေ'],
    hintAliases: ['kpay', 'k pay', 'kbzpay', 'kbz pay', 'kbz_pay', 'kbz mobile pay', 'ကေပေး', 'ကေပေ'],
  },
  {
    canonicalId: 'w_wave',
    walletAliases: ['w_wave', 'wave', 'wavepay', 'wave pay', 'wavemoney', 'wave money', 'wave_pay', 'w pay', 'ဝေ့ဖ်', 'ဝေဖ်'],
    hintAliases: ['wave', 'wavepay', 'wave pay', 'wavemoney', 'wave money', 'wave_pay', 'w pay', 'ဝေ့ဖ်', 'ဝေဖ်'],
  },
  {
    canonicalId: 'w_cash',
    walletAliases: ['w_cash', 'cash', 'ငွေသား', 'လက်ငင်း', 'လက်ထဲ'],
    hintAliases: ['cash', 'cod', 'cash on delivery', 'ငွေသား', 'လက်ငင်း', 'လက်ထဲ'],
  },
  {
    canonicalId: 'w_bank',
    walletAliases: ['w_bank', 'bank', 'ဘဏ်', 'ဘဏ်အကောင့်', 'bank account'],
    hintAliases: [
      'bank', 'ဘဏ်', 'ဘဏ်အကောင့်', 'account transfer', 'bank transfer', 'ibanking', 'mbanking',
      'kbz bank', 'cb bank', 'cbpay', 'cb pay', 'aya bank', 'aya pay', 'ayapay', 'yoma', 'uab',
      'uabpay', 'mab', 'agdb', 'agd', 'a+ bank', 'a plus', 'a bank', 'ok$', 'onepay', 'citizen pay', 'mpu',
    ],
  },
];

function findDefaultCashWalletId(wallets: Wallet[]): string {
  const cash = wallets.find((w) => {
    const idNorm = w.id.trim().toLowerCase();
    const nameNorm = w.name.trim().toLowerCase();
    return idNorm === 'w_cash' || nameNorm === 'ငွေသား' || nameNorm === 'cash';
  });
  return cash?.id || wallets[0]?.id || '';
}

function extractLastDigits(val?: string | null): string {
  if (!val) return '';
  const digits = val.replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : '';
}

export function matchWalletFromHint(
  hint: string | null | undefined,
  wallets: Wallet[]
): { walletId: string; detected: boolean } {
  // Default to Cash ('ငွေသား') when wallet cannot be confidently determined from receipt
  const fallbackId = findDefaultCashWalletId(wallets);
  if (!hint || !hint.trim() || wallets.length === 0) {
    return { walletId: fallbackId, detected: false };
  }
  const hNorm = hint.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!hNorm || hNorm === 'null' || hNorm === 'none' || hNorm === 'unknown' || hNorm === 'n/a') {
    return { walletId: fallbackId, detected: false };
  }

  // 1. Exact case-insensitive name match
  const exact = wallets.find((w) => w.name.trim().toLowerCase().replace(/\s+/g, ' ') === hNorm);
  if (exact) return { walletId: exact.id, detected: true };

  // 2. Substring match against wallet name (prefer longest match so custom banks match before generic "ဘဏ်")
  const partialMatches = wallets
    .filter((w) => {
      const wNorm = w.name.trim().toLowerCase().replace(/\s+/g, ' ');
      if (wNorm.length < 2) return false;
      return hNorm.includes(wNorm) || (hNorm.length >= 2 && wNorm.includes(hNorm));
    })
    .sort((a, b) => b.name.length - a.name.length);
  if (partialMatches[0]) {
    return { walletId: partialMatches[0].id, detected: true };
  }

  // 3. Myanmar + English payment alias groups
  for (const group of WALLET_ALIAS_GROUPS) {
    const matchesHint = group.hintAliases.some((alias) => hNorm.includes(alias));
    if (!matchesHint) continue;
    const targetWallet = wallets.find((w) => {
      const idNorm = w.id.trim().toLowerCase();
      const nameNorm = w.name.trim().toLowerCase().replace(/\s+/g, ' ');
      return idNorm === group.canonicalId || group.walletAliases.some((a) => nameNorm === a || nameNorm.includes(a));
    });
    if (targetWallet) return { walletId: targetWallet.id, detected: true };
  }

  return { walletId: fallbackId, detected: false };
}

export function findDuplicateByTxNo(
  txNo: string | null | undefined,
  transactions: Transaction[]
): Transaction | null {
  return findDuplicateByTransactionNo(txNo, transactions);
}

export function detectDirectionFromReceipt(
  result: Pick<ReceiptScanResult, 'direction' | 'counterparty' | 'phoneMasked' | 'merchant' | 'note'>,
  ownerName: string,
  wallets: Wallet[]
): TransactionType | null {
  const ownerLow = ownerName.trim().toLowerCase();
  const cpLow = (result.counterparty || '').trim().toLowerCase();
  const phoneLast4 = extractLastDigits(result.phoneMasked);
  const walletOwnsPhone =
    Boolean(phoneLast4) &&
    wallets.some((w) => {
      const noteDigits = extractLastDigits(w.note);
      return Boolean(noteDigits && noteDigits === phoneLast4);
    });

  if (
    result.direction === 'transfer' ||
    (ownerLow.length >= 2 && cpLow && (cpLow === ownerLow || cpLow.includes(ownerLow))) ||
    walletOwnsPhone
  ) {
    return 'transfer';
  }
  if (result.direction === 'income' || result.direction === 'expense') {
    return result.direction;
  }

  const combined = `${result.merchant || ''} ${result.note || ''}`.toLowerCase();
  if (/received from|transfer from|cash in|refund|လက်ခံရရှိ|အကြွေးပြန်ရ/.test(combined)) {
    return 'income';
  }
  if (/transfer to|paid to|payment|paid|cash out|sent to|ပေးချေပြီး|လွှဲပေး/.test(combined)) {
    return 'expense';
  }
  return null;
}

export function matchWalletFromReceipt(
  result: Pick<ReceiptScanResult, 'walletHint' | 'merchant' | 'note'>,
  wallets: Wallet[]
): { walletId: string; detected: boolean } {
  const primary = matchWalletFromHint(result.walletHint, wallets);
  if (primary.detected) return primary;
  for (const fallbackText of [result.merchant, result.note]) {
    const attempt = matchWalletFromHint(fallbackText, wallets);
    if (attempt.detected) return attempt;
  }
  return { walletId: findDefaultCashWalletId(wallets), detected: false };
}

export function matchDebtFromReceipt(
  result: Pick<ReceiptScanResult, 'counterparty' | 'merchant' | 'note' | 'phoneMasked'>,
  debts: Debt[],
  preferredDirection?: 'expense' | 'income' | 'transfer' | null
): Debt | null {
  if (preferredDirection === 'transfer') return null;
  const active = debts.filter((d) => !d.settled && d.amount - d.paidAmount > 0);
  if (active.length === 0) return null;

  const receiptLast4 = extractLastDigits(result.phoneMasked);
  const haystacks = [result.counterparty, result.merchant, result.note]
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => s.trim().toLowerCase().replace(/\s+/g, ' '));

  const preferredDebtType =
    preferredDirection === 'income' ? 'receivable' : preferredDirection === 'expense' ? 'payable' : null;

  const scored = active
    .map((d) => {
      let score = 0;
      const debtLast4 = extractLastDigits(d.phone);
      if (receiptLast4 && debtLast4 && receiptLast4 === debtLast4) {
        score = Math.max(score, 95);
      }
      const pNorm = d.person.trim().toLowerCase().replace(/\s+/g, ' ');
      if (pNorm.length >= 2) {
        for (const h of haystacks) {
          if (h === pNorm) score = Math.max(score, 100);
          else if (h.includes(pNorm) || (h.length >= 2 && pNorm.includes(h))) score = Math.max(score, 70);
        }
      }
      if (score === 0) return null;
      if (preferredDebtType && d.type === preferredDebtType) score += 20;
      return { debt: d, score };
    })
    .filter((x): x is { debt: Debt; score: number } => x !== null)
    .sort((a, b) => b.score - a.score);

  return scored[0]?.debt || null;
}

export function guessCategoryFromHistory(
  result: Pick<ReceiptScanResult, 'counterparty' | 'merchant' | 'note'>,
  transactions: Transaction[],
  targetType: 'expense' | 'income'
): string | null {
  const keys = [result.counterparty, result.merchant]
    .filter((s): s is string => typeof s === 'string' && s.trim().length >= 3)
    .map((s) => s.trim().toLowerCase());
  if (keys.length === 0) return null;

  const matches = transactions
    .filter((t) => t.type === targetType && t.categoryId && t.note)
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

  for (const tx of matches) {
    const noteLow = tx.note.toLowerCase();
    if (keys.some((k) => noteLow.includes(k))) {
      return tx.categoryId || null;
    }
  }
  return null;
}

export function buildReceiptNote(result: Pick<ReceiptScanResult, 'counterparty' | 'phoneMasked' | 'merchant' | 'note'>): string {
  const headBase = (result.counterparty || result.merchant || '').trim();
  const phone = (result.phoneMasked || '').trim();
  const notePart = (result.note || '').trim();

  let head = headBase;
  if (phone) {
    if (head && !head.includes(phone)) head = `${head} (${phone})`;
    else if (!head) head = phone;
  }

  if (head && notePart) {
    const hLow = headBase.toLowerCase();
    const nLow = notePart.toLowerCase();
    if (hLow && nLow.includes(hLow) && (!phone || notePart.includes(phone))) {
      return notePart;
    }
    return `${head} · ${notePart}`;
  }
  return head || notePart;
}

export function extractScannerDebtPerson(
  extracted: Pick<ReceiptScanResult, 'counterparty' | 'merchant' | 'note'> | null | undefined,
  note?: string
): string {
  const cp = (extracted?.counterparty || '').trim();
  if (cp) return cp;
  const merchant = (extracted?.merchant || '').trim();
  if (merchant) return merchant;
  const fallbackNote = (note || extracted?.note || '').trim();
  return fallbackNote;
}

export function resolveReceiptSavePlan(params: {
  txType: TransactionType;
  category?: { id?: string; name?: string } | null;
  linkedDebtId?: string;
  applyDebtUpdate: boolean;
  debts: Debt[];
  autoLinkDebtEnabled: boolean;
  debtPerson: string;
  debtDueDate: string;
}):
  | { mode: 'link_existing_debt'; targetDebt: Debt }
  | { mode: 'create_linked_debt'; debtKind: DebtAutoLinkKind; autoLinkDebt: DebtAutoLinkOptions }
  | { mode: 'plain_tx' } {
  const {
    txType,
    category,
    linkedDebtId,
    applyDebtUpdate,
    debts,
    autoLinkDebtEnabled,
    debtPerson,
    debtDueDate,
  } = params;

  if (txType !== 'transfer' && applyDebtUpdate && linkedDebtId) {
    const targetDebt = debts.find((d) => d.id === linkedDebtId && !d.settled);
    if (targetDebt) {
      return { mode: 'link_existing_debt', targetDebt };
    }
  }

  const autoMode = txType === 'transfer' ? null : getAutoDebtMode(category, txType);
  if (autoMode && autoLinkDebtEnabled) {
    return {
      mode: 'create_linked_debt',
      debtKind: autoMode,
      autoLinkDebt: {
        enabled: true,
        person: debtPerson.trim(),
        dueDate: debtDueDate.trim(),
      },
    };
  }

  return { mode: 'plain_tx' };
}

const RECEIPT_SCAN_TIMEOUT_MS = 12000;

async function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  const maxDim = 1280;
  const drawAndExport = (source: CanvasImageSource, origW: number, origH: number): { base64: string; mimeType: string } => {
    let width = origW;
    let height = origH;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas error');
    }
    // White backdrop ensures transparent PNG receipts stay crisp as JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);
    return {
      base64: canvas.toDataURL('image/jpeg', 0.75),
      mimeType: 'image/jpeg',
    };
  };

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        return drawAndExport(bitmap, bitmap.width, bitmap.height);
      } finally {
        bitmap.close();
      }
    } catch {
      // Fallback to FileReader + Image for older mobile browsers
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          resolve(drawAndExport(img, img.width, img.height));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}

export const ReceiptScanSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  initialDebt?: Debt | null;
  initialDirection?: TransactionType | null;
  onSaved?: () => void;
}> = ({ open, onClose, initialDebt = null, initialDirection = null, onSaved }) => {
  const {
    data,
    lang,
    saveTransaction,
    recordDebtPayment,
    isOnline,
    runOversightCheck,
    activeNovaKeyMask,
    runWithGeminiKeyRotation,
    aiMemory,
    aiMemoryActive,
    saveReceiptMerchantMapping,
  } = useFinance();
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const scanCancelledRef = useRef(false);
  const compressedRef = useRef<{ base64: string; mimeType: string } | null>(null);
  const debtPersonEditedRef = useRef(false);
  const clientRequestIdRef = useRef<string>(generateClientRequestId('scanreq'));
  const savingSubmitRef = useRef(false);

  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanStep, setScanStep] = useState<'idle' | 'compressing' | 'reading' | 'filling'>('idle');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rotateNotice, setRotateNotice] = useState<string | null>(null);
  const [keyDrawerOpen, setKeyDrawerOpen] = useState(false);
  const [extracted, setExtracted] = useState<ReceiptScanResult | null>(null);
  const [scanMeta, setScanMeta] = useState<AiCallMeta | null>(null);

  // Editable confirmation fields — NEVER auto-saved!
  const [txType, setTxType] = useState<TransactionType>(
    initialDirection || (initialDebt?.type === 'receivable' ? 'income' : 'expense')
  );
  const [directionFromReceipt, setDirectionFromReceipt] = useState(false);
  const [amountRaw, setAmountRaw] = useState('');
  const [date, setDate] = useState(todayDateStr());
  const [time, setTime] = useState(currentTimeStr());
  const [timeFromReceipt, setTimeFromReceipt] = useState(false);
  const [walletId, setWalletId] = useState(initialDebt?.walletId || findDefaultCashWalletId(data.wallets));
  const [toWalletId, setToWalletId] = useState(data.wallets[1]?.id || data.wallets[0]?.id || '');
  const [walletFromReceipt, setWalletFromReceipt] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [categoryHintSource, setCategoryHintSource] = useState<'none' | 'history' | 'debt' | 'memory'>('none');
  const [walletFromMemory, setWalletFromMemory] = useState(false);
  const [linkedDebtId, setLinkedDebtId] = useState(initialDebt?.id || '');
  const [applyDebtUpdate, setApplyDebtUpdate] = useState(Boolean(initialDebt));
  const [debtAutoMatched, setDebtAutoMatched] = useState(Boolean(initialDebt));
  const [autoLinkDebtEnabled, setAutoLinkDebtEnabled] = useState(true);
  const [debtPerson, setDebtPerson] = useState('');
  const [debtDueDate, setDebtDueDate] = useState('');
  const [note, setNote] = useState('');
  const [txNoInput, setTxNoInput] = useState('');
  const [copiedTxNo, setCopiedTxNo] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialDebt) {
      const dir: TransactionType = initialDebt.type === 'receivable' ? 'income' : 'expense';
      setTxType(initialDirection || dir);
      setLinkedDebtId(initialDebt.id);
      setApplyDebtUpdate(true);
      setDebtAutoMatched(true);
      setWalletId(initialDebt.walletId || findDefaultCashWalletId(data.wallets));
    } else if (initialDirection) {
      setTxType(initialDirection);
      setLinkedDebtId('');
      setApplyDebtUpdate(false);
      setDebtAutoMatched(false);
    }
  }, [open, initialDebt, initialDirection, data.wallets]);

  const duplicateTx = useMemo(
    () => (txNoInput ? findDuplicateByTransactionNo(txNoInput, data.transactions) : null),
    [txNoInput, data.transactions]
  );

  const handleCopyTxNo = async () => {
    const val = txNoInput.trim();
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedTxNo(true);
      window.setTimeout(() => setCopiedTxNo(false), 1600);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedTxNo(true);
      window.setTimeout(() => setCopiedTxNo(false), 1600);
    }
  };

  const pickCategoryForType = (
    targetType: TransactionType,
    hint?: string,
    isDebtLinked?: boolean,
    resultForHistory?: ReceiptScanResult
  ): { id: string; source: 'none' | 'history' | 'debt' } => {
    if (targetType === 'transfer') return { id: '', source: 'none' };
    const cats = data.categories.filter((c) => c.type === targetType);
    if (isDebtLinked) {
      const debtCat = cats.find((c) => c.id === (targetType === 'income' ? 'c_debt_recv' : 'c_debt_repay'));
      if (debtCat) return { id: debtCat.id, source: 'debt' };
    }
    if (resultForHistory) {
      const histCatId = guessCategoryFromHistory(resultForHistory, data.transactions, targetType);
      if (histCatId && cats.some((c) => c.id === histCatId)) {
        return { id: histCatId, source: 'history' };
      }
    }
    const hintLow = (hint || '').toLowerCase();
    const matched =
      cats.find((c) => hint && c.name === hint) ||
      cats.find((c) => hint && c.name.includes(hint)) ||
      (targetType === 'expense' && hintLow && /repay|debt.*pay|အကြွေးဆပ်|အကြွေးပြန်ဆပ်/.test(hintLow)
        ? cats.find((c) => c.id === 'c_debt_repay' || c.name.includes('ပြန်ဆပ်'))
        : undefined) ||
      (targetType === 'expense' && hintLow && /lend|loan|ငွေချေး|ချေးပေး/.test(hintLow)
        ? cats.find((c) => getAutoDebtMode(c, 'expense') === 'receivable')
        : undefined) ||
      (targetType === 'income' && hintLow && /borrow|loan.*in|loan.*receiv|ချေးယူ/.test(hintLow)
        ? cats.find((c) => getAutoDebtMode(c, 'income') === 'payable')
        : undefined) ||
      (targetType === 'income' && hintLow && /debt|repay|receiv|အကြွေးပြန်ရ/.test(hintLow)
        ? cats.find((c) => c.id === 'c_debt_recv' || c.name.includes('ပြန်ရ'))
        : undefined) ||
      cats[0];
    return { id: matched?.id || '', source: 'none' };
  };

  useEffect(() => {
    return () => {
      scanCancelledRef.current = true;
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
    };
  }, []);

  const abortActiveScan = () => {
    scanCancelledRef.current = true;
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
  };

  const reset = () => {
    abortActiveScan();
    compressedRef.current = null;
    setPreview(null);
    setLoading(false);
    setScanStep('idle');
    setSaving(false);
    setError(null);
    setRotateNotice(null);
    setExtracted(null);
    setScanMeta(null);
    setTxType(initialDirection || (initialDebt?.type === 'receivable' ? 'income' : 'expense'));
    setDirectionFromReceipt(false);
    setAmountRaw('');
    setDate(todayDateStr());
    setTime(currentTimeStr());
    setTimeFromReceipt(false);
    setWalletId(initialDebt?.walletId || findDefaultCashWalletId(data.wallets));
    setToWalletId(data.wallets[1]?.id || data.wallets[0]?.id || '');
    setWalletFromReceipt(false);
    setWalletFromMemory(false);
    setCategoryHintSource('none');
    setLinkedDebtId(initialDebt?.id || '');
    setApplyDebtUpdate(Boolean(initialDebt));
    setDebtAutoMatched(Boolean(initialDebt));
    setAutoLinkDebtEnabled(true);
    setDebtPerson('');
    setDebtDueDate('');
    debtPersonEditedRef.current = false;
    clientRequestIdRef.current = generateClientRequestId('scanreq');
    savingSubmitRef.current = false;
    setNote('');
    setTxNoInput('');
    setCopiedTxNo(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleCancelScan = () => {
    abortActiveScan();
    setLoading(false);
    setScanStep('idle');
    setRotateNotice(null);
    setError(lang === 'en' ? 'Scan cancelled.' : 'ပြေစာစကန်ဖတ်ခြင်းကို ပယ်ဖျက်လိုက်ပါသည်။');
  };

  const handleDirectionChange = (next: TransactionType) => {
    setTxType(next);
    setDirectionFromReceipt(false);
    if (next === 'transfer') {
      setApplyDebtUpdate(false);
      setCategoryId('');
      setCategoryHintSource('none');
      if (toWalletId === walletId) {
        const other = data.wallets.find((w) => w.id !== walletId);
        if (other) setToWalletId(other.id);
      }
    } else {
      const picked = pickCategoryForType(next, extracted?.categoryHint, Boolean(linkedDebtId && applyDebtUpdate), extracted || undefined);
      setCategoryId(picked.id);
      setCategoryHintSource(picked.source);
    }
  };

  const handleDebtChange = (nextDebtId: string) => {
    setLinkedDebtId(nextDebtId);
    setDebtAutoMatched(false);
    setApplyDebtUpdate(Boolean(nextDebtId));
    if (!nextDebtId) return;
    const found = data.debts.find((d) => d.id === nextDebtId);
    if (found) {
      const nextDir: TransactionType = found.type === 'receivable' ? 'income' : 'expense';
      setTxType(nextDir);
      setDirectionFromReceipt(false);
      const picked = pickCategoryForType(nextDir, undefined, true);
      setCategoryId(picked.id);
      setCategoryHintSource(picked.source);
    }
  };

  const executeReceiptScan = async (imagePayload: { base64: string; mimeType: string }) => {
    const allCatNames = data.categories.map((c) => c.name);
    const ownerName = data.settings.profileName?.trim() || data.settings.syncAccountName?.trim() || '';

    const aiPref = readAiModelPref();
    const scanStartedAt = performance.now();
    setScanStep('reading');
    const { result: json } = await runWithGeminiKeyRotation(
      async (customApiKey) => {
        if (scanCancelledRef.current) {
          const cancelErr = new Error('CANCELLED') as GeminiRotateError;
          cancelErr.code = 'CANCELLED';
          throw cancelErr;
        }
        const controller = new AbortController();
        activeAbortRef.current = controller;
        let timedOut = false;
        const timeoutId = window.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, RECEIPT_SCAN_TIMEOUT_MS);

        try {
          const res = await fetch('/api/gemini/scan-receipt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              imageBase64: imagePayload.base64,
              mimeType: imagePayload.mimeType,
              categories: allCatNames,
              wallets: data.wallets.map((w) => w.name),
              profileName: ownerName,
              customApiKey,
              aiModelMode: aiPref.mode,
              aiModelOverride: aiPref.mode === 'manual' ? aiPref.manualModel : undefined,
            }),
          });
          const dataJson = await res.json().catch(() => ({}));
          if (!res.ok) {
            const err = new Error(dataJson.error || 'Receipt scan failed.') as GeminiRotateError;
            err.status = res.status;
            err.code = dataJson.code;
            throw err;
          }
          return dataJson;
        } catch (fetchErr: unknown) {
          if (scanCancelledRef.current) {
            const cancelErr = new Error('CANCELLED') as GeminiRotateError;
            cancelErr.code = 'CANCELLED';
            throw cancelErr;
          }
          if (timedOut) {
            const timeoutErr = new Error(
              lang === 'en'
                ? 'Receipt scan timed out (12s). Please try again.'
                : 'ပြေစာစကန်ဖတ်ချိန် (၁၂ စက္ကန့်) ကျော်လွန်သွားပါသည်။ ထပ်မံကြိုးစားပါ။'
            ) as GeminiRotateError;
            timeoutErr.status = 408;
            timeoutErr.code = 'TIMEOUT';
            throw timeoutErr;
          }
          throw fetchErr;
        } finally {
          window.clearTimeout(timeoutId);
          if (activeAbortRef.current === controller) {
            activeAbortRef.current = null;
          }
        }
      },
      (notice) => setRotateNotice(notice)
    );

    if (scanCancelledRef.current) return;

    const totalClientMs = Math.max(100, Math.round(performance.now() - scanStartedAt));
    const serverMeta = json.meta as Partial<AiCallMeta> | undefined;
    const usedModel = typeof serverMeta?.model === 'string' && serverMeta.model ? serverMeta.model : FAST_MODEL;
    setScanMeta({
      model: usedModel,
      tier: serverMeta?.tier || classifyModelTier(usedModel),
      mode: serverMeta?.mode === 'manual' ? 'manual' : aiPref.mode,
      elapsedMs: typeof serverMeta?.elapsedMs === 'number' ? serverMeta.elapsedMs : totalClientMs,
      fallbackUsed: Boolean(serverMeta?.fallbackUsed),
    });

    setScanStep('filling');
    const result = json.result as ReceiptScanResult;
    setExtracted(result);
    setAmountRaw(result.amount > 0 ? String(Math.round(Math.abs(result.amount))) : '');
    const resolvedTime = resolveScanTime(result.time);
    setDate(result.date && /^\d{4}-\d{2}-\d{2}$/.test(result.date) ? result.date : todayDateStr());
    setTime(resolvedTime.time);
    setTimeFromReceipt(resolvedTime.fromReceipt);

    const matchedWallet = matchWalletFromReceipt(result, data.wallets);
    const memoryMatch = aiMemoryActive
      ? lookupMerchantMapping(aiMemory, [result.counterparty, result.merchant, result.note])
      : null;
    const memoryWalletValid =
      memoryMatch?.entry.walletId && data.wallets.some((w) => w.id === memoryMatch.entry.walletId)
        ? memoryMatch.entry.walletId
        : null;

    if (memoryWalletValid) {
      setWalletId(memoryWalletValid);
      setWalletFromReceipt(true);
      setWalletFromMemory(true);
    } else {
      setWalletId(matchedWallet.walletId);
      setWalletFromReceipt(matchedWallet.detected);
      setWalletFromMemory(false);
    }

    const activeFromWalletId = memoryWalletValid || matchedWallet.walletId;
    const matchedToWallet = result.toWalletHint
      ? matchWalletFromHint(result.toWalletHint, data.wallets)
      : null;
    const defaultOtherWallet = data.wallets.find((w) => w.id !== activeFromWalletId)?.id || activeFromWalletId;
    setToWalletId(
      matchedToWallet?.detected && matchedToWallet.walletId !== activeFromWalletId
        ? matchedToWallet.walletId
        : defaultOtherWallet
    );

    // Step 2: Direction detection including self-transfer check (name OR wallet phone) + text keyword fallback
    const detectedDir = detectDirectionFromReceipt(result, ownerName, data.wallets);
    const fallbackDir: TransactionType =
      initialDirection || (initialDebt?.type === 'receivable' ? 'income' : 'expense');
    const finalDir = detectedDir || fallbackDir;
    setTxType(finalDir);
    setDirectionFromReceipt(Boolean(detectedDir));

    // Step 4: Person / Masked Phone Debt Auto-Match (skipped for self-transfers)
    const matchedDebt =
      finalDir === 'transfer' ? null : initialDebt || matchDebtFromReceipt(result, data.debts, finalDir);
    const nextDebtId = matchedDebt?.id || '';
    setLinkedDebtId(nextDebtId);
    setApplyDebtUpdate(Boolean(matchedDebt));
    setDebtAutoMatched(Boolean(matchedDebt));

    const isDebtCat = Boolean(nextDebtId) || Boolean(result.suggestedDebtType);
    const memoryCatMatch =
      finalDir !== 'transfer' && memoryMatch?.entry.category
        ? data.categories.find(
            (c) =>
              c.type === finalDir &&
              (c.name === memoryMatch.entry.category || c.id === memoryMatch.entry.category)
          )
        : undefined;
    if (memoryCatMatch && !isDebtCat) {
      setCategoryId(memoryCatMatch.id);
      setCategoryHintSource('memory');
    } else {
      const picked = pickCategoryForType(finalDir, result.categoryHint, isDebtCat, result);
      setCategoryId(picked.id);
      setCategoryHintSource(picked.source);
    }
    const builtNote = buildReceiptNote(result);
    setNote(builtNote);
    setTxNoInput((result.transactionNo || '').trim());
    setCopiedTxNo(false);
    debtPersonEditedRef.current = false;
    clientRequestIdRef.current = generateClientRequestId('scanreq');
    savingSubmitRef.current = false;
    setAutoLinkDebtEnabled(true);
    setDebtPerson(extractScannerDebtPerson(result, builtNote));
    setDebtDueDate('');
  };

  const handleRetryScan = async () => {
    const cached = compressedRef.current;
    if (!cached || loading) return;
    scanCancelledRef.current = false;
    setError(null);
    setRotateNotice(null);
    setExtracted(null);
    setScanMeta(null);
    setLoading(true);
    try {
      await executeReceiptScan(cached);
    } catch (err) {
      const e = err as GeminiRotateError;
      if (e?.code === 'CANCELLED' || scanCancelledRef.current) return;
      setError(err instanceof Error ? err.message : 'Receipt scan failed.');
    } finally {
      setLoading(false);
      setScanStep('idle');
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isOnline) {
      setError(
        lang === 'en'
          ? 'Internet connection is required to scan receipts.'
          : 'ပြေစာစကန်ဖတ်ရန် အင်တာနက် ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။'
      );
      return;
    }

    abortActiveScan();
    scanCancelledRef.current = false;
    setError(null);
    setRotateNotice(null);
    setExtracted(null);
    setScanMeta(null);
    setLoading(true);
    setScanStep('compressing');
    try {
      const ov = await runOversightCheck({
        action: 'scan_receipt',
        summary: 'Scan receipt image using Gemini Vision',
      });
      if (!ov.allowed) {
        setError(ov.entry.reason);
        setLoading(false);
        setScanStep('idle');
        return;
      }

      const compressed = await compressImageToBase64(file);
      if (scanCancelledRef.current) return;
      compressedRef.current = compressed;
      setPreview(compressed.base64);

      await executeReceiptScan(compressed);
    } catch (err) {
      const e = err as GeminiRotateError;
      if (e?.code === 'CANCELLED' || scanCancelledRef.current) return;
      setError(err instanceof Error ? err.message : 'Receipt scan failed.');
    } finally {
      setLoading(false);
      setScanStep('idle');
    }
  };

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || savingSubmitRef.current) return;
    const amount = safeParseNumber(amountRaw);
    if (amount <= 0) {
      setError(lang === 'en' ? 'Amount must be greater than 0.' : 'ပမာဏသည် ၀ ထက် ကြီးရပါမည်။');
      return;
    }
    if (!walletId) {
      setError(lang === 'en' ? 'Please select a wallet.' : 'ပိုက်ဆံအိတ် ရွေးချယ်ပါ။');
      return;
    }
    if (txType === 'transfer' && (!toWalletId || toWalletId === walletId)) {
      setError(
        lang === 'en'
          ? 'Please choose a different destination wallet.'
          : 'ငွေလွှဲလက်ခံမည့် ပိုက်ဆံအိတ် မတူညီအောင် ရွေးချယ်ပါ။'
      );
      return;
    }
    savingSubmitRef.current = true;
    setSaving(true);
    setError(null);
    const ov = await runOversightCheck({
      action: 'receipt_save',
      amount,
      note: note.trim(),
      summary: `Save scanned receipt (${txType}): ${amount.toLocaleString()} Ks (${note.trim() || 'Receipt'})`,
    });
    setSaving(false);

    if (!ov.allowed) {
      savingSubmitRef.current = false;
      setError(`${getText(lang, 'novaBlockedTitle')}: ${ov.entry.reason}`);
      return;
    }

    const finalDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayDateStr();
    const finalTime = parseReceiptTime(time) || currentTimeStr();
    const txNoClean = txNoInput.trim();
    const finalNote = note.trim();
    const resolvedCategoryId =
      txType === 'transfer' ? undefined : categoryId || data.categories.find((c) => c.type === txType)?.id;
    const resolvedCategory = resolvedCategoryId ? data.categories.find((c) => c.id === resolvedCategoryId) : null;
    const reqId = clientRequestIdRef.current || generateClientRequestId('scanreq');
    clientRequestIdRef.current = reqId;

    const plan = resolveReceiptSavePlan({
      txType,
      category: resolvedCategory,
      linkedDebtId,
      applyDebtUpdate,
      debts: data.debts,
      autoLinkDebtEnabled,
      debtPerson,
      debtDueDate,
    });

    if (plan.mode === 'link_existing_debt') {
      recordDebtPayment(plan.targetDebt.id, amount, walletId, finalNote || undefined, true, {
        date: finalDate,
        time: finalTime,
        categoryId: resolvedCategoryId || (plan.targetDebt.type === 'receivable' ? 'c_debt_recv' : 'c_debt_repay'),
        transactionNo: txNoClean || undefined,
        txNo: txNoClean || undefined,
        source: 'ai_scan',
      });
    } else {
      saveTransaction(
        {
          type: txType,
          amount,
          walletId,
          toWalletId: txType === 'transfer' ? toWalletId : undefined,
          categoryId: resolvedCategoryId,
          date: finalDate,
          time: finalTime,
          note: finalNote,
          tagIds: [],
          transactionNo: txNoClean || undefined,
          txNo: txNoClean || undefined,
          source: 'ai_scan',
          clientRequestId: reqId,
        },
        plan.mode === 'create_linked_debt' ? { autoLinkDebt: plan.autoLinkDebt } : undefined
      );
    }

    // Save normalized merchant -> { category, walletId } when AI Memory is active
    if (aiMemoryActive && extracted) {
      const merchantKeyCandidate = (extracted.counterparty || extracted.merchant || '').trim();
      const chosenCat = resolvedCategory?.name || '';
      if (merchantKeyCandidate && (chosenCat || walletId)) {
        saveReceiptMerchantMapping(merchantKeyCandidate, chosenCat, walletId);
      }
    }

    onSaved?.();
    handleClose();
  };

  const activeDebts = data.debts.filter((d) => !d.settled && d.amount - d.paidAmount > 0);
  const selectedDebt = activeDebts.find((d) => d.id === linkedDebtId) || null;
  const visibleCats = txType === 'transfer' ? [] : data.categories.filter((c) => c.type === txType);
  const selectedCategory = txType === 'transfer' ? null : data.categories.find((c) => c.id === categoryId) || null;
  const autoDebtMode = txType === 'transfer' ? null : getAutoDebtMode(selectedCategory, txType);
  const showAutoDebtCard = Boolean(txType !== 'transfer' && autoDebtMode && !selectedDebt);
  const sheetTitle = initialDebt
    ? initialDebt.type === 'receivable'
      ? lang === 'en' ? 'Scan Repayment Receipt' : 'အကြွေးပြန်ရ ပြေစာ စကန်ဖတ်ရန်'
      : lang === 'en' ? 'Scan Debt Payment Receipt' : 'အကြွေးဆပ် ပြေစာ စကန်ဖတ်ရန်'
    : lang === 'en' ? 'Receipt Scan (AI Vision)' : 'ပြေစာ စကန်ဖတ်ရန် (AI Vision)';

  return (
    <BottomSheet open={open} onClose={handleClose} title={sheetTitle} maxWidthClass="max-w-lg">
      <div className="space-y-4">
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
        <input ref={uploadRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />

        {/* Compact API Key indicator & tap-to-open drawer */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {initialDebt ? (
            <span className="text-[11px] font-medium text-cyan-200 bg-cyan-400/12 border border-cyan-400/30 rounded-xl px-2.5 py-1 truncate max-w-[65%]">
              {initialDebt.person} · {formatMoney(Math.max(0, initialDebt.amount - initialDebt.paidAmount), lang)}
            </span>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => setKeyDrawerOpen((v) => !v)}
            className={`min-h-[32px] px-2.5 rounded-xl border text-[11px] font-mono flex items-center gap-1.5 transition-colors shrink-0 ${
              keyDrawerOpen
                ? 'bg-cyan-400/20 border-cyan-400/45 text-cyan-200'
                : 'bg-[#122038] border-slate-400/18 text-[#9BB0C9] hover:text-[#E8EFF8]'
            }`}
          >
            <MSym name="key" size={14} className="text-cyan-300" />
            <span>{activeNovaKeyMask || (lang === 'en' ? 'Server key' : 'Server Key')}</span>
          </button>
        </div>

        <ApiKeyDrawer open={keyDrawerOpen} onClose={() => setKeyDrawerOpen(false)} compact />

        {rotateNotice && (
          <div className="rounded-xl bg-amber-500/12 border border-amber-400/30 px-3 py-2 text-[11px] text-amber-200 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 min-w-0">
              <MSym name="sync" size={14} className="shrink-0" />
              <span className="break-words">{rotateNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setRotateNotice(null)}
              className="text-amber-300 hover:text-amber-100 shrink-0"
              aria-label={getText(lang, 'close')}
            >
              <MSym name="close" size={14} />
            </button>
          </div>
        )}

        {!extracted && (
          <div className="space-y-3">
            <p className="text-xs text-[#9BB0C9] leading-relaxed">
              {lang === 'en'
                ? 'Take a photo or upload a receipt / KBZPay / WavePay / Bank transfer screenshot to auto-detect wallet, direction, duplicate Tx No, and debt matches.'
                : 'ပြေစာ သို့မဟုတ် KBZPay / WavePay / Bank လွှဲပြေစာပုံကို ရိုက်/တင်၍ ပိုက်ဆံအိတ်၊ ငွေဝင်/ထွက်/လွှဲ၊ ပြေစာထပ်မထပ် နှင့် အကြွေးစာရင်းတို့ကို အလိုအလျောက် စစ်ဆေးပေးပါမည်။'}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => cameraRef.current?.click()}
                className="min-h-[84px] rounded-2xl bg-[#16243D] border border-cyan-400/30 hover:bg-[#1D2E4D] flex flex-col items-center justify-center gap-2 text-cyan-200 text-xs font-semibold disabled:opacity-50"
              >
                <MSym name="photo_camera" size={24} />
                {lang === 'en' ? 'Take Photo' : 'ဓာတ်ပုံရိုက်မည်'}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => uploadRef.current?.click()}
                className="min-h-[84px] rounded-2xl bg-[#16243D] border border-slate-400/20 hover:bg-[#1D2E4D] flex flex-col items-center justify-center gap-2 text-[#E8EFF8] text-xs font-semibold disabled:opacity-50"
              >
                <MSym name="upload_file" size={24} />
                {lang === 'en' ? 'Upload Image' : 'ပုံရွေးချယ်မည်'}
              </button>
            </div>
          </div>
        )}

        {preview && (
          <div className="rounded-2xl overflow-hidden border border-slate-400/15 bg-[#0A1324] max-h-44 flex items-center justify-center">
            <img src={preview} alt="Receipt preview" className="max-h-44 w-auto object-contain" />
          </div>
        )}

        {loading && (() => {
          const stepIndex = scanStep === 'compressing' ? 0 : scanStep === 'reading' ? 1 : scanStep === 'filling' ? 2 : 0;
          const stepLabels =
            lang === 'en'
              ? ['Compressing image...', 'AI is reading the receipt...', 'Filling in details...']
              : ['ပုံကို အရွယ်ချုံ့နေသည်...', 'ပြေစာကို AI ဖတ်နေသည်...', 'အချက်အလက် ဖြည့်နေသည်...'];
          return (
            <div className="rounded-2xl bg-[#0F1D34] border border-cyan-400/25 p-4 flex flex-col items-center gap-3">
              <div className="flex items-center gap-2 text-cyan-300">
                <MSym name="progress_activity" size={22} className="animate-spin shrink-0" />
                <span className="text-xs font-semibold">{stepLabels[stepIndex]}</span>
              </div>
              <div className="w-full grid grid-cols-3 gap-1.5">
                {stepLabels.map((lbl, idx) => (
                  <div key={lbl} className="space-y-1">
                    <div
                      className={`h-1.5 rounded-full transition-colors ${
                        idx <= stepIndex ? 'bg-cyan-400' : 'bg-slate-600/50'
                      }`}
                    />
                    <div
                      className={`text-[10px] text-center truncate ${
                        idx === stepIndex ? 'text-cyan-200 font-semibold' : idx < stepIndex ? 'text-cyan-300/70' : 'text-slate-500'
                      }`}
                    >
                      {idx === 0
                        ? lang === 'en' ? 'Compress' : 'အရွယ်ချုံ့'
                        : idx === 1
                        ? lang === 'en' ? 'AI Read' : 'AI ဖတ်'
                        : lang === 'en' ? 'Fill' : 'ဖြည့်သွင်း'}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCancelScan}
                className="min-h-[36px] px-4 rounded-xl bg-slate-500/15 border border-slate-400/25 text-slate-200 text-xs font-semibold hover:bg-slate-500/25 transition-colors"
              >
                {lang === 'en' ? 'Cancel' : 'ပယ်ဖျက်မည်'}
              </button>
            </div>
          );
        })()}

        {error && !loading && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-3.5 space-y-2.5 text-xs text-rose-200">
            <div className="flex items-start gap-2">
              <MSym name="warning" size={18} className="shrink-0 mt-0.5" />
              <span className="break-words min-w-0">{error}</span>
            </div>
            {compressedRef.current && (
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleRetryScan}
                  className="min-h-[34px] px-3.5 rounded-xl bg-cyan-400/20 border border-cyan-400/35 text-cyan-200 text-xs font-semibold hover:bg-cyan-400/30"
                >
                  {lang === 'en' ? 'Retry' : 'ပြန်စမ်းမည်'}
                </button>
              </div>
            )}
          </div>
        )}

        {extracted && !loading && (
          <form onSubmit={handleConfirmSave} className="space-y-3 pt-1">
            {scanMeta && (
              <div className="flex items-center justify-end">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#122038] border border-cyan-400/20 text-[10px] font-mono text-[#9BB0C9] tabular-nums">
                  <MSym name="bolt" size={12} className="text-cyan-300 shrink-0" />
                  <span>{formatAiLatencyPill(scanMeta, lang)}</span>
                </span>
              </div>
            )}
            {/* Duplicate Transaction No Warning */}
            {duplicateTx && (
              <div role="alert" className="flex items-start gap-2 rounded-2xl bg-amber-500/15 border border-amber-400/45 p-3 text-xs text-amber-100">
                <MSym name="warning" size={18} filled className="text-amber-300 shrink-0 mt-0.5" />
                <div className="min-w-0 break-words leading-relaxed">
                  <div className="font-bold">
                    {lang === 'en'
                      ? '⚠ This Transaction No. is already recorded'
                      : '⚠ ဒီ Transaction No. ကို စာရင်းသွင်းပြီးသား ဖြစ်နေပါသည်'}
                  </div>
                  <div className="text-xs text-amber-200/85 mt-0.5 tabular-nums font-mono break-all">
                    {txNoInput.trim()} · {duplicateTx.date} · {formatMoney(duplicateTx.amount, lang)}
                  </div>
                </div>
              </div>
            )}

            {/* Step 5: Top 3-Tab Direction Switcher */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] text-[#9BB0C9]">
                  {lang === 'en' ? 'Transaction Type' : 'မှတ်တမ်း အမျိုးအစား'}
                </span>
                {directionFromReceipt && (
                  <span className="text-[10px] text-cyan-300">
                    {lang === 'en' ? 'Auto-detected' : 'အလိုအလျောက်ရွေး'}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#0B1426] border border-slate-400/15">
                <button
                  type="button"
                  onClick={() => handleDirectionChange('income')}
                  className={`min-h-[38px] px-1 rounded-xl text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                    txType === 'income'
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                      : 'text-[#9BB0C9]'
                  }`}
                >
                  {lang === 'en' ? '+ Income' : '+ ငွေဝင်'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDirectionChange('expense')}
                  className={`min-h-[38px] px-1 rounded-xl text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                    txType === 'expense'
                      ? 'bg-rose-500/20 text-rose-200 border border-rose-400/35'
                      : 'text-[#9BB0C9]'
                  }`}
                >
                  {lang === 'en' ? '− Expense' : '− ငွေထွက်'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDirectionChange('transfer')}
                  className={`min-h-[38px] px-1 rounded-xl text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                    txType === 'transfer'
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/35'
                      : 'text-[#9BB0C9]'
                  }`}
                >
                  {lang === 'en' ? '⇄ Transfer' : '⇄ ငွေလွှဲ'}
                </button>
              </div>
            </div>

            {(extracted.counterparty || extracted.phoneMasked || extracted.transactionNo) && (
              <div className="rounded-2xl bg-[#0B1426] border border-slate-400/14 p-3 space-y-1 text-xs">
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[#CBD5E1] break-words">
                  {extracted.counterparty && (
                    <span>
                      <strong className="text-[#E8EFF8]">{extracted.counterparty}</strong>
                      {extracted.phoneMasked ? ` (${extracted.phoneMasked})` : ''}
                    </span>
                  )}
                  {!extracted.counterparty && extracted.phoneMasked && (
                    <span className="tabular-nums">{extracted.phoneMasked}</span>
                  )}
                  {extracted.transactionNo && (
                    <span className="text-[11px] font-mono text-cyan-200 break-all">
                      Tx: {extracted.transactionNo}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Amount (Ks) *' : 'ပမာဏ (ကျပ်) *'}</label>
              <input
                type="number"
                inputMode="decimal"
                value={amountRaw}
                onChange={(e) => setAmountRaw(e.target.value)}
                className="w-full bg-transparent text-xl font-bold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-3 py-2 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] text-[#9BB0C9]">
                    {txType === 'transfer'
                      ? (lang === 'en' ? 'From Wallet' : 'ထွက်မည့် ပိုက်ဆံအိတ်')
                      : (lang === 'en' ? 'Wallet' : 'ပိုက်ဆံအိတ်')}
                  </span>
                  <span className={`text-[10px] truncate ${walletFromReceipt ? 'text-cyan-300' : 'text-[#6C82A0]'}`}>
                    {walletFromMemory
                      ? lang === 'en' ? 'AI Memory' : 'AI မှတ်ဉာဏ်'
                      : walletFromReceipt
                      ? lang === 'en' ? 'Auto-detected' : 'အလိုအလျောက်ရွေး'
                      : lang === 'en' ? 'Default' : 'မူလ'}
                  </span>
                </div>
                <select
                  value={walletId}
                  onChange={(e) => {
                    setWalletId(e.target.value);
                    setWalletFromReceipt(false);
                    setWalletFromMemory(false);
                  }}
                  className="w-full bg-[#16243D] text-xs text-[#E8EFF8] mt-1 focus:outline-none"
                >
                  {data.wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </label>

              {txType === 'transfer' ? (
                <label className="rounded-2xl bg-[#16243D] border border-cyan-400/25 px-3 py-2 min-w-0">
                  <span className="text-[11px] text-[#9BB0C9]">
                    {lang === 'en' ? 'To Wallet' : 'ဝင်မည့် ပိုက်ဆံအိတ်'}
                  </span>
                  <select
                    value={toWalletId}
                    onChange={(e) => setToWalletId(e.target.value)}
                    className="w-full bg-[#16243D] text-xs text-[#E8EFF8] mt-1 focus:outline-none"
                  >
                    {data.wallets.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-3 py-2 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Category' : 'အမျိုးအစား'}</span>
                    {categoryHintSource === 'memory' && (
                      <span className="text-[10px] text-cyan-300 truncate">
                        {lang === 'en' ? 'AI Memory' : 'AI မှတ်ဉာဏ်'}
                      </span>
                    )}
                    {categoryHintSource === 'history' && (
                      <span className="text-[10px] text-cyan-300 truncate">
                        {lang === 'en' ? 'From history' : 'မှတ်တမ်းဟောင်းမှ'}
                      </span>
                    )}
                    {categoryHintSource === 'debt' && (
                      <span className="text-[10px] text-cyan-300 truncate">
                        {lang === 'en' ? 'Debt match' : 'အကြွေးဆိုင်ရာ'}
                      </span>
                    )}
                  </div>
                  <select
                    value={categoryId}
                    onChange={(e) => {
                      const nextCatId = e.target.value;
                      setCategoryId(nextCatId);
                      setCategoryHintSource('none');
                      const nextCat = data.categories.find((c) => c.id === nextCatId);
                      if (
                        getAutoDebtMode(nextCat, txType) &&
                        !debtPersonEditedRef.current &&
                        !debtPerson.trim()
                      ) {
                        setDebtPerson(extractScannerDebtPerson(extracted, note));
                      }
                    }}
                    className="w-full bg-[#16243D] text-xs text-[#E8EFF8] mt-1 focus:outline-none"
                  >
                    {visibleCats.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {txType !== 'transfer' && activeDebts.length > 0 && (
              <div className="rounded-2xl bg-[#16243D] border border-cyan-400/25 p-3 space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] text-[#9BB0C9]">
                    {lang === 'en' ? 'Link to Debt (Optional)' : 'အကြွေးစာရင်းနှင့် ချိတ်ဆက်မည်'}
                  </span>
                  {debtAutoMatched && selectedDebt && (
                    <span className="text-[10px] text-cyan-300">
                      {lang === 'en' ? 'Auto-matched' : 'အလိုအလျောက်ချိတ်'}
                    </span>
                  )}
                </div>
                <select
                  value={linkedDebtId}
                  onChange={(e) => handleDebtChange(e.target.value)}
                  className="w-full bg-[#0F1A2E] border border-slate-400/15 rounded-xl px-2.5 py-2 text-xs text-[#E8EFF8] focus:outline-none"
                >
                  <option value="">{lang === 'en' ? '— Do not link to debt —' : '— အကြွေးနှင့် မချိတ်ဆက်ပါ —'}</option>
                  {activeDebts.map((d) => {
                    const rem = Math.max(0, d.amount - d.paidAmount);
                    const typeLbl = d.type === 'receivable'
                      ? lang === 'en' ? 'Receivable' : 'ရရန်'
                      : lang === 'en' ? 'Payable' : 'ပေးရန်';
                    return (
                      <option key={d.id} value={d.id}>
                        {d.person}{d.phone ? ` (${d.phone})` : ''} · {typeLbl} ({formatMoney(rem, lang)})
                      </option>
                    );
                  })}
                </select>
                {selectedDebt && (
                  <label className="flex items-center gap-2.5 text-xs text-cyan-100 cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      checked={applyDebtUpdate}
                      onChange={(e) => setApplyDebtUpdate(e.target.checked)}
                      className="rounded border-cyan-400/50"
                    />
                    <span className="leading-snug">
                      {selectedDebt.type === 'receivable'
                        ? (lang === 'en'
                            ? 'Deduct from receivable balance automatically'
                            : 'အကြွေးပြန်ရငွေ လက်ကျန်မှ အလိုအလျောက် နုတ်မည်')
                        : (lang === 'en'
                            ? 'Deduct from payable debt balance automatically'
                            : 'အကြွေးဆပ်ငွေ လက်ကျန်မှ အလိုအလျောက် နုတ်မည်')}
                    </span>
                  </label>
                )}
              </div>
            )}

            {showAutoDebtCard && autoDebtMode && (
              <AutoDebtLinkCard
                mode={autoDebtMode}
                lang={lang}
                enabled={autoLinkDebtEnabled}
                onToggle={setAutoLinkDebtEnabled}
                person={debtPerson}
                onPersonChange={(val) => {
                  debtPersonEditedRef.current = true;
                  setDebtPerson(val);
                }}
                dueDate={debtDueDate}
                onDueDateChange={setDebtDueDate}
                idPrefix="scan"
              />
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <label className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-3 py-2 min-w-0">
                <span className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Date' : 'ရက်စွဲ'}</span>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full bg-transparent text-xs text-[#E8EFF8] mt-1 focus:outline-none" />
              </label>
              <label className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-3 py-2 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Time' : 'အချိန်'}</span>
                  <span className={`text-[10px] ${timeFromReceipt ? 'text-cyan-300' : 'text-[#6C82A0]'}`}>
                    {timeFromReceipt
                      ? lang === 'en' ? 'From receipt' : 'ပုံထဲမှ'
                      : lang === 'en' ? 'Now' : 'ယခုအချိန်'}
                  </span>
                </div>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => {
                    setTime(e.target.value);
                    setTimeFromReceipt(false);
                  }}
                  className="w-full bg-transparent text-xs text-[#E8EFF8] mt-1 focus:outline-none tabular-nums"
                />
              </label>
            </div>

            {/* Editable Transaction No. card auto-filled from receipt scan */}
            <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 pl-4 pr-2 py-2.5 focus-within:border-cyan-400/60 transition-colors flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor="receipt-transaction-no" className="block text-xs text-[#9BB0C9] mb-1">
                  {lang === 'en' ? 'Transaction No. (Optional)' : 'Transaction No. (ရွေးချယ်နိုင်သည်)'}
                </label>
                <input
                  id="receipt-transaction-no"
                  type="text"
                  value={txNoInput}
                  onChange={(e) => {
                    setTxNoInput(e.target.value);
                    setCopiedTxNo(false);
                  }}
                  placeholder={lang === 'en' ? 'e.g., 01004379030348812033' : 'ဥပမာ: 01004379030348812033'}
                  maxLength={80}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-w-0 bg-transparent text-sm font-mono tabular-nums text-[#E8EFF8] focus:outline-none placeholder:text-slate-500"
                />
              </div>
              {txNoInput.trim().length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyTxNo}
                  aria-label={copiedTxNo ? (lang === 'en' ? 'Copied' : 'ကူးပြီးပါပြီ') : (lang === 'en' ? 'Copy Transaction No.' : 'Transaction No. ကူးမည်')}
                  title={copiedTxNo ? (lang === 'en' ? 'Copied' : 'ကူးပြီးပါပြီ') : (lang === 'en' ? 'Copy' : 'ကူးမည်')}
                  className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors shrink-0 border ${
                    copiedTxNo
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                      : 'bg-[#0F1A2E] border-slate-400/20 text-cyan-300 hover:bg-cyan-400/15 hover:border-cyan-400/40'
                  }`}
                >
                  <MSym name={copiedTxNo ? 'check' : 'content_copy'} size={18} />
                </button>
              )}
            </div>

            {extracted.items?.length > 0 && (
              <div className="rounded-2xl bg-[#0B1426] border border-slate-400/12 p-3">
                <div className="text-[11px] text-[#9BB0C9] mb-1.5 flex items-center gap-1">
                  <MSym name="document_scanner" size={14} /> {lang === 'en' ? 'Detected Items' : 'တွေ့ရှိသော ပစ္စည်းများ'}
                </div>
                <div className="space-y-1 max-h-24 overflow-y-auto text-xs">
                  {extracted.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-[#CBD5E1]">
                      <span className="truncate min-w-0">{it.name}</span>
                      {it.price ? (
                        <span className="tabular-nums shrink-0">
                          {lang === 'en' ? `${it.price.toLocaleString()} Ks` : formatKs(it.price)}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Merchant / Note' : 'ဆိုင်အမည် / မှတ်ချက်'}</label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Wai Wia Lin (******2592) · Payment Thanks"
                className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none resize-none leading-relaxed break-words"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button type="button" onClick={reset} className="min-h-[46px] px-4 rounded-2xl bg-slate-400/10 text-[#CBD5E1] text-xs font-semibold shrink-0">
                {lang === 'en' ? 'Retake' : 'ပြန်ရိုက်မည်'}
              </button>
              <button type="submit" disabled={saving} className="flex-1 min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300 disabled:opacity-50 min-w-0">
                {saving
                  ? (lang === 'en' ? 'Checking...' : 'စစ်ဆေးနေသည်...')
                  : applyDebtUpdate && selectedDebt && txType !== 'transfer'
                  ? (lang === 'en' ? 'Confirm & Update Debt' : 'အတည်ပြု & အကြွေးနုတ်မည်')
                  : showAutoDebtCard && autoLinkDebtEnabled
                  ? autoDebtMode === 'receivable'
                    ? (lang === 'en' ? 'Confirm & Add Receivable' : 'အတည်ပြု & ရရန်ထည့်မည်')
                    : (lang === 'en' ? 'Confirm & Add Payable' : 'အတည်ပြု & ပေးရန်ထည့်မည်')
                  : (lang === 'en' ? 'Confirm & Save' : 'အတည်ပြု သိမ်းဆည်းမည်')}
              </button>
            </div>
          </form>
        )}
      </div>
    </BottomSheet>
  );
};
