// The CPRMV methods the editor knows, and the rulesets it writes itself: real configuration,
// not fixture data (fixtures/registry.js is for the tests only).

const RULES = 'https://cprmv.open-regels.nl/rules/';

/**
 * The methods the editor knows by name (CPRMV methods): what it calls their rulesets, and the
 * instrument that publishes them. `term` is the method's IRI; all are in CPRMV 0.4.4, the PRA's
 * since open-regels/cprmv#115 and #120. A method not listed here is described from /methods
 * (cprmv.js, describeMethod).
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
  // Which data a decision model's inputs are filled from, in the PRA's DecisionBinding format:
  // temporary in CPRMV too (open-regels/cprmv#119), until a method of its own replaces it.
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

export const rulesetIri = (id) => `${RULES}${id}`;

/** A ruleset's method: the editor's own entry, or what /methods said of one it does not know. */
export const methodOf = (r) => METHODS[r.method] ?? r.methodInfo;
