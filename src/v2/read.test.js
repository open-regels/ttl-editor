import { exampleDraft } from './fixtures/example';
import { rulesetById } from './fixtures/registry';
import { addedRequires, attachRuleset, rememberRuleset, unknownRulesetIds } from './model';
import { packageFiles, zipPackage } from './package';
import { PackageError, readPackage, unzipPackage } from './read';
import { serviceDescription } from './types';

// The round trip of PLAN.md, phase 2: a draft written as a package and read back is the
// same draft. serialize.test.js pins what is written; this pins that nothing is lost.

/**
 * What Open makes of a package (V2App, openBytes): the draft read, and the rulesets it refers to
 * described as the CPRMV API would, here by the fixtures; what they derive is then not required
 * by hand.
 */
function opened(files) {
  const draft = readPackage(files);
  for (const id of unknownRulesetIds(draft))
    if (rulesetById(id)) rememberRuleset(draft, structuredClone(rulesetById(id)));
  draft.requires = addedRequires(draft);
  return draft;
}

/**
 * A draft as a description, without the rulesets it knows (registry): those are what the CPRMV
 * API said, kept while the page is open, not part of the package.
 */
const described = (draft) => {
  const { registry: _, ...rest } = serviceDescription(draft);
  return rest;
};

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** A draft that uses what the example does not: a variant, a logo, channel details, gaps. */
function fullDraft() {
  const draft = exampleDraft();
  attachRuleset(draft, 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1', 'execution', 'follows');
  draft.logo = {
    source: 'https://www.flevoland.nl/logo.png',
    retrievedAt: '2026-12-21T09:00:00.000Z',
    type: 'image/png',
    data: PNG,
  };
  draft.title.en = '';
  // a service required by hand, next to the one the ISDE variant derives
  draft.requires = [
    'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/',
  ];
  draft.keywords.push({ value: 'batterij, "thuis"', lang: 'nl' });
  const execution = draft.processes.execution;
  execution.outputs.push({ id: 'afwijzing', title: '', conformsTo: null });
  // as the Turtle holds it: a URL, normalised (serialize.js, webAddress)
  execution.channels[0].url = 'https://example.org/loket?a=1&b=%222%22';
  execution.channels[0].email = 'subsidies@example.org';
  execution.channels.push({
    id: 'post',
    type: 'postal',
    description: 'Per post.',
    address: 'Visarenddreef 1\n8232 PH Lelystad',
    ownedByOrganisation: false,
  });
  execution.channels.push({ id: 'balie', type: 'other', description: '' });
  execution.channels.push({
    id: 'api',
    type: 'api',
    description: '',
    url: 'https://api.example.org/v1',
    accessType: 'iam',
  });
  execution.channels.push({
    id: 'assistent',
    type: 'pa',
    description: '',
    url: 'https://pa.example.org/thuisbatterij',
  });
  draft.processes.support.channels[0].phone = '+31 320 265 265';
  draft.catalog = {
    validFrom: '2026-04-01',
    publishedOn: '2026-03-15',
    index: 2,
    descriptionIndex: 3,
  };
  return draft;
}

describe('the typed model', () => {
  test('the example draft is already in its canonical shape', () => {
    expect(serviceDescription(exampleDraft())).toEqual(exampleDraft());
  });

  test('puts attachments in process order, what a process produces first', () => {
    const draft = serviceDescription({
      ...exampleDraft(),
      rulesets: [
        { id: 'B', process: 'execution', role: 'follows' },
        { id: 'A', process: 'contractManagement', role: 'follows' },
        { id: 'A', process: 'contractManagement', role: 'produces' },
        { id: 'C', process: 'support', role: 'follows' },
        { id: 'D', process: 'execution', role: 'follows' },
      ],
    });
    expect(draft.rulesets.map((r) => `${r.process}/${r.role}/${r.id}`)).toEqual([
      'contractManagement/produces/A',
      'contractManagement/follows/A',
      'execution/follows/B',
      'execution/follows/D',
      'support/follows/C',
    ]);
  });

  test('drops empty optional values and fills what is missing', () => {
    const draft = serviceDescription({ catalog: { validFrom: '2026-01-01' } });
    expect(draft.organisation).toBeNull();
    expect(draft.title).toEqual({ nl: '', en: '' });
    expect(draft.processes.execution).toEqual({ description: '', outputs: [], channels: [] });
    expect(draft.logo).toBeNull();
  });
});

describe('readPackage, required services', () => {
  test('a dct:requires the rulesets derive is not read as one added by hand', () => {
    const draft = fullDraft();
    draft.requires.push('https://identifier.overheid.nl/tooi/id/upl/PLACEHOLDER/isde/');
    expect(opened(packageFiles(draft)).requires).toEqual([
      'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/',
    ]);
  });

  test('reads the version each required service is pinned to, and its own version apart', () => {
    const draft = fullDraft();
    const zon =
      'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/';
    // a pinned version with another index than this service's own
    draft.requiresDescriptions = { [zon]: 'PS_pv24_zon_2026-01-01_7' };
    const read = readPackage(packageFiles(draft));
    expect(read.requiresDescriptions).toEqual({ [zon]: 'PS_pv24_zon_2026-01-01_7' });
    expect(read.catalog.descriptionIndex).toBe(draft.catalog.descriptionIndex);
  });
});

describe('readPackage, a local variant of a ruleset not described yet', () => {
  test('is read, and its service required by hand until Open describes the original', () => {
    const draft = exampleDraft();
    const zon = 'https://example.org/zon/';
    draft.registry = {
      ...draft.registry,
      'DMN1.3_ZON_2026-01-01_1': {
        ...structuredClone(rulesetById('DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1')),
        id: 'DMN1.3_ZON_2026-01-01_1',
        lineage: 'DMN1.3_ZON',
        owner: null,
        outputOf: zon,
      },
    };
    attachRuleset(draft, 'DMN1.3_ZON_2026-01-01_1', 'execution', 'follows');
    const read = opened(packageFiles(draft));
    expect(read.variants).toEqual(draft.variants);
    expect(unknownRulesetIds(read)).toEqual(['DMN1.3_ZON_2026-01-01_1']);
    expect(read.requires).toEqual([zon]);
  });
});

describe('readPackage', () => {
  test('reads the example package back into the example draft', () => {
    expect(described(opened(packageFiles(exampleDraft())))).toEqual(described(exampleDraft()));
  });

  test('keeps the life events, and how the package describes one the list does not hold', () => {
    const draft = exampleDraft();
    const other = 'https://example.org/life-events/emigreren';
    draft.lifeEvents.push(other, 'https://example.org/life-events/undescribed');
    draft.otherLifeEvents = {
      [other]: {
        identifier: 'emigreren',
        title: { nl: 'Emigreren', en: 'Emigrating' },
        broader: 'http://data.europa.eu/ox8/life-event/RES',
      },
    };
    const read = opened(packageFiles(draft));
    expect(read.lifeEvents).toEqual(draft.lifeEvents);
    // one the package does not describe is kept by its IRI only
    expect(read.otherLifeEvents).toEqual(draft.otherLifeEvents);
  });

  test('loses nothing of a fuller draft', () => {
    const draft = fullDraft();
    expect(described(opened(packageFiles(draft)))).toEqual(described(draft));
  });

  test('reads the same draft from the zip a download gives', () => {
    const draft = fullDraft();
    const files = unzipPackage(zipPackage(packageFiles(draft, 'all')));
    expect(described(opened(files))).toEqual(described(draft));
  });

  test('tells the "Other" channels apart by their cprmvp:channelType, not their identifier', () => {
    const read = readPackage(packageFiles(fullDraft()));
    const types = read.processes.execution.channels.map((c) => `${c.id}:${c.type}`);
    expect(types).toEqual([
      'web:web',
      'pra:pra',
      'post:postal',
      'balie:other',
      'api:api',
      'assistent:pa',
    ]);
  });

  describe('refuses what it cannot read', () => {
    const files = () => packageFiles(fullDraft());
    const replace = (all, path, change) =>
      all.map((f) => (f.path === path ? { ...f, content: change(f.content) } : f));
    const without = (all, path) => all.filter((f) => f.path !== path);
    const description = 'service-description.ttl';

    test.each([
      ['no service description', (all) => without(all, description), /has no service-description/],
      ['no catalog', (all) => without(all, 'catalog.ttl'), /has no catalog\.ttl/],
      [
        'broken Turtle',
        (all) => replace(all, description, (t) => `${t} <oops`),
        /not valid Turtle/,
      ],
      [
        'no service in it',
        (all) => replace(all, description, (t) => t.replaceAll('cpsv:PublicService', 'cv:Output')),
        /holds no cpsv:PublicService/,
      ],
      [
        'an unknown process',
        (all) =>
          replace(all, description, (t) => t.replace('cprmvp:ExecutionProcess', 'cprmvp:Other')),
        /not a USM process/,
      ],
      [
        'an unknown channel type',
        (all) => replace(all, description, (t) => t.replace('chan:b37115f83e', 'chan:nope')),
        /Unknown channel type chan:nope/,
      ],
      [
        'a catalog without its class',
        (all) =>
          replace(all, 'catalog.ttl', (t) => t.replace('cprmv:ServiceCatalog', 'cprmv:RuleSet')),
        /holds no cprmv:ServiceCatalog/,
      ],
      ['a logo that is missing', (all) => without(all, 'logo.png'), /logo logo\.png is not in/],
    ])('%s', (name, change, message) => {
      expect(() => readPackage(change(files()))).toThrow(PackageError);
      expect(() => readPackage(change(files()))).toThrow(message);
    });
  });

  test('a produced ruleset that is no local variant is left for the CPRMV API to describe', () => {
    const variant = 'DMN1.3_ISDE_PLACEHOLDER_pv24_2026-03-01_1';
    const draft = opened(
      packageFiles(fullDraft()).map((f) =>
        f.path === `rulesets/${variant}.ttl`
          ? {
              ...f,
              content: `${f.content}\n<https://cprmv.open-regels.nl/rules/${variant}> cprmv:hasPart ( <x> ) .\n`,
            }
          : f
      )
    );
    expect(draft.variants).toEqual([]);
    expect(unknownRulesetIds(draft)).toEqual([variant]);
  });

  test('reads back an organisation from the live register, also one without a homepage', () => {
    const draft = exampleDraft();
    draft.organisation = {
      iri: 'https://identifier.overheid.nl/tooi/id/so/so0910',
      code: 'so0910',
      name: 'Gemeentelijke Gezondheidsdienst Flevoland',
      type: 'so',
      slug: 'gemeentelijke-gezondheidsdienst-flevoland',
      homepage: null,
      spatial: ['http://publications.europa.eu/resource/authority/country/NLD'],
    };
    draft.rulesets = [];
    draft.variants = [];
    expect(described(opened(packageFiles(draft)))).toEqual(described(draft));
  });

  test('a package without organisation.ttl has no logo, and knows the organisation by its IRIs', () => {
    const draft = exampleDraft();
    const files = packageFiles(draft).filter((f) => f.path !== 'organisation.ttl');
    const read = readPackage(files);
    expect(read.logo).toBeNull();
    expect(read.organisation).toEqual({
      iri: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
      code: 'pv24',
      name: 'pv24',
      type: 'provincie',
      slug: 'flevoland',
      homepage: null,
      spatial: [],
    });
  });
});

describe('unzipPackage', () => {
  test('refuses what is not a zip', () => {
    expect(() => unzipPackage(new Uint8Array([1, 2, 3]))).toThrow('This is not a zip file.');
  });

  test('keeps only the files under service-model/', () => {
    const files = unzipPackage(zipPackage(packageFiles(exampleDraft())));
    expect(files.map((f) => f.path)).toContain('service-description.ttl');
    expect(files.every((f) => !f.path.startsWith('service-model/'))).toBe(true);
  });

  test('keeps the original of a ruleset as it is, and Open reads the draft past it', () => {
    const draft = exampleDraft();
    const raw = {
      'DMN1.3_PLACEHOLDER_2026-03-01_1': {
        content: '<definitions/>',
        extension: 'dmn',
        type: 'application/xml',
      },
    };
    const files = unzipPackage(zipPackage(packageFiles(draft, 'none', raw)));
    expect(files.find((f) => f.path.endsWith('.dmn'))).toEqual({
      path: 'rulesets/DMN1.3_PLACEHOLDER_2026-03-01_1.dmn',
      kind: 'raw',
      content: '<definitions/>',
    });
    expect(described(opened(files))).toEqual(described(draft));
  });
});
