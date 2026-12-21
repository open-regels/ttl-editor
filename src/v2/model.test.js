import { organisationByIri } from './fixtures/registry';
import {
  attachedIdFor,
  attachRuleset,
  channelIri,
  closure,
  derivedRequires,
  detachRuleset,
  exampleDraft,
  includedExternalIds,
  isForeign,
  logoFileName,
  outputIri,
  ownRulesetIds,
  processIri,
  referencedRulesetIds,
  resolveRuleset,
  serviceIri,
} from './model';

const ISDE = 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1';
const VARIANT = 'DMN1.3_ISDE_PLACEHOLDER_pv24_2026-03-01_1';
const UTRECHT = 'https://identifier.overheid.nl/tooi/id/gemeente/gm0344';

describe('IRIs', () => {
  test('follow the organisation and the short name (pattern: D1)', () => {
    const draft = exampleDraft();
    const base = 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/';
    expect(serviceIri(draft)).toBe(base);
    expect(processIri(draft, 'execution')).toBe(`${base}uitvoering`);
    expect(channelIri(draft, 'support', 'telefoon')).toBe(`${base}ondersteuning/kanaal/telefoon`);
    expect(outputIri(draft, 'execution', 'beschikking')).toBe(
      `${base}uitvoering/output/beschikking`
    );
  });

  test('are all null until there is an organisation and a short name', () => {
    for (const change of [(d) => (d.organisation = null), (d) => (d.slug = '')]) {
      const draft = exampleDraft();
      change(draft);
      expect(serviceIri(draft)).toBeNull();
      expect(processIri(draft, 'execution')).toBeNull();
      expect(channelIri(draft, 'execution', 'web')).toBeNull();
      expect(outputIri(draft, 'execution', 'beschikking')).toBeNull();
    }
  });
});

