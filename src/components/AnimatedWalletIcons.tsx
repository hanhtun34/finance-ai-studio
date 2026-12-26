import React from 'react';

export type AnimatedWalletIconKey =
  | 'wanim_cash'
  | 'wanim_coin'
  | 'wanim_wallet'
  | 'wanim_kpay_pulse'
  | 'wanim_wave_ripple'
  | 'wanim_bank'
  | 'wanim_card'
  | 'wanim_piggy'
  | 'wanim_jar'
  | 'wanim_qr'
  | 'wanim_rocket'
  | 'wanim_planet_coin';

export interface AnimatedWalletIconMeta {
  key: AnimatedWalletIconKey;
  en: string;
  my: string;
  keywords: string;
  /** If true, renders its own stylized chip fill/colors (e.g. KPay blue 'K' / Wave yellow 'W'). */
  selfColoredChip?: boolean;
  chipBg?: string;
  chipFg?: string;
}

export const ANIMATED_WALLET_ICONS: AnimatedWalletIconMeta[] = [
  {
    key: 'wanim_cash',
    en: 'Cash Flutter',
    my: 'ငွေသား လှုပ်ရှား',
    keywords: 'cash banknote bill flutter money kyat ငွေသား ပိုက်ဆံ',
  },
  {
    key: 'wanim_coin',
    en: 'Coin Spin',
    my: 'ဒင်္ဂါး လည်',
    keywords: 'coin spin bounce gold money ဒင်္ဂါး ရွှေ ငွေ',
  },
  {
    key: 'wanim_wallet',
    en: 'Open Wallet',
    my: 'ပွင့်ပိတ် အိတ်',
    keywords: 'wallet open close flap purse ပိုက်ဆံအိတ်',
  },
  {
    key: 'wanim_kpay_pulse',
    en: 'KPay Pulse',
    my: 'K လှိုင်းခတ်',
    keywords: 'kpay kbzpay k blue pulse mobile phone pay အပြာ',
    selfColoredChip: true,
    chipBg: '#0B57A4',
    chipFg: '#FFFFFF',
  },
  {
    key: 'wanim_wave_ripple',
    en: 'Wave Ripple',
    my: 'W လှိုင်းပျံ့',
    keywords: 'wave wavepay w yellow ripple contactless pay အဝါ',
    selfColoredChip: true,
    chipBg: '#F2C200',
    chipFg: '#1A1A1A',
  },
  {
    key: 'wanim_bank',
    en: 'Bank Flag',
    my: 'ဘဏ် အလံလွှင့်',
    keywords: 'bank building columns flag landmark account ဘဏ် အကောင့်',
  },
  {
    key: 'wanim_card',
    en: 'Card Swipe',
    my: 'ကတ် ပွတ်ဆွဲ',
    keywords: 'card credit debit visa swipe tap contactless ကတ်',
  },
  {
    key: 'wanim_piggy',
    en: 'Piggy Bank',
    my: 'ငွေစုဘူး',
    keywords: 'piggy bank save deposit coin ငွေစုဘူး စုငွေ',
  },
  {
    key: 'wanim_jar',
    en: 'Savings Jar',
    my: 'စုငွေ ဖန်ပုလင်း',
    keywords: 'jar savings bottle coins sparkle စုငွေ ဖန်ပုလင်း',
  },
  {
    key: 'wanim_qr',
    en: 'QR Scan',
    my: 'QR စကန်ပေး',
    keywords: 'qr scan pay barcode digital mobile စကန်',
  },
  {
    key: 'wanim_rocket',
    en: 'Rocket Wallet',
    my: 'ဒုံးပျံ ပိုက်ဆံအိတ်',
    keywords: 'space rocket wallet launch boost အာကာသ ဒုံးပျံ',
  },
  {
    key: 'wanim_planet_coin',
    en: 'Planet Coin',
    my: 'ဂြိုဟ် ဒင်္ဂါး',
    keywords: 'space planet coin orbit saturn star အာကာသ ဂြိုဟ် ဒင်္ဂါး',
  },
];

