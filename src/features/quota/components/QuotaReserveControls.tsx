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
  type QuotaReserveSchedule,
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
  const [relaxInput, setRelaxInput] = useState(String(config.autoRelaxBeforeResetMinutes ?? 0));
  const [schedules, setSchedules] = useState<QuotaReserveSchedule[]>(config.schedules ?? []);
  const [schedulesOpen, setSchedulesOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEnabled(config.enabled);
    setSessionInput(String(config.sessionMinRemainingPercent));
    setWeeklyInput(String(config.weeklyMinRemainingPercent));
    setRelaxInput(String(config.autoRelaxBeforeResetMinutes ?? 0));
    setSchedules(config.schedules ?? []);
  }, [
    config.enabled,
    config.sessionMinRemainingPercent,
    config.weeklyMinRemainingPercent,
    config.autoRelaxBeforeResetMinutes,
    config.schedules,
  ]);

  const parsedSession = clampReservePercent(sessionInput === '' ? 0 : Number(sessionInput));
  const parsedWeekly = clampReservePercent(weeklyInput === '' ? 0 : Number(weeklyInput));
  const parsedRelax = Math.max(0, Math.min(360, Math.round(Number(relaxInput || 0) || 0)));
  const schedulesDirty = JSON.stringify(schedules) !== JSON.stringify(config.schedules ?? []);
  const dirty =
    enabled !== config.enabled ||
    parsedSession !== config.sessionMinRemainingPercent ||
    parsedWeekly !== config.weeklyMinRemainingPercent ||
    parsedRelax !== (config.autoRelaxBeforeResetMinutes ?? 0) ||
    schedulesDirty;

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
      autoRelaxBeforeResetMinutes: parsedRelax,
      schedules,
    });
  };

  const handleSave = () => {
    void persist({
      enabled,
      sessionMinRemainingPercent: parsedSession,
      weeklyMinRemainingPercent: parsedWeekly,
      autoRelaxBeforeResetMinutes: parsedRelax,
      schedules,
    });
  };

  const addSchedule = () => {
    setSchedules((prev) => [
      ...prev,
      {
        name: `schedule-${prev.length + 1}`,
        days: ['mon', 'tue', 'wed', 'thu', 'fri'],
        'start-hour': 9,
        'end-hour': 18,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        'session-min-remaining-percent': 15,
        'weekly-min-remaining-percent': 10,
      },
    ]);
    setSchedulesOpen(true);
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

        <label className={styles.field} htmlFor={`${id}-relax`} title="Auto-relax reserve floor to 0% within N minutes before window reset">
          <span>Pre-reset relax</span>
          <span className={styles.inputWrap}>
            <input
              id={`${id}-relax`}
              className={styles.numberInput}
              type="number"
              inputMode="numeric"
              min={0}
              max={360}
              step={5}
              value={relaxInput}
              disabled={disabled || saving}
              onChange={(event) => setRelaxInput(event.target.value)}
            />
            <span className={styles.unit}>m</span>
          </span>
        </label>

        <Button
          size="sm"
          variant="ghost"
          disabled={disabled || saving}
          onClick={() => setSchedulesOpen((prev) => !prev)}
        >
          Schedules{schedules.length > 0 ? ` (${schedules.length})` : ''}
        </Button>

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

      {schedulesOpen && (
        <div className={styles.schedulesBox}>
          <div className={styles.schedulesHead}>
            <span className={styles.globalHint}>
              Time-of-day reserve overrides (active schedule overrides default floors)
            </span>
            <Button size="sm" variant="secondary" disabled={disabled || saving} onClick={addSchedule}>
              + Add schedule
            </Button>
          </div>
          {schedules.length === 0 ? (
            <div className={styles.globalHint}>No time-of-day schedules configured.</div>
          ) : (
            <div className={styles.schedulesList}>
              {schedules.map((sched, idx) => (
                <div key={idx} className={styles.scheduleRow}>
                  <input
                    type="text"
                    className={styles.scheduleText}
                    placeholder="Name"
                    value={sched.name ?? ''}
                    onChange={(e) =>
                      setSchedules((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s))
                      )
                    }
                  />
                  <input
                    type="text"
                    className={styles.scheduleText}
                    placeholder="mon,tue,wed,thu,fri"
                    value={(sched.days ?? []).join(',')}
                    onChange={(e) =>
                      setSchedules((prev) =>
                        prev.map((s, i) =>
                          i === idx
                            ? {
                                ...s,
                                days: e.target.value
                                  .split(',')
                                  .map((d) => d.trim().toLowerCase())
                                  .filter(Boolean),
                              }
                            : s
                        )
                      )
                    }
                  />
                  <span className={styles.field}>
                    <span>Hours</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      className={styles.scheduleNum}
                      value={sched['start-hour']}
                      onChange={(e) =>
                        setSchedules((prev) =>
                          prev.map((s, i) =>
                            i === idx
                              ? { ...s, 'start-hour': Math.max(0, Math.min(23, Number(e.target.value) || 0)) }
                              : s
                          )
                        )
                      }
                    />
                    <span>–</span>
                    <input
                      type="number"
                      min={0}
                      max={24}
                      className={styles.scheduleNum}
                      value={sched['end-hour']}
                      onChange={(e) =>
                        setSchedules((prev) =>
                          prev.map((s, i) =>
                            i === idx
                              ? { ...s, 'end-hour': Math.max(0, Math.min(24, Number(e.target.value) || 0)) }
                              : s
                          )
                        )
                      }
                    />
                  </span>
                  <span className={styles.field}>
                    <span>5h%</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      className={styles.scheduleNum}
                      value={sched['session-min-remaining-percent']}
                      onChange={(e) =>
                        setSchedules((prev) =>
                          prev.map((s, i) =>
                            i === idx
                              ? {
                                  ...s,
                                  'session-min-remaining-percent': clampReservePercent(e.target.value),
                                }
                              : s
                          )
                        )
                      }
                    />
                  </span>
                  <span className={styles.field}>
                    <span>Wk%</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      className={styles.scheduleNum}
                      value={sched['weekly-min-remaining-percent']}
                      onChange={(e) =>
                        setSchedules((prev) =>
                          prev.map((s, i) =>
                            i === idx
                              ? {
                                  ...s,
                                  'weekly-min-remaining-percent': clampReservePercent(e.target.value),
                                }
                              : s
                          )
                        )
                      }
                    />
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSchedules((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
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
