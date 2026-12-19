// Writes a v2 draft as Turtle: the service description, and the catalog version a
// publish would create (PLAN.md, 6.2). String-based on purpose for the prototype;
// phase 2 replaces it with an RDF library (N3.js) behind the same functions.
//
// The output for exampleDraft() is kept in examples/v2/service-description.generated.ttl,
// and examples/v2/validate.sh checks it is the same graph as the hand-written example.

import { rulesetIri } from './fixtures/registry';
import {
  catalogId,
  catalogServiceIri,
  channelIri,
  derivedLanguages,
  derivedLegalResources,
  derivedRequires,
  outputIri,
  processIri,
  processTitle,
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

const prefixLines = () =>
  PREFIXES.map((p) => `@prefix ${`${p}:`.padEnd(14)}${iri(NS[p])} .`).join('\n') + '\n';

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