describe('reuse through local variants (principle 5)', () => {
  test('a ruleset is foreign when another organisation owns it or another service produced it', () => {
    const draft = exampleDraft();
    expect(isForeign(draft, resolveRuleset(draft, ISDE))).toBe(true);
    expect(isForeign(draft, resolveRuleset(draft, 'DMN1.3_PLACEHOLDER_2026-03-01_1'))).toBe(false);
    // the regulation: own organisation, not produced by any service
    expect(isForeign(draft, resolveRuleset(draft, 'CVDR_PLACEHOLDER_2026-03-01_1'))).toBe(false);

    // what the service produces stays its own when the short name, and so its IRI, changes
    draft.slug = 'thuisbatterij-2';
    const dmn = resolveRuleset(draft, 'DMN1.3_PLACEHOLDER_2026-03-01_1');
    expect(isForeign(draft, dmn)).toBe(false);
    // not produced here: then the producing service decides, once there is an IRI
    draft.rulesets = [];
    expect(isForeign(draft, dmn)).toBe(true);
    draft.slug = '';
    expect(isForeign(draft, dmn)).toBe(false);
  });

  test('attaching a foreign ruleset creates a variant that contract management produces', () => {
    const draft = exampleDraft();
    expect(attachRuleset(draft, ISDE, 'execution', 'follows')).toBe(VARIANT);
    expect(draft.variants).toEqual([
      { id: VARIANT, lineage: 'DMN1.3_ISDE_PLACEHOLDER_pv24', basedOn: ISDE },
    ]);
    expect(draft.rulesets.slice(-2)).toEqual([
      { id: VARIANT, process: 'contractManagement', role: 'produces' },
      { id: VARIANT, process: 'execution', role: 'follows' },
    ]);
    expect(attachedIdFor(draft, ISDE)).toBe(VARIANT);

    // again, and to support: one variant, no duplicate attachments
    attachRuleset(draft, ISDE, 'execution', 'follows');
    attachRuleset(draft, ISDE, 'support', 'follows');
    expect(draft.variants).toHaveLength(1);
    expect(draft.rulesets.filter((a) => a.id === VARIANT)).toHaveLength(3);
  });

  test('attached to contract management itself, the variant is only produced', () => {
    const draft = exampleDraft();
    attachRuleset(draft, ISDE, 'contractManagement', 'follows');
    expect(draft.rulesets.filter((a) => a.id === VARIANT)).toEqual([
      { id: VARIANT, process: 'contractManagement', role: 'produces' },
    ]);
  });

  test('the variant is this service’s draft, based on the original, with its rules implicitly', () => {
    const draft = exampleDraft();
    attachRuleset(draft, ISDE, 'execution', 'follows');
    const variant = resolveRuleset(draft, VARIANT);
    expect(variant).toMatchObject({
      title:
        'Beslismodel investeringssubsidie duurzame energie (andere organisatie) (local variant)',
      method: 'dmn13',
      status: 'draft',
      owner: draft.organisation.iri,
      outputOf: serviceIri(draft),
      isBasedOn: [ISDE],
      rules: [],
      implicitFrom: ISDE,
      variant: true,
    });
    expect(isForeign(draft, variant)).toBe(false);
    expect(derivedRequires(draft)).toEqual([
      'https://identifier.overheid.nl/tooi/id/upl/PLACEHOLDER/isde/',
    ]);
  });

  test('a ruleset of the own service is attached as is', () => {
    const draft = exampleDraft();
    draft.rulesets = [];
    attachRuleset(draft, 'CVDR_PLACEHOLDER_2026-03-01_1', 'contractManagement', 'follows');
    expect(draft.rulesets).toEqual([
      { id: 'CVDR_PLACEHOLDER_2026-03-01_1', process: 'contractManagement', role: 'follows' },
    ]);
    expect(draft.variants).toEqual([]);
  });

  test('detaching a follow keeps the variant; detaching what produces it removes it everywhere', () => {
    const draft = exampleDraft();
    attachRuleset(draft, ISDE, 'execution', 'follows');
    attachRuleset(draft, ISDE, 'support', 'follows');

    detachRuleset(draft, { id: VARIANT, process: 'support', role: 'follows' });
    expect(draft.rulesets.filter((a) => a.id === VARIANT)).toHaveLength(2);
    expect(draft.variants).toHaveLength(1);

    detachRuleset(draft, { id: VARIANT, process: 'contractManagement', role: 'produces' });
    expect(draft.rulesets.some((a) => a.id === VARIANT)).toBe(false);
    expect(draft.variants).toEqual([]);
  });

  test('detaching a registry ruleset removes that one attachment', () => {
    const draft = exampleDraft();
    detachRuleset(draft, {
      id: 'DMN1.3_PLACEHOLDER_2026-03-01_1',
      process: 'execution',
      role: 'follows',
    });
    expect(draft.rulesets.filter((a) => a.id === 'DMN1.3_PLACEHOLDER_2026-03-01_1')).toEqual([
      { id: 'DMN1.3_PLACEHOLDER_2026-03-01_1', process: 'contractManagement', role: 'produces' },
    ]);
  });

  test('another organisation reusing the province’s model gets a variant under its own code', () => {
    const draft = exampleDraft();
    draft.organisation = organisationByIri(UTRECHT);
    draft.rulesets = [];
    expect(attachRuleset(draft, 'DMN1.3_PLACEHOLDER_2026-03-01_1', 'execution', 'follows')).toBe(
      'DMN1.3_PLACEHOLDER_gm0344_2026-03-01_1'
    );
  });
});

describe('the package contents', () => {
  test('own rulesets are those the service produces; the regulation is referenced', () => {
    const draft = exampleDraft();
    expect(ownRulesetIds(draft)).toEqual([
      'DMN1.3_PLACEHOLDER_2026-03-01_1',
      'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1',
      'EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1',
    ]);
    expect(referencedRulesetIds(draft)).toEqual(['CVDR_PLACEHOLDER_2026-03-01_1']);
  });

  test('none, direct or all of the other rulesets are included', () => {
    const draft = exampleDraft();
    attachRuleset(draft, ISDE, 'execution', 'follows');
    expect(ownRulesetIds(draft)).toContain(VARIANT);
    expect(includedExternalIds(draft, 'none')).toEqual([]);
    expect(includedExternalIds(draft, 'direct')).toEqual(['CVDR_PLACEHOLDER_2026-03-01_1', ISDE]);
    expect(includedExternalIds(draft, 'all')).toEqual([
      'CVDR_PLACEHOLDER_2026-03-01_1',
      ISDE,
      'BWB_ISDE_PLACEHOLDER_2026-01-01_1',
    ]);
  });

  test('the walk over isBasedOn ends on a cycle between services', () => {
    const graph = { a: ['b'], b: ['c'], c: ['a', 'b'] };
    expect(closure(['a'], (id) => graph[id])).toEqual(['a', 'b', 'c']);
  });

  test('the logo file is named after its type', () => {
    expect(logoFileName({ type: 'image/svg+xml' })).toBe('logo.svg');
    expect(logoFileName({ type: 'image/png' })).toBe('logo.png');
  });
});
