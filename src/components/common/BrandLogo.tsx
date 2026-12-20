import React from 'react';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  variant?: 'default' | 'light' | 'compact';
  className?: string;
}

/**
 * Custom CivicPulse Heart + City Skyline + ECG Pulse Logo
 * inspired by the supplied design reference.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ variant = 'default', className }) => {
  const isLight = variant === 'light';
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <svg
        width="34"
        height="34"
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="cp-heart-grad" x1="4" y1="6" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop stopColor={isLight ? '#FFFFFF' : '#4F46E5'} />
            <stop offset="1" stopColor={isLight ? '#C7D2FE' : '#1E3A8A'} />
          </linearGradient>
        </defs>
        {/* Heart silhouette */}
        <path
          d="M20 35.5C20 35.5 4.5 26 4.5 14.5C4.5 9.25 8.5 5.5 13.25 5.5C16.2 5.5 18.75 7.1 20 9.4C21.25 7.1 23.8 5.5 26.75 5.5C31.5 5.5 35.5 9.25 35.5 14.5C35.5 26 20 35.5 20 35.5Z"
          fill="url(#cp-heart-grad)"
        />
        {/* Subtle city skyline bars */}
        <g fill={isLight ? '#1E3A8A' : '#FFFFFF'} fillOpacity={isLight ? '0.28' : '0.28'}>
          <rect x="11.5" y="16" width="3" height="9" rx="0.5" />
          <rect x="15.5" y="12.5" width="3.5" height="12.5" rx="0.5" />
          <rect x="20" y="14.5" width="3.5" height="10.5" rx="0.5" />
          <rect x="24.5" y="17.5" width="3" height="7.5" rx="0.5" />
        </g>
        {/* Pulse ECG line */}
        <path
          d="M7.5 21H13L15.5 15L18.8 25L22 17.5L24.5 21H32.5"
          stroke={isLight ? '#0F2547' : '#FFFFFF'}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {variant !== 'compact' && (
        <span
          className={cn(
            'text-[19px] font-bold tracking-tight',
            isLight ? 'text-white' : 'text-slate-900 dark:text-white'
          )}
        >
          Civic<span className={isLight ? 'text-indigo-200' : 'text-indigo-600 dark:text-indigo-400'}>Pulse</span>
        </span>
      )}
    </span>
  );
};
