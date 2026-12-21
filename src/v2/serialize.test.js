import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { attachRuleset, exampleDraft } from './model';
import {
  catalogFile,
  catalogTurtle,
  generateTurtle,
  manifestFile,
  organisationFile,
  rulesetFile,
  serviceDescriptionFile as serviceTurtle,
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

  test('keeps channel details out of the graph until D5 is decided', () => {
    const draft = exampleDraft();
    draft.processes.execution.channels[0].url = 'https://example.org/loket';
    const turtle = serviceTurtle(draft);
    expect(turtle).toContain(
      '# D5, not yet in the graph: <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/uitvoering/kanaal/web> url "https://example.org/loket"'
    );
    expect(turtle).not.toMatch(/^[^#\n].*example\.org\/loket/m);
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

  test('a proposed method is written in the proposal namespace', () => {
    const turtle = rulesetFile(exampleDraft(), 'EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1');
    expect(turtle).toContain('cprmv:hasMethod cprmvp:pra-explanation');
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
