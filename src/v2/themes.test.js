import {
  BUILT_IN_TOP,
  conceptsFromTurtle,
  display,
  loadTopList,
  resetTopList,
  themeGroups,
  TOP_LIST_URL,
} from './themes';

// setupTests.js answers with the copy; this file tests the real module, with fetch stubbed.
vi.unmock('./themes');

const TURTLE = `@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
@prefix tooitop: <https://identifier.overheid.nl/tooi/def/thes/top/> .
tooitop:c_124eaf3a a skos:Concept ; skos:prefLabel "wonen"@nl ; skos:topConceptOf tooitop:toplijst .
tooitop:c_17a86a17 a skos:Concept ; skos:prefLabel "woningmarkt"@nl ; skos:broader tooitop:c_124eaf3a .
tooitop:c_00000000 a skos:Concept .
<https://example.org/other> a skos:Concept ; skos:prefLabel "elsewhere"@nl .
`;

const turtle = (text, status = 200) => ({
  ok: status < 400,
  status,
  text: async () => text,
});

afterEach(() => resetTopList());

describe('the TOP list', () => {
  test('the copy holds 16 top concepts, each with its narrower ones', () => {
    const groups = themeGroups(BUILT_IN_TOP);
    expect(BUILT_IN_TOP).toHaveLength(92);
    expect(groups).toHaveLength(16);
    expect(groups.every((g) => g.narrower.length >= 2 && g.en)).toBe(true);
    const wonen = groups.find((g) => g.code === 'c_124eaf3a');
    expect(wonen).toMatchObject({ nl: 'wonen', en: 'Housing' });
    expect(wonen.narrower.map((c) => c.nl)).toEqual(['bouwen en verbouwen', 'woningmarkt']);
  });

  test('groups are sorted by their Dutch label', () => {
    const labels = themeGroups(BUILT_IN_TOP).map((g) => g.nl);
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b, 'nl')));
  });

  test('reads the resolver Turtle: the TOP concepts with a label, and their broader one', () => {
    expect(conceptsFromTurtle(TURTLE)).toEqual([
      { code: 'c_124eaf3a', nl: 'wonen', broader: null },
      { code: 'c_17a86a17', nl: 'woningmarkt', broader: 'c_124eaf3a' },
    ]);
    expect(themeGroups(conceptsFromTurtle(TURTLE))[0].narrower).toHaveLength(1);
  });

  test('a list without top concepts is not the TOP list', () => {
    expect(() =>
      conceptsFromTurtle(
        '<https://identifier.overheid.nl/tooi/def/thes/top/c_1> a <http://www.w3.org/2004/02/skos/core#Concept> ; <http://www.w3.org/2004/02/skos/core#prefLabel> "x" ; <http://www.w3.org/2004/02/skos/core#broader> <https://identifier.overheid.nl/tooi/def/thes/top/c_2> .'
      )
    ).toThrow('The TOP list has no top concepts.');
  });

  test('a label is shown with a capital', () => {
    expect(display('cultuur en recreatie')).toBe('Cultuur en recreatie');
  });
});

describe('loading the TOP list', () => {
  test('asks the resolver for Turtle once per session', async () => {
    const fetchImpl = vi.fn(async () => turtle(TURTLE));
    const first = await loadTopList(fetchImpl);
    expect(first.source).toBe('resolver');
    expect(first.concepts).toHaveLength(2);
    expect(await loadTopList(fetchImpl)).toBe(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(TOP_LIST_URL, {
      headers: { Accept: 'text/turtle' },
    });
  });

  test('uses the copy when the resolver fails, and asks again next time', async () => {
    const failing = vi.fn(async () => turtle('', 502));
    expect(await loadTopList(failing)).toEqual({ concepts: BUILT_IN_TOP, source: 'built-in' });
    const answering = vi.fn(async () => turtle(TURTLE));
    expect((await loadTopList(answering)).source).toBe('resolver');
  });

  test('uses the copy when the answer is not the TOP list, or the network is down', async () => {
    expect((await loadTopList(async () => turtle('not turtle {'))).source).toBe('built-in');
    expect(
      (
        await loadTopList(async () => {
          throw new TypeError('Failed to fetch');
        })
      ).source
    ).toBe('built-in');
  });
});
