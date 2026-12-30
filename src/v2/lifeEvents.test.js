import { LIFE_EVENTS, lifeEventByIri, lifeEventGroups, lifeEventTitle } from './lifeEvents';

const EU = 'http://data.europa.eu/ox8/life-event/';
const PRA = 'https://open-regels.github.io/pra/content/life-events/';

describe('the life event list', () => {
  test('holds the PRA’s 54: the 13 EU ones, and the Dutch ones with the PRA’s IRIs', () => {
    expect(LIFE_EVENTS).toHaveLength(54);
    expect(LIFE_EVENTS.filter((e) => e.id.startsWith(EU))).toHaveLength(13);
    expect(LIFE_EVENTS.filter((e) => e.id.startsWith(PRA))).toHaveLength(41);
    // every one titled in the PRA’s six languages
    for (const e of LIFE_EVENTS)
      expect(Object.keys(e.title).sort()).toEqual(['de', 'el', 'en', 'es', 'fr', 'nl']);
  });

  test('groups the Dutch ones under the EU one they fall under', () => {
    const groups = lifeEventGroups();
    const moving = groups.find((g) => g.id === `${EU}MOV`);
    expect(moving.narrower.map((e) => e.identifier)).toContain('woning-kopen');
    // a Dutch one without an EU one is a group of its own, with nothing under it
    expect(groups.find((g) => g.identifier === '18-jaar-worden').narrower).toEqual([]);
    expect(groups.flatMap((g) => [g, ...g.narrower])).toHaveLength(54);
  });

  test('a Dutch one under an EU one the list leaves out is not shown', () => {
    expect(lifeEventGroups([{ id: 'x', broader: 'gone', title: { nl: 'X' } }])).toEqual([]);
  });

  test('titles a life event in a language, else in Dutch, and one it does not hold by IRI', () => {
    expect(lifeEventTitle(`${EU}MOV`, 'en')).toBe('Moving');
    expect(lifeEventTitle(`${EU}MOV`, 'fy')).toBe('Verhuizen');
    expect(lifeEventTitle(`${EU}MOV`)).toBe('Verhuizen');
    expect(lifeEventTitle('https://example.org/le')).toBe('https://example.org/le');
    expect(lifeEventByIri('https://example.org/le')).toBeNull();
  });
});
