import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { authFilesApi } from '@/services/api/authFiles';
import {
  clampReservePercent,
  quotaReserveApi,
  resolveAccountReserve,
  type QuotaReserveConfig,
} from '@/services/api/quotaReserve';
import { useNotificationStore } from '@/stores';
import type { AuthFileItem } from '@/types/authFile';
import { getErrorMessage } from '@/utils/helpers';
import styles from './QuotaReserveControls.module.scss';

export interface GlobalQuotaReserveBarProps {
  config: QuotaReserveConfig;
  disabled?: boolean;
  onSaved: (next: QuotaReserveConfig) => void;
}

export function GlobalQuotaReserveBar({
  config,
  disabled = false,
  onSaved,
}: GlobalQuotaReserveBarProps) {
  const { t } = useTranslation();
  const id = useId();
  const showNotification = useNotificationStore((state) => state.showNotification);
  const [enabled, setEnabled] = useState(config.enabled);
  const [sessionInput, setSessionInput] = useState(String(config.sessionMinRemainingPercent));
  const [weeklyInput, setWeeklyInput] = useState(String(config.weeklyMinRemainingPercent));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEnabled(config.enabled);
    setSessionInput(String(config.sessionMinRemainingPercent));
    setWeeklyInput(String(config.weeklyMinRemainingPercent));
  }, [config.enabled, config.sessionMinRemainingPercent, config.weeklyMinRemainingPercent]);

  const parsedSession = clampReservePercent(sessionInput === '' ? 0 : Number(sessionInput));
  const parsedWeekly = clampReservePercent(weeklyInput === '' ? 0 : Number(weeklyInput));
  const dirty =
    enabled !== config.enabled ||
    parsedSession !== config.sessionMinRemainingPercent ||
    parsedWeekly !== config.weeklyMinRemainingPercent;

  const persist = async (next: QuotaReserveConfig) => {
    setSaving(true);
    try {
      await quotaReserveApi.update(next);
      onSaved(next);
      showNotification(t('quota_reserve.saved'), 'success');
    } catch (err: unknown) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = (nextEnabled: boolean) => {
    setEnabled(nextEnabled);
    void persist({
      enabled: nextEnabled,
      sessionMinRemainingPercent: parsedSession,
      weeklyMinRemainingPercent: parsedWeekly,
    });
  };

  const handleSave = () => {
    void persist({
      enabled,
      sessionMinRemainingPercent: parsedSession,
      weeklyMinRemainingPercent: parsedWeekly,
    });
  };

  return (
    <section
      className={styles.globalBar}
      aria-label={t('quota_reserve.title')}
      data-quota-reserve-bar=""
    >
      <div className={styles.globalLead}>
        <ToggleSwitch
          checked={enabled}
          disabled={disabled || saving}
          onChange={handleToggle}
          ariaLabel={t('quota_reserve.enable_toggle')}
        />
        <div className={styles.globalTitleWrap}>
          <span className={styles.globalTitle}>{t('quota_reserve.title')}</span>
          <span className={styles.globalHint}>{t('quota_reserve.subtitle')}</span>
        </div>
      </div>

      <div className={styles.globalControls}>
        <label className={styles.field} htmlFor={`${id}-5h`}>
          <span>{t('quota_reserve.floor_5h')}</span>
          <span className={styles.inputWrap}>
            <input
              id={`${id}-5h`}
              className={styles.numberInput}
              type="number"
              inputMode="decimal"
              min={0}
              max={99}
              step={1}
              value={sessionInput}
              disabled={disabled || saving}
              onChange={(event) => setSessionInput(event.target.value)}
            />
            <span className={styles.unit}>%</span>
          </span>
        </label>

        <label className={styles.field} htmlFor={`${id}-weekly`}>
          <span>{t('quota_reserve.floor_weekly')}</span>
          <span className={styles.inputWrap}>
            <input
              id={`${id}-weekly`}
              className={styles.numberInput}
              type="number"
              inputMode="decimal"
              min={0}
              max={99}
              step={1}
              value={weeklyInput}
              disabled={disabled || saving}
              onChange={(event) => setWeeklyInput(event.target.value)}
            />
            <span className={styles.unit}>%</span>
          </span>
        </label>

        <Button
          size="sm"
          variant={dirty ? 'primary' : 'secondary'}
          disabled={disabled || saving || !dirty}
          loading={saving}
          onClick={handleSave}
        >
          {t('common.save')}
        </Button>
      </div>
    </section>
  );
}

export function AccountReserveBadge({
  file,
  globalConfig,
}: {
  file: AuthFileItem;
  globalConfig?: QuotaReserveConfig | null;
}) {
  const { t } = useTranslation();
  const reserve = resolveAccountReserve(file, globalConfig);

  if (reserve.blocked) {
    return (
      <span
        className={`${styles.badge} ${styles.badgeStopped}`}
        title={reserve.blockMessage || t('quota_reserve.status_stopped')}
        data-quota-reserve-badge="stopped"
      >
        {reserve.blockWindow
          ? t('quota_reserve.badge_stopped_window', { window: reserve.blockWindow })
          : t('quota_reserve.status_stopped')}
      </span>
    );
  }
  if (reserve.bypassed) {
    return (
      <span
        className={`${styles.badge} ${styles.badgeBypassed}`}
        title={t('quota_reserve.bypass_hint')}
        data-quota-reserve-badge="bypassed"
      >
        {t('quota_reserve.badge_bypassed')}
      </span>
    );
  }
  if (reserve.sessionOverride !== null || reserve.weeklyOverride !== null) {
    return (
      <span
        className={`${styles.badge} ${styles.badgeCustom}`}
        title={t('quota_reserve.badge_custom_hint', {
          session: reserve.sessionFloor,
          weekly: reserve.weeklyFloor,
        })}
        data-quota-reserve-badge="custom"
      >
        {t('quota_reserve.badge_custom', {
          session: reserve.sessionFloor,
          weekly: reserve.weeklyFloor,
        })}
      </span>
    );
  }
  return null;
}

