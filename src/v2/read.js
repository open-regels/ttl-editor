// Reads a service model package (PLAN.md, 6.3) back into a draft: the other half of
// serialize.js. Downloading a package and opening it again gives the same draft, which
// read.test.js checks (PLAN.md, phase 2: the round trip).
//
// Only what the editor edits is read. What it derives (cv:hasLegalResource, the derived
// dct:requires, dct:language) and what it takes from elsewhere (the organisation's description, the
// rulesets' metadata) is written again from its sources, not taken from the files.

import { unzipSync } from 'fflate';

import { FILE, rulesFromFile } from './authored';
import { lifeEventByIri } from './lifeEvents';
import { METHODS, PACKAGED } from './methods';
import {
  derivedRequires,
  LOGO_TYPES,
  logoFileName,
  organisationSlugFromServiceIri,
  slugFromServiceIri,
} from './model';
import { partsOfIri } from './organisations';
import { PACKAGE_FOLDER } from './package';
import { n, parseTurtle, rdf } from './rdf';
import { serviceDescription } from './types';
import { ACCESS_TYPES, CHANNEL_TYPES, NS, PROCESSES } from './vocab';

/** Relative IRIs in the package (the logo, the manifest's <>) resolve against this. */
const BASE = 'https://package.invalid/';

const RULES = 'https://cprmv.open-regels.nl/rules/';

/** A package that cannot be read: what is wrong, in words for the user. */
export class PackageError extends Error {}

/** The quads of one file, read in file order. */
function graph(files, path, { required = true } = {}) {
  const file = files.find((f) => f.path === path);
  if (!file) {
    if (required) throw new PackageError(`The package has no ${path}.`);
    return null;
  }
  try {
    return { quads: parseTurtle(file.content, BASE) };
  } catch (error) {
    throw new PackageError(`${path} is not valid Turtle: ${error.message}`);
  }
}

const objects = (quads, subject, predicate) =>
  quads
    .filter((q) => q.subject.equals(subject) && q.predicate.equals(n(predicate)))
    .map((q) => q.object);
const value = (quads, subject, predicate) => objects(quads, subject, predicate)[0]?.value;
const hasType = (quads, subject, type) =>
  objects(quads, subject, 'rdf:type').some((o) => o.equals(n(type)));
const local = (iri, prefix) => (iri?.startsWith(prefix) ? iri.slice(prefix.length) : undefined);

/** Text per language, from the literals of one property. */
function langText(quads, subject, predicate) {
  const out = {};
  for (const o of objects(quads, subject, predicate)) out[o.language || 'nl'] = o.value;
  return out;
}

/**
 * The channel type: the Europass code says it, and where the editor's types share a code (the
 * PRA, a PA, an API and "Other" are all Europass "Other"), its cprmvp:channelType (decision
 * D15). "Other" without one is "Other".
 */
function channelType(quads, node) {
  const code = local(value(quads, node, 'dct:type'), NS.chan);
  const concepts = objects(quads, node, 'cprmvp:channelType').map((t) => local(t.value, NS.cprmvp));
  const same = CHANNEL_TYPES.filter((t) => t.code === code);
  if (same.length === 0) throw new PackageError(`Unknown channel type chan:${code}.`);
  return (
    same.find((t) => t.concept && concepts.includes(t.concept)) ??
    same.find((t) => !t.concept && t.key === 'other') ??
    same[0]
  ).key;
}

