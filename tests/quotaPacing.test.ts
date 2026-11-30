import { describe, expect, test } from 'bun:test';
import { getQuotaPacing } from '@/features/quota/pacing';
import { HOUR_MS, MINUTE_MS } from '@/utils/time/durations';

const now = Date.UTC(2026, 10, 30);
const inHours = (hours: number) => now + hours * HOUR_MS;

describe('quota pacing', () => {
  test('reports consumption ahead of an even pace and recommends a daily budget', () => {
    const pace = getQuotaPacing(91, inHours(163), 168, now);
    expect(pace?.status).toBe('ahead');
    expect(pace?.timeLeftPercent).toBeCloseTo(97, 0);
    expect(pace?.budget).toBeCloseTo(13.4, 1);
    expect(pace?.unit).toBe('day');
  });

  test('uses the same remaining scale for session markers and hourly budgets', () => {
    expect(getQuotaPacing(44, inHours(2), 5, now)).toEqual({
      timeLeftPercent: 40,
      status: 'behind',
      budget: 22,
      unit: 'hour',
    });
    expect(getQuotaPacing(41, inHours(2), 5, now)?.status).toBe('on');
  });

  test('shows the total budget near reset, including an exhausted quota', () => {
    expect(getQuotaPacing(0, now + 12 * MINUTE_MS, 5, now)).toEqual({
      timeLeftPercent: 4,
      status: 'ahead',
      budget: 0,
      unit: 'until_reset',
    });
  });

  test('requires a valid current window and a real remaining value', () => {
    for (const [remaining, reset, duration] of [
      [null, inHours(2), 5],
      [NaN, inHours(2), 5],
      [101, inHours(2), 5],
      [20, undefined, 5],
      [20, now, 5],
      [20, inHours(6), 5],
      [20, inHours(2), null],
      [20, inHours(2), 0],
    ] as const) {
      expect(getQuotaPacing(remaining, reset, duration, now)).toBeNull();
    }
  });
});
