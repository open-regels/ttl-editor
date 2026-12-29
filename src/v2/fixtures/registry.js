// Fixture data standing in for the CPRMV API (/rules, /methods, the ROO method)
// in the v2 prototype (PLAN.md, phase 1). Phases 3 and 4 make organisations and rulesets live
// (organisations.js, cprmv.js); these remain for the example, the tests, and the rulesets the
// API does not have yet.
//
// Everything here is FICTIONAL unless a comment says otherwise. The ids of fictional rulesets
// carry _PLACEHOLDER, as in examples/v2/service-description.ttl; their rule texts, parameters
// and concepts only illustrate what the Insight tab will show. Do not cite them.

const RULES = 'https://cprmv.open-regels.nl/rules/';
const UPL = 'https://identifier.overheid.nl/tooi/id/upl/';
const NLD = 'http://publications.europa.eu/resource/authority/country/NLD';

/**
 * Organisations as organisations.js describes them from TOOI and ROO (checked against both on
 * 21 December 2026). The editor searches the live register; these serve the example, the
 * owners of the fixture rulesets, and the tests. `spatial` is the jurisdiction (dct:spatial):
 * ROO gives the country; an organisation's own territory joins once the register provides it
 * (PLAN.md, 4.1).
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

export const organisationByIri = (iri) => ORGANISATIONS.find((o) => o.iri === iri);

/** organisations.js on these fixtures, for the tests: the same answers, without the network. */
export const fixtureOrganisations = {
  searchOrganisations: async (text) => {
    const q = text.trim().toLowerCase();
    if (q.length < 2) return [];
    return ORGANISATIONS.filter((o) => o.name.toLowerCase().includes(q) || o.code === q);
  },
  describeOrganisation: async (hit) => structuredClone(organisationByIri(hit.iri)),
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
    label: 'PRA explanation',
    term: 'cprmvmethods:pra-explanation',
    instrument: 'PRA',
    kind: 'Explanation',
    methodKinds: ['ExplanationMethod'],
    methodIds: [
      ['pra-explanation', 'en'],
      ['pra-explanation', 'nl'],
    ],
  },
  praQa: {
    label: 'PRA Q&A model',
    term: 'cprmvmethods:pra-qa',
    instrument: 'PRA',
    kind: 'Q&A model',
    methodKinds: ['ExplanationMethod'],
    methodIds: [
      ['pra-qa', 'en'],
      ['pra-qa', 'nl'],
    ],
  },
  // A proposal to CPRMV (PLAN.md, phase 8): which data a decision model's inputs are filled
  // from, in the PRA's DecisionBinding format, until a method of CPRMV's own replaces it.
  praBinding: {
    label: 'PRA decision binding',
    term: 'cprmvmethods:pra-binding',
    instrument: 'PRA',
    kind: 'Binding',
    methodKinds: ['ExecutionMethod'],
    methodIds: [
      ['pra-binding', 'en'],
      ['pra-binding', 'nl'],
    ],
  },
};

/**
 * The methods whose rulesets the service's own package holds: no instrument publishes them, so
 * the editor writes them, each with its file in the PRA's JSON format (authored.js). `prefix`
 * starts their ids; `languages` says whether a ruleset is in one language; `echelon` is where
 * they sit.
 */