/** A channel, with the details on its cv:ContactPoint (decision D5). */
function readChannel(quads, node) {
  const cp = objects(quads, node, 'cprmvp:contactPoint')[0];
  const at = (subject, predicate) => (subject ? value(quads, subject, predicate) : undefined);
  const first = (subject, predicate) => (subject ? objects(quads, subject, predicate)[0] : null);
  const hours = first(cp, 'cv:openingHours');
  const address = first(cp, 'locn:address');
  const access = local(value(quads, node, 'cprmvp:accessType'), NS.cprmvp);
  return {
    id: value(quads, node, 'dct:identifier'),
    type: channelType(quads, node),
    description: value(quads, node, 'dct:description'),
    ownedByOrganisation: objects(quads, node, 'cv:ownedBy').length > 0,
    url: first(cp, 'cv:contactPage')?.value,
    phone: at(cp, 'cv:telephone'),
    email: at(cp, 'cv:email'),
    address: at(address, 'locn:fullAddress'),
    openingHours: at(hours, 'dct:description'),
    accessType: access ? ACCESS_TYPES.find((a) => a.concept === access)?.key : undefined,
  };
}

function readProcesses(quads, service) {
  const processes = {};
  const rulesets = [];
  for (const node of objects(quads, service, 'dct:hasPart')) {
    const concept = local(value(quads, node, 'dct:type'), NS.cprmvp);
    const process = PROCESSES.find((p) => p.concept === concept);
    if (!process) throw new PackageError(`${node.value} is not a USM process the editor knows.`);
    const produced = objects(quads, node, 'cpsv:produces');
    for (const o of produced.filter((o) => local(o.value, RULES)))
      rulesets.push({ id: local(o.value, RULES), process: process.key, role: 'produces' });
    for (const o of objects(quads, node, 'cprmvp:follows'))
      rulesets.push({ id: local(o.value, RULES), process: process.key, role: 'follows' });
    processes[process.key] = {
      description: value(quads, node, 'dct:description'),
      outputs: produced
        .filter((o) => hasType(quads, o, 'cv:Output'))
        .map((o) => ({
          id: value(quads, o, 'dct:identifier'),
          title: value(quads, o, 'dct:title'),
          conformsTo: local(value(quads, o, 'dct:conformsTo'), RULES),
        })),
      channels: objects(quads, node, 'cv:hasChannel').map((c) => readChannel(quads, c)),
    };
  }
  return { processes, rulesets };
}

/**
 * The local variants among the rulesets this service produces: each is based on one ruleset
 * and lists no rules of its own (principle 5). Any other ruleset it produces is the registry's
 * to describe: one Open asks the CPRMV API for (V2App, unknownRulesetIds).
 */
function readVariants(files, produced) {
  const variants = [];
  for (const id of produced) {
    const file = graph(files, `rulesets/${id}.ttl`);
    const node = n(`${RULES}${id}`);
    if (packagedMethod(file.quads, node)) continue;
    const basedOn = objects(file.quads, node, 'cprmv:isBasedOn').map((o) => local(o.value, RULES));
    if (basedOn.length === 1 && !objects(file.quads, node, 'cprmv:hasPart').length)
      variants.push({
        id,
        lineage: id.replace(/_\d{4}-\d{2}-\d{2}_\d+$/, ''),
        basedOn: basedOn[0],
      });
  }
  return variants;
}

/** The method a package holds rulesets of (PACKAGED), when this ruleset has one. */
function packagedMethod(quads, node) {
  const method = value(quads, node, 'cprmv:hasMethod');
  return Object.keys(PACKAGED).find((key) => n(METHODS[key].term).value === method);
}

/**
 * The rulesets the package holds itself (authored.js): their RDF and their file are in it, so
 * Open reads them from it rather than asking the CPRMV API. Their rules are read from the file,
 * as the editor wrote them.
 */
