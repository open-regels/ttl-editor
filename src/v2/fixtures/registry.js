// Fixture data standing in for the CPRMV API (/rules, /methods, the ROO method)
// in the v2 prototype (PLAN.md, phase 1). Phases 3 and 4 replace it with live calls.
//
// Everything here is FICTIONAL unless a comment says otherwise. Ruleset ids carry
// _PLACEHOLDER, as in examples/v2/service-description.ttl; rule texts, parameters
// and concepts only illustrate what the Insight tab will show. Do not cite them.

const RULES = 'https://cprmv.open-regels.nl/rules/';
const UPL = 'https://identifier.overheid.nl/tooi/id/upl/';
const NLD = 'http://publications.europa.eu/resource/authority/country/NLD';

/**
 * Organisations as the ROO method would return them. TOOI organisation codes follow
 * the CBS province and municipality codes; pv24 (Flevoland) is still to be checked
 * against ROO (PLAN.md, 6.2). `spatial` is the jurisdiction (dct:spatial): ROO gives the
 * country; an organisation's own territory joins once the register provides it (PLAN.md, 4.1).
 */
export const ORGANISATIONS = [
  {
    iri: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
    code: 'pv24',
    name: 'Provincie Flevoland',
    type: 'provincie',
    slug: 'flevoland',
    homepage: 'https://www.flevoland.nl',
    spatial: [NLD],
  },
  {
    iri: 'https://identifier.overheid.nl/tooi/id/provincie/pv26',
    code: 'pv26',
    name: 'Provincie Utrecht',
    type: 'provincie',
    slug: 'utrecht',
    homepage: 'https://www.provincie-utrecht.nl',
    spatial: [NLD],
  },
  {
    iri: 'https://identifier.overheid.nl/tooi/id/gemeente/gm0344',
    code: 'gm0344',
    name: 'Gemeente Utrecht',
    type: 'gemeente',
    slug: 'utrecht',
    homepage: 'https://www.utrecht.nl',
    spatial: [NLD],
  },
  {
    iri: 'https://identifier.overheid.nl/tooi/id/gemeente/gm0995',
    code: 'gm0995',
    name: 'Gemeente Lelystad',
    type: 'gemeente',
    slug: 'lelystad',
    homepage: 'https://www.lelystad.nl',
    spatial: [NLD],
  },
];

/** The government level follows from the TOOI organisation type; it is never asked for. */
export const GOVERNMENT_LEVEL = {
  provincie: 'Provincial',
  gemeente: 'Municipal',
  waterschap: 'Water authority',
  ministerie: 'National',
};

export const governmentLevel = (type) => GOVERNMENT_LEVEL[type] ?? 'Other public body';

export const organisationByIri = (iri) => ORGANISATIONS.find((o) => o.iri === iri);

export const searchOrganisations = (query) => {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return ORGANISATIONS.filter(
    (o) => o.name.toLowerCase().includes(q) || o.code.toLowerCase() === q
  );
};

/**
 * Instruments (CPRMV methods) the rulesets below are published with. `term` is the method's
 * IRI: bwb, cvdr and dmn13 are in CPRMV 0.4.4; the PRA methods are proposals (PLAN.md, 6.1).
 */
export const METHODS = {
  bwb: {
    label: 'BWB',
    instrument: 'wetten.overheid.nl',
    kind: 'Legal source',
    term: 'cprmvmethods:bwb',
    methodKinds: ['AnalysisMethod', 'PublicationMethod'],
    methodIds: [['bwb', 'nl']],
  },
  cvdr: {
    label: 'CVDR',
    instrument: 'lokaleregelgeving.overheid.nl',
    kind: 'Legal source',
    term: 'cprmvmethods:cvdr',
    methodKinds: ['AnalysisMethod', 'PublicationMethod'],
    methodIds: [['cvdr', 'nl']],
  },
  dmn13: {
    label: 'DMN 1.3',
    instrument: 'Operaton',
    kind: 'Decision model',
    term: 'cprmvmethods:dmn13',
    methodKinds: ['FormalisationMethod', 'PublicationMethod'],
    methodIds: [
      ['DMN 1.3', 'en'],
      ['DMN 1.3', 'nl'],
    ],
  },
  praExplanation: {
    label: 'PRA explanation (proposed)',
    term: 'cprmvp:pra-explanation',
    instrument: 'PRA',
    kind: 'Explanation',
    proposed: true,
    methodKinds: ['ExplanationMethod'],
    methodIds: [['pra-explanation', 'en']],
  },
  praQa: {
    label: 'PRA Q&A model (proposed)',
    term: 'cprmvp:pra-qa',
    instrument: 'PRA',
    kind: 'Q&A model',
    proposed: true,
    methodKinds: ['ExplanationMethod'],
    methodIds: [['pra-qa', 'en']],
  },
};

const thuisbatterij = `${UPL}provincie/flevoland/thuisbatterij/`;

