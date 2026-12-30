import React, { useEffect } from 'react';
import { useFinance } from '../context/FinanceContext';
import { MSym } from './MSym';
import { getText } from '../i18n/translations';

export const BottomSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}> = ({ open, onClose, title, children, maxWidthClass = 'max-w-lg' }) => {
  const { lang } = useFinance();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="absolute inset-0"
        style={{
          backgroundColor: 'var(--bg-overlay, rgba(3, 7, 16, 0.72))',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
        }}
        onClick={onClose}
      />
      <div
        data-modal-surface="true"
        style={{
          backgroundColor: 'var(--bg-dialog, #101C32)',
          borderColor: 'var(--modal-border, rgba(34, 211, 238, 0.22))',
        }}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[88dvh] flex flex-col bg-[#101C32] border border-[rgba(34,211,238,0.22)] rounded-t-2xl sm:rounded-2xl shadow-2xl shadow-black/70 animate-sheet-up`}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-slate-500/50 mx-auto mt-3 shrink-0" />
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-[rgba(148,163,184,0.16)] shrink-0">
          <h3 className="text-base font-semibold text-[#E8EFF8] leading-relaxed truncate pr-2">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={getText(lang, 'close')}
            className="m3-state-layer min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-100 hover:bg-slate-400/10 shrink-0"
          >
            <MSym name="close" size={20} />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 pb-6 overscroll-contain touch-pan-y">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = true,
  onConfirm,
  onCancel,
}) => {
  const { lang } = useFinance();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 animate-fade-in" role="alertdialog" aria-modal="true">
      <div
        className="absolute inset-0"
        style={{
          backgroundColor: 'var(--bg-overlay, rgba(3, 7, 16, 0.72))',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
        }}
        onClick={onCancel}
      />
      <div
        data-modal-surface="true"
        style={{
          backgroundColor: 'var(--bg-confirm, #101C32)',
          borderColor: 'var(--modal-border, rgba(34, 211, 238, 0.22))',
        }}
        className="relative z-10 w-full max-w-sm rounded-2xl bg-[#101C32] border border-[rgba(34,211,238,0.22)] p-6 shadow-2xl shadow-black/70 animate-sheet-up"
      >
        <div className="flex items-start gap-3">
          {danger && (
            <div className="h-10 w-10 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0">
              <MSym name="warning" size={20} />
            </div>
          )}
          <div className="min-w-0">
            <h4 className="text-base font-semibold text-[#E8EFF8] leading-relaxed">{title}</h4>
            <p className="mt-1.5 text-sm text-[#9BB0C9] leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="m3-state-layer min-h-[44px] px-4 rounded-2xl text-sm font-medium text-[#CBD5E1] bg-slate-400/10 hover:bg-slate-400/20 whitespace-nowrap"
          >
            {cancelLabel || getText(lang, 'cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onCancel();
            }}
            className={`m3-state-layer min-h-[44px] px-4 rounded-2xl text-sm font-semibold whitespace-nowrap ${
              danger
                ? 'bg-rose-500 text-white hover:bg-rose-600'
                : 'bg-cyan-400 text-[#061220] hover:bg-cyan-300'
            }`}
          >
            {confirmLabel || getText(lang, 'delete')}
          </button>
        </div>
      </div>
    </div>
  );
};

export const Snackbar: React.FC = () => {
  const { snackbar, dismissSnackbar, undoHistoryEntry, lang } = useFinance();
  if (!snackbar) return null;

  const icon =
    snackbar.variant === 'success' ? (
      <MSym name="check_circle" size={18} className="text-emerald-400 shrink-0" filled />
    ) : snackbar.variant === 'error' ? (
      <MSym name="error" size={18} className="text-rose-400 shrink-0" filled />
    ) : (
      <MSym name="info" size={18} className="text-cyan-400 shrink-0" />
    );

  return (
    <div className="fixed top-4 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-[70] animate-sheet-up pointer-events-none">
      <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-2xl bg-[#182947] border border-cyan-400/25 px-4 py-3 shadow-2xl shadow-black/50">
        <div className="flex items-center gap-2.5 min-w-0">
          {icon}
          <span className="text-sm text-[#E8EFF8] truncate">{snackbar.message}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {snackbar.undoHistoryId && (
            <button
              type="button"
              onClick={() => {
                undoHistoryEntry(snackbar.undoHistoryId!);
                dismissSnackbar();
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-cyan-300 hover:bg-cyan-400/15 transition-colors whitespace-nowrap"
            >
              <MSym name="undo" size={15} />
              {getText(lang, 'undo')}
            </button>
          )}
          <button
            type="button"
            onClick={dismissSnackbar}
            aria-label={getText(lang, 'close')}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-100 hover:bg-slate-400/10"
          >
            <MSym name="close" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, description, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center text-center py-8 px-5 rounded-2xl bg-[#101C32] border border-[rgba(148,163,184,0.16)]">
    <div className="m3-tonal-chip h-12 w-12 rounded-2xl flex items-center justify-center mb-2.5">
      {icon}
    </div>
    <h4 className="text-sm font-semibold text-[#E8EFF8] leading-relaxed">{title}</h4>
    <p className="mt-1 text-xs text-[#9BB0C9] max-w-xs leading-relaxed">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="m3-state-layer mt-4 min-h-[44px] px-4 rounded-2xl bg-cyan-400/12 border border-cyan-400/35 text-cyan-200 text-xs font-semibold hover:bg-cyan-400/20 whitespace-nowrap"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const FieldPickerButton: React.FC<{
  label: string;
  valueText: string;
  icon?: React.ReactNode;
  onClick: () => void;
  placeholder?: string;
  accentColor?: string;
  rawIcon?: boolean;
}> = ({ label, valueText, icon, onClick, placeholder, accentColor, rawIcon = false }) => {
  const { lang } = useFinance();
  return (
    <button
      type="button"
      onClick={onClick}
      className="m3-state-layer w-full min-h-[56px] flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-[#15233E] border border-[rgba(148,163,184,0.16)] hover:border-cyan-400/40 text-left"
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon &&
          (rawIcon ? (
            icon
          ) : (
            <div
              className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${accentColor ? '' : 'm3-tonal-chip'}`}
              style={accentColor ? { backgroundColor: `${accentColor}24`, color: accentColor } : undefined}
            >
              {icon}
            </div>
          ))}
        <div className="min-w-0">
          <div className="text-xs text-[#B4C6DC]">{label}</div>
          <div className={`text-sm font-medium truncate ${valueText ? 'text-[#E8EFF8]' : 'text-[#6C82A0]'}`}>
            {valueText || placeholder || (lang === 'en' ? 'Tap to select' : 'ရွေးချယ်ရန် နှိပ်ပါ')}
          </div>
        </div>
      </div>
      <span className="text-xs text-cyan-300 shrink-0 font-medium">{getText(lang, 'choose')}</span>
    </button>
  );
};
