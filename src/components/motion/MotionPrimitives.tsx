import React, { useEffect, useRef, useState } from 'react';
import { motion, useInView, useSpring, useTransform } from 'motion/react';
import { cn } from '@/lib/utils';
import { EASE_PREMIUM, SPRING_SNAPPY } from '@/lib/animations';

/** Animated number odometer counter with tabular numerals */
export const OdometerCounter: React.FC<{
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
}> = ({ value, decimals = 0, suffix = '', prefix = '', className }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const spring = useSpring(0, { stiffness: 75, damping: 18, mass: 0.8 });
  const display = useTransform(spring, (latest) =>
    `${prefix}${decimals > 0 ? latest.toFixed(decimals) : Math.round(latest).toLocaleString()}${suffix}`
  );
  const [rendered, setRendered] = useState(
    `${prefix}${decimals > 0 ? (0).toFixed(decimals) : '0'}${suffix}`
  );

  useEffect(() => {
    if (inView) spring.set(value);
  }, [inView, value, spring]);

  useEffect(() => {
    return display.on('change', (v) => setRendered(v));
  }, [display]);

  return (
    <span ref={ref} className={cn('tabular-nums', className)}>
      {rendered}
    </span>
  );
};

/** Card with subtle cursor-following spotlight border & drag lift */
export const SpotlightCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}> = ({ children, className, onClick }) => {
  const [pos, setPos] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top, active: true });
  };

  return (
    <motion.div
      onMouseMove={handleMove}
      onMouseLeave={() => setPos((p) => ({ ...p, active: false }))}
      onClick={onClick}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.18, ease: EASE_PREMIUM }}
      className={cn(
        'relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white cp-card dark:border-slate-800 dark:bg-slate-900',
        onClick && 'cursor-pointer',
        className
      )}
    >
      <div
        className="pointer-events-none absolute -inset-px rounded-2xl transition-opacity duration-300"
        style={{
          opacity: pos.active ? 1 : 0,
          background: `radial-gradient(280px circle at ${pos.x}px ${pos.y}px, rgba(79, 70, 229, 0.12), transparent 65%)`,
        }}
        aria-hidden="true"
      />
      <div className="relative z-10">{children}</div>
    </motion.div>
  );
};

/** Scroll reveal wrapper */
export const ScrollReveal: React.FC<{
  children: React.ReactNode;
  delay?: number;
  className?: string;
}> = ({ children, delay = 0, className }) => (
  <motion.div
    initial={{ opacity: 0, y: 18 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.18 }}
    transition={{ duration: 0.42, delay, ease: EASE_PREMIUM }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Subtle magnetic CTA button for desktop (respects reduced motion) */
export const MagneticButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { strength?: number }
> = ({ children, className, strength = 0.22, ...props }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (e.clientX - (rect.left + rect.width / 2)) * strength;
    const y = (e.clientY - (rect.top + rect.height / 2)) * strength;
    setOffset({ x, y });
  };

  return (
    <motion.button
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={() => setOffset({ x: 0, y: 0 })}
      animate={{ x: offset.x, y: offset.y }}
      whileTap={{ scale: 0.97 }}
      transition={SPRING_SNAPPY}
      className={className}
      {...(props as any)}
    >
      {children}
    </motion.button>
  );
};

/** Sliding pill tab bar */
export const TabPillGroup: React.FC<{
  tabs: { id: string; label: string; count?: number }[];
  activeId: string;
  onChange: (id: string) => void;
  layoutId?: string;
  className?: string;
}> = ({ tabs, activeId, onChange, layoutId = 'active-tab-pill', className }) => (
  <div
    role="tablist"
    className={cn(
      'inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900',
      className
    )}
  >
    {tabs.map((tab) => {
      const isActive = tab.id === activeId;
      return (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={isActive}
          onClick={() => onChange(tab.id)}
          className={cn(
            'relative rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
            isActive
              ? 'text-indigo-700 dark:text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          )}
        >
          {isActive && (
            <motion.span
              layoutId={layoutId}
              transition={SPRING_SNAPPY}
              className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-indigo-600"
            />
          )}
          <span className="relative z-10 inline-flex items-center gap-1.5">
            {tab.label}
            {typeof tab.count === 'number' && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums',
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-white/20 dark:text-white'
                    : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                )}
              >
                {tab.count}
              </span>
            )}
          </span>
        </button>
      );
    })}
  </div>
);

/** Animated SVG Checkmark Draw for submission success */
export const CheckmarkDraw: React.FC<{ size?: number; className?: string }> = ({
  size = 64,
  className,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <motion.circle
      cx="32"
      cy="32"
      r="28"
      stroke="#10B981"
      strokeWidth="3.5"
      fill="#ECFDF5"
      initial={{ pathLength: 0, scale: 0.85 }}
      animate={{ pathLength: 1, scale: 1 }}
      transition={{ duration: 0.45, ease: EASE_PREMIUM }}
    />
    <motion.path
      d="M20 33L28.5 41.5L45 24"
      stroke="#059669"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
      initial={{ pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: 0.35, delay: 0.3, ease: EASE_PREMIUM }}
    />
  </svg>
);

/** Avatar Fan-Out for community confirmations */
export const AvatarFanOut: React.FC<{
  names: string[];
  extraCount?: number;
}> = ({ names, extraCount = 0 }) => {
  const colors = ['bg-indigo-600', 'bg-emerald-600', 'bg-sky-600', 'bg-violet-600', 'bg-amber-600'];
  const shown = names.slice(0, 4);
  return (
    <div className="group inline-flex items-center -space-x-2 hover:space-x-0.5 transition-all duration-200">
      {shown.map((n, i) => (
        <span
          key={i}
          title={n}
          className={cn(
            'inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white ring-2 ring-white transition-transform duration-200 group-hover:scale-105 dark:ring-slate-900',
            colors[i % colors.length]
          )}
        >
          {n
            .split(' ')
            .map((p) => p[0])
            .join('')
            .slice(0, 2)
            .toUpperCase()}
        </span>
      ))}
      {extraCount > 0 && (
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-700 ring-2 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-900 tabular-nums">
          +{extraCount}
        </span>
      )}
    </div>
  );
};

/** Skeleton block with shimmer */
export const SkeletonBox: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cn('rounded-lg skeleton-shimmer', className)} aria-hidden="true" />
);
