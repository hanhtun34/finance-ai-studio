import React from 'react';
import { AnimatedAvatarId, AvatarType } from '../types';
import { DynamicIcon } from '../utils/icons';

interface AvatarDisplayProps {
  avatarType?: AvatarType;
  avatarIcon?: string;
  avatarAnimatedId?: AnimatedAvatarId;
  avatarPhotoDataUrl?: string;
  avatarColor?: string;
  size?: number;
  className?: string;
  roundedClass?: string;
}

const AnimatedAvatarSVG: React.FC<{ id: AnimatedAvatarId; size: number; accent: string }> = ({
  id,
  size,
  accent,
}) => {
  const iconSize = Math.round(size * 0.56);

  if (id === 'coin') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0E243B] via-[#0B1B30] to-[#071321]">
        <div
          className="absolute inset-0 avatar-coin-shimmer pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(34,211,238,0.35) 50%, transparent 100%)',
            width: '55%',
          }}
        />
        <svg
          viewBox="0 0 64 64"
          width={iconSize + 6}
          height={iconSize + 6}
          className="avatar-coin-motion relative z-10"
          aria-hidden="true"
        >
          <circle cx="32" cy="32" r="24" fill="#0E2D45" stroke={accent} strokeWidth="3" />
          <circle cx="32" cy="32" r="18" fill="none" stroke="#CBD5E1" strokeWidth="1.5" strokeOpacity="0.65" />
          <text
            x="32"
            y="38"
            textAnchor="middle"
            fill={accent}
            fontSize="20"
            fontWeight="800"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            K
          </text>
        </svg>
      </div>
    );
  }

  if (id === 'wallet') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0D2136] to-[#081526]">
        <span
          className="absolute rounded-full border-2 avatar-wallet-ring pointer-events-none"
          style={{
            width: '72%',
            height: '72%',
            borderColor: accent,
          }}
        />
        <svg
          viewBox="0 0 64 64"
          width={iconSize + 4}
          height={iconSize + 4}
          className="avatar-wallet-body relative z-10"
          aria-hidden="true"
        >
          <rect x="10" y="18" width="44" height="30" rx="7" fill="#132D49" stroke="#CBD5E1" strokeWidth="2.5" />
          <path d="M16 18 L42 11 L46 18" fill="#0E243B" stroke={accent} strokeWidth="2" strokeLinejoin="round" />
          <rect x="38" y="28" width="17" height="10" rx="4" fill={accent} />
          <circle cx="43.5" cy="33" r="2" fill="#08101E" />
        </svg>
      </div>
    );
  }

  if (id === 'star') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#10253F] via-[#0B1C31] to-[#091525]">
        <div
          className="absolute inset-1 rounded-full border border-cyan-400/35 avatar-ring-glow pointer-events-none"
        />
        <svg
          viewBox="0 0 64 64"
          width={iconSize + 4}
          height={iconSize + 4}
          className="avatar-star-motion relative z-10"
          aria-hidden="true"
        >
          <polygon
            points="32,8 38.5,24 56,24.5 42,35.5 47,52.5 32,42.5 17,52.5 22,35.5 8,24.5 25.5,24"
            fill={accent}
            fillOpacity="0.22"
            stroke={accent}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="32" r="5" fill="#CBD5E1" />
        </svg>
      </div>
    );
  }

  if (id === 'astronaut') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0F2142] via-[#0B1730] to-[#070E1E]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="13" cy="14" r="1.4" fill="#E2E8F0" className="space-anim-twinkle" />
          <circle cx="52" cy="16" r="1.2" fill={accent} className="space-anim-twinkle-delay" />
          <circle cx="50" cy="48" r="1" fill="#CBD5E1" className="space-anim-twinkle" />
          <g className="space-anim-float">
            <rect x="20" y="42" width="24" height="16" rx="8" fill="#E2E8F0" />
            <rect x="27" y="46" width="10" height="6" rx="2" fill={accent} fillOpacity="0.85" />
            <circle cx="32" cy="28" r="15" fill="#F1F5F9" />
            <rect x="21" y="21" width="22" height="14" rx="7" fill="#0B1930" stroke={accent} strokeWidth="2" />
            <path d="M25 25c2.5-1.5 5.5-1.5 7 0" stroke="#93C5FD" strokeWidth="2" strokeLinecap="round" fill="none" opacity="0.85" />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'rocket') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0E2040] via-[#0A162D] to-[#060E1C]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="14" cy="16" r="1.4" fill="#E2E8F0" className="space-anim-twinkle" />
          <circle cx="50" cy="22" r="1.2" fill={accent} className="space-anim-twinkle-delay" />
          <circle cx="18" cy="48" r="1.1" fill="#CBD5E1" className="space-anim-twinkle" />
          <g className="space-anim-drift">
            <path d="M24 44 L17 54 L28 48 Z" fill="#FBBF24" fillOpacity="0.92" className="space-anim-flame" />
            <path d="M32 10 C42 18 44 30 39 40 L25 40 C20 30 22 18 32 10 Z" fill="#F1F5F9" />
            <path d="M32 10 C37 14 39 19 40 23 L24 23 C25 19 27 14 32 10 Z" fill={accent} />
            <circle cx="32" cy="30" r="4.5" fill="#0B1930" stroke="#94A3B8" strokeWidth="1.8" />
            <path d="M24 33 L18 42 L26 40 Z" fill="#94A3B8" />
            <path d="M40 33 L46 42 L38 40 Z" fill="#94A3B8" />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'saturn') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#12203F] via-[#0B152A] to-[#070D1B]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="14" cy="14" r="1.3" fill="#E2E8F0" className="space-anim-twinkle" />
          <circle cx="52" cy="48" r="1.2" fill="#E2E8F0" className="space-anim-twinkle-delay" />
          <g className="space-anim-tilt" style={{ transformOrigin: '32px 32px' }}>
            <ellipse cx="32" cy="32" rx="23" ry="7.5" transform="rotate(-20 32 32)" fill="none" stroke={accent} strokeWidth="3.5" strokeOpacity="0.45" />
            <circle cx="32" cy="32" r="12.5" fill="#E2E8F0" />
            <path d="M20.5 29 Q32 33 43.5 28" stroke={accent} strokeWidth="3" fill="none" opacity="0.65" />
            <path d="M21 35 Q32 38.5 43 34" stroke="#64748B" strokeWidth="2" fill="none" opacity="0.55" />
            <path d="M11 38 Q32 45 53 26" fill="none" stroke={accent} strokeWidth="3.2" strokeLinecap="round" />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'moon') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0E1E3C] via-[#0A1428] to-[#060C18]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="48" cy="15" r="1.6" fill={accent} className="space-anim-twinkle" />
          <path d="M44 24 v4 M42 26 h4" stroke="#E2E8F0" strokeWidth="1.6" strokeLinecap="round" className="space-anim-twinkle-delay" />
          <circle cx="15" cy="48" r="1.2" fill="#CBD5E1" className="space-anim-twinkle" />
          <g className="space-anim-float">
            <path d="M39 45 A15 15 0 1 1 39 19 A12 12 0 1 0 39 45 Z" fill="#FDE68A" />
            <circle cx="24" cy="29" r="2.2" fill="#F59E0B" fillOpacity="0.45" />
            <circle cx="27" cy="39" r="1.6" fill="#F59E0B" fillOpacity="0.4" />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'space_star') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#102242] via-[#0B1730] to-[#060D1D]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="14" cy="15" r="1.3" fill="#CBD5E1" className="space-anim-twinkle-delay" />
          <circle cx="51" cy="16" r="1.4" fill={accent} className="space-anim-twinkle" />
          <circle cx="15" cy="49" r="1.2" fill={accent} className="space-anim-twinkle" />
          <circle cx="50" cy="49" r="1.3" fill="#E2E8F0" className="space-anim-twinkle-delay" />
          <g className="space-anim-float" style={{ transformOrigin: '32px 32px' }}>
            <path d="M32 10 L36.8 26.8 L54 32 L36.8 37.2 L32 54 L27.2 37.2 L10 32 L27.2 26.8 Z" fill={accent} className="space-anim-twinkle" />
            <circle cx="32" cy="32" r="4.5" fill="#F8FAFC" />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'comet') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0F1E3B] via-[#0A1529] to-[#060C19]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="14" cy="16" r="1.2" fill="#E2E8F0" className="space-anim-twinkle" />
          <circle cx="52" cy="46" r="1.2" fill="#CBD5E1" className="space-anim-twinkle-delay" />
          <g className="space-anim-drift">
            <path d="M12 52 L40 24" stroke={accent} strokeWidth="6" strokeLinecap="round" strokeOpacity="0.28" className="space-anim-twinkle" />
            <path d="M18 46 L42 22" stroke="#E2E8F0" strokeWidth="2.8" strokeLinecap="round" strokeOpacity="0.7" />
            <circle cx="43" cy="21" r="8" fill={accent} />
            <circle cx="43" cy="21" r="4" fill="#F8FAFC" />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'ufo') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0E213C] via-[#09162B] to-[#060E1C]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="12" cy="15" r="1.2" fill="#E2E8F0" className="space-anim-twinkle" />
          <circle cx="52" cy="13" r="1.3" fill={accent} className="space-anim-twinkle-delay" />
          <polygon points="24,35 40,35 48,56 16,56" fill={accent} fillOpacity="0.2" className="space-anim-twinkle" />
          <g className="space-anim-float">
            <path d="M21 29 A11 11 0 0 1 43 29 Z" fill="#93C5FD" fillOpacity="0.85" />
            <ellipse cx="32" cy="31" rx="20" ry="6.5" fill="#CBD5E1" />
            <ellipse cx="32" cy="30" rx="14" ry="3.5" fill="#94A3B8" fillOpacity="0.45" />
            <circle cx="21" cy="31.5" r="2" fill={accent} className="space-anim-twinkle" />
            <circle cx="32" cy="33" r="2" fill="#FDE047" className="space-anim-twinkle-delay" />
            <circle cx="43" cy="31.5" r="2" fill={accent} className="space-anim-twinkle" />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'robot') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0F203E] via-[#0B162C] to-[#060D1B]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="12" cy="14" r="1.2" fill="#CBD5E1" className="space-anim-twinkle-delay" />
          <circle cx="52" cy="48" r="1.2" fill={accent} className="space-anim-twinkle" />
          <g className="space-anim-float">
            <line x1="32" y1="11" x2="32" y2="20" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="32" cy="10" r="3" fill={accent} className="space-anim-twinkle" />
            <rect x="13" y="29" width="5" height="10" rx="2.5" fill="#94A3B8" />
            <rect x="46" y="29" width="5" height="10" rx="2.5" fill="#94A3B8" />
            <rect x="17" y="20" width="30" height="26" rx="8" fill="#E2E8F0" />
            <rect x="21" y="26" width="22" height="12" rx="4" fill="#0B1930" />
            <circle cx="27" cy="32" r="2.6" fill={accent} className="space-anim-twinkle" />
            <circle cx="37" cy="32" r="2.6" fill={accent} className="space-anim-twinkle" />
            <line x1="27" y1="42" x2="37" y2="42" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'galaxy') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#161E42] via-[#0C142B] to-[#060B19]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="12" cy="14" r="1.2" fill="#E2E8F0" className="space-anim-twinkle" />
          <circle cx="52" cy="50" r="1.2" fill="#CBD5E1" className="space-anim-twinkle-delay" />
          <g className="space-anim-spin" style={{ transformOrigin: '32px 32px' }}>
            <path d="M32 32 C24 32 19 25 22 18 C26 10 38 10 45 17 C50 22 50 30 46 36" fill="none" stroke={accent} strokeWidth="3" strokeLinecap="round" />
            <path d="M32 32 C40 32 45 39 42 46 C38 54 26 54 19 47 C14 42 14 34 18 28" fill="none" stroke="#C4B5FD" strokeWidth="3" strokeLinecap="round" />
            <circle cx="24" cy="20" r="1.8" fill="#F8FAFC" />
            <circle cx="40" cy="44" r="1.8" fill="#F8FAFC" />
          </g>
          <circle cx="32" cy="32" r="5" fill="#F8FAFC" className="space-anim-twinkle" />
        </svg>
      </div>
    );
  }

  if (id === 'telescope') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0F2040] via-[#0B152A] to-[#060C19]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="14" cy="14" r="1.8" fill={accent} className="space-anim-twinkle" />
          <path d="M46 12 v5 M43.5 14.5 h5" stroke="#F8FAFC" strokeWidth="1.6" strokeLinecap="round" className="space-anim-twinkle-delay" />
          <line x1="30" y1="36" x2="21" y2="54" stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />
          <line x1="30" y1="36" x2="39" y2="54" stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />
          <line x1="30" y1="36" x2="30" y2="54" stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" />
          <g className="space-anim-tilt" style={{ transformOrigin: '30px 34px' }}>
            <path d="M13 31 L43 17 L48 27 L18 41 Z" fill="#E2E8F0" />
            <path d="M42 17 L49 14 L54 24 L47 27 Z" fill={accent} />
            <circle cx="30" cy="34" r="3" fill="#0B1930" />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'satellite') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0F2242] via-[#0A172F] to-[#060D1D]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <path d="M42 12 A12 12 0 0 1 52 22" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" className="space-anim-twinkle" />
          <path d="M39 18 A7 7 0 0 1 46 25" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" className="space-anim-twinkle-delay" />
          <g className="space-anim-float">
            <rect x="8" y="23" width="14" height="10" rx="2" transform="rotate(-40 15 28)" fill={accent} fillOpacity="0.8" />
            <rect x="42" y="31" width="14" height="10" rx="2" transform="rotate(-40 49 36)" fill={accent} fillOpacity="0.8" />
            <rect x="24" y="24" width="16" height="16" rx="4" transform="rotate(-40 32 32)" fill="#E2E8F0" />
            <circle cx="32" cy="32" r="2.8" fill="#0B1930" />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'planet') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0D2140] via-[#09162C] to-[#060E1C]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx="32" cy="32" r="14" fill="#38BDF8" fillOpacity="0.9" />
          <path d="M23 26 C28 24 31 28 28 33 C25 36 22 39 24 43" fill="none" stroke="#34D399" strokeWidth="5" strokeLinecap="round" />
          <path d="M37 22 C41 25 40 31 36 33 C33 35 37 40 42 38" fill="none" stroke="#34D399" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="32" cy="32" r="22" fill="none" stroke="#E2E8F0" strokeOpacity="0.22" strokeWidth="1.2" strokeDasharray="3 3" />
          <g className="space-anim-orbit" style={{ transformOrigin: '32px 32px' }}>
            <circle cx="54" cy="32" r="3" fill={accent} />
          </g>
        </svg>
      </div>
    );
  }

  if (id === 'neon_smile') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0A2038] via-[#09182C] to-[#06101E]">
        <span
          className="absolute inset-1 rounded-full border border-cyan-400/45 avatar-ring-glow pointer-events-none"
        />
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full avatar-char-float pointer-events-none" aria-hidden="true">
          <circle cx="32" cy="32" r="21" fill="#0D2742" stroke={accent} strokeWidth="2.8" />
          <g className="avatar-char-blink" style={{ transformOrigin: '32px 27px' }}>
            <circle cx="24" cy="27" r="3.2" fill={accent} />
            <circle cx="40" cy="27" r="3.2" fill={accent} />
          </g>
          <path d="M21 37 Q32 47 43 37" fill="none" stroke="#E0F7FF" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (id === 'minimal_robot') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0D1E36] via-[#0A172B] to-[#060F1D]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full avatar-char-float pointer-events-none" aria-hidden="true">
          <line x1="32" y1="10" x2="32" y2="18" stroke="#94A3B8" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="32" cy="9" r="3.2" fill={accent} className="avatar-ring-glow" style={{ transformOrigin: '32px 9px' }} />
          <rect x="13" y="18" width="38" height="31" rx="10" fill="#132B47" stroke="#CBD5E1" strokeWidth="2.4" />
          <rect x="18" y="25" width="28" height="12" rx="6" fill="#071322" stroke={accent} strokeWidth="1.5" strokeOpacity="0.65" />
          <rect x="22" y="28.5" width="8" height="5" rx="2.5" fill={accent} className="avatar-visor-scan" />
          <rect x="24" y="42" width="16" height="2.6" rx="1.3" fill="#94A3B8" />
        </svg>
      </div>
    );
  }

  if (id === 'cool_glasses') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0A223A] via-[#0B192E] to-[#07111F]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full avatar-char-float pointer-events-none" aria-hidden="true">
          <circle cx="32" cy="32" r="21" fill="#102944" stroke={accent} strokeWidth="2.4" />
          <rect x="14" y="24" width="15" height="10" rx="3.5" fill="#040B14" stroke="#E2E8F0" strokeWidth="1.8" />
          <rect x="35" y="24" width="15" height="10" rx="3.5" fill="#040B14" stroke="#E2E8F0" strokeWidth="1.8" />
          <line x1="29" y1="28" x2="35" y2="28" stroke="#E2E8F0" strokeWidth="2" />
          <path d="M17 31 L22 26" stroke={accent} strokeWidth="2" strokeLinecap="round" className="avatar-glasses-shine" />
          <path d="M38 31 L43 26" stroke={accent} strokeWidth="2" strokeLinecap="round" className="avatar-glasses-shine" />
          <path d="M24 41 Q32 45 40 40" fill="none" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (id === 'cat') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0B2138] via-[#0A182B] to-[#06101E]">
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full avatar-char-float pointer-events-none" aria-hidden="true">
          <g className="avatar-cat-ears" style={{ transformOrigin: '32px 24px' }}>
            <polygon points="15,27 19,12 28,22" fill="#132D49" stroke={accent} strokeWidth="2.2" strokeLinejoin="round" />
            <polygon points="49,27 45,12 36,22" fill="#132D49" stroke={accent} strokeWidth="2.2" strokeLinejoin="round" />
          </g>
          <circle cx="32" cy="35" r="17" fill="#132D49" stroke="#CBD5E1" strokeWidth="2.2" />
          <g className="avatar-char-blink" style={{ transformOrigin: '32px 33px' }}>
            <ellipse cx="25.5" cy="33" rx="2.7" ry="3.4" fill={accent} />
            <ellipse cx="38.5" cy="33" rx="2.7" ry="3.4" fill={accent} />
          </g>
          <polygon points="32,37 29.2,40 34.8,40" fill="#FB7185" />
          <path d="M26 42.5 Q32 46 38 42.5" fill="none" stroke="#E2E8F0" strokeWidth="2" strokeLinecap="round" />
          <path d="M12 36 L20 37 M12 40 L20 39.5 M52 36 L44 37 M52 40 L44 39.5" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (id === 'coin_buddy') {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0E243B] via-[#0B1B30] to-[#071321]">
        <div
          className="absolute inset-0 avatar-coin-shimmer pointer-events-none"
          style={{
            background: 'linear-gradient(90deg, transparent 0%, rgba(251,191,36,0.32) 50%, transparent 100%)',
            width: '55%',
          }}
        />
        <svg viewBox="0 0 64 64" width={size} height={size} className="w-full h-full avatar-coin-motion relative z-10 pointer-events-none" aria-hidden="true">
          <circle cx="32" cy="32" r="21" fill="#1C3047" stroke="#FBBF24" strokeWidth="3" />
          <circle cx="32" cy="32" r="16.2" fill="none" stroke={accent} strokeWidth="1.3" strokeOpacity="0.65" strokeDasharray="3 2" />
          <g className="avatar-char-blink" style={{ transformOrigin: '32px 28px' }}>
            <circle cx="25.5" cy="28" r="2.8" fill="#FDE68A" />
            <circle cx="38.5" cy="28" r="2.8" fill="#FDE68A" />
          </g>
          <path d="M25 36.5 Q32 42.5 39 36.5" fill="none" stroke="#FDE68A" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="19.5" cy="34" r="2.4" fill={accent} fillOpacity="0.55" />
          <circle cx="44.5" cy="34" r="2.4" fill={accent} fillOpacity="0.55" />
        </svg>
      </div>
    );
  }

  // 'wave' (existing default kept untouched)
  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0A253A] to-[#081220]">
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        className="w-full h-full avatar-wave-motion"
        aria-hidden="true"
      >
        <path
          d="M0 38 Q16 26 32 38 T64 38 L64 64 L0 64 Z"
          fill={accent}
          fillOpacity="0.28"
        />
        <path
          d="M0 44 Q16 34 32 44 T64 44 L64 64 L0 64 Z"
          fill="#CBD5E1"
          fillOpacity="0.22"
        />
        <circle cx="24" cy="23" r="5" fill={accent} />
        <circle cx="40" cy="21" r="3" fill="#CBD5E1" fillOpacity="0.85" />
      </svg>
    </div>
  );
};

