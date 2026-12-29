import { fixtureOrganisations, ORGANISATIONS } from './registry';

describe('the fixture registry', () => {
  test('a short search finds no organisation', async () => {
    expect(await fixtureOrganisations.searchOrganisations(' u ')).toEqual([]);
    expect(await fixtureOrganisations.searchOrganisations('gm0344')).toHaveLength(1);
  });

  test('an organisation is described as the fixture holds it, as a copy', async () => {
    const hit = (await fixtureOrganisations.searchOrganisations('Lelystad'))[0];
    const described = await fixtureOrganisations.describeOrganisation(hit);
    expect(described).toEqual(ORGANISATIONS[3]);
    expect(described).not.toBe(ORGANISATIONS[3]);
  });
});
