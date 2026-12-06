/**
 * Models: one switch per model. Each provider shows only the newest version of every model
 * family by default; older versions sit behind the family row. Switches edit the provider's
 * excluded-models list, saved together from the bar at the bottom.
 */

import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { toggleExcludedRule } from '@/components/excludedModels';
import { authFilesApi } from '@/services/api';
import { useAuthStore, useNotificationStore, useThemeStore } from '@/stores';
import {
  buildOAuthProviderOptions,
  getAuthFileIcon,
  getTypeLabel,
  normalizeProviderKey,
} from '@/features/authFiles/constants';
import {
  buildExcludedDraft,
  buildExcludedSavePlan,
  getDirtyExcludedProviders,
  rebaseDraft,
  setExcludedRules,
  type ExcludedDraft,
} from '@/features/authFiles/modelRules/draft';
import {
  runSavePlan,
  useModelRulesData,
  useProviderModelCatalog,
} from '@/features/authFiles/modelRules/useModelRulesData';
import { getModelState, groupModelFamilies, type ModelFamily, type ModelVariant } from './logic';
import styles from './ModelsPage.module.scss';

export function ModelsPage() {
  const { t } = useTranslation();
  const showNotification = useNotificationStore((state) => state.showNotification);
  const connectionStatus = useAuthStore((state) => state.connectionStatus);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);

  const data = useModelRulesData('excluded');
  const baseline = data.excluded;

  const [draftState, setDraftState] = useState<{ revision: number; draft: ExcludedDraft }>({
    revision: 0,
    draft: {},
  });
  const [keepProviders, setKeepProviders] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [showAllVersions, setShowAllVersions] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [providerFilter, setProviderFilter] = useState('');

  if (draftState.revision !== data.revision) {
    setDraftState({
      revision: data.revision,
      draft: rebaseDraft(buildExcludedDraft(baseline), draftState.draft, keepProviders),
    });
    if (keepProviders.length) setKeepProviders([]);
  }
  const draft = draftState.draft;

  const providers = useMemo(() => {
    const candidates = new Set<string>(Object.keys(baseline));
    data.files.forEach((file) => {
      if (typeof file.type === 'string') candidates.add(file.type);
      if (typeof file.provider === 'string') candidates.add(file.provider);
    });
    const withCredentials = new Set(
      data.files.flatMap((file) =>
        [file.type, file.provider]
          .filter((value): value is string => typeof value === 'string')
          .map(normalizeProviderKey)
      )
    );
    return buildOAuthProviderOptions(candidates).filter(
      (key) => withCredentials.has(key) || (baseline[key]?.length ?? 0) > 0
    );
  }, [baseline, data.files]);

  const { catalog, retry } = useProviderModelCatalog(providers, data.status === 'ready');

  const setDraft = useCallback((update: (current: ExcludedDraft) => ExcludedDraft) => {
    setDraftState((current) => ({ ...current, draft: update(current.draft) }));
  }, []);

  const dirty = useMemo(() => getDirtyExcludedProviders(baseline, draft), [baseline, draft]);
  const disabled = connectionStatus !== 'connected' || saving;

  const setModels = (provider: string, ids: readonly string[], excluded: boolean) =>
    setDraft((current) => {
      let rules = current[provider] ?? [];
      ids.forEach((id) => {
        if (getModelState(rules, id) !== 'rule') rules = toggleExcludedRule(rules, id, excluded);
      });
      return setExcludedRules(current, provider, rules);
    });

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const outcome = await runSavePlan(
        buildExcludedSavePlan(baseline, draft),
        authFilesApi.saveOauthExcludedModels,
        authFilesApi.deleteOauthExcludedEntry
      );
      if (!outcome) return;
      setKeepProviders(outcome.failed);
      if (!(await data.reload())) return;
      showNotification(
        outcome.failed.length ? t('models_page.save_failed') : t('models_page.save_success'),
        outcome.failed.length ? 'error' : 'success'
      );
    } finally {
      setSaving(false);
    }
  };

  const needle = query.trim().toLowerCase();
  const sections = providers
    .filter((provider) => !providerFilter || provider === providerFilter)
    .map((provider) => {
      const entry = catalog[provider];
      const families = groupModelFamilies(
        (entry?.models ?? []).map((model) => ({ id: model.id, displayName: model.display_name }))
      );
      const rules = draft[provider] ?? [];
      const visible = families.filter(
        (family) =>
          !needle ||
          [family.latest, ...family.older].some((variant) =>
            `${variant.id} ${variant.displayName ?? ''}`.toLowerCase().includes(needle)
          )
      );
      const all = families.flatMap((family) => [family.latest, ...family.older]);
      const enabled = all.filter((variant) => getModelState(rules, variant.id) === 'enabled');
      const olderEnabled = families
        .flatMap((family) => family.older)
        .filter((variant) => getModelState(rules, variant.id) === 'enabled');
      return { provider, entry, visible, total: all.length, enabled: enabled.length, olderEnabled };
    });

  const renderRow = (provider: string, variant: ModelVariant, rules: readonly string[], old = false) => {
    const state = getModelState(rules, variant.id);
    return (
      <div key={variant.id} className={`${styles.row} ${old ? styles.rowOld : ''}`}>
        <div className={styles.rowName}>
          <span className={styles.modelId}>{variant.id}</span>
          {variant.displayName && variant.displayName !== variant.id && (
            <span className={styles.modelLabel}>{variant.displayName}</span>
          )}
          {state === 'rule' && <span className={styles.badge}>{t('models_page.by_rule')}</span>}
        </div>
        <ToggleSwitch
          checked={state === 'enabled'}
          disabled={disabled || state === 'rule'}
          ariaLabel={variant.id}
          onChange={(on) => setModels(provider, [variant.id], !on)}
        />
      </div>
    );
  };

  const renderFamily = (provider: string, family: ModelFamily, rules: readonly string[]) => {
    const key = `${provider}:${family.key}`;
    const open = showAllVersions || expanded[key] || false;
    const olderCount = family.older.length;
    return (
      <div key={key} className={styles.family}>
        {renderRow(provider, family.latest, rules)}
        {olderCount > 0 && (
          <button
            type="button"
            className={styles.olderToggle}
            aria-expanded={open}
            onClick={() => setExpanded((current) => ({ ...current, [key]: !open }))}
            disabled={showAllVersions}
          >
            {open
              ? t('models_page.hide_older', { count: olderCount })
              : t('models_page.show_older', { count: olderCount })}
          </button>
        )}
        {open && family.older.map((variant) => renderRow(provider, variant, rules, true))}
      </div>
    );
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{t('models_page.title')}</h1>
          <p className={styles.subtitle}>{t('models_page.subtitle')}</p>
        </div>
        <div className={styles.controls}>
          <input
            className={styles.search}
            type="search"
            value={query}
            placeholder={t('models_page.search')}
            aria-label={t('models_page.search')}
            onChange={(event) => setQuery(event.target.value)}
          />
          <ToggleSwitch
            checked={showAllVersions}
            onChange={setShowAllVersions}
            label={t('models_page.all_versions')}
          />
        </div>
      </header>

      {providers.length > 1 && (
        <div className={styles.chips} role="group" aria-label={t('models_page.providers')}>
          {['', ...providers].map((key) => (
            <button
              key={key || 'all'}
              type="button"
              className={`${styles.chip} ${providerFilter === key ? styles.chipActive : ''}`}
              onClick={() => setProviderFilter(key)}
            >
              {key ? getTypeLabel(t, key) : t('models_page.all_providers')}
            </button>
          ))}
        </div>
      )}

      {data.status === 'error' && (
        <EmptyState title={t('models_page.load_failed')} description={data.errorMessage} />
      )}
      {data.status === 'unsupported' && <EmptyState title={t('models_page.unsupported')} />}
      {data.status === 'loading' && <div className={styles.muted}>{t('common.loading')}</div>}
      {data.status === 'ready' && providers.length === 0 && (
        <EmptyState title={t('models_page.empty')} />
      )}

      {data.status === 'ready' &&
        sections.map(({ provider, entry, visible, total, enabled, olderEnabled }) => {
          const rules = draft[provider] ?? [];
          const icon = getAuthFileIcon(provider, resolvedTheme);
          return (
            <section key={provider} className={styles.section}>
              <div className={styles.sectionHead}>
                <div className={styles.sectionTitle}>
                  {icon && <img src={icon} alt="" className={styles.icon} />}
                  <span>{getTypeLabel(t, provider)}</span>
                  {entry?.state === 'ready' && (
                    <span className={styles.count}>
                      {t('models_page.enabled_count', { enabled, total })}
                    </span>
                  )}
                </div>
                {olderEnabled.length > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={disabled}
                    onClick={() =>
                      setModels(
                        provider,
                        olderEnabled.map((variant) => variant.id),
                        true
                      )
                    }
                  >
                    {t('models_page.disable_older', { count: olderEnabled.length })}
                  </Button>
                )}
              </div>
              {(!entry || entry.state === 'loading') && (
                <div className={styles.muted}>{t('common.loading')}</div>
              )}
              {entry?.state === 'unavailable' && (
                <div className={styles.muted}>{t('models_page.no_catalog')}</div>
              )}
              {entry?.state === 'error' && (
                <div className={styles.muted}>
                  {t('models_page.load_failed')}{' '}
                  <button type="button" className={styles.link} onClick={() => retry(provider)}>
                    {t('models_page.retry')}
                  </button>
                </div>
              )}
              {entry?.state === 'ready' && visible.length === 0 && (
                <div className={styles.muted}>{t('models_page.no_match')}</div>
              )}
              {visible.map((family) => renderFamily(provider, family, rules))}
            </section>
          );
        })}

      {dirty.length > 0 && (
        <div className={styles.saveBar} role="region" aria-label={t('models_page.unsaved')}>
          <span>{t('models_page.unsaved_count', { count: dirty.length })}</span>
          <div className={styles.saveActions}>
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => setDraft(() => buildExcludedDraft(baseline))}
            >
              {t('models_page.discard')}
            </Button>
            <Button size="sm" loading={saving} disabled={disabled} onClick={() => void handleSave()}>
              {t('models_page.save')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
