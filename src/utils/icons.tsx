import React from 'react';
import { MSym } from '../components/MSym';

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
}> = ({ name, className, size = 20, filled = false }) => (
  <MSym name={resolveMaterialSymbol(name)} size={size} filled={filled} className={className} />
);
