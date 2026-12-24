import React, { useMemo, useState } from 'react';
import { MSym } from './MSym';
import { MATERIAL_SYMBOL_PATHS } from './materialSymbolPaths';
import { resolveMaterialSymbol } from '../utils/icons';
import { AppLanguage, getText } from '../i18n/translations';

interface IconEntry {
  key: string;
  label: string;
  keywords: string;
}

const FRIENDLY_KEYWORDS: Record<string, string> = {
  account_balance_wallet: 'wallet kbzpay wavepay money purse ပိုက်ဆံအိတ်',
  wallet: 'wallet purse cash money ပိုက်ဆံအိတ်',
  account_balance: 'bank landmark atm savings ဘဏ်',
  payments: 'cash money banknote salary kyat ငွေသား လစာ',
  monetization_on: 'coin dollar gold finance ဒင်္ဂါး ငွေ',
  credit_card: 'card visa master debit ကတ်',
  smartphone: 'phone mobile kpay wavepay ဖုန်း',
  savings: 'piggy goal save deposit စုငွေ',
  restaurant: 'food eat meal lunch dinner အစားအသောက်',
  local_cafe: 'coffee tea drink cafe ကော်ဖီ လက်ဖက်ရည်',
  shopping_bag: 'shop buy store market ဈေးဝယ်',
  directions_car: 'car taxi grab bus fuel transport ကား သွားလာရေး',
  flight: 'travel plane trip vacation ခရီး လေယာဉ်',
  home: 'house rent condo family အိမ် အိမ်လခ',
  bolt: 'electric bill power utility မီး ဘေလ်',
  call: 'phone call telecom bill ဖုန်းဘေလ်',
  favorite: 'health heart medical doctor ကျန်းမာရေး',
  school: 'education study book course ပညာရေး ကျောင်း',
  menu_book: 'book read study စာအုပ်',
  sports_esports: 'game entertainment fun ဂိမ်း ဖျော်ဖြေရေး',
  card_giftcard: 'gift present bonus လက်ဆောင်',
  work: 'job office business work အလုပ်',
  laptop_mac: 'tech computer laptop work ကွန်ပျူတာ',
  build: 'repair tool maintenance ပြင်ဆင်',
  trending_up: 'profit invest stock growth income အမြတ် ရင်းနှီးမြှုပ်နှံ',
  trending_down: 'loss expense drop အသုံး ကျဆင်း',
  label: 'tag label category တဂ်',
  category: 'group folder type အမျိုးအစား',
  star: 'star favorite vip badge ကြယ်',
  auto_awesome: 'sparkle magic ai nova star',
  face: 'profile user avatar person မျက်နှာ ပရိုဖိုင်',
  person: 'profile user account me လူ ပရိုဖိုင်',
  shield: 'security lock safe protect လုံခြုံရေး',
  verified: 'check badge trust verified',
  verified_user: 'security profile safe',
  calculate: 'calc math number ဂဏန်းတွက်စက်',
  receipt_long: 'bill invoice receipt ဘောက်ချာ',
  pie_chart: 'report chart analytics အစီရင်ခံစာ',
  bar_chart: 'stats graph chart ဂရပ်',
  calendar_month: 'calendar date schedule ပြက္ခဒိန်',
  repeat: 'recurring subscription loop ပုံမှန်',
  swap_horiz: 'transfer exchange swap ငွေလွှဲ',
  schedule: 'time clock reminder အချိန်',
  smart_toy: 'nova bot ai assistant',
  settings: 'gear app config ဆက်တင်',
  search: 'find look ရှာ',
  key: 'password pin key သော့',
  lock: 'lock privacy safe',
  history: 'undo log past သမိုင်း',
  sync: 'cloud backup sync',
  cloud_sync: 'backup sync supabase',
  attach_file: 'file document clip',
  image: 'photo picture gallery ပုံ',
  description: 'doc file note စာရွက်စာတမ်း',
  mic: 'audio voice record အသံ',
  download: 'export save down',
  upload: 'import up',
  error: 'alert warning',
  warning: 'caution alert',
  info: 'about detail',
  check_circle: 'ok done success',
  bolt_fast: 'speed',
};

