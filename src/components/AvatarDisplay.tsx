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
          className="relative z-10"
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

  // 'wave'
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
