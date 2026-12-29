import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { exampleDraft } from './fixtures/example';
import { rulesetById } from './fixtures/registry';
import { attachRuleset, processIri } from './model';
import {
  catalogFile,
  catalogTurtle,
  generateTurtle,
  manifestFile,
  organisationFile,
  rulesetFile,
  serviceDescriptionFile as serviceTurtle,
  webAddress,
} from './serialize';

// The generator's output for the example draft is kept next to the hand-written
// example. examples/v2/validate.sh checks the two are the same graph (rdflib), so
// this test plus that check together say: the prototype produces exactly the
// file of PLAN.md, section 6.2.
//
// After a deliberate change, rewrite it with:
//   UPDATE_GOLDEN=1 npx vitest run src/v2/serialize
// and run ./examples/v2/validate.sh.
const examples = join(__dirname, '..', '..', 'examples', 'v2');
const golden = join(examples, 'service-description.generated.ttl');
// organisation.ttl of the package, which validate.sh checks against CPSV-AP 3.2.0.
const organisationGolden = join(examples, 'organisation.generated.ttl');

describe('generateTurtle', () => {
  test('writes the example draft exactly as the generated example file', () => {
    const turtle = generateTurtle(exampleDraft());
    if (process.env.UPDATE_GOLDEN) writeFileSync(golden, turtle);
    expect(turtle).toBe(readFileSync(golden, 'utf8'));
  });

  test('leaves the catalog out when asked for the service description only', () => {
    const turtle = generateTurtle(exampleDraft(), { catalog: false });
    expect(turtle).not.toContain('cprmv:ServiceCatalog');
    expect(turtle).toContain('a cpsv:PublicService');
  });
});

