import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  apiBase,
  CPRMV_API,
  describeMethod,
  DEV_PROXY,
  isRulesetId,
  lineageOf,
  loadMethods,
  lookUpRuleset,
  newerVersion,
  publicationMethods,
  resetMethods,
  resetVersions,
  rulesetFromAnswer,
} from './cprmv';
import answers from './fixtures/cprmv-answers.json';
import { organisationByIri } from './fixtures/registry';

vi.unmock('./cprmv');

const flevoland = organisationByIri('https://identifier.overheid.nl/tooi/id/provincie/pv24');
const json = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const notJson = (status) => ({
  ok: false,
  status,
  json: async () => {
    throw new SyntaxError('Unexpected token');
  },
});

/** A fetch that answers /methods with the recorded nodes, and the rest from `rules`. */
const api = (rules) =>
  vi.fn(async (url) => (url.endsWith('/methods') ? json(answers.methods) : rules(url)));

beforeEach(() => {
  resetMethods();
  resetVersions();
});

describe('ids and lineages', () => {
  test.each([
    ['CVDR750157_1', true],
    ['BWBR0015703_2026-07-01_0', true],
    ['DMN1.3_PLACEHOLDER_2026-03-01_1', true],
    ['https://wetten.overheid.nl/BWBR0015703', false],
    ['jci1.31:c:BWBR0015703&artikel=20', false],
  ])('%s is an id: %s', (text, expected) => expect(isRulesetId(text)).toBe(expected));

  test.each([
    ['CVDR750157_2', 'CVDR750157'],
    ['BWBR0015703_2026-07-01_0', 'BWBR0015703'],
    ['DMN1.3_PLACEHOLDER_2026-03-01_1', 'DMN1.3_PLACEHOLDER'],
    ['CVDR750157', 'CVDR750157'],
  ])('the lineage of %s is %s', (id, lineage) => expect(lineageOf(id)).toBe(lineage));

  describe('where the editor asks', () => {
    afterEach(() => vi.unstubAllEnvs());

    test('through the proxy on the dev server, the API itself elsewhere', () => {
      vi.stubEnv('DEV', true);
      expect(apiBase()).toBe(DEV_PROXY);
      vi.stubEnv('DEV', false);
      expect(apiBase()).toBe(CPRMV_API);
    });
  });
});

