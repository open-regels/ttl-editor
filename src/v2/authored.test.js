import { authorRuleset, isPackaged, parseFile, replaceFile, rulesFromFile } from './authored';
import { exampleDraft } from './fixtures/example';
import { resolveRuleset } from './model';
import { packageFiles, zipPackage } from './package';
import { PackageError, readPackage, unzipPackage } from './read';

// The PRA's explanation format (pra/content/services/*/explanation.nl.json), shortened.
const EXPLANATION = {
  type: 'cprmv:Explanation',
  language: 'nl',
  reviewStatus: 'draft',
  summary: { output: 'soort', texts: { JA: { text: 'U krijgt {bedrag}.' } } },
  sections: [
    { id: 'waarom', title: 'Waarom?', body: 'Omdat het kan.' },
    { id: 'kaal', title: 'Alleen een titel' },
  ],
  reasons: { HUURDER: 'U huurt de woning.', LEEG: { other: 1 } },
  missing: { D02: { label: 'Uw geboortedatum' } },
  actions: [{ id: 'bel', label: 'Bel ons' }, { title: 'zonder id' }, null],
  steps: 'not a part',
};

describe('the rules of a file', () => {
  test('are its parts with an id, each with its text', () => {
    expect(rulesFromFile('praExplanation', EXPLANATION)).toEqual([
      { id: 'waarom', text: 'Waarom?: Omdat het kan.' },
      { id: 'kaal', text: 'Alleen een titel' },
      { id: 'HUURDER', text: 'U huurt de woning.' },
      { id: 'LEEG', text: '' },
      { id: 'D02', text: 'Uw geboortedatum' },
      { id: 'bel', text: 'Bel ons' },
    ]);
  });

  test('a binding’s fields read as their type and options; an id comes once', () => {
    expect(
      rulesFromFile('praBinding', {
        fields: [
          { id: 'woning', type: 'choice', options: ['koop', 'huur'] },
          { code: 'leeftijd' },
          { id: 'woning', type: 'text' },
        ],
      })
    ).toEqual([
      { id: 'woning', text: 'choice: koop, huur' },
      { id: 'leeftijd', text: '' },
    ]);
  });

  test('a nested text is found one level down', () => {
    expect(rulesFromFile('praQa', { questions: { q1: { nl: { answer: 'Ja.' } } } })).toEqual([
      { id: 'q1', text: 'Ja.' },
    ]);
  });
});

test('a file must be a JSON object', () => {
  expect(parseFile('{"a":1}')).toEqual({ a: 1 });
  expect(() => parseFile('nope')).toThrow(/^it is not JSON/);
  expect(() => parseFile('null')).toThrow('it is not a JSON object');
  expect(() => parseFile('[]')).toThrow('it is not a JSON object');
});

test('only the PRA’s methods are held by the package', () => {
  expect(isPackaged('praQa')).toBe(true);
  expect(isPackaged('dmn13')).toBe(false);
  expect(() => authorRuleset(exampleDraft(), { method: 'dmn13', content: '{}' })).toThrow(
    'dmn13 is not a method the package holds'
  );
});

describe('a ruleset the package holds', () => {
  const authored = () => {
    const draft = exampleDraft();
    const id = authorRuleset(draft, {
      method: 'praExplanation',
      language: 'en',
      basedOn: 'DMN1.3_PLACEHOLDER_2026-03-01_1',
      title: 'Explanation',
      content: JSON.stringify(EXPLANATION),
    });
    return { draft, id };
  };

  test('gets a title of its own when none is given', () => {
    const draft = exampleDraft();
    const id = authorRuleset(draft, { method: 'praBinding', content: '{}' });
    expect(id).toBe('BIND_thuisbatterij_pv24_2026-03-01_1');
    expect(draft.registry[id].title).toBe('Binding Subsidie thuisbatterij');
  });

  test('goes into the package with its file, and Open reads it back', () => {
    const { draft, id } = authored();
    const files = packageFiles(draft, 'none', { [id]: draft.registry[id].raw });
    expect(files.find((f) => f.path === `rulesets/${id}.json`)).toMatchObject({
      kind: 'raw',
      type: 'application/json',
    });
    const read = readPackage(unzipPackage(zipPackage(files)));
    expect(read.registry[id]).toEqual(draft.registry[id]);
    expect(resolveRuleset(read, id).rules).toHaveLength(6);
  });

  test('is not asked of the CPRMV API: its file is its own', async () => {
    const { draft, id } = authored();
    // setupTests.js mocks cprmv.js; this is the real one
    const { rawFiles } = await vi.importActual('./cprmv');
    const fetchImpl = vi.fn();
    const result = await rawFiles([resolveRuleset(draft, id)], fetchImpl);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      missing: [],
      unknown: [],
      raw: { [id]: { extension: 'json' } },
    });
  });

  test('a package without its file, or with a file that is not JSON, cannot be opened', () => {
    const { draft, id } = authored();
    const files = packageFiles(draft, 'none', { [id]: draft.registry[id].raw });
    const file = `rulesets/${id}.json`;
    expect(() => readPackage(files.filter((f) => f.path !== file))).toThrow(
      new PackageError(`The package has the RDF of ${id}, but not its file.`)
    );
    expect(() =>
      readPackage(files.map((f) => (f.path === file ? { ...f, content: '{' } : f)))
    ).toThrow(`${file} is not valid JSON`);
  });

  test('its file can be replaced, and its rules follow', () => {
    const { draft, id } = authored();
    replaceFile(draft, id, '{"sections":[{"id":"x","title":"X","body":"Y"}]}');
    expect(draft.registry[id].rules).toEqual([{ id: 'x', text: 'X: Y' }]);
    expect(draft.registry[id].raw.content).toContain('"x"');
    expect(() => replaceFile(draft, id, 'nope')).toThrow(/not JSON/);
  });
});
