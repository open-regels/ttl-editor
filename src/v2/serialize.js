// Writes a v2 draft as Turtle: the service description, and the catalog version a
// publish would create (PLAN.md, 6.2). String-based on purpose for the prototype;
// phase 2 replaces it with an RDF library (N3.js) behind the same functions.
//
// The output for exampleDraft() is kept in examples/v2/service-description.generated.ttl,
// and examples/v2/validate.sh checks it is the same graph as the hand-written example.

import { METHODS, rulesetIri } from './fixtures/registry';
import {
  catalogId,
  catalogServiceIri,
  channelIri,
  derivedLanguages,
  derivedLegalResources,
  derivedRequires,
  logoFileName,
  organisationOf,
  outputIri,
  processIri,
  processTitle,
  resolveRuleset,
  rulesetsOf,
  serviceIri,
} from './model';
import { channelTypeByKey, LANGUAGES, NS, PROCESSES } from './vocab';

const PREFIXES = [
  'cprmv',
  'cprmvmethods',
  'cprmvp',
  'cpsv',
  'cv',
  'dct',
  'dcat',
  'time',
  'xsd',
  'top',
  'lang',
  'chan',
];

const IND = '    ';

export const iri = (value) => `<${value}>`;

/** A Turtle string literal, with a language tag when one is given. */
export function literal(value, lang) {
  const escaped = String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
  return lang ? `"${escaped}"@${lang}` : `"${escaped}"`;
}

/** Language-tagged literals for every non-empty language of a { nl, en } value. */
const langStrings = (value) =>
  Object.entries(value)
    .filter(([, text]) => text && text.trim())
    .map(([lang, text]) => literal(text.trim(), lang));

/**
 * One subject block. `predicates` is a list of [predicate, objects]; predicates
 * whose object list is empty are left out.
 */
function block(subject, predicates) {
  const lines = predicates
    .filter(([, objects]) => objects.length > 0)
    .map(([predicate, objects]) => {
      if (objects.length === 1) return `${IND}${predicate} ${objects[0]}`;
      const pad = ' '.repeat(IND.length + predicate.length + 1);
      return `${IND}${predicate} ${objects.join(` ,\n${pad}`)}`;
    });
  return `${subject}\n${lines.join(' ;\n')} .\n`;
}

export const prefixLines = (prefixes = PREFIXES) =>
  prefixes.map((p) => `@prefix ${`${p}:`.padEnd(14)}${iri(NS[p])} .`).join('\n') + '\n';

/** The catalog version (a cprmv:ServiceCatalog) that lists this service. */
export function catalogTurtle(draft, otherServices = []) {
  const id = catalogId(draft);
  return block(iri(`https://cprmv.open-regels.nl/rules/${id}`), [
    ['a', ['cprmv:ServiceCatalog']],
    ['cprmv:id', [literal(id)]],
    ['cprmv:hasMethod', ['cprmvmethods:cpsv-editor']],
    ['cprmv:isOutputOf', [iri(catalogServiceIri(draft))]],
    ['cprmv:validFrom', [`"${draft.catalog.validFrom}"^^xsd:date`]],
    ['cprmv:publishedOn', [`"${draft.catalog.publishedOn}"^^xsd:date`]],
    ['cprmv:hasPart', [`( ${[serviceIri(draft), ...otherServices].map(iri).join(' ')} )`]],
  ]);
}

function channelTurtle(draft, processKey, channel) {
  const type = channelTypeByKey(channel.type);
  const org = draft.organisation;
  // Channel details (URL, phone, address) wait for decision D5 (cv:ContactPoint or
  // foaf:page); until then they are written as a comment, outside the graph.
  const details = ['url', 'phone', 'email', 'address']
    .filter((f) => channel[f])
    .map((f) => `# D5, not yet in the graph: ${f} ${channel[f]}\n`)
    .join('');
  return (
    block(iri(channelIri(draft, processKey, channel.id)), [
      ['a', ['cv:Channel']],
      ['dct:identifier', [literal(channel.id)]],
      ['dct:type', [`chan:${type.code}`]],
      ['dct:description', channel.description ? [literal(channel.description, 'nl')] : []],
      ['cv:ownedBy', channel.ownedByOrganisation ? [iri(org)] : []],
      [
        'cv:openingHours',
        channel.openingHours
          ? [`[ a time:TemporalEntity ; dct:description ${literal(channel.openingHours, 'nl')} ]`]
          : [],
      ],
    ]) + details
  );
}