function readPackaged(files, produced, owner) {
  const registry = {};
  for (const id of produced) {
    const file = graph(files, `rulesets/${id}.ttl`, { required: false });
    if (!file) continue;
    const node = n(`${RULES}${id}`);
    const method = packagedMethod(file.quads, node);
    if (!method) continue;
    const raw = files.find((f) => f.path.startsWith(`rulesets/${id}.`) && !f.path.endsWith('.ttl'));
    if (!raw) throw new PackageError(`The package has the RDF of ${id}, but not its file.`);
    let rules;
    try {
      rules = rulesFromFile(method, JSON.parse(raw.content));
    } catch (error) {
      throw new PackageError(`${raw.path} is not valid JSON: ${error.message}`);
    }
    const title = objects(file.quads, node, 'dct:title')[0];
    registry[id] = {
      id,
      lineage: id.replace(/_\d{4}-\d{2}-\d{2}_\d+$/, ''),
      title: title?.value ?? id,
      method,
      echelon: PACKAGED[method].echelon,
      language: title?.language || undefined,
      validFrom: value(file.quads, node, 'cprmv:validFrom'),
      status: 'draft',
      owner,
      outputOf: value(file.quads, node, 'cprmv:isOutputOf'),
      isBasedOn: objects(file.quads, node, 'cprmv:isBasedOn').map((o) => local(o.value, RULES)),
      rules,
      parameters: [],
      concepts: [],
      source: 'package',
      raw: { ...FILE, content: raw.content },
    };
  }
  return registry;
}

/**
 * The competent authority: its description from organisation.ttl, and what its IRI and the
 * service IRI tell. Without organisation.ttl, the IRIs alone, with the code as the name.
 */
function readOrganisation(files, iri, service) {
  const org = graph(files, 'organisation.ttl', { required: false });
  const s = n(iri);
  const { code, type } = partsOfIri(iri);
  return {
    iri,
    code,
    type,
    name: (org && value(org.quads, s, 'skos:prefLabel')) || code,
    slug: organisationSlugFromServiceIri(service.value),
    homepage: (org && value(org.quads, s, 'foaf:homepage')) || null,
    spatial: org ? objects(org.quads, s, 'dct:spatial').map((o) => o.value) : [],
  };
}

function readLogo(files, organisation) {
  const org = graph(files, 'organisation.ttl', { required: false });
  const node = org && objects(org.quads, n(organisation), 'foaf:logo')[0];
  if (!node) return null;
  const path = local(node.value, BASE);
  const type = LOGO_TYPES.find((t) => logoFileName({ type: t }) === path);
  const image = files.find((f) => f.path === path);
  if (!type || !image) throw new PackageError(`The logo ${path} is not in the package.`);
  return {
    source: value(org.quads, node, 'prov:wasDerivedFrom'),
    retrievedAt: value(org.quads, node, 'prov:generatedAtTime'),
    type,
    data: image.content,
  };
}

/** The index of the description version (PS_…_{index}); a package written before it had one is 1. */
/** The index of this service's description version: of the version node that describes it. */
function readDescriptionIndex(quads, service) {
  const version = quads.find(
    (q) =>
      q.predicate.equals(rdf.type) &&
      q.object.equals(n('cprmvp:ServiceDescription')) &&
      quads.some(
        (d) =>
          d.subject.equals(q.subject) &&
          d.predicate.equals(n('cprmvp:describes')) &&
          d.object.equals(service)
      )
  );
  const id = version ? value(quads, version.subject, 'dct:identifier') : null;
  return Number(/_(\d+)$/.exec(id ?? '')?.[1] ?? 1);
}

/**
 * The versions of required services' descriptions the service is pinned to: by the service
 * each version node describes, its id (cprmvp:requiresDescription, PLAN.md 6.4).
 */
function readPinnedDescriptions(quads, service) {
  const pins = {};
  for (const version of objects(quads, service, 'cprmvp:requiresDescription')) {
    const described = value(quads, version, 'cprmvp:describes');
    const id = value(quads, version, 'dct:identifier');
    if (described && id) pins[described] = id;
  }
  return pins;
}

/**
 * The life events the service is grouped by (cv:isGroupedBy), and how the package describes
 * those the editor's list does not hold, so that writing the package again keeps them.
 */
function readLifeEvents(quads, service) {
  const lifeEvents = objects(quads, service, 'cv:isGroupedBy').map((o) => o.value);
  const otherLifeEvents = {};
  for (const iri of lifeEvents.filter((iri) => !lifeEventByIri(iri))) {
    const s = n(iri);
    const identifier = value(quads, s, 'dct:identifier');
    if (identifier)
      otherLifeEvents[iri] = {
        identifier,
        title: langText(quads, s, 'dct:title'),
        broader: value(quads, s, 'skos:broader') ?? null,
      };
  }
  return { lifeEvents, otherLifeEvents };
}