export interface AccountReserveControlsProps {
  file: AuthFileItem;
  globalConfig?: QuotaReserveConfig | null;
  disabled?: boolean;
  onUpdated?: () => void | Promise<void>;
}

export function AccountReserveControls({
  file,
  globalConfig,
  disabled = false,
  onUpdated,
}: AccountReserveControlsProps) {
  const { t } = useTranslation();
  const id = useId();
  const showNotification = useNotificationStore((state) => state.showNotification);
  const reserve = resolveAccountReserve(file, globalConfig);

  const [sessionDraft, setSessionDraft] = useState(
    reserve.sessionOverride === null ? '' : String(reserve.sessionOverride)
  );
  const [weeklyDraft, setWeeklyDraft] = useState(
    reserve.weeklyOverride === null ? '' : String(reserve.weeklyOverride)
  );
  const [bypassed, setBypassed] = useState(reserve.bypassed);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSessionDraft(reserve.sessionOverride === null ? '' : String(reserve.sessionOverride));
    setWeeklyDraft(reserve.weeklyOverride === null ? '' : String(reserve.weeklyOverride));
    setBypassed(reserve.bypassed);
  }, [reserve.sessionOverride, reserve.weeklyOverride, reserve.bypassed]);

  const parseDraft = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (trimmed === '') return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return null;
    return clampReservePercent(num);
  };

  const nextSession = parseDraft(sessionDraft);
  const nextWeekly = parseDraft(weeklyDraft);
  const floorsDirty =
    nextSession !== reserve.sessionOverride || nextWeekly !== reserve.weeklyOverride;
  const hasCustom = reserve.sessionOverride !== null || reserve.weeklyOverride !== null;

  const patchAccount = async (patch: {
    quota_reserve_5h_percent?: number | null;
    quota_reserve_weekly_percent?: number | null;
    quota_reserve_override?: boolean | null;
  }) => {
    setSaving(true);
    try {
      await authFilesApi.patchFields(file.name, patch);
      await onUpdated?.();
      showNotification(t('quota_reserve.account_saved'), 'success');
    } catch (err: unknown) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBypass = (nextBypass: boolean) => {
    setBypassed(nextBypass);
    void patchAccount({ quota_reserve_override: nextBypass ? true : null });
  };

  const handleSaveFloors = () => {
    void patchAccount({
      quota_reserve_5h_percent: nextSession,
      quota_reserve_weekly_percent: nextWeekly,
    });
  };

  const handleClearOverrides = () => {
    setSessionDraft('');
    setWeeklyDraft('');
    void patchAccount({
      quota_reserve_5h_percent: null,
      quota_reserve_weekly_percent: null,
    });
  };

  const sessionPlaceholder = globalConfig?.enabled
    ? String(globalConfig.sessionMinRemainingPercent)
    : '0';
  const weeklyPlaceholder = globalConfig?.enabled
    ? String(globalConfig.weeklyMinRemainingPercent)
    : '0';

  return (
    <div className={styles.accountBox} data-account-reserve-controls="">
      <div className={styles.accountHead}>
        <span className={styles.accountTitle}>
          {t('quota_reserve.account_title')}
          <AccountReserveBadge file={file} globalConfig={globalConfig} />
        </span>
        <span className={styles.bypassWrap}>
          <span>{t('quota_reserve.bypass_label')}</span>
          <ToggleSwitch
            checked={bypassed}
            disabled={disabled || saving}
            onChange={handleToggleBypass}
            ariaLabel={t('quota_reserve.bypass_label')}
          />
        </span>
      </div>

      <div className={styles.accountRow}>
        <label className={styles.field} htmlFor={`${id}-acct-5h`}>
          <span>{t('quota_reserve.floor_5h')}</span>
          <span className={styles.inputWrap}>
            <input
              id={`${id}-acct-5h`}
              className={styles.numberInput}
              type="number"
              inputMode="decimal"
              min={0}
              max={99}
              step={1}
              placeholder={sessionPlaceholder}
              value={sessionDraft}
              disabled={disabled || saving}
              onChange={(event) => setSessionDraft(event.target.value)}
            />
            <span className={styles.unit}>%</span>
          </span>
        </label>

        <label className={styles.field} htmlFor={`${id}-acct-weekly`}>
          <span>{t('quota_reserve.floor_weekly')}</span>
          <span className={styles.inputWrap}>
            <input
              id={`${id}-acct-weekly`}
              className={styles.numberInput}
              type="number"
              inputMode="decimal"
              min={0}
              max={99}
              step={1}
              placeholder={weeklyPlaceholder}
              value={weeklyDraft}
              disabled={disabled || saving}
              onChange={(event) => setWeeklyDraft(event.target.value)}
            />
            <span className={styles.unit}>%</span>
          </span>
        </label>

        <Button
          size="sm"
          variant={floorsDirty ? 'primary' : 'secondary'}
          disabled={disabled || saving || !floorsDirty}
          loading={saving}
          onClick={handleSaveFloors}
        >
          {t('common.save')}
        </Button>

        {hasCustom && (
          <button
            type="button"
            className={styles.resetLink}
            disabled={disabled || saving}
            onClick={handleClearOverrides}
          >
            {t('quota_reserve.use_global')}
          </button>
        )}
      </div>
    </div>
  );
}
