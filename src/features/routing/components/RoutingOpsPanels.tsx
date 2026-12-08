import { Fragment, useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import {
  ALERT_EVENT_OPTIONS,
  alertsApi,
  fallbackChainsApi,
  routingDecisionsApi,
  type AlertDeliveryRecord,
  type AlertsConfigState,
  type AlertWebhookConfig,
  type AlertWebhookType,
  type FallbackChainsConfig,
  type RoutingDecisionRecord,
} from '@/services/api';
import { useNotificationStore } from '@/stores';
import { getErrorMessage } from '@/utils/helpers';
import { OpsExtrasSection, SimulatorSmokeBar } from './PlatformOpsPanels';
import styles from './RoutingOpsPanels.module.scss';

function formatShortTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function outcomeClass(outcome: string): string {
  switch (outcome) {
    case 'routed':
      return styles.badgeOk;
    case 'fallback_routed':
      return styles.badgeWarn;
    case 'quota_reserve':
    case 'cooldown':
    case 'no_auth':
    case 'error':
      return styles.badgeDanger;
    default:
      return styles.badgeNeutral;
  }
}

/* --------------------------------------------------------------------------
 * 1. Live Routing Decision Inspector
 * ------------------------------------------------------------------------ */

export function RoutingTracePanel() {
  const showNotification = useNotificationStore((s) => s.showNotification);
  const [decisions, setDecisions] = useState<RoutingDecisionRecord[]>([]);
  const [filter, setFilter] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const list = await routingDecisionsApi.list(120, filter);
        setDecisions(list);
      } catch (err) {
        if (!silent) showNotification(getErrorMessage(err), 'error');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filter, showNotification]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void load(true);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, load]);

  const handleClear = async () => {
    try {
      await routingDecisionsApi.clear();
      setDecisions([]);
      setExpandedId(null);
      showNotification('Routing trace cleared', 'success');
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    }
  };

  return (
    <section className={styles.panel}>
      <SimulatorSmokeBar />

      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <input
            type="search"
            className={styles.input}
            placeholder="Filter by model, provider, account, or outcome..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <span className={styles.metaCount}>{decisions.length} events</span>
        </div>
        <div className={styles.toolbarRight}>
          <label className={styles.inlineToggle}>
            <ToggleSwitch checked={autoRefresh} onChange={setAutoRefresh} />
            <span>Live (3s)</span>
          </label>
          <Button variant="secondary" size="sm" onClick={() => void load(false)} disabled={loading}>
            Refresh
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void handleClear()}>
            Clear
          </Button>
        </div>
      </div>

      {decisions.length === 0 ? (
        <div className={styles.empty}>
          {loading
            ? 'Loading routing decisions...'
            : 'No routing decisions recorded yet. Send a proxy request to inspect live account selection and skip reasons.'}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Time</th>
                <th>Model</th>
                <th>Outcome</th>
                <th>Selected</th>
                <th>Strategy</th>
                <th>Pace</th>
                <th>Candidates</th>
              </tr>
            </thead>
            <tbody>
              {decisions.map((rec) => {
                const isOpen = expandedId === rec.id;
                const skippedCount = (rec.candidates ?? []).filter((c) => c.status === 'skipped').length;
                return (
                  <Fragment key={rec.id}>
                    <tr
                      className={`${styles.row} ${isOpen ? styles.rowOpen : ''}`}
                      onClick={() => setExpandedId(isOpen ? null : rec.id)}
                    >
                      <td className={styles.mono}>{formatShortTime(rec.timestamp)}</td>
                      <td className={styles.mono}>
                        {rec.fallback_from ? (
                          <span>
                            <span className={styles.mutedStrike}>{rec.fallback_from}</span>
                            {' -> '}
                            <strong>{rec.effective_model}</strong>
                          </span>
                        ) : (
                          <strong>{rec.effective_model || rec.requested_model}</strong>
                        )}
                      </td>
                      <td>
                        <span className={`${styles.badge} ${outcomeClass(rec.outcome)}`}>
                          {rec.outcome}
                        </span>
                      </td>
                      <td className={styles.mono}>
                        {rec.selected_label || rec.selected_auth_id || '—'}
                      </td>
                      <td className={styles.subtle}>{rec.strategy || '—'}</td>
                      <td className={styles.mono}>
                        {typeof rec.pace_score === 'number'
                          ? `${rec.pace_score > 0 ? '+' : ''}${rec.pace_score.toFixed(1)}`
                          : '—'}
                      </td>
                      <td className={styles.subtle}>
                        {(rec.candidates ?? []).length} total
                        {skippedCount > 0 ? ` (${skippedCount} skipped)` : ''}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className={styles.detailRow}>
                        <td colSpan={7}>
                          <div className={styles.detailBox}>
                            {rec.error && <div className={styles.errorLine}>Error: {rec.error}</div>}
                            {rec.fallback_reason && (
                              <div className={styles.fallbackLine}>
                                Fallback triggered from <code>{rec.fallback_from}</code> ({rec.fallback_reason})
                              </div>
                            )}
                            <div className={styles.candList}>
                              {(rec.candidates ?? []).map((cand, idx) => (
                                <div key={`${cand.auth_id}-${idx}`} className={styles.candItem}>
                                  <span
                                    className={`${styles.badge} ${
                                      cand.status === 'selected'
                                        ? styles.badgeOk
                                        : cand.reason === 'quota_reserve'
                                          ? styles.badgeWarn
                                          : cand.reason === 'cooldown' || cand.reason === 'auth_error'
                                            ? styles.badgeDanger
                                            : styles.badgeNeutral
                                    }`}
                                  >
                                    {cand.status === 'selected' ? 'selected' : cand.reason || 'skipped'}
                                  </span>
                                  <span className={styles.mono}>{cand.label || cand.auth_id}</span>
                                  {typeof cand.pace_score === 'number' && (
                                    <span className={styles.subtle}>
                                      pace {cand.pace_score > 0 ? '+' : ''}
                                      {cand.pace_score.toFixed(1)}
                                    </span>
                                  )}
                                  {cand.detail && <span className={styles.subtle}>{cand.detail}</span>}
                                  {cand.reset_at && (
                                    <span className={styles.subtle}>
                                      resets {formatShortTime(cand.reset_at)}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* --------------------------------------------------------------------------
 * 2. Model Fallback Chains Panel
 * ------------------------------------------------------------------------ */

interface ChainRowDraft {
  id: string;
  source: string;
  targetsText: string;
}

const PRESET_CHAINS: Array<{ source: string; targets: string }> = [
  { source: 'claude-opus-5-5', targets: 'claude-sonnet-5-5, gemini-4-hydrogen-xhigh' },
  { source: 'gemini-4-neon', targets: 'gemini-4-hydrogen-xhigh' },
  { source: 'gemini-4-neon-xhigh', targets: 'gemini-4-hydrogen-xhigh' },
];

export function FallbackChainsPanel() {
  const showNotification = useNotificationStore((s) => s.showNotification);
  const [enabled, setEnabled] = useState(false);
  const [onReserveOnly, setOnReserveOnly] = useState(false);
  const [rows, setRows] = useState<ChainRowDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await fallbackChainsApi.get();
      setEnabled(cfg.enabled);
      setOnReserveOnly(cfg.onReserveOnly);
      setRows(
        Object.entries(cfg.chains).map(([source, targets], idx) => ({
          id: `${idx}-${source}`,
          source,
          targetsText: targets.join(', '),
        }))
      );
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  useEffect(() => {
    void load();
  }, [load]);

  const addRow = (source = '', targetsText = '') => {
    setRows((prev) => [...prev, { id: `row-${Date.now()}-${Math.random()}`, source, targetsText }]);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const chains: Record<string, string[]> = {};
      for (const row of rows) {
        const src = row.source.trim();
        const targets = row.targetsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
        if (src && targets.length > 0) {
          chains[src] = targets;
        }
      }
      const payload: FallbackChainsConfig = { enabled, onReserveOnly, chains };
      await fallbackChainsApi.update(payload);
      showNotification('Fallback chains saved', 'success');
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
          <label className={styles.inlineToggle}>
            <ToggleSwitch checked={enabled} onChange={setEnabled} disabled={loading || saving} />
            <strong>Enable automatic model fallback chains</strong>
          </label>
          <label className={styles.inlineToggle}>
            <ToggleSwitch
              checked={onReserveOnly}
              onChange={setOnReserveOnly}
              disabled={loading || saving || !enabled}
            />
            <span>Only when quota reserve floor blocks pool</span>
          </label>
        </div>
        <div className={styles.toolbarRight}>
          <Button variant="secondary" size="sm" onClick={() => addRow()} disabled={loading || saving}>
            + Add chain
          </Button>
          <Button variant="primary" size="sm" onClick={() => void handleSave()} disabled={loading || saving}>
            {saving ? 'Saving...' : 'Save chains'}
          </Button>
        </div>
      </div>

      <div className={styles.hintRow}>
        <span>Quick presets:</span>
        {PRESET_CHAINS.map((preset) => (
          <button
            key={preset.source}
            type="button"
            className={styles.presetBtn}
            onClick={() => addRow(preset.source, preset.targets)}
          >
            + {preset.source} → {preset.targets}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className={styles.empty}>
          No fallback chains configured. Add a source model and comma-separated fallback targets.
        </div>
      ) : (
        <div className={styles.formList}>
          {rows.map((row) => (
            <div key={row.id} className={styles.chainRow}>
              <input
                type="text"
                className={styles.input}
                placeholder="Primary model (e.g. claude-opus-5-5)"
                value={row.source}
                onChange={(e) =>
                  setRows((prev) =>
                    prev.map((r) => (r.id === row.id ? { ...r, source: e.target.value } : r))
                  )
                }
              />
              <span className={styles.arrow}>→</span>
              <input
                type="text"
                className={`${styles.input} ${styles.inputWide}`}
                placeholder="Fallback targets, comma-separated (e.g. claude-sonnet-5-5, gemini-4-hydrogen-xhigh)"
                value={row.targetsText}
                onChange={(e) =>
                  setRows((prev) =>
                    prev.map((r) => (r.id === row.id ? { ...r, targetsText: e.target.value } : r))
                  )
                }
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setRows((prev) => prev.filter((r) => r.id !== row.id))}
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* --------------------------------------------------------------------------
 * 3. Webhook / Push Alerts Panel
 * ------------------------------------------------------------------------ */

const WEBHOOK_TYPES: AlertWebhookType[] = ['ntfy', 'gotify', 'discord', 'telegram', 'generic'];

export function AlertsPanel() {
  const showNotification = useNotificationStore((s) => s.showNotification);
  const [state, setState] = useState<AlertsConfigState>({
    enabled: false,
    cooldownSeconds: 1800,
    events: ['quota_reserve', 'auth_error', 'pool_exhausted'],
    webhooks: [],
    history: [],
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await alertsApi.get();
      setState(cfg);
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleEvent = (eventId: string) => {
    setState((prev) => {
      const has = prev.events.includes(eventId);
      return {
        ...prev,
        events: has ? prev.events.filter((e) => e !== eventId) : [...prev.events, eventId],
      };
    });
  };

  const addWebhook = () => {
    const next: AlertWebhookConfig = {
      name: `webhook-${state.webhooks.length + 1}`,
      type: 'ntfy',
      url: '',
      token: '',
      topic: '',
      'chat-id': '',
      enabled: true,
    };
    setState((prev) => ({ ...prev, webhooks: [...prev.webhooks, next] }));
  };

  const updateWebhook = (index: number, patch: Partial<AlertWebhookConfig>) => {
    setState((prev) => ({
      ...prev,
      webhooks: prev.webhooks.map((wh, i) => (i === index ? { ...wh, ...patch } : wh)),
    }));
  };

  const removeWebhook = (index: number) => {
    setState((prev) => ({
      ...prev,
      webhooks: prev.webhooks.filter((_, i) => i !== index),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await alertsApi.update({
        enabled: state.enabled,
        cooldownSeconds: state.cooldownSeconds,
        events: state.events,
        webhooks: state.webhooks,
      });
      showNotification('Alert settings saved', 'success');
      await load();
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      await alertsApi.update({
        enabled: state.enabled,
        cooldownSeconds: state.cooldownSeconds,
        events: state.events,
        webhooks: state.webhooks,
      });
      const res = await alertsApi.sendTest();
      if (res.sent === 0) {
        showNotification('No enabled webhooks with a valid URL to test', 'warning');
      } else {
        const failed = res.results.filter((r: AlertDeliveryRecord) => !r.success);
        if (failed.length === 0) {
          showNotification(`Test alert delivered to ${res.sent} webhook(s)`, 'success');
        } else {
          showNotification(
            `${res.sent - failed.length}/${res.sent} delivered (${failed[0].error || 'failed'})`,
            'warning'
          );
        }
      }
      await load();
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className={styles.stackGap}>
      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            <label className={styles.inlineToggle}>
              <ToggleSwitch
                checked={state.enabled}
                onChange={(enabled) => setState((prev) => ({ ...prev, enabled }))}
                disabled={loading || saving}
              />
              <strong>Enable operational alerts</strong>
            </label>
          <label className={styles.inlineField}>
            <span>Debounce (s)</span>
            <input
              type="number"
              min={0}
              max={604800}
              className={styles.inputSm}
              value={state.cooldownSeconds}
              onChange={(e) =>
                setState((prev) => ({
                  ...prev,
                  cooldownSeconds: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                }))
              }
            />
          </label>
        </div>
        <div className={styles.toolbarRight}>
          <Button variant="secondary" size="sm" onClick={addWebhook} disabled={loading || saving}>
            + Add webhook
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void handleTest()} disabled={loading || testing}>
            {testing ? 'Sending...' : 'Send test'}
          </Button>
          <Button variant="primary" size="sm" onClick={() => void handleSave()} disabled={loading || saving}>
            {saving ? 'Saving...' : 'Save alerts'}
          </Button>
        </div>
      </div>

      <div className={styles.eventsGrid}>
        {ALERT_EVENT_OPTIONS.map((ev) => {
          const checked = state.events.includes(ev.id);
          return (
            <label key={ev.id} className={styles.eventCard}>
              <input type="checkbox" checked={checked} onChange={() => toggleEvent(ev.id)} />
              <div>
                <div className={styles.eventTitle}>{ev.label}</div>
                <div className={styles.eventDesc}>{ev.desc}</div>
              </div>
            </label>
          );
        })}
      </div>

      <div className={styles.subhead}>Webhook destinations</div>
      {state.webhooks.length === 0 ? (
        <div className={styles.empty}>
          No webhook destinations yet. Add an ntfy, Gotify, Discord, Telegram, or generic JSON webhook.
        </div>
      ) : (
        <div className={styles.formList}>
          {state.webhooks.map((wh, idx) => (
            <div key={idx} className={styles.webhookRow}>
              <ToggleSwitch
                checked={wh.enabled}
                onChange={(enabled) => updateWebhook(idx, { enabled })}
              />
              <input
                type="text"
                className={styles.inputMed}
                placeholder="Name"
                value={wh.name}
                onChange={(e) => updateWebhook(idx, { name: e.target.value })}
              />
              <select
                className={styles.select}
                value={wh.type}
                onChange={(e) => updateWebhook(idx, { type: e.target.value as AlertWebhookType })}
              >
                {WEBHOOK_TYPES.map((wt) => (
                  <option key={wt} value={wt}>
                    {wt}
                  </option>
                ))}
              </select>
              <input
                type="url"
                className={`${styles.input} ${styles.inputWide}`}
                placeholder={
                  wh.type === 'telegram'
                    ? 'https://api.telegram.org (optional)'
                    : wh.type === 'ntfy'
                      ? 'https://ntfy.sh'
                      : 'Webhook URL'
                }
                value={wh.url}
                onChange={(e) => updateWebhook(idx, { url: e.target.value })}
              />
              <input
                type="password"
                className={styles.inputMed}
                placeholder={wh.type === 'telegram' ? 'Bot token' : 'Token (optional)'}
                value={wh.token ?? ''}
                onChange={(e) => updateWebhook(idx, { token: e.target.value })}
              />
              {wh.type === 'ntfy' && (
                <input
                  type="text"
                  className={styles.inputMed}
                  placeholder="Topic"
                  value={wh.topic ?? ''}
                  onChange={(e) => updateWebhook(idx, { topic: e.target.value })}
                />
              )}
              {wh.type === 'telegram' && (
                <input
                  type="text"
                  className={styles.inputMed}
                  placeholder="Chat ID"
                  value={wh['chat-id'] ?? ''}
                  onChange={(e) => updateWebhook(idx, { 'chat-id': e.target.value })}
                />
              )}
              <Button variant="ghost" size="sm" onClick={() => removeWebhook(idx)}>
                Remove
              </Button>
            </div>
          ))}
        </div>
      )}

      {state.history.length > 0 && (
        <>
          <div className={styles.subhead}>Recent deliveries</div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Event</th>
                  <th>Webhook</th>
                  <th>Status</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                {state.history.slice(0, 20).map((item, idx) => (
                  <tr key={`${item.timestamp}-${idx}`} className={styles.rowStatic}>
                    <td className={styles.mono}>{formatShortTime(item.timestamp)}</td>
                    <td className={styles.mono}>{item.event}</td>
                    <td>{item.webhook_name}</td>
                    <td>
                      <span className={`${styles.badge} ${item.success ? styles.badgeOk : styles.badgeDanger}`}>
                        {item.success ? `OK ${item.status_code ?? ''}` : item.error || 'failed'}
                      </span>
                    </td>
                    <td className={styles.subtle}>{item.title}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      </section>
      <OpsExtrasSection />
    </div>
  );
}
