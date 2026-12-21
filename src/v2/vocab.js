// Namespaces and code lists for the v2 prototype (PLAN.md, sections 4 and 6).
//
// The code lists are real: the TOOI TOP list as the PRA uses it
// (pra/scripts/gen-taxonomies.mjs, TOOI thesaurus `tooitop` 1.1.5), and the
// Europass communication channel types as the EU Publications Office's SPARQL
// endpoint returns them (scheme http://data.europa.eu/snb/com-channel/25831c2,
// read 18 December 2026). Phase 3 loads them live; the prototype carries copies.

export const NS = {
  cprmv: 'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#',
  cprmvmethods: 'https://cprmv.open-regels.nl/0.4.4/methods/',
  cprmvp: 'https://standaarden.open-regels.nl/standards/cprmv/proposed#',
  cpsv: 'http://purl.org/vocab/cpsv#',
  cv: 'http://data.europa.eu/m8g/',
  dct: 'http://purl.org/dc/terms/',
  dcat: 'http://www.w3.org/ns/dcat#',
  time: 'http://www.w3.org/2006/time#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  top: 'https://identifier.overheid.nl/tooi/def/thes/top/',
  lang: 'http://publications.europa.eu/resource/authority/language/',
  chan: 'http://data.europa.eu/snb/com-channel/',
  skos: 'http://www.w3.org/2004/02/skos/core#',
  foaf: 'http://xmlns.com/foaf/0.1/',
  prov: 'http://www.w3.org/ns/prov#',
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  org: 'http://www.w3.org/ns/org#',
};

/** The USM processes (proposed: cprmvp:UsmProcesses). Support bundles incident, change and risk (D8). */
export const PROCESSES = [
  {
    key: 'contractManagement',
    concept: 'ContractManagementProcess',
    slug: 'contractbeheer',
    label: 'Contract management',
    labelNl: 'contractbeheer',
    hint: 'Produces the rulesets this service owns.',
  },
  {
    key: 'execution',
    concept: 'ExecutionProcess',
    slug: 'uitvoering',
    label: 'Execution',
    labelNl: 'uitvoering',
    hint: 'Follows published rulesets and delivers through channels.',
  },
  {
    key: 'support',
    concept: 'SupportProcess',
    slug: 'ondersteuning',
    label: 'Support',
    labelNl: 'ondersteuning',
    hint: 'Incident, change and risk management, bundled.',
  },
];

export const processByKey = (key) => PROCESSES.find((p) => p.key === key);

/** CPRMV 0.4.4 echelons, in order from law text to running software. */
export const ECHELONS = [
  { key: 'Natural', label: 'Natural', hint: 'Legal text as published' },
  { key: 'Semantic', label: 'Semantic', hint: 'Analysis: concepts and their meaning' },
  { key: 'Ontologic', label: 'Ontologic', hint: 'Bindings between concepts' },
  { key: 'Logic', label: 'Logic', hint: 'Formal rules: decision models' },
  { key: 'Operable', label: 'Operable', hint: 'Deployed and executable' },
  { key: 'Support', label: 'Support', hint: 'Explanation, Q&A' },
];

/** TOOI TOP list: the 16 top concepts. */
export const TOP_THEMES = [
  ['c_391585db', 'Overheidsfinanciën', 'Public finances'],
  ['c_d4890526', 'Sociale zekerheid', 'Social security'],
  ['c_9d1917e9', 'Werk', 'Work'],
  ['c_124eaf3a', 'Wonen', 'Housing'],
  ['c_d0463fb7', 'Zorg en gezondheid', 'Care and health'],
  ['c_c232ae4a', 'Onderwijs en wetenschap', 'Education and science'],
  ['c_849842ac', 'Verkeer', 'Traffic and transport'],
  ['c_d363776f', 'Economie', 'Economy'],
  ['c_399f194b', 'Migratie en integratie', 'Migration and integration'],
  ['c_afa30a11', 'Natuur en milieu', 'Nature and environment'],
  ['c_0361ffb3', 'Cultuur en recreatie', 'Culture and recreation'],
  ['c_cfc7d5ab', 'Ruimte en infrastructuur', 'Spatial planning and infrastructure'],
  ['c_d58b78ca', 'Openbare orde en veiligheid', 'Public order and safety'],
  ['c_f4679acc', 'Recht', 'Law and justice'],
  ['c_f47ad6ca', 'Internationaal', 'International affairs'],
  ['c_3eb6243b', 'Organisatie en bedrijfsvoering', 'Government organisation and operations'],
].map(([code, nl, en]) => ({ code, nl, en }));

export const themeByCode = (code) => TOP_THEMES.find((t) => t.code === code);

/**
 * Europass channel types that fit a public service. `pra` is the editor's own
 * channel type: in the Turtle it is "Other", as the CPRMV API's own channel is.
 */
export const CHANNEL_TYPES = [
  { key: 'web', code: 'b37115f83e', label: 'Web', fields: ['url'] },
  { key: 'phone', code: 'c05134f579', label: 'Phone', fields: ['phone', 'openingHours'] },
  { key: 'email', code: '1fc1caefa8', label: 'E-mail', fields: ['email'] },
  { key: 'postal', code: 'c_2f33a877', label: 'Postal', fields: ['address'] },
  {
    key: 'walkIn',
    code: 'c_ba4b29ee',
    label: 'Walk-in centre',
    fields: ['address', 'openingHours'],
  },
  { key: 'app', code: 'c_297a6085', label: 'Mobile app', fields: ['url'] },
  { key: 'chatbot', code: 'c_bac887be', label: 'Chatbot', fields: ['url'] },
  { key: 'video', code: 'c_2a9bfda3', label: 'Video call', fields: ['url', 'openingHours'] },
  { key: 'pra', code: 'c_8106f76d', label: 'PRA (Personal Regulations Assistant)', fields: [] },
  { key: 'other', code: 'c_8106f76d', label: 'Other', fields: [] },
];

export const channelTypeByKey = (key) => CHANNEL_TYPES.find((c) => c.key === key);

/** ISO 639 codes the EU language table uses, for the languages rulesets come in. */
export const LANGUAGES = {
  nl: { code: 'NLD', label: 'Dutch' },
  en: { code: 'ENG', label: 'English' },
  fy: { code: 'FRY', label: 'Frisian' },
  de: { code: 'DEU', label: 'German' },
};
