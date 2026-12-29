// Rulesets, live (PLAN.md, 4.2 and phase 4): what the CPRMV API says a ruleset is, by id or by
// reference, and the version of a lineage that is in effect today.
//
// The API is the acceptance one: it serves CPRMV 0.4.4, the version the editor writes, while
// production still serves 0.4.3 (checked on 21 December 2026). It answers browsers once its CORS
// headers are deployed (open-regels/cprmv#80); until then the dev server proxies it (vite.config.mjs),
// and a deployed editor that cannot reach it says so. Only this module knows where a ruleset
// comes from.

import { dmnParameters } from './dmn13';
import { METHODS } from './fixtures/registry';
import { parseTurtle } from './rdf';

export const CPRMV_API = 'https://acc.cprmv.open-regels.nl';
/** The dev server's proxy to CPRMV_API (vite.config.mjs), for as long as the API has no CORS. */
export const DEV_PROXY = '/cprmv-api';

/** Where the editor asks: the proxy on the dev server, the API itself anywhere else. */
export const apiBase = () => (import.meta.env.DEV ? DEV_PROXY : CPRMV_API);

const UPL = 'https://identifier.overheid.nl/tooi/id/upl/';
const RULES = 'https://cprmv.open-regels.nl/rules/';
const CPRMV = 'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#';

/** The echelons in order, as CPRMV names them (cprmv:NaturalEchelon, …). */
const ECHELON_ORDER = ['Natural', 'Semantic', 'Ontologic', 'Logic', 'Operable', 'Support'];

/** What the editor calls a ruleset by the kind of its method, where its own table has no entry. */
const KIND_LABEL = {
  AnalysisMethod: 'Analysis',
  FormalisationMethod: 'Formalisation',
  PublicationMethod: 'Publication',
  ExplanationMethod: 'Explanation',
};

/** The language of the text a publication method serves: the API's JSON drops the tag. */
const METHOD_LANGUAGE = { bwb: 'nl', cvdr: 'nl' };

/** The official publication a legal source is read from: cv:hasLegalResource. */
const LEGAL_RESOURCE = {
  cvdr: (r) => `https://lokaleregelgeving.overheid.nl/${r.id.replace('_', '/')}`,
  bwb: (r) => `https://wetten.overheid.nl/${r.lineage}/${r.validFrom}`,
};

/** A CPRMV id, as opposed to a reference (a URL, a juriconnect reference or an ELI). */
export const isRulesetId = (text) => /^[A-Za-z][\w.-]*$/.test(text);

/** The lineage of a ruleset id: without its date and index, or without its version number. */
export const lineageOf = (id) => id.replace(/_\d{4}-\d{2}-\d{2}_\d+$/, '').replace(/_\d+$/, '');

// ------------------------------------------------------------------ reading the API's JSON
// The API writes full IRIs as keys. Keys are matched on their local name, so an answer in the
// 0.4.3 namespace reads the same.

