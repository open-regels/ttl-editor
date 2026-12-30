import {
  authorRuleset,
  boundParameters,
  declaredFields,
  isPackaged,
  lacksFieldLabels,
  missingLabels,
  ownExplanations,
  parseFile,
  replaceFile,
  rulesFromFile,
  setFieldLabels,
} from './authored';
import { runChecks } from './checks';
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

describe('field labels', () => {
  const EXPL_NL = 'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1';
  const BINDING = {
    decisionKey: 'x',
    fields: [
      { id: 'woning.relatie', type: 'code', options: ['EIGENAAR', 'HUURDER'] },
      { id: 'woning.gebouwdVoor2019', type: 'boolean' },
    ],
    inputs: {},
  };
  /** The example with a binding that declares two fields, as the PRA's Dakisolatie does. */
  const withBinding = (binding = BINDING) => {
    const draft = exampleDraft();
    authorRuleset(draft, { method: 'praBinding', content: JSON.stringify(binding) });
    return draft;
  };
  const fileOf = (draft, id) => JSON.parse(draft.registry[id].raw.content);

  test('the fields the bindings of execution declare, each once', () => {
    const draft = withBinding();
    // a second binding that declares one of them again, and one without fields
    authorRuleset(draft, {
      method: 'praBinding',
      content: JSON.stringify({ fields: [{ id: 'woning.relatie', type: 'text' }, {}] }),
    });
    authorRuleset(draft, { method: 'praBinding', content: '{}' });
    expect(declaredFields(draft)).toEqual([
      { id: 'woning.relatie', type: 'code', options: ['EIGENAAR', 'HUURDER'] },
      { id: 'woning.gebouwdVoor2019', type: 'boolean', options: [] },
    ]);
    expect(declaredFields(exampleDraft())).toEqual([]);
  });

  test('only the explanations this service writes take labels', () => {
    const draft = withBinding();
    expect(ownExplanations(draft).map((e) => e.ruleset.language)).toEqual(['nl', 'en']);
    // one execution follows that contract management does not produce has no say
    draft.rulesets = draft.rulesets.filter(
      (a) => !(a.id === EXPL_NL && a.process === 'contractManagement')
    );
    expect(ownExplanations(draft).map((e) => e.ruleset.language)).toEqual(['en']);
    // nor one without a file the editor can read
    draft.registry[EXPL_NL] = { ...draft.registry[EXPL_NL], raw: { content: 'not json' } };
    draft.rulesets.push({ id: EXPL_NL, process: 'contractManagement', role: 'produces' });
    expect(ownExplanations(draft).map((e) => e.ruleset.language)).toEqual(['en']);
  });

  test('are written into the explanation, as typed, and removed when emptied', () => {
    const draft = withBinding();
    setFieldLabels(draft, EXPL_NL, 'woning.relatie', {
      label: 'Uw relatie tot de woning ',
      hint: ' ',
      options: { EIGENAAR: 'Eigenaar', HUURDER: '' },
    });
    const file = fileOf(draft, EXPL_NL);
    expect(file.fields).toEqual({
      'woning.relatie': { label: 'Uw relatie tot de woning ', options: { EIGENAAR: 'Eigenaar' } },
    });
    // the rest of the file is kept, and the labels are among its rules
    expect(file.reasons).toBeDefined();
    expect(draft.registry[EXPL_NL].rules.map((r) => r.id)).toContain('woning.relatie');
    expect(ownExplanations(draft)[0].labels['woning.relatie'].label).toBe(
      'Uw relatie tot de woning '
    );

    setFieldLabels(draft, EXPL_NL, 'woning.relatie', { label: '' });
    expect(fileOf(draft, EXPL_NL).fields).toBeUndefined();
  });

  test('another field’s labels stay when one is emptied', () => {
    const draft = withBinding();
    setFieldLabels(draft, EXPL_NL, 'woning.relatie', { label: 'Relatie' });
    setFieldLabels(draft, EXPL_NL, 'woning.gebouwdVoor2019', { label: 'Gebouwd vóór 2019?' });
    setFieldLabels(draft, EXPL_NL, 'woning.relatie', {});
    expect(Object.keys(fileOf(draft, EXPL_NL).fields)).toEqual(['woning.gebouwdVoor2019']);
  });

  test('what a field lacks: its label, and the labels of its options', () => {
    const field = { id: 'f', type: 'code', options: ['A', 'B'] };
    expect(missingLabels(field, undefined)).toEqual(['its label', 'labels for A, B']);
    expect(missingLabels(field, { label: 'F', options: { A: 'a' } })).toEqual(['labels for B']);
    expect(missingLabels({ id: 'g', type: 'boolean' }, { label: 'G' })).toEqual([]);
  });

  test('Check says what the PRA would miss, per explanation', () => {
    const draft = withBinding();
    setFieldLabels(draft, EXPL_NL, 'woning.gebouwdVoor2019', { label: 'Gebouwd vóór 2019?' });
    const messages = runChecks(draft)
      .filter((f) => f.message.includes('field '))
      .map((f) => [f.level, f.message]);
    expect(messages).toEqual([
      [
        'warning',
        'PRA channel: field woning.relatie lacks its label and labels for EIGENAAR, HUURDER in Dutch: the PRA shows the code instead.',
      ],
      [
        'warning',
        'PRA channel: field woning.relatie lacks its label and labels for EIGENAAR, HUURDER in English: the PRA shows the code instead.',
      ],
      [
        'warning',
        'PRA channel: field woning.gebouwdVoor2019 lacks its label in English: the PRA shows the code instead.',
      ],
    ]);
  });

  test('Check names an explanation language the editor does not list by its code', () => {
    const draft = withBinding();
    const id = authorRuleset(draft, {
      method: 'praExplanation',
      language: 'fr',
      content: '{}',
    });
    expect(
      runChecks(draft).some((f) =>
        f.message.includes(`woning.gebouwdVoor2019 lacks its label in fr`)
      )
    ).toBe(true);
    expect(id).toMatch(/^EXPL_thuisbatterij-fr_/);
  });
});

