// Secondary text on the dashboard and system pages: definitions live in InfoTips after their
// labels, restating subtitles and descriptions are gone, and destructive-action notes stay
// visible. Static markup only; hover, focus and tap behaviour and the visual layout need a
// browser.

import { afterAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../src/i18n/index';
import { DashboardPage } from '../src/features/dashboard/DashboardPage';
import { DashboardQuota } from '../src/features/dashboard/components/DashboardQuota';
import { SystemPage } from '../src/pages/SystemPage';

// Injected by Vite at build time; the system page reads it during render.
(globalThis as { __APP_VERSION__?: string }).__APP_VERSION__ = '0.0.0-test';

const initialLanguage = i18n.language;
afterAll(async () => {
  await i18n.changeLanguage(initialLanguage);
});

const renderPage = (component: () => ReturnType<typeof createElement> | null) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, createElement(component)));
const infoTipNames = (html: string) =>
  (html.match(/<button\b[^>]*data-info-tip=""[^>]*>/g) ?? []).map(
    (tag) => tag.match(/aria-label="([^"]*)"/)?.[1]
  );
const read = (path: string) => readFileSync(path, 'utf8');

const stripSvg = (html: string) => html.replace(/<svg\b[\s\S]*?<\/svg>/g, '<svg/>');
/** Markup of the first element opened by `marker` up to the end of its section. */
const sectionFrom = (html: string, marker: string) => {
  const rest = html.slice(html.indexOf(marker));
  return rest.slice(0, rest.indexOf('</section>'));
};

describe('dashboard', () => {
  test('shows an empty quota summary when no eligible credentials are configured', async () => {
    await i18n.changeLanguage('en');
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(DashboardQuota, {
          files: [
            { name: 'gemini.json', type: 'gemini' },
            { name: 'disabled-claude.json', type: 'claude', disabled: true },
          ],
        })
      )
    );
    expect(html).toContain('Quota remaining');
    expect(html).toContain('No Claude or Codex credentials to show.');
    expect(html).not.toContain('disabled-claude.json');
    expect(html).not.toContain('gemini.json');
  });

  test('stat tiles are a label and a number; definitions sit in InfoTips', async () => {
    await i18n.changeLanguage('en');
    const html = renderPage(DashboardPage);
    expect(infoTipNames(html)).toEqual([
      `More information about ${i18n.t('dashboard.stat_provider_keys')}`,
      `More information about ${i18n.t('dashboard.stat_models')}`,
    ]);
    expect(html).toContain(`hidden="">${i18n.t('dashboard.stat_provider_keys_hint')}</span>`);
    expect(html).toContain(`hidden="">${i18n.t('dashboard.stat_models_hint')}</span>`);

    // Every tile ends at its number, with no caption line under it.
    const stats = stripSvg(sectionFrom(html, `aria-label="${i18n.t('dashboard.stats_aria')}"`));
    const tiles = stats.match(/<article\b[\s\S]*?<\/article>/g) ?? [];
    expect(tiles).toHaveLength(5);
    expect(tiles[0]).toContain(i18n.t('dashboard.hero_requests_label'));
    for (const tile of tiles) expect(tile).toMatch(/<\/strong><\/article>$/);
  });

  test('puts traffic and credential health first, with direct links to quota and logs', async () => {
    await i18n.changeLanguage('en');
    const html = stripSvg(renderPage(DashboardPage));
    expect(html).toContain(`<h1>${i18n.t('nav.dashboard')}</h1>`);
    const sectionTitles = ['traffic_title', 'health_title', 'fleet_title', 'runtime_title'];
    const headings = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((match) => match[1]);
    expect(headings).toEqual(sectionTitles.map((key) => i18n.t(`dashboard.${key}`)));
    expect(html).toMatch(/href="\/quota"[^>]*>Quota<\/a>/);
    expect(html).toMatch(/href="\/logs"[^>]*>Inspect logs<\/a>/);
  });
});

describe('system page', () => {
  test('the models card explains its two buttons in an InfoTip and a tooltip', async () => {
    await i18n.changeLanguage('en');
    const html = renderPage(SystemPage);
    expect(infoTipNames(html)).toEqual([
      `More information about ${i18n.t('system_info.models_title')}`,
    ]);
    expect(html).toContain(`hidden="">${i18n.t('system_info.models_desc')}</span>`);
    // No native titles on the two model buttons: the catalog hint moved into a Tooltip.
    const actions = html.slice(
      html.indexOf(i18n.t('system_info.models_title')),
      html.indexOf(i18n.t('system_info.models_catalog_refresh_button'))
    );
    expect(actions).not.toMatch(/<button[^>]*title=/);
    expect(html).not.toContain(`title="${i18n.t('system_info.models_catalog_refresh_hint')}"`);
    expect(read('src/pages/SystemPage.tsx')).toMatch(
      /<Tooltip content=\{t\('system_info\.models_catalog_refresh_hint'\)\}>\s*<Button/
    );
  });

  test('quick links are titles only; the destructive clear-login note stays visible', async () => {
    await i18n.changeLanguage('en');
    const html = stripSvg(renderPage(SystemPage));
    const quickLinks = html.slice(html.indexOf(i18n.t('system_info.quick_links_title')));
    const cards = quickLinks.match(/<a href="https:[\s\S]*?<\/a>/g) ?? [];
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      // Icon, then a content block holding only the title line.
      expect(card).toMatch(/<div[^>]*><svg\/><\/div><div><div>[^<]+<svg\/><\/div><\/div><\/a>$/);
    }
    // The title row directly precedes the links: no description paragraph between them.
    expect(quickLinks).toMatch(/^[^<]*<\/div><\/div><div><a href=/);
    expect(html).toMatch(new RegExp(`<p[^>]*>${i18n.t('system_info.clear_login_desc')}</p>`));
  });
});
