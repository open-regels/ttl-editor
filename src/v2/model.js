// The v2 editor's draft: a small plain-object model of one service description
// (PLAN.md, 6.2), and what is derived from it. Phase 2 types it and puts an RDF
// store behind it; the shape stays.

import { ORGANISATIONS, rulesetById } from './fixtures/registry';
import { LANGUAGES, PROCESSES } from './vocab';

const UPL = 'https://identifier.overheid.nl/tooi/id/upl/';

/** The draft the prototype opens with: the example of PLAN.md, section 6.2. */
export function exampleDraft() {
  return {
    organisation: structuredClone(ORGANISATIONS[0]),
    slug: 'thuisbatterij',
    identifier: 'flevoland-thuisbatterij',
    title: { nl: 'Subsidie thuisbatterij', en: 'Home battery subsidy' },
    description: {
      nl: 'Subsidie voor de aanschaf van een thuisbatterij bij zonnepanelen.',
      en: 'Subsidy towards a home battery for households with solar panels.',
    },
    themes: ['c_124eaf3a', 'c_d363776f'],
    keywords: [
      { value: 'thuisbatterij', lang: 'nl' },
      { value: 'zonnepanelen', lang: 'nl' },
      { value: 'energieopslag', lang: 'nl' },
      { value: 'home battery', lang: 'en' },
    ],
    // Each attached ruleset: the process it belongs to, and whether that process
    // produces it (owns it) or follows it.
    rulesets: [
      { id: 'DMN1.3_PLACEHOLDER_2026-03-01_1', process: 'contractManagement', role: 'produces' },
      {
        id: 'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1',
        process: 'contractManagement',
        role: 'produces',
      },
      {
        id: 'EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1',
        process: 'contractManagement',
        role: 'produces',
      },
      { id: 'CVDR750157_1', process: 'contractManagement', role: 'follows' },
      { id: 'DMN1.3_PLACEHOLDER_2026-03-01_1', process: 'execution', role: 'follows' },
      {
        id: 'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1',
        process: 'execution',
        role: 'follows',
      },
      {
        id: 'EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1',
        process: 'execution',
        role: 'follows',
      },
    ],
    processes: {
      contractManagement: {
        description:
          'Vaststellen en onderhouden van de regels van de subsidie: de regeling, het beslismodel en de uitleg.',
        outputs: [],
        channels: [],
      },
      execution: {
        description: 'Behandelen van aanvragen en afgeven van de subsidiebeschikking.',
        outputs: [
          {
            id: 'beschikking',
            title: 'Subsidiebeschikking thuisbatterij',
            conformsTo: 'DMN1.3_PLACEHOLDER_2026-03-01_1',
          },
        ],
        channels: [
          {
            id: 'web',
            type: 'web',
            description: 'Aanvragen via het subsidieloket van de provincie.',
            ownedByOrganisation: true,
          },
          {
            id: 'pra',
            type: 'pra',
            description:
              'Persoonlijke Regelingen Assistent: check en uitleg op het eigen apparaat.',
          },
        ],
      },
      support: {
        description: "Vragen, incidenten, wijzigingen en risico's rond de subsidie.",
        outputs: [],
        channels: [
          {
            id: 'telefoon',
            type: 'phone',
            description: 'Provinciaal informatiepunt, telefonisch.',
            phone: '0320-265265',
            openingHours: 'ma–vr 09:00–17:00',
          },
        ],
      },
    },
    // Local variants of rulesets produced by other services (principle 5): { id, lineage, basedOn }.
    variants: [],
    // Rulesets fetched from the CPRMV API, by id (types.js, ServiceDescription).
    registry: {},
    // The organisation's logo, which ROO does not provide (PLAN.md, 4.1):
    // { source, retrievedAt, type, data (base64) }, or null.
    logo: null,
    // Services this one requires that no ruleset links it to (dct:requires, by hand); the
    // rest is derived (principle 5, derivedRequires).
    requires: [],
    // The versions of the required services' descriptions they are pinned to, by service.
    requiresDescriptions: {},
    // The catalog version a publish would create, and the version of this service's description
    // in it (written by the publish step, which counts the versions in the repository).
    catalog: { validFrom: '2026-03-01', publishedOn: '2026-02-16', index: 1, descriptionIndex: 1 },
  };
}

// ---------------------------------------------------------------------------- IRIs
// The IRI pattern is open decision D1; it lives here and nowhere else.

/** The competent authority as the draft holds it (types.js, Organisation), or null. */
export function organisationOf(draft) {
  return draft.organisation ?? null;
}

/** Its TOOI IRI, the identifier the description refers to; null without one. */
export const organisationIri = (draft) => draft.organisation?.iri ?? null;

