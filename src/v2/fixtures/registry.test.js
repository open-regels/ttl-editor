import { governmentLevel, searchOrganisations, searchRulesets } from './registry';

describe('the fixture registry', () => {
  test('the government level follows the TOOI organisation type', () => {
    expect(governmentLevel('provincie')).toBe('Provincial');
    expect(governmentLevel('zbo')).toBe('Other public body');
  });

  test('an empty search finds no organisation, and every ruleset', () => {
    expect(searchOrganisations('  ')).toEqual([]);
    expect(searchRulesets('').length).toBeGreaterThan(4);
  });

  test('rulesets are found by title or by id, ignoring case', () => {
    expect(searchRulesets('BESLISMODEL').map((r) => r.id)).toEqual([
      'DMN1.3_PLACEHOLDER_2026-03-01_1',
      'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1',
    ]);
    expect(searchRulesets('cvdr_').map((r) => r.id)).toEqual(['CVDR_PLACEHOLDER_2026-03-01_1']);
  });
});