export const PACKAGED = {
  praExplanation: { prefix: 'EXPL', languages: true, echelon: 'Support' },
  praQa: { prefix: 'QA', languages: true, echelon: 'Support' },
  praBinding: { prefix: 'BIND', languages: false, echelon: 'Ontologic' },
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
  // REAL: the regulation as the CPRMV API gives it (cprmv.js, checked on 21 December 2026), with
  // two of its 17 articles, those the decision model is based on. Version 1 is the one in effect
  // on the example's reference date; version 2 takes effect on 1 October 2026.
  {
    id: 'CVDR750157_1',
    lineage: 'CVDR750157',
    title: 'Nadere regels Subsidie Thuisbatterij Provincie Flevoland',
    method: 'cvdr',
    echelon: 'Natural',
    language: 'nl',
    validFrom: '2026-01-12',
    status: 'published',
    owner: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
    outputOf: null,
    legalResource: 'https://lokaleregelgeving.overheid.nl/CVDR750157/1',
    isBasedOn: [],
    rules: [
      {
        id: 'Artikel 5.',
        text: 'De hoogte van de subsidie voor een thuisbatterij bedraagt 25% van de subsidiabele kosten, met een minimumbedrag van € 750 en een maximumbedrag van € 1.250.',
      },
      {
        id: 'Artikel 10.',
        text: 'Om voor een subsidie in aanmerking te kunnen komen, moeten de activiteiten waarvoor subsidie wordt aangevraagd voldoen aan de volgende subsidiecriteria: Opslagcapaciteit: De aanvrager beschikt over een zonnepaneleninstallatie of over bewijs van aanbetaling niet ouder dan 3 maanden waaruit blijkt dat de zonnepaneleninstallatie recent is aangeschaft; De aanvrager is de woningeigenaar of heeft toestemming van de woningeigenaar; Als de aanvrager huurder is, heeft de aanvrager een lopend energiecontract voor het betreffende adres; Bij de aanvraag dient een bewijs van (aan)betaling maximaal 3 maanden oud te zijn, gerekend vanaf de datum van indiening van de aanvraag, en mag niet zijn gedateerd vóór 1 januari 2026; De aanvrager levert stroom terug of er wordt verwacht dat de aanvrager stroom gaat terugleveren.',
      },
    ],
    parameters: [],
    // the API gives no concepts for a regulation (PLAN.md, 4.4)
    concepts: [],
    source: 'cprmv',
  },
  {
    id: 'CVDR750157_2',
    lineage: 'CVDR750157',
    title: 'Nadere regels Subsidie Thuisbatterij Provincie Flevoland',
    method: 'cvdr',
    echelon: 'Natural',
    language: 'nl',
    validFrom: '2026-10-01',
    status: 'published',
    owner: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
    outputOf: null,
    legalResource: 'https://lokaleregelgeving.overheid.nl/CVDR750157/2',
    isBasedOn: [],
    rules: [
      {
        id: 'Artikel 5.',
        text: 'De subsidie voor een thuisbatterij bedraagt maximaal 25% van de subsidiabele kosten. De subsidie wordt uitsluitend verstrekt indien de subsidiabele kosten ten minste € 3.000 exclusief btw bedragen. De subsidie bedraagt maximaal € 1.250.',
      },
    ],
    parameters: [],
    concepts: [],
    source: 'cprmv',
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
    isBasedOn: ['CVDR750157_1'],
    rules: [
      {
        id: 'recht-op-subsidie',
        text: 'heeftZonnepanelen = true and opslagcapaciteit > 0',
        basedOn: [{ ruleset: 'CVDR750157_1', rule: 'Artikel 10.' }],
      },
      {
        id: 'subsidiebedrag',
        text: 'min(aanschafprijs * percentage, maximumbedrag)',
        basedOn: [{ ruleset: 'CVDR750157_1', rule: 'Artikel 5.' }],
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

/** A ruleset's method: the editor's own entry, or what /methods said of one it does not know. */
export const methodOf = (r) => METHODS[r.method] ?? r.methodInfo;

/** Who publishes a ruleset: an organisation from ROO, or the fixture's own name for one outside it. */
export const ownerName = (r) => organisationByIri(r.owner)?.name ?? r.ownerName;
export const rulesetById = (id) => RULESETS.find((r) => r.id === id);

/**
 * cprmv.js on these fixtures, for the tests: the rulesets that are real (`source: 'cprmv'`), by
 * id, or by lineage for the version that is in effect today (the latest here).
 */
export const fixtureCprmv = {
  lookUpRuleset: async (text) => {
    const what = text.trim();
    const real = RULESETS.filter((r) => r.source === 'cprmv');
    const found =
      real.find((r) => r.id === what) ??
      real
        .filter((r) => r.lineage === what)
        .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
    if (!found) throw new Error(`the CPRMV API does not know ${what}`);
    return structuredClone(found);
  },
  newerVersion: async (r) => {
    const current = await fixtureCprmv.lookUpRuleset(r.lineage);
    return current.id !== r.id && current.validFrom > r.validFrom ? current : null;
  },
};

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

/**
 * The organisation's current catalog version, as the register would give it (phase 7 reads
 * it there): the services it lists, which a publish keeps unchanged but for this one. It
 * already lists the example's service, since a change is the usual case. The second service
 * is a placeholder.
 */
export const CURRENT_CATALOG = {
  'https://identifier.overheid.nl/tooi/id/provincie/pv24': {
    id: 'SC_pv24_2026-01-15_1',
    validFrom: '2026-01-15',
    services: [
      {
        iri: 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/',
        title: 'Subsidie thuisbatterij',
      },
      {
        iri: 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/',
        title: 'Subsidie zonnepanelen op bedrijfsdaken (placeholder)',
      },
    ],
  },
};

/** The services of the organisation's current catalog version, or none. */
export const currentServices = (organisationIri) =>
  CURRENT_CATALOG[organisationIri]?.services ?? [];