describe('what a binding says of a decision model’s inputs', () => {
  const MODEL = {
    id: 'DMN1.3_dak_1',
    parameters: [
      { name: 'dak_oppervlakte_m2', role: 'input', concept: null, decisions: ['dak'] },
      { name: 'subsidie_per_m2', role: 'input', concept: null, decisions: ['dak'] },
      { name: 'geboortedatum', role: 'input', concept: null, decisions: ['dak'] },
      { name: 'peildatum', role: 'input', concept: null, decisions: ['dak'] },
      { name: 'bekend', role: 'input', concept: 'iets', decisions: ['dak'] },
      { name: 'ongebonden', role: 'input', concept: null, decisions: ['dak'] },
      { name: 'subsidie', role: 'output', concept: null, decisions: ['dak'] },
    ],
  };
  const INPUTS = {
    dak_oppervlakte_m2: { field: 'dak.oppervlakte', map: { M2_TOT_20: 15 } },
    subsidie_per_m2: { constant: 16.25 },
    persoon: { geboortedatum: { field: 'D02' } },
    peildatum: { system: 'peildatum' },
    bekend: { field: 'ander.veld' },
    subsidie: { field: 'niet.voor.een.output' },
  };
  const withBinding = (json, basedOn) => {
    const draft = exampleDraft();
    const id = authorRuleset(draft, {
      method: 'praBinding',
      basedOn,
      content: JSON.stringify(json),
    });
    return { draft, id };
  };

  test('a field gives an input its concept, a constant its value, the app’s own a filling', () => {
    const { draft, id } = withBinding({ inputs: INPUTS }, MODEL.id);
    const byName = Object.fromEntries(boundParameters(draft, MODEL).map((p) => [p.name, p]));
    expect(byName.dak_oppervlakte_m2).toMatchObject({ concept: 'dak.oppervlakte', via: id });
    expect(byName.subsidie_per_m2).toMatchObject({ concept: null, fixed: 16.25, via: id });
    // nested in the binding as the DMN's structure is: found by its own key
    expect(byName.geboortedatum).toMatchObject({ concept: 'D02' });
    expect(byName.peildatum).toMatchObject({ filled: true, via: id });
    // a concept of its own stays, an input the binding does not fill stays open, and an
    // output is never bound
    expect(byName.bekend).toEqual(MODEL.parameters[4]);
    expect(byName.ongebonden).toEqual(MODEL.parameters[5]);
    expect(byName.subsidie).toEqual(MODEL.parameters[6]);
  });

  test('a binding is about a model it is based on, or one of whose decisions it names', () => {
    const named = withBinding({ decisionKey: 'dak', inputs: INPUTS });
    expect(boundParameters(named.draft, MODEL)[0].concept).toBe('dak.oppervlakte');
    const listed = withBinding({ decisionKey: 'x', decisions: ['dak'], inputs: INPUTS });
    expect(boundParameters(listed.draft, MODEL)[0].concept).toBe('dak.oppervlakte');
    // another model's binding says nothing of this one, nor does one without inputs
    const other = withBinding({ decisionKey: 'iets anders', inputs: INPUTS });
    expect(boundParameters(other.draft, MODEL)).toEqual(MODEL.parameters);
    const empty = withBinding({ decisionKey: 'dak' });
    expect(boundParameters(empty.draft, MODEL)).toEqual(MODEL.parameters);
    expect(boundParameters(exampleDraft(), MODEL)).toEqual(MODEL.parameters);
  });

  test('an explanation lacks field labels while a declared field has none in it', () => {
    const { draft } = withBinding({
      fields: [{ id: 'woning.gebouwdVoor2019', type: 'boolean' }],
    });
    const EXPL_NL = 'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1';
    expect(lacksFieldLabels(draft, EXPL_NL)).toBe(true);
    setFieldLabels(draft, EXPL_NL, 'woning.gebouwdVoor2019', { label: 'Gebouwd vóór 2019?' });
    expect(lacksFieldLabels(draft, EXPL_NL)).toBe(false);
    // a ruleset that is no explanation of its own lacks nothing
    expect(lacksFieldLabels(draft, 'CVDR750157_1')).toBe(false);
  });
});