describe('methods', () => {
  test('the kinds and the echelon of a method: the lowest its kinds refine towards', () => {
    expect(describeMethod(answers.methods, 'cvdr')).toEqual({
      label: 'CVDR (NL)',
      methodKinds: ['AnalysisMethod'],
      echelon: 'Natural',
    });
    expect(describeMethod(answers.methods, 'dmn13')).toMatchObject({
      methodKinds: ['FormalisationMethod'],
      echelon: 'Logic',
    });
  });

  test('a method that is not there, or whose kinds say nothing of echelons', () => {
    expect(describeMethod(answers.methods, 'nope')).toBeNull();
    expect(describeMethod([{ '@id': 'https://x/methods/bare' }], 'bare')).toEqual({
      label: 'bare',
      methodKinds: [],
      echelon: null,
    });
  });

  test('/methods is asked once per session; a failure is not kept', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValue(json(answers.methods));
    await expect(loadMethods(fetchImpl)).rejects.toThrow('the CPRMV API answered 503');
    await loadMethods(fetchImpl);
    await loadMethods(fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('a ruleset from the API', () => {
  const cvdr = describeMethod(answers.methods, 'cvdr');

  test('the regulation, with its rules and the owner matched to the organisation', () => {
    const r = rulesetFromAnswer(answers.cvdr, cvdr, flevoland);
    expect(r).toMatchObject({
      id: 'CVDR750157_1',
      lineage: 'CVDR750157',
      title: 'Nadere regels Subsidie Thuisbatterij Provincie Flevoland',
      method: 'cvdr',
      echelon: 'Natural',
      language: 'nl',
      validFrom: '2026-01-12',
      status: 'published',
      owner: flevoland.iri,
      ownerName: 'Provincie Flevoland',
      outputOf: null,
      legalResource: 'https://lokaleregelgeving.overheid.nl/CVDR750157/1',
      isBasedOn: [],
      source: 'cprmv',
    });
    expect(r.rules.map((rule) => rule.id)).toEqual(['Artikel 5.', 'Artikel 10.']);
    expect(r.rules[0].text).toMatch(/^De hoogte van de subsidie voor een thuisbatterij/);
    // A rule's text is its own definition followed by its parts'.
    expect(r.rules[1].text).toMatch(/subsidiecriteria: Opslagcapaciteit: De aanvrager/);
    expect(r.methodInfo).toBeUndefined();
  });

  test('of another organisation, or without one chosen, the owner is only a name', () => {
    const other = { ...flevoland, iri: 'x', name: 'Gemeente Lelystad' };
    expect(rulesetFromAnswer(answers.cvdr, cvdr, other)).toMatchObject({
      owner: null,
      ownerName: 'Provincie Flevoland',
    });
    expect(rulesetFromAnswer(answers.cvdr, cvdr)).toMatchObject({ owner: null });
  });

  test('a law: no title in the answer, an owner named as a string', () => {
    const r = rulesetFromAnswer(answers.bwb, describeMethod(answers.methods, 'bwb'));
    expect(r).toMatchObject({
      id: 'BWBR0015703_2026-07-01_0',
      lineage: 'BWBR0015703',
      title: 'BWB BWBR0015703',
      ownerName: 'Sociale Zaken en Werkgelegenheid',
      legalResource: 'https://wetten.overheid.nl/BWBR0015703/2026-07-01',
    });
    expect(r.rules.map((rule) => rule.id)).toEqual(['Hoofdstuk 1']);
  });

  test('a method the editor has no entry for is described from /methods', () => {
    const answer = {
      'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#type': 'x#RuleSet',
      'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#id': 'X_1',
      'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#hasMethod':
        'https://cprmv.open-regels.nl/0.4.4/methods/new-method',
      'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#isOutputOf': {
        'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#id':
          'https://example.org/service/',
      },
      'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#isBasedOn': [
        'https://cprmv.open-regels.nl/rules/CVDR750157_1',
      ],
    };
    const r = rulesetFromAnswer(answer, {
      label: 'New (NL)',
      methodKinds: ['FormalisationMethod'],
      echelon: 'Logic',
    });
    expect(r).toMatchObject({
      title: 'New (NL) X',
      language: null,
      validFrom: null,
      ownerName: null,
      outputOf: 'https://example.org/service/',
      isBasedOn: ['CVDR750157_1'],
      legalResource: null,
      rules: [],
      methodInfo: {
        label: 'New (NL)',
        kind: 'Formalisation',
        term: 'cprmvmethods:new-method',
        methodKinds: ['FormalisationMethod'],
      },
    });
    expect(rulesetFromAnswer(answer, null)).toMatchObject({
      title: 'new-method X',
      echelon: null,
      methodInfo: { label: 'new-method', kind: 'Ruleset', methodKinds: [] },
    });
  });
});

describe('publication methods', () => {
  test('instances whose chain reaches a publication method, with their chains and formats', () => {
    const methods = publicationMethods(answers.publicationMethods);
    expect(methods.map((m) => m.id)).toEqual([
      'repository-overheid-nl-bwb',
      'repository-overheid-nl-cvdr',
      'dso',
      'operaton.open-regels.nl',
      'roo-uri',
    ]);
    expect(methods.find((m) => m.id === 'operaton.open-regels.nl')).toMatchObject({
      label: 'Operaton as repository at open-regels.nl IOU showcase environment',
      locationFormat:
        'https://operaton.open-regels.nl/engine-rest/deployment/{deploymentid}/resources/{resourceid}/data',
      idFormat: 'DMN1.3_{deploymentid}R{resourceid}_{date}_{index}',
      chain: expect.arrayContaining([
        'operaton.open-regels.nl',
        'iou-operaton',
        'operaton',
        'core-web',
        'dmn13',
      ]),
    });
  });

  test('an instance whose chain reaches no publication method is left out; a cycle ends', () => {
    const C = 'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#';
    const M = 'https://cprmv.open-regels.nl/0.4.4/methods/';
    const graph = [
      {
        '@id': `${M}a`,
        '@type': [`${M}b`],
        'https://cprmv.open-regels.nl/0.4.4/serve-api/repository-publication-location-format': [
          { '@value': 'https://x/{id}' },
        ],
      },
      {
        '@id': `${M}b`,
        '@type': [`${M}a`],
        [`${C}methodKind`]: [{ '@id': `${C}ExecutionMethod` }],
      },
    ];
    expect(publicationMethods(graph)).toEqual([]);
    graph[1][`${C}methodKind`] = [{ '@id': `${C}PublicationMethod` }];
    expect(publicationMethods(graph)).toEqual([
      {
        id: 'a',
        iri: `${M}a`,
        label: 'a',
        chain: ['a', 'b'],
        locationFormat: 'https://x/{id}',
        idFormat: null,
      },
    ]);
  });
});

describe('looking up a ruleset', () => {
  test('by id, from /rules', async () => {
    const fetchImpl = api(async () => json(answers.cvdr));
    const r = await lookUpRuleset(' CVDR750157_1 ', { organisation: flevoland, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith(`${apiBase()}/rules/CVDR750157_1`);
    expect(r).toMatchObject({ id: 'CVDR750157_1', echelon: 'Natural', owner: flevoland.iri });
  });

  test('by reference, through /ref', async () => {
    const fetchImpl = api(async () => json(answers.bwb));
    const r = await lookUpRuleset('https://wetten.overheid.nl/BWBR0015703', { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith(
      `${apiBase()}/ref?reference=${encodeURIComponent('https://wetten.overheid.nl/BWBR0015703')}`
    );
    expect(r.id).toBe('BWBR0015703_2026-07-01_0');
  });

  test('by a reference to an article: the ruleset the API redirected to', async () => {
    const rule = { 'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#type': 'x#Rule' };
    const fetchImpl = api(async (url) =>
      url.includes('/ref?')
        ? {
            ...json(rule),
            url: `${CPRMV_API}/rules/BWBR0015703_2026-12-21_latest%2CArtikel%2020%2Conderdeel%20a.`,
          }
        : json(answers.bwb)
    );
    const r = await lookUpRuleset('jci1.31:c:BWBR0015703&artikel=20&o=a.', { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith(`${apiBase()}/rules/BWBR0015703_2026-12-21_latest`);
    expect(r.id).toBe('BWBR0015703_2026-07-01_0');
  });

  test('a decision model is a kind of ruleset', async () => {
    const dmn = {
      ...answers.cvdr,
      'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#type':
        'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#DecisionModel',
    };
    expect(
      (await lookUpRuleset('CVDR750157_1', { fetchImpl: api(async () => json(dmn)) })).id
    ).toBe('CVDR750157_1');
  });

  test('without /methods, the ruleset still comes, without an echelon', async () => {
    const fetchImpl = vi.fn(async (url) =>
      url.endsWith('/methods') ? json({}, 500) : json(answers.cvdr)
    );
    expect(await lookUpRuleset('CVDR750157_1', { fetchImpl })).toMatchObject({
      id: 'CVDR750157_1',
      echelon: null,
    });
  });

  test.each([
    ['a 404', json({ error: 'HTTP Error 404: Not Found' }, 502), 'the CPRMV API does not know X_9'],
    [
      'an error with status 200',
      json({ error: 'not a valid or supported reference...' }),
      'does not know X_9',
    ],
    ['another error', json({ error: 'boom' }, 500), 'the CPRMV API answered boom'],
    ['an id no method recognises', json({ detail: 'x' }, 422), 'the CPRMV API does not know X_9'],
    ['no JSON', notJson(503), 'the CPRMV API answered 503'],
    ['no JSON, not found', notJson(404), 'the CPRMV API does not know X_9'],
    [
      'a part of a ruleset',
      json({ 'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#type': 'x#Rule' }),
      'X_9 is not a ruleset but a part of one',
    ],
    [
      'a part whose ruleset is itself',
      {
        ...json({ 'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#type': 'x#Rule' }),
        url: `${CPRMV_API}/rules/X_9`,
      },
      'X_9 is not a ruleset but a part of one',
    ],
  ])('refuses %s', async (_, response, message) => {
    const fetchImpl = api(async () => response);
    await expect(lookUpRuleset('X_9', { fetchImpl })).rejects.toThrow(message);
  });
});

describe('a newer version', () => {
  const v1 = rulesetFromAnswer(answers.cvdr, null);
  const v2Answer = {
    ...answers.cvdr,
    'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#id': 'CVDR750157_2',
    'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#validFrom': '2026-10-01',
  };

  test('the lineage answers with the version in effect today; asked once', async () => {
    const fetchImpl = api(async () => json(v2Answer));
    const newer = await newerVersion(v1, { fetchImpl });
    expect(newer).toMatchObject({ id: 'CVDR750157_2', validFrom: '2026-10-01' });
    expect(fetchImpl).toHaveBeenCalledWith(`${apiBase()}/rules/CVDR750157`);
    await newerVersion(v1, { fetchImpl });
    expect(fetchImpl.mock.calls.filter(([url]) => url.includes('/rules/'))).toHaveLength(1);
  });

  test('none when the version in effect is the one given, or an earlier one', async () => {
    expect(await newerVersion(v1, { fetchImpl: api(async () => json(answers.cvdr)) })).toBeNull();
    resetVersions();
    const v2 = rulesetFromAnswer(v2Answer, null);
    expect(await newerVersion(v2, { fetchImpl: api(async () => json(answers.cvdr)) })).toBeNull();
  });

  test('a failure is not kept: the next call asks again', async () => {
    const fetchImpl = api(
      vi.fn().mockResolvedValueOnce(json({}, 500)).mockResolvedValue(json(v2Answer))
    );
    await expect(newerVersion(v1, { fetchImpl })).rejects.toThrow('answered 500');
    expect(await newerVersion(v1, { fetchImpl })).toMatchObject({ id: 'CVDR750157_2' });
  });
});