function processTurtle(draft, process) {
  const state = draft.processes[process.key];
  const produces = rulesetsOf(draft, process.key, 'produces').map((r) => iri(rulesetIri(r.id)));
  const follows = rulesetsOf(draft, process.key, 'follows').map((r) => iri(rulesetIri(r.id)));
  const outputs = state.outputs.map((o) => iri(outputIri(draft, process.key, o.id)));
  const parts = [
    block(iri(processIri(draft, process.key)), [
      ['a', ['cpsv:PublicService']],
      ['dct:type', [`cprmvp:${process.concept}`]],
      ['dct:identifier', [literal(`${draft.identifier}-${process.slug}`)]],
      ['dct:title', [literal(processTitle(draft, process.key), 'nl')]],
      ['dct:description', state.description ? [literal(state.description, 'nl')] : []],
      ['cv:hasCompetentAuthority', [iri(draft.organisation)]],
      ['cpsv:produces', [...produces, ...outputs]],
      ['cprmvp:follows', follows],
      ['cv:hasChannel', state.channels.map((c) => iri(channelIri(draft, process.key, c.id)))],
    ]),
  ];
  for (const output of state.outputs) {
    parts.push(
      block(iri(outputIri(draft, process.key, output.id)), [
        ['a', ['cv:Output']],
        ['dct:identifier', [literal(output.id)]],
        ['dct:title', output.title ? [literal(output.title, 'nl')] : []],
        ['dct:conformsTo', output.conformsTo ? [iri(rulesetIri(output.conformsTo))] : []],
      ])
    );
  }
  for (const channel of state.channels) parts.push(channelTurtle(draft, process.key, channel));
  return parts.join('\n');
}

/** The service description: the part the editor edits, downloads and imports. */
export function serviceTurtle(draft) {
  const themes = draft.themes.map((code) => `top:${code}`);
  const keywords = draft.keywords.map((k) => literal(k.value, k.lang));
  const service = block(iri(serviceIri(draft)), [
    ['a', ['cpsv:PublicService']],
    ['dct:identifier', [literal(draft.identifier)]],
    ['dct:title', langStrings(draft.title)],
    ['dct:description', langStrings(draft.description)],
    ['cv:hasCompetentAuthority', [iri(draft.organisation)]],
    ['cv:thematicArea', themes],
    ['dcat:keyword', keywords],
    ['dct:hasPart', PROCESSES.map((p) => iri(processIri(draft, p.key)))],
    // derived from the attached rulesets, never typed in:
    ['cv:hasLegalResource', derivedLegalResources(draft).map(iri)],
    ['dct:requires', derivedRequires(draft).map(iri)],
    ['dct:language', derivedLanguages(draft).map((l) => `lang:${LANGUAGES[l].code}`)],
  ]);
  return [service, ...PROCESSES.map((p) => processTurtle(draft, p))].join('\n');
}

/** The whole file: prefixes, the catalog version, and the service description. Needs an organisation. */
export function generateTurtle(draft, { catalog = true } = {}) {
  const sections = [prefixLines()];
  if (catalog) {
    sections.push(
      '# --- The service catalog version a publish creates (written by the publish step).\n'
    );
    sections.push(catalogTurtle(draft));
  }
  sections.push('# --- The service description: plain CPSV-AP.\n');
  sections.push(serviceTurtle(draft));
  return sections.join('\n');
}

// ---------------------------------------------------------------------------- package files
// The other files of the service model package (PLAN.md, 6.3).

/** The catalog version on its own: catalog.ttl. */
export const catalogFile = (draft, otherServices) =>
  `${prefixLines(['cprmv', 'cprmvmethods', 'xsd'])}\n${catalogTurtle(draft, otherServices)}`;

/** The service description on its own: service-description.ttl. */
export const serviceDescriptionFile = (draft) => generateTurtle(draft, { catalog: false });

/**
 * organisation.ttl: the competent authority as CPOV, from ROO and read-only, plus the logo
 * the user set. It belongs to the catalog version, not to the service (PLAN.md, 6.3).
 */
