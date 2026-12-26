import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HiddenNote, HiddenNoteAttachment, Transaction } from '../types';
import { useFinance } from '../context/FinanceContext';
import {
  formatBurmeseDate,
  formatCompactKs,
  generateId,
  MYANMAR_MONTHS,
  MYANMAR_WEEKDAYS_TINY,
  todayDateStr,
  toDateStr,
} from '../utils/format';
import { formatFileSize } from '../utils/financeHelpers';
import { TransactionRow } from './SharedFinance';
import { BottomSheet, ConfirmDialog } from './UI';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const STEALTH_IDLE_RESET_MS = 6000;
const MAX_ATTACHMENT_BYTES = 1024 * 1024; // 1MB cap per file/audio
const MAX_AUDIO_RECORD_SEC = 30;

async function resizePhotoToDataUrl(file: File): Promise<{ dataUrl: string; size: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('invalid_image'));
      img.onload = () => {
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('canvas_unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        const approxBytes = Math.round((dataUrl.length * 3) / 4);
        resolve({ dataUrl, size: approxBytes });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

export const CalendarView: React.FC<{
  onEditTx: (tx: Transaction) => void;
  onAddTxForDate: (date: string) => void;
}> = ({ onEditTx, onAddTxForDate }) => {
  const {
    data,
    lang,
    hiddenNotesUnlocked,
    hiddenNotesLockCountdown,
    setHiddenNotesSequence,
    attemptUnlockHiddenNotes,
    lockHiddenNotes,
    saveHiddenNote,
    deleteHiddenNote,
  } = useFinance();

  const [viewMonth, setViewMonth] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayDateStr());

  // First-time setup (only when no sequence set yet) OR change-sequence (only while unlocked)
  const [sequenceMode, setSequenceMode] = useState<'normal' | 'setup'>('normal');
  const [tappedSeq, setTappedSeq] = useState<number[]>([]);

  // Silent rolling buffer for stealth unlock — zero UI feedback on normal or wrong taps
  const stealthBufferRef = useRef<number[]>([]);
  const stealthLastTapRef = useRef<number>(0);

  // Hidden note editor sheet (ONLY accessible while unlocked)
  const [noteSheetOpen, setNoteSheetOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<HiddenNote | null>(null);
  const [noteText, setNoteText] = useState('');
  const [noteAttachments, setNoteAttachments] = useState<HiddenNoteAttachment[]>([]);
  const [attachErr, setAttachErr] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [lightboxAtt, setLightboxAtt] = useState<HiddenNoteAttachment | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);

  const stopRecording = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setIsRecording(false);
    setRecordSec(0);
  };

  const hasSequenceSet = Boolean(
    data.settings.hiddenNotesSequenceHash && data.settings.hiddenNotesSequenceLength > 0
  );
  const requiredLen = hasSequenceSet ? data.settings.hiddenNotesSequenceLength : 3;

  // Auto re-lock immediately when leaving Calendar so it always returns to full stealth
  useEffect(() => {
    return () => {
      stopRecording();
      lockHiddenNotes();
    };
  }, [lockHiddenNotes]);

  // Clear any editor/setup UI immediately upon re-locking
  useEffect(() => {
    if (!hiddenNotesUnlocked) {
      stopRecording();
      setNoteSheetOpen(false);
      setEditingNote(null);
      setNoteText('');
      setNoteAttachments([]);
      setAttachErr(null);
      setLightboxAtt(null);
      setDeletingNoteId(null);
      if (hasSequenceSet) {
        setSequenceMode('normal');
        setTappedSeq([]);
      }
    }
  }, [hiddenNotesUnlocked, hasSequenceSet]);

  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const firstDayOffset = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const dailyTotals = useMemo(() => {
    const map: Record<string, { inc: number; exp: number }> = {};
    for (const tx of data.transactions) {
      if (tx.type === 'transfer') continue;
      if (!map[tx.date]) map[tx.date] = { inc: 0, exp: 0 };
      if (tx.type === 'income') map[tx.date].inc += tx.amount;
      else map[tx.date].exp += tx.amount;
    }
    return map;
  }, [data.transactions]);

  // NEVER expose hidden-note markers while locked
  const hiddenNoteDates = useMemo(() => {
    if (!hiddenNotesUnlocked) return new Set<string>();
    return new Set(data.hiddenNotes.map((n) => n.date));
  }, [hiddenNotesUnlocked, data.hiddenNotes]);

  const selectedDayTx = useMemo(
    () =>
      data.transactions
        .filter((tx) => tx.date === selectedDate)
        .sort((a, b) => b.time.localeCompare(a.time)),
    [data.transactions, selectedDate]
  );

  const selectedDayHiddenNotes = useMemo(() => {
    if (!hiddenNotesUnlocked) return [];
    return data.hiddenNotes.filter((n) => n.date === selectedDate);
  }, [hiddenNotesUnlocked, data.hiddenNotes, selectedDate]);

  const handleDayTap = async (dayNum: number) => {
    const dateStr = toDateStr(new Date(year, month, dayNum));

    // Setup or change-sequence mode (only reachable when no sequence exists yet OR while secretly unlocked)
    if (sequenceMode === 'setup' && (!hasSequenceSet || hiddenNotesUnlocked)) {
      const next = [...tappedSeq, dayNum];
      setTappedSeq(next);
      if (next.length >= 3) {
        await setHiddenNotesSequence(next);
        setTappedSeq([]);
        setSequenceMode('normal');
      }
      return;
    }

    // Always behave like a completely normal calendar day tap
    setSelectedDate(dateStr);

    // Silent stealth sequence check when locked and sequence is configured
    if (hasSequenceSet && !hiddenNotesUnlocked) {
      const now = Date.now();
      if (now - stealthLastTapRef.current > STEALTH_IDLE_RESET_MS) {
        stealthBufferRef.current = [];
      }
      stealthLastTapRef.current = now;
      const nextBuf = [...stealthBufferRef.current, dayNum].slice(-requiredLen);
      stealthBufferRef.current = nextBuf;

      if (nextBuf.length === requiredLen) {
        const ok = await attemptUnlockHiddenNotes(nextBuf);
        if (ok) {
          stealthBufferRef.current = [];
          stealthLastTapRef.current = 0;
        }
      }
    }
  };

  const openNewHiddenNote = () => {
    stopRecording();
    setEditingNote(null);
    setNoteText('');
    setNoteAttachments([]);
    setAttachErr(null);
    setNoteSheetOpen(true);
  };

  const openEditHiddenNote = (n: HiddenNote) => {
    stopRecording();
    setEditingNote(n);
    setNoteText(n.content);
    setNoteAttachments(Array.isArray(n.attachments) ? n.attachments : []);
    setAttachErr(null);
    setNoteSheetOpen(true);
  };

  const handlePhotoAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttachErr(null);
    if (!file.type.startsWith('image/')) {
      setAttachErr(lang === 'en' ? 'Choose an image file.' : 'ဓာတ်ပုံဖိုင်သာ ရွေးချယ်ပါ။');
      return;
    }
    try {
      const { dataUrl, size } = await resizePhotoToDataUrl(file);
      setNoteAttachments((prev) => [
        ...prev,
        {
          id: generateId('att'),
          kind: 'photo',
          name: file.name || 'photo.jpg',
          mimeType: 'image/jpeg',
          size,
          dataUrl,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {
      setAttachErr(lang === 'en' ? 'Failed to attach photo.' : 'ဓာတ်ပုံ ထည့်သွင်း၍ မရပါ။');
    }
  };

  const handleAudioAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttachErr(null);
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setAttachErr(lang === 'en' ? 'Audio file exceeds 1 MB limit.' : 'အသံဖိုင်သည် 1 MB ထက် ကြီးနေပါသည်။');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setNoteAttachments((prev) => [
        ...prev,
        {
          id: generateId('att'),
          kind: 'audio',
          name: file.name || 'audio.mp3',
          mimeType: file.type || 'audio/mpeg',
          size: file.size,
          dataUrl,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {
      setAttachErr(lang === 'en' ? 'Failed to attach audio.' : 'အသံဖိုင် ထည့်သွင်း၍ မရပါ။');
    }
  };

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttachErr(null);
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setAttachErr(lang === 'en' ? 'File exceeds 1 MB limit.' : 'ဖိုင်သည် 1 MB ထက် ကြီးနေပါသည်။');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setNoteAttachments((prev) => [
        ...prev,
        {
          id: generateId('att'),
          kind: 'file',
          name: file.name || 'document',
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          dataUrl,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {
      setAttachErr(lang === 'en' ? 'Failed to attach file.' : 'ဖိုင် ထည့်သွင်း၍ မရပါ။');
    }
  };

  const handleStartAudioRecord = async () => {
    setAttachErr(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAttachErr(
        lang === 'en'
          ? 'Microphone recording is unavailable in this browser. Upload an audio file instead.'
          : 'ဤ Browser တွင် အသံဖမ်း၍ မရပါ။ အသံဖိုင် တင်သွင်းနိုင်ပါသည်။'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recordChunksRef.current = [];
      mediaRecorderRef.current = recorder;
      const startedAt = Date.now();
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const durSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        if (blob.size > 0 && blob.size <= MAX_ATTACHMENT_BYTES) {
          const reader = new FileReader();
          reader.onload = () => {
            setNoteAttachments((prev) => [
              ...prev,
              {
                id: generateId('att'),
                kind: 'audio',
                name: `recording-${durSec}s.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`,
                mimeType: blob.type || 'audio/webm',
                size: blob.size,
                durationSec: durSec,
                dataUrl: String(reader.result),
                createdAt: new Date().toISOString(),
              },
            ]);
          };
          reader.readAsDataURL(blob);
        } else if (blob.size > MAX_ATTACHMENT_BYTES) {
          setAttachErr(lang === 'en' ? 'Recording exceeded 1 MB limit.' : 'အသံဖမ်းမှုသည် 1 MB ထက် ကြီးနေပါသည်။');
        }
      };
      recorder.start();
      setIsRecording(true);
      setRecordSec(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((s) => {
          const next = s + 1;
          if (next >= MAX_AUDIO_RECORD_SEC) {
            stopRecording();
          }
          return next;
        });
      }, 1000);
    } catch {
      setAttachErr(
        lang === 'en'
          ? 'Microphone permission denied. You can upload an audio file instead.'
          : 'မိုက်ခရိုဖုန်း ခွင့်ပြုချက် မရပါ။ အသံဖိုင် တင်သွင်းနိုင်ပါသည်။'
      );
      stopRecording();
    }
  };

  const downloadAttachment = (att: HiddenNoteAttachment) => {
    const a = document.createElement('a');
    a.href = att.dataUrl;
    a.download = att.name || 'attachment';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleSaveHiddenNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (isRecording) stopRecording();
    if (!noteText.trim() && noteAttachments.length === 0) return;
    saveHiddenNote(selectedDate, noteText.trim(), editingNote?.id, noteAttachments);
    setNoteSheetOpen(false);
    setNoteAttachments([]);
    setAttachErr(null);
  };

  const today = todayDateStr();
  const cells: Array<number | null> = [
    ...Array.from({ length: firstDayOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const monthLabel = lang === 'en' ? `${EN_MONTHS[month]} ${year}` : `${MYANMAR_MONTHS[month]} ${year}`;
  const weekdays = lang === 'en' ? EN_WEEKDAYS : MYANMAR_WEEKDAYS_TINY;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h1 className="text-lg font-bold text-[#E8EFF8]">{getText(lang, 'calendarTitle')}</h1>

        {/* STEALTH RULE: Once sequence is set and locked, render NOTHING here at all. */}
        <div className="flex items-center gap-2">
          {hiddenNotesUnlocked ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setTappedSeq([]);
                  setSequenceMode((m) => (m === 'setup' ? 'normal' : 'setup'));
                }}
                className={`min-h-[38px] px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                  sequenceMode === 'setup'
                    ? 'bg-cyan-400 text-[#061220] border-cyan-400'
                    : 'bg-[#0F1A2E] text-cyan-200 border-cyan-400/30 hover:bg-cyan-400/10'
                }`}
              >
                <MSym name="key" size={15} />
                {sequenceMode === 'setup'
                  ? getText(lang, 'cancel')
                  : lang === 'en'
                  ? 'Change Sequence'
                  : 'သော့ပြောင်းရန်'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSequenceMode('normal');
                  setTappedSeq([]);
                  lockHiddenNotes();
                }}
                className="min-h-[38px] px-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <MSym name="lock_open" size={15} />
                {lang === 'en' ? `Lock (${hiddenNotesLockCountdown}s)` : `ပိတ်မည် (${hiddenNotesLockCountdown}s)`}
              </button>
            </>
          ) : !hasSequenceSet ? (
            <button
              type="button"
              onClick={() => {
                setTappedSeq([]);
                setSequenceMode((m) => (m === 'setup' ? 'normal' : 'setup'));
              }}
              className={`min-h-[38px] px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                sequenceMode === 'setup'
                  ? 'bg-cyan-400 text-[#061220] border-cyan-400'
                  : 'bg-[#0F1A2E] text-[#CBD5E1] border-slate-400/18 hover:border-cyan-400/40'
              }`}
            >
              <MSym name="key" size={15} />
              {sequenceMode === 'setup' ? getText(lang, 'cancel') : getText(lang, 'setSecretSeq')}
            </button>
          ) : null}
        </div>
      </div>

      {/* First-time setup or unlocked change-sequence instructions */}
      {sequenceMode === 'setup' && (!hasSequenceSet || hiddenNotesUnlocked) && (
        <div className="rounded-2xl px-4 py-3 border text-xs flex items-center justify-between gap-3 border-cyan-400/35 bg-cyan-400/10 text-cyan-100">
          <div className="min-w-0">
            <div className="font-semibold">
              {lang === 'en'
                ? 'Tap 3 dates in order to set unlock sequence'
                : 'သော့သတ်မှတ်ရန် ရက်စွဲ ၃ ခု အစီအစဉ်လိုက် နှိပ်ပါ'}
            </div>
            {tappedSeq.length > 0 && (
              <div className="mt-1 text-cyan-200/80">
                {lang === 'en' ? 'Selected' : 'ရွေးပြီး'}: {tappedSeq.join(' → ')}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`h-2.5 w-2.5 rounded-full transition-colors ${
                  i < tappedSeq.length ? 'bg-cyan-300' : 'bg-slate-500/40'
                }`}
              />
            ))}
          </div>
        </div>
      )}

      {/* Month Calendar Card */}
      <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 p-3 sm:p-4">
        <div className="flex items-center justify-between mb-3 px-1">
          <button
            type="button"
            onClick={() => setViewMonth(new Date(year, month - 1, 1))}
            aria-label={lang === 'en' ? 'Previous month' : 'ယခင်လ'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-slate-400/10 text-[#CBD5E1]"
          >
            <MSym name="chevron_left" size={20} />
          </button>
          <div className="text-sm font-semibold text-[#E8EFF8]">{monthLabel}</div>
          <button
            type="button"
            onClick={() => setViewMonth(new Date(year, month + 1, 1))}
            aria-label={lang === 'en' ? 'Next month' : 'နောက်လ'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-slate-400/10 text-[#CBD5E1]"
          >
            <MSym name="chevron_right" size={20} />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 mb-1">
          {weekdays.map((wd) => (
            <div key={wd} className="text-center text-[11px] font-medium text-[#CBD5E1] py-1">
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {cells.map((dayNum, idx) => {
            if (dayNum === null) return <div key={`empty_${idx}`} className="min-h-[54px]" />;
            const dateStr = toDateStr(new Date(year, month, dayNum));
            const totals = dailyTotals[dateStr];
            const isSelected = sequenceMode === 'normal' && selectedDate === dateStr;
            const isToday = dateStr === today;
            const hasHidden = hiddenNotesUnlocked && hiddenNoteDates.has(dateStr);
            const hasDueDebt = data.debts.some((d) => !d.settled && d.amount - d.paidAmount > 0 && d.dueDate === dateStr);
            const isDueOverdue = hasDueDebt && dateStr < today;

            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => handleDayTap(dayNum)}
                className={`min-h-[54px] sm:min-h-[62px] rounded-xl p-1 flex flex-col items-center justify-start transition-colors border min-w-0 overflow-hidden ${
                  isSelected
                    ? 'bg-cyan-400/15 border-cyan-400/50'
                    : isToday
                    ? 'bg-[#16243D] border-slate-400/30'
                    : 'bg-[#0B1426]/50 border-transparent hover:bg-[#16243D]/70'
                }`}
              >
                <span
                  className={`text-[11px] font-semibold tabular-nums leading-tight ${
                    isSelected ? 'text-cyan-200' : isToday ? 'text-[#F1F5F9]' : 'text-[#CBD5E1]'
                  }`}
                >
                  {dayNum}
                </span>
                <div className="mt-0.5 w-full space-y-0.5 text-center leading-none">
                  {totals && Math.round(totals.inc) > 0 ? (
                    <div className="text-[10px] sm:text-[11px] text-emerald-400 tabular-nums truncate leading-tight">
                      +{formatCompactKs(totals.inc)}
                    </div>
                  ) : null}
                  {totals && Math.round(totals.exp) > 0 ? (
                    <div className="text-[10px] sm:text-[11px] text-rose-400 tabular-nums truncate leading-tight">
                      -{formatCompactKs(totals.exp)}
                    </div>
                  ) : null}
                  {hasDueDebt && (
                    <div className={`text-[10px] font-semibold leading-none truncate ${isDueOverdue ? 'text-rose-300' : 'text-amber-300'}`}>
                      {lang === 'en' ? 'Due' : 'အကြွေး'}
                    </div>
                  )}
                  {hasHidden && (
                    <div className="text-[10px] text-cyan-300 font-semibold leading-none">
                      {lang === 'en' ? 'Note' : 'မှတ်စု'}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Day Detail */}
      <section className="rounded-[24px] bg-[#0F1A2E] border border-slate-400/12 overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-400/10">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#E8EFF8] truncate">
              {lang === 'en' ? selectedDate : formatBurmeseDate(selectedDate)}
            </h2>
            <p className="text-[11px] text-[#9BB0C9] tabular-nums">
              {lang === 'en' ? `${selectedDayTx.length} transactions` : `မှတ်တမ်း ${selectedDayTx.length} ခု`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAddTxForDate(selectedDate)}
            className="min-h-[38px] px-3 rounded-xl bg-cyan-400 text-[#061220] text-xs font-semibold flex items-center gap-1 hover:bg-cyan-300 whitespace-nowrap shrink-0"
          >
            <MSym name="add" size={16} /> {getText(lang, 'add')}
          </button>
        </div>

        {selectedDayTx.length === 0 ? (
          <p className="text-center text-xs text-[#9BB0C9] py-7">
            {lang === 'en' ? 'No transactions on this date.' : 'ဤရက်စွဲတွင် မှတ်တမ်း မရှိသေးပါ။'}
          </p>
        ) : (
          <div className="divide-y divide-slate-400/10">
            {selectedDayTx.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} onClick={() => onEditTx(tx)} />
            ))}
          </div>
        )}
      </section>

      {/* Hidden Notes panel — ONLY rendered when secretly unlocked */}
      {hiddenNotesUnlocked && (
        <section className="rounded-[24px] bg-[#0D2134] border border-cyan-400/35 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <MSym name="verified_user" size={19} className="text-cyan-300 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#E8EFF8] truncate">{getText(lang, 'hiddenNotes')}</h3>
                <p className="text-[11px] text-cyan-200/80">
                  {lang === 'en'
                    ? `Auto re-locks in ${hiddenNotesLockCountdown}s`
                    : `${hiddenNotesLockCountdown} စက္ကန့်အကြာ အလိုအလျောက် ပြန်ပိတ်မည်`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openNewHiddenNote}
              className="min-h-[38px] px-3 rounded-xl bg-cyan-400 text-[#061220] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <MSym name="add" size={16} /> {getText(lang, 'add')}
            </button>
          </div>

          {selectedDayHiddenNotes.length === 0 ? (
            <p className="text-xs text-[#9BB0C9] py-3">
              {lang === 'en'
                ? `No hidden notes for ${selectedDate}.`
                : `${formatBurmeseDate(selectedDate)} အတွက် လျှို့ဝှက်မှတ်စု မရှိသေးပါ။`}
            </p>
          ) : (
            <div className="space-y-2">
              {selectedDayHiddenNotes.map((note) => (
                <div
                  key={note.id}
                  className="rounded-2xl bg-[#0A1626] border border-slate-400/15 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm text-[#E8EFF8] whitespace-pre-wrap break-words min-w-0 flex-1">
                      {note.content || (lang === 'en' ? '(Attachments only)' : '(ပူးတွဲဖိုင်များသာ)')}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditHiddenNote(note)}
                        aria-label={getText(lang, 'edit')}
                        className="p-2 rounded-xl text-slate-300 hover:bg-slate-400/15"
                      >
                        <MSym name="edit" size={17} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingNoteId(note.id)}
                        aria-label={getText(lang, 'delete')}
                        className="p-2 rounded-xl text-rose-300 hover:bg-rose-500/15"
                      >
                        <MSym name="delete" size={17} />
                      </button>
                    </div>
                  </div>

                  {Array.isArray(note.attachments) && note.attachments.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-400/10">
                      {note.attachments.map((att) => (
                        <div key={att.id} className="rounded-xl bg-[#0F1A2E] border border-slate-400/15 p-2">
                          {att.kind === 'photo' ? (
                            <div className="flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => setLightboxAtt(att)}
                                className="h-14 w-14 rounded-lg overflow-hidden shrink-0 border border-slate-400/20"
                              >
                                <img src={att.dataUrl} alt={att.name} className="w-full h-full object-cover" />
                              </button>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs text-[#E8EFF8] truncate">{att.name}</div>
                                <div className="text-[10px] text-[#9BB0C9] tabular-nums">{formatFileSize(att.size)}</div>
                              </div>
                              <button
                                type="button"
                                onClick={() => downloadAttachment(att)}
                                aria-label="Download"
                                className="p-2 rounded-lg text-cyan-300 hover:bg-cyan-400/15 shrink-0"
                              >
                                <MSym name="download" size={16} />
                              </button>
                            </div>
                          ) : att.kind === 'audio' ? (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs text-[#CBD5E1]">
                                <span className="flex items-center gap-1.5 truncate">
                                  <MSym name="mic" size={14} className="text-cyan-300 shrink-0" />
                                  <span className="truncate">{att.name}</span>
                                </span>
                                <span className="text-[10px] text-[#9BB0C9] tabular-nums shrink-0">{formatFileSize(att.size)}</span>
                              </div>
                              <audio controls src={att.dataUrl} className="w-full h-8" />
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <MSym name="description" size={18} className="text-cyan-300 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs text-[#E8EFF8] truncate">{att.name}</div>
                                  <div className="text-[10px] text-[#9BB0C9] tabular-nums">{formatFileSize(att.size)}</div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => downloadAttachment(att)}
                                aria-label="Download"
                                className="p-2 rounded-lg text-cyan-300 hover:bg-cyan-400/15 shrink-0"
                              >
                                <MSym name="download" size={16} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {hiddenNotesUnlocked && (
        <BottomSheet
          open={noteSheetOpen}
          onClose={() => {
            stopRecording();
            setNoteSheetOpen(false);
          }}
          title={
            editingNote
              ? lang === 'en' ? 'Edit Hidden Note' : 'လျှို့ဝှက်မှတ်စု ပြင်ဆင်ရန်'
              : lang === 'en' ? 'New Hidden Note' : 'လျှို့ဝှက်မှတ်စု အသစ်'
          }
        >
          <form onSubmit={handleSaveHiddenNote} className="space-y-4">
            <div className="text-xs text-[#9BB0C9]">
              {lang === 'en' ? `Date: ${selectedDate}` : `ရက်စွဲ: ${formatBurmeseDate(selectedDate)}`}
            </div>
            <textarea
              rows={4}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder={lang === 'en' ? 'Write a private hidden note...' : 'ကိုယ်ရေးကိုယ်တာ လျှို့ဝှက်မှတ်စု ရေးသားပါ...'}
              className="w-full rounded-2xl bg-[#16243D] border border-slate-400/20 p-3.5 text-sm text-[#E8EFF8] focus:outline-none focus:border-cyan-400 resize-none"
            />

            {/* Private attachment inputs (only mounted while secretly unlocked) */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-[#9BB0C9]">
                {lang === 'en' ? 'Attachments (stored locally only)' : 'ပူးတွဲဖိုင်များ (စက်တွင်း၌သာ သိမ်းဆည်း)'}
              </div>
              <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoAttach} />
              <input ref={audioInputRef} type="file" accept="audio/*" className="hidden" onChange={handleAudioAttach} />
              <input ref={fileInputRef} type="file" accept=".pdf,.doc,.docx,.txt,.csv,.xls,.xlsx,*/*" className="hidden" onChange={handleFileAttach} />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="min-h-[40px] px-2 rounded-xl bg-[#16243D] border border-slate-400/15 text-[#E8EFF8] text-xs font-medium flex items-center justify-center gap-1.5 hover:border-cyan-400/40"
                >
                  <MSym name="image" size={16} className="text-cyan-300" />
                  {lang === 'en' ? 'Photo' : 'ဓာတ်ပုံ'}
                </button>
                <button
                  type="button"
                  onClick={() => (isRecording ? stopRecording() : handleStartAudioRecord())}
                  className={`min-h-[40px] px-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                    isRecording
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                      : 'bg-[#16243D] border-slate-400/15 text-[#E8EFF8] hover:border-cyan-400/40'
                  }`}
                >
                  <MSym name={isRecording ? 'stop' : 'mic'} size={16} className={isRecording ? 'text-rose-300' : 'text-cyan-300'} />
                  {isRecording ? `${recordSec}s / ${MAX_AUDIO_RECORD_SEC}s` : lang === 'en' ? 'Record' : 'အသံဖမ်း'}
                </button>
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="min-h-[40px] px-2 rounded-xl bg-[#16243D] border border-slate-400/15 text-[#E8EFF8] text-xs font-medium flex items-center justify-center gap-1.5 hover:border-cyan-400/40"
                >
                  <MSym name="upload_file" size={16} className="text-cyan-300" />
                  {lang === 'en' ? 'Audio' : 'အသံဖိုင်'}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] px-2 rounded-xl bg-[#16243D] border border-slate-400/15 text-[#E8EFF8] text-xs font-medium flex items-center justify-center gap-1.5 hover:border-cyan-400/40"
                >
                  <MSym name="attach_file" size={16} className="text-cyan-300" />
                  {lang === 'en' ? 'File' : 'ဖိုင်'}
                </button>
              </div>

              {attachErr && <p className="text-xs text-rose-300">{attachErr}</p>}

              {noteAttachments.length > 0 && (
                <div className="space-y-2 pt-1">
                  {noteAttachments.map((att) => (
                    <div key={att.id} className="rounded-xl bg-[#0A1626] border border-slate-400/15 p-2 flex items-center gap-2.5">
                      {att.kind === 'photo' ? (
                        <img src={att.dataUrl} alt={att.name} className="h-10 w-10 rounded-lg object-cover shrink-0" />
                      ) : (
                        <MSym name={att.kind === 'audio' ? 'mic' : 'description'} size={18} className="text-cyan-300 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs text-[#E8EFF8] truncate">{att.name}</div>
                        <div className="text-[10px] text-[#9BB0C9] tabular-nums">{formatFileSize(att.size)}</div>
                        {att.kind === 'audio' && <audio controls src={att.dataUrl} className="w-full h-7 mt-1" />}
                      </div>
                      <button
                        type="button"
                        onClick={() => setNoteAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                        aria-label={getText(lang, 'delete')}
                        className="p-1.5 rounded-lg text-rose-300 hover:bg-rose-500/15 shrink-0"
                      >
                        <MSym name="close" size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-2xl bg-cyan-400 text-[#061220] text-sm font-bold hover:bg-cyan-300"
            >
              {getText(lang, 'save')}
            </button>
          </form>
        </BottomSheet>
      )}

      {hiddenNotesUnlocked && lightboxAtt && (
        <div
          className="fixed inset-0 z-[100] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxAtt(null)}
        >
          <div className="relative max-w-full max-h-full space-y-3" onClick={(e) => e.stopPropagation()}>
            <img src={lightboxAtt.dataUrl} alt={lightboxAtt.name} className="max-h-[75vh] max-w-full rounded-2xl border border-slate-400/20" />
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => downloadAttachment(lightboxAtt)}
                className="min-h-[40px] px-4 rounded-xl bg-cyan-400 text-[#061220] text-xs font-bold flex items-center gap-1.5"
              >
                <MSym name="download" size={16} /> Download
              </button>
              <button
                type="button"
                onClick={() => setLightboxAtt(null)}
                className="min-h-[40px] px-4 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold"
              >
                {getText(lang, 'close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {hiddenNotesUnlocked && (
        <ConfirmDialog
          open={Boolean(deletingNoteId)}
          title={lang === 'en' ? 'Delete Hidden Note' : 'လျှို့ဝှက်မှတ်စု ဖျက်ရန်'}
          message={
            lang === 'en'
              ? 'Permanently delete this hidden note?'
              : 'ဤလျှို့ဝှက်မှတ်စုကို အပြီးအပိုင် ဖျက်မည်လား?'
          }
          onConfirm={() => {
            if (deletingNoteId) deleteHiddenNote(deletingNoteId);
            setDeletingNoteId(null);
          }}
          onCancel={() => setDeletingNoteId(null)}
        />
      )}
    </div>
  );
};
