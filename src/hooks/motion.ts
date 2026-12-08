import { useRef } from 'react';

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Instant no-op ref: content renders immediately without scroll-reveal lag. */
export function useRevealOnScroll<T extends HTMLElement>(_delaySeconds = 0) {
  return useRef<T | null>(null);
}

/** Instant no-op ref: child elements render immediately without staggered cascade delays. */
export function useRevealGroup<T extends HTMLElement>(_baseDelaySeconds = 0) {
  return useRef<T | null>(null);
}

/** Returns the target value immediately without artificial slot-machine counting. */
export function useCountUp(target: number, _enabled = true): number {
  return target;
}
