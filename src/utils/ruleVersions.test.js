import {
  DamagedVersionListError,
  EMPTY_RULE_VERSIONS,
  fetchRuleVersions,
  mergeRuleVersions,
  ownRuleVersion,
  readVersionTag,
} from './ruleVersions';

/**
 * The versions of a service's published rules. The number is the entry
 * decision's camunda:versionTag; the list is what a publication says about every
 * version, so that an earlier one can still be found after a new one replaced it.
 */

const dmn = ({ root = '', required = '' } = {}) => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"
  xmlns:camunda="http://camunda.org/schema/1.0/dmn" id="d" name="d" namespace="n">
  <decision id="parameters" name="parameters" ${required} />
  <decision id="prognose" name="prognose" ${root}>
    <informationRequirement id="i"><requiredDecision href="#parameters" /></informationRequirement>
  </decision>
</definitions>`;

const TODAY = '2027-01-10';

const own = (overrides = {}) => ({
  number: '2026.1',
  deploymentId: 'dep-1',
  decisionKey: 'prognose',
  tenant: null,
  notes: 'Eerste versie.',
  example: true,
  ...overrides,
});

const first = {
  number: '2026.1',
  deploymentId: 'dep-1',
  decisionKey: 'prognose',
  issued: '2027-01-02',
  notes: 'Eerste versie.',
  example: true,
  previous: null,
};
const second = {
  ...first,
  number: '2026.2',
  deploymentId: 'dep-2',
  issued: '2027-01-03',
  notes: 'Tweede versie.',
  example: false,
  previous: '2026.1',
};
const EMPTY_LIST = { current: null, versions: [] };

describe('readVersionTag', () => {
  test('reads the tag of the entry decision', () => {
    expect(readVersionTag(dmn({ root: 'camunda:versionTag="2026.2"' }))).toBe('2026.2');
  });

  test('trims the tag', () => {
    expect(readVersionTag(dmn({ root: 'camunda:versionTag=" 2026.2 "' }))).toBe('2026.2');
  });

  test('ignores a tag on a decision the entry decision requires', () => {
    expect(readVersionTag(dmn({ required: 'camunda:versionTag="9"' }))).toBeNull();
  });

  test.each([
    ['no tag', dmn()],
    ['an empty tag', dmn({ root: 'camunda:versionTag=""' })],
    ['invalid XML', '<definitions'],
    ['no content', ''],
  ])('gives null for %s', (_, xml) => {
    expect(readVersionTag(xml)).toBeNull();
  });
});

describe('ownRuleVersion', () => {
  const uploaded = {
    fileName: 'p.dmn',
    content: dmn({ root: 'camunda:versionTag="2026.2"' }),
    decisionKey: 'prognose',
    deploymentId: 'dep-2',
    isImported: false,
    importedDmnBlocks: null,
  };
  const draft = { number: '2026.2', notes: 'Nieuw.', example: true };
  const state = { current: '2026.1', versions: [first], draft };

  test('takes an uploaded DMN from its tag and its own deployment', () => {
    expect(ownRuleVersion(uploaded, state)).toEqual({
      number: '2026.2',
      deploymentId: 'dep-2',
      decisionKey: 'prognose',
      tenant: null,
      notes: 'Nieuw.',
      example: true,
    });
  });

  test('names the decision that has the tag, whatever was chosen to evaluate', () => {
    expect(ownRuleVersion({ ...uploaded, decisionKey: 'parameters' }, state).decisionKey).toBe(
      'prognose'
    );
  });

  test('a new number starts without the notes and the example mark of another version', () => {
    const otherDraft = { number: '2026.1', notes: 'Over 2026.1.', example: true };

    expect(ownRuleVersion(uploaded, { ...state, draft: otherDraft })).toMatchObject({
      number: '2026.2',
      notes: '',
      example: false,
    });
  });

  test('a number from the list starts with its own record', () => {
    const list = { current: '2026.2', versions: [second, first], draft: null };

    expect(ownRuleVersion(uploaded, list)).toMatchObject({
      notes: 'Tweede versie.',
      example: false,
    });
  });

  test('carries the tenant of a test deployment', () => {
    expect(ownRuleVersion({ ...uploaded, deploymentTenant: 'TestOnly' }, state).tenant).toBe(
      'TestOnly'
    );
  });

  test('takes an imported DMN from the record of the current version', () => {
    const imported = { isImported: true, importedDmnBlocks: '<x> a cprmv:DecisionModel .' };

    expect(ownRuleVersion(imported, state)).toEqual({
      number: '2026.1',
      deploymentId: 'dep-1',
      decisionKey: 'prognose',
      tenant: null,
      notes: 'Eerste versie.',
      example: true,
    });
  });

  test('gives null without a DMN, without a tag, and for an import without versions', () => {
    const imported = { isImported: true, importedDmnBlocks: '<x> a cprmv:DecisionModel .' };

    expect(ownRuleVersion({ fileName: '', content: '' }, state)).toBeNull();
    expect(ownRuleVersion({ ...uploaded, content: dmn() }, state)).toBeNull();
    expect(ownRuleVersion(imported, EMPTY_RULE_VERSIONS)).toBeNull();
  });
});

describe('mergeRuleVersions', () => {
  test('starts a list with the first version', () => {
    expect(mergeRuleVersions(EMPTY_LIST, own(), TODAY)).toEqual({
      current: '2026.1',
      versions: [{ ...first, issued: TODAY }],
    });
  });

  test('puts a new version on top and leaves the earlier record as it was', () => {
    const merged = mergeRuleVersions(
      { current: '2026.1', versions: [first] },
      own({ number: '2026.2', deploymentId: 'dep-2', notes: 'Tweede versie.', example: false }),
      TODAY
    );

    expect(merged).toEqual({
      current: '2026.2',
      versions: [{ ...second, issued: TODAY }, first],
    });
  });

  test('keeps the date of a version that is published again, and takes its new notes', () => {
    const merged = mergeRuleVersions(
      { current: '2026.1', versions: [first] },
      own({ notes: 'Verbeterde tekst.', example: false }),
      TODAY
    );

    expect(merged.versions).toEqual([{ ...first, notes: 'Verbeterde tekst.', example: false }]);
  });

  test('can make an older version current without changing what came before what', () => {
    const merged = mergeRuleVersions(
      { current: '2026.2', versions: [second, first] },
      own(),
      TODAY
    );

    expect(merged.current).toBe('2026.1');
    expect(merged.versions.find((v) => v.number === '2026.1').previous).toBeNull();
    expect(merged.versions.find((v) => v.number === '2026.2').previous).toBe('2026.1');
  });

  test('a new version after that follows the newest one, not the one made current', () => {
    const merged = mergeRuleVersions(
      { current: '2026.1', versions: [first, second] },
      own({ number: '2026.3', deploymentId: 'dep-3' }),
      TODAY
    );

    expect(merged.versions[0]).toMatchObject({ number: '2026.3', previous: '2026.2' });
  });

  test('does not change the list it was given', () => {
    const list = { current: '2026.1', versions: [first] };
    const before = structuredClone(list);

    mergeRuleVersions(list, own({ number: '2026.2', deploymentId: 'dep-2' }), TODAY);

    expect(list).toEqual(before);
  });

  test.each([
    [
      'another deployment under a published number',
      { deploymentId: 'dep-9' },
      'Version 2026.1 is already published with another deployment. Import its .ttl to publish it again, or give the DMN a new version number.',
    ],
    [
      'a DMN that is not deployed',
      { deploymentId: null },
      'Deploy the DMN before you publish version 2026.1.',
    ],
    [
      'a test deployment',
      { tenant: 'TestOnly' },
      'Version 2026.1 is a temporary test deployment. Sign in as an author and deploy it again.',
    ],
    [
      'an invalid number',
      { number: '20 26' },
      'The version number "20 26" in the DMN is not valid.',
    ],
  ])('refuses %s', (_, overrides, message) => {
    expect(() =>
      mergeRuleVersions({ current: '2026.1', versions: [first] }, own(overrides), TODAY)
    ).toThrow(message);
  });
});

describe('fetchRuleVersions', () => {
  const SERVICE = 'https://regels.overheid.nl/services/svc';
  const config = { baseUrl: 'https://api.triply.example', account: 'acme', dataset: 'RONL' };
  const uri = (number) => ({ value: `${SERVICE}/versions/${number}` });
  const row = (version, current = '2026.2') => ({
    current: uri(current),
    version: uri(version.number),
    number: { value: version.number },
    deploymentId: { value: version.deploymentId },
    decisionKey: { value: version.decisionKey },
    issued: { value: version.issued },
    notes: { value: version.notes },
    status: {
      value: `http://purl.org/adms/status/${version.example ? 'UnderDevelopment' : 'Completed'}`,
    },
    ...(version.previous && { previous: uri(version.previous) }),
  });
  const answer = (bindings) => ({
    ok: true,
    status: 200,
    json: async () => ({ success: true, results: { bindings } }),
  });

  afterEach(() => {
    delete global.fetch;
  });

  test('reads the published list through the backend, for this service only', async () => {
    global.fetch = vi.fn().mockResolvedValue(answer([row(second), row(first)]));

    expect(await fetchRuleVersions(config, SERVICE)).toEqual({
      current: '2026.2',
      versions: [second, first],
    });

    const [url, request] = global.fetch.mock.calls[0];
    const { endpoint, query } = JSON.parse(request.body);
    expect(url).toMatch(/\/v1\/triplydb\/query$/);
    expect(endpoint).toBe('https://api.triply.example/datasets/acme/RONL/sparql');
    expect(query).toContain(`<${SERVICE}> dcat:hasVersion ?version`);
  });

  test('puts the current version first, whatever order the answer has', async () => {
    global.fetch = vi.fn().mockResolvedValue(answer([row(first), row(second)]));

    expect((await fetchRuleVersions(config, SERVICE)).versions[0].number).toBe('2026.2');
  });

  test('a service without versions gives an empty list', async () => {
    global.fetch = vi.fn().mockResolvedValue(answer([]));

    expect(await fetchRuleVersions(config, SERVICE)).toEqual(EMPTY_LIST);
  });

  test.each([
    ['a missing number', { number: undefined }],
    ['a missing deployment', { deploymentId: undefined }],
    ['a missing decision', { decisionKey: undefined }],
    ['a missing current version', { current: undefined }],
  ])('refuses a list with %s, rather than publish over it', async (_, missing) => {
    global.fetch = vi.fn().mockResolvedValue(answer([{ ...row(second), ...missing }]));

    await expect(fetchRuleVersions(config, SERVICE)).rejects.toThrow(DamagedVersionListError);
  });

  test('refuses a list in which a version stands twice', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(answer([row(second), { ...row(second), notes: { value: 'Anders.' } }]));

    await expect(fetchRuleVersions(config, SERVICE)).rejects.toThrow(DamagedVersionListError);
  });

  test('throws without a dataset to ask, on an HTTP error and on an unusable answer', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 502 });

    await expect(fetchRuleVersions({ dataset: 'RONL' }, SERVICE)).rejects.toThrow();
    expect(global.fetch).not.toHaveBeenCalled();
    await expect(fetchRuleVersions(config, SERVICE)).rejects.toThrow('HTTP 502');

    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ success: false }) });
    await expect(fetchRuleVersions(config, SERVICE)).rejects.toThrow();
  });
});
