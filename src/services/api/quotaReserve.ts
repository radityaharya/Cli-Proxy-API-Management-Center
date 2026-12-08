/**
 * Global and per-account quota reserve floor API and helpers.
 */

import { apiClient } from './client';
import { isRecord } from '@/utils/helpers';
import type { AuthFileItem } from '@/types/authFile';

export interface QuotaReserveSchedule {
  name?: string;
  days?: string[];
  'start-hour': number;
  'end-hour': number;
  timezone?: string;
  'session-min-remaining-percent': number;
  'weekly-min-remaining-percent': number;
}

export interface QuotaReserveConfig {
  enabled: boolean;
  sessionMinRemainingPercent: number;
  weeklyMinRemainingPercent: number;
  autoRelaxBeforeResetMinutes?: number;
  schedules?: QuotaReserveSchedule[];
}

export const DEFAULT_QUOTA_RESERVE_CONFIG: QuotaReserveConfig = {
  enabled: false,
  sessionMinRemainingPercent: 10,
  weeklyMinRemainingPercent: 5,
};

export function clampReservePercent(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (num > 99) return 99;
  return Math.round(num * 100) / 100;
}

export function readQuotaReserveConfig(raw: unknown): QuotaReserveConfig {
  const source = isRecord(raw)
    ? isRecord(raw.routing) && isRecord(raw.routing['quota-reserve'])
      ? raw.routing['quota-reserve']
      : isRecord(raw['quota-reserve'])
        ? raw['quota-reserve']
        : raw
    : null;
  if (!source) {
    return { ...DEFAULT_QUOTA_RESERVE_CONFIG };
  }
  const hasEnabled = typeof source.enabled === 'boolean';
  const sessionRaw =
    source['session-min-remaining-percent'] ?? source['session_min_remaining_percent'];
  const weeklyRaw =
    source['weekly-min-remaining-percent'] ?? source['weekly_min_remaining_percent'];
  const relaxRaw =
    source['auto-relax-before-reset-minutes'] ?? source['auto_relax_before_reset_minutes'];
  const result: QuotaReserveConfig = {
    enabled: hasEnabled ? (source.enabled as boolean) : false,
    sessionMinRemainingPercent:
      sessionRaw !== undefined && sessionRaw !== null
        ? clampReservePercent(sessionRaw)
        : DEFAULT_QUOTA_RESERVE_CONFIG.sessionMinRemainingPercent,
    weeklyMinRemainingPercent:
      weeklyRaw !== undefined && weeklyRaw !== null
        ? clampReservePercent(weeklyRaw)
        : DEFAULT_QUOTA_RESERVE_CONFIG.weeklyMinRemainingPercent,
  };
  if (relaxRaw !== undefined && relaxRaw !== null) {
    const parsedRelax = Number(relaxRaw);
    result.autoRelaxBeforeResetMinutes =
      Number.isFinite(parsedRelax) && parsedRelax > 0 ? Math.min(360, Math.round(parsedRelax)) : 0;
  }
  if (Array.isArray(source.schedules)) {
    result.schedules = source.schedules as QuotaReserveSchedule[];
  }
  return result;
}

export const quotaReserveApi = {
  async get(): Promise<QuotaReserveConfig> {
    try {
      const raw = await apiClient.get('/config/routing/quota-reserve');
      return readQuotaReserveConfig(raw);
    } catch (err: unknown) {
      const status =
        isRecord(err) && typeof err.status === 'number'
          ? err.status
          : isRecord(err) && isRecord(err.response) && typeof err.response.status === 'number'
            ? err.response.status
            : null;
      if (status === 404) {
        return { ...DEFAULT_QUOTA_RESERVE_CONFIG };
      }
      throw err;
    }
  },

  async update(config: QuotaReserveConfig): Promise<void> {
    const payload: Record<string, unknown> = {
      enabled: Boolean(config.enabled),
      'session-min-remaining-percent': clampReservePercent(config.sessionMinRemainingPercent),
      'weekly-min-remaining-percent': clampReservePercent(config.weeklyMinRemainingPercent),
    };
    if (typeof config.autoRelaxBeforeResetMinutes === 'number') {
      payload['auto-relax-before-reset-minutes'] = Math.max(
        0,
        Math.min(360, Math.round(config.autoRelaxBeforeResetMinutes))
      );
    }
    if (Array.isArray(config.schedules)) {
      payload.schedules = config.schedules;
    }
    await apiClient.put('/config/routing/quota-reserve', payload);
  },
};

export interface ResolvedAccountReserve {
  sessionFloor: number;
  weeklyFloor: number;
  sessionOverride: number | null;
  weeklyOverride: number | null;
  bypassed: boolean;
  blocked: boolean;
  blockWindow?: string;
  blockMessage?: string;
}

const RESERVE_SUPPORTED_PROVIDERS = new Set(['claude', 'codex', 'devin', 'antigravity']);

export function supportsQuotaReserve(provider?: string | null): boolean {
  if (!provider) return false;
  return RESERVE_SUPPORTED_PROVIDERS.has(provider.trim().toLowerCase());
}

export function resolveAccountReserve(
  file: AuthFileItem,
  globalConfig?: QuotaReserveConfig | null
): ResolvedAccountReserve {
  const server = file.quotaReserve;
  const bypassed =
    file.quotaReserveOverride === true ||
    file['quota_reserve_override'] === true ||
    server?.bypassed === true;

  const sessionOverride =
    typeof file.quotaReserve5hPercent === 'number'
      ? file.quotaReserve5hPercent
      : typeof server?.sessionOverride === 'number'
        ? server.sessionOverride
        : null;
  const weeklyOverride =
    typeof file.quotaReserveWeeklyPercent === 'number'
      ? file.quotaReserveWeeklyPercent
      : typeof server?.weeklyOverride === 'number'
        ? server.weeklyOverride
        : null;

  const globalSession = globalConfig?.enabled ? globalConfig.sessionMinRemainingPercent : 0;
  const globalWeekly = globalConfig?.enabled ? globalConfig.weeklyMinRemainingPercent : 0;

  const sessionFloor = bypassed
    ? 0
    : sessionOverride !== null
      ? clampReservePercent(sessionOverride)
      : globalConfig
        ? globalSession
        : clampReservePercent(server?.sessionMinRemainingPercent ?? 0);

  const weeklyFloor = bypassed
    ? 0
    : weeklyOverride !== null
      ? clampReservePercent(weeklyOverride)
      : globalConfig
        ? globalWeekly
        : clampReservePercent(server?.weeklyMinRemainingPercent ?? 0);

  return {
    sessionFloor,
    weeklyFloor,
    sessionOverride,
    weeklyOverride,
    bypassed,
    blocked: !bypassed && server?.block?.blocked === true,
    blockWindow: server?.block?.window,
    blockMessage: server?.block?.message,
  };
}
