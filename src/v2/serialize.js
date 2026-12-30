// Writes a v2 draft as RDF: the service description, the catalog version a publish would
// create (PLAN.md, 6.2), and the other files of the service model package (6.3). Each part
// is built as quads (rdf.js, on N3.js) and written as Turtle from those; read.js reads the
// same files back into a draft.
//
// The output for the tests' exampleDraft() (fixtures/example.js) is kept in
// examples/v2/service-description.generated.ttl,
// and examples/v2/validate.sh checks it is the same graph as the hand-written example.

import { lifeEventByIri } from './lifeEvents';
import { methodOf, rulesetIri } from './methods';
import {
  allRequires,
  catalogId,
  catalogServiceIri,
  channelIri,
  derivedLanguages,
  derivedLegalResources,
  descriptionVersionId,
  logoFileName,
  organisationIri,
  organisationOf,
  outputIri,
  pinnedDescriptions,
  processIri,
  processTitle,
  resolveRuleset,
  rulesetsOf,
  serviceIri,
} from './model';
import { lit, n, rdf, Triples, typed, writeTurtle } from './rdf';
import { accessTypeByKey, channelTypeByKey, LANGUAGES, PROCESSES } from './vocab';

const SERVICE_PREFIXES = [
  'cprmv',
  'cprmvmethods',
  'cprmvp',
  'cpsv',
  'cv',
  'dct',
  'dcat',
  'skos',
  'time',
  'xsd',
  'top',
  'lang',
  'chan',
  'locn',
  'foaf',
];

/** Language-tagged literals for every non-empty language of a { nl, en } value. */
const langStrings = (value) =>
  Object.entries(value)
    .filter(([, text]) => text && text.trim())
    .map(([lang, text]) => lit(text.trim(), lang));

const rulesetNode = (id) => n(rulesetIri(id));

/** A service description version (PS_…) has its id under the same base as a ruleset. */
export const descriptionNode = (id) => n(rulesetIri(id));

// ---------------------------------------------------------------------------- quads

/**
 * The catalog version (a cprmv:ServiceCatalog). With the organisation's other services it is the
 * whole version, as Publish writes it to the register; without them it is this service's view of
 * it, as the package holds it, like the CPRMV API's rule path {catalog id},{service id} (D11).
 *
 * `invalidations` are the description versions it states are invalidated (D6,
 * open-regels/cprmv#118), { [version id]: { at, reason } }: a later version carries them on.
 * `own` is this service's description version in it, by default the draft's; null leaves the
 * service out, as an invalidation of its last valid version does.
 */
export function catalogQuads(
  draft,
  otherServices = [],
  descriptions = {},
  { invalidations = {}, own: ownVersion = descriptionVersionId(draft) } = {}
) {
  const t = new Triples();
  const id = catalogId(draft);
  const s = n(`https://cprmv.open-regels.nl/rules/${id}`);
  t.add(s, rdf.type, n('cprmv:ServiceCatalog'))
    .add(s, n('cprmv:id'), lit(id))
    .add(s, n('cprmv:hasMethod'), n('cprmvmethods:git-service-repository'))
    .add(s, n('cprmv:isOutputOf'), n(catalogServiceIri(draft)))
    .add(s, n('cprmv:validFrom'), typed(draft.catalog.validFrom, 'xsd:date'))
    .add(s, n('cprmv:publishedOn'), typed(draft.catalog.publishedOn, 'xsd:date'));
  // This service once, where the previous version had it (a change), or last (a new service).
  const own = serviceIri(draft);
  const others = otherServices.filter((iri) => iri !== own);
  const parts = !ownVersion
    ? others
    : otherServices.includes(own)
      ? otherServices
      : [...otherServices, own];
  t.add(s, n('cprmv:hasPart'), t.list(parts.map(n)));
  // Which version of each service's description this catalog version holds (PLAN.md, D11): this
  // service's new one, and the others' unchanged ones, where the previous version names them.
  const versions = { ...descriptions, [own]: ownVersion };
  const described = parts.filter((iri) => versions[iri]);
  t.add(
    s,
    n('cprmvp:hasServiceDescription'),
    described.map((iri) => descriptionNode(versions[iri]))
  );
  for (const iri of described) t.add(descriptionNode(versions[iri]), n('cprmvp:describes'), n(iri));
  for (const [id, { at, reason }] of Object.entries(invalidations))
    t.add(descriptionNode(id), n('prov:invalidatedAtTime'), typed(at, 'xsd:dateTime')).add(
      descriptionNode(id),
      n('dct:description'),
      reason ? lit(reason, 'en') : null
    );
  return t.quads;
}

