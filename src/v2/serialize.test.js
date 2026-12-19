import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { exampleDraft } from './model';
import { generateTurtle, literal, serviceTurtle } from './serialize';

// The generator's output for the example draft is kept next to the hand-written
// example. examples/v2/validate.sh checks the two are the same graph (rdflib), so
// this test plus that check together say: the prototype produces exactly the
// file of PLAN.md, section 6.2.
//
// After a deliberate change, rewrite it with:
//   UPDATE_GOLDEN=1 npx vitest run src/v2/serialize
// and run ./examples/v2/validate.sh.
const golden = join(__dirname, '..', '..', 'examples', 'v2', 'service-description.generated.ttl');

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

  test('requires the service that produced a ruleset from another organisation', () => {
    const draft = exampleDraft();
    expect(serviceTurtle(draft)).not.toContain('dct:requires');

    draft.rulesets.push({
      id: 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1',
      process: 'execution',
      role: 'follows',
    });
    expect(serviceTurtle(draft)).toContain(
      'dct:requires <https://identifier.overheid.nl/tooi/id/upl/PLACEHOLDER/isde/>'
    );
  });

  test('leaves out an empty title language instead of writing an empty literal', () => {
    const draft = exampleDraft();
    draft.title.en = '  ';
    expect(serviceTurtle(draft)).not.toContain('""@en');
  });

  test('keeps channel details out of the graph until D5 is decided', () => {
    const draft = exampleDraft();
    draft.processes.execution.channels[0].url = 'https://example.org/loket';
    expect(serviceTurtle(draft)).toContain(
      '# D5, not yet in the graph: url https://example.org/loket'
    );
  });
});

describe('literal', () => {
  test('escapes quotes, backslashes and line breaks', () => {
    expect(literal('a "b"\\c\nd', 'nl')).toBe('"a \\"b\\"\\\\c\\nd"@nl');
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
