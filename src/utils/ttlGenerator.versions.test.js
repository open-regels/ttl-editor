import parseTTLEnhanced from '../parseTTL.enhanced';
import { splitRuleVersions } from './ruleVersions';
import { TTLGenerator } from './ttlGenerator';

/**
 * The version list in a publication: written by the generator, read back on
 * import. What matters most is the service without versions: it must come out
 * exactly as it did before there was a list.
 */

const SERVICE = 'https://regels.overheid.nl/services/svc';

const first = {
  number: '2026.1',
  deploymentId: 'dep-1',
  decisionKey: 'prognose',
  issued: '2027-01-02',
  notes: 'Zegt "a"; met \\n erin.\nregel 2.',
  example: true,
  previous: null,
};
const second = {
  number: '2026.2',
  deploymentId: 'dep-2',
  decisionKey: 'prognose',
  issued: '2027-01-03',
  notes: 'Tweede versie.',
  example: false,
  previous: '2026.1',
};
const LIST = { current: '2026.2', versions: [second, first] };

const DMN_BLOCK = `<${SERVICE}/dmn> a cprmv:DecisionModel ;
    dct:identifier "prognose" ;
    dct:title "prognose.dmn"@nl .`;

const state = (overrides = {}) => ({
  service: { identifier: 'svc', name: 'Dienst', description: 'Een dienst.', language: 'nl' },
  organization: { identifier: '', name: '', homepage: '', spatial: '', logo: '' },
  legalResource: { bwbId: '', version: '', title: '', description: '' },
  temporalRules: [],
  parameters: [],
  cprmvRules: [],
  concepts: [],
  cost: { identifier: '' },
  output: { identifier: '' },
  dmnData: { isImported: true, importedDmnBlocks: DMN_BLOCK, fileName: '', content: '' },
  vendorService: {},
  ...overrides,
});
const generate = (overrides) => new TTLGenerator(state(overrides)).generate();

/** The statement about one version, from its subject to its full stop. */
const blockOf = (ttl, number) => {
  const start = ttl.indexOf(`<${SERVICE}/versions/${number}> a dcat:Resource`);
  return ttl.slice(start, ttl.indexOf(' .\n', start) + 3);
};

describe('writing the version list', () => {
  const ttl = generate({ ruleVersionList: LIST });

  test('binds the adms prefix once', () => {
    expect(ttl.match(/@prefix adms: <http:\/\/www\.w3\.org\/ns\/adms#> \./g)).toHaveLength(1);
  });

  test('the service names its current version and every version', () => {
    const service = ttl.slice(ttl.indexOf(`<${SERVICE}> a cpsv:PublicService`));
    const statement = service.slice(0, service.indexOf(' .\n') + 3);

    expect(statement).toContain(`    dcat:hasCurrentVersion <${SERVICE}/versions/2026.2> ;\n`);
    expect(statement).toContain(`    dcat:hasVersion <${SERVICE}/versions/2026.2> ;\n`);
    expect(statement).toContain(`    dcat:hasVersion <${SERVICE}/versions/2026.1> `);
  });

  test('a version says what it is, when, and which deployment runs it', () => {
    expect(blockOf(ttl, '2026.2')).toBe(`<${SERVICE}/versions/2026.2> a dcat:Resource ;
    dcat:version "2026.2" ;
    dcat:previousVersion <${SERVICE}/versions/2026.1> ;
    dct:issued "2027-01-03"^^xsd:date ;
    adms:versionNotes "Tweede versie."@nl ;
    adms:status <http://purl.org/adms/status/Completed> ;
    dct:identifier "prognose" ;
    cprmv:deploymentId "dep-2" .
`);
  });

  test('the first version has no previous one, and an example is under development', () => {
    expect(blockOf(ttl, '2026.1')).not.toContain('dcat:previousVersion');
    expect(blockOf(ttl, '2026.1')).toContain(
      'adms:status <http://purl.org/adms/status/UnderDevelopment> ;'
    );
  });

  test('a version without notes has no versionNotes', () => {
    const bare = generate({
      ruleVersionList: { current: '2026.1', versions: [{ ...first, notes: '' }] },
    });

    expect(blockOf(bare, '2026.1')).not.toContain('adms:versionNotes');
  });

  test.each([
    ['an empty list', { ruleVersionList: { current: null, versions: [] } }, {}],
    [
      'the 0.3.2 export',
      { ruleVersionList: LIST, cprmvVersion: '0.3.2' },
      { cprmvVersion: '0.3.2' },
    ],
  ])('%s leaves the output byte for byte as it was', (_, withList, without) => {
    expect(generate(withList)).toBe(generate(without));
  });
});

describe('reading the version list', () => {
  const ttl = generate({ ruleVersionList: LIST });

  test('gives back the list that was written, notes with quotes and line breaks included', () => {
    expect(parseTTLEnhanced(ttl).ruleVersions).toEqual(LIST);
  });

  test('reads a file with Windows line endings', () => {
    expect(splitRuleVersions(ttl.replace(/\n/g, '\r\n')).list).toEqual(LIST);
  });

  test('leaves the service as it was', () => {
    expect(parseTTLEnhanced(ttl).service).toEqual(parseTTLEnhanced(generate()).service);
  });

  test('keeps the versions out of the preserved DMN, also right after it', () => {
    const start = ttl.indexOf(`<${SERVICE}/versions/2026.2> a`);
    const versions = blockOf(ttl, '2026.2') + '\n' + blockOf(ttl, '2026.1');
    const moved = `${ttl.slice(0, start)}${ttl.slice(start).replace(versions, '')}\n${versions}`;
    const parsed = parseTTLEnhanced(moved);

    expect(parsed.importedDmnBlocks).toContain('cprmv:DecisionModel');
    expect(parsed.importedDmnBlocks).not.toContain('/versions/');
    expect(parsed.ruleVersions).toEqual(LIST);
  });

  test('a file without versions gives an empty list', () => {
    expect(parseTTLEnhanced(generate()).ruleVersions).toEqual({ current: null, versions: [] });
  });
});
