import { AppDataState, Category, Transaction, TransactionType, Wallet } from '../types';
import { currentTimeStr, generateId, todayDateStr } from './format';

export function buildTransactionSignature(
  tx: Pick<Transaction, 'date' | 'time' | 'type' | 'amount' | 'note'>,
  walletName: string,
  categoryName: string
): string {
  return [
    tx.date.trim(),
    (tx.time || '').trim(),
    tx.type,
    Math.round(tx.amount),
    walletName.trim().toLowerCase(),
    categoryName.trim().toLowerCase(),
    (tx.note || '').trim().toLowerCase(),
  ].join('|');
}

function csvEscape(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportTransactionsToCsv(state: AppDataState): string {
  const walletMap = new Map(state.wallets.map((w) => [w.id, w.name]));
  const catMap = new Map(state.categories.map((c) => [c.id, c.name]));
  const tagMap = new Map(state.tags.map((t) => [t.id, t.name]));

  const header = ['id', 'date', 'time', 'type', 'amount', 'currency', 'originalAmount', 'fxRateToMmk', 'wallet', 'toWallet', 'category', 'tags', 'Transaction No.', 'note'];
  const rows = state.transactions.map((tx) => [
    tx.id,
    tx.date,
    tx.time,
    tx.type,
    tx.amount,
    tx.currency || 'MMK',
    tx.originalAmount ?? tx.amount,
    tx.fxRateToMmk ?? 1,
    walletMap.get(tx.walletId) || '',
    tx.toWalletId ? walletMap.get(tx.toWalletId) || '' : '',
    tx.categoryId ? catMap.get(tx.categoryId) || '' : '',
    tx.tagIds.map((id) => tagMap.get(id) || '').filter(Boolean).join(';'),
    (tx.transactionNo ?? tx.txNo ?? '').trim(),
    tx.note,
  ]);

  const lines = [header.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))];
  // Prepend UTF-8 BOM so Excel displays Burmese Unicode properly
  return '\uFEFF' + lines.join('\r\n');
}

