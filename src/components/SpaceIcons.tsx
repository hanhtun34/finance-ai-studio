import React from 'react';

export type SpaceIconKey =
  | 'space_rocket'
  | 'space_planet'
  | 'space_star'
  | 'space_moon'
  | 'space_comet'
  | 'space_satellite'
  | 'space_ufo'
  | 'space_helmet'
  | 'space_telescope'
  | 'space_galaxy';

export interface SpaceIconMeta {
  key: SpaceIconKey;
  en: string;
  my: string;
  keywords: string;
}

export const SPACE_ICONS: SpaceIconMeta[] = [
  { key: 'space_rocket', en: 'Rocket', my: 'ဒုံးပျံ', keywords: 'space rocket ship launch blast ဒုံးပျံ အာကာသ' },
  { key: 'space_planet', en: 'Planet', my: 'ဂြိုဟ်', keywords: 'space planet saturn ring orbit ဂြိုဟ် စေတန် အာကာသ' },
  { key: 'space_star', en: 'Star', my: 'ကြယ်', keywords: 'space star twinkle sparkle shine ကြယ် အာကာသ' },
  { key: 'space_moon', en: 'Moon', my: 'လမင်း', keywords: 'space moon crescent night lunar လ လမင်း အာကာသ' },
  { key: 'space_comet', en: 'Comet', my: 'ကြယ်တံခွန်', keywords: 'space comet meteor tail shooting ကြယ်တံခွန် အာကာသ' },
  { key: 'space_satellite', en: 'Satellite', my: 'ဂြိုဟ်တု', keywords: 'space satellite signal orbit tech ဂြိုဟ်တု အာကာသ' },
  { key: 'space_ufo', en: 'UFO', my: 'ပန်းကန်ပြားပျံ', keywords: 'space ufo alien saucer ship ပန်းကန်ပြားပျံ ဂြိုဟ်သား အာကာသ' },
  { key: 'space_helmet', en: 'Helmet', my: 'အာကာသဦးထုပ်', keywords: 'space helmet astronaut suit visor ဦးထုပ် အာကာသယာဉ်မှူး' },
  { key: 'space_telescope', en: 'Telescope', my: 'မှန်ပြောင်း', keywords: 'space telescope look stars sky မှန်ပြောင်း အဝေးကြည့် အာကာသ' },
  { key: 'space_galaxy', en: 'Galaxy', my: 'ဂလက်ဆီ', keywords: 'space galaxy spiral nebula cosmos ဂလက်ဆီ စကြဝဠာ အာကာသ' },
];

const SPACE_ICON_KEY_SET = new Set<string>(SPACE_ICONS.map((i) => i.key));

export function isSpaceIcon(name?: string): name is SpaceIconKey {
  return Boolean(name && SPACE_ICON_KEY_SET.has(name));
}

/**
 * Pure CSS/SVG animated Space category icons.
 * Uses transform & opacity animations only, pauses under prefers-reduced-motion,
 * inherits currentColor for seamless dark & light theme support, and never blocks taps.
 */
