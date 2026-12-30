// The v2 editor's model, typed (PLAN.md, phase 2): a ServiceDescription with its Processes,
// RulesetRefs, Channels and Outputs. Plain objects, so React state and tests stay simple;
// these constructors give every value one canonical shape, which is what the round trip
// (serialize.js out, read.js in) is checked against.

import { PROCESSES } from './vocab';

/**
 * @typedef {{ nl: string, en: string, [lang: string]: string }} LangText
 *   Text per language; Dutch and English are always present, possibly empty.
 * @typedef {{ value: string, lang?: string }} Keyword
 * @typedef {'produces' | 'follows'} Role
 * @typedef {{ id: string, process: string, role: Role }} RulesetRef
 *   A ruleset attached to a USM process, which produces (owns) or follows it.
 * @typedef {{ id: string, title?: string, conformsTo?: string }} Output
 *   A cv:Output of a process; conformsTo is the id of its template ruleset.
 * @typedef {{
 *   id: string, type: string, description?: string, ownedByOrganisation?: true,
 *   openingHours?: string, url?: string, phone?: string, email?: string, address?: string,
 *   accessType?: 'open' | 'iam',
 * }} Channel
 *   A cv:Channel; type is a key of vocab.js CHANNEL_TYPES. url, phone, email, address and
 *   openingHours go on its cv:ContactPoint (decision D5); accessType is an API's.
 * @typedef {{ description: string, outputs: Output[], channels: Channel[] }} Process
 * @typedef {{ id: string, lineage: string, basedOn: string }} Variant
 *   A local variant of another service's ruleset (principle 5).
 * @typedef {{ source: string, retrievedAt: string, type: string, data: string }} Logo
 *   The organisation's logo: where and when it was downloaded, its image type, base64 data.
 * @typedef {{
 *   validFrom: string, publishedOn: string, index: number, descriptionIndex?: number,
 * }} CatalogVersion
 *   The catalog version a publish creates; descriptionIndex numbers this service's description
 *   version on that date (model.js, descriptionVersionId).
 * @typedef {{
 *   iri: string, code: string, name: string, type: string, slug: string,
 *   homepage: string | null, spatial: string[],
 * }} Organisation
 *   The competent authority as ROO describes it, read-only (organisations.js): its TOOI IRI,
 *   its organisation code and kind (both from the IRI), its name, its part of the service IRI
 *   (open decision D1), its website, and its jurisdiction (dct:spatial).
 * @typedef {{
 *   organisation: Organisation | null, slug: string, identifier: string,
 *   title: LangText, description: LangText, themes: string[], lifeEvents: string[],
 *   otherLifeEvents: Record<string, { identifier: string, title: LangText }>, keywords: Keyword[],
 *   rulesets: RulesetRef[], processes: Record<string, Process>, variants: Variant[],
 *   registry: Record<string, object>, logo: Logo | null, requires: string[],
 *   requiresDescriptions: Record<string, string>, catalog: CatalogVersion,
 * }} ServiceDescription
 *   `lifeEvents` are the IRIs of the life events the service is grouped by (lifeEvents.js);
 *   `otherLifeEvents` describes those a package names that the editor's list does not hold.
 *   `registry` holds the rulesets fetched from the CPRMV API that the draft refers to, by id
 *   (cprmv.js): what the API said of them, so the editor need not ask again. It is not part of
 *   the package; Open asks the API again for what it refers to. `requires` holds the services
 *   required by hand (dct:requires that no ruleset derives, model.js, addedRequires).
 *   `requiresDescriptions` pins a required service, by IRI, to a version of its description
 *   (PS_…, cprmvp:requiresDescription), the version in the service model repository.
 */

const text = (value) => (value ?? '').trim();

/** Keeps only the optional fields that hold something. */
const optional = (fields) =>
  Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined && v !== ''));

/** @returns {LangText} */
export function langText(value = {}) {
  const out = { nl: text(value.nl), en: text(value.en) };
  for (const [lang, v] of Object.entries(value)) if (text(v)) out[lang] = text(v);
  return out;
}

/** @returns {RulesetRef} */
export const rulesetRef = ({ id, process, role }) => ({ id, process, role });

/** @returns {Output} */
export const output = ({ id, title, conformsTo }) =>
  optional({ id, title: text(title), conformsTo: conformsTo || undefined });

const CHANNEL_DETAILS = [
  'description',
  'openingHours',
  'url',
  'phone',
  'email',
  'address',
  'accessType',
];

/** @returns {Channel} */
export function channel(value) {
  const details = Object.fromEntries(CHANNEL_DETAILS.map((f) => [f, text(value[f])]));
  return optional({
    id: value.id,
    type: value.type,
    ...details,
    ownedByOrganisation: value.ownedByOrganisation ? true : undefined,
  });
}

/** @returns {Process} */
export const processState = (value = {}) => ({
  description: text(value.description),
  outputs: (value.outputs ?? []).map(output),
  channels: (value.channels ?? []).map(channel),
});

/** @returns {Variant} */
export const variant = ({ id, lineage, basedOn }) => ({ id, lineage, basedOn });

const PROCESS_ORDER = PROCESSES.map((p) => p.key);
const ROLE_ORDER = ['produces', 'follows'];

/**
 * Attachments in the order the files list them: by process, what it produces before what it
 * follows, and otherwise as attached. A stable sort, so nothing else moves.
 */
export const canonicalRulesets = (refs) =>
  refs
    .map(rulesetRef)
    .map((ref, i) => ({ ref, i }))
    .sort(
      (a, b) =>
        PROCESS_ORDER.indexOf(a.ref.process) - PROCESS_ORDER.indexOf(b.ref.process) ||
        ROLE_ORDER.indexOf(a.ref.role) - ROLE_ORDER.indexOf(b.ref.role) ||
        a.i - b.i
    )
    .map(({ ref }) => ref);

/** @returns {Organisation} */
export const organisation = (value) => ({
  iri: value.iri,
  code: value.code,
  name: text(value.name),
  type: value.type,
  slug: value.slug,
  homepage: value.homepage || null,
  spatial: [...(value.spatial ?? [])],
});

/** A draft in its canonical shape: the one read.js gives back. @returns {ServiceDescription} */
export function serviceDescription(value) {
  return {
    organisation: value.organisation ? organisation(value.organisation) : null,
    slug: text(value.slug),
    identifier: text(value.identifier),
    title: langText(value.title),
    description: langText(value.description),
    themes: [...(value.themes ?? [])],
    lifeEvents: [...new Set(value.lifeEvents ?? [])],
    otherLifeEvents: structuredClone(value.otherLifeEvents ?? {}),
    keywords: (value.keywords ?? []).map((k) => optional({ value: text(k.value), lang: k.lang })),
    rulesets: canonicalRulesets(value.rulesets ?? []),
    processes: Object.fromEntries(
      PROCESSES.map((p) => [p.key, processState(value.processes?.[p.key])])
    ),
    variants: (value.variants ?? []).map(variant),
    registry: structuredClone(value.registry ?? {}),
    logo: value.logo ? { ...value.logo } : null,
    requires: [...new Set((value.requires ?? []).map(text).filter(Boolean))],
    requiresDescriptions: { ...(value.requiresDescriptions ?? {}) },
    catalog: { ...value.catalog },
  };
}
