import React from 'react';
import { MSym } from '../components/MSym';
import { isSpaceIcon, SpaceIconSVG } from '../components/SpaceIcons';
import {
  AnimatedWalletIconSVG,
  getAnimatedWalletIconMeta,
  isAnimatedWalletIcon,
} from '../components/AnimatedWalletIcons';

// Map internal icon keys (and legacy emoji icons from finance_web_v1) to Google Material Symbols names
export const ICON_SYMBOL_MAP: Record<string, string> = {
  wallet: 'account_balance_wallet',
  smartphone: 'smartphone',
  banknote: 'payments',
  landmark: 'account_balance',
  creditCard: 'credit_card',
  utensils: 'restaurant',
  car: 'directions_car',
  shoppingBag: 'shopping_bag',
  zap: 'bolt',
  heartPulse: 'favorite',
  graduationCap: 'school',
  gamepad: 'sports_esports',
  home: 'home',
  phone: 'call',
  gift: 'card_giftcard',
  briefcase: 'work',
  trendingUp: 'trending_up',
  coins: 'monetization_on',
  plane: 'flight',
  coffee: 'local_cafe',
  wrench: 'build',
  piggyBank: 'savings',
  tag: 'label',
  more: 'more_horiz',
  transfer: 'swap_horiz',
  shield: 'shield',
  laptop: 'laptop_mac',
  book: 'menu_book',
  // Extended friendly aliases (backward-compatible)
  grocery: 'grocery',
  cart: 'shopping_cart',
  store: 'storefront',
  bus: 'directions_bus',
  taxi: 'local_taxi',
  fuel: 'local_gas_station',
  bike: 'two_wheeler',
  train: 'train',
  hotel: 'hotel',
  medical: 'local_hospital',
  pharmacy: 'local_pharmacy',
  fitness: 'fitness_center',
  beauty: 'spa',
  clothes: 'checkroom',
  movie: 'movie',
  music: 'music_note',
  wifi: 'wifi',
  water: 'water_drop',
  electric: 'electric_bolt',
  pets: 'pets',
  family: 'family_restroom',
  baby: 'child_care',
  charity: 'volunteer_activism',
  repair: 'handyman',
  cleaning: 'cleaning_services',
  wave: 'waves',
  nfc: 'nfc',
  qr: 'qr_code_2',
};

const EMOJI_TO_SYMBOL: Record<string, string> = {
  '💵': 'payments',
  '📱': 'smartphone',
  '🏦': 'account_balance',
  '💛': 'account_balance_wallet',
  '👛': 'account_balance_wallet',
  '💳': 'credit_card',
  '💰': 'savings',
  '🏠': 'home',
  '🍔': 'restaurant',
  '🚗': 'directions_car',
  '🛒': 'shopping_bag',
};

export const ICON_KEYS = Object.keys(ICON_SYMBOL_MAP);

export const PALETTE_COLORS = [
  '#22D3EE',
  '#38BDF8',
  '#34D399',
  '#A78BFA',
  '#FB7185',
  '#FBBF24',
  '#F97316',
  '#94A3B8',
  '#2DD4BF',
  '#60A5FA',
];

export function resolveMaterialSymbol(name?: string): string {
  if (!name) return 'account_balance_wallet';
  if (ICON_SYMBOL_MAP[name]) return ICON_SYMBOL_MAP[name];
  if (EMOJI_TO_SYMBOL[name]) return EMOJI_TO_SYMBOL[name];
  // Already a valid material symbol snake_case name
  if (/^[a-z0-9_]+$/.test(name)) return name;
  return 'account_balance_wallet';
}

export const DynamicIcon: React.FC<{
  name?: string;
  className?: string;
  size?: number;
  filled?: boolean;
}> = ({ name, className, size = 20, filled = false }) => {
  if (isAnimatedWalletIcon(name)) {
    return <AnimatedWalletIconSVG name={name} size={size} className={className} />;
  }
  if (isSpaceIcon(name)) {
    return <SpaceIconSVG name={name} size={size} className={className} />;
  }
  return <MSym name={resolveMaterialSymbol(name)} size={size} filled={filled} className={className} />;
};

export type WalletBrandKind = 'kpay' | 'wave' | 'cash' | 'bank' | 'custom';

export function detectWalletBrand(wallet?: { id?: string; name?: string } | null): WalletBrandKind {
  if (!wallet) return 'custom';
  const id = (wallet.id || '').trim().toLowerCase();
  const name = (wallet.name || '').trim().toLowerCase();
  if (
    id === 'w_kbzpay' ||
    id === 'w_kpay' ||
    id.includes('kbzpay') ||
    id.includes('kpay') ||
    name.includes('kpay') ||
    name.includes('kbzpay') ||
    name.includes('kbz pay')
  ) {
    return 'kpay';
  }
  if (
    id === 'w_wavepay' ||
    id === 'w_wave' ||
    id.includes('wavepay') ||
    id.includes('wave') ||
    name.includes('wavepay') ||
    name.includes('wave pay') ||
    name === 'wave' ||
    name.startsWith('wave ')
  ) {
    return 'wave';
  }
  if (id === 'w_cash' || name === 'ငွေသား' || name === 'cash') {
    return 'cash';
  }
  if (id === 'w_bank' || name === 'ဘဏ်' || name === 'ဘဏ်အကောင့်' || name === 'bank') {
    return 'bank';
  }
  return 'custom';
}

