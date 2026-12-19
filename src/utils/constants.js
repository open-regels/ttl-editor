// Default state values for form initialization and reset
// These match the CPSV-AP 3.2.0 structure

// A fresh default service on every call. `requires` is an array, and spreading
// one shared object would hand every reset the same array: a later in-place
// push would then change the default for every reset after it (#229).
export const createDefaultService = () => ({
  identifier: '',
  name: '',
  description: '',
  type: 'PublicService',
  sector: '',
  customSector: '',
  thematicArea: '',
  keywords: '',
  language: 'nl',
  requires: [], // service URIs this service makes use of (dct:requires)
});

// Read-only reference shape. To initialise or reset state, call
// createDefaultService() instead of spreading this.
export const DEFAULT_SERVICE = createDefaultService();

export const DEFAULT_ORGANIZATION = {
  identifier: '',
  name: '',
  homepage: '',
  spatial: 'https://publications.europa.eu/resource/authority/country/NLD', // default
  logo: '',
};

export const DEFAULT_LEGAL_RESOURCE = {
  bwbId: '',
  version: '',
  title: '',
  description: '',
};

export const DEFAULT_TEMPORAL_RULE = {
  id: 1,
  identifier: '',
  title: '',
  uri: '',
  extends: '',
  validFrom: '',
  validUntil: '',
  confidenceLevel: 'high',
  description: '',
};

export const DEFAULT_PARAMETER = {
  id: 1,
  notation: '',
  label: '',
  value: '',
  unit: 'EUR',
  description: '',
  validFrom: '',
  validUntil: '',
};

export const DEFAULT_COST = {
  identifier: '',
  value: '',
  currency: 'EUR',
  description: '',
};

export const DEFAULT_OUTPUT = {
  identifier: '',
  name: '',
  description: '',
  type: '',
};

// The DMN tab reset to empty. Three places clear DMN data -- the Clear button
// on an uploaded file, the Clear Imported DMN Data button on a TTL that
// arrived carrying some, and Clear All -- and they had drifted into three
// different shapes, which is how the imported path came to leave the generated
// concepts behind. Clear All overrides apiEndpoint, since it returns the tab to
// its first-run default rather than to blank.
export const EMPTY_DMN_DATA = {
  fileName: '',
  content: '',
  decisionKey: '',
  deployed: false,
  deploymentId: null,
  deployedAt: null,
  // The tenant of an anonymous test deployment, which is deleted after a while
  deploymentTenant: null,
  apiEndpoint: '',
  lastTestResult: null,
  lastTestTimestamp: null,
  testBody: null,
  importedDmnBlocks: null,
  isImported: false,
  validationStatus: 'not-validated',
  validatedBy: '',
  validatedAt: '',
  validationNote: '',
};

// TTL Namespace declarations
export const TTL_NAMESPACES = `@prefix cpsv: <http://purl.org/vocab/cpsv#> .
@prefix cv: <http://data.europa.eu/m8g/> .
@prefix dct: <http://purl.org/dc/terms/> .
@prefix dcat: <http://www.w3.org/ns/dcat#> .
@prefix eli: <http://data.europa.eu/eli/ontology#> .
@prefix foaf: <http://xmlns.com/foaf/0.1/> .
@prefix org: <http://www.w3.org/ns/org#> .
@prefix ronl: <https://regels.overheid.nl/ontology#> .
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
@prefix schema: <http://schema.org/> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix prov: <http://www.w3.org/ns/prov#> .
@prefix cprmv: <https://standaarden.open-regels.nl/standards/cprmv/0.4.1#> .
`;

// Where a CPRMV policy rule is published. This is the only thing that tells a
// Norms & Standards rule apart from the other resources a published export
// types `a cprmv:Rule`: the cell-grounding layer types its cell resources, its
// minted concepts and its citation stubs the same way, because
// cprmv:isBasedOn carries sh:class cprmv:Rule and its object must itself be a
// cprmv:Rule. Shared with the parser so import and export cannot disagree.
export const CPRMV_RULE_BASE = 'https://cprmv.open-regels.nl/rules/';

// Base URIs for generated resources
export const BASE_URIS = {
  services: 'https://regels.overheid.nl/services/',
  organizations: 'https://regels.overheid.nl/organizations/',
  rules: 'https://regels.overheid.nl/rules/',
  parameters: 'https://regels.overheid.nl/parameters/',
  costs: 'https://regels.overheid.nl/costs/',
  outputs: 'https://regels.overheid.nl/outputs/',
  legal: 'https://identifier.overheid.nl/tooi/def/thes/kern/c_',
};

// Dropdown options
export const LANGUAGE_OPTIONS = [
  { value: 'nl', label: 'Nederlands' },
  { value: 'en', label: 'English' },
];

export const CONFIDENCE_LEVELS = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export const UNIT_OPTIONS = [
  { value: 'EUR', label: 'EUR (Euro)' },
  { value: 'PCT', label: '% (Percentage)' },
  { value: 'NUM', label: 'Number' },
  { value: 'MONTHS', label: 'Months' },
  { value: 'YEARS', label: 'Years' },
  { value: 'DAYS', label: 'Days' },
];

export const CURRENCY_OPTIONS = [
  { value: 'EUR', label: 'EUR' },
  { value: 'USD', label: 'USD' },
  { value: 'GBP', label: 'GBP' },
];

export const SECTOR_OPTIONS = [
  { value: '', label: 'Select sector...' },
  {
    value:
      'https://publications.europa.eu/resource/authority/corporate-body-classification/NATIONAL',
    label: 'National Government',
  },
  {
    value:
      'https://publications.europa.eu/resource/authority/corporate-body-classification/REGIONAL',
    label: 'Regional/Provincial',
  },
  {
    value: 'https://publications.europa.eu/resource/authority/corporate-body-classification/LOCAL',
    label: 'Municipal/Local',
  },
  { value: 'custom', label: 'Other (enter custom URI)...' },
];

export const DEFAULT_CPRMV_RULE = {
  id: 1,
  ruleId: '', // cprmv:id
  rulesetId: '', // cprmv:rulesetId
  definition: '', // cprmv:definition
  situatie: '', // cprmv:situatie
  norm: '', // cprmv:norm
  ruleIdPath: '', // cprmv:ruleIdPath
};

// NL-SBB Concept Scheme Configuration
export const CONCEPT_SCHEME_URI = 'https://regels.overheid.nl/schemes/dmn-variables';
export const CONCEPT_BASE_URI = 'https://regels.overheid.nl/concepts/';
