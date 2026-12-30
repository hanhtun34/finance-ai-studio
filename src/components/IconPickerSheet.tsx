import React, { useMemo, useState } from 'react';
import { MSym } from './MSym';
import { MATERIAL_SYMBOL_PATHS } from './materialSymbolPaths';
import { isSpaceIcon, SPACE_ICONS, SpaceIconSVG } from './SpaceIcons';
import {
  ANIMATED_WALLET_ICONS,
  AnimatedWalletIconSVG,
  getAnimatedWalletIconMeta,
  isAnimatedWalletIcon,
} from './AnimatedWalletIcons';
import { resolveMaterialSymbol } from '../utils/icons';
import { AppLanguage, getText } from '../i18n/translations';

type IconGroupId =
  | 'all'
  | 'animated_wallet'
  | 'space'
  | 'finance'
  | 'food'
  | 'transport'
  | 'home'
  | 'shopping'
  | 'health'
  | 'work'
  | 'fun'
  | 'other';

interface IconGroupMeta {
  id: IconGroupId;
  my: string;
  en: string;
  keys: Set<string>;
}

const ICON_GROUPS: IconGroupMeta[] = [
  {
    id: 'all',
    my: 'အားလုံး',
    en: 'All',
    keys: new Set(),
  },
  {
    id: 'animated_wallet',
    my: 'လှုပ်ရှား',
    en: 'Animated',
    keys: new Set(ANIMATED_WALLET_ICONS.map((i) => i.key)),
  },
  {
    id: 'space',
    my: 'အာကာသ',
    en: 'Space',
    keys: new Set(SPACE_ICONS.map((i) => i.key)),
  },
  {
    id: 'finance',
    my: 'ငွေကြေး',
    en: 'Finance',
    keys: new Set([
      'account_balance_wallet', 'wallet', 'account_balance', 'payments', 'monetization_on',
      'paid', 'attach_money', 'money_bag', 'money_off', 'credit_card', 'credit_score',
      'savings', 'currency_exchange', 'currency_bitcoin', 'price_check', 'percent',
      'calculate', 'request_quote', 'receipt_long', 'receipt', 'pie_chart', 'bar_chart',
      'table_chart', 'trending_up', 'trending_down', 'swap_horiz', 'assured_workload',
      'real_estate_agent', 'atm', 'local_atm', 'point_of_sale', 'qr_code_2', 'qr_code_scanner',
      'contactless', 'nfc', 'waves', 'toll', 'smartphone', 'mobile',
    ]),
  },
  {
    id: 'food',
    my: 'စားသောက်',
    en: 'Food',
    keys: new Set([
      'restaurant', 'local_cafe', 'coffee', 'emoji_food_beverage', 'fastfood', 'lunch_dining',
      'ramen_dining', 'local_dining', 'rice_bowl', 'takeout_dining', 'bento', 'soup_kitchen',
      'bakery_dining', 'cake', 'icecream', 'local_pizza', 'local_bar', 'liquor', 'water_drop',
      'kitchen', 'egg', 'grocery', 'nutrition',
    ]),
  },
  {
    id: 'transport',
    my: 'သွားလာ/ခရီး',
    en: 'Travel',
    keys: new Set([
      'directions_car', 'local_taxi', 'directions_bus', 'two_wheeler', 'motorcycle',
      'pedal_bike', 'electric_scooter', 'electric_car', 'train', 'subway', 'directions_boat',
      'local_gas_station', 'ev_station', 'local_parking', 'car_repair', 'commute',
      'airport_shuttle', 'local_shipping', 'flight', 'flight_takeoff', 'hotel', 'luggage',
      'map', 'explore', 'camping', 'beach_access',
    ]),
  },
  {
    id: 'home',
    my: 'အိမ်/ဘေလ်',
    en: 'Home & Bills',
    keys: new Set([
      'home', 'house', 'cottage', 'apartment', 'villa', 'roofing', 'bed', 'chair', 'desk',
      'weekend', 'garage', 'yard', 'park', 'local_florist', 'bolt', 'electric_bolt',
      'electrical_services', 'power', 'lightbulb', 'water', 'gas_meter', 'wifi', 'router',
      'signal_cellular_alt', 'call', 'tv', 'subscriptions', 'cleaning_services', 'laundry',
      'plumbing', 'handyman', 'build', 'construction', 'calendar_month', 'repeat', 'schedule',
    ]),
  },
  {
    id: 'shopping',
    my: 'ဈေးဝယ်',
    en: 'Shopping',
    keys: new Set([
      'shopping_bag', 'shopping_cart', 'storefront', 'store', 'local_mall',
      'local_convenience_store', 'checkroom', 'dry_cleaning', 'sell', 'loyalty',
      'inventory_2', 'redeem', 'card_giftcard', 'featured_seasonal_and_gifts',
      'diamond', 'watch', 'eyeglasses', 'content_cut', 'label', 'category',
    ]),
  },
  {
    id: 'health',
    my: 'ကျန်းမာ/မိသားစု',
    en: 'Health & Family',
    keys: new Set([
      'favorite', 'local_hospital', 'medication', 'medical_services', 'local_pharmacy',
      'medical_information', 'stethoscope', 'vaccines', 'dentistry', 'psychology',
      'health_and_safety', 'shield_with_heart', 'healing', 'monitor_heart',
      'fitness_center', 'self_improvement', 'spa', 'sports_soccer', 'sports_basketball',
      'hiking', 'pool', 'family_restroom', 'child_care', 'child_friendly', 'stroller',
      'toys', 'pets', 'cruelty_free', 'elderly', 'groups', 'diversity_3',
    ]),
  },
  {
    id: 'work',
    my: 'အလုပ်/ပညာ',
    en: 'Work & Study',
    keys: new Set([
      'work', 'business_center', 'badge', 'corporate_fare', 'domain', 'factory',
      'agriculture', 'handshake', 'gavel', 'contract', 'account_tree', 'support_agent',
      'school', 'menu_book', 'auto_stories', 'library_books', 'laptop_mac', 'computer',
      'tablet_mac', 'devices', 'headphones', 'speaker', 'camera', 'photo_camera',
      'description', 'attach_file',
    ]),
  },
  {
    id: 'fun',
    my: 'ဖျော်ဖြေရေး',
    en: 'Fun & Gifts',
    keys: new Set([
      'sports_esports', 'movie', 'theater_comedy', 'music_note', 'celebration',
      'nightlife', 'sports_bar', 'attractions', 'palette', 'brush', 'festival',
      'confirmation_number', 'casino', 'live_tv', 'podcasts', 'volunteer_activism',
      'trophy', 'star', 'auto_awesome', 'umbrella',
    ]),
  },
  {
    id: 'other',
    my: 'အခြား',
    en: 'Other',
    keys: new Set(),
  },
];

