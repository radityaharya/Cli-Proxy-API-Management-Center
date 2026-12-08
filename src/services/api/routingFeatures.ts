/**
 * API clients for live routing decisions trace, model fallback chains, and webhook alerts.
 */

import { apiClient } from './client';
import { isRecord } from '@/utils/helpers';

export interface RoutingCandidateDecision {
  auth_id: string;
  label?: string;
  provider?: string;
  status: 'selected' | 'skipped';
  reason?: string;
  detail?: string;
  pace_score?: number;
  reset_at?: string;
}

export interface RoutingDecisionRecord {
  id: string;
  timestamp: string;
  requested_model: string;
  effective_model: string;
  fallback_from?: string;
  fallback_reason?: string;
  provider?: string;
  strategy?: string;
  selected_auth_id?: string;
  selected_label?: string;
  pace_score?: number;
  outcome: 'routed' | 'fallback_routed' | 'quota_reserve' | 'cooldown' | 'no_auth' | 'error' | string;
  error?: string;
  candidates?: RoutingCandidateDecision[];
}

export interface FallbackChainsConfig {
  enabled: boolean;
  onReserveOnly: boolean;
  chains: Record<string, string[]>;
}

export type AlertWebhookType = 'generic' | 'ntfy' | 'gotify' | 'discord' | 'telegram';

export interface AlertWebhookConfig {
  name: string;
  type: AlertWebhookType;
  url: string;
  token?: string;
  'chat-id'?: string;
  topic?: string;
  enabled: boolean;
}

export interface AlertDeliveryRecord {
  timestamp: string;
  event: string;
  webhook_name: string;
  webhook_type: string;
  title: string;
  message: string;
  success: boolean;
  status_code?: number;
  error?: string;
}

export interface AlertsConfigState {
  enabled: boolean;
  cooldownSeconds: number;
  events: string[];
  webhooks: AlertWebhookConfig[];
  history: AlertDeliveryRecord[];
}

export const ALERT_EVENT_OPTIONS = [
  { id: 'quota_reserve', label: 'Quota reserve hit', desc: 'Account stops routing at reserve floor' },
  { id: 'pool_recovered', label: 'Pool recovered', desc: 'Account cleared reserve after reset' },
  { id: 'projected_exhaustion', label: 'Projected exhaustion', desc: 'Burn-rate runway shorter than reset window' },
  { id: 'auth_error', label: 'Auth / 401 error', desc: 'Credential requires re-authentication' },
  { id: 'pool_exhausted', label: 'Pool exhausted', desc: '0 routable credentials left for a model' },
  { id: 'fallback_triggered', label: 'Model fallback', desc: 'Request fell back to a secondary model' },
  { id: 'proxy_down', label: 'Proxy unreachable', desc: 'Upstream proxy failed TCP health probe' },
] as const;

export const routingDecisionsApi = {
  async list(limit = 100, q = ''): Promise<RoutingDecisionRecord[]> {
    const params = new URLSearchParams();
    params.set('limit', String(limit));
    if (q.trim()) params.set('q', q.trim());
    const raw = await apiClient.get(`/routing/decisions?${params.toString()}`);
    if (isRecord(raw) && Array.isArray(raw.decisions)) {
      return raw.decisions as RoutingDecisionRecord[];
    }
    return [];
  },

  async clear(): Promise<void> {
    await apiClient.delete('/routing/decisions');
  },
};

export const fallbackChainsApi = {
  async get(): Promise<FallbackChainsConfig> {
    const raw = await apiClient.get('/routing/fallback-chains');
    if (!isRecord(raw)) {
      return { enabled: false, onReserveOnly: false, chains: {} };
    }
    const chains: Record<string, string[]> = {};
    if (isRecord(raw.chains)) {
      for (const [k, v] of Object.entries(raw.chains)) {
        if (Array.isArray(v)) {
          chains[k] = v.map((item) => String(item ?? '').trim()).filter(Boolean);
        }
      }
    }
    return {
      enabled: raw.enabled === true,
      onReserveOnly: raw['on-reserve-only'] === true || raw['on_reserve_only'] === true,
      chains,
    };
  },

  async update(cfg: FallbackChainsConfig): Promise<void> {
    await apiClient.put('/routing/fallback-chains', {
      enabled: cfg.enabled,
      'on-reserve-only': cfg.onReserveOnly,
      chains: cfg.chains,
    });
  },
};

export const alertsApi = {
  async get(): Promise<AlertsConfigState> {
    const raw = await apiClient.get('/alerts');
    if (!isRecord(raw)) {
      return { enabled: false, cooldownSeconds: 1800, events: [], webhooks: [], history: [] };
    }
    const cooldownRaw = raw['cooldown-seconds'] ?? raw['cooldown_seconds'];
    const cooldown =
      typeof cooldownRaw === 'number' && Number.isFinite(cooldownRaw) && cooldownRaw >= 0
        ? cooldownRaw
        : 1800;
    const events = Array.isArray(raw.events)
      ? raw.events.map((e) => String(e ?? '').trim()).filter(Boolean)
      : [];
    const webhooks = Array.isArray(raw.webhooks)
      ? (raw.webhooks as AlertWebhookConfig[])
      : [];
    const history = Array.isArray(raw.history)
      ? (raw.history as AlertDeliveryRecord[])
      : [];
    return {
      enabled: raw.enabled === true,
      cooldownSeconds: cooldown,
      events,
      webhooks,
      history,
    };
  },

  async update(cfg: Omit<AlertsConfigState, 'history'>): Promise<void> {
    await apiClient.put('/alerts', {
      enabled: cfg.enabled,
      'cooldown-seconds': cfg.cooldownSeconds,
      events: cfg.events,
      webhooks: cfg.webhooks,
    });
  },

  async sendTest(): Promise<{ results: AlertDeliveryRecord[]; sent: number }> {
    const raw = await apiClient.post('/alerts/test', {});
    if (isRecord(raw) && Array.isArray(raw.results)) {
      return {
        results: raw.results as AlertDeliveryRecord[],
        sent: typeof raw.sent === 'number' ? raw.sent : raw.results.length,
      };
    }
    return { results: [], sent: 0 };
  },
};
