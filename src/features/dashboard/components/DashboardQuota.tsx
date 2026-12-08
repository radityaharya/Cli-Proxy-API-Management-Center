import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuotaStore } from '@/stores';
import type { AuthFileItem } from '@/types';
import { useNow } from '@/hooks/useNow';
import { buildResetDisplay } from '@/utils/quota';
import { getQuotaCacheKey } from '@/utils/quota/identity';
import { Button } from '@/components/ui/Button';
import { IconRefreshCw } from '@/components/ui/icons';
import { classifyQuotaFiles, paginate } from '@/features/quota/logic';
import { QUOTA_ADAPTERS, getQuotaMap } from '@/features/quota/providers';
import { getQuotaPacing } from '@/features/quota/pacing';
import { useQuotaBatchLoader } from '@/features/quota/hooks/useQuotaBatchLoader';
import { QuotaMeter } from '@/features/quota/components/QuotaMeter';
import { AccountReserveBadge } from '@/features/quota/components/QuotaReserveControls';
import { resolveAccountReserve } from '@/services/api/quotaReserve';
import quotaStyles from '@/features/quota/components/QuotaBody.module.scss';
import styles from '../dashboard.module.scss';

const classes = {
  quotaBar: quotaStyles.quotaBar,
  quotaBarFill: quotaStyles.quotaBarFill,
  quotaBarFillHigh: quotaStyles.quotaBarFillHigh,
  quotaBarFillMedium: quotaStyles.quotaBarFillMedium,
  quotaBarFillLow: quotaStyles.quotaBarFillLow,
};
const DASHBOARD_QUOTA_PAGE_SIZE = 6;
const primaryWindowIds = new Set(['five-hour', 'seven-day', 'weekly', 'monthly']);

export function DashboardQuota({ files }: { files: AuthFileItem[] | null }) {
  const { t, i18n } = useTranslation();
  const claudeQuota = useQuotaStore((state) => state.claudeQuota);
  const codexQuota = useQuotaStore((state) => state.codexQuota);
  const { batchLoading, loadQuota } = useQuotaBatchLoader();
  const [page, setPage] = useState(1);
  const entries = useMemo(
    () =>
      classifyQuotaFiles(files ?? []).filter(({ type }) => type === 'claude' || type === 'codex'),
    [files]
  );
  const { pageItems, currentPage, totalPages } = useMemo(
    () => paginate(entries, page, DASHBOARD_QUOTA_PAGE_SIZE),
    [entries, page]
  );
  const now = useNow(pageItems.length > 0);

  useEffect(() => {
    if (batchLoading) return;
    const missing = pageItems.filter(
      ({ type, file }) => !getQuotaMap(QUOTA_ADAPTERS[type])[getQuotaCacheKey(file)]
    );
    if (missing.length) void loadQuota(missing);
  }, [batchLoading, loadQuota, pageItems]);

  if (!files) return null;

  return (
    <section className={styles.panel}>
      <header className={styles.quotaHeader}>
        <h2 className={styles.panelTitle}>{t('dashboard.quota_title')}</h2>
        {entries.length > 0 && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadQuota(pageItems)}
            disabled={batchLoading}
          >
            <IconRefreshCw size={14} aria-hidden />
            {t('common.refresh')}
          </Button>
        )}
      </header>
      {entries.length === 0 ? (
        <p className={styles.panelMeta}>{t('dashboard.quota_empty')}</p>
      ) : (
        <ul className={styles.quotaList}>
          {pageItems.map(({ type, file }) => {
            const key = getQuotaCacheKey(file);
            const quota = (type === 'claude' ? claudeQuota : codexQuota)[key];
            const windows =
              quota?.windows?.filter((window) => primaryWindowIds.has(window.id)) ?? [];
            const stale = quota && 'stale' in quota && quota.stale;
            const reserve = resolveAccountReserve(file);
            return (
              <li className={styles.quotaAccount} key={`${type}:${key}`}>
                <div className={styles.quotaIdentity}>
                  <strong title={file.name}>{file.email?.trim() || file.name}</strong>
                  <span>{t(`providersPage.providerNames.${type}`)}</span>
                  <AccountReserveBadge file={file} />
                </div>
                {windows.length > 0 ? (
                  <div className={styles.quotaWindows}>
                    {windows.map((window, index) => {
                      const remaining =
                        window.usedPercent === null
                          ? null
                          : Math.max(0, Math.min(100, 100 - window.usedPercent));
                      const label = window.labelKey ? t(window.labelKey) : window.label;
                      const floor = reserve.bypassed
                        ? null
                        : window.id === 'five-hour' ||
                            (window.periodHours != null && window.periodHours < 24)
                          ? reserve.sessionFloor
                          : reserve.weeklyFloor;
                      return (
                        <div className={styles.quotaWindow} key={window.id}>
                          <div className={styles.quotaWindowHeader}>
                            <span>{label}</span>
                            <strong>
                              {remaining === null ? '—' : `${Math.round(remaining)}%`}
                            </strong>
                          </div>
                          <QuotaMeter
                            classes={classes}
                            percent={remaining}
                            index={index}
                            label={label}
                            reserveFloor={floor}
                            pacing={
                              stale
                                ? null
                                : getQuotaPacing(
                                    remaining,
                                    window.resetAtMs,
                                    window.periodHours,
                                    now
                                  )
                            }
                            resetDisplay={buildResetDisplay(
                              window.resetLabel,
                              window.resetAtMs,
                              now,
                              i18n.resolvedLanguage
                            )}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className={styles.panelMeta}>
                    {!quota || quota.status === 'loading'
                      ? t('common.loading')
                      : t('dashboard.health_unavailable')}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <footer className={styles.quotaHeader}>
        <Link className={styles.panelLink} to="/quota">
          {t('nav.quota_management')}
        </Link>
        {totalPages > 1 && (
          <div className={styles.actions}>
            <Button
              size="sm"
              variant="ghost"
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
            >
              {t('auth_files.pagination_prev')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={currentPage === totalPages}
              onClick={() => setPage(currentPage + 1)}
            >
              {t('auth_files.pagination_next')}
            </Button>
          </div>
        )}
      </footer>
    </section>
  );
}