const FRIENDLY_KEYWORDS: Record<string, string> = {
  account_balance_wallet: 'wallet kbzpay wavepay money purse ပိုက်ဆံအိတ်',
  wallet: 'wallet purse cash money ပိုက်ဆံအိတ်',
  account_balance: 'bank landmark atm savings ဘဏ်',
  payments: 'cash money banknote salary kyat ငွေသား လစာ',
  monetization_on: 'coin dollar gold finance ဒင်္ဂါး ငွေ',
  paid: 'money pay salary income ငွေပေး လစာ',
  attach_money: 'money cash dollar income ငွေ',
  money_bag: 'bonus savings wealth profit ဆုကြေး အမြတ်',
  credit_card: 'card visa master debit ကတ်',
  credit_score: 'credit loan debt score အကြွေး',
  smartphone: 'phone mobile kpay wavepay ဖုန်း',
  mobile: 'phone mobile bill ဖုန်း',
  savings: 'piggy goal save deposit စုငွေ',
  currency_exchange: 'exchange forex swap ငွေလဲ',
  currency_bitcoin: 'crypto bitcoin invest ခရစ်ပတို',
  waves: 'wave wavepay water pay',
  nfc: 'tap pay card contactless',
  qr_code_2: 'qr scan pay kpay wave',
  qr_code_scanner: 'qr scan pay receipt',
  restaurant: 'food eat meal lunch dinner အစားအသောက် ထမင်း',
  fastfood: 'burger snack fast food မုန့်',
  lunch_dining: 'lunch meal food နေ့လည်စာ',
  ramen_dining: 'noodle mohinga soup ခေါက်ဆွဲ မုန့်ဟင်းခါး',
  local_dining: 'dining meal restaurant ထမင်းဆိုင်',
  rice_bowl: 'rice bowl meal ထမင်း',
  bakery_dining: 'bread bakery cake မုန့်',
  cake: 'cake birthday dessert ကိတ်',
  icecream: 'ice cream dessert sweet ရေခဲမုန့်',
  local_pizza: 'pizza food ပီဇာ',
  local_cafe: 'coffee tea drink cafe ကော်ဖီ လက်ဖက်ရည်',
  coffee: 'coffee cafe drink ကော်ဖီ',
  emoji_food_beverage: 'tea drink coffee လက်ဖက်ရည်',
  local_bar: 'drink bar beverage အချိုရည်',
  water_drop: 'water bill drink ရေ ရေဖိုး',
  grocery: 'grocery market veggies food ဈေး ဟင်းသီးဟင်းရွက်',
  shopping_bag: 'shop buy store market ဈေးဝယ်',
  shopping_cart: 'cart supermarket grocery ဈေးဝယ်',
  storefront: 'shop store business ဆိုင်',
  store: 'shop market store ဆိုင်',
  local_mall: 'mall shopping center ရှော့ပင်း',
  checkroom: 'clothes fashion shirt dress အဝတ်အထည်',
  dry_cleaning: 'laundry clothes wash အဝတ်လျှော်',
  diamond: 'gold jewelry luxury ရွှေ လက်ဝတ်ရတနာ',
  watch: 'watch accessory နာရီ',
  eyeglasses: 'glasses eyewear မျက်မှန်',
  directions_car: 'car taxi grab transport ကား သွားလာရေး',
  local_taxi: 'taxi grab cab တက္ကစီ',
  directions_bus: 'bus ybs transit ဘတ်စ်ကား',
  two_wheeler: 'bike motorbike scooter ဆိုင်ကယ်',
  motorcycle: 'motorbike bike ဆိုင်ကယ်',
  pedal_bike: 'bicycle bike စက်ဘီး',
  train: 'train rail ရထား',
  subway: 'metro subway rail',
  directions_boat: 'boat ferry ship သင်္ဘော',
  local_gas_station: 'fuel petrol gas oil ဆီဖိုး ဓာတ်ဆီ',
  local_parking: 'parking fee ကားပါကင်',
  car_repair: 'car service repair mechanic ကားပြင်',
  flight: 'travel plane trip vacation ခရီး လေယာဉ်',
  flight_takeoff: 'flight travel airport လေယာဉ် ခရီး',
  hotel: 'hotel stay travel room ဟိုတယ်',
  luggage: 'trip travel suitcase ခရီး',
  home: 'house rent condo family အိမ် အိမ်လခ',
  apartment: 'condo flat rent တိုက်ခန်း အိမ်လခ',
  house: 'home house rent အိမ်',
  bolt: 'electric bill power utility မီး ဘေလ်',
  electric_bolt: 'electric meter bill မီတာခ လျှပ်စစ်',
  lightbulb: 'light power electric မီး',
  wifi: 'wifi internet broadband အင်တာနက်',
  router: 'wifi internet fiber အင်တာနက်',
  call: 'phone call telecom bill ဖုန်းဘေလ်',
  tv: 'tv cable netflix ဖျော်ဖြေရေး',
  subscriptions: 'monthly subscription plan လစဉ်ကြေး',
  cleaning_services: 'clean home maid သန့်ရှင်းရေး',
  laundry: 'laundry wash အဝတ်လျှော်',
  plumbing: 'water pipe repair ရေပိုက်ပြင်',
  handyman: 'repair fix tool ပြင်ဆင်',
  build: 'repair tool maintenance ပြင်ဆင်',
  favorite: 'health heart medical doctor ကျန်းမာရေး',
  local_hospital: 'hospital clinic doctor ဆေးရုံ ဆေးခန်း',
  medication: 'medicine pill pharmacy ဆေး',
  local_pharmacy: 'pharmacy medicine ဆေးဆိုင်',
  medical_services: 'doctor clinic health ဆေးခန်း',
  dentistry: 'dental teeth dentist သွား',
  fitness_center: 'gym workout exercise အားကစား',
  spa: 'beauty spa salon skincare အလှအပ',
  content_cut: 'haircut salon barber ဆံပင်ညှပ်',
  family_restroom: 'family kids parents မိသားစု',
  child_care: 'baby kid child ကလေး',
  stroller: 'baby child stroller ကလေး',
  toys: 'kids toy play ကစားစရာ',
  pets: 'pet dog cat အိမ်မွေးတိရစ္ဆာန်',
  school: 'education study book course ပညာရေး ကျောင်း',
  menu_book: 'book read study စာအုပ်',
  auto_stories: 'book study tuition သင်တန်း',
  sports_esports: 'game entertainment fun ဂိမ်း ဖျော်ဖြေရေး',
  movie: 'cinema film movie ရုပ်ရှင်',
  music_note: 'music concert audio သီချင်း',
  celebration: 'party birthday celebration ပွဲ',
  card_giftcard: 'gift present bonus လက်ဆောင်',
  redeem: 'gift reward present လက်ဆောင်',
  volunteer_activism: 'charity donate merit အလှူ လှူဒါန်း',
  work: 'job office business work အလုပ်',
  business_center: 'business office company စီးပွားရေး',
  laptop_mac: 'tech computer laptop work ကွန်ပျူတာ',
  trending_up: 'profit invest stock growth income အမြတ် ရင်းနှီးမြှုပ်နှံ',
  trending_down: 'loss expense drop အသုံး ကျဆင်း',
  security: 'insurance safe protect အာမခံ လုံခြုံရေး',
  shield: 'security lock safe protect လုံခြုံရေး',
  umbrella: 'insurance rain cover အာမခံ',
  handshake: 'deal partner contract debt ပူးပေါင်း',
  label: 'tag label category တဂ်',
  category: 'group folder type အမျိုးအစား',
  star: 'star favorite vip badge ကြယ်',
  trophy: 'award prize bonus ဆု',
  receipt_long: 'bill invoice receipt ဘောက်ချာ',
  pie_chart: 'report chart analytics အစီရင်ခံစာ',
  bar_chart: 'stats graph chart ဂရပ်',
  calendar_month: 'calendar date schedule ပြက္ခဒိန်',
  repeat: 'recurring subscription loop ပုံမှန်',
  swap_horiz: 'transfer exchange swap ငွေလွှဲ',
  calculate: 'calc math number ဂဏန်းတွက်စက်',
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
  'stop',
  'pause',
  'play_arrow',
  'login',
  'logout',
]);

