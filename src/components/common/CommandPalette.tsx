import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { alertsApi, authFilesApi, burnRateApi, supportsQuotaReserve } from '@/services/api';
import { apiClient } from '@/services/api/client';
import { triggerHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { useAuthStore, useNotificationStore } from '@/stores';
import type { AuthFileItem } from '@/types';
import { getErrorMessage } from '@/utils/helpers';
import styles from './CommandPalette.module.scss';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface PaletteItem {
  id: string;
  group: 'Navigate' | 'Actions' | 'Credentials';
  label: string;
  hint?: string;
  keywords?: string;
  run: () => void | Promise<void>;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate();
  const apiBase = useAuthStore((s) => s.apiBase);
  const showNotification = useNotificationStore((s) => s.showNotification);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [files, setFiles] = useState<AuthFileItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIndex(0);
    window.requestAnimationFrame(() => inputRef.current?.focus());
    let active = true;
    authFilesApi
      .list()
      .then((res) => {
        if (active) setFiles(res?.files ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open]);

  const setStrategy = useCallback(
    async (strategy: string) => {
      try {
        await apiClient.put('/config/routing/strategy', { value: strategy });
        showNotification(`Routing strategy switched to ${strategy}`, 'success');
      } catch (err) {
        showNotification(getErrorMessage(err), 'error');
      }
    },
    [showNotification]
  );

  const items = useMemo<PaletteItem[]>(() => {
    const go = (path: string) => () => {
      navigate(path);
      onClose();
    };

    const navItems: PaletteItem[] = [
      { id: 'nav-dashboard', group: 'Navigate', label: 'Dashboard', hint: '/dashboard', run: go('/dashboard') },
      { id: 'nav-quota', group: 'Navigate', label: 'Quota & Pool Headroom', hint: '/quota', run: go('/quota') },
      { id: 'nav-auth', group: 'Navigate', label: 'Credentials', hint: '/auth-files', run: go('/auth-files') },
      { id: 'nav-routing', group: 'Navigate', label: 'Routing Priority Board', hint: '/routing', run: go('/routing') },
      { id: 'nav-trace', group: 'Navigate', label: 'Live Routing Trace & Simulator', hint: '/routing?tab=trace', keywords: 'inspector debug skip reason simulate smoke test', run: go('/routing?tab=trace') },
      { id: 'nav-sessions', group: 'Navigate', label: 'Active Sticky Sessions', hint: '/routing?tab=sessions', keywords: 'prompt cache affinity unpin evict', run: go('/routing?tab=sessions') },
      { id: 'nav-fallbacks', group: 'Navigate', label: 'Fallbacks & Virtual Models', hint: '/routing?tab=fallbacks', keywords: 'reserve failover virtual alias auto', run: go('/routing?tab=fallbacks') },
      { id: 'nav-analytics', group: 'Navigate', label: 'Telemetry Analytics & USD ROI', hint: '/routing?tab=analytics', keywords: 'metrics tokens cache ttft bbolt postgres', run: go('/routing?tab=analytics') },
      { id: 'nav-keys', group: 'Navigate', label: 'Scoped Client API Keys', hint: '/routing?tab=keys', keywords: 'budget rpm tpm key token', run: go('/routing?tab=keys') },
      { id: 'nav-alerts', group: 'Navigate', label: 'Alerts, Proxies & Rollback', hint: '/routing?tab=alerts', keywords: 'ntfy gotify discord telegram prometheus metrics config rollback', run: go('/routing?tab=alerts') },
      { id: 'nav-models', group: 'Navigate', label: 'Models Catalog', hint: '/models', run: go('/models') },
      { id: 'nav-providers', group: 'Navigate', label: 'Providers', hint: '/ai-providers', run: go('/ai-providers') },
      { id: 'nav-plugins', group: 'Navigate', label: 'Plugins', hint: '/plugins', run: go('/plugins') },
      { id: 'nav-config', group: 'Navigate', label: 'Config Editor', hint: '/config', run: go('/config') },
      { id: 'nav-logs', group: 'Navigate', label: 'Server Logs', hint: '/logs', run: go('/logs') },
      { id: 'nav-system', group: 'Navigate', label: 'System', hint: '/system', run: go('/system') },
    ];

    const actionItems: PaletteItem[] = [
      {
        id: 'act-refresh',
        group: 'Actions',
        label: 'Refresh current view',
        hint: 'Reload data',
        run: () => {
          triggerHeaderRefresh();
          onClose();
        },
      },
      {
        id: 'act-copy-v1',
        group: 'Actions',
        label: 'Copy OpenAI /v1 endpoint URL',
        hint: apiBase ? `${apiBase.replace(/\/+$/, '')}/v1` : '/v1',
        run: async () => {
          const url = `${(apiBase || window.location.origin).replace(/\/+$/, '')}/v1`;
          try {
            await navigator.clipboard.writeText(url);
            showNotification(`Copied ${url}`, 'success');
          } catch {
            showNotification(url, 'info');
          }
          onClose();
        },
      },
      {
        id: 'act-strat-pace',
        group: 'Actions',
        label: 'Switch routing strategy → Pace-Aware',
        hint: 'Balance burn rate',
        run: async () => {
          await setStrategy('pace-aware');
          onClose();
        },
      },
      {
        id: 'act-strat-rr',
        group: 'Actions',
        label: 'Switch routing strategy → Round-Robin',
        hint: 'Even cycle',
        run: async () => {
          await setStrategy('round-robin');
          onClose();
        },
      },
      {
        id: 'act-poll-quotas',
        group: 'Actions',
        label: 'Poll all server quotas now',
        hint: 'Background quota poller',
        keywords: 'refresh burn rate forecast reset',
        run: async () => {
          try {
            const res = await burnRateApi.pollAllNow();
            showNotification(
              `Server polled ${res.polled_ok} account(s)${res.polled_error > 0 ? ` (${res.polled_error} err)` : ''}`,
              res.polled_error > 0 ? 'warning' : 'success'
            );
            triggerHeaderRefresh();
          } catch (err) {
            showNotification(getErrorMessage(err), 'error');
          }
          onClose();
        },
      },
      {
        id: 'act-test-alert',
        group: 'Actions',
        label: 'Send test webhook alert',
        hint: 'Verify configured webhooks',
        run: async () => {
          try {
            const res = await alertsApi.sendTest();
            showNotification(
              res.sent > 0 ? `Sent test alert to ${res.sent} webhook(s)` : 'No enabled webhooks configured',
              res.sent > 0 ? 'success' : 'warning'
            );
          } catch (err) {
            showNotification(getErrorMessage(err), 'error');
          }
          onClose();
        },
      },
    ];

    const credItems: PaletteItem[] = [];
    for (const f of files.slice(0, 60)) {
      const name = f.name;
      const isDisabled = Boolean(f.disabled || String(f.status ?? '').toLowerCase() === 'disabled');
      const provider = String(f.provider || f.type || '');
      credItems.push({
        id: `cred-toggle-${name}`,
        group: 'Credentials',
        label: `${isDisabled ? 'Enable' : 'Disable'} ${name}`,
        hint: `${provider}${isDisabled ? ' · off' : ' · active'}`,
        keywords: `${provider} credential account toggle`,
        run: async () => {
          try {
            await authFilesApi.setStatus(name, !isDisabled);
            showNotification(`${isDisabled ? 'Enabled' : 'Disabled'} ${name}`, 'success');
            triggerHeaderRefresh();
          } catch (err) {
            showNotification(getErrorMessage(err), 'error');
          }
          onClose();
        },
      });
      const isDraining = f.draining === true;
      credItems.push({
        id: `cred-drain-${name}`,
        group: 'Credentials',
        label: `${isDraining ? 'Stop draining' : 'Drain'} ${name}`,
        hint: `${provider}${isDraining ? ' · draining' : ' · graceful off'}`,
        keywords: `${provider} drain credential graceful disable`,
        run: async () => {
          try {
            await authFilesApi.patchFields(name, { draining: !isDraining });
            showNotification(
              `${!isDraining ? 'Draining' : 'Cancelled drain for'} ${name}`,
              'success'
            );
            triggerHeaderRefresh();
          } catch (err) {
            showNotification(getErrorMessage(err), 'error');
          }
          onClose();
        },
      });
      if (supportsQuotaReserve(provider)) {
        const bypassed = f.quotaReserveOverride === true || f.quotaReserve?.bypassed === true;
        credItems.push({
          id: `cred-bypass-${name}`,
          group: 'Credentials',
          label: `${bypassed ? 'Restore reserve floor' : 'Bypass reserve floor'} · ${name}`,
          hint: provider,
          keywords: `${provider} quota reserve override`,
          run: async () => {
            try {
              await authFilesApi.patchFields(name, {
                quota_reserve_override: !bypassed,
              });
              showNotification(
                `${!bypassed ? 'Bypassed' : 'Restored'} reserve floor for ${name}`,
                'success'
              );
              triggerHeaderRefresh();
            } catch (err) {
              showNotification(getErrorMessage(err), 'error');
            }
            onClose();
          },
        });
      }
    }

    return [...navItems, ...actionItems, ...credItems];
  }, [apiBase, files, navigate, onClose, setStrategy, showNotification]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 18);
    const tokens = q.split(/\s+/).filter(Boolean);
    return items
      .filter((item) => {
        const hay = `${item.group} ${item.label} ${item.hint ?? ''} ${item.keywords ?? ''}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 24);
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      void filtered[selectedIndex].run();
    }
  };

  return (
    <div className={styles.backdrop} onMouseDown={onClose} role="dialog" aria-modal="true" aria-label="Command palette">
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        <div className={styles.inputRow}>
          <input
            ref={inputRef}
            type="text"
            className={styles.searchInput}
            placeholder="Jump to page, switch strategy, toggle credential..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className={styles.kbd}>ESC</kbd>
        </div>

        <div className={styles.list}>
          {filtered.length === 0 ? (
            <div className={styles.empty}>No matching commands</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={`${styles.item} ${idx === selectedIndex ? styles.itemActive : ''}`}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => void item.run()}
              >
                <span className={styles.groupTag}>{item.group}</span>
                <span className={styles.label}>{item.label}</span>
                {item.hint && <span className={styles.hint}>{item.hint}</span>}
              </button>
            ))
          )}
        </div>
        <div className={styles.footer}>
          <span>↑↓ navigate · ↵ run</span>
          <span>esc close</span>
        </div>
      </div>
    </div>
  );
}