/** This version of the service's description: its own id, apart from the catalog's (D11). */
export function descriptionQuads(draft) {
  const t = new Triples();
  const id = descriptionVersionId(draft);
  const s = descriptionNode(id);
  // Not cprmv:id or cprmv:validFrom: their domain would make it a cprmv:RuleSet. It is valid
  // from the date of the catalog version that holds it.
  t.add(s, rdf.type, n('cprmvp:ServiceDescription'))
    .add(s, n('dct:identifier'), lit(id))
    .add(s, n('cprmvp:describes'), n(serviceIri(draft)))
    .add(s, n('dct:issued'), typed(draft.catalog.publishedOn, 'xsd:date'));
  return t.quads;
}

/**
 * The versions of the required services' descriptions this description is pinned to: a
 * version node of each, as the publish step of that service wrote it, naming the service.
 */
export function pinnedDescriptionQuads(draft) {
  const t = new Triples();
  for (const { service, id } of pinnedDescriptions(draft))
    t.add(descriptionNode(id), rdf.type, n('cprmvp:ServiceDescription'))
      .add(descriptionNode(id), n('dct:identifier'), lit(id))
      .add(descriptionNode(id), n('cprmvp:describes'), n(service));
  return t.quads;
}

/** The service itself: the part the editor edits. */
export function serviceQuads(draft) {
  const t = new Triples();
  const s = n(serviceIri(draft));
  t.add(s, rdf.type, n('cpsv:PublicService'))
    .add(s, n('dct:identifier'), draft.identifier ? lit(draft.identifier) : null)
    .add(s, n('dct:title'), langStrings(draft.title))
    .add(s, n('dct:description'), langStrings(draft.description))
    .add(s, n('cv:hasCompetentAuthority'), n(organisationIri(draft)))
    .add(
      s,
      n('cv:thematicArea'),
      draft.themes.map((code) => n(`top:${code}`))
    )
    .add(
      s,
      n('cv:isGroupedBy'),
      draft.lifeEvents.map((iri) => n(iri))
    )
    .add(
      s,
      n('dcat:keyword'),
      draft.keywords.map((k) => lit(k.value, k.lang))
    )
    .add(
      s,
      n('dct:hasPart'),
      PROCESSES.map((p) => n(processIri(draft, p.key)))
    )
    // derived from the attached rulesets, never typed in:
    .add(s, n('cv:hasLegalResource'), derivedLegalResources(draft).map(n))
    .add(s, n('dct:requires'), allRequires(draft).map(n))
    // the version of each required service's description, where it is pinned (PLAN.md, 6.4)
    .add(
      s,
      n('cprmvp:requiresDescription'),
      pinnedDescriptions(draft).map(({ id }) => descriptionNode(id))
    )
    .add(
      s,
      n('dct:language'),
      derivedLanguages(draft).map((l) => n(`lang:${LANGUAGES[l].code}`))
    );
  return t.quads;
}

/**
 * The life events the service is grouped by, as CPSV-AP describes an Event: its identifier
 * and its titles, from the editor's list (lifeEvents.js), or as the package described one the
 * list does not hold. A Dutch one names the EU life event it falls under (skos:broader).
 */
