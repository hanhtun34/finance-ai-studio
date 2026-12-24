import React, { useRef, useState } from 'react';
import { ReceiptScanResult } from '../types';
import { useFinance } from '../context/FinanceContext';
import { currentTimeStr, formatKs, parseReceiptTime, resolveScanTime, safeParseNumber, todayDateStr } from '../utils/format';
import { GeminiRotateError } from '../utils/apiKeys';
import { BottomSheet } from './UI';
import { ApiKeyDrawer } from './ApiKeyDrawer';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';

async function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas error'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve({ base64: dataUrl, mimeType: 'image/jpeg' });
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
}> = ({ open, onClose }) => {
  const {
    data,
    lang,
    saveTransaction,
    isOnline,
    runOversightCheck,
    activeNovaKeyMask,
    runWithGeminiKeyRotation,
  } = useFinance();
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rotateNotice, setRotateNotice] = useState<string | null>(null);
  const [keyDrawerOpen, setKeyDrawerOpen] = useState(false);
  const [extracted, setExtracted] = useState<ReceiptScanResult | null>(null);

  // Editable confirmation fields — NEVER auto-saved!
  const [amountRaw, setAmountRaw] = useState('');
  const [date, setDate] = useState(todayDateStr());
  const [time, setTime] = useState(currentTimeStr());
  const [timeFromReceipt, setTimeFromReceipt] = useState(false);
  const [walletId, setWalletId] = useState(data.wallets[0]?.id || '');
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');

  const reset = () => {
    setPreview(null);
    setLoading(false);
    setSaving(false);
    setError(null);
    setRotateNotice(null);
    setExtracted(null);
    setAmountRaw('');
    setDate(todayDateStr());
    setTime(currentTimeStr());
    setTimeFromReceipt(false);
  };

  const handleClose = () => {
    reset();
    onClose();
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

    setError(null);
    setExtracted(null);
    setLoading(true);
    try {
      const ov = await runOversightCheck({
        action: 'scan_receipt',
        summary: 'Scan receipt image using Gemini Vision',
      });
      if (!ov.allowed) {
        setError(ov.entry.reason);
        setLoading(false);
        return;
      }

      const { base64, mimeType } = await compressImageToBase64(file);
      setPreview(base64);
      const expenseCats = data.categories.filter((c) => c.type === 'expense');

      const { result: json } = await runWithGeminiKeyRotation(
        async (customApiKey) => {
          const res = await fetch('/api/gemini/scan-receipt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: base64,
              mimeType,
              categories: expenseCats.map((c) => c.name),
              customApiKey,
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
        },
        (notice) => setRotateNotice(notice)
      );

      const result = json.result as ReceiptScanResult;
      setExtracted(result);
      setAmountRaw(result.amount > 0 ? String(Math.round(result.amount)) : '');
      const resolvedTime = resolveScanTime(result.time);
      setDate(result.date && /^\d{4}-\d{2}-\d{2}$/.test(result.date) ? result.date : todayDateStr());
      setTime(resolvedTime.time);
      setTimeFromReceipt(resolvedTime.fromReceipt);
      setWalletId(data.wallets[0]?.id || '');

      const matchedCat =
        expenseCats.find((c) => c.name === result.categoryHint) ||
        expenseCats.find((c) => result.categoryHint && c.name.includes(result.categoryHint)) ||
        expenseCats[0];
      setCategoryId(matchedCat?.id || '');
      setNote([result.merchant, result.note].filter(Boolean).join(' · '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Receipt scan failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = safeParseNumber(amountRaw);
    if (amount <= 0) {
      setError(lang === 'en' ? 'Amount must be greater than 0.' : 'ပမာဏသည် ၀ ထက် ကြီးရပါမည်။');
      return;
    }
    if (!walletId) {
      setError(lang === 'en' ? 'Please select a wallet.' : 'ပိုက်ဆံအိတ် ရွေးချယ်ပါ။');
      return;
    }
    setSaving(true);
    setError(null);
    const ov = await runOversightCheck({
      action: 'receipt_save',
      amount,
      note: note.trim(),
      summary: `Save scanned receipt: ${amount.toLocaleString()} Ks (${note.trim() || 'Receipt'})`,
    });
    setSaving(false);

    if (!ov.allowed) {
      setError(`${getText(lang, 'novaBlockedTitle')}: ${ov.entry.reason}`);
      return;
    }

    const finalDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayDateStr();
    const finalTime = parseReceiptTime(time) || currentTimeStr();

    saveTransaction({
      type: 'expense',
      amount,
      walletId,
      categoryId: categoryId || data.categories.find((c) => c.type === 'expense')?.id,
      date: finalDate,
      time: finalTime,
      note: note.trim(),
      tagIds: [],
    });
    handleClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={handleClose}
      title={lang === 'en' ? 'Receipt Scan (AI Vision)' : 'ပြေစာ စကန်ဖတ်ရန် (AI Vision)'}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
        <input ref={uploadRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />

        {/* Compact API Key indicator & tap-to-open drawer */}
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => setKeyDrawerOpen((v) => !v)}
            className={`min-h-[32px] px-2.5 rounded-xl border text-[11px] font-mono flex items-center gap-1.5 transition-colors ${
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
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              <MSym name="sync" size={14} className="shrink-0" />
              <span className="truncate">{rotateNotice}</span>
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
                ? 'Take a photo or upload a receipt to extract details. Nothing is saved until you confirm.'
                : 'ပြေစာဓာတ်ပုံ ရိုက်၍ သို့မဟုတ် တင်၍ အချက်အလက်များကို အလိုအလျောက် ဖတ်ရှုနိုင်ပါသည်။ သင်ကိုယ်တိုင် အတည်ပြုမှသာ မှတ်တမ်းသိမ်းဆည်းပါမည်။'}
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
          <div className="rounded-2xl overflow-hidden border border-slate-400/15 bg-[#0A1324] max-h-48 flex items-center justify-center">
            <img src={preview} alt="Receipt preview" className="max-h-48 w-auto object-contain" />
          </div>
        )}

        {loading && (
          <div className="flex flex-col items-center justify-center py-6 text-cyan-300 gap-2">
            <MSym name="progress_activity" size={26} className="animate-spin" />
            <span className="text-xs font-medium">
              {lang === 'en' ? 'Extracting receipt details...' : 'Gemini AI ဖြင့် ပြေစာဖတ်ရှုနေပါသည်...'}
            </span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-2xl bg-rose-500/10 border border-rose-400/30 p-3.5 text-xs text-rose-200">
            <MSym name="warning" size={18} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {extracted && !loading && (
          <form onSubmit={handleConfirmSave} className="space-y-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 rounded-xl px-3 py-2">
              <MSym name="check_circle" size={16} className="shrink-0" filled />
              <span>
                {lang === 'en'
                  ? 'Extracted. Review/edit and tap Confirm to save.'
                  : 'ဖတ်ရှုပြီးပါပြီ။ အောက်ပါအချက်အလက်များကို စစ်ဆေး/ပြင်ဆင်ပြီး အတည်ပြုပါ။'}
              </span>
            </div>

            {extracted.items?.length > 0 && (
              <div className="rounded-2xl bg-[#0B1426] border border-slate-400/12 p-3">
                <div className="text-[11px] text-[#9BB0C9] mb-1.5 flex items-center gap-1">
                  <MSym name="document_scanner" size={14} /> {lang === 'en' ? 'Detected Items' : 'တွေ့ရှိသော ပစ္စည်းများ'}
                </div>
                <div className="space-y-1 max-h-24 overflow-y-auto text-xs">
                  {extracted.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-[#CBD5E1]">
                      <span className="truncate">{it.name}</span>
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
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Amount (Ks) *' : 'ပမာဏ (ကျပ်) *'}</label>
              <input
                type="number"
                inputMode="decimal"
                value={amountRaw}
                onChange={(e) => setAmountRaw(e.target.value)}
                className="w-full bg-transparent text-xl font-bold text-[#E8EFF8] tabular-nums mt-0.5 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-3 py-2">
                <span className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Wallet' : 'ပိုက်ဆံအိတ်'}</span>
                <select value={walletId} onChange={(e) => setWalletId(e.target.value)} className="w-full bg-[#16243D] text-xs text-[#E8EFF8] mt-1 focus:outline-none">
                  {data.wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </label>
              <label className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-3 py-2">
                <span className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Category' : 'အမျိုးအစား'}</span>
                <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full bg-[#16243D] text-xs text-[#E8EFF8] mt-1 focus:outline-none">
                  {data.categories.filter((c) => c.type === 'expense').map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-3 py-2">
                <span className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Date' : 'ရက်စွဲ'}</span>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full bg-transparent text-xs text-[#E8EFF8] mt-1 focus:outline-none" />
              </label>
              <label className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-3 py-2">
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

            <div className="rounded-2xl bg-[#16243D] border border-slate-400/15 px-4 py-2.5">
              <label className="text-[11px] text-[#9BB0C9]">{lang === 'en' ? 'Merchant / Note' : 'ဆိုင်အမည် / မှတ်ချက်'}</label>
              <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className="w-full bg-transparent text-sm text-[#E8EFF8] mt-0.5 focus:outline-none" />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button type="button" onClick={reset} className="min-h-[46px] px-4 rounded-2xl bg-slate-400/10 text-[#CBD5E1] text-xs font-semibold">
                {lang === 'en' ? 'Retake' : 'ပြန်ရိုက်မည်'}
              </button>
              <button type="submit" disabled={saving} className="flex-1 min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300 disabled:opacity-50">
                {saving ? (lang === 'en' ? 'Checking...' : 'စစ်ဆေးနေသည်...') : (lang === 'en' ? 'Confirm & Save' : 'အတည်ပြု သိမ်းဆည်းမည်')}
              </button>
            </div>
          </form>
        )}
      </div>
    </BottomSheet>
  );
};
