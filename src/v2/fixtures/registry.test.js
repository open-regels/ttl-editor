import { fixtureOrganisations, ORGANISATIONS, searchRulesets } from './registry';

describe('the fixture registry', () => {
  test('a short search finds no organisation, and an empty one every ruleset', async () => {
    expect(await fixtureOrganisations.searchOrganisations(' u ')).toEqual([]);
    expect(await fixtureOrganisations.searchOrganisations('gm0344')).toHaveLength(1);
    expect(searchRulesets('').length).toBeGreaterThan(4);
  });

  test('an organisation is described as the fixture holds it, as a copy', async () => {
    const hit = (await fixtureOrganisations.searchOrganisations('Lelystad'))[0];
    const described = await fixtureOrganisations.describeOrganisation(hit);
    expect(described).toEqual(ORGANISATIONS[3]);
    expect(described).not.toBe(ORGANISATIONS[3]);
  });

  test('rulesets are found by title or by id, ignoring case', () => {
    expect(searchRulesets('BESLISMODEL').map((r) => r.id)).toEqual([
      'DMN1.3_PLACEHOLDER_2026-03-01_1',
      'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1',
    ]);
    expect(searchRulesets('cvdr750157').map((r) => r.id)).toEqual(['CVDR750157_1', 'CVDR750157_2']);
  });
});