// Exclude UI-only tiny arrows/checkboxes from the icon picker grid
const EXCLUDED_KEYS = new Set([
  'chevron_left',
  'chevron_right',
  'arrow_back',
  'arrow_forward',
  'arrow_upward',
  'arrow_downward',
  'arrow_outward',
  'north_east',
  'south_east',
  'south_west',
  'call_made',
  'call_received',
  'check_box',
  'check_box_outline_blank',
  'radio_button_checked',
  'radio_button_unchecked',
  'close',
  'remove',
  'add',
  'backspace',
  'more_horiz',
  'progress_activity',
]);

interface IconPickerSheetProps {
  open: boolean;
  value: string;
  color?: string;
  title?: string;
  lang: AppLanguage;
  onSelect: (symbolName: string) => void;
  onClose: () => void;
}

export const IconPickerSheet: React.FC<IconPickerSheetProps> = ({
  open,
  value,
  color = '#22D3EE',
  title,
  lang,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  const resolvedCurrent = resolveMaterialSymbol(value);

  const allIcons = useMemo<IconEntry[]>(() => {
    return Object.keys(MATERIAL_SYMBOL_PATHS)
      .filter((key) => !EXCLUDED_KEYS.has(key))
      .sort((a, b) => {
        const aBoost = FRIENDLY_KEYWORDS[a] ? 0 : 1;
        const bBoost = FRIENDLY_KEYWORDS[b] ? 0 : 1;
        if (aBoost !== bBoost) return aBoost - bBoost;
        return a.localeCompare(b);
      })
      .map((key) => ({
        key,
        label: key.replace(/_/g, ' '),
        keywords: `${key} ${key.replace(/_/g, ' ')} ${FRIENDLY_KEYWORDS[key] || ''}`.toLowerCase(),
      }));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allIcons;
    return allIcons.filter((item) => item.keywords.includes(q));
  }, [allIcons, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#0F1A2E] border border-slate-700/60 shadow-2xl max-h-[88dvh] flex flex-col overflow-hidden animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-4 pb-3 border-b border-slate-700/50 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-100">
            {title || getText(lang, 'iconPickerTitle')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-800/80 text-slate-300 flex items-center justify-center hover:bg-slate-700"
            aria-label={getText(lang, 'cancel')}
          >
            <MSym name="close" size={18} />
          </button>
        </div>

        {/* Large preview + in-situ mini badge */}
        <div className="px-5 py-3.5 bg-[#0A1324] border-b border-slate-700/40 flex items-center gap-4">
          <div
            className="w-16 h-16 rounded-2xl border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: `${color}22`,
              borderColor: `${color}66`,
              color,
            }}
          >
            <MSym name={resolvedCurrent} size={36} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {getText(lang, 'iconPreview')}
            </div>
            <div className="text-sm font-bold text-slate-100 capitalize truncate mt-0.5">
              {resolvedCurrent.replace(/_/g, ' ')}
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center border border-slate-700/60"
                style={{ backgroundColor: `${color}1A`, color }}
              >
                <MSym name={resolvedCurrent} size={15} />
              </span>
              <span className="text-xs text-slate-400 truncate">
                {lang === 'en' ? 'In-list preview size' : 'စာရင်းအတွင်း မြင်ကွင်းအရွယ်အစား'}
              </span>
            </div>
          </div>
        </div>

        {/* Search bar */}
        <div className="px-5 pt-3 pb-2">
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
              <MSym name="search" size={18} />
            </span>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={getText(lang, 'iconSearchPlaceholder')}
              className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-[#16243D] border border-slate-700/60 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg text-slate-400 hover:text-slate-200 flex items-center justify-center"
                aria-label="Clear search"
              >
                <MSym name="close" size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Large searchable icon grid */}
        <div className="px-5 pb-5 pt-1 overflow-y-auto flex-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              {lang === 'en' ? 'No matching icons found.' : 'ကိုက်ညီသော အိုင်ကွန် မတွေ့ရှိပါ။'}
            </div>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {filtered.map((item) => {
                const active = resolvedCurrent === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onSelect(item.key);
                      onClose();
                    }}
                    className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-2xl border transition-colors min-h-[68px] ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-[#16243D]/70 border-slate-700/50 text-slate-300 hover:bg-[#1D2E4D]'
                    }`}
                  >
                    <MSym name={item.key} size={24} />
                    <span className="text-[10px] leading-tight text-center line-clamp-1 w-full text-slate-400">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
