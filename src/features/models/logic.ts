/**
 * Model families: "claude-opus-4-8" and "claude-opus-5-5" are versions of one family
 * ("claude-opus"). The Models page lists only the newest version of each family by default.
 */

import { matchesExcludedRule } from '@/components/excludedModels';

export interface ModelInfo {
  id: string;
  displayName?: string;
}

export interface ModelVariant extends ModelInfo {
  version: number[];
  dated: boolean;
}

export interface ModelFamily {
  key: string;
  latest: ModelVariant;
  older: ModelVariant[];
}

const DATE_TOKEN = /^\d{8}$/;
const VERSION_TOKEN = /^\d+(\.\d+)*$/;

export function parseModelId(id: string): { family: string; version: number[]; dated: boolean } {
  const tokens = id.trim().toLowerCase().split('-').filter(Boolean);
  const version: number[] = [];
  const rest: string[] = [];
  let dated = false;
  for (const token of tokens) {
    if (DATE_TOKEN.test(token)) {
      dated = true;
    } else if (VERSION_TOKEN.test(token)) {
      version.push(...token.split('.').map(Number));
    } else {
      rest.push(token);
    }
  }
  return { family: rest.join('-') || id.toLowerCase(), version, dated };
}

/** Negative when `a` is older than `b`. Undated aliases outrank dated snapshots of the same version. */
export function compareVariants(a: ModelVariant, b: ModelVariant): number {
  const length = Math.max(a.version.length, b.version.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (a.version[i] ?? 0) - (b.version[i] ?? 0);
    if (diff !== 0) return diff;
  }
  if (a.dated !== b.dated) return a.dated ? -1 : 1;
  return a.id.localeCompare(b.id);
}

export function groupModelFamilies(models: readonly ModelInfo[]): ModelFamily[] {
  const groups = new Map<string, ModelVariant[]>();
  const seen = new Set<string>();
  for (const model of models) {
    const id = model.id.trim();
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    const { family, version, dated } = parseModelId(id);
    const list = groups.get(family) ?? [];
    list.push({ ...model, id, version, dated });
    groups.set(family, list);
  }
  return Array.from(groups, ([key, variants]) => {
    const sorted = [...variants].sort((a, b) => compareVariants(b, a));
    return { key, latest: sorted[0], older: sorted.slice(1) };
  }).sort((a, b) => a.key.localeCompare(b.key));
}

export type ModelState = 'enabled' | 'disabled' | 'rule';

/** `rule` means a wildcard rule excludes it, so the switch cannot undo it with an exact entry. */
export function getModelState(rules: readonly string[], id: string): ModelState {
  const key = id.toLowerCase();
  if (rules.some((rule) => rule.trim().toLowerCase() === key)) return 'disabled';
  return rules.some((rule) => matchesExcludedRule(rule, id)) ? 'rule' : 'enabled';
}