export const AvatarDisplay: React.FC<AvatarDisplayProps> = ({
  avatarType = 'animated',
  avatarIcon = 'wallet',
  avatarAnimatedId = 'coin',
  avatarPhotoDataUrl,
  avatarColor = '#22D3EE',
  size = 40,
  className = '',
  roundedClass = 'rounded-2xl',
}) => {
  const dimensionStyle = { width: `${size}px`, height: `${size}px` };

  if (avatarType === 'photo' && avatarPhotoDataUrl) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden border border-cyan-400/35 bg-[#0F1A2E] ${roundedClass} ${className}`}
        style={dimensionStyle}
      >
        <img
          src={avatarPhotoDataUrl}
          alt="Profile avatar"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  if (avatarType === 'animated') {
    return (
      <div
        className={`relative shrink-0 overflow-hidden border border-cyan-400/40 bg-[#0F1A2E] ${roundedClass} ${className}`}
        style={dimensionStyle}
      >
        <AnimatedAvatarSVG id={avatarAnimatedId} size={size} accent={avatarColor || '#22D3EE'} />
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 flex items-center justify-center border border-cyan-400/30 ${roundedClass} ${className}`}
      style={{
        ...dimensionStyle,
        backgroundColor: `${avatarColor || '#22D3EE'}1F`,
        color: avatarColor || '#22D3EE',
      }}
    >
      <DynamicIcon name={avatarIcon || 'wallet'} size={Math.max(16, Math.round(size * 0.52))} />
    </div>
  );
};