const localName = (iri) => iri.split(/[#/]/).pop();
const entry = (o, name) =>
  o && typeof o === 'object'
    ? Object.entries(o).find(([k]) => localName(k) === name)?.[1]
    : undefined;
const titleOf = (o) => Object.entries(o).find(([k]) => /title$/i.test(localName(k)))?.[1];

/** Layout only: DMN's diagram elements, which dmn13 gives as rules (open-regels/cprmv#101). */
const DIAGRAM = /^DMN(Diagram|Shape|Edge|Label|Style)_/;

/**
 * What a rule is based on, as { ruleset, rule }: a rule path (`{ruleset},{rule}`), as an IRI
 * under /rules/ or as it is. `rule` is the rest of the path, encoded parts decoded.
 */
export function basedOnOf(value) {
  const path = String(typeof value === 'object' && value ? (entry(value, 'id') ?? '') : value)
    .replace(RULES, '')
    .split(',')
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
  return path.length > 1 && path[0] ? { ruleset: path[0], rule: path.slice(1).join(',') } : null;
}

/**
 * A ruleset's rules as a tree: { id, own (its own definition), parts, basedOn }, and on the
 * top level also `text`, its own definition followed by that of its parts. Parts that carry
 * nothing (an empty id and text) and diagram elements are left out.
 */
function readRules(hasPart, top = true) {
  return Object.entries(hasPart ?? {}).flatMap(([key, rule]) => {
    const id = entry(rule, 'id') ?? key;
    const own = String(entry(rule, 'definition') ?? '').trim();
    const sub = entry(rule, 'hasPart');
    const parts = readRules(sub, false);
    // nothing left once the diagram is left out, such as DMN's diagram container
    if ((!id && !own && !parts.length) || DIAGRAM.test(id)) return [];
    return [
      {
        id,
        ...(top ? { text: ruleText(rule) } : {}),
        own,
        parts,
        basedOn: [entry(rule, 'isBasedOn') ?? []].flat().map(basedOnOf).filter(Boolean),
      },
    ];
  });
}

/** A rule's text: its own definition, then that of its parts, in order. */
function ruleText(rule) {
  const own = entry(rule, 'definition') ?? '';
  const parts = Object.values(entry(rule, 'hasPart') ?? {}).map(ruleText);
  return [own, ...parts]
    .map((t) => t.trim())
    .filter(Boolean)
    .join(' ');
}

/** The owner as the API names it: "Provincie: Flevoland" becomes "Provincie Flevoland". */
function ownerLabel(answer) {
  const authority = entry(entry(entry(answer, 'isOutputOf'), 'providedBy'), 'authority');
  if (typeof authority === 'string') return authority;
  if (authority && typeof authority === 'object')
    return Object.entries(authority)
      .map(([k, v]) => `${localName(k)} ${v}`)
      .join(', ');
  return null;
}

// ------------------------------------------------------------------ methods

let methodsLoad = null;

/** /methods, once per session; a failure is not kept, so the next call asks again. */
export function loadMethods(fetchImpl = fetch) {
  methodsLoad ??= (async () => {
    const response = await fetchImpl(`${apiBase()}/methods`);
    if (!response.ok) throw new Error(`the CPRMV API answered ${response.status}`);
    return response.json();
  })().catch((error) => {
    methodsLoad = null;
    throw error;
  });
  return methodsLoad;
}

export const resetMethods = () => {
  methodsLoad = null;
};

/**
 * A method as /methods describes it: its label, its kinds (cprmv:methodKind) and the echelon
 * its rulesets sit at, the lowest echelon its kinds refine towards (cprmv:refinesTowards).
 */
export function describeMethod(graph, name) {
  const byId = new Map(graph.map((node) => [node['@id'], node]));
  const ids = (node, key) => (node?.[key] ?? []).map((v) => v['@id']).filter(Boolean);
  const method = graph.find(
    (node) => localName(node['@id'] ?? '') === name && node['@id'].includes('/methods/')
  );
  if (!method) return null;
  const kinds = Object.entries(method).find(([k]) => localName(k) === 'methodKind')?.[1] ?? [];
  const kindIris = kinds.map((v) => v['@id']);
  const towards = kindIris.map((iri) => {
    const kind = byId.get(iri);
    const key = kind && Object.keys(kind).find((k) => localName(k) === 'refinesTowards');
    const first = key ? ids(kind, key)[0] : undefined;
    return first ? localName(first).replace(/Echelon$/, '') : undefined;
  });
  const order = towards.map((e) => ECHELON_ORDER.indexOf(e)).filter((i) => i >= 0);
  const label = Object.entries(method).find(([k]) => localName(k) === 'label')?.[1]?.[0]?.[
    '@value'
  ];
  return {
    label: label ?? name,
    methodKinds: kindIris.map(localName),
    echelon: order.length ? ECHELON_ORDER[Math.min(...order)] : null,
  };
}

/**
 * The publication methods among the method instances of /methods (PLAN.md, 4.7), as the CPRMV
 * API finds them: an instance's types (`a`) are followed to the methods it is built on, and it
 * is a publication method when one of them has cprmv:methodKind cprmv:PublicationMethod.
 * Modules and the generic core methods are left out: they are not used directly.
 * Each: { id, iri, label, chain (the local names of the instance and every type it reaches),
 * locationFormat, idFormat }.
 */
export function publicationMethods(graph) {
  const byId = new Map(graph.map((node) => [node['@id'], node]));
  const values = (node, name) =>
    Object.entries(node ?? {})
      .filter(([k]) => localName(k) === name)
      .flatMap(([, v]) => v)
      .map((v) => (typeof v === 'object' ? (v['@id'] ?? v['@value']) : v));
  const chainOf = (iri, seen = new Set()) => {
    if (seen.has(iri)) return [];
    seen.add(iri);
    return [iri, ...(byId.get(iri)?.['@type'] ?? []).flatMap((t) => chainOf(t, seen))];
  };
  const isKind = (iri, kind) =>
    values(byId.get(iri), 'methodKind').some((k) => localName(k) === kind);
  return graph
    .filter((node) => {
      const types = (node['@type'] ?? []).map(localName);
      return (
        node['@id']?.includes('/methods/') &&
        !types.includes('module') &&
        values(node, 'repository-publication-location-format').length > 0
      );
    })
    .map((node) => {
      const chain = chainOf(node['@id']);
      return {
        id: localName(node['@id']),
        iri: node['@id'],
        label: values(node, 'label')[0] ?? localName(node['@id']),
        chain: chain.map(localName),
        locationFormat: values(node, 'repository-publication-location-format')[0],
        idFormat: values(node, 'publication-id-format')[0] ?? null,
        // the id built on a decision key, which survives a redeploy (open-regels/cprmv#81)
        keyIdFormat: values(node, 'key-id-format')[0] ?? null,
        publication: chain.some((iri) => isKind(iri, 'PublicationMethod')),
      };
    })
    .filter((m) => m.publication)
    .map(({ publication: _, ...m }) => m)
    .sort((a, b) => a.label.localeCompare(b.label));
}

// ------------------------------------------------------------------ rulesets

/**
 * A ruleset as the editor holds it (fixtures/registry.js, RULESETS), from the API's answer and
 * the method's description. The owner is a name: the API gives no TOOI IRI for it, so `owner` is
 * the organisation's IRI only when that name is the chosen organisation's. A legal source's
 * isOutputOf is the publication itself (…/upl/{method}/…), not a service, and is left out.
 */
export function rulesetFromAnswer(answer, method, organisation = null) {
  const id = entry(answer, 'id');
  const name = localName(entry(answer, 'hasMethod') ?? '');
  const known = METHODS[name];
  const ownerName = ownerLabel(answer);
  const sameOrganisation =
    organisation && ownerName && ownerName.toLowerCase() === organisation.name.toLowerCase();
  const service = entry(entry(answer, 'isOutputOf'), 'id');
  const rules = readRules(entry(answer, 'hasPart'));
  const r = {
    id,
    lineage: lineageOf(id),
    title: titleOf(answer) || `${known?.label ?? method?.label ?? name} ${lineageOf(id)}`,
    method: name,
    echelon: method?.echelon ?? null,
    language: METHOD_LANGUAGE[name] ?? null,
    validFrom: entry(answer, 'validFrom') ?? null,
    status: 'published',
    owner: sameOrganisation ? organisation.iri : null,
    ownerName: sameOrganisation ? organisation.name : ownerName,
    outputOf: service && !service.startsWith(`${UPL}${name}/`) ? service : null,
    isBasedOn: [entry(answer, 'isBasedOn') ?? []].flat().map((v) => String(v).replace(RULES, '')),
    rules,
    // A decision model's inputs, outputs and fixed values, as far as its rule tree tells them.
    parameters: name === 'dmn13' ? dmnParameters(rules) : [],
    concepts: [],
    source: 'cprmv',
  };
  r.legalResource = LEGAL_RESOURCE[name]?.(r) ?? null;
  if (!known)
    r.methodInfo = {
      label: method?.label ?? name,
      instrument: method?.label ?? name,
      kind: KIND_LABEL[method?.methodKinds?.[0]] ?? 'Ruleset',
      term: `cprmvmethods:${name}`,
      methodKinds: method?.methodKinds ?? [],
      methodIds: [[name, 'en']],
    };
  return r;
}

async function answerOf(response, what) {
  let body = null;
  try {
    body = await response.json();
  } catch {
    // not JSON: the status says enough
  }
  // The API answers an error with {"error": "…"}, in production still with status 200.
  if (body?.error || !response.ok) {
    // 404: no such ruleset; 422: no method recognises the id.
    const notFound =
      [404, 422].includes(response.status) || /404|not a valid/i.test(body?.error ?? '');
    throw new Error(
      notFound
        ? `the CPRMV API does not know ${what}`
        : `the CPRMV API answered ${body?.error ?? response.status}`
    );
  }
  return body;
}

/**
 * The ruleset at a URL. A reference to a part of one (a juriconnect reference to an article)
 * is redirected to the part's rule path, {ruleset},{part},…: the ruleset is asked for then.
 */
async function rulesetAnswer(url, what, fetchImpl) {
  const response = await fetchImpl(url);
  const body = await answerOf(response, what);
  // A ruleset, or a kind of one (a DMN is a cprmv:DecisionModel); a part is a cprmv:Rule.
  if (localName(entry(body, 'type') ?? '') !== 'Rule') return body;
  const path = /\/rules\/([^?#]+)/.exec(response.url ?? '')?.[1];
  const ruleset = path && decodeURIComponent(path).split(',')[0];
  if (ruleset && ruleset !== what)
    return rulesetAnswer(`${apiBase()}/rules/${encodeURIComponent(ruleset)}`, ruleset, fetchImpl);
  throw new Error(`${what} is not a ruleset but a part of one: give the ruleset itself`);
}

/**
 * A ruleset by CPRMV id, or by reference through /ref (a URL to a publication, a juriconnect
 * reference or an ELI, which the API turns into an id; one to an article gives its ruleset). A
 * version-less id, such as CVDR750157, gives the version in effect today.
 */
export async function lookUpRuleset(text, { organisation = null, fetchImpl = fetch } = {}) {
  const what = text.trim();
  const url = isRulesetId(what)
    ? `${apiBase()}/rules/${encodeURIComponent(what)}`
    : `${apiBase()}/ref?reference=${encodeURIComponent(what)}`;
  const [answer, methods] = await Promise.all([
    rulesetAnswer(url, what, fetchImpl),
    loadMethods(fetchImpl).catch(() => null),
  ]);
  const name = localName(entry(answer, 'hasMethod') ?? '');
  return rulesetFromAnswer(answer, methods && describeMethod(methods, name), organisation);
}

/** The IRI of a package ruleset's method, from the Turtle answer for its rule path. */
async function packageMethod(url, id, fetchImpl) {
  const response = await fetchImpl(`${url}?format=turtle`);
  const quads = response.ok ? parseTurtle(await response.text()) : [];
  const method = quads.find(
    (q) => q.predicate.value === `${CPRMV}hasMethod` && q.subject.value === `${RULES}${id}`
  );
  if (!method) throw new Error(`the CPRMV API names no method of ${id}`);
  return method.object.value;
}

/**
 * A ruleset in a package of the service model repository (PLAN.md, 6.4, workflow B), through
 * the rule path {description version},{ruleset id} of CPRMV's git-service-repository method:
 * a package ruleset has no answer by its id alone. `service` is the IRI of the service whose
 * package it is, which the answer does not name; the ruleset keeps the description version it
 * came from as `fromPackage`.
 */
export async function lookUpPackageRuleset(
  description,
  id,
  { service, organisation = null, fetchImpl = fetch }
) {
  const url = `${apiBase()}/rules/${encodeURIComponent(description)},${encodeURIComponent(id)}`;
  const [answer, methods] = await Promise.all([
    rulesetAnswer(url, `${id} in ${description}`, fetchImpl),
    loadMethods(fetchImpl).catch(() => null),
  ]);
  // The JSON view gives a package ruleset's method as a node without its IRI; Turtle names it.
  const method = entry(answer, 'hasMethod');
  const iri = typeof method === 'string' ? method : await packageMethod(url, id, fetchImpl);
  const key = Object.keys(answer).find((k) => localName(k) === 'hasMethod') ?? `${CPRMV}hasMethod`;
  const r = rulesetFromAnswer(
    { ...answer, [key]: iri },
    methods && describeMethod(methods, localName(iri)),
    organisation
  );
  return { ...r, outputOf: service, fromPackage: description };
}

/**
 * The version of a lineage in effect today, if it is later than the given ruleset; otherwise
 * null. Versions are the registry's (PLAN.md, 4.2): the API lists none yet, but answers a
 * lineage with its current version.
 */
/** A DMN id built on one deployment and resource: it has no versions (open-regels/cprmv#81). */
export const isDeploymentDmnId = (id) => /^DMN1\.3_[0-9a-f-]{36}R[0-9a-f-]{36}_/.test(id);

export async function newerVersion(r, options = {}) {
  if (isDeploymentDmnId(r.id))
    throw new Error(
      'its id names one deployment, which has no versions; the decision key\u2019s id ' +
        '(DMN1.3_{key}) has them'
    );
  const current = await currentVersion(r.lineage, options);
  return current.id !== r.id && (current.validFrom ?? '') > (r.validFrom ?? '') ? current : null;
}

const current = new Map();

/**
 * The version of a lineage in effect today, asked once per session and organisation (whose name
 * decides the owner); a failure is not kept.
 */
function currentVersion(lineage, options) {
  const key = `${lineage} ${options.organisation?.iri ?? ''}`;
  if (!current.has(key))
    current.set(
      key,
      lookUpRuleset(lineage, options).catch((error) => {
        current.delete(key);
        throw error;
      })
    );
  return current.get(key);
}

export const resetVersions = () => current.clear();

// ---------------------------------------------------------------------------- raw files

/** The file extension of a method's original serialisation; otherwise one the content tells. */
const RAW_EXTENSION = { dmn13: 'dmn' };

export function rawExtension(method, content) {
  if (RAW_EXTENSION[method]) return RAW_EXTENSION[method];
  const start = content.trimStart()[0];
  if (start === '<') return 'xml';
  if (start === '{' || start === '[') return 'json';
  return 'txt';
}

const RAW_TYPE = { dmn: 'application/xml', xml: 'application/xml', json: 'application/json' };

/** A ruleset's original serialisation, from /raw/{id}: { content, extension, type }. */
export async function fetchRaw(r, fetchImpl = fetch) {
  const response = await fetchImpl(`${apiBase()}/raw/${encodeURIComponent(r.id)}`);
  if (!response.ok)
    throw new Error(`the CPRMV API has no original of ${r.id} (${response.status})`);
  const content = await response.text();
  const extension = rawExtension(r.method, content);
  return { content, extension, type: RAW_TYPE[extension] ?? 'text/plain' };
}

/**
 * The originals of the given rulesets (the service's own; never another service's, PLAN.md,
 * phase 7), by id, as far as the CPRMV API has them: { raw, missing, unknown, variants }. Only rulesets
 * the API described (source 'cprmv') are asked for; `missing` are those it has no original
 * of. `unknown` are the others, which the API does not know: a fixture or a draft, which has no
 * original there. `variants` are the local variants, { id, basedOn }: they have no file of their
 * own.
 */
export async function rawFiles(rulesets, fetchImpl = fetch) {
  // A local variant copies its original's source, but has no file of its own: it reuses the
  // original's rules (principle 5), so it is never asked for.
  const variants = rulesets
    .filter((r) => r?.variant)
    .map((r) => ({ id: r.id, basedOn: r.implicitFrom }));
  const asked = rulesets.filter((r) => r?.source === 'cprmv' && !r.variant);
  // One the package holds has its file with it (authored.js): nothing to ask.
  const held = rulesets.filter((r) => r?.source === 'package');
  const unknown = rulesets
    .filter((r) => r && !['cprmv', 'package'].includes(r.source) && !r.variant)
    .map((r) => r.id);
  const results = await Promise.allSettled(asked.map((r) => fetchRaw(r, fetchImpl)));
  const raw = {};
  const missing = [];
  results.forEach((result, i) => {
    if (result.status === 'fulfilled') raw[asked[i].id] = result.value;
    else missing.push(asked[i].id);
  });
  for (const r of held) raw[r.id] = r.raw;
  return { raw, missing, unknown, variants };
}