export function organisationFile(draft) {
  const org = organisationOf(draft);
  const { logo } = draft;
  const logoIri = logo ? iri(logoFileName(logo)) : null;
  const parts = [
    prefixLines(['cv', 'dct', 'skos', 'foaf', 'prov', 'xsd']),
    '# --- The competent authority as ROO describes it: read-only, never edited here.\n',
    block(iri(org.iri), [
      ['a', ['cv:PublicOrganisation']],
      ['skos:prefLabel', [literal(org.name, 'nl')]],
      ['foaf:homepage', [iri(org.homepage)]],
      ['dct:spatial', org.spatial.map(iri)],
      // The one fact ROO does not hold. The IRI is relative to the package; where the
      // package is served is open decision D13.
      ['foaf:logo', logoIri ? [logoIri] : []],
    ]),
  ];
  if (logo) {
    parts.push(
      block(logoIri, [
        ['prov:wasDerivedFrom', [iri(logo.source)]],
        ['prov:generatedAtTime', [`"${logo.retrievedAt}"^^xsd:dateTime`]],
      ])
    );
  }
  return parts.join('\n');
}

/** A rule's IRI: the ruleset's, with the rule as a rule path (D11). */
const ruleIri = (rulesetId, ruleId) => iri(`${rulesetIri(rulesetId)},${ruleId}`);

/**
 * rulesets/{id}.ttl: a ruleset's CPRMV RDF, as /rules/{id}?format=turtle would return it.
 * Fixture content in the prototype; the original serialisation (/raw/{id}) joins in phase 4.
 */
export function rulesetFile(draft, id) {
  const r = resolveRuleset(draft, id);
  const parts = [
    prefixLines(['cprmv', 'cprmvmethods', 'cprmvp', 'dct', 'xsd']),
    block(iri(rulesetIri(r.id)), [
      ['a', ['cprmv:RuleSet']],
      ['cprmv:id', [literal(r.id)]],
      ['dct:title', [literal(r.title, r.language)]],
      ['cprmv:hasMethod', [METHODS[r.method].term]],
      ['cprmv:validFrom', [`"${r.validFrom}"^^xsd:date`]],
      ['cprmv:isOutputOf', r.outputOf ? [iri(r.outputOf)] : []],
      ['cprmv:isBasedOn', r.isBasedOn.map((base) => iri(rulesetIri(base)))],
      [
        'cprmv:hasPart',
        r.rules.length ? [`( ${r.rules.map((rule) => ruleIri(r.id, rule.id)).join(' ')} )`] : [],
      ],
    ]),
  ];
  if (r.implicitFrom)
    parts.push(
      `# No cprmv:hasPart: this local variant has the method of ${r.implicitFrom}, so under\n` +
        '# cprmv:isBasedOn all its rules are part of this ruleset implicitly.\n'
    );
  for (const rule of r.rules) {
    parts.push(
      block(ruleIri(r.id, rule.id), [
        ['a', ['cprmv:Rule']],
        ['cprmv:id', [literal(rule.id)]],
        ['cprmv:definition', [literal(rule.text)]],
        ['cprmv:isBasedOn', (rule.basedOn ?? []).map((b) => ruleIri(b.ruleset, b.rule))],
      ])
    );
  }
  return parts.join('\n');
}

/**
 * manifest.ttl: what the package holds, and which rulesets it only refers to. Its form is to
 * be settled with CPRMV together with the package format (PLAN.md, section 7, item 8);
 * checksums are written by the publish step.
 */
export function manifestFile(draft, { files, references }) {
  const parts = [
    prefixLines(['dct', 'dcat']),
    block('<>', [
      ['a', ['dcat:Dataset']],
      ['dct:title', [literal(`Service model package: ${draft.title.nl}`, 'nl')]],
      ['dct:subject', [iri(serviceIri(draft))]],
      ['dct:hasPart', files.map((f) => iri(f.path))],
      // referenced, not included: each is in its own service's package
      ['dct:references', references.map((id) => iri(rulesetIri(id)))],
    ]),
  ];
  for (const f of files.filter((file) => file.ruleset)) {
    parts.push(
      block(iri(f.path), [
        ['dct:subject', [iri(rulesetIri(f.ruleset))]],
        ['dct:format', [literal('text/turtle')]],
      ])
    );
  }
  return parts.join('\n');
}