/**
 * Rulesets as /rules/{id} and /methods would describe them. A rule's `basedOn` is
 * cprmv:isBasedOn between rules: the rule in another ruleset it derives from. Many published
 * rulesets do not state it; the ISDE model below is such a case.
 * `outputOf` is the service whose contract management produced the ruleset: a ruleset
 * produced by another service makes this service require that one (principle 5).
 */
export const RULESETS = [
  {
    id: 'CVDR_PLACEHOLDER_2026-03-01_1',
    lineage: 'CVDR_PLACEHOLDER',
    title: 'Subsidieregeling thuisbatterij Flevoland',
    method: 'cvdr',
    echelon: 'Natural',
    language: 'nl',
    validFrom: '2026-03-01',
    status: 'published',
    owner: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
    outputOf: null,
    legalResource: 'https://lokaleregelgeving.overheid.nl/CVDR_PLACEHOLDER',
    isBasedOn: [],
    rules: [
      {
        id: 'artikel-2',
        text: 'Subsidie wordt verstrekt voor de aanschaf van een thuisbatterij bij een woning met zonnepanelen.',
      },
      {
        id: 'artikel-4',
        text: 'De subsidie bedraagt een percentage van de aanschafprijs, tot een maximum.',
      },
    ],
    parameters: [],
    concepts: ['thuisbatterij', 'zonnepaneel', 'aanschafprijs'],
  },
  {
    id: 'DMN1.3_PLACEHOLDER_2026-03-01_1',
    lineage: 'DMN1.3_PLACEHOLDER',
    title: 'Beslismodel subsidie thuisbatterij',
    method: 'dmn13',
    echelon: 'Logic',
    language: 'nl',
    validFrom: '2026-03-01',
    status: 'published',
    owner: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
    outputOf: thuisbatterij,
    isBasedOn: ['CVDR_PLACEHOLDER_2026-03-01_1'],
    rules: [
      {
        id: 'recht-op-subsidie',
        text: 'heeftZonnepanelen = true and opslagcapaciteit > 0',
        basedOn: [{ ruleset: 'CVDR_PLACEHOLDER_2026-03-01_1', rule: 'artikel-2' }],
      },
      {
        id: 'subsidiebedrag',
        text: 'min(aanschafprijs * percentage, maximumbedrag)',
        basedOn: [{ ruleset: 'CVDR_PLACEHOLDER_2026-03-01_1', rule: 'artikel-4' }],
      },
    ],
    parameters: [
      { name: 'heeftZonnepanelen', role: 'input', type: 'boolean', concept: 'zonnepaneel' },
      { name: 'opslagcapaciteit', role: 'input', type: 'number (kWh)', concept: 'thuisbatterij' },
      { name: 'aanschafprijs', role: 'input', type: 'amount', concept: 'aanschafprijs' },
      { name: 'percentage', role: 'constant', type: 'number', concept: null },
      { name: 'maximumbedrag', role: 'constant', type: 'amount', concept: null },
      { name: 'subsidiebedrag', role: 'output', type: 'amount', concept: 'subsidiebedrag' },
    ],
    concepts: ['zonnepaneel', 'thuisbatterij', 'aanschafprijs', 'subsidiebedrag'],
  },
  {
    id: 'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1',
    lineage: 'EXPL_thuisbatterij-nl_PLACEHOLDER',
    title: 'Uitleg subsidie thuisbatterij',
    method: 'praExplanation',
    echelon: 'Support',
    language: 'nl',
    validFrom: '2026-03-01',
    status: 'published',
    owner: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
    outputOf: thuisbatterij,
    isBasedOn: ['DMN1.3_PLACEHOLDER_2026-03-01_1'],
    rules: [
      {
        id: 'uitleg-recht-op-subsidie',
        text: 'U krijgt subsidie als u zonnepanelen heeft en een thuisbatterij aanschaft.',
        basedOn: [{ ruleset: 'DMN1.3_PLACEHOLDER_2026-03-01_1', rule: 'recht-op-subsidie' }],
      },
    ],
    parameters: [],
    concepts: [],
  },
  {
    id: 'EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1',
    lineage: 'EXPL_thuisbatterij-en_PLACEHOLDER',
    title: 'Explanation home battery subsidy',
    method: 'praExplanation',
    echelon: 'Support',
    language: 'en',
    validFrom: '2026-03-01',
    status: 'published',
    owner: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
    outputOf: thuisbatterij,
    isBasedOn: ['DMN1.3_PLACEHOLDER_2026-03-01_1'],
    rules: [
      {
        id: 'explanation-right-to-subsidy',
        text: 'You get the subsidy if you have solar panels and buy a home battery.',
        basedOn: [{ ruleset: 'DMN1.3_PLACEHOLDER_2026-03-01_1', rule: 'recht-op-subsidie' }],
      },
    ],
    parameters: [],
    concepts: [],
  },
  // --- Not in the example: here to try out the Rulesets tab and the checks.
  {
    id: 'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_2',
    lineage: 'EXPL_thuisbatterij-nl_PLACEHOLDER',
    title: 'Uitleg subsidie thuisbatterij (correctie)',
    method: 'praExplanation',
    echelon: 'Support',
    language: 'nl',
    validFrom: '2026-03-01',
    status: 'published',
    owner: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
    outputOf: thuisbatterij,
    isBasedOn: ['DMN1.3_PLACEHOLDER_2026-03-01_1'],
    rules: [
      {
        id: 'uitleg-recht-op-subsidie',
        text: 'U krijgt subsidie als u zonnepanelen heeft en een thuisbatterij aanschaft.',
        basedOn: [{ ruleset: 'DMN1.3_PLACEHOLDER_2026-03-01_1', rule: 'recht-op-subsidie' }],
      },
    ],
    parameters: [],
    concepts: [],
  },
  {
    id: 'QA_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1',
    lineage: 'QA_thuisbatterij-nl_PLACEHOLDER',
    title: 'Vragen en antwoorden subsidie thuisbatterij',
    method: 'praQa',
    echelon: 'Support',
    language: 'nl',
    validFrom: '2026-03-01',
    status: 'draft',
    owner: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
    outputOf: thuisbatterij,
    isBasedOn: ['DMN1.3_PLACEHOLDER_2026-03-01_1'],
    rules: [],
    parameters: [],
    concepts: [],
  },
  {
    id: 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1',
    lineage: 'DMN1.3_ISDE_PLACEHOLDER',
    title: 'Beslismodel investeringssubsidie duurzame energie (andere organisatie)',
    method: 'dmn13',
    echelon: 'Logic',
    language: 'nl',
    validFrom: '2026-01-01',
    status: 'published',
    owner: 'https://identifier.overheid.nl/tooi/id/PLACEHOLDER_rijksorganisatie',
    ownerName: 'A national organisation (fictional)',
    outputOf: `${UPL}PLACEHOLDER/isde/`,
    isBasedOn: ['BWB_ISDE_PLACEHOLDER_2026-01-01_1'],
    // no rule says what it is based on, as in many published rulesets
    rules: [{ id: 'basisbedrag', text: 'bedrag per kWh opslagcapaciteit' }],
    parameters: [
      { name: 'aanschafkosten', role: 'input', type: 'amount', concept: 'aanschafprijs' },
      { name: 'capaciteitKwh', role: 'input', type: 'number (kWh)', concept: 'thuisbatterij' },
      { name: 'isdeBedrag', role: 'output', type: 'amount', concept: null },
    ],
    concepts: ['aanschafprijs', 'thuisbatterij'],
  },
  {
    // The ISDE model's legal source: what "all" brings into a package and "direct" does not.
    id: 'BWB_ISDE_PLACEHOLDER_2026-01-01_1',
    lineage: 'BWB_ISDE_PLACEHOLDER',
    title: 'Regeling investeringssubsidie duurzame energie (fictief)',
    method: 'bwb',
    echelon: 'Natural',
    language: 'nl',
    validFrom: '2026-01-01',
    status: 'published',
    owner: 'https://identifier.overheid.nl/tooi/id/PLACEHOLDER_rijksorganisatie',
    ownerName: 'A national organisation (fictional)',
    outputOf: null,
    isBasedOn: [],
    rules: [{ id: 'artikel-3', text: 'Subsidie per kWh opslagcapaciteit.' }],
    parameters: [],
    concepts: [],
  },
];

