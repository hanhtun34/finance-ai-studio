import React, { useId } from 'react';

interface NovaAvatarProps {
  size?: number;
  thinking?: boolean;
  className?: string;
}

/**
 * Lightweight inline SVG + CSS animated avatar exclusively for Nova AI.
 * Renders a pulsing cyan core with a soft orbiting ring and faster pulse while thinking.
 * Respects prefers-reduced-motion via CSS.
 */
export const NovaAvatar: React.FC<NovaAvatarProps> = ({
  size = 28,
  thinking = false,
  className = '',
}) => {
  const gradId = useId();
  return (
    <span
      className={`nova-ai-avatar relative inline-flex items-center justify-center shrink-0 select-none pointer-events-none ${
        thinking ? 'nova-ai-thinking' : ''
      } ${className}`}
      style={{ width: `${size}px`, height: `${size}px` }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        className="w-full h-full overflow-visible"
      >
        <defs>
          <radialGradient id={gradId} cx="40%" cy="38%" r="60%">
            <stop offset="0%" stopColor="#E0F7FF" />
            <stop offset="48%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#0E7490" />
          </radialGradient>
        </defs>

        {/* Outer halo ring */}
        <circle
          cx="32"
          cy="32"
          r="26"
          fill="#22D3EE"
          fillOpacity="0.12"
          className="nova-ai-halo"
          style={{ transformOrigin: '32px 32px' }}
        />

        {/* Soft tilted orbiting ring + dot */}
        <g className="nova-ai-orbit" style={{ transformOrigin: '32px 32px' }}>
          <ellipse
            cx="32"
            cy="32"
            rx="27"
            ry="11"
            transform="rotate(-24 32 32)"
            fill="none"
            stroke="#67E8F9"
            strokeWidth="2.2"
            strokeOpacity="0.7"
          />
          <circle cx="55" cy="22" r="3.6" fill="#E0F2FE" />
        </g>

        {/* Pulsing cyan AI core */}
        <g className="nova-ai-core" style={{ transformOrigin: '32px 32px' }}>
          <circle cx="32" cy="32" r="15.5" fill={`url(#${gradId})`} />
          <circle cx="32" cy="32" r="15.5" fill="none" stroke="#CFFAFE" strokeWidth="1.2" strokeOpacity="0.65" />
          {/* Inner 4-point spark */}
          <path
            d="M32 23 L34.3 29.7 L41 32 L34.3 34.3 L32 41 L29.7 34.3 L23 32 L29.7 29.7 Z"
            fill="#FFFFFF"
            fillOpacity="0.92"
          />
        </g>
      </svg>
    </span>
  );
};
