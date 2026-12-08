/**
 * API clients for Analytics, Burn-Rate Forecasts, Server Quota Poller, Active Sessions,
 * Routing Simulator, Smoke Test, Virtual Models, Scoped Client Keys, Proxy Watchdog,
 * Prometheus Metrics, and Config Revision History.
 */

import { apiClient } from './client';
import { isRecord } from '@/utils/helpers';
import type { RoutingCandidateDecision } from './routingFeatures';

export interface AnalyticsSummary {
  requests: number;
  errors: number;
  success_rate_pct: number;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  total_tokens: number;
  cache_hit_ratio_pct: number;
  ttft_p50_ms: number;
  ttft_p95_ms: number;
  avg_latency_ms: number;
  estimated_usd_saved: number;
}

export interface AnalyticsBucketPoint {
  bucket: string;
  requests: number;
  errors: number;
  total_tokens: number;
  cache_read_tokens: number;
  cache_hit_ratio_pct: number;
  ttft_p50_ms: number;
  estimated_usd: number;
}

export interface AnalyticsGroupRow {
  key: string;
  requests: number;
  errors: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  total_tokens: number;
  cache_hit_ratio_pct: number;
  ttft_p50_ms: number;
  estimated_usd: number;
}

export interface UsageEventRecord {
  timestamp: string;
  provider: string;
  model: string;
  auth_id: string;
  failed: boolean;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  total_tokens: number;
  ttft_ms: number;
  latency_ms: number;
  estimated_usd: number;
}

export interface AnalyticsResponse {
  window: '24h' | '7d' | '30d' | string;
  storage_backend: string;
  postgres_enabled: boolean;
  summary: AnalyticsSummary;
  time_series: AnalyticsBucketPoint[];
  by_model: AnalyticsGroupRow[];
  by_provider: AnalyticsGroupRow[];
  by_account: AnalyticsGroupRow[];
  recent_requests: UsageEventRecord[];
}

export interface BurnRateForecast {
  auth_id: string;
  window: string;
  current_remaining_percent: number;
  floor_percent: number;
  velocity_pct_per_hour: number;
  eta_to_reserve_seconds?: number;
  eta_to_zero_seconds?: number;
  reset_at?: string;
  survives_to_reset: boolean;
}

export interface ActiveSessionRecord {
  session_id: string;
  auth_id: string;
  auth_label?: string;
  provider: string;
  expires_at: string;
  ttl_remaining_seconds: number;
  cross_account: boolean;
  alias_count: number;
}

export interface RoutingSimulationResult {
  requested_model: string;
  effective_model: string;
  virtual_model_rule?: string;
  strategy: string;
  session_bound_auth?: string;
  would_select_auth_id?: string;
  would_select_label?: string;
  would_fallback_to?: string;
  outcome: string;
  candidates: RoutingCandidateDecision[];
}

export interface SmokeTestResult {
  ok: boolean;
  status_code?: number;
  latency_ms: number;
  requested_model?: string;
  effective_model?: string;
  fallback_from?: string;
  fallback_model?: string;
  snippet?: string;
  error?: string;
}

export interface VirtualModelTarget {
  model: string;
  provider?: string;
  weight?: number;
}

export interface VirtualModelRule {
  name?: string;
  'min-input-tokens'?: number;
  'require-stream'?: boolean;
  'require-thinking'?: boolean;
  'client-key-name'?: string;
  'target-model': string;
}

export interface VirtualModelConfig {
  id: string;
  strategy?: 'pace-aware' | 'round-robin' | 'priority' | string;
  targets: VirtualModelTarget[];
  rules?: VirtualModelRule[];
}

export interface ScopedClientKey {
  id?: string;
  name: string;
  key: string;
  disabled?: boolean;
  'expires-at'?: string;
  'allowed-models'?: string[];
  'denied-models'?: string[];
  'allowed-providers'?: string[];
  'rpm-limit'?: number;
  'tpm-limit'?: number;
  'daily-token-budget'?: number;
  'weekly-token-budget'?: number;
  daily_tokens_used?: number;
  weekly_tokens_used?: number;
}

export interface ProxyHealthStatus {
  proxy_label: string;
  healthy: boolean;
  latency_ms: number;
  last_checked: string;
  error?: string;
}

export interface ConfigRevisionRecord {
  id: string;
  timestamp: string;
  actor: string;
  hash: string;
  size_bytes: number;
  yaml?: string;
}

export const analyticsApi = {
  async get(window: '24h' | '7d' | '30d' = '7d'): Promise<AnalyticsResponse> {
    const raw = await apiClient.get(`/observability/analytics?window=${window}`);
    return raw as AnalyticsResponse;
  },
};

