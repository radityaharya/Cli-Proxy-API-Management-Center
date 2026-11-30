import { DAY_MS, HOUR_MS } from '@/utils/time/durations';

export type QuotaPacing = {
  timeLeftPercent: number;
  status: 'ahead' | 'on' | 'behind';
  budget: number;
  unit: 'day' | 'hour' | 'until_reset';
};

// Two percentage points absorb rounding and minute-by-minute jitter around the marker.
const PACE_TOLERANCE = 2;

export function getQuotaPacing(
  remaining: number | null,
  resetAt: number | null | undefined,
  windowHours: number | null | undefined,
  now: number
): QuotaPacing | null {
  if (
    remaining == null ||
    resetAt == null ||
    windowHours == null ||
    ![remaining, resetAt, windowHours, now].every(Number.isFinite)
  ) {
    return null;
  }

  const timeLeft = resetAt - now;
  const duration = windowHours * HOUR_MS;
  if (
    !Number.isFinite(duration) ||
    timeLeft <= 0 ||
    timeLeft > duration ||
    remaining < 0 ||
    remaining > 100
  ) {
    return null;
  }

  const timeLeftPercent = (timeLeft / duration) * 100;
  const difference = timeLeftPercent - remaining;
  const status =
    difference > PACE_TOLERANCE ? 'ahead' : difference < -PACE_TOLERANCE ? 'behind' : 'on';
  const unit = timeLeft >= DAY_MS ? 'day' : timeLeft >= HOUR_MS ? 'hour' : 'until_reset';
  const budget =
    unit === 'until_reset'
      ? remaining
      : (remaining * (unit === 'day' ? DAY_MS : HOUR_MS)) / timeLeft;

  return { timeLeftPercent, status, budget, unit };
}