interface IconEntry {
  key: string;
  label: string;
  keywords: string;
  group: IconGroupId;
}

interface IconPickerSheetProps {
  open: boolean;
  value: string;
  color?: string;
  title?: string;
  lang: AppLanguage;
  showAnimatedWallets?: boolean;
  defaultIcon?: string;
  onSelect: (symbolName: string) => void;
  onClose: () => void;
}

export const IconPickerSheet: React.FC<IconPickerSheetProps> = ({
  open,
  value,
  color = '#22D3EE',
  title,
  lang,
  showAnimatedWallets = false,
  defaultIcon,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<IconGroupId>('all');

  const resolvedCurrent = resolveMaterialSymbol(value);

  const visibleGroups = useMemo(
    () => ICON_GROUPS.filter((g) => showAnimatedWallets || g.id !== 'animated_wallet'),
    [showAnimatedWallets]
  );

  const allIcons = useMemo<IconEntry[]>(() => {
    const findGroup = (key: string): IconGroupId => {
      for (const g of ICON_GROUPS) {
        if (g.id !== 'all' && g.id !== 'other' && g.keys.has(key)) return g.id;
      }
      return 'other';
    };

    const animatedWalletEntries: IconEntry[] = showAnimatedWallets
      ? ANIMATED_WALLET_ICONS.map((item) => ({
          key: item.key,
          label: lang === 'en' ? item.en : item.my,
          keywords: `${item.key} ${item.en} ${item.my} ${item.keywords} animated လှုပ်ရှား`.toLowerCase(),
          group: 'animated_wallet',
        }))
      : [];

    const spaceEntries: IconEntry[] = SPACE_ICONS.map((item) => ({
      key: item.key,
      label: lang === 'en' ? item.en : item.my,
      keywords: `${item.key} ${item.en} ${item.my} ${item.keywords}`.toLowerCase(),
      group: 'space',
    }));

    const materialEntries: IconEntry[] = Object.keys(MATERIAL_SYMBOL_PATHS)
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
        group: findGroup(key),
      }));

    return [...animatedWalletEntries, ...spaceEntries, ...materialEntries];
  }, [lang, showAnimatedWallets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allIcons.filter((item) => {
      if (activeGroup !== 'all' && item.group !== activeGroup) return false;
      if (q && !item.keywords.includes(q)) return false;
      return true;
    });
  }, [allIcons, query, activeGroup]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      style={{
        backgroundColor: 'var(--bg-overlay, rgba(3, 7, 16, 0.72))',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
      }}
      onClick={onClose}
    >
      <div
        data-modal-surface="true"
        style={{
          backgroundColor: 'var(--bg-dialog, #101C32)',
          borderColor: 'var(--modal-border, rgba(34, 211, 238, 0.22))',
        }}
        className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl bg-[#101C32] border border-[rgba(34,211,238,0.22)] shadow-2xl max-h-[88dvh] flex flex-col overflow-hidden animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-4 pb-3 border-b border-[rgba(148,163,184,0.16)] flex items-center justify-between shrink-0">
          <h3 className="text-base font-bold text-slate-100 leading-relaxed">
            {title || getText(lang, 'iconPickerTitle')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="m3-state-layer min-w-[44px] min-h-[44px] rounded-full bg-[#15233E] text-slate-300 flex items-center justify-center hover:bg-slate-700"
            aria-label={getText(lang, 'cancel')}
          >
            <MSym name="close" size={18} />
          </button>
        </div>

        {/* Clean M3 tonal preview */}
        <div className="px-5 py-3 bg-[#0A1324] border-b border-slate-700/40 flex items-center gap-3.5 shrink-0">
          {(() => {
            const wMeta = isAnimatedWalletIcon(resolvedCurrent)
              ? getAnimatedWalletIconMeta(resolvedCurrent)
              : undefined;
            const previewBg = wMeta?.selfColoredChip ? wMeta.chipBg : `${color}24`;
            const previewFg = wMeta?.selfColoredChip ? wMeta.chipFg : color;
            return (
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${
                  wMeta?.selfColoredChip ? 'overflow-hidden' : 'overflow-visible'
                }`}
                style={{ backgroundColor: previewBg, color: previewFg }}
              >
                {isAnimatedWalletIcon(resolvedCurrent) ? (
                  <AnimatedWalletIconSVG name={resolvedCurrent} size={32} />
                ) : isSpaceIcon(resolvedCurrent) ? (
                  <SpaceIconSVG name={resolvedCurrent} size={32} />
                ) : (
                  <MSym name={resolvedCurrent} size={30} filled />
                )}
              </div>
            );
          })()}
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {getText(lang, 'iconPreview')}
            </div>
            <div className="text-sm font-bold text-slate-100 capitalize truncate mt-0.5">
              {isAnimatedWalletIcon(resolvedCurrent)
                ? (() => {
                    const meta = getAnimatedWalletIconMeta(resolvedCurrent);
                    return meta ? (lang === 'en' ? meta.en : `${meta.my} (${meta.en})`) : resolvedCurrent;
                  })()
                : isSpaceIcon(resolvedCurrent)
                ? (() => {
                    const meta = SPACE_ICONS.find((i) => i.key === resolvedCurrent);
                    return meta ? (lang === 'en' ? meta.en : `${meta.my} (${meta.en})`) : resolvedCurrent;
                  })()
                : resolvedCurrent.replace(/_/g, ' ')}
            </div>
            <div className="mt-1 flex items-center gap-2">
              {(() => {
                const wMeta = isAnimatedWalletIcon(resolvedCurrent)
                  ? getAnimatedWalletIconMeta(resolvedCurrent)
                  : undefined;
                const smBg = wMeta?.selfColoredChip ? wMeta.chipBg : `${color}24`;
                const smFg = wMeta?.selfColoredChip ? wMeta.chipFg : color;
                return (
                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center overflow-hidden"
                    style={{ backgroundColor: smBg, color: smFg }}
                  >
                    {isAnimatedWalletIcon(resolvedCurrent) ? (
                      <AnimatedWalletIconSVG name={resolvedCurrent} size={16} />
                    ) : isSpaceIcon(resolvedCurrent) ? (
                      <SpaceIconSVG name={resolvedCurrent} size={16} />
                    ) : (
                      <MSym name={resolvedCurrent} size={14} filled />
                    )}
                  </span>
                );
              })()}
              <span className="text-xs text-slate-400 tabular-nums truncate">
                {filtered.length} {lang === 'en' ? 'icons' : 'ခု'}
              </span>
            </div>
          </div>
          {showAnimatedWallets && defaultIcon && isAnimatedWalletIcon(resolvedCurrent) && (
            <button
              type="button"
              onClick={() => {
                onSelect(defaultIcon);
                onClose();
              }}
              className="m3-state-layer shrink-0 min-h-[34px] px-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1"
            >
              <MSym name="restart_alt" size={14} />
              <span>{lang === 'en' ? 'Default' : 'မူလ'}</span>
            </button>
          )}
        </div>

        {/* Search bar */}
        <div className="px-5 pt-3 pb-2 shrink-0">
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

        {/* Clean M3 tonal category filter strip */}
        <div className="px-5 pb-2.5 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {visibleGroups.map((g) => {
              const selected = activeGroup === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveGroup(g.id)}
                  className={`m3-state-layer min-h-[32px] px-3.5 rounded-full text-xs whitespace-nowrap shrink-0 transition-colors ${
                    selected
                      ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] font-semibold'
                      : 'bg-[#16243D] text-[var(--m3-on-surface-variant)] font-medium hover:bg-[#1D2E4D]'
                  }`}
                >
                  {lang === 'en' ? g.en : g.my}
                </button>
              );
            })}
          </div>
        </div>

        {/* Clean M3 tonal icon grid */}
        <div className="px-5 pb-5 pt-1 overflow-y-auto flex-1 min-h-0 overscroll-contain touch-pan-y">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              {lang === 'en' ? 'No matching icons found.' : 'ကိုက်ညီသော အိုင်ကွန် မတွေ့ရှိပါ။'}
            </div>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {filtered.map((item) => {
                const active = resolvedCurrent === item.key;
                const wMeta = isAnimatedWalletIcon(item.key)
                  ? getAnimatedWalletIconMeta(item.key)
                  : undefined;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onSelect(item.key);
                      onClose();
                    }}
                    className={`m3-state-layer relative flex flex-col items-center justify-center gap-1.5 p-2 rounded-2xl transition-colors min-h-[68px] ${
                      active
                        ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                        : 'bg-[#16243D]/80 text-[var(--m3-on-surface-variant)] hover:bg-[#1D2E4D]'
                    }`}
                  >
                    {active && (
                      <span className="absolute top-1 right-1 leading-none text-cyan-300">
                        <MSym name="check_circle" size={14} filled />
                      </span>
                    )}
                    {isAnimatedWalletIcon(item.key) ? (
                      wMeta?.selfColoredChip ? (
                        <span
                          className="w-8 h-8 rounded-xl flex items-center justify-center overflow-hidden"
                          style={{ backgroundColor: wMeta.chipBg, color: wMeta.chipFg }}
                        >
                          <AnimatedWalletIconSVG name={item.key} size={22} />
                        </span>
                      ) : (
                        <AnimatedWalletIconSVG name={item.key} size={24} />
                      )
                    ) : isSpaceIcon(item.key) ? (
                      <SpaceIconSVG name={item.key} size={24} />
                    ) : (
                      <MSym name={item.key} size={24} filled={active} />
                    )}
                    <span
                      className={`text-[10px] leading-tight text-center line-clamp-1 w-full ${
                        active ? 'font-semibold text-current' : 'text-slate-400'
                      }`}
                    >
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
