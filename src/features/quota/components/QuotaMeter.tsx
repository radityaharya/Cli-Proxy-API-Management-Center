/**
 * 额度水位条（原 QuotaProgressBar 的类型化后继）。
 *
 * dataviz 语法：细轨道退居背景，填充按剩余量三档着色（≥70 绿 / ≥30 琥珀 / <30 红），
 * percent === null 渲染空轨道 —— 未知不着色（Medium 类在 width 0 下不可见，行为与旧版一致）。
 * `index` 写入 `--meter-index`，供全页外衣做逐行入场级差；紧凑外衣不消费该变量。
 */

import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { InfoTip } from '@/components/ui/Tooltip';
import type { ResetDisplay } from '@/utils/quota';
import type { QuotaPacing } from '../pacing';
import styles from './QuotaPacing.module.scss';
import type { QuotaClassMap } from '../types';

export const QUOTA_PROGRESS_HIGH_THRESHOLD = 70;
export const QUOTA_PROGRESS_MEDIUM_THRESHOLD = 30;

export interface QuotaMeterProps {
  percent: number | null;
  classes: Pick<
    QuotaClassMap,
    'quotaBar' | 'quotaBarFill' | 'quotaBarFillHigh' | 'quotaBarFillMedium' | 'quotaBarFillLow'
  >;
  index?: number;
  pacing?: QuotaPacing | null;
  label?: string;
  resetDisplay?: ResetDisplay | null;
  reserveFloor?: number | null;
}

export function QuotaMeter({
  percent,
  classes,
  index,
  pacing,
  label,
  resetDisplay,
  reserveFloor,
}: QuotaMeterProps) {
  const { t, i18n } = useTranslation();
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const normalized = percent === null ? null : clamp(percent, 0, 100);
  const floor =
    typeof reserveFloor === 'number' && Number.isFinite(reserveFloor) && reserveFloor > 0
      ? clamp(reserveFloor, 0, 99)
      : null;
  const reserveReached = floor !== null && normalized !== null && normalized <= floor + 1e-6;
  const fillClass =
    normalized === null
      ? classes.quotaBarFillMedium
      : reserveReached
        ? classes.quotaBarFillLow
        : normalized >= QUOTA_PROGRESS_HIGH_THRESHOLD
          ? classes.quotaBarFillHigh
          : normalized >= QUOTA_PROGRESS_MEDIUM_THRESHOLD
            ? classes.quotaBarFillMedium
            : classes.quotaBarFillLow;
  const widthPercent = Math.round((normalized ?? 0) * 100) / 100;
  const style: CSSProperties & { '--meter-index'?: number } = { width: `${widthPercent}%` };
  if (index !== undefined) {
    style['--meter-index'] = index;
  }

  const bar = (
    <div className={classes.quotaBar}>
      <div className={`${classes.quotaBarFill} ${fillClass}`} style={style} />
    </div>
  );

  const reserveOverlay =
    floor !== null ? (
      <span
        aria-hidden="true"
        className={`${styles.reserveZone} ${reserveReached ? styles.reserveZoneReached : ''}`}
        data-quota-reserve-marker=""
        data-reserve-reached={reserveReached ? '' : undefined}
        style={{ '--reserve-marker': `${floor}%` } as CSSProperties}
      />
    ) : null;

  if (!pacing || normalized === null) {
    if (!reserveOverlay) return bar;
    return (
      <>
        <div className={styles.track}>
          {bar}
          {reserveOverlay}
        </div>
        {reserveReached && (
          <div className={`${styles.meta} ${styles.reserveLabelReached}`}>
            {t('quota_reserve.reached_inline', { floor })}
          </div>
        )}
      </>
    );
  }

  const number = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 1 });
  const status = t(`quota_management.pace_${pacing.status}`);
  const reset = [resetDisplay?.relative, resetDisplay?.absolute].filter(Boolean).join(' · ');

  return (
    <>
      <div className={styles.track}>
        {bar}
        {reserveOverlay}
        <span
          aria-hidden="true"
          className={styles.marker}
          data-quota-pace-marker=""
          style={{ '--pace-marker': `${pacing.timeLeftPercent}%` } as CSSProperties}
        />
      </div>
      <div className={styles.meta} data-pace-status={pacing.status}>
        {reserveReached ? (
          <span className={styles.reserveLabelReached}>
            {t('quota_reserve.reached_inline', { floor })}
          </span>
        ) : (
          status
        )}
        <InfoTip
          label={label ? `${label} · ${status}` : status}
          content={
            <span className={styles.details}>
              <strong>
                {t('quota_management.pace_quota_left', { percent: number.format(normalized) })}
              </strong>
              <span>
                {status} ·{' '}
                {t('quota_management.pace_time_left', {
                  percent: number.format(pacing.timeLeftPercent),
                })}
              </span>
              <span>
                {t(`quota_management.pace_budget_${pacing.unit}`, {
                  percent: number.format(pacing.budget),
                })}
              </span>
              {floor !== null && (
                <span>
                  {t('quota_reserve.floor_tip', { floor: number.format(floor) })}
                </span>
              )}
              {reset && <span>{t('quota_management.pace_reset', { reset })}</span>}
            </span>
          }
        />
      </div>
    </>
  );
}