/**
 * Preserves animated wallet icons, space icons, and valid symbol keys verbatim
 * without collapsing them to 'account_balance_wallet' during sync.
 */
export function preserveWalletIcon(name?: string): string {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed) return 'account_balance_wallet';
  if (isAnimatedWalletIcon(trimmed) || isSpaceIcon(trimmed)) return trimmed;
  return resolveMaterialSymbol(trimmed);
}

function isBrandDefaultIcon(brand: WalletBrandKind, rawIcon?: string): boolean {
  const key = (rawIcon || '').trim();
  if (!key) return true;
  if (brand === 'kpay') {
    return key === 'account_balance_wallet' || key === 'wallet' || key === 'default';
  }
  if (brand === 'wave') {
    return key === 'smartphone' || key === 'account_balance_wallet' || key === 'wallet' || key === 'default';
  }
  if (brand === 'cash') {
    return key === 'payments' || key === 'banknote' || key === 'account_balance_wallet' || key === 'wallet' || key === 'default';
  }
  if (brand === 'bank') {
    return key === 'account_balance' || key === 'landmark' || key === 'account_balance_wallet' || key === 'wallet' || key === 'default';
  }
  return false;
}

/**
 * Clean flat Material 3 tonal wallet chip.
 * - Animated wallet icons & explicitly selected custom icons ALWAYS take precedence.
 * - KPay / KBZPay ('K'), Wave / WavePay ('W'), Cash ('payments'), Bank ('account_balance')
 *   are used ONLY when wallet.icon is empty or still set to its brand default.
 */
export const WalletIconChip: React.FC<{
  wallet?: { id?: string; name?: string; icon?: string; color?: string } | null;
  sizeClass?: string;
  roundedClass?: string;
  iconSize?: number;
  filled?: boolean;
}> = ({ wallet, sizeClass = 'h-10 w-10', roundedClass = 'rounded-2xl', iconSize = 22, filled = false }) => {
  const rawIcon = wallet?.icon?.trim();
  const color = wallet?.color || '#22D3EE';

  // 1. Opt-in animated wallet icon ALWAYS takes precedence
  if (isAnimatedWalletIcon(rawIcon)) {
    const meta = getAnimatedWalletIconMeta(rawIcon);
    const bg = meta?.selfColoredChip ? meta.chipBg : `${color}24`;
    const fg = meta?.selfColoredChip ? meta.chipFg : color;
    return (
      <div
        className={`${sizeClass} ${roundedClass} flex items-center justify-center shrink-0 ${
          meta?.selfColoredChip ? 'overflow-hidden' : 'overflow-visible'
        }`}
        style={{ backgroundColor: bg, color: fg }}
        aria-hidden="true"
      >
        <AnimatedWalletIconSVG name={rawIcon} size={iconSize} />
      </div>
    );
  }

  const brand = detectWalletBrand(wallet);
  const useBrandDefault = brand !== 'custom' && isBrandDefaultIcon(brand, rawIcon);
  const letterSizeClass =
    iconSize >= 22 ? 'text-base' : iconSize >= 20 ? 'text-[15px]' : iconSize <= 14 ? 'text-[11px]' : 'text-sm';

  if (useBrandDefault && brand === 'kpay') {
    return (
      <div
        className={`${sizeClass} ${roundedClass} flex items-center justify-center shrink-0 font-extrabold ${letterSizeClass} leading-none select-none`}
        style={{ backgroundColor: '#0B57A4', color: '#FFFFFF' }}
        aria-hidden="true"
      >
        K
      </div>
    );
  }

  if (useBrandDefault && brand === 'wave') {
    return (
      <div
        className={`${sizeClass} ${roundedClass} flex items-center justify-center shrink-0 font-extrabold ${letterSizeClass} leading-none select-none`}
        style={{ backgroundColor: '#F2C200', color: '#1A1A1A' }}
        aria-hidden="true"
      >
        W
      </div>
    );
  }

  const resolvedIcon =
    !useBrandDefault && rawIcon
      ? rawIcon
      : brand === 'cash'
      ? 'payments'
      : brand === 'bank'
      ? 'account_balance'
      : rawIcon || 'account_balance_wallet';

  return (
    <div
      className={`${sizeClass} ${roundedClass} flex items-center justify-center shrink-0`}
      style={{ backgroundColor: `${color}24`, color }}
      aria-hidden="true"
    >
      <DynamicIcon name={resolvedIcon} size={iconSize} filled={filled} />
    </div>
  );
};
