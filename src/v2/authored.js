// Rulesets the service's own package holds (PLAN.md, phase 8): the PRA's explanations, Q&A
// models and decision bindings. No instrument publishes them; the CPRMV API serves them from
// the package in the service model repository (the git-service-repository method). Each has
// its file, in the PRA's JSON format, next to its RDF; its rules are the file's parts, each a
// code the decision model produces with its text (cprmv#115).

import { METHODS, PACKAGED } from './methods';
import { organisationOf, resolveRuleset, rulesetsOf, serviceIri } from './model';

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

// ------------------------------------------------------------------------- field labels

/** A held ruleset's file as JSON, or null when it has none or it is not JSON. */
function fileOf(r) {
  try {
    return r?.raw?.content ? parseFile(r.raw.content) : null;
  } catch {
    return null;
  }
}

const followedInExecution = (draft, method) =>
  [...new Set(rulesetsOf(draft, 'execution').map((a) => a.id))]
    .map((id) => resolveRuleset(draft, id))
    .filter((r) => r?.method === method);

/**
 * The My Data fields the bindings execution follows declare (a binding's `fields`: id, type,
 * options), each once: fields the app does not have, which the PRA asks the citizen for.
 */
export function declaredFields(draft) {
  const fields = new Map();
  for (const r of followedInExecution(draft, 'praBinding'))
    for (const f of fileOf(r)?.fields ?? [])
      if (f?.id && !fields.has(f.id))
        fields.set(f.id, { id: f.id, type: f.type, options: [...(f.options ?? [])] });
  return [...fields.values()];
}

/**
 * The explanations execution follows whose file this service writes (contract management
 * produces them), with the labels they give the declared fields (an explanation's `fields`:
 * { [field id]: { label, hint, options: { [code]: label } } }, as the PRA reads them).
 */
export function ownExplanations(draft) {
  const produced = new Set(rulesetsOf(draft, 'contractManagement', 'produces').map((a) => a.id));
  return followedInExecution(draft, 'praExplanation')
    .filter((r) => produced.has(r.id) && fileOf(r))
    .map((r) => ({ ruleset: r, labels: fileOf(r).fields ?? {} }));
}

/**
 * Without its empty texts: null when nothing is left. Texts are kept as typed (the field is
 * written on every key), so a space between two words survives.
 */
function cleanLabels({ label, hint, options }) {
  const out = {};
  if (label?.trim()) out.label = label;
  if (hint?.trim()) out.hint = hint;
  const named = Object.entries(options ?? {}).filter(([, text]) => text?.trim());
  if (named.length) out.options = Object.fromEntries(named);
  return Object.keys(out).length ? out : null;
}

/**
 * Set the labels an explanation gives a declared field (mutates the draft): `labels` is
 * { label, hint, options } and replaces what the file had for it; empty texts are left out.
 * The file keeps its other parts as they are.
 */
export function setFieldLabels(draft, id, fieldId, labels) {
  const r = draft.registry[id];
  const json = parseFile(r.raw.content);
  const fields = { ...(json.fields ?? {}) };
  const cleaned = cleanLabels(labels);
  if (cleaned) fields[fieldId] = cleaned;
  else delete fields[fieldId];
  if (Object.keys(fields).length) json.fields = fields;
  else delete json.fields;
  replaceFile(draft, id, `${JSON.stringify(json, null, 2)}\n`);
}

/**
 * What the PRA would miss of a declared field in an explanation: its label, and for a code
 * field the labels of its options. Empty when it has all.
 */
export function missingLabels(field, labels) {
  const missing = [];
  if (!labels?.label?.trim()) missing.push('its label');
  const unnamed = (field.options ?? []).filter((o) => !labels?.options?.[o]?.trim());
  if (unnamed.length) missing.push(`labels for ${unnamed.join(', ')}`);
  return missing;
}

// ------------------------------------------------------------ what a binding says of inputs

/** A binding's input leaves, by the DMN input they fill: the leaf's key, and its dotted path. */
function inputLeaves(spec, path = [], out = new Map()) {
  if (!spec || typeof spec !== 'object') return out;
  const leaf = ['field', 'constant', 'system', 'source', 'option', 'confirmation'].find(
    (k) => k in spec
  );
  if (leaf || 'collection' in spec) {
    if (path.length) {
      out.set(path.join('.'), spec);
      if (!out.has(path.at(-1))) out.set(path.at(-1), spec);
    }
    return out;
  }
  for (const [key, value] of Object.entries(spec)) inputLeaves(value, [...path, key], out);
  return out;
}

/** Whether a binding is about this decision model: based on it, or naming one of its decisions. */
function binds(binding, json, model) {
  if ((binding.isBasedOn ?? []).includes(model.id)) return true;
  const decisions = new Set(model.parameters.flatMap((p) => p.decisions ?? []));
  return [json.decisionKey, ...(json.decisions ?? [])].some((d) => d && decisions.has(d));
}

/**
 * A decision model's parameters with what the bindings execution follows say of its inputs
 * (the ontologic echelon, until the CPRMV API gives a DMN's parameters a concept): an input
 * a binding fills from a My Data field has that field as its concept (`via` the binding); one
 * it fills with a fixed number has that value (`fixed`), which no legal source gives.
 */
export function boundParameters(draft, model) {
  const leaves = new Map();
  for (const b of followedInExecution(draft, 'praBinding')) {
    const json = fileOf(b);
    if (!json || !binds(b, json, model)) continue;
    for (const [name, leaf] of inputLeaves(json.inputs ?? {}))
      if (!leaves.has(name)) leaves.set(name, { leaf, via: b.id });
  }
  return model.parameters.map((p) => {
    const bound = p.role === 'input' && !p.concept ? leaves.get(p.name) : null;
    if (!bound) return p;
    if ('field' in bound.leaf) return { ...p, concept: bound.leaf.field, via: bound.via };
    if ('constant' in bound.leaf) return { ...p, fixed: bound.leaf.constant, via: bound.via };
    return { ...p, via: bound.via, filled: true };
  });
}

/** Whether an explanation this service writes lacks a label the PRA needs. */
export const lacksFieldLabels = (draft, id) => {
  const own = ownExplanations(draft).find((e) => e.ruleset.id === id);
  return Boolean(
    own && declaredFields(draft).some((f) => missingLabels(f, own.labels[f.id]).length)
  );
};