export const SpaceIconSVG: React.FC<{
  name: SpaceIconKey;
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
    case 'space_rocket':
      return (
        <svg {...shared}>
          <g className="space-anim-drift">
            <path d="M14.5 3.5c3-.3 5.7-.3 6 0 .3.3.3 3 0 6-1.1 2.9-3.6 5.6-6.9 7.1l-4.2-4.2c1.5-3.3 4.2-5.8 7.1-6.9z" fill="currentColor" fillOpacity="0.16" />
            <circle cx="15.2" cy="8.8" r="1.4" fill="currentColor" stroke="none" />
            <path d="M9.4 12.4 6 12l-2 2.5 3.5.7M11.6 14.6l.4 3.4-2.5 2-.7-3.5" />
            <path d="M6.4 15.6c-1.5.5-2.6 1.8-2.9 3.4 1.6-.3 2.9-1.4 3.4-2.9" strokeWidth="2.1" className="space-anim-flame" />
          </g>
        </svg>
      );

    case 'space_planet':
      return (
        <svg {...shared}>
          <g className="space-anim-tilt" style={{ transformOrigin: '12px 12px' }}>
            <circle cx="12" cy="12" r="5.5" fill="currentColor" fillOpacity="0.18" />
            <ellipse cx="12" cy="12" rx="10" ry="3.4" transform="rotate(-22 12 12)" />
            <circle cx="18.6" cy="5.8" r="1" fill="currentColor" stroke="none" className="space-anim-twinkle" />
          </g>
        </svg>
      );

    case 'space_star':
      return (
        <svg {...shared}>
          <g className="space-anim-float" style={{ transformOrigin: '12px 12px' }}>
            <path
              d="M12 2.8 14.5 9l6.7.5-5.1 4.3 1.6 6.5-5.7-3.5-5.7 3.5 1.6-6.5L2.8 9.5 9.5 9z"
              fill="currentColor"
              fillOpacity="0.22"
            />
            <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" className="space-anim-twinkle" />
          </g>
        </svg>
      );

    case 'space_moon':
      return (
        <svg {...shared}>
          <g className="space-anim-tilt" style={{ transformOrigin: '11px 12px' }}>
            <path
              d="M15.8 16.5A6.8 6.8 0 0 1 8.5 5.4a7 7 0 1 0 10 9.6 6.7 6.7 0 0 1-2.7 1.5z"
              fill="currentColor"
              fillOpacity="0.2"
            />
          </g>
          <path d="M17.5 4.2v2.4M16.3 5.4h2.4" strokeWidth="1.5" className="space-anim-twinkle" />
          <circle cx="19.5" cy="9" r="0.9" fill="currentColor" stroke="none" className="space-anim-twinkle-delay" />
        </svg>
      );

    case 'space_comet':
      return (
        <svg {...shared}>
          <g className="space-anim-drift">
            <path d="M4 19.5 12.2 11.3M7.2 19.8 13.8 13.2M4.3 15.8 10.6 9.5" strokeWidth="1.5" className="space-anim-twinkle" />
            <circle cx="16.2" cy="7.8" r="3.6" fill="currentColor" fillOpacity="0.22" />
            <circle cx="16.2" cy="7.8" r="1.3" fill="currentColor" stroke="none" />
          </g>
        </svg>
      );

    case 'space_satellite':
      return (
        <svg {...shared}>
          <g className="space-anim-float" style={{ transformOrigin: '12px 12px' }}>
            <rect x="9.2" y="9.2" width="5.6" height="5.6" rx="1" transform="rotate(-45 12 12)" fill="currentColor" fillOpacity="0.2" />
            <rect x="2.8" y="8" width="4.4" height="3.2" rx="0.6" transform="rotate(-45 5 9.6)" />
            <rect x="16.8" y="12.8" width="4.4" height="3.2" rx="0.6" transform="rotate(-45 19 14.4)" />
            <path d="M8.1 8.1 6.7 9.5M15.9 15.9l1.4-1.4" />
          </g>
          <path d="M16.2 4.6a5 5 0 0 1 3.2 3.2M15 6.8a2.8 2.8 0 0 1 2.2 2.2" strokeWidth="1.4" className="space-anim-twinkle" />
        </svg>
      );

    case 'space_ufo':
      return (
        <svg {...shared}>
          <g className="space-anim-float" style={{ transformOrigin: '12px 10px' }}>
            <path d="M8 11a4 4 0 0 1 8 0" fill="currentColor" fillOpacity="0.2" />
            <ellipse cx="12" cy="12" rx="8.5" ry="2.8" fill="currentColor" fillOpacity="0.16" />
            <circle cx="8" cy="12" r="0.8" fill="currentColor" stroke="none" />
            <circle cx="12" cy="12.4" r="0.8" fill="currentColor" stroke="none" />
            <circle cx="16" cy="12" r="0.8" fill="currentColor" stroke="none" />
          </g>
          <path d="M9.5 16.2 8 20M14.5 16.2 16 20" strokeWidth="1.4" className="space-anim-twinkle" />
        </svg>
      );

    case 'space_helmet':
      return (
        <svg {...shared}>
          <g className="space-anim-float" style={{ transformOrigin: '12px 12px' }}>
            <circle cx="12" cy="11.5" r="7" fill="currentColor" fillOpacity="0.14" />
            <rect x="7.8" y="8.2" width="8.4" height="5.6" rx="2.6" fill="currentColor" fillOpacity="0.22" />
            <path d="M9.8 10.2h2.2" strokeWidth="1.4" className="space-anim-twinkle" />
            <path d="M7.5 18.8c1.4-.9 2.9-1.3 4.5-1.3s3.1.4 4.5 1.3" />
          </g>
        </svg>
      );

    case 'space_telescope':
      return (
        <svg {...shared}>
          <g className="space-anim-tilt" style={{ transformOrigin: '11px 12px' }}>
            <path d="M4.2 10.5 16.8 5.2l2 4.6-12.6 5.3z" fill="currentColor" fillOpacity="0.18" />
            <path d="M16.8 5.2l2.6-1.1 1.6 3.7-2.2 2" />
          </g>
          <path d="M11 13.5 8 20.2M11 13.5l3 6.7M11 13.5v4.5" strokeWidth="1.6" />
          <circle cx="5" cy="5.2" r="0.9" fill="currentColor" stroke="none" className="space-anim-twinkle" />
        </svg>
      );

    case 'space_galaxy':
      return (
        <svg {...shared}>
          <g className="space-anim-spin" style={{ transformOrigin: '12px 12px' }}>
            <path d="M12 12c-1.8 0-3-1.4-2.8-3.1.3-2.5 2.7-4.1 5.4-3.7 3.1.5 5.1 3.4 4.6 6.6" />
            <path d="M12 12c1.8 0 3 1.4 2.8 3.1-.3 2.5-2.7 4.1-5.4 3.7-3.1-.5-5.1-3.4-4.6-6.6" />
          </g>
          <circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none" className="space-anim-twinkle" />
        </svg>
      );
  }
};
