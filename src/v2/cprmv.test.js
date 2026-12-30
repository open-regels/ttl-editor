import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  apiBase,
  basedOnOf,
  CPRMV_API,
  describeMethod,
  DEV_PROXY,
  isDeploymentDmnId,
  isRulesetId,
  lineageOf,
  loadMethods,
  lookUpPackageRuleset,
  lookUpRuleset,
  newerVersion,
  publicationMethods,
  rawExtension,
  rawFiles,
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

  test('the rules are a tree: each part with its own text', () => {
    const [, article10] = rulesetFromAnswer(answers.cvdr, cvdr, flevoland).rules;
    expect(article10.own).toMatch(/^Om voor een subsidie in aanmerking te kunnen komen/);
    expect(article10.parts.length).toBeGreaterThan(0);
    expect(article10.parts[0]).toMatchObject({ basedOn: [] });
    expect(article10.parts[0]).not.toHaveProperty('text');
  });

  test('of another organisation, or without one chosen, the owner is its competent authority', () => {
    const other = { ...flevoland, iri: 'x', name: 'Gemeente Lelystad' };
    const owned = { owner: flevoland.iri, ownerName: 'provincie Flevoland' };
    expect(rulesetFromAnswer(answers.cvdr, cvdr, other)).toMatchObject(owned);
    expect(rulesetFromAnswer(answers.cvdr, cvdr)).toMatchObject(owned);
  });

  /** The CVDR answer, its competent authority as the organisation register leaves it. */
  const authority = (a) => ({
    ...answers.cvdr,
    'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#isOutputOf': {
      'http://data.europa.eu/m8g/hasCompetentAuthority': a,
    },
  });
  const named = (name) => ({ 'http://www.w3.org/2004/02/skos/core#prefLabel': name });

  test('an authority the register does not know is a name: the chosen organisation when it reads the same', () => {
    expect(
      rulesetFromAnswer(authority(named('PROVINCIE FLEVOLAND')), cvdr, flevoland)
    ).toMatchObject({ owner: flevoland.iri, ownerName: 'Provincie Flevoland' });
    expect(
      rulesetFromAnswer(authority(named('Waterschap Zuiderzeeland')), cvdr, flevoland)
    ).toMatchObject({ owner: null, ownerName: 'Waterschap Zuiderzeeland' });
  });

  test('several authorities are named together; the first with an IRI owns it', () => {
    const eu = 'http://publications.europa.eu/resource/authority/corporate-body/';
    const r = rulesetFromAnswer(
      authority([named('Raad'), { '@id': `${eu}EP` }, `${eu}CONSIL`]),
      cvdr
    );
    expect(r).toMatchObject({ owner: `${eu}EP`, ownerName: 'Raad' });
    expect(rulesetFromAnswer(authority([]), cvdr)).toMatchObject({ owner: null, ownerName: null });
  });

  test('a law: no title in the answer, its ministry as the owner', () => {
    const r = rulesetFromAnswer(answers.bwb, describeMethod(answers.methods, 'bwb'));
    expect(r).toMatchObject({
      id: 'BWBR0015703_2026-07-01_0',
      lineage: 'BWBR0015703',
      title: 'BWB BWBR0015703',
      owner: 'https://identifier.overheid.nl/tooi/id/ministerie/mnre1073',
      ownerName: 'ministerie van Sociale Zaken en Werkgelegenheid',
      outputOf: null,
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
        '@id': 'https://example.org/service/',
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

describe('a decision model from the API', () => {
  const dmn13 = describeMethod(answers.methods, 'dmn13');

  test('its rules without the diagram and the empty parts', () => {
    const r = rulesetFromAnswer(answers.dmn, dmn13);
    expect(r.rules.map((rule) => rule.id)).toEqual([
      'SubsidieConstantenThuisbatterij',
      'RechtOpSubsidieThuisbatterij',
      'InputData_AanvragerFailliet',
    ]);
    const ids = JSON.stringify(r.rules);
    expect(ids).not.toMatch(/DMN(Diagram|Shape|Edge)_/);
    expect(ids).not.toContain('"id":""');
  });

  test('its parameters, as far as the tree tells them (open-regels/cprmv#101)', () => {
    const { parameters } = rulesetFromAnswer(answers.dmn, dmn13);
    expect(parameters.filter((p) => p.role === 'input').map((p) => p.name)).toEqual([
      'aanvragerFailliet',
      'provincieWoning',
      'relatieTotWoning',
      'toestemmingEigenaar',
      'rekeningNaamKomtOvereen',
    ]);
    expect(parameters.find((p) => p.name === 'aanvragerFailliet')).toEqual({
      name: 'aanvragerFailliet',
      role: 'input',
      type: null,
      concept: null,
      decisions: ['RechtOpSubsidieThuisbatterij'],
      named: true,
    });
    // outputs carry only their id; a decision without inputs or requirements gives fixed values
    expect(
      parameters.filter((p) => p.role !== 'input').map((p) => [p.role, p.name, p.named])
    ).toEqual([
      ['constant', 'Output_Constanten_SubsidiePercentage', false],
      ['constant', 'Output_Constanten_SubsidieMinimum', false],
      ['constant', 'Output_Constanten_SubsidieMaximum', false],
      ['constant', 'Output_Constanten_MinimaleNoodzakelijkeKosten', false],
      ['output', 'Output_RechtOpSubsidie', false],
      ['output', 'Output_Reden', false],
    ]);
  });

  test('without decision tables: the decisions are its outputs and its input data its inputs', () => {
    const { parameters } = rulesetFromAnswer(answers.dmnLiteral, dmn13);
    expect(parameters.map((p) => [p.role, p.name, p.decisions])).toEqual([
      ['constant', 'parameters_2026', ['parameters_2026']],
      ['output', 'tariefgroep', ['tariefgroep']],
      ['input', 'InputData_persoon', []],
    ]);
  });

  test('another method has no parameters from its rules', () => {
    expect(
      rulesetFromAnswer(answers.cvdr, describeMethod(answers.methods, 'cvdr')).parameters
    ).toEqual([]);
  });
});

describe('what a rule is based on', () => {
  test('a rule path, as an IRI or as it is, its parts decoded', () => {
    expect(basedOnOf('https://cprmv.open-regels.nl/rules/CVDR750157_1,Artikel%2010.')).toEqual({
      ruleset: 'CVDR750157_1',
      rule: 'Artikel 10.',
    });
    expect(basedOnOf('CVDR750157_1,Artikel 10.,lid 1.')).toEqual({
      ruleset: 'CVDR750157_1',
      rule: 'Artikel 10.,lid 1.',
    });
    expect(
      basedOnOf({ 'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#id': 'X_1,r%' })
    ).toEqual({ ruleset: 'X_1', rule: 'r%' });
  });

  test('a ruleset alone, or nothing, is no rule', () => {
    expect(basedOnOf('CVDR750157_1')).toBeNull();
    expect(basedOnOf({})).toBeNull();
    expect(basedOnOf(',x')).toBeNull();
  });

  test('a rule that states it keeps it', () => {
    const C = 'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#';
    const answer = structuredClone(answers.dmn);
    const parts = answer[`${C}hasPart`];
    parts.RechtOpSubsidieThuisbatterij[`${C}isBasedOn`] =
      'https://cprmv.open-regels.nl/rules/CVDR750157_1,Artikel%2010.';
    const r = rulesetFromAnswer(answer, describeMethod(answers.methods, 'dmn13'));
    expect(r.rules[1].basedOn).toEqual([{ ruleset: 'CVDR750157_1', rule: 'Artikel 10.' }]);
  });
});

describe('a deployment-based DMN id', () => {
  const id =
    'DMN1.3_4edd50ee-f951-11f1-938d-9ede454954c0R4edd50f3-f951-11f1-938d-9ede454954c0_2026-12-21_1';
  test('is told from a key-based one', () => {
    expect(isDeploymentDmnId(id)).toBe(true);
    expect(isDeploymentDmnId('DMN1.3_RechtOpSubsidieThuisbatterij_2026-12-16_27')).toBe(false);
  });

  test('has no versions to compare, and the API is not asked', async () => {
    const fetchImpl = vi.fn();
    await expect(newerVersion({ id, lineage: lineageOf(id) }, { fetchImpl })).rejects.toThrow(
      'its id names one deployment, which has no versions'
    );
    expect(fetchImpl).not.toHaveBeenCalled();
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
      keyIdFormat: 'DMN1.3_{key}_{date}_{index}',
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
        keyIdFormat: null,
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

describe('a ruleset in a package of the service model repository', () => {
  const PS = 'PS_pv24_thuisbatterij_2026-03-01_5';
  const DMN = 'DMN1.3_SubsidieConstantenThuisbatterij_2026-12-16_27';
  const THUISBATTERIJ =
    'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/';

  const packageApi = (answer = answers.packageRuleset) => api(async () => json(answer));

  test('is asked through the rule path of its description version, and keeps both', async () => {
    const fetchImpl = packageApi();
    const r = await lookUpPackageRuleset(PS, DMN, {
      service: THUISBATTERIJ,
      organisation: flevoland,
      fetchImpl,
    });
    expect(fetchImpl).toHaveBeenCalledWith(`${apiBase()}/rules/${PS},${DMN}`);
    expect(r).toMatchObject({
      id: DMN,
      method: 'dmn13',
      outputOf: THUISBATTERIJ,
      fromPackage: PS,
      owner: null,
    });
    expect(r.rules).toHaveLength(2);
  });

  test('says when no method is named by its IRI, as the JSON view gave it before cprmv#117', async () => {
    const answer = {
      ...answers.packageRuleset,
      'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#hasMethod': { id: 'DMN 1.3' },
    };
    await expect(
      lookUpPackageRuleset(PS, DMN, { service: THUISBATTERIJ, fetchImpl: packageApi(answer) })
    ).rejects.toThrow(`the CPRMV API names no method of ${DMN}`);
  });

  test('says when the version holds no such ruleset', async () => {
    const error = `The service description version ${PS} holds no rule set X.`;
    const fetchImpl = api(async () => json({ error }));
    await expect(
      lookUpPackageRuleset(PS, 'X', { service: THUISBATTERIJ, fetchImpl })
    ).rejects.toThrow(`the CPRMV API answered ${error}`);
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

describe('the originals of rulesets (/raw)', () => {
  const text = (body, status = 200) => ({ ok: status === 200, status, text: async () => body });

  test('the extension is that of the method, or what the content looks like', () => {
    expect(rawExtension('dmn13', '<definitions/>')).toBe('dmn');
    expect(rawExtension('bwb', '  <toestand/>')).toBe('xml');
    expect(rawExtension('x', '{"a": 1}')).toBe('json');
    expect(rawExtension('x', '[1]')).toBe('json');
    expect(rawExtension('x', 'plain')).toBe('txt');
  });

  test('only rulesets the API described are asked for; those it has no original of are missing', async () => {
    const fetchImpl = vi.fn(async (url) =>
      url.includes('DMN1.3_A') ? text('<definitions/>') : text('', 404)
    );
    const result = await rawFiles(
      [
        { id: 'DMN1.3_A_2026-01-01_1', method: 'dmn13', source: 'cprmv' },
        { id: 'CVDR1_1', method: 'cvdr', source: 'cprmv' },
        { id: 'X_PLACEHOLDER_1', method: 'dmn13' },
        // a local variant copies its original's source, and is never asked for
        {
          id: 'DMN1.3_A_pv24_2026-03-01_1',
          method: 'dmn13',
          source: 'cprmv',
          variant: true,
          implicitFrom: 'DMN1.3_A_2026-01-01_1',
        },
        undefined,
      ],
      fetchImpl
    );
    expect(result).toEqual({
      raw: {
        'DMN1.3_A_2026-01-01_1': {
          content: '<definitions/>',
          extension: 'dmn',
          type: 'application/xml',
        },
      },
      missing: ['CVDR1_1'],
      unknown: ['X_PLACEHOLDER_1'],
      variants: [{ id: 'DMN1.3_A_pv24_2026-03-01_1', basedOn: 'DMN1.3_A_2026-01-01_1' }],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][0]).toMatch(/\/raw\/DMN1\.3_A_2026-01-01_1$/);
  });

  test('a plain-text original is text/plain', async () => {
    const { raw } = await rawFiles([{ id: 'T_1', method: 'x', source: 'cprmv' }], async () =>
      text('rules')
    );
    expect(raw.T_1).toEqual({ content: 'rules', extension: 'txt', type: 'text/plain' });
  });
});