export const rulesetIri = (id) => `${RULES}${id}`;

/** Who publishes a ruleset: an organisation from ROO, or the fixture's own name for one outside it. */
export const ownerName = (r) => organisationByIri(r.owner)?.name ?? r.ownerName;
export const rulesetById = (id) => RULESETS.find((r) => r.id === id);

export const searchRulesets = (query) => {
  const q = query.trim().toLowerCase();
  if (!q) return RULESETS;
  return RULESETS.filter(
    (r) => r.id.toLowerCase().includes(q) || r.title.toLowerCase().includes(q)
  );
};

/** Concepts with SKOS labels, as the semantic rulesets would publish them. */
export const CONCEPTS = {
  thuisbatterij: 'Thuisbatterij: opslag van elektriciteit in of bij de woning',
  zonnepaneel: 'Zonnepaneel: opwekking van elektriciteit op of bij de woning',
  aanschafprijs: 'Aanschafprijs: de prijs inclusief btw en installatie',
  subsidiebedrag: 'Subsidiebedrag: het toegekende bedrag',
};

/** The other services of the organisation's current catalog version, which a publish keeps unchanged. */
export const CURRENT_CATALOG = {
  'https://identifier.overheid.nl/tooi/id/provincie/pv24': {
    id: 'SC_pv24_2026-01-15_1',
    validFrom: '2026-01-15',
    services: [],
  },
};