describe('serviceTurtle', () => {
  test('derives the languages from the attached rulesets', () => {
    const draft = exampleDraft();
    expect(serviceTurtle(draft)).toContain('dct:language lang:NLD ,');

    draft.rulesets = draft.rulesets.filter((r) => !r.id.startsWith('EXPL_thuisbatterij-en'));
    expect(serviceTurtle(draft)).toMatch(/dct:language lang:NLD \.?\n/);
    expect(serviceTurtle(draft)).not.toContain('lang:ENG');
  });

  test('requires the service whose ruleset a local variant reuses', () => {
    const draft = exampleDraft();
    expect(serviceTurtle(draft)).not.toContain('dct:requires');

    attachRuleset(draft, 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1', 'execution', 'follows');
    const turtle = serviceTurtle(draft);
    expect(turtle).toContain(
      'dct:requires <https://identifier.overheid.nl/tooi/id/upl/PLACEHOLDER/isde/>'
    );
    expect(turtle).toContain('rules/DMN1.3_ISDE_PLACEHOLDER_pv24_2026-03-01_1>');
    expect(turtle).not.toContain('rules/DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1>');
  });

  test('leaves out an empty title language instead of writing an empty literal', () => {
    const draft = exampleDraft();
    draft.title.en = '  ';
    expect(serviceTurtle(draft)).not.toContain('""@en');
  });

  test('writes the details of a channel on a contact point, which its process lists too (D5)', () => {
    const draft = exampleDraft();
    Object.assign(draft.processes.execution.channels[0], {
      url: ' https://example.org/loket ',
      email: 'subsidies@example.org',
      address: 'Visarenddreef 1, Lelystad',
    });
    const web = `${processIri(draft, 'execution')}/kanaal/web`;
    const turtle = serviceTurtle(draft);
    expect(turtle).toContain(`cprmvp:contactPoint <${web}/contactpunt>`);
    expect(turtle).toMatch(/cv:contactPoint <[^>]*uitvoering\/kanaal\/web\/contactpunt>/);
    expect(turtle).toContain('cv:contactPage <https://example.org/loket>');
    expect(turtle).toContain('<https://example.org/loket>\n    a foaf:Document');
    expect(turtle).toContain('cv:email "subsidies@example.org"');
    expect(turtle).toContain('locn:fullAddress "Visarenddreef 1, Lelystad"@nl');
  });

  test('leaves out an address that is not a web address, and a channel without details has no contact point', () => {
    const draft = exampleDraft();
    draft.processes.execution.channels[0].url = 'loket.example.org';
    const turtle = serviceTurtle(draft);
    expect(turtle).not.toContain('loket.example.org');
    expect(turtle).not.toContain('kanaal/web/contactpunt');
    expect(webAddress('ftp://example.org')).toBeNull();
    expect(webAddress('http://example.org')).toBe('http://example.org/');
  });

  test('says which "Other" a PRA, PA or API channel is, and how an API is accessed (D15)', () => {
    const draft = exampleDraft();
    draft.processes.execution.channels.push(
      { id: 'api', type: 'api', description: '', accessType: 'open' },
      { id: 'pa', type: 'pa', description: '' },
      { id: 'anders', type: 'other', description: '', accessType: 'open' }
    );
    const turtle = serviceTurtle(draft);
    expect(turtle.match(/cprmvp:channelType cprmvp:\w+/g)).toEqual([
      'cprmvp:channelType cprmvp:PraChannel',
      'cprmvp:channelType cprmvp:ApiChannel',
      'cprmvp:channelType cprmvp:PaChannel',
    ]);
    // an access type only where the type has one
    expect(turtle.match(/cprmvp:accessType cprmvp:\w+/g)).toEqual([
      'cprmvp:accessType cprmvp:OpenAccess',
    ]);
  });
});

describe('required services', () => {
  test('those added by hand follow the derived ones, each once', () => {
    const draft = exampleDraft();
    attachRuleset(draft, 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1', 'execution', 'follows');
    draft.requires = [
      'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/',
      'https://identifier.overheid.nl/tooi/id/upl/PLACEHOLDER/isde/',
    ];
    const turtle = serviceTurtle(draft).replace(/\s+/g, ' ');
    expect(turtle).toContain(
      'dct:requires <https://identifier.overheid.nl/tooi/id/upl/PLACEHOLDER/isde/> , <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/>'
    );
    expect(
      turtle.split('https://identifier.overheid.nl/tooi/id/upl/PLACEHOLDER/isde/')
    ).toHaveLength(2);
  });

  const ZON =
    'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/';

  test('a pinned one names the version of its description, which says what it describes', () => {
    const draft = exampleDraft();
    draft.requires = [ZON];
    draft.requiresDescriptions = { [ZON]: 'PS_pv24_zon_2026-01-01_2' };
    const turtle = serviceTurtle(draft).replace(/\s+/g, ' ');
    expect(turtle).toContain(
      'cprmvp:requiresDescription <https://cprmv.open-regels.nl/rules/PS_pv24_zon_2026-01-01_2>'
    );
    expect(turtle).toContain(
      `<https://cprmv.open-regels.nl/rules/PS_pv24_zon_2026-01-01_2> a cprmvp:ServiceDescription ; dct:identifier "PS_pv24_zon_2026-01-01_2" ; cprmvp:describes <${ZON}> .`
    );
    expect(turtle).toContain('# --- The versions of the required services');
  });

  test('a pin of a service no longer required is left out', () => {
    const draft = exampleDraft();
    draft.requiresDescriptions = { [ZON]: 'PS_pv24_zon_2026-01-01_2' };
    const turtle = serviceTurtle(draft);
    expect(turtle).not.toContain('PS_pv24_zon');
    expect(turtle).not.toContain('# --- The versions of the required services');
  });
});

describe('the catalog version', () => {
  const OWN = '<https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/>';
  test('the package holds only this service of it', () => {
    const file = catalogFile(exampleDraft());
    expect(file).toContain(
      '# --- One service of this catalog version: the version lists every service of the\n' +
        '#     organisation, and the register holds it whole.'
    );
    expect(file).toContain(`cprmv:hasPart ( ${OWN} )`);
  });

  test('the whole version keeps a changed service in its place, once', () => {
    const own = OWN.slice(1, -1);
    expect(
      catalogTurtle(exampleDraft(), [
        own,
        'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/',
      ])
    ).toContain(
      `cprmv:hasPart ( ${OWN} <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/> )`
    );
  });

  test('a new service comes after the others', () => {
    expect(
      catalogTurtle(exampleDraft(), [
        'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/',
      ])
    ).toContain(
      `cprmv:hasPart ( <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/> ${OWN} )`
    );
  });
});

describe('serviceTurtle, optional values', () => {
  test('leaves out what is empty: an output title, its ruleset, a description, an owner', () => {
    const draft = exampleDraft();
    draft.processes.execution.outputs[0].title = '';
    draft.processes.execution.outputs[0].conformsTo = null;
    draft.processes.support.description = '';
    draft.processes.execution.channels[0].ownedByOrganisation = false;
    const turtle = serviceTurtle(draft);
    expect(turtle).not.toContain('dct:conformsTo');
    expect(turtle).not.toContain('Subsidiebeschikking');
    expect(turtle).not.toContain('cv:ownedBy');
    expect(turtle).not.toContain("risico's");
  });
});

describe('organisationFile', () => {
  test('writes the organisation as ROO describes it, as the generated organisation file', () => {
    const turtle = organisationFile(exampleDraft());
    if (process.env.UPDATE_GOLDEN) writeFileSync(organisationGolden, turtle);
    expect(turtle).toBe(readFileSync(organisationGolden, 'utf8'));
    expect(turtle).not.toContain('foaf:logo');
  });

  test('adds the logo, with where and when it was taken from', () => {
    const draft = exampleDraft();
    draft.logo = {
      source: 'https://www.flevoland.nl/logo.svg',
      retrievedAt: '2026-12-21T09:00:00.000Z',
      type: 'image/svg+xml',
      data: '',
    };
    const turtle = organisationFile(draft);
    expect(turtle).toContain('foaf:logo <logo.svg>');
    expect(turtle).toContain('prov:wasDerivedFrom <https://www.flevoland.nl/logo.svg>');
    expect(turtle).toContain('prov:generatedAtTime "2026-12-21T09:00:00.000Z"^^xsd:dateTime');
  });
});

describe('rulesetFile, a DMN deployed in Operaton (workflow C)', () => {
  test('records the deployment as its source', () => {
    const draft = exampleDraft();
    const url = 'https://operaton.open-regels.nl/engine-rest/deployment/d1';
    draft.registry = {
      'DMN1.3_PLACEHOLDER_2026-03-01_1': {
        ...structuredClone(rulesetById('DMN1.3_PLACEHOLDER_2026-03-01_1')),
        deployment: { id: 'd1', name: 'x', source: null, url },
      },
    };
    expect(rulesetFile(draft, 'DMN1.3_PLACEHOLDER_2026-03-01_1')).toContain(`dct:source <${url}>`);
  });
});

describe('rulesetFile', () => {
  test('writes the rules, each with the rule it is based on', () => {
    const turtle = rulesetFile(exampleDraft(), 'DMN1.3_PLACEHOLDER_2026-03-01_1');
    expect(turtle).toContain('cprmv:hasMethod cprmvmethods:dmn13');
    expect(turtle).toContain(
      'cprmv:isBasedOn <https://cprmv.open-regels.nl/rules/CVDR750157_1,Artikel%2010.>'
    );
  });

  test('a legal source has no producing service and its rules no source', () => {
    const turtle = rulesetFile(exampleDraft(), 'CVDR750157_1');
    expect(turtle).not.toContain('cprmv:isOutputOf');
    expect(turtle).not.toContain('cprmv:isBasedOn');
  });

  test('a local variant is based on the original and lists no rules of its own', () => {
    const draft = exampleDraft();
    const id = attachRuleset(draft, 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1', 'execution', 'follows');
    const turtle = rulesetFile(draft, id);
    expect(turtle).toContain(
      'cprmv:isBasedOn <https://cprmv.open-regels.nl/rules/DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1>'
    );
    expect(turtle).not.toMatch(/^ +cprmv:hasPart/m);
    expect(turtle).toContain('all its rules are part of this ruleset implicitly');
  });

  test('an explanation names the PRA explanation method of CPRMV', () => {
    const turtle = rulesetFile(exampleDraft(), 'EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1');
    expect(turtle).toContain('cprmv:hasMethod cprmvmethods:pra-explanation');
    expect(turtle).not.toContain('cprmvp:pra-');
    expect(turtle).toContain('"Explanation home battery subsidy"@en');
  });
});

describe('manifestFile', () => {
  test('lists the files, and the rulesets it refers to without including them', () => {
    const turtle = manifestFile(exampleDraft(), {
      files: [{ path: 'service-description.ttl' }, { path: 'rulesets/X.ttl', ruleset: 'X' }],
      references: [],
    });
    expect(turtle).toContain('dct:hasPart <service-description.ttl> ,');
    expect(turtle).toContain(
      '<rulesets/X.ttl>\n    dct:subject <https://cprmv.open-regels.nl/rules/X>'
    );
    expect(turtle).not.toContain('dct:references');
  });
});