const ANIMATED_WALLET_KEY_SET = new Set<string>(ANIMATED_WALLET_ICONS.map((i) => i.key));

export function isAnimatedWalletIcon(name?: string): name is AnimatedWalletIconKey {
  return Boolean(name && ANIMATED_WALLET_KEY_SET.has(name));
}

export function getAnimatedWalletIconMeta(name?: string): AnimatedWalletIconMeta | undefined {
  if (!name) return undefined;
  return ANIMATED_WALLET_ICONS.find((i) => i.key === name);
}

/**
 * Pure CSS/SVG animated wallet icons (transform & opacity only).
 * Pauses cleanly under prefers-reduced-motion, never blocks taps,
 * and contains NO official KBZPay/WavePay logos (monograms 'K'/'W' only).
 */
export const AnimatedWalletIconSVG: React.FC<{
  name: AnimatedWalletIconKey;
  size?: number;
  className?: string;
}> = ({ name, size = 22, className = '' }) => {
  const shared = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: `shrink-0 pointer-events-none select-none overflow-visible ${className}`,
    'aria-hidden': true,
  };

  switch (name) {
    case 'wanim_cash':
      return (
        <svg {...shared}>
          <g className="wanim-flutter" style={{ transformOrigin: '12px 12px' }}>
            <rect x="2.8" y="6.2" width="18.4" height="11.6" rx="2.4" fill="currentColor" fillOpacity="0.16" />
            <circle cx="12" cy="12" r="2.6" fill="currentColor" fillOpacity="0.22" className="wanim-pulse-soft" style={{ transformOrigin: '12px 12px' }} />
            <path d="M6.2 9.5v.01M17.8 14.5v.01" strokeWidth="2.1" />
          </g>
        </svg>
      );

    case 'wanim_coin':
      return (
        <svg {...shared}>
          <g className="wanim-coin-bounce" style={{ transformOrigin: '12px 12px' }}>
            <circle cx="12" cy="12" r="7.5" fill="currentColor" fillOpacity="0.18" />
            <circle cx="12" cy="12" r="4.8" strokeWidth="1.25" opacity="0.65" />
            <path d="M12 8.8v6.4M10.4 10.6c0-.8.7-1.4 1.6-1.4s1.6.6 1.6 1.3c0 1.4-3.2 1.2-3.2 2.7 0 .8.7 1.4 1.6 1.4s1.6-.6 1.6-1.4" strokeWidth="1.4" />
          </g>
          <path d="M18.6 4.4v2.2M17.5 5.5h2.2" strokeWidth="1.4" className="space-anim-twinkle" />
        </svg>
      );

    case 'wanim_wallet':
      return (
        <svg {...shared}>
          <path d="M4 8.2a2.5 2.5 0 0 1 2.5-2.5h11A2.5 2.5 0 0 1 20 8.2v8.6a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.8z" fill="currentColor" fillOpacity="0.16" />
          <g className="wanim-flap" style={{ transformOrigin: '20px 12.5px' }}>
            <rect x="13.5" y="9.8" width="6.9" height="5.4" rx="1.6" fill="currentColor" fillOpacity="0.28" />
            <circle cx="16.2" cy="12.5" r="0.9" fill="currentColor" stroke="none" className="space-anim-twinkle" />
          </g>
          <path d="M6.8 5.7 15.8 3.6l.6 2.1" strokeWidth="1.5" className="wanim-peek" />
        </svg>
      );

    case 'wanim_kpay_pulse':
      // Stylized blue 'K' monogram with bold double expanding pulse rings (NOT official KBZPay logo)
      return (
        <svg {...shared} stroke="none" fill="none">
          <circle
            cx="12"
            cy="12"
            r="8.4"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            className="wanim-k-ring"
            style={{ transformOrigin: '12px 12px' }}
          />
          <circle
            cx="12"
            cy="12"
            r="8.4"
            stroke="#FFFFFF"
            strokeWidth="1.6"
            className="wanim-k-ring-delay"
            style={{ transformOrigin: '12px 12px' }}
          />
          <g className="wanim-monogram-breathe" style={{ transformOrigin: '12px 12px' }}>
            <text
              x="12"
              y="16.2"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="13.5"
              fontWeight="800"
              fontFamily="Manrope, ui-sans-serif, system-ui, sans-serif"
            >
              K
            </text>
          </g>
        </svg>
      );

    case 'wanim_wave_ripple':
      // Stylized yellow 'W' monogram with bold expanding ripple rings (NOT official WavePay logo)
      return (
        <svg {...shared} stroke="none" fill="none">
          <circle
            cx="12"
            cy="12"
            r="8.2"
            stroke="#1A1A1A"
            strokeWidth="1.6"
            className="wanim-k-ring"
            style={{ transformOrigin: '12px 12px' }}
          />
          <circle
            cx="12"
            cy="12"
            r="8.2"
            stroke="#1A1A1A"
            strokeWidth="1.4"
            className="wanim-k-ring-delay"
            style={{ transformOrigin: '12px 12px' }}
          />
          <path
            d="M4.5 7.4c2.2-1.8 4.4-1.8 6.6 0s4.4 1.8 6.6 0"
            stroke="#1A1A1A"
            strokeWidth="1.5"
            strokeLinecap="round"
            className="wanim-wave-shift"
          />
          <path
            d="M6.2 19.2c2-1.4 3.8-1.4 5.8 0s3.8 1.4 5.8 0"
            stroke="#1A1A1A"
            strokeWidth="1.5"
            strokeLinecap="round"
            className="wanim-wave-shift-delay"
          />
          <g className="wanim-monogram-breathe" style={{ transformOrigin: '12px 12px' }}>
            <text
              x="12"
              y="16"
              textAnchor="middle"
              fill="#1A1A1A"
              fontSize="12.5"
              fontWeight="800"
              fontFamily="Manrope, ui-sans-serif, system-ui, sans-serif"
            >
              W
            </text>
          </g>
        </svg>
      );

    case 'wanim_bank':
      return (
        <svg {...shared}>
          <path d="M12 3.2v3.1" strokeWidth="1.5" />
          <path d="M12 3.2l3.4 1.1-3.4 1.2z" fill="currentColor" stroke="none" className="wanim-flag-wave" style={{ transformOrigin: '12px 4.3px' }} />
          <path d="M3.6 10.2 12 6l8.4 4.2z" fill="currentColor" fillOpacity="0.2" />
          <path d="M6.5 10.2v7.2" className="wanim-pillar-1" />
          <path d="M10.2 10.2v7.2" className="wanim-pillar-2" />
          <path d="M13.8 10.2v7.2" className="wanim-pillar-1" />
          <path d="M17.5 10.2v7.2" className="wanim-pillar-2" />
          <path d="M3.5 19.6h17M4.5 17.4h15" />
        </svg>
      );

    case 'wanim_card':
      return (
        <svg {...shared}>
          <g className="wanim-card-glide">
            <rect x="2.8" y="6.2" width="16.4" height="11.6" rx="2.3" fill="currentColor" fillOpacity="0.16" />
            <path d="M2.8 10h16.4" strokeWidth="2.1" />
            <rect x="5.6" y="13" width="3.8" height="2.2" rx="0.6" fill="currentColor" stroke="none" />
          </g>
          <path d="M20.6 9.5a4 4 0 0 1 0 5" strokeWidth="1.5" className="space-anim-twinkle" />
        </svg>
      );

    case 'wanim_piggy':
      return (
        <svg {...shared}>
          <circle cx="12.2" cy="4.2" r="1.4" fill="currentColor" stroke="none" className="wanim-coin-drop" />
          <g className="space-anim-float" style={{ transformOrigin: '12px 13px' }}>
            <path
              d="M5.5 14a5.5 5 0 0 1 11-1.5h1.8a1.4 1.4 0 0 1 1.4 1.4v1.1a1.4 1.4 0 0 1-1.4 1.4h-1.2a5.2 5.2 0 0 1-1.8 2.1v1.4h-2v-.9h-3.6v.9h-2v-1.7A5.4 5.4 0 0 1 5.5 14z"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path d="M9.8 10.6h2.8" strokeWidth="1.5" />
            <circle cx="14.5" cy="13.2" r="0.85" fill="currentColor" stroke="none" />
            <path d="M5.4 13.8c-1.1-.1-1.7-.7-1.7-1.6" strokeWidth="1.4" />
          </g>
        </svg>
      );

    case 'wanim_jar':
      return (
        <svg {...shared}>
          <rect x="8.2" y="3.5" width="7.6" height="2.4" rx="1" fill="currentColor" fillOpacity="0.22" />
          <path d="M7.8 5.9h8.4l1.5 2.7v9.2a2.7 2.7 0 0 1-2.7 2.7H9a2.7 2.7 0 0 1-2.7-2.7V8.6z" fill="currentColor" fillOpacity="0.14" />
          <circle cx="10.2" cy="16" r="1.4" fill="currentColor" fillOpacity="0.5" stroke="none" className="space-anim-twinkle" />
          <circle cx="13.8" cy="15.2" r="1.6" fill="currentColor" fillOpacity="0.55" stroke="none" className="space-anim-twinkle-delay" />
          <circle cx="11.9" cy="11.5" r="1.2" fill="currentColor" stroke="none" className="wanim-coin-drop-slow" />
        </svg>
      );

    case 'wanim_qr':
      return (
        <svg {...shared}>
          <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
          <rect x="7.4" y="7.4" width="3.2" height="3.2" rx="0.5" fill="currentColor" fillOpacity="0.25" strokeWidth="1.2" />
          <rect x="13.4" y="7.4" width="3.2" height="3.2" rx="0.5" fill="currentColor" fillOpacity="0.25" strokeWidth="1.2" />
          <rect x="7.4" y="13.4" width="3.2" height="3.2" rx="0.5" fill="currentColor" fillOpacity="0.25" strokeWidth="1.2" />
          <line x1="6" y1="12" x2="18" y2="12" strokeWidth="1.8" className="wanim-scan-line" />
        </svg>
      );

    case 'wanim_rocket':
      return (
        <svg {...shared}>
          <g className="space-anim-drift">
            <path d="M14.6 3.5c3-.3 5.7-.3 6 0 .3.3.3 3 0 6-1.1 2.9-3.6 5.6-6.9 7.1l-4.2-4.2c1.5-3.3 4.2-5.8 7.1-6.9z" fill="currentColor" fillOpacity="0.18" />
            <circle cx="15.3" cy="8.8" r="1.4" fill="currentColor" stroke="none" />
            <path d="M9.5 12.4 6.1 12l-2 2.5 3.5.7M11.7 14.6l.4 3.4-2.5 2-.7-3.5" />
            <path d="M6.4 15.6c-1.5.5-2.6 1.8-2.9 3.4 1.6-.3 2.9-1.4 3.4-2.9" strokeWidth="2.1" className="space-anim-flame" />
          </g>
        </svg>
      );

    case 'wanim_planet_coin':
      return (
        <svg {...shared}>
          <g className="space-anim-tilt" style={{ transformOrigin: '12px 12px' }}>
            <circle cx="12" cy="12" r="5.4" fill="currentColor" fillOpacity="0.2" />
            <ellipse cx="12" cy="12" rx="9.8" ry="3.2" transform="rotate(-22 12 12)" />
            <path d="M12 9.4v5.2M10.8 10.8h2.4M10.8 13.2h2.4" strokeWidth="1.2" />
          </g>
          <circle cx="18.8" cy="5.6" r="1" fill="currentColor" stroke="none" className="space-anim-twinkle" />
        </svg>
      );
  }
};
