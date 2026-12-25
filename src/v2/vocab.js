// Namespaces and code lists for the v2 prototype (PLAN.md, sections 4 and 6).
//
// The code lists are real: the Europass communication channel types as the EU Publications
// Office's SPARQL endpoint returns them (scheme http://data.europa.eu/snb/com-channel/25831c2,
// read 18 December 2026). The TOOI TOP list is in themes.js, which loads it live.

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
  locn: 'http://www.w3.org/ns/locn#',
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

/**
 * Europass channel types that fit a public service. The PRA, a PA and an API have no Europass
 * type of their own: in the Turtle they are "Other", as the CPRMV API's own channel is, and
 * cprmvp:channelType, a cprmvp: concept (`concept`), says which (decision D15): CPSV-AP allows
 * a channel one dct:type. `fields` are the
 * details a channel of the type has; they go on its cv:ContactPoint (decision D5).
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
  {
    key: 'api',
    code: 'c_8106f76d',
    concept: 'ApiChannel',
    label: 'API',
    fields: ['url', 'accessType'],
  },
  {
    key: 'pra',
    code: 'c_8106f76d',
    concept: 'PraChannel',
    label: 'PRA (Personal Regulations Assistant)',
    fields: [],
  },
  {
    key: 'pa',
    code: 'c_8106f76d',
    concept: 'PaChannel',
    label: 'PA (Persoonlijke Assistent, for this service only)',
    fields: ['url'],
  },
  { key: 'other', code: 'c_8106f76d', label: 'Other', fields: [] },
];

export const channelTypeByKey = (key) => CHANNEL_TYPES.find((c) => c.key === key);

/** How an API channel is accessed (PLAN.md, 4.3): v1's accessType, as cprmvp: concepts. */
export const ACCESS_TYPES = [
  { key: 'open', concept: 'OpenAccess', label: 'Open (fair use)' },
  { key: 'iam', concept: 'IamRequired', label: 'IAM required' },
];

export const accessTypeByKey = (key) => ACCESS_TYPES.find((a) => a.key === key);

/** ISO 639 codes the EU language table uses, for the languages rulesets come in. */
export const LANGUAGES = {
  nl: { code: 'NLD', label: 'Dutch' },
  en: { code: 'ENG', label: 'English' },
  fy: { code: 'FRY', label: 'Frisian' },
  de: { code: 'DEU', label: 'German' },
};