function readCatalog(files) {
  const { quads } = graph(files, 'catalog.ttl');
  const catalog = quads.find(
    (q) => q.predicate.equals(rdf.type) && q.object.equals(n('cprmv:ServiceCatalog'))
  );
  if (!catalog) throw new PackageError('catalog.ttl holds no cprmv:ServiceCatalog.');
  const s = catalog.subject;
  return {
    validFrom: value(quads, s, 'cprmv:validFrom'),
    publishedOn: value(quads, s, 'cprmv:publishedOn'),
    index: Number(/_(\d+)$/.exec(value(quads, s, 'cprmv:id'))?.[1] ?? 1),
  };
}

/**
 * A draft from the package's files, as packageFiles() gives them ({ path, kind, content }; an
 * image's content is base64). Throws a PackageError when the package cannot be read.
 */
export function readPackage(files) {
  const { quads } = graph(files, 'service-description.ttl');
  const service = quads
    .filter((q) => q.predicate.equals(rdf.type) && q.object.equals(n('cpsv:PublicService')))
    .map((q) => q.subject)
    .find((s) => objects(quads, s, 'dct:type').length === 0);
  if (!service) throw new PackageError('service-description.ttl holds no cpsv:PublicService.');

  const authority = value(quads, service, 'cv:hasCompetentAuthority');
  const { processes, rulesets } = readProcesses(quads, service);
  const produced = [...new Set(rulesets.filter((r) => r.role === 'produces').map((r) => r.id))];
  const draft = serviceDescription({
    organisation: authority ? readOrganisation(files, authority, service) : null,
    slug: slugFromServiceIri(service.value),
    identifier: value(quads, service, 'dct:identifier'),
    title: langText(quads, service, 'dct:title'),
    description: langText(quads, service, 'dct:description'),
    themes: objects(quads, service, 'cv:thematicArea').map((o) => local(o.value, NS.top)),
    ...readLifeEvents(quads, service),
    keywords: objects(quads, service, 'dcat:keyword').map((o) => ({
      value: o.value,
      lang: o.language || undefined,
    })),
    rulesets,
    processes,
    variants: readVariants(files, produced),
    logo: authority ? readLogo(files, authority) : null,
    catalog: { ...readCatalog(files), descriptionIndex: readDescriptionIndex(quads, service) },
    requiresDescriptions: readPinnedDescriptions(quads, service),
  });
  draft.registry = readPackaged(files, produced, authority ?? null);
  // dct:requires that no attached ruleset derives were added by hand. A ruleset the CPRMV API
  // describes only after Open may derive one of them later: it then shows as derived.
  const derived = new Set(derivedRequires(draft));
  draft.requires = objects(quads, service, 'dct:requires')
    .map((o) => o.value)
    .filter((iri) => !derived.has(iri));
  return draft;
}

const BINARY = /\.(png|svg|jpe?g|webp|gif)$/;

/** Base64 of bytes, in chunks: one spread of a large image would overflow the call stack. */
function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The files of a service-model.zip, as readPackage takes them. */
export function unzipPackage(bytes) {
  let entries;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new PackageError('This is not a zip file.');
  }
  const prefix = `${PACKAGE_FOLDER}/`;
  return Object.entries(entries)
    .filter(([path]) => path.startsWith(prefix) && !path.endsWith('/'))
    .map(([path, data]) => {
      const inner = path.slice(prefix.length);
      if (BINARY.test(inner)) return { path: inner, kind: 'image', content: toBase64(data) };
      const content = new TextDecoder().decode(data);
      // A ruleset's original (rulesets/{id}.dmn and the like) is kept as it is, not read as RDF.
      return { path: inner, kind: inner.endsWith('.ttl') ? 'turtle' : 'raw', content };
    });
}
