import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useNotificationStore, useQuotaStore } from '@/stores';
import {
  burnRateApi,
  resolveAccountReserve,
  type BurnRateForecast,
  type QuotaReserveConfig,
} from '@/services/api';
import type { AuthFileItem } from '@/types';
import { getErrorMessage } from '@/utils/helpers';
import { getQuotaCacheKey } from '@/utils/quota/identity';
import styles from './PoolHeadroomStrip.module.scss';

export interface PoolHeadroomStripProps {
  files: AuthFileItem[];
  reserveConfig: QuotaReserveConfig;
}

interface PoolSummary {
  id: string;
  label: string;
  total: number;
  ready: number;
  reserved: number;
  disabled: number;
  loaded: number;
  primaryPct: number | null;
  primaryLabel: string;
  secondaryPct: number | null;
  secondaryLabel: string;
}

function clampPct(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v)));
}

function barTone(pct: number | null): string {
  if (pct === null) return styles.fillMuted;
  if (pct <= 15) return styles.fillLow;
  if (pct <= 45) return styles.fillMid;
  return styles.fillHigh;
}

function formatEta(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

export function PoolHeadroomStrip({ files, reserveConfig }: PoolHeadroomStripProps) {
  const showNotification = useNotificationStore((s) => s.showNotification);
  const claudeQuota = useQuotaStore((s) => s.claudeQuota);
  const antigravityQuota = useQuotaStore((s) => s.antigravityQuota);
  const codexQuota = useQuotaStore((s) => s.codexQuota);
  const devinQuota = useQuotaStore((s) => s.devinQuota);
  const [forecasts, setForecasts] = useState<BurnRateForecast[]>([]);
  const [lastPollAt, setLastPollAt] = useState<string | undefined>(undefined);
  const [polling, setPolling] = useState(false);

  const loadBurnRates = useCallback(async () => {
    try {
      const res = await burnRateApi.get();
      setForecasts(res.forecasts);
      setLastPollAt(res.last_poll_at);
    } catch {
      // non-fatal on older backends
    }
  }, []);

  useEffect(() => {
    void loadBurnRates();
  }, [loadBurnRates]);

  const handlePollNow = async () => {
    setPolling(true);
    try {
      const res = await burnRateApi.pollAllNow();
      setLastPollAt(res.polled_at);
      showNotification(
        `Server polled ${res.polled_ok} account(s)${res.polled_error > 0 ? ` (${res.polled_error} errors)` : ''}`,
        res.polled_error > 0 ? 'warning' : 'success'
      );
      await loadBurnRates();
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setPolling(false);
    }
  };

  const authProviderById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of files) {
      const provider = String(f.provider || f.type || '').trim().toLowerCase();
      if (!provider) continue;
      if (f.id) map.set(String(f.id), provider);
      if (f.name) map.set(f.name, provider);
    }
    return map;
  }, [files]);

  const burnByProvider = useMemo(() => {
    const out = new Map<string, BurnRateForecast>();
    for (const fc of forecasts) {
      if (fc.velocity_pct_per_hour <= 0.05) continue;
      const provider = authProviderById.get(fc.auth_id);
      if (!provider) continue;
      const existing = out.get(provider);
      if (!existing || fc.velocity_pct_per_hour > existing.velocity_pct_per_hour) {
        out.set(provider, fc);
      }
    }
    return out;
  }, [authProviderById, forecasts]);

  const pools = useMemo<PoolSummary[]>(() => {
    const groups = new Map<string, AuthFileItem[]>();
    for (const f of files) {
      const provider = String(f.provider || f.type || '').trim().toLowerCase();
      if (!provider) continue;
      if (!['claude', 'antigravity', 'codex', 'devin'].includes(provider)) continue;
      const list = groups.get(provider) ?? [];
      list.push(f);
      groups.set(provider, list);
    }

    const order: Array<{ id: string; label: string; pLabel: string; sLabel: string }> = [
      { id: 'claude', label: 'Claude', pLabel: '5h avg', sLabel: '7d avg' },
      { id: 'antigravity', label: 'Antigravity', pLabel: 'Pool avg', sLabel: '' },
      { id: 'codex', label: 'Codex', pLabel: '5h avg', sLabel: 'Weekly avg' },
      { id: 'devin', label: 'Devin', pLabel: 'Daily avg', sLabel: 'Weekly avg' },
    ];

    const result: PoolSummary[] = [];
    for (const meta of order) {
      const list = groups.get(meta.id);
      if (!list || list.length === 0) continue;

      let ready = 0;
      let reserved = 0;
      let disabled = 0;
      const primarySamples: number[] = [];
      const secondarySamples: number[] = [];

      for (const file of list) {
        if (file.disabled || String(file.status ?? '').toLowerCase() === 'disabled') {
          disabled += 1;
          continue;
        }
        const reserve = resolveAccountReserve(file, reserveConfig);
        if (reserve.blocked) {
          reserved += 1;
        } else {
          ready += 1;
        }

        const key = getQuotaCacheKey(file);
        if (meta.id === 'claude') {
          const state = claudeQuota[key] ?? claudeQuota[file.name];
          if (state?.status === 'success' && Array.isArray(state.windows)) {
            for (const win of state.windows) {
              if (typeof win.usedPercent !== 'number') continue;
              const rem = clampPct(100 - win.usedPercent);
              if (win.id === 'five_hour') primarySamples.push(rem);
              else if (win.id === 'seven_day') secondarySamples.push(rem);
            }
          }
        } else if (meta.id === 'antigravity') {
          const state = antigravityQuota[key] ?? antigravityQuota[file.name];
          if (state?.status === 'success' && Array.isArray(state.groups) && state.groups.length > 0) {
            const valid = state.groups
              .flatMap((g) => (Array.isArray(g.buckets) ? g.buckets : []))
              .map((b) => (typeof b.remainingFraction === 'number' ? b.remainingFraction * 100 : null))
              .filter((v): v is number => v !== null);
            if (valid.length > 0) {
              primarySamples.push(clampPct(valid.reduce((a, b) => a + b, 0) / valid.length));
            }
          }
        } else if (meta.id === 'codex') {
          const state = codexQuota[key] ?? codexQuota[file.name];
          if (state?.status === 'success' && Array.isArray(state.windows)) {
            for (const win of state.windows) {
              if (typeof win.usedPercent !== 'number') continue;
              const rem = clampPct(100 - win.usedPercent);
              if (win.id === 'primary') primarySamples.push(rem);
              else if (win.id === 'secondary') secondarySamples.push(rem);
            }
          }
        } else if (meta.id === 'devin') {
          const state = devinQuota[key] ?? devinQuota[file.name];
          if (state?.status === 'success' && Array.isArray(state.windows)) {
            for (const win of state.windows) {
              if (typeof win.remainingPercent !== 'number') continue;
              const rem = clampPct(win.remainingPercent);
              if (win.id === 'daily') primarySamples.push(rem);
              else if (win.id === 'weekly') secondarySamples.push(rem);
            }
          }
        }
      }

      const avg = (arr: number[]) =>
        arr.length > 0 ? clampPct(arr.reduce((sum, v) => sum + v, 0) / arr.length) : null;

      result.push({
        id: meta.id,
        label: meta.label,
        total: list.length,
        ready,
        reserved,
        disabled,
        loaded: Math.max(primarySamples.length, secondarySamples.length),
        primaryPct: avg(primarySamples),
        primaryLabel: meta.pLabel,
        secondaryPct: meta.sLabel ? avg(secondarySamples) : null,
        secondaryLabel: meta.sLabel,
      });
    }
    return result;
  }, [antigravityQuota, claudeQuota, codexQuota, devinQuota, files, reserveConfig]);

  if (pools.length === 0) return null;

  return (
    <section className={styles.wrapper} aria-label="Aggregate pool headroom">
      <div className={styles.metaBar}>
        <span className={styles.metaText}>
          Server quota poller{lastPollAt ? ` · last poll ${new Date(lastPollAt).toLocaleTimeString([], { hour12: false })}` : ''}
        </span>
        <Button variant="secondary" size="sm" onClick={() => void handlePollNow()} disabled={polling}>
          {polling ? 'Polling server...' : 'Poll Server Quotas'}
        </Button>
      </div>
      <div className={styles.strip}>
        {pools.map((pool) => {
          const burn = burnByProvider.get(pool.id);
          return (
            <div key={pool.id} className={styles.card}>
              <div className={styles.head}>
                <span className={styles.name}>{pool.label}</span>
                <span className={styles.counts}>
                  <span className={styles.countReady}>{pool.ready} ready</span>
                  {pool.reserved > 0 && (
                    <span className={styles.countReserved}> · {pool.reserved} reserved</span>
                  )}
                  {pool.disabled > 0 && (
                    <span className={styles.countMuted}> · {pool.disabled} off</span>
                  )}
                </span>
              </div>

              <div className={styles.bars}>
                <div className={styles.barRow}>
                  <span className={styles.barLabel}>{pool.primaryLabel}</span>
                  <div className={styles.track}>
                    <div
                      className={`${styles.fill} ${barTone(pool.primaryPct)}`}
                      style={{ width: `${pool.primaryPct ?? 0}%` }}
                    />
                  </div>
                  <span className={styles.barValue}>
                    {pool.primaryPct !== null ? `${pool.primaryPct}%` : '—'}
                  </span>
                </div>

                {pool.secondaryLabel && (
                  <div className={styles.barRow}>
                    <span className={styles.barLabel}>{pool.secondaryLabel}</span>
                    <div className={styles.track}>
                      <div
                        className={`${styles.fill} ${barTone(pool.secondaryPct)}`}
                        style={{ width: `${pool.secondaryPct ?? 0}%` }}
                      />
                    </div>
                    <span className={styles.barValue}>
                      {pool.secondaryPct !== null ? `${pool.secondaryPct}%` : '—'}
                    </span>
                  </div>
                )}
              </div>

              {burn && (
                <div className={styles.burnRow}>
                  <span>
                    Peak burn {burn.velocity_pct_per_hour.toFixed(1)}%/h
                  </span>
                  <span className={burn.survives_to_reset ? styles.countReady : styles.countReserved}>
                    {burn.survives_to_reset
                      ? 'Survives to reset'
                      : `ETA ${formatEta(burn.eta_to_reserve_seconds ?? burn.eta_to_zero_seconds)}`}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