export function exportMonthlyPeriodToCsv(
  state: AppDataState,
  range: { startDate: string; endDate: string; label: string }
): string {
  const walletMap = new Map(state.wallets.map((w) => [w.id, w.name]));
  const catMap = new Map(state.categories.map((c) => [c.id, c.name]));
  const tagMap = new Map(state.tags.map((t) => [t.id, t.name]));

  const filtered = state.transactions
    .filter((tx) => tx.date >= range.startDate && tx.date <= range.endDate)
    .sort((a, b) => (a.date === b.date ? (a.time || '').localeCompare(b.time || '') : a.date.localeCompare(b.date)));

  let totalIncome = 0;
  let totalExpense = 0;
  for (const tx of filtered) {
    if (tx.type === 'income') totalIncome += tx.amount;
    else if (tx.type === 'expense') totalExpense += tx.amount;
  }

  const header = ['date', 'time', 'type', 'amountMMK', 'currency', 'originalAmount', 'fxRateToMmk', 'wallet', 'toWallet', 'category', 'tags', 'Transaction No.', 'note'];
  const rows = filtered.map((tx) => [
    tx.date,
    tx.time || '',
    tx.type,
    Math.round(tx.amount),
    tx.currency || 'MMK',
    tx.originalAmount ?? Math.round(tx.amount),
    tx.fxRateToMmk ?? 1,
    walletMap.get(tx.walletId) || '',
    tx.toWalletId ? walletMap.get(tx.toWalletId) || '' : '',
    tx.categoryId ? catMap.get(tx.categoryId) || '' : '',
    tx.tagIds.map((id) => tagMap.get(id) || '').filter(Boolean).join(';'),
    (tx.transactionNo ?? tx.txNo ?? '').trim(),
    tx.note || '',
  ]);

  const summaryRows = [
    [],
    ['Period', range.label, `${range.startDate} ~ ${range.endDate}`],
    ['Total Income (MMK)', Math.round(totalIncome)],
    ['Total Expense (MMK)', Math.round(totalExpense)],
    ['Net Balance (MMK)', Math.round(totalIncome - totalExpense)],
  ];

  const lines = [
    header.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
    ...summaryRows.map((r) => r.map(csvEscape).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function parseCsvLines(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export interface ImportSummary {
  importedCount: number;
  skippedCount: number;
  newTransactions: Transaction[];
  newWallets: Wallet[];
  newCategories: Category[];
  error?: string;
}

export function parseCsvImport(rawText: string, existing: AppDataState): ImportSummary {
  const rows = parseCsvLines(rawText);
  if (rows.length < 2) {
    return {
      importedCount: 0,
      skippedCount: 0,
      newTransactions: [],
      newWallets: [],
      newCategories: [],
      error: 'CSV ဖိုင်တွင် ဒေတာမရှိပါ။',
    };
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (name: string) => headers.indexOf(name.toLowerCase());

  const existingIds = new Set(existing.transactions.map((t) => t.id));
  const walletById = new Map(existing.wallets.map((w) => [w.id, w]));
  const walletByName = new Map(existing.wallets.map((w) => [w.name.toLowerCase(), w]));
  const catById = new Map(existing.categories.map((c) => [c.id, c]));
  const catByName = new Map(existing.categories.map((c) => [c.name.toLowerCase(), c]));
  const tagByName = new Map(existing.tags.map((t) => [t.name.toLowerCase(), t]));

  const existingSigs = new Set(
    existing.transactions.map((tx) =>
      buildTransactionSignature(
        tx,
        walletById.get(tx.walletId)?.name || '',
        tx.categoryId ? catById.get(tx.categoryId)?.name || '' : ''
      )
    )
  );

  const newTransactions: Transaction[] = [];
  const newWallets: Wallet[] = [];
  const newCategories: Category[] = [];
  let skippedCount = 0;

  const fallbackWallet = existing.wallets[0];
  const nowIso = new Date().toISOString();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (key: string) => {
      const k = idx(key);
      return k >= 0 ? (r[k] ?? '').trim() : '';
    };

    const rawId = get('id');
    const rawDate = get('date') || todayDateStr();
    const rawTime = get('time') || currentTimeStr();
    const rawType = (get('type').toLowerCase() as TransactionType) || 'expense';
    const type: TransactionType =
      rawType === 'income' || rawType === 'expense' || rawType === 'transfer' ? rawType : 'expense';
    const amount = Math.abs(Number(get('amount').replace(/,/g, '')));
    if (!Number.isFinite(amount) || amount <= 0) {
      skippedCount++;
      continue;
    }

    const walletName = get('wallet');
    let wallet = walletByName.get(walletName.toLowerCase()) || fallbackWallet;
    if (walletName && !walletByName.has(walletName.toLowerCase())) {
      const created: Wallet = {
        id: generateId('w'),
        name: walletName,
        icon: 'wallet',
        color: '#94A3B8',
        openingBalance: 0,
        createdAt: nowIso,
      };
      newWallets.push(created);
      walletByName.set(walletName.toLowerCase(), created);
      walletById.set(created.id, created);
      wallet = created;
    }

    const toWalletName = get('toWallet');
    const toWallet = toWalletName ? walletByName.get(toWalletName.toLowerCase()) : undefined;

    const categoryName = get('category');
    let category = categoryName ? catByName.get(categoryName.toLowerCase()) : undefined;
    if (type !== 'transfer' && categoryName && !category) {
      const createdCat: Category = {
        id: generateId('c'),
        name: categoryName,
        type,
        icon: 'tag',
        color: '#22D3EE',
      };
      newCategories.push(createdCat);
      catByName.set(categoryName.toLowerCase(), createdCat);
      catById.set(createdCat.id, createdCat);
      category = createdCat;
    }

    const note = get('note');
    const rawTxNo = get('Transaction No.') || get('transactionNo') || get('txNo');
    const tagNames = get('tags')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    const tagIds = tagNames
      .map((tn) => tagByName.get(tn.toLowerCase())?.id)
      .filter((id): id is string => !!id);

    const tx: Transaction = {
      id: rawId && !existingIds.has(rawId) ? rawId : generateId('tx'),
      type,
      amount,
      walletId: wallet.id,
      toWalletId: type === 'transfer' ? toWallet?.id : undefined,
      categoryId: type !== 'transfer' ? category?.id : undefined,
      date: rawDate,
      time: rawTime,
      note,
      transactionNo: rawTxNo || undefined,
      txNo: rawTxNo || undefined,
      tagIds,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const sig = buildTransactionSignature(tx, wallet.name, category?.name || '');
    if ((rawId && existingIds.has(rawId)) || existingSigs.has(sig)) {
      skippedCount++;
      continue;
    }

    existingIds.add(tx.id);
    existingSigs.add(sig);
    newTransactions.push(tx);
  }

  return {
    importedCount: newTransactions.length,
    skippedCount,
    newTransactions,
    newWallets,
    newCategories,
  };
}

export interface JsonImportSummary {
  importedCount: number;
  skippedCount: number;
  mergedState: Partial<AppDataState>;
  error?: string;
}

export function parseJsonImport(rawText: string, existing: AppDataState): JsonImportSummary {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      importedCount: 0,
      skippedCount: 0,
      mergedState: {},
      error: 'JSON ဖိုင်ဖွဲ့စည်းပုံ မှားယွင်းနေပါသည်။',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      importedCount: 0,
      skippedCount: 0,
      mergedState: {},
      error: 'JSON ဒေတာ မမှန်ကန်ပါ။',
    };
  }

  const incoming = parsed as Partial<AppDataState>;
  let importedCount = 0;
  let skippedCount = 0;

  const mergeById = <T extends { id: string }>(current: T[], next?: T[]): T[] => {
    if (!Array.isArray(next)) return current;
    const seen = new Set(current.map((item) => item.id));
    const added: T[] = [];
    for (const item of next) {
      if (!item || typeof item.id !== 'string') continue;
      if (seen.has(item.id)) {
        skippedCount++;
      } else {
        seen.add(item.id);
        added.push(item);
        importedCount++;
      }
    }
    return [...current, ...added];
  };

  const wallets = mergeById(existing.wallets, incoming.wallets);
  const categories = mergeById(existing.categories, incoming.categories);
  const tags = mergeById(existing.tags, incoming.tags);
  const budgets = mergeById(existing.budgets, incoming.budgets);
  const recurringRules = mergeById(existing.recurringRules, incoming.recurringRules);
  const debts = mergeById(existing.debts, incoming.debts);
  const savingsGoals = mergeById(existing.savingsGoals, incoming.savingsGoals);
  const hiddenNotes = mergeById(existing.hiddenNotes, incoming.hiddenNotes);

  // Deduplicate transactions by both id and content signature
  const wMap = new Map(wallets.map((w) => [w.id, w.name]));
  const cMap = new Map(categories.map((c) => [c.id, c.name]));
  const txIds = new Set(existing.transactions.map((t) => t.id));
  const txSigs = new Set(
    existing.transactions.map((tx) =>
      buildTransactionSignature(tx, wMap.get(tx.walletId) || '', tx.categoryId ? cMap.get(tx.categoryId) || '' : '')
    )
  );
  const addedTx: Transaction[] = [];
  if (Array.isArray(incoming.transactions)) {
    for (const tx of incoming.transactions) {
      if (!tx || typeof tx !== 'object' || !tx.amount || tx.amount <= 0) continue;
      const sig = buildTransactionSignature(
        tx,
        wMap.get(tx.walletId) || '',
        tx.categoryId ? cMap.get(tx.categoryId) || '' : ''
      );
      if (txIds.has(tx.id) || txSigs.has(sig)) {
        skippedCount++;
      } else {
        txIds.add(tx.id);
        txSigs.add(sig);
        addedTx.push(tx);
        importedCount++;
      }
    }
  }

  return {
    importedCount,
    skippedCount,
    mergedState: {
      wallets,
      categories,
      tags,
      transactions: [...existing.transactions, ...addedTx],
      budgets,
      recurringRules,
      debts,
      savingsGoals,
      hiddenNotes,
    },
  };
}