export function lifeEventQuads(draft) {
  const t = new Triples();
  for (const iri of draft.lifeEvents) {
    const e = lifeEventByIri(iri) ?? draft.otherLifeEvents?.[iri];
    if (!e) continue;
    const s = n(iri);
    t.add(s, rdf.type, n('cv:LifeEvent'))
      .add(s, n('dct:identifier'), lit(e.identifier))
      .add(s, n('dct:title'), langStrings(e.title))
      .add(s, n('skos:broader'), e.broader ? n(e.broader) : null);
  }
  return t.quads;
}

/** One USM process as a sub-service, with its outputs (channels: channelQuads). */
export function processQuads(draft, process) {
  const t = new Triples();
  const state = draft.processes[process.key];
  const s = n(processIri(draft, process.key));
  const ids = (role) => rulesetsOf(draft, process.key, role).map((r) => rulesetNode(r.id));
  t.add(s, rdf.type, n('cpsv:PublicService'))
    .add(s, n('dct:type'), n(`cprmvp:${process.concept}`))
    .add(
      s,
      n('dct:identifier'),
      draft.identifier ? lit(`${draft.identifier}-${process.slug}`) : null
    )
    .add(s, n('dct:title'), lit(processTitle(draft, process.key), 'nl'))
    .add(s, n('dct:description'), state.description ? lit(state.description, 'nl') : null)
    .add(s, n('cv:hasCompetentAuthority'), n(organisationIri(draft)))
    .add(s, n('cpsv:produces'), [
      ...ids('produces'),
      ...state.outputs.map((o) => n(outputIri(draft, process.key, o.id))),
    ])
    .add(s, n('cprmvp:follows'), ids('follows'))
    .add(
      s,
      n('cv:hasChannel'),
      state.channels.map((c) => n(channelIri(draft, process.key, c.id)))
    )
    // the channels' contact points, where CPSV-AP readers (the PRA) look for them
    .add(
      s,
      n('cv:contactPoint'),
      state.channels
        .filter(hasContactPoint)
        .map((c) => n(contactPointIri(draft, process.key, c.id)))
    );
  for (const output of state.outputs) {
    const o = n(outputIri(draft, process.key, output.id));
    t.add(o, rdf.type, n('cv:Output'))
      .add(o, n('dct:identifier'), lit(output.id))
      .add(o, n('dct:title'), output.title ? lit(output.title, 'nl') : null)
      .add(o, n('dct:conformsTo'), output.conformsTo ? rulesetNode(output.conformsTo) : null);
  }
  return t.quads;
}