export const burnRateApi = {
  async get(): Promise<{
    forecasts: BurnRateForecast[];
    last_poll_at?: string;
    last_poll_ok?: number;
    last_poll_err?: number;
  }> {
    const raw = await apiClient.get('/observability/burn-rate');
    if (!isRecord(raw)) return { forecasts: [] };
    return {
      forecasts: Array.isArray(raw.forecasts) ? (raw.forecasts as BurnRateForecast[]) : [],
      last_poll_at: typeof raw.last_poll_at === 'string' ? raw.last_poll_at : undefined,
      last_poll_ok: typeof raw.last_poll_ok === 'number' ? raw.last_poll_ok : undefined,
      last_poll_err: typeof raw.last_poll_err === 'number' ? raw.last_poll_err : undefined,
    };
  },

  async pollAllNow(): Promise<{ polled_ok: number; polled_error: number; polled_at?: string }> {
    const raw = await apiClient.post('/quota/poll', {});
    if (!isRecord(raw)) return { polled_ok: 0, polled_error: 0 };
    return {
      polled_ok: typeof raw.polled_ok === 'number' ? raw.polled_ok : 0,
      polled_error: typeof raw.polled_error === 'number' ? raw.polled_error : 0,
      polled_at: typeof raw.polled_at === 'string' ? raw.polled_at : undefined,
    };
  },
};

export const sessionAffinityApi = {
  async list(): Promise<ActiveSessionRecord[]> {
    const raw = await apiClient.get('/routing/session-affinity');
    if (isRecord(raw) && Array.isArray(raw.sessions)) {
      return raw.sessions as ActiveSessionRecord[];
    }
    return [];
  },

  async evictSession(sessionId: string): Promise<void> {
    await apiClient.delete(`/routing/session-affinity?session_id=${encodeURIComponent(sessionId)}`);
  },

  async evictAuth(name: string): Promise<void> {
    await apiClient.delete(`/routing/session-affinity?name=${encodeURIComponent(name)}`);
  },
};

export const simulatorApi = {
  async simulate(model: string, sessionId = ''): Promise<RoutingSimulationResult> {
    const raw = await apiClient.post('/routing/simulate', {
      model,
      session_id: sessionId || undefined,
    });
    return raw as RoutingSimulationResult;
  },

  async smokeTest(model: string, prompt = ''): Promise<SmokeTestResult> {
    const raw = await apiClient.post('/requests/smoke-test', {
      model,
      prompt: prompt || undefined,
    });
    return raw as SmokeTestResult;
  },
};

export const virtualModelsApi = {
  async get(): Promise<VirtualModelConfig[]> {
    const raw = await apiClient.get('/routing/virtual-models');
    if (isRecord(raw) && Array.isArray(raw.virtual_models)) {
      return raw.virtual_models as VirtualModelConfig[];
    }
    return [];
  },

  async update(virtualModels: VirtualModelConfig[]): Promise<void> {
    await apiClient.put('/routing/virtual-models', { virtual_models: virtualModels });
  },
};

export const clientKeysApi = {
  async get(): Promise<ScopedClientKey[]> {
    const raw = await apiClient.get('/access/client-keys');
    if (isRecord(raw) && Array.isArray(raw.client_keys)) {
      return raw.client_keys as ScopedClientKey[];
    }
    return [];
  },

  async update(clientKeys: ScopedClientKey[]): Promise<void> {
    await apiClient.put('/access/client-keys', { client_keys: clientKeys });
  },
};

export const proxyWatchdogApi = {
  async get(): Promise<ProxyHealthStatus[]> {
    const raw = await apiClient.get('/observability/proxies');
    if (isRecord(raw) && Array.isArray(raw.proxies)) {
      return raw.proxies as ProxyHealthStatus[];
    }
    return [];
  },

  async checkNow(): Promise<ProxyHealthStatus[]> {
    const raw = await apiClient.post('/observability/proxies/check', {});
    if (isRecord(raw) && Array.isArray(raw.proxies)) {
      return raw.proxies as ProxyHealthStatus[];
    }
    return [];
  },
};

export const configHistoryApi = {
  async list(includeYaml = false): Promise<ConfigRevisionRecord[]> {
    const raw = await apiClient.get(`/config-history?include_yaml=${includeYaml ? 'true' : 'false'}`);
    if (isRecord(raw) && Array.isArray(raw.revisions)) {
      return raw.revisions as ConfigRevisionRecord[];
    }
    return [];
  },

  async rollback(revisionId: string): Promise<void> {
    await apiClient.post('/config-rollback', { revision_id: revisionId });
  },
};
