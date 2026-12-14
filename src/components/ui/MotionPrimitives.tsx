import React, { useEffect, useRef, useState } from 'react';
import { LazyMotion, domAnimation, m, MotionConfig, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';

/**
 * Global lightweight Framer Motion provider using domAnimation (~15kb gzipped)
 * and honoring OS prefers-reduced-motion automatically.
 */
export const MotionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <MotionConfig reducedMotion="user" transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}>
    <LazyMotion features={domAnimation}>
      {children}
    </LazyMotion>
  </MotionConfig>
);

export const smoothEase = [0.22, 1, 0.36, 1] as const;

/**
 * Restrained fintech number count-up with tabular-nums formatting.
 * - Counts smoothly from 0 on first mount (650ms ease-out cubic)
 * - Counts smoothly from previous value on live updates (never flickers back to 0)
 * - Instantly shows final value under prefers-reduced-motion
 */
export const FintechCountUp: React.FC<{
  value: number;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  className?: string;
}> = ({ value, prefix = '', suffix = '', durationMs = 680, className }) => {
  const safeTarget = Number.isFinite(Number(value)) ? Number(value) : 0;
  const prevRef = useRef<number | null>(null);
  const [display, setDisplay] = useState<number>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return safeTarget;
    }
    return safeTarget === 0 ? 0 : Math.round(safeTarget * 0.35);
  });

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplay(safeTarget);
      prevRef.current = safeTarget;
      return;
    }

    const startVal = prevRef.current === null ? (safeTarget === 0 ? 0 : Math.round(safeTarget * 0.2)) : prevRef.current;
    prevRef.current = safeTarget;

    if (startVal === safeTarget) {
      setDisplay(safeTarget);
      return;
    }

    let rafId = 0;
    let startTs: number | null = null;
    const delta = safeTarget - startVal;
    const hasDecimals = Math.abs(safeTarget % 1) > 0.001;

    const tick = (ts: number) => {
      if (startTs === null) startTs = ts;
      const t = Math.min(1, (ts - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + delta * eased;
      setDisplay(hasDecimals ? Math.round(next * 100) / 100 : Math.round(next));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(safeTarget);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [safeTarget, durationMs]);

  return (
    <span className={cn('tabular-nums', className)}>
      {prefix}
      {display.toLocaleString('en-IN')}
      {suffix}
    </span>
  );
};

interface RevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}

/**
 * GPU-accelerated entrance reveal for sections & cards.
 */
export const RevealSection: React.FC<RevealProps> = ({
  children,
  className,
  delay = 0,
  y = 10,
}) => (
  <m.div
    initial={{ opacity: 0, y }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.32, delay, ease: smoothEase }}
    className={className}
  >
    {children}
  </m.div>
);

/**
 * Clean GPU-only page / route transition wrapper.
 */
export const PageTransition: React.FC<{
  routeKey: string;
  children: React.ReactNode;
  className?: string;
}> = ({ routeKey, children, className }) => (
  <m.div
    key={routeKey}
    initial={{ opacity: 0, y: 6 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.22, ease: smoothEase }}
    className={className}
  >
    {children}
  </m.div>
);

/**
 * Subtle staggered row/card item with capped delay so long lists stay snappy.
 */
export const StaggerItem: React.FC<{
  index: number;
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  hoverLift?: boolean;
  maxStaggerIndex?: number;
}> = ({ index, children, className, onClick, hoverLift = false, maxStaggerIndex = 7 }) => (
  <m.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{
      duration: 0.28,
      delay: Math.min(index, maxStaggerIndex) * 0.035,
      ease: smoothEase,
    }}
    whileHover={hoverLift ? { y: -3, transition: { duration: 0.18, ease: 'easeOut' } } : undefined}
    whileTap={onClick ? { scale: 0.99 } : undefined}
    onClick={onClick}
    className={className}
  >
    {children}
  </m.div>
);

interface InteractiveCardProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

/**
 * Fintech-grade tactile interactive wallet card with subtle entrance, hover lift,
 * press feedback, and specular top-edge sheen.
 */
export const FintechInteractiveCard: React.FC<InteractiveCardProps> = ({
  children,
  className,
  delay = 0,
  onClick,
  type = 'button',
  ...rest
}) => (
  <m.button
    type={type}
    onClick={onClick}
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.34, delay, ease: smoothEase }}
    whileHover={{ y: -3, transition: { duration: 0.18, ease: 'easeOut' } }}
    whileTap={{ scale: 0.985 }}
    className={cn(
      'relative overflow-hidden group text-left cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-magizh-600',
      className
    )}
    {...(rest as any)}
  >
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/14 via-transparent to-black/10 opacity-75 group-hover:opacity-100 transition-opacity duration-300"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-10 -right-10 w-24 h-24 rounded-full bg-white/10 blur-2xl group-hover:scale-125 transition-transform duration-500"
    />
    <div className="relative z-10">{children}</div>
  </m.button>
);

export { m, AnimatePresence };
