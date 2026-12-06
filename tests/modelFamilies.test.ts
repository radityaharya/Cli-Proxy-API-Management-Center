import { describe, expect, test } from 'bun:test';
import { getModelState, groupModelFamilies } from '../src/features/models/logic';

const ids = (list: { id: string }[]) => list.map((item) => item.id);

describe('groupModelFamilies', () => {
  test('keeps the newest version of each family as latest', () => {
    const families = groupModelFamilies(
      [
        'claude-opus-4-8',
        'claude-opus-5',
        'claude-opus-5-5',
        'claude-opus-4-20250514',
        'claude-3-5-haiku-20241022',
        'claude-haiku-5-5',
        'gpt-6.2-sol',
        'gpt-6.1-sol',
        'gpt-5.6-sol',
        'gemini-3.8-flash-high',
        'gemini-3.7-flash-high',
      ].map((id) => ({ id }))
    );
    const byKey = Object.fromEntries(families.map((family) => [family.key, family]));
    expect(byKey['claude-opus'].latest.id).toBe('claude-opus-5-5');
    expect(ids(byKey['claude-opus'].older)).toEqual([
      'claude-opus-5',
      'claude-opus-4-8',
      'claude-opus-4-20250514',
    ]);
    expect(byKey['claude-haiku'].latest.id).toBe('claude-haiku-5-5');
    expect(byKey['gpt-sol'].latest.id).toBe('gpt-6.2-sol');
    expect(byKey['gemini-flash-high'].latest.id).toBe('gemini-3.8-flash-high');
  });

  test('prefers an undated alias over a dated snapshot of the same version', () => {
    const [family] = groupModelFamilies([
      { id: 'claude-sonnet-4-5-20250929' },
      { id: 'claude-sonnet-4-5' },
    ]);
    expect(family.latest.id).toBe('claude-sonnet-4-5');
  });

  test('unversioned models stand alone', () => {
    const families = groupModelFamilies([{ id: 'anjai' }, { id: 'gpt-oss-120b-medium' }]);
    expect(families.every((family) => family.older.length === 0)).toBe(true);
  });
});

describe('getModelState', () => {
  test('distinguishes exact and wildcard exclusions', () => {
    expect(getModelState([], 'a')).toBe('enabled');
    expect(getModelState(['A'], 'a')).toBe('disabled');
    expect(getModelState(['claude-*'], 'claude-opus-5')).toBe('rule');
  });
});
