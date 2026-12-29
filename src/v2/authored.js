// Rulesets the service's own package holds (PLAN.md, phase 8): the PRA's explanations, Q&A
// models and decision bindings. No instrument publishes them; the CPRMV API serves them from
// the package in the service model repository (the git-service-repository method). Each has
// its file, in the PRA's JSON format, next to its RDF; its rules are the file's parts, each a
// code the decision model produces with its text (cprmv#115).

import { METHODS, PACKAGED } from './fixtures/registry';
import { organisationOf, serviceIri } from './model';

export const FILE = { extension: 'json', type: 'application/json' };

/** Whether a ruleset of this method is held by the package, with a file of its own. */
export const isPackaged = (method) => Boolean(PACKAGED[method]);

/** The first text an entry of the file holds, by the names the PRA's formats use. */
function textOf(entry) {
  if (typeof entry === 'string') return entry;
  if (!entry || typeof entry !== 'object') return null;
  for (const key of ['text', 'body', 'answer', 'title', 'label', 'question', 'fallback']) {
    const value = entry[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  // the PRA's summary and the like nest their texts one level down
  for (const value of Object.values(entry)) {
    const found = typeof value === 'object' ? textOf(value) : null;
    if (found) return found;
  }
  return null;
}

/** The parts of a file that have an id of their own: lists of { id, … } and maps by code. */
const PARTS = [
  'sections',
  'reasons',
  'missing',
  'actions',
  'rules',
  'steps',
  'scenarios',
  'questions',
  'fields',
];

/**
 * A file's rules: per part, its code (id) and its text. A section of an explanation reads as
 * "title: body"; a binding's field as its type and options.
 */
export function rulesFromFile(method, json) {
  const rules = [];
  const seen = new Set();
  const add = (id, text) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    rules.push({ id, text: text ?? '' });
  };
  for (const part of PARTS) {
    const value = json[part];
    if (Array.isArray(value))
      for (const entry of value) {
        if (!entry || typeof entry !== 'object') continue;
        const id = entry.id ?? entry.code;
        if (method === 'praBinding' || part === 'fields')
          add(id, [entry.type, entry.options?.join(', ')].filter(Boolean).join(': '));
        else if (entry.title && entry.body) add(id, `${entry.title}: ${entry.body}`);
        else add(id, textOf(entry));
      }
    else if (value && typeof value === 'object')
      for (const [id, entry] of Object.entries(value)) add(id, textOf(entry));
  }
  return rules;
}

/** Read a file's text as JSON, saying what is wrong with it if it is not. */
export function parseFile(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`it is not JSON: ${error.message}`);
  }
  if (!json || typeof json !== 'object' || Array.isArray(json))
    throw new Error('it is not a JSON object');
  return json;
}

/** The next free id of a lineage, as the CPRMV API numbers versions: {lineage}_{date}_{n}. */
function nextId(draft, lineage) {
  const date = draft.catalog.validFrom;
  const taken = new Set([...Object.keys(draft.registry ?? {}), ...draft.rulesets.map((a) => a.id)]);
  let index = 1;
  while (taken.has(`${lineage}_${date}_${index}`)) index += 1;
  return `${lineage}_${date}_${index}`;
}

/**
 * Add a ruleset the package holds (mutates the draft) and return its id: contract management
 * produces it, execution follows it, as the PRA uses it when the service is delivered. Needs
 * an organisation. `content` is the file's text, which must be JSON.
 */
export function authorRuleset(draft, { method, language, basedOn, title, content }) {
  const packaged = PACKAGED[method];
  if (!packaged) throw new Error(`${method} is not a method the package holds`);
  const org = organisationOf(draft);
  const json = parseFile(content);
  const lineage = [
    packaged.prefix,
    packaged.languages ? `${draft.slug}-${language}` : draft.slug,
    org.code,
  ].join('_');
  const id = nextId(draft, lineage);
  draft.registry = {
    ...draft.registry,
    [id]: {
      id,
      lineage,
      title: title || `${METHODS[method].kind} ${draft.title.nl || draft.slug}`,
      method,
      echelon: packaged.echelon,
      language: packaged.languages ? language : undefined,
      validFrom: draft.catalog.validFrom,
      status: 'draft',
      owner: org.iri,
      outputOf: serviceIri(draft),
      isBasedOn: basedOn ? [basedOn] : [],
      rules: rulesFromFile(method, json),
      parameters: [],
      concepts: [],
      source: 'package',
      raw: { ...FILE, content },
    },
  };
  for (const [process, role] of [
    ['contractManagement', 'produces'],
    ['execution', 'follows'],
  ])
    if (!draft.rulesets.some((a) => a.id === id && a.process === process && a.role === role))
      draft.rulesets.push({ id, process, role });
  return id;
}

/** Replace the file of a ruleset the package holds (mutates the draft): its rules follow it. */
export function replaceFile(draft, id, content) {
  const r = draft.registry[id];
  const json = parseFile(content);
  draft.registry = {
    ...draft.registry,
    [id]: { ...r, rules: rulesFromFile(r.method, json), raw: { ...FILE, content } },
  };
}