/** A web address the Turtle can hold as an IRI: http or https only, normalised. */
export function webAddress(text) {
  try {
    const url = new URL(text.trim());
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** The details that go on a channel's contact point (decision D5). */
const CONTACT_FIELDS = ['url', 'phone', 'email', 'address', 'openingHours'];
const hasContactPoint = (channel) =>
  CONTACT_FIELDS.some((f) => (f === 'url' ? webAddress(channel.url ?? '') : channel[f]?.trim()));
export const contactPointIri = (draft, processKey, channelId) =>
  `${channelIri(draft, processKey, channelId)}/contactpunt`;

/**
 * A channel, and its details as a cv:ContactPoint (decision D5): CPSV-AP 3.2.0 gives a channel
 * no URL, phone or address, and a contact point cv:contactPage, cv:telephone, cv:email and
 * cv:openingHours. An address is locn:address, as CPSV-AP has it on a service. The channel
 * points to its contact point with cprmvp:contactPoint; the process lists it with cv:contactPoint.
 */
export function channelQuads(draft, processKey, channel) {
  const t = new Triples();
  const s = n(channelIri(draft, processKey, channel.id));
  const type = channelTypeByKey(channel.type);
  const access = type.fields.includes('accessType') && accessTypeByKey(channel.accessType);
  t.add(s, rdf.type, n('cv:Channel'))
    .add(s, n('dct:identifier'), lit(channel.id))
    .add(s, n('dct:type'), n(`chan:${type.code}`))
    // CPSV-AP allows one dct:type, so which "Other" it is takes a property of its own (D15)
    .add(s, n('cprmvp:channelType'), type.concept ? n(`cprmvp:${type.concept}`) : null)
    .add(s, n('dct:description'), channel.description ? lit(channel.description, 'nl') : null)
    .add(s, n('cv:ownedBy'), channel.ownedByOrganisation ? n(organisationIri(draft)) : null)
    .add(s, n('cprmvp:accessType'), access ? n(`cprmvp:${access.concept}`) : null);
  if (!hasContactPoint(channel)) return t.quads;
  const cp = n(contactPointIri(draft, processKey, channel.id));
  const page = channel.url ? webAddress(channel.url) : null;
  t.add(s, n('cprmvp:contactPoint'), cp)
    .add(cp, rdf.type, n('cv:ContactPoint'))
    .add(cp, n('cv:contactPage'), page ? n(page) : null)
    .add(cp, n('cv:telephone'), channel.phone?.trim() ? lit(channel.phone.trim()) : null)
    .add(cp, n('cv:email'), channel.email?.trim() ? lit(channel.email.trim()) : null);
  if (page) t.add(n(page), rdf.type, n('foaf:Document'));
  if (channel.address?.trim())
    t.add(
      cp,
      n('locn:address'),
      t.blank([
        [rdf.type, n('locn:Address')],
        [n('locn:fullAddress'), lit(channel.address.trim(), 'nl')],
      ])
    );
  if (channel.openingHours?.trim())
    t.add(
      cp,
      n('cv:openingHours'),
      t.blank([
        [rdf.type, n('time:TemporalEntity')],
        [n('dct:description'), lit(channel.openingHours.trim(), 'nl')],
      ])
    );
  return t.quads;
}

/** The service description's sections: the service, then each process with its channels. */
function serviceSections(draft) {
  const sections = [
    {
      comment: '--- This version of the description (written by the publish step).',
      quads: descriptionQuads(draft),
    },
    { comment: '--- The service description: plain CPSV-AP.', quads: serviceQuads(draft) },
  ];
  const pinned = pinnedDescriptionQuads(draft);
  if (pinned.length)
    sections.push({
      comment: '--- The versions of the required services this description is pinned to.',
      quads: pinned,
    });
  const events = lifeEventQuads(draft);
  if (events.length)
    sections.push({ comment: '--- The life events the service is grouped by.', quads: events });
  for (const process of PROCESSES) {
    sections.push({ quads: processQuads(draft, process) });
    for (const channel of draft.processes[process.key].channels)
      sections.push({ quads: channelQuads(draft, process.key, channel) });
  }
  return sections;
}

// ---------------------------------------------------------------------------- Turtle

/** The catalog version as Turtle, without prefixes (the Publish dialog shows it). */
/** The prefixes of a catalog version: PROV-O and DCT only where it states invalidations. */
const catalogPrefixes = (options) =>
  Object.keys(options?.invalidations ?? {}).length
    ? ['cprmv', 'cprmvmethods', 'cprmvp', 'dct', 'prov', 'xsd']
    : ['cprmv', 'cprmvmethods', 'cprmvp', 'xsd'];

export const catalogTurtle = (draft, otherServices, descriptions, options) =>
  writeTurtle(
    [{ quads: catalogQuads(draft, otherServices, descriptions, options) }],
    catalogPrefixes(options)
  )
    .split('\n')
    .filter((line) => !line.startsWith('@prefix'))
    .join('\n')
    .replace(/^\n+/, '');

/** The whole file: prefixes, the catalog version, and the service description. Needs an organisation. */
export function generateTurtle(draft, { catalog = true } = {}) {
  const sections = [];
  if (catalog)
    sections.push({
      comment: '--- The service catalog version a publish creates (written by the publish step).',
      quads: catalogQuads(draft),
    });
  return writeTurtle([...sections, ...serviceSections(draft)], SERVICE_PREFIXES);
}

// ---------------------------------------------------------------------------- package files
// The other files of the service model package (PLAN.md, 6.3).

/**
 * catalog.ttl: the catalog version's own metadata, with this service as its one part. The whole
 * version lists all of the organisation's services and lives in the register; a package carries
 * only its own service, as a single rule comes wrapped in its ruleset (PLAN.md, 6.3).
 */
export const catalogFile = (draft) =>
  writeTurtle(
    [
      {
        comment:
          '--- One service of this catalog version: the version lists every service of the\n' +
          '    organisation, and the register holds it whole.',
        quads: catalogQuads(draft),
      },
    ],
    ['cprmv', 'cprmvmethods', 'cprmvp', 'xsd']
  );

/**
 * The whole catalog version, as Publish writes it to the repository: every service of the
 * organisation, in the previous version's order, with the description version of each.
 */
export const wholeCatalogFile = (draft, otherServices, descriptions, options) =>
  writeTurtle(
    [
      {
        comment: '--- A version of the service catalog: every service of the organisation.',
        quads: catalogQuads(draft, otherServices, descriptions, options),
      },
    ],
    catalogPrefixes(options)
  );

/** The service description on its own: service-description.ttl. */
export const serviceDescriptionFile = (draft) => generateTurtle(draft, { catalog: false });

/**
 * organisation.ttl: the competent authority as CPOV, from ROO and read-only, plus the logo
 * the user set. It belongs to the catalog version, not to the service (PLAN.md, 6.3).
 */
export function organisationQuads(draft) {
  const org = organisationOf(draft);
  const { logo } = draft;
  const t = new Triples();
  const s = n(org.iri);
  // The logo's IRI is relative to the package; where the package is served is open decision D13.
  const logoNode = logo ? n(logoFileName(logo)) : null;
  // CPOV's PublicOrganisation is an org:Organization; CPSV-AP checks the latter where a
  // channel is owned by the organisation (cv:ownedBy).
  t.add(s, rdf.type, [n('cv:PublicOrganisation'), n('org:Organization')])
    .add(s, n('skos:prefLabel'), lit(org.name, 'nl'))
    .add(s, n('foaf:homepage'), org.homepage ? n(org.homepage) : null)
    .add(s, n('dct:spatial'), org.spatial.map(n))
    // The one fact ROO does not hold.
    .add(s, n('foaf:logo'), logoNode);
  if (logo) {
    t.add(logoNode, n('prov:wasDerivedFrom'), n(logo.source)).add(
      logoNode,
      n('prov:generatedAtTime'),
      typed(logo.retrievedAt, 'xsd:dateTime')
    );
  }
  return t.quads;
}

export const organisationFile = (draft) =>
  writeTurtle(
    [
      {
        comment: '--- The competent authority as ROO describes it: read-only, never edited here.',
        quads: organisationQuads(draft),
      },
    ],
    ['cv', 'dct', 'org', 'skos', 'foaf', 'prov', 'xsd']
  );

/** A rule's IRI: the ruleset's, with the rule as a rule path (D11). */
// A rule's IRI is the CPRMV API's path to it (path delimiter ","); a real rule id such as
// "Artikel 5." holds a space, which an IRI cannot.
const ruleNode = (rulesetId, ruleId) => n(`${rulesetIri(rulesetId)},${encodeURIComponent(ruleId)}`);

/** A ruleset's CPRMV RDF, as /rules/{id}?format=turtle would return it. */
export function rulesetQuads(draft, id) {
  const r = resolveRuleset(draft, id);
  const t = new Triples();
  const s = rulesetNode(r.id);
  t.add(s, rdf.type, n('cprmv:RuleSet'))
    .add(s, n('cprmv:id'), lit(r.id))
    .add(s, n('dct:title'), lit(r.title, r.language))
    .add(s, n('cprmv:hasMethod'), n(methodOf(r).term))
    .add(s, n('cprmv:validFrom'), typed(r.validFrom, 'xsd:date'))
    .add(s, n('cprmv:isOutputOf'), r.outputOf ? n(r.outputOf) : null)
    .add(s, n('cprmv:isBasedOn'), r.isBasedOn.map(rulesetNode))
    // the Operaton deployment it was taken from (workflow C, PLAN.md 6.4)
    .add(s, n('dct:source'), r.deployment?.url ? n(r.deployment.url) : null);
  if (r.rules.length)
    t.add(s, n('cprmv:hasPart'), t.list(r.rules.map((rule) => ruleNode(r.id, rule.id))));
  for (const rule of r.rules) {
    const rn = ruleNode(r.id, rule.id);
    t.add(rn, rdf.type, n('cprmv:Rule'))
      .add(rn, n('cprmv:id'), lit(rule.id))
      .add(rn, n('cprmv:definition'), lit(rule.text))
      .add(
        rn,
        n('cprmv:isBasedOn'),
        (rule.basedOn ?? []).map((b) => ruleNode(b.ruleset, b.rule))
      );
  }
  // The method, described as the CPRMV API publishes it with a ruleset: its kinds and id.
  const method = methodOf(r);
  const m = n(method.term);
  t.add(m, rdf.type, n('cprmv:RuleMethod'))
    .add(
      m,
      n('cprmv:methodKind'),
      method.methodKinds.map((kind) => n(`cprmv:${kind}`))
    )
    .add(
      m,
      n('cprmv:id'),
      method.methodIds.map(([id, lang]) => lit(id, lang))
    );
  return t.quads;
}

/**
 * rulesets/{id}.ttl. Fixture content in the prototype; the original serialisation
 * (/raw/{id}) joins in phase 4.
 */
export function rulesetFile(draft, id) {
  const r = resolveRuleset(draft, id);
  const comment = r.implicitFrom
    ? `No cprmv:hasPart: this local variant has the method of ${r.implicitFrom}, so under\n` +
      'cprmv:isBasedOn all its rules are part of this ruleset implicitly.'
    : undefined;
  return writeTurtle(
    [{ quads: rulesetQuads(draft, id) }, ...(comment ? [{ comment, quads: [] }] : [])],
    ['cprmv', 'cprmvmethods', 'cprmvp', 'dct', 'xsd']
  );
}

/**
 * manifest.ttl: what the package holds, and which rulesets it only refers to. Its form is to
 * be settled with CPRMV together with the package format (PLAN.md, section 7, item 8);
 * checksums are written by the publish step.
 */
export function manifestQuads(draft, { files, references }) {
  const t = new Triples();
  const s = n('');
  t.add(s, rdf.type, n('dcat:Dataset'))
    .add(s, n('dct:title'), lit(`Service model package: ${draft.title.nl}`, 'nl'))
    .add(s, n('dct:subject'), n(serviceIri(draft)))
    .add(
      s,
      n('dct:hasPart'),
      files.map((f) => n(f.path))
    )
    // referenced, not included: each is in its own service's package
    .add(s, n('dct:references'), references.map(rulesetNode));
  for (const f of files.filter((file) => file.ruleset)) {
    t.add(n(f.path), n('dct:subject'), rulesetNode(f.ruleset)).add(
      n(f.path),
      n('dct:format'),
      lit(f.kind === 'raw' ? f.type : 'text/turtle')
    );
  }
  return t.quads;
}

export const manifestFile = (draft, parts) =>
  writeTurtle([{ quads: manifestQuads(draft, parts) }], ['dct', 'dcat']);
