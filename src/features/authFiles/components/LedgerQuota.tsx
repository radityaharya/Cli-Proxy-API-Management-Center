/** Inline quota summary for a credentials row: remaining %, pacing and reset per window. */

import { useTranslation } from 'react-i18next';
import { useNow } from '@/hooks/useNow';
import { useQuotaStore } from '@/stores';
import type { AuthFileItem } from '@/types';
import { buildResetDisplay } from '@/utils/quota';
import { getQuotaCacheKey } from '@/utils/quota/identity';
import { resolveQuotaProviderType } from '@/features/quota/logic';
import { getQuotaPacing } from '@/features/quota/pacing';
import { resolveAccountReserve } from '@/services/api/quotaReserve';
import { QuotaMeter } from '@/features/quota/components/QuotaMeter';
import quotaStyles from '@/features/quota/components/QuotaBody.module.scss';
import styles from './LedgerQuota.module.scss';

const classes = {
  quotaBar: quotaStyles.quotaBar,
  quotaBarFill: quotaStyles.quotaBarFill,
  quotaBarFillHigh: quotaStyles.quotaBarFillHigh,
  quotaBarFillMedium: quotaStyles.quotaBarFillMedium,
  quotaBarFillLow: quotaStyles.quotaBarFillLow,
};
const primaryWindowIds = new Set(['five-hour', 'seven-day', 'weekly', 'monthly']);

export function LedgerQuota({ file, stale: inactive }: { file: AuthFileItem; stale: boolean }) {
  const { t, i18n } = useTranslation();
  const type = resolveQuotaProviderType(file);
  const claudeQuota = useQuotaStore((state) => state.claudeQuota);
  const codexQuota = useQuotaStore((state) => state.codexQuota);
  const supported = type === 'claude' || type === 'codex';
  const now = useNow(supported);

  if (!supported) return <div className={styles.root} aria-hidden />;

  const quota = (type === 'claude' ? claudeQuota : codexQuota)[getQuotaCacheKey(file)];
  const windows = quota?.windows?.filter((window) => primaryWindowIds.has(window.id)) ?? [];
  const stale = Boolean(quota && 'stale' in quota && quota.stale);

  if (windows.length === 0) {
    const loading = !quota || quota.status === 'loading';
    return (
      <div className={styles.root}>
        <span className={styles.muted}>
          {loading ? t('common.loading') : t('dashboard.health_unavailable')}
        </span>
      </div>
    );
  }

  const reserve = resolveAccountReserve(file);

  return (
    <div className={`${styles.root} ${inactive ? styles.inactive : ''}`}>
      {windows.slice(0, 2).map((window, index) => {
        const remaining =
          window.usedPercent === null ? null : Math.max(0, Math.min(100, 100 - window.usedPercent));
        const label = window.labelKey ? t(window.labelKey) : window.label;
        const pacing = stale
          ? null
          : getQuotaPacing(remaining, window.resetAtMs, window.periodHours, now);
        const reset = buildResetDisplay(
          window.resetLabel,
          window.resetAtMs,
          now,
          i18n.resolvedLanguage
        );
        const floor = reserve.bypassed
          ? null
          : window.id === 'five-hour' || (window.periodHours != null && window.periodHours < 24)
            ? reserve.sessionFloor
            : reserve.weeklyFloor;
        return (
          <div className={styles.window} key={window.id}>
            <div className={styles.windowHead}>
              <span>{label}</span>
              <strong>{remaining === null ? '—' : `${Math.round(remaining)}%`}</strong>
            </div>
            <QuotaMeter
              classes={classes}
              percent={remaining}
              index={index}
              label={label}
              pacing={pacing}
              resetDisplay={reset}
              reserveFloor={floor}
            />
          </div>
        );
      })}
    </div>
  );
}
