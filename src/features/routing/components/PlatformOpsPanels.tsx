import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import {
  analyticsApi,
  clientKeysApi,
  configHistoryApi,
  proxyWatchdogApi,
  sessionAffinityApi,
  simulatorApi,
  virtualModelsApi,
  type ActiveSessionRecord,
  type AnalyticsGroupRow,
  type AnalyticsResponse,
  type ConfigRevisionRecord,
  type ProxyHealthStatus,
  type RoutingSimulationResult,
  type ScopedClientKey,
  type SmokeTestResult,
  type VirtualModelConfig,
} from '@/services/api';
import { apiClient } from '@/services/api/client';
import { useAuthStore, useNotificationStore } from '@/stores';
import { getErrorMessage } from '@/utils/helpers';
import styles from './RoutingOpsPanels.module.scss';

function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}

function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return '$0.00';
  if (value >= 100) return `$${value.toFixed(0)}`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  return `$${value.toFixed(4)}`;
}

function formatDurationSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function formatShortTimestamp(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function parseCsvList(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function generateClientApiKey(): string {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `sk-cpa-${hex}`;
}

/* --------------------------------------------------------------------------
 * 1. Persistent Usage Telemetry, Prompt-Cache Efficiency & API-Equivalent ROI
 * ------------------------------------------------------------------------ */

type AnalyticsViewTab = 'model' | 'provider' | 'account' | 'recent';

export function AnalyticsPanel() {
  const showNotification = useNotificationStore((s) => s.showNotification);
  const [windowRange, setWindowRange] = useState<'24h' | '7d' | '30d'>('7d');
  const [viewTab, setViewTab] = useState<AnalyticsViewTab>('model');
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await analyticsApi.get(windowRange);
      setData(res);
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showNotification, windowRange]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = data?.summary;
  const rows: AnalyticsGroupRow[] =
    viewTab === 'model'
      ? (data?.by_model ?? [])
      : viewTab === 'provider'
        ? (data?.by_provider ?? [])
        : (data?.by_account ?? []);

  return (
    <section className={styles.panel}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <div className={styles.segGroup} role="group" aria-label="Analytics time range">
            {(['24h', '7d', '30d'] as const).map((w) => (
              <button
                key={w}
                type="button"
                className={`${styles.segBtn} ${windowRange === w ? styles.segBtnActive : ''}`}
                onClick={() => setWindowRange(w)}
              >
                {w}
              </button>
            ))}
          </div>
          {data?.storage_backend && (
            <span className={`${styles.badge} ${styles.badgeNeutral}`}>
              {data.storage_backend}
              {data.postgres_enabled ? ' + postgres' : ''}
            </span>
          )}
        </div>
        <div className={styles.toolbarRight}>
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            {loading ? 'Loading...' : 'Refresh'}
          </Button>
        </div>
      </div>

      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Requests</span>
          <span className={styles.kpiValue}>{formatCompactNumber(summary?.requests ?? 0)}</span>
          <span className={styles.kpiSub}>
            {(summary?.success_rate_pct ?? 100).toFixed(1)}% success · {summary?.errors ?? 0} err
          </span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Tokens</span>
          <span className={styles.kpiValue}>{formatCompactNumber(summary?.total_tokens ?? 0)}</span>
          <span className={styles.kpiSub}>
            in {formatCompactNumber(summary?.input_tokens ?? 0)} · out{' '}
            {formatCompactNumber(summary?.output_tokens ?? 0)}
          </span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Prompt Cache Hit</span>
          <span className={styles.kpiValue}>
            {(summary?.cache_hit_ratio_pct ?? 0).toFixed(1)}%
          </span>
          <span className={styles.kpiSub}>
            {formatCompactNumber(summary?.cache_read_tokens ?? 0)} cached tokens
          </span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>TTFT p50 / p95</span>
          <span className={styles.kpiValue}>
            {Math.round(summary?.ttft_p50_ms ?? 0)}ms
          </span>
          <span className={styles.kpiSub}>
            p95 {Math.round(summary?.ttft_p95_ms ?? 0)}ms · avg {Math.round(summary?.avg_latency_ms ?? 0)}ms
          </span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Est. API Value</span>
          <span className={styles.kpiValue}>{formatUsd(summary?.estimated_usd_saved ?? 0)}</span>
          <span className={styles.kpiSub}>API-equivalent ({windowRange})</span>
        </div>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.segGroup} role="group" aria-label="Analytics breakdown">
          {(
            [
              ['model', 'By Model'],
              ['provider', 'By Provider'],
              ['account', 'By Account'],
              ['recent', 'Recent Requests'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`${styles.segBtn} ${viewTab === id ? styles.segBtnActive : ''}`}
              onClick={() => setViewTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {viewTab === 'recent' ? (
        (data?.recent_requests ?? []).length === 0 ? (
          <div className={styles.empty}>
            No persisted request telemetry yet. Traffic through /v1/* is persisted automatically to bbolt (and Postgres if configured).
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Model</th>
                  <th>Account</th>
                  <th>Tokens</th>
                  <th>Cache Read</th>
                  <th>TTFT</th>
                  <th>Est. USD</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recent_requests ?? []).slice(0, 50).map((rec, idx) => (
                  <tr key={`${rec.timestamp}-${idx}`} className={styles.rowStatic}>
                    <td className={styles.mono}>{formatShortTimestamp(rec.timestamp)}</td>
                    <td className={styles.mono}>
                      {rec.model}{' '}
                      {rec.failed && <span className={`${styles.badge} ${styles.badgeDanger}`}>err</span>}
                    </td>
                    <td className={styles.mono}>{rec.auth_id || rec.provider || '—'}</td>
                    <td className={styles.mono}>{formatCompactNumber(rec.total_tokens)}</td>
                    <td className={styles.mono}>{formatCompactNumber(rec.cache_read_tokens)}</td>
                    <td className={styles.mono}>{rec.ttft_ms ? `${rec.ttft_ms}ms` : '—'}</td>
                    <td className={styles.mono}>{formatUsd(rec.estimated_usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : rows.length === 0 ? (
        <div className={styles.empty}>
          {loading
            ? 'Loading persistent telemetry...'
            : 'No usage metrics recorded in this time window yet.'}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{viewTab === 'model' ? 'Model' : viewTab === 'provider' ? 'Provider' : 'Account'}</th>
                <th>Requests</th>
                <th>Errors</th>
                <th>Tokens</th>
                <th>Cache Hit</th>
                <th>TTFT p50</th>
                <th>Est. USD</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className={styles.rowStatic}>
                  <td className={styles.mono}>{row.key || 'unknown'}</td>
                  <td className={styles.mono}>{formatCompactNumber(row.requests)}</td>
                  <td className={styles.mono}>{row.errors}</td>
                  <td className={styles.mono}>{formatCompactNumber(row.total_tokens)}</td>
                  <td className={styles.mono}>{row.cache_hit_ratio_pct.toFixed(1)}%</td>
                  <td className={styles.mono}>{row.ttft_p50_ms ? `${Math.round(row.ttft_p50_ms)}ms` : '—'}</td>
                  <td className={styles.mono}>{formatUsd(row.estimated_usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* --------------------------------------------------------------------------
 * 2. Active Session Affinity & Prompt-Cache Inspector
 * ------------------------------------------------------------------------ */

export function ActiveSessionsPanel() {
  const showNotification = useNotificationStore((s) => s.showNotification);
  const [sessions, setSessions] = useState<ActiveSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await sessionAffinityApi.list();
      setSessions(list);
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUnpin = async (sessionId: string) => {
    try {
      await sessionAffinityApi.evictSession(sessionId);
      showNotification(`Unpinned session ${sessionId.slice(0, 12)}`, 'success');
      await load();
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    }
  };

  const handleEvictAuth = async (authLabel: string) => {
    try {
      await sessionAffinityApi.evictAuth(authLabel);
      showNotification(`Evicted sticky sessions for ${authLabel}`, 'success');
      await load();
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    }
  };

  return (
    <section className={styles.panel}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <span className={styles.subhead}>Active Sticky Sessions</span>
          <span className={styles.metaCount}>{sessions.length} active</span>
        </div>
        <div className={styles.toolbarRight}>
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </Button>
        </div>
      </div>

      {sessions.length === 0 ? (
        <div className={styles.empty}>
          {loading
            ? 'Loading active session pins...'
            : 'No sticky prompt-cache sessions currently pinned. Active multi-turn threads appear here with live TTL countdowns.'}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Session ID</th>
                <th>Pinned Account</th>
                <th>Provider</th>
                <th>TTL Remaining</th>
                <th>State</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((sess) => (
                <tr key={sess.session_id} className={styles.rowStatic}>
                  <td className={styles.mono} title={sess.session_id}>
                    {sess.session_id.length > 22
                      ? `${sess.session_id.slice(0, 18)}…`
                      : sess.session_id}
                  </td>
                  <td className={styles.mono}>{sess.auth_label || sess.auth_id}</td>
                  <td className={styles.subtle}>{sess.provider || '—'}</td>
                  <td className={styles.mono}>{formatDurationSec(sess.ttl_remaining_seconds)}</td>
                  <td>
                    <span
                      className={`${styles.badge} ${
                        sess.cross_account ? styles.badgeWarn : styles.badgeOk
                      }`}
                    >
                      {sess.cross_account ? 'cross-acct' : 'pinned'}
                    </span>
                  </td>
                  <td>
                    <div className={styles.toolbarRight}>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleUnpin(sess.session_id)}
                      >
                        Unpin
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleEvictAuth(sess.auth_label || sess.auth_id)}
                      >
                        Evict acct
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* --------------------------------------------------------------------------
 * 3. Routing Dry-Run Simulator & 1-Token Live Smoke-Test Bar
 * ------------------------------------------------------------------------ */

export function SimulatorSmokeBar() {
  const showNotification = useNotificationStore((s) => s.showNotification);
  const [model, setModel] = useState('claude-sonnet-5-5');
  const [sessionId, setSessionId] = useState('');
  const [busy, setBusy] = useState<'sim' | 'smoke' | null>(null);
  const [simResult, setSimResult] = useState<RoutingSimulationResult | null>(null);
  const [smokeResult, setSmokeResult] = useState<SmokeTestResult | null>(null);

  const runSimulate = async () => {
    const trimmed = model.trim();
    if (!trimmed) return;
    setBusy('sim');
    setSmokeResult(null);
    try {
      const res = await simulatorApi.simulate(trimmed, sessionId.trim());
      setSimResult(res);
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const runSmoke = async () => {
    const trimmed = model.trim();
    if (!trimmed) return;
    setBusy('smoke');
    setSimResult(null);
    try {
      const res = await simulatorApi.smokeTest(trimmed);
      setSmokeResult(res);
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={styles.simBar}>
      <div className={styles.simRow}>
        <input
          type="text"
          className={styles.input}
          placeholder="Model or virtual ID (e.g. claude-sonnet-5-5, auto/fast)"
          value={model}
          onChange={(e) => setModel(e.target.value)}
        />
        <input
          type="text"
          className={styles.inputMed}
          placeholder="Session ID (optional)"
          value={sessionId}
          onChange={(e) => setSessionId(e.target.value)}
        />
        <Button
          variant="secondary"
          size="sm"
          disabled={busy !== null || !model.trim()}
          onClick={() => void runSimulate()}
        >
          {busy === 'sim' ? 'Simulating...' : 'Dry-Run Simulate'}
        </Button>
        <Button
          variant="primary"
          size="sm"
          disabled={busy !== null || !model.trim()}
          onClick={() => void runSmoke()}
        >
          {busy === 'smoke' ? 'Testing...' : '1-Token Smoke Test'}
        </Button>
      </div>

      {simResult && (
        <div className={styles.simResult}>
          <div className={styles.candItem}>
            <span
              className={`${styles.badge} ${
                simResult.outcome === 'routed'
                  ? styles.badgeOk
                  : simResult.outcome === 'fallback'
                    ? styles.badgeWarn
                    : styles.badgeDanger
              }`}
            >
              {simResult.outcome}
            </span>
            <span className={styles.mono}>
              {simResult.requested_model}
              {simResult.effective_model && simResult.effective_model !== simResult.requested_model
                ? ` → ${simResult.effective_model}`
                : ''}
            </span>
            <span className={styles.subtle}>strategy: {simResult.strategy}</span>
            {simResult.would_select_label && (
              <span className={styles.mono}>
                would pick: <strong>{simResult.would_select_label}</strong>
              </span>
            )}
            {simResult.would_fallback_to && (
              <span className={styles.fallbackLine}>fallback → {simResult.would_fallback_to}</span>
            )}
          </div>
          {(simResult.candidates ?? []).length > 0 && (
            <div className={styles.candList}>
              {simResult.candidates.map((cand, idx) => (
                <div key={`${cand.auth_id}-${idx}`} className={styles.candItem}>
                  <span
                    className={`${styles.badge} ${
                      cand.status === 'selected'
                        ? styles.badgeOk
                        : cand.reason === 'quota_reserve' || cand.reason === 'draining'
                          ? styles.badgeWarn
                          : styles.badgeNeutral
                    }`}
                  >
                    {cand.status === 'selected' ? 'selected' : cand.reason || 'skipped'}
                  </span>
                  <span className={styles.mono}>{cand.label || cand.auth_id}</span>
                  {typeof cand.pace_score === 'number' && (
                    <span className={styles.subtle}>pace {cand.pace_score.toFixed(1)}</span>
                  )}
                  {cand.detail && <span className={styles.subtle}>{cand.detail}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {smokeResult && (
        <div className={styles.simResult}>
          <div className={styles.candItem}>
            <span className={`${styles.badge} ${smokeResult.ok ? styles.badgeOk : styles.badgeDanger}`}>
              {smokeResult.ok ? `HTTP ${smokeResult.status_code ?? 200}` : `FAIL ${smokeResult.status_code ?? ''}`}
            </span>
            <span className={styles.mono}>{smokeResult.latency_ms}ms</span>
            {smokeResult.effective_model && (
              <span className={styles.mono}>{smokeResult.effective_model}</span>
            )}
            {smokeResult.fallback_model && (
              <span className={styles.fallbackLine}>fallback → {smokeResult.fallback_model}</span>
            )}
          </div>
          {smokeResult.snippet && <div className={styles.mono}>{smokeResult.snippet}</div>}
          {smokeResult.error && <div className={styles.errorLine}>{smokeResult.error}</div>}
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------------
 * 4. Cross-Provider Virtual Models & Context-Aware Routing Rules
 * ------------------------------------------------------------------------ */

export function VirtualModelsPanel() {
  const showNotification = useNotificationStore((s) => s.showNotification);
  const [models, setModels] = useState<VirtualModelConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await virtualModelsApi.get();
      setModels(list);
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  useEffect(() => {
    void load();
  }, [load]);

  const addModel = () => {
    setModels((prev) => [
      ...prev,
      {
        id: 'auto/sonnet',
        strategy: 'pace-aware',
        targets: [{ model: 'claude-sonnet-5-5' }, { model: 'gemini-4-hydrogen-xhigh' }],
        rules: [],
      },
    ]);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const cleaned = models
        .map((vm) => ({
          ...vm,
          id: vm.id.trim(),
          targets: (vm.targets ?? []).filter((t) => t.model.trim() !== ''),
          rules: (vm.rules ?? []).filter((r) => r['target-model'].trim() !== ''),
        }))
        .filter((vm) => vm.id !== '');
      await virtualModelsApi.update(cleaned);
      showNotification('Virtual models saved and advertised on /v1/models', 'success');
      await load();
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={styles.panel}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <span className={styles.subhead}>Cross-Provider Virtual Models</span>
          <span className={styles.metaCount}>{models.length} virtual IDs</span>
        </div>
        <div className={styles.toolbarRight}>
          <Button variant="secondary" size="sm" onClick={addModel} disabled={loading || saving}>
            + Add virtual model
          </Button>
          <Button variant="primary" size="sm" onClick={() => void handleSave()} disabled={loading || saving}>
            {saving ? 'Saving...' : 'Save virtual models'}
          </Button>
        </div>
      </div>

      {models.length === 0 ? (
        <div className={styles.empty}>
          No virtual models defined. Create aliases like <code>auto/sonnet</code> or <code>auto/deep</code> that fan out across providers or route by input size / thinking mode.
        </div>
      ) : (
        <div className={styles.formList}>
          {models.map((vm, idx) => (
            <div key={idx} className={styles.cardBlock}>
              <div className={styles.simRow}>
                <input
                  type="text"
                  className={styles.inputMed}
                  placeholder="Virtual ID (e.g. auto/fast)"
                  value={vm.id}
                  onChange={(e) =>
                    setModels((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, id: e.target.value } : item))
                    )
                  }
                />
                <select
                  className={styles.select}
                  value={vm.strategy || 'pace-aware'}
                  onChange={(e) =>
                    setModels((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, strategy: e.target.value } : item
                      )
                    )
                  }
                >
                  <option value="pace-aware">pace-aware</option>
                  <option value="round-robin">round-robin</option>
                  <option value="priority">priority</option>
                </select>
                <input
                  type="text"
                  className={`${styles.input} ${styles.inputWide}`}
                  placeholder="Target models, comma-separated (e.g. claude-sonnet-5-5, gemini-4-hydrogen-xhigh)"
                  value={(vm.targets ?? []).map((t) => t.model).join(', ')}
                  onChange={(e) => {
                    const targets = parseCsvList(e.target.value).map((m) => ({ model: m }));
                    setModels((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, targets } : item))
                    );
                  }}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setModels((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? {
                              ...item,
                              rules: [
                                ...(item.rules ?? []),
                                { name: 'long-context', 'min-input-tokens': 64000, 'target-model': '' },
                              ],
                            }
                          : item
                      )
                    )
                  }
                >
                  + Rule
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setModels((prev) => prev.filter((_, i) => i !== idx))}
                >
                  Remove
                </Button>
              </div>

              {(vm.rules ?? []).length > 0 && (
                <div className={styles.formList}>
                  {(vm.rules ?? []).map((rule, rIdx) => (
                    <div key={rIdx} className={styles.chainRow}>
                      <input
                        type="text"
                        className={styles.inputMed}
                        placeholder="Rule name"
                        value={rule.name ?? ''}
                        onChange={(e) =>
                          setModels((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    rules: (item.rules ?? []).map((r, ri) =>
                                      ri === rIdx ? { ...r, name: e.target.value } : r
                                    ),
                                  }
                                : item
                            )
                          )
                        }
                      />
                      <label className={styles.inlineField}>
                        <span>Min tokens</span>
                        <input
                          type="number"
                          min={0}
                          className={styles.inputSm}
                          value={rule['min-input-tokens'] ?? 0}
                          onChange={(e) =>
                            setModels((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      rules: (item.rules ?? []).map((r, ri) =>
                                        ri === rIdx
                                          ? {
                                              ...r,
                                              'min-input-tokens':
                                                Number.parseInt(e.target.value, 10) || 0,
                                            }
                                          : r
                                      ),
                                    }
                                  : item
                              )
                            )
                          }
                        />
                      </label>
                      <label className={styles.inlineField}>
                        <input
                          type="checkbox"
                          checked={Boolean(rule['require-thinking'])}
                          onChange={(e) =>
                            setModels((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      rules: (item.rules ?? []).map((r, ri) =>
                                        ri === rIdx
                                          ? { ...r, 'require-thinking': e.target.checked }
                                          : r
                                      ),
                                    }
                                  : item
                              )
                            )
                          }
                        />
                        <span>Thinking</span>
                      </label>
                      <span className={styles.arrow}>→</span>
                      <input
                        type="text"
                        className={styles.inputMed}
                        placeholder="Target model"
                        value={rule['target-model']}
                        onChange={(e) =>
                          setModels((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    rules: (item.rules ?? []).map((r, ri) =>
                                      ri === rIdx ? { ...r, 'target-model': e.target.value } : r
                                    ),
                                  }
                                : item
                            )
                          )
                        }
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setModels((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    rules: (item.rules ?? []).filter((_, ri) => ri !== rIdx),
                                  }
                                : item
                            )
                          )
                        }
                      >
                        ×
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* --------------------------------------------------------------------------
 * 5. First-Class Scoped Client API Keys
 * ------------------------------------------------------------------------ */

export function ClientKeysPanel() {
  const showNotification = useNotificationStore((s) => s.showNotification);
  const [keys, setKeys] = useState<ScopedClientKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await clientKeysApi.get();
      setKeys(list);
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  useEffect(() => {
    void load();
  }, [load]);

  const addKey = () => {
    setKeys((prev) => [
      ...prev,
      {
        name: `client-${prev.length + 1}`,
        key: generateClientApiKey(),
        disabled: false,
        'allowed-models': ['*'],
        'rpm-limit': 60,
        'daily-token-budget': 0,
        'weekly-token-budget': 0,
      },
    ]);
  };

  const updateKey = (idx: number, patch: Partial<ScopedClientKey>) => {
    setKeys((prev) => prev.map((k, i) => (i === idx ? { ...k, ...patch } : k)));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const valid = keys.filter((k) => k.key.trim() !== '');
      await clientKeysApi.update(valid);
      showNotification('Scoped client API keys saved', 'success');
      await load();
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={styles.panel}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <span className={styles.subhead}>Scoped Client API Keys</span>
          <span className={styles.metaCount}>{keys.length} keys</span>
        </div>
        <div className={styles.toolbarRight}>
          <Button variant="secondary" size="sm" onClick={addKey} disabled={loading || saving}>
            + Issue key
          </Button>
          <Button variant="primary" size="sm" onClick={() => void handleSave()} disabled={loading || saving}>
            {saving ? 'Saving...' : 'Save keys'}
          </Button>
        </div>
      </div>

      {keys.length === 0 ? (
        <div className={styles.empty}>
          No scoped client API keys configured. Issue per-tool keys (Cursor, Codex CLI, OpenCode) with model globs, RPM/TPM caps, and daily/weekly token budgets.
        </div>
      ) : (
        <div className={styles.formList}>
          {keys.map((item, idx) => {
            const dailyCap = item['daily-token-budget'] ?? 0;
            const dailyUsed = item.daily_tokens_used ?? 0;
            const dailyPct = dailyCap > 0 ? Math.min(100, Math.round((dailyUsed / dailyCap) * 100)) : 0;
            const weeklyCap = item['weekly-token-budget'] ?? 0;
            const weeklyUsed = item.weekly_tokens_used ?? 0;
            const weeklyPct =
              weeklyCap > 0 ? Math.min(100, Math.round((weeklyUsed / weeklyCap) * 100)) : 0;
            return (
              <div key={idx} className={styles.cardBlock}>
                <div className={styles.simRow}>
                  <ToggleSwitch
                    checked={!item.disabled}
                    onChange={(enabled) => updateKey(idx, { disabled: !enabled })}
                  />
                  <input
                    type="text"
                    className={styles.inputMed}
                    placeholder="Label (e.g. cursor-dev)"
                    value={item.name}
                    onChange={(e) => updateKey(idx, { name: e.target.value })}
                  />
                  <input
                    type="text"
                    className={`${styles.input} ${styles.inputWide} ${styles.mono}`}
                    placeholder="sk-cpa-..."
                    value={item.key}
                    onChange={(e) => updateKey(idx, { key: e.target.value })}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => updateKey(idx, { key: generateClientApiKey() })}
                  >
                    Regenerate
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(item.key);
                        showNotification(`Copied key for ${item.name || 'client'}`, 'success');
                      } catch {
                        showNotification('Clipboard unavailable', 'warning');
                      }
                    }}
                  >
                    Copy
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setKeys((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </Button>
                </div>

                <div className={styles.fieldGrid}>
                  <label className={styles.fieldCol}>
                    <span>Allowed models (glob CSV)</span>
                    <input
                      type="text"
                      className={styles.input}
                      style={{ minWidth: 0 }}
                      placeholder="claude-*, gemini-*"
                      value={(item['allowed-models'] ?? []).join(', ')}
                      onChange={(e) =>
                        updateKey(idx, { 'allowed-models': parseCsvList(e.target.value) })
                      }
                    />
                  </label>
                  <label className={styles.fieldCol}>
                    <span>Allowed providers (CSV)</span>
                    <input
                      type="text"
                      className={styles.input}
                      style={{ minWidth: 0 }}
                      placeholder="claude, antigravity, codex"
                      value={(item['allowed-providers'] ?? []).join(', ')}
                      onChange={(e) =>
                        updateKey(idx, { 'allowed-providers': parseCsvList(e.target.value) })
                      }
                    />
                  </label>
                  <label className={styles.fieldCol}>
                    <span>RPM limit</span>
                    <input
                      type="number"
                      min={0}
                      className={styles.input}
                      style={{ minWidth: 0 }}
                      value={item['rpm-limit'] ?? 0}
                      onChange={(e) =>
                        updateKey(idx, {
                          'rpm-limit': Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                        })
                      }
                    />
                  </label>
                  <label className={styles.fieldCol}>
                    <span>Daily token budget</span>
                    <input
                      type="number"
                      min={0}
                      step={100000}
                      className={styles.input}
                      style={{ minWidth: 0 }}
                      value={dailyCap}
                      onChange={(e) =>
                        updateKey(idx, {
                          'daily-token-budget': Math.max(
                            0,
                            Number.parseInt(e.target.value, 10) || 0
                          ),
                        })
                      }
                    />
                  </label>
                  <label className={styles.fieldCol}>
                    <span>Weekly token budget</span>
                    <input
                      type="number"
                      min={0}
                      step={500000}
                      className={styles.input}
                      style={{ minWidth: 0 }}
                      value={weeklyCap}
                      onChange={(e) =>
                        updateKey(idx, {
                          'weekly-token-budget': Math.max(
                            0,
                            Number.parseInt(e.target.value, 10) || 0
                          ),
                        })
                      }
                    />
                  </label>
                </div>

                {(dailyCap > 0 || weeklyCap > 0) && (
                  <div className={styles.simRow}>
                    {dailyCap > 0 && (
                      <div className={styles.budgetBar}>
                        <span>
                          Day: {formatCompactNumber(dailyUsed)} / {formatCompactNumber(dailyCap)}
                        </span>
                        <div className={styles.budgetTrack}>
                          <div className={styles.budgetFill} style={{ width: `${dailyPct}%` }} />
                        </div>
                        <span>{dailyPct}%</span>
                      </div>
                    )}
                    {weeklyCap > 0 && (
                      <div className={styles.budgetBar}>
                        <span>
                          Week: {formatCompactNumber(weeklyUsed)} / {formatCompactNumber(weeklyCap)}
                        </span>
                        <div className={styles.budgetTrack}>
                          <div className={styles.budgetFill} style={{ width: `${weeklyPct}%` }} />
                        </div>
                        <span>{weeklyPct}%</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* --------------------------------------------------------------------------
 * 6. Ops Extras: Proxy Health Watchdog, Prometheus /metrics, Config Rollback
 * ------------------------------------------------------------------------ */

export function OpsExtrasSection() {
  const apiBase = useAuthStore((s) => s.apiBase);
  const showNotification = useNotificationStore((s) => s.showNotification);
  const showConfirmation = useNotificationStore((s) => s.showConfirmation);
  const [proxies, setProxies] = useState<ProxyHealthStatus[]>([]);
  const [revisions, setRevisions] = useState<ConfigRevisionRecord[]>([]);
  const [checkingProxies, setCheckingProxies] = useState(false);
  const [metricsPreview, setMetricsPreview] = useState<string | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(false);

  const loadOps = useCallback(async () => {
    try {
      const [px, rev] = await Promise.all([
        proxyWatchdogApi.get().catch(() => []),
        configHistoryApi.list(false).catch(() => []),
      ]);
      setProxies(px);
      setRevisions(rev);
    } catch {
      // ignore non-critical background fetch errors
    }
  }, []);

  useEffect(() => {
    void loadOps();
  }, [loadOps]);

  const checkProxies = async () => {
    setCheckingProxies(true);
    try {
      const list = await proxyWatchdogApi.checkNow();
      setProxies(list);
      showNotification(
        list.length > 0 ? `Checked ${list.length} upstream proxy endpoint(s)` : 'No custom proxies configured',
        'success'
      );
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setCheckingProxies(false);
    }
  };

  const loadMetricsPreview = async () => {
    setLoadingMetrics(true);
    try {
      const raw = await apiClient.get('/metrics');
      setMetricsPreview(typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2));
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setLoadingMetrics(false);
    }
  };

  const baseOrigin = (apiBase || (typeof window !== 'undefined' ? window.location.origin : '')).replace(
    /\/+$/,
    ''
  );
  const metricsUrl = `${baseOrigin}/v8/management/metrics`;
  const sseUrl = `${baseOrigin}/v8/management/events`;

  const confirmRollback = (rev: ConfigRevisionRecord) => {
    showConfirmation({
      title: 'Roll back config.yaml?',
      message: `Restore revision ${rev.id} (${formatShortTimestamp(rev.timestamp)}, actor: ${rev.actor})? Current config will be snapshotted first.`,
      confirmText: 'Rollback config',
      cancelText: 'Cancel',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await configHistoryApi.rollback(rev.id);
          showNotification(`Restored config revision ${rev.id}`, 'success');
          await loadOps();
        } catch (err) {
          showNotification(getErrorMessage(err), 'error');
        }
      },
    });
  };

  return (
    <div className={styles.stackGap}>
      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            <span className={styles.subhead}>Proxy Health Watchdog</span>
            <span className={styles.metaCount}>{proxies.length} proxies</span>
          </div>
          <div className={styles.toolbarRight}>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void checkProxies()}
              disabled={checkingProxies}
            >
              {checkingProxies ? 'Probing...' : 'Check Proxies Now'}
            </Button>
          </div>
        </div>
        {proxies.length === 0 ? (
          <div className={styles.empty}>
            No global or per-account upstream proxies configured. When proxies are assigned, TCP reachability and latency appear here.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Proxy</th>
                  <th>Status</th>
                  <th>Latency</th>
                  <th>Last Checked</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {proxies.map((p) => (
                  <tr key={p.proxy_label} className={styles.rowStatic}>
                    <td className={styles.mono}>{p.proxy_label}</td>
                    <td>
                      <span className={`${styles.badge} ${p.healthy ? styles.badgeOk : styles.badgeDanger}`}>
                        {p.healthy ? 'healthy' : 'down'}
                      </span>
                    </td>
                    <td className={styles.mono}>{p.latency_ms}ms</td>
                    <td className={styles.mono}>{formatShortTimestamp(p.last_checked)}</td>
                    <td className={styles.subtle}>{p.error || 'TCP OK'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            <span className={styles.subhead}>Prometheus /metrics & Live SSE Stream</span>
          </div>
          <div className={styles.toolbarRight}>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(metricsUrl);
                  showNotification(`Copied ${metricsUrl}`, 'success');
                } catch {
                  showNotification(metricsUrl, 'info');
                }
              }}
            >
              Copy /metrics URL
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(sseUrl);
                  showNotification(`Copied ${sseUrl}`, 'success');
                } catch {
                  showNotification(sseUrl, 'info');
                }
              }}
            >
              Copy SSE URL
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void loadMetricsPreview()}
              disabled={loadingMetrics}
            >
              {loadingMetrics ? 'Loading...' : metricsPreview ? 'Reload /metrics' : 'Preview /metrics'}
            </Button>
          </div>
        </div>
        <div className={styles.hintRow}>
          <span className={styles.mono}>{metricsUrl}</span>
          <span>·</span>
          <span className={styles.mono}>{sseUrl}</span>
        </div>
        {metricsPreview && <pre className={styles.codePreview}>{metricsPreview}</pre>}
      </section>

      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            <span className={styles.subhead}>Config Revision History & Rollback</span>
            <span className={styles.metaCount}>{revisions.length} snapshots</span>
          </div>
          <div className={styles.toolbarRight}>
            <Button variant="secondary" size="sm" onClick={() => void loadOps()}>
              Refresh
            </Button>
          </div>
        </div>
        {revisions.length === 0 ? (
          <div className={styles.empty}>
            No config revisions recorded yet. Every validated config.yaml save automatically snapshots up to the last 20 revisions in bbolt.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Revision</th>
                  <th>Saved At</th>
                  <th>Actor</th>
                  <th>Size</th>
                  <th>SHA</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {revisions.map((rev) => (
                  <tr key={rev.id} className={styles.rowStatic}>
                    <td className={styles.mono}>{rev.id}</td>
                    <td className={styles.mono}>{formatShortTimestamp(rev.timestamp)}</td>
                    <td className={styles.subtle}>{rev.actor}</td>
                    <td className={styles.mono}>{rev.size_bytes} B</td>
                    <td className={styles.mono}>{rev.hash.slice(0, 10)}</td>
                    <td>
                      <Button variant="ghost" size="sm" onClick={() => confirmRollback(rev)}>
                        Rollback
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
