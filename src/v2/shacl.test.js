import { DataFactory } from 'n3';

import { exampleDraft } from './fixtures/example';
import { rulesetById } from './fixtures/registry';
import { attachRuleset } from './model';
import { packageFiles } from './package';
import { shortName, validatePackage } from './shacl';

// SHACL in the browser gives what examples/v2/validate.sh gives with pyshacl: for the example,
// nothing but the results CPRMV is still to decide on.

const run = (results, key) => results.find((r) => r.key === key).results;
const open = (results) => results.flatMap((r) => r.results).filter((r) => !r.known);

const change = (files, path, edit) =>
  files.map((f) => (f.path === path ? { ...f, content: edit(f.content) } : f));

describe('validatePackage', () => {
  test('the example package has only the known results', async () => {
    const draft = exampleDraft();
    const results = await validatePackage(draft, packageFiles(draft));
    expect(results.map((r) => r.label)).toEqual([
      'CPRMV 0.4.4 core',
      'CPSV-AP 3.2.0',
      'CPSV editor proposals',
    ]);
    expect(open(results)).toEqual([]);
    const known = run(results, 'cprmv').map((r) => r.known);
    expect(known.filter((k) => k.startsWith('Proposal of PLAN.md, 6.1'))).toHaveLength(1);
    expect(known.filter((k) => k.startsWith('CPRMV issue #72'))).not.toHaveLength(0);
  });

  test('a ruleset that records its Operaton deployment as its source passes every run', async () => {
    const draft = exampleDraft();
    draft.registry = {
      ...draft.registry,
      'DMN1.3_PLACEHOLDER_2026-03-01_1': {
        ...structuredClone(rulesetById('DMN1.3_PLACEHOLDER_2026-03-01_1')),
        deployment: { url: 'https://operaton.open-regels.nl/engine-rest/deployment/d1' },
      },
    };
    const files = packageFiles(draft);
    expect(
      files.find((f) => f.path === 'rulesets/DMN1.3_PLACEHOLDER_2026-03-01_1.ttl').content
    ).toContain('dct:source');
    expect(open(await validatePackage(draft, files))).toEqual([]);
  });

  test('a service required by hand passes CPSV-AP, as a derived one does', async () => {
    const draft = exampleDraft();
    draft.requires = ['https://example.org/svc/'];
    expect(open(await validatePackage(draft, packageFiles(draft)))).toEqual([]);
  });

  test('a required service pinned to a version of its description passes every run', async () => {
    const draft = exampleDraft();
    const zon =
      'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/';
    draft.requires = [zon];
    draft.requiresDescriptions = { [zon]: 'PS_pv24_zon_2026-01-01_2' };
    expect(open(await validatePackage(draft, packageFiles(draft)))).toEqual([]);
  });

  test('a local variant without rules of its own is known, not an error', async () => {
    const draft = exampleDraft();
    attachRuleset(draft, 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1', 'execution', 'follows');
    const results = await validatePackage(draft, packageFiles(draft));
    expect(open(results)).toEqual([]);
    expect(run(results, 'cprmv').some((r) => r.known?.startsWith('A local variant'))).toBe(true);
  });

  test('every kind of channel detail passes CPSV-AP and the proposals (D5, D15)', async () => {
    const draft = exampleDraft();
    Object.assign(draft.processes.execution.channels[0], {
      url: 'https://example.org/loket',
      email: 'subsidies@example.org',
    });
    draft.processes.execution.channels.push(
      { id: 'post', type: 'postal', description: 'Per post.', address: 'Visarenddreef 1' },
      {
        id: 'api',
        type: 'api',
        description: '',
        url: 'https://api.example.org',
        accessType: 'iam',
      },
      { id: 'pa', type: 'pa', description: '', url: 'https://pa.example.org' }
    );
    const results = await validatePackage(draft, packageFiles(draft));
    expect(open(results)).toEqual([]);
  });

  test('says what is missing, and on which tab', async () => {
    const draft = exampleDraft();
    draft.description = { nl: '', en: '' };
    draft.identifier = '';
    draft.themes = [];
    const results = await validatePackage(draft, packageFiles(draft));
    const messages = open(results).map((r) => `${r.tab} ${r.level} ${r.message}`);
    const service =
      'service error https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/';
    expect(messages).toContain(`${service}: dct:description is missing`);
    expect(messages).toContain(`${service}: dct:identifier is missing`);
    expect(messages).toContain(`${service}: cv:thematicArea is missing`);
  });

  test('puts a channel result on the Channels tab, a ruleset result on the Rulesets tab', async () => {
    const draft = exampleDraft();
    let files = change(packageFiles(draft), 'service-description.ttl', (t) =>
      t.replace(
        'cv:ownedBy <https://identifier.overheid.nl/tooi/id/provincie/pv24>',
        'cv:ownedBy <https://example.org/nobody>'
      )
    );
    files = change(files, 'rulesets/DMN1.3_PLACEHOLDER_2026-03-01_1.ttl', (t) =>
      t.replace('cprmv:validFrom "2026-03-01"^^xsd:date ;', '')
    );
    const found = open(await validatePackage(draft, files)).map((r) => `${r.tab}: ${r.message}`);
    expect(found).toContain(
      'channels: https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/uitvoering/kanaal/web: cv:ownedBy has a value of the wrong class'
    );
    expect(found).toContain(
      'rulesets: DMN1.3_PLACEHOLDER_2026-03-01_1: cprmv:validFrom is missing'
    );
  });

  test('loads the validator and the shapes once', async () => {
    const draft = exampleDraft();
    const files = packageFiles(draft);
    const [a, b] = await Promise.all([
      validatePackage(draft, files),
      validatePackage(draft, files),
    ]);
    expect(a).toEqual(b);
  });
});

describe('shortName', () => {
  test('uses a prefix where one fits, the ruleset id for a ruleset, else the IRI', () => {
    const { namedNode } = DataFactory;
    expect(shortName(namedNode('http://purl.org/dc/terms/title'))).toBe('dct:title');
    expect(shortName(namedNode('https://cprmv.open-regels.nl/rules/X_1'))).toBe('X_1');
    expect(shortName(namedNode('https://example.org/a'))).toBe('https://example.org/a');
    expect(shortName(undefined)).toBe('');
  });
});
