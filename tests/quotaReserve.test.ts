import { describe, expect, test } from 'bun:test';
import {
  readQuotaReserveConfig,
  resolveAccountReserve,
  supportsQuotaReserve,
} from '@/services/api/quotaReserve';
import type { AuthFileItem } from '@/types/authFile';

describe('quota reserve helpers', () => {
  test('reads global quota reserve config from nested or direct payloads', () => {
    expect(
      readQuotaReserveConfig({
        routing: {
          'quota-reserve': {
            enabled: true,
            'session-min-remaining-percent': 12,
            'weekly-min-remaining-percent': 5,
          },
        },
      })
    ).toEqual({
      enabled: true,
      sessionMinRemainingPercent: 12,
      weeklyMinRemainingPercent: 5,
    });

    expect(readQuotaReserveConfig({})).toEqual({
      enabled: false,
      sessionMinRemainingPercent: 10,
      weeklyMinRemainingPercent: 5,
    });
  });

  test('resolves global inheritance, per-account overrides, and bypass toggle', () => {
    const globalCfg = {
      enabled: true,
      sessionMinRemainingPercent: 10,
      weeklyMinRemainingPercent: 5,
    };

    const baseFile: AuthFileItem = { name: 'claude-1.json', provider: 'claude' };
    expect(resolveAccountReserve(baseFile, globalCfg)).toMatchObject({
      sessionFloor: 10,
      weeklyFloor: 5,
      sessionOverride: null,
      weeklyOverride: null,
      bypassed: false,
      blocked: false,
    });

    const customFile: AuthFileItem = {
      name: 'claude-2.json',
      provider: 'claude',
      quotaReserve5hPercent: 20,
      quotaReserveWeeklyPercent: 0,
    };
    expect(resolveAccountReserve(customFile, globalCfg)).toMatchObject({
      sessionFloor: 20,
      weeklyFloor: 0,
      sessionOverride: 20,
      weeklyOverride: 0,
      bypassed: false,
    });

    const bypassedFile: AuthFileItem = {
      name: 'claude-3.json',
      provider: 'claude',
      quotaReserve5hPercent: 20,
      quotaReserveOverride: true,
      quotaReserve: {
        sessionMinRemainingPercent: 0,
        weeklyMinRemainingPercent: 0,
        sessionOverride: 20,
        weeklyOverride: null,
        bypassed: true,
        block: null,
      },
    };
    expect(resolveAccountReserve(bypassedFile, globalCfg)).toMatchObject({
      sessionFloor: 0,
      weeklyFloor: 0,
      sessionOverride: 20,
      bypassed: true,
      blocked: false,
    });
  });

  test('identifies providers supporting quota reserve', () => {
    expect(supportsQuotaReserve('claude')).toBe(true);
    expect(supportsQuotaReserve('codex')).toBe(true);
    expect(supportsQuotaReserve('devin')).toBe(true);
    expect(supportsQuotaReserve('antigravity')).toBe(true);
    expect(supportsQuotaReserve('kimi')).toBe(false);
  });
});
