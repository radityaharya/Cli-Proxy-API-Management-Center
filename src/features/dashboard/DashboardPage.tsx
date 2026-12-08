import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { InfoTip } from '@/components/ui/Tooltip';
import { useHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { formatCompactNumber, formatPercent } from '@/utils/format';
import { useDashboardOverview } from './hooks/useDashboardOverview';
import { DashboardQuota } from './components/DashboardQuota';
import { Meter } from './components/Meter';
import { Sparkline } from './components/Sparkline';
import { ThroughputChart } from './components/ThroughputChart';
import { providerLabel, splitWindowMinutes } from './utils';
import styles from './dashboard.module.scss';

const DASH = '—';

export function DashboardPage() {
  const { t } = useTranslation();

  const { connected, counts, traffic, providers, credentials, authFiles, refresh } =
    useDashboardOverview();

  useHeaderRefresh(refresh, connected);

  const windowLabel = useMemo(() => {
    if (traffic.windowMinutes <= 0) return DASH;
    const { hours, minutes } = splitWindowMinutes(traffic.windowMinutes);
    if (hours === 0) return t('dashboard.window_m', { minutes });
    if (minutes === 0) return t('dashboard.window_h', { hours });
    return t('dashboard.window_hm', { hours, minutes });
  }, [traffic.windowMinutes, t]);

  const unknownProviderLabel = t('dashboard.provider_unknown');
  const stats = [
    {
      label: t('dashboard.hero_requests_label'),
      value: connected ? formatCompactNumber(traffic.total) : DASH,
    },
    {
      label: t('dashboard.success_rate'),
      value: traffic.successRate === null ? DASH : formatPercent(traffic.successRate),
    },
    {
      label: t('dashboard.stat_credentials'),
      value: credentials ? credentials.total.toLocaleString() : DASH,
    },
    {
      label: t('dashboard.stat_provider_keys'),
      value: counts.providerKeys === null ? DASH : counts.providerKeys.toLocaleString(),
      info: t('dashboard.stat_provider_keys_hint'),
    },
    {
      label: t('dashboard.stat_models'),
      value: counts.models === null ? DASH : counts.models.toLocaleString(),
      info: t('dashboard.stat_models_hint'),
    },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <h1>{t('nav.dashboard')}</h1>
        <div className={styles.actions}>
          <Link to="/quota" className="btn btn-secondary">
            {t('nav.quota_management')}
          </Link>
          <Link to="/logs" className="btn btn-secondary">
            {t('dashboard.cta_inspect_logs')}
          </Link>
        </div>
      </header>

      <section className={styles.statsRow} aria-label={t('dashboard.stats_aria')}>
        {stats.map(({ label, value, info }) => (
          <article className={styles.statTile} key={label}>
            <div className={styles.statLabelRow}>
              <span className={styles.statLabel}>{label}</span>
              {info && <InfoTip content={info} label={label} />}
            </div>
            <strong className={styles.statValue}>{value}</strong>
          </article>
        ))}
      </section>

      <DashboardQuota files={authFiles} />

      <div className={styles.overview}>
        <section className={styles.panel}>
          <header className={styles.panelHead}>
            <h2 className={styles.panelTitle}>{t('dashboard.traffic_title')}</h2>
            {traffic.windowMinutes > 0 && (
              <span className={styles.panelMeta}>
                {t('dashboard.hero_window_meta', { window: windowLabel })}
              </span>
            )}
          </header>
          <ThroughputChart traffic={traffic} />
        </section>
        <section className={styles.panel}>
          <header className={styles.panelHead}>
            <h2 className={styles.panelTitle}>{t('dashboard.health_title')}</h2>
          </header>
          {!credentials || credentials.total === 0 ? (
            <p className={styles.emptyNote}>{t('dashboard.health_empty')}</p>
          ) : (
            <>
              <div className={styles.healthBar}>
                {credentials.active > 0 && (
                  <span
                    className={`${styles.healthSegment} ${styles.healthActive}`}
                    style={{ flexGrow: credentials.active }}
                  />
                )}
                {credentials.unavailable > 0 && (
                  <span
                    className={`${styles.healthSegment} ${styles.healthUnavailable}`}
                    style={{ flexGrow: credentials.unavailable }}
                  />
                )}
                {credentials.disabled > 0 && (
                  <span
                    className={`${styles.healthSegment} ${styles.healthDisabled}`}
                    style={{ flexGrow: credentials.disabled }}
                  />
                )}
              </div>
              <ul className={styles.healthLegend}>
                <li>
                  <i className={`${styles.healthKey} ${styles.healthActive}`} aria-hidden="true" />
                  {t('dashboard.health_active')}
                  <b>{credentials.active.toLocaleString()}</b>
                </li>
                <li>
                  <i
                    className={`${styles.healthKey} ${styles.healthUnavailable}`}
                    aria-hidden="true"
                  />
                  {t('dashboard.health_unavailable')}
                  <b>{credentials.unavailable.toLocaleString()}</b>
                </li>
                <li>
                  <i
                    className={`${styles.healthKey} ${styles.healthDisabled}`}
                    aria-hidden="true"
                  />
                  {t('dashboard.health_disabled')}
                  <b>{credentials.disabled.toLocaleString()}</b>
                </li>
              </ul>
              <div className={styles.typeBreakdown}>
                <span className={styles.typeBreakdownLabel}>{t('dashboard.health_by_type')}</span>
                <ul className={styles.typeList}>
                  {credentials.byType.map((entry) => (
                    <li key={entry.type} className={styles.typeChip}>
                      {providerLabel(entry.type, unknownProviderLabel)}
                      <b>{entry.count.toLocaleString()}</b>
                    </li>
                  ))}
                </ul>
              </div>
              <Link to="/auth-files" className={styles.panelLink}>
                {t('dashboard.health_link')}{' '}
                <span className={styles.linkArrow} aria-hidden="true">
                  →
                </span>
              </Link>
            </>
          )}
        </section>
      </div>

      <section className={styles.panel}>
        <header className={styles.panelHead}>
          <h2 className={styles.panelTitle}>{t('dashboard.fleet_title')}</h2>
        </header>
        {providers.length === 0 ? (
          <p className={styles.emptyNote}>{t('dashboard.fleet_empty')}</p>
        ) : (
          <ul className={styles.fleetList}>
            {providers.map((provider) => (
              <li key={provider.id} className={styles.fleetRow}>
                <div className={styles.fleetIdentity}>
                  <span className={styles.fleetName}>
                    {providerLabel(provider.id, unknownProviderLabel)}
                  </span>
                  <span className={styles.fleetMeta}>
                    {t('dashboard.fleet_credentials', { value: provider.credentials })}
                  </span>
                </div>
                <Sparkline
                  points={provider.buckets.map((bucket) => bucket.success + bucket.failed)}
                  ariaLabel={t('dashboard.fleet_spark_label', {
                    provider: providerLabel(provider.id, unknownProviderLabel),
                  })}
                  className={styles.fleetSpark}
                />
                <div className={styles.fleetNumbers}>
                  <span className={styles.fleetTotal}>{provider.total.toLocaleString()}</span>
                  <span className={styles.fleetTotalLabel}>{t('dashboard.fleet_requests')}</span>
                </div>
                <div className={styles.fleetRate}>
                  <span className={styles.fleetRateValue}>
                    {provider.successRate === null ? DASH : formatPercent(provider.successRate)}
                  </span>
                  <Meter
                    value={provider.successRate}
                    ariaLabel={t('dashboard.success_rate')}
                    className={styles.fleetMeter}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
