import React from 'react';
import { MATERIAL_SYMBOL_FILLED_PATHS, MATERIAL_SYMBOL_PATHS } from './materialSymbolPaths';

export const MSym: React.FC<{
  name: string;
  size?: number;
  filled?: boolean;
  className?: string;
}> = ({ name, size = 20, filled = false, className = '' }) => {
  const path =
    (filled ? MATERIAL_SYMBOL_FILLED_PATHS[name] : null) ||
    MATERIAL_SYMBOL_PATHS[name] ||
    MATERIAL_SYMBOL_PATHS.account_balance_wallet;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 -960 960 960"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 inline-block select-none ${className}`}
    >
      <path d={path} />
    </svg>
  );
};