export function serviceIri(draft) {
  const org = organisationOf(draft);
  if (!org || !draft.slug) return null;
  return `${UPL}${org.type}/${org.slug}/${draft.slug}/`;
}

/** The short name in a service IRI of this pattern: its last path segment. */
export const slugFromServiceIri = (iri) => /\/([^/]+)\/$/.exec(iri)?.[1] ?? '';

/** The organisation's part of a service IRI of this pattern: the segment before the short name. */
export const organisationSlugFromServiceIri = (iri) => /\/([^/]+)\/[^/]+\/$/.exec(iri)?.[1] ?? '';

/** Null while there is no service IRI (no organisation or short name yet). */
export function processIri(draft, processKey) {
  const service = serviceIri(draft);
  const process = PROCESSES.find((p) => p.key === processKey);
  return service ? `${service}${process.slug}` : null;
}

export function channelIri(draft, processKey, channelId) {
  const process = processIri(draft, processKey);
  return process ? `${process}/kanaal/${channelId}` : null;
}

export function outputIri(draft, processKey, outputId) {
  const process = processIri(draft, processKey);
  return process ? `${process}/output/${outputId}` : null;
}

/** The catalog: id format SC_{organisation code}_{date}_{index}, and the service it is the output of (D11). */
export function catalogId(draft) {
  const org = organisationOf(draft);
  return `SC_${org.code}_${draft.catalog.validFrom}_${draft.catalog.index}`;
}

/**
 * The version of this service's description that a publish creates: PS_{organisation code}_
 * {short name}_{date}_{index}, apart from the catalog's id, so that a republish of another
 * service of the same catalog is no new version of this one (PLAN.md, D11). The date is the
 * catalog version's; the index counts this service's versions on that date.
 */
export function descriptionVersionId(draft) {
  const org = organisationOf(draft);
  return `PS_${org.code}_${draft.slug}_${draft.catalog.validFrom}_${draft.catalog.descriptionIndex ?? 1}`;
}

export function catalogServiceIri(draft) {
  const org = organisationOf(draft);
  return `${UPL}${org.type}/${org.slug}/dienstencatalogus/`;
}

// ---------------------------------------------------------------------------- rulesets

/**
 * A local variant, as the registry would describe it once published: a ruleset of this
 * service, produced by its contract management, that cprmv:isBasedOn the original. It has the
 * original's method, so under CPRMV's definition of isBasedOn it contains all the original's
 * rules implicitly (`implicitFrom`) and copies none.
 */
function variantRuleset(draft, variant) {
  const original = registryRuleset(draft, variant.basedOn);
  // Not described yet: Open asks the CPRMV API for the original after reading the package.
  if (!original) return undefined;
  return {
    ...original,
    id: variant.id,
    lineage: variant.lineage,
    title: `${original.title} (local variant)`,
    validFrom: draft.catalog.validFrom,
    status: 'draft',
    owner: organisationIri(draft),
    ownerName: undefined,
    outputOf: serviceIri(draft),
    isBasedOn: [original.id],
    rules: [],
    implicitFrom: original.id,
    variant: true,
  };
}

/** A registry ruleset by id: as the CPRMV API gave it to this draft, or a fixture. */
export const registryRuleset = (draft, id) => draft.registry?.[id] ?? rulesetById(id);

/** A ruleset by id: one of the draft's local variants, or one from the registry. */
export function resolveRuleset(draft, id) {
  const variant = draft.variants.find((v) => v.id === id);
  return variant ? variantRuleset(draft, variant) : registryRuleset(draft, id);
}

/** Ids the draft refers to that it knows nothing of: Open fetches them from the CPRMV API. */
export function unknownRulesetIds(draft) {
  const ids = [...draft.rulesets.map((a) => a.id), ...draft.variants.map((v) => v.basedOn)].filter(
    (id) => !draft.variants.some((v) => v.id === id)
  );
  return [...new Set(ids)].filter((id) => !registryRuleset(draft, id));
}

/** Keep what the CPRMV API said of a ruleset in the draft (mutates it); fixtures are known already. */
export function rememberRuleset(draft, r) {
  const fixture = rulesetById(r.id);
  if (fixture && fixture.source !== 'cprmv') return;
  draft.registry = { ...draft.registry, [r.id]: r };
}

/**
 * Move every use of a ruleset to a newer version of its lineage (mutates the draft): its
 * attachments, the outputs that conform to it, and the local variants based on it. Moving is a
 * change to the service description, so a new catalog version (PLAN.md, 4.2). Rulesets that are
 * based on the old version keep saying so: they are the registry's.
 */
export function moveToVersion(draft, oldId, newer) {
  rememberRuleset(draft, newer);
  if (newer.fromPackage && newer.outputOf) pinDescription(draft, newer.outputOf, newer.fromPackage);
  const seen = new Set();
  draft.rulesets = draft.rulesets
    .map((a) => (a.id === oldId ? { ...a, id: newer.id } : a))
    .filter((a) => {
      const key = `${a.id} ${a.process} ${a.role}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  for (const process of Object.values(draft.processes))
    for (const output of process.outputs)
      if (output.conformsTo === oldId) output.conformsTo = newer.id;
  for (const v of draft.variants) if (v.basedOn === oldId) v.basedOn = newer.id;
}

/**
 * Owned by another organisation, or produced by another service: it is followed as it is, or
 * through a local variant.
 * What this service produces is its own, whatever its IRI says (it changes with the short
 * name); until the service has an IRI, only the owner can tell.
 */
export function isForeign(draft, r) {
  if (r.variant || draft.rulesets.some((a) => a.id === r.id && a.role === 'produces')) return false;
  const own = serviceIri(draft);
  // The output of this very service is its own, whatever name the API gives its owner: a service
  // has one competent authority, and the API's owner is only a label ("Provincie Flevoland (oid)").
  if (own && r.outputOf === own) return false;
  if (r.owner !== organisationIri(draft)) return true;
  return Boolean(own && r.outputOf && r.outputOf !== own);
}

/** The id an attachment of this registry ruleset ends up with: its variant's, if it has one. */
export const attachedIdFor = (draft, id) => draft.variants.find((v) => v.basedOn === id)?.id ?? id;

function addAttachment(draft, id, process, role) {
  if (!draft.rulesets.some((a) => a.id === id && a.process === process && a.role === role))
    draft.rulesets.push({ id, process, role });
}

/**
 * Whether attaching a ruleset of another service makes a local variant unless the author says
 * otherwise: not for one at the natural echelon, such as a law or a regulation, which is
 * followed as it is published (principle 5).
 */
export const variantByDefault = (r) => r.echelon !== 'Natural';

/**
 * Attach a registry ruleset to a process (mutates the draft) and return the id attached. A
 * ruleset of another service is attached as a local variant when `asVariant` is true: contract
 * management produces it, even if it stays unaltered, and the chosen process follows it. Else
 * it is followed as it is, never produced (principle 5). Needs an organisation.
 */
export function attachRuleset(draft, id, process, role, { asVariant = true } = {}) {
  const r = registryRuleset(draft, id);
  // Taken from another service's package (workflow B): this description is written against it.
  if (r.fromPackage && r.outputOf) pinDescription(draft, r.outputOf, r.fromPackage);
  const foreign = isForeign(draft, r);
  if (!foreign || !asVariant) {
    addAttachment(draft, id, process, foreign ? 'follows' : role);
    return id;
  }
  let variant = draft.variants.find((v) => v.basedOn === id);
  if (!variant) {
    const lineage = `${r.lineage}_${organisationOf(draft).code}`;
    variant = { id: `${lineage}_${draft.catalog.validFrom}_1`, lineage, basedOn: id };
    draft.variants.push(variant);
  }
  addAttachment(draft, variant.id, 'contractManagement', 'produces');
  if (process !== 'contractManagement') addAttachment(draft, variant.id, process, 'follows');
  return variant.id;
}

/**
 * Remove one attachment (mutates the draft). Removing what contract management produces of a
 * local variant removes the variant, and so every process that follows it.
 */
export function detachRuleset(draft, { id, process, role }) {
  const variant = draft.variants.some((v) => v.id === id);
  const all = variant && process === 'contractManagement' && role === 'produces';
  draft.rulesets = draft.rulesets.filter(
    (a) => a.id !== id || (!all && !(a.process === process && a.role === role))
  );
  if (!draft.rulesets.some((a) => a.id === id))
    draft.variants = draft.variants.filter((v) => v.id !== id);
}

// ---------------------------------------------------------------------------- derived

/** Attached rulesets of one process and role, in the order they were attached. */
export const rulesetsOf = (draft, processKey, role) =>
  draft.rulesets.filter((r) => r.process === processKey && (!role || r.role === role));

/** Unique ruleset ids attached anywhere, in order. */
export const attachedRulesetIds = (draft) => [...new Set(draft.rulesets.map((r) => r.id))];

/** The service's languages: those of its attached rulesets (principle: language lives on rulesets). */
export function derivedLanguages(draft) {
  const found = new Set(
    attachedRulesetIds(draft)
      .map((id) => resolveRuleset(draft, id).language)
      .filter(Boolean)
  );
  return Object.keys(LANGUAGES).filter((l) => found.has(l));
}

/** cv:hasLegalResource: the legal sources behind the attached rulesets. */
export function derivedLegalResources(draft) {
  return [
    ...new Set(
      attachedRulesetIds(draft)
        .map((id) => resolveRuleset(draft, id).legalResource)
        .filter(Boolean)
    ),
  ];
}

/**
 * The derived dct:requires with their cause: each service that produced a ruleset this service
 * uses or directly depends on (principle 5), such as the service behind the original of a local
 * variant, with those rulesets. [{ service, rulesets }]
 */
export function derivedRequirements(draft) {
  const own = serviceIri(draft);
  const causes = new Map();
  // A ruleset not described yet (Open asks the CPRMV API for it afterwards) derives nothing yet.
  for (const id of attachedRulesetIds(draft))
    for (const used of [id, ...(resolveRuleset(draft, id)?.isBasedOn ?? [])]) {
      const service = resolveRuleset(draft, used)?.outputOf;
      if (!service || service === own) continue;
      if (!causes.has(service)) causes.set(service, new Set());
      causes.get(service).add(used);
    }
  return [...causes].map(([service, rulesets]) => ({ service, rulesets: [...rulesets] }));
}

/** dct:requires, derived: the services of derivedRequirements. */
export const derivedRequires = (draft) => derivedRequirements(draft).map((r) => r.service);

/**
 * The services required by hand: those of draft.requires no ruleset already links this one to
 * (a derived one is shown as derived), and never the service itself.
 */
export function addedRequires(draft) {
  const derived = new Set(derivedRequires(draft));
  return (draft.requires ?? []).filter((s) => !derived.has(s) && s !== serviceIri(draft));
}

/** Every dct:requires the description states: the derived ones, then those added by hand. */
export const allRequires = (draft) => [...derivedRequires(draft), ...addedRequires(draft)];

/**
 * The description versions the requirements are pinned to (PLAN.md, 6.4): { service, id } for
 * each required service with a pin. A pin of a service no longer required is left out.
 */
export const pinnedDescriptions = (draft) =>
  allRequires(draft)
    .filter((service) => draft.requiresDescriptions?.[service])
    .map((service) => ({ service, id: draft.requiresDescriptions[service] }));

/** Pin a required service to a version of its description (mutates the draft). */
export function pinDescription(draft, service, id) {
  draft.requiresDescriptions = { ...draft.requiresDescriptions, [service]: id };
}

// ---------------------------------------------------------------------------- the package

/** The rulesets this service produces, local variants included: they go in the package. */
export const ownRulesetIds = (draft) => [
  ...new Set(draft.rulesets.filter((a) => a.role === 'produces').map((a) => a.id)),
];

/**
 * Rulesets the package refers to but does not own: those its processes follow without
 * producing them, and those its own rulesets are based on. Listed in the manifest by IRI.
 */
export function referencedRulesetIds(draft) {
  const own = new Set(ownRulesetIds(draft));
  const ids = [
    ...attachedRulesetIds(draft),
    ...[...own].flatMap((id) => resolveRuleset(draft, id).isBasedOn),
  ];
  return [...new Set(ids)].filter((id) => !own.has(id));
}

/**
 * Every id reachable from `start` through `basedOn(id)`, start included, each once. The
 * visited set makes a circular isBasedOn between services end the walk instead of looping.
 */
export function closure(start, basedOn) {
  const seen = new Set();
  const queue = [...start];
  while (queue.length) {
    const id = queue.shift();
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...basedOn(id));
  }
  return [...seen];
}

/** The rulesets of other services to bundle: 'none' (the default), 'direct' or 'all'. */
export function includedExternalIds(draft, include) {
  if (include === 'none') return [];
  const referenced = referencedRulesetIds(draft);
  if (include === 'direct') return referenced;
  const own = new Set(ownRulesetIds(draft));
  return closure(referenced, (id) => resolveRuleset(draft, id).isBasedOn).filter(
    (id) => !own.has(id)
  );
}

const LOGO_EXTENSIONS = {
  'image/png': 'png',
  'image/svg+xml': 'svg',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/** Image types a logo may have; anything else is refused. */
export const LOGO_TYPES = Object.keys(LOGO_EXTENSIONS);

export const logoFileName = (logo) => `logo.${LOGO_EXTENSIONS[logo.type]}`;

/** A process title is the service's Dutch title and the process name. */
export const processTitle = (draft, processKey) =>
  `${draft.title.nl}: ${PROCESSES.find((p) => p.key === processKey).labelNl}`;
