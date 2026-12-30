// SHACL in the browser (PLAN.md, 4.5 and phase 2): the package is validated against the
// CPRMV 0.4.4 core shapes, the CPSV-AP 3.2.0 shapes and the editor's own proposal shapes,
// as examples/v2/validate.sh does with pyshacl for the hand-written example.
//
// The validator (rdf-validate-shacl), N3's store (rdfStore.js) and the shapes are loaded only
// when Check first runs, so they stay out of the prototype's own chunk.

import { rulesetIri } from './methods';
import {
  allRequires,
  attachedRulesetIds,
  closure,
  derivedLanguages,
  derivedLegalResources,
  ownRulesetIds,
  referencedRulesetIds,
  resolveRuleset,
} from './model';
import { lit, n, parseTurtle, rdf, Triples } from './rdf';
import { rulesetQuads } from './serialize';
import { channelTypeByKey, LANGUAGES, NS, PROCESSES } from './vocab';

const SHAPES = {
  cprmvShapes: () => import('../../examples/v2/shapes/cprmv-0.4.4.shacl.ttl?raw'),
  cprmv: () => import('../../examples/v2/shapes/cprmv-0.4.4.ttl?raw'),
  cpsvAp: () => import('../../examples/v2/shapes/cpsv-ap-3.2.0-SHACL.ttl?raw'),
  proposals: () => import('../../examples/v2/cprmvp.ttl?raw'),
  proposalShapes: () => import('../../examples/v2/cprmvp.shacl.ttl?raw'),
  method: () => import('../../examples/v2/git-service-repository-method.ttl?raw'),
};

const RULES = 'https://cprmv.open-regels.nl/rules/';

let loaded;

/** The validator class, the store, and every shapes and vocabulary file, parsed once. */
function load() {
  loaded ??= Promise.all([
    import('rdf-validate-shacl'),
    import('./rdfStore'),
    ...Object.values(SHAPES).map((get) => get()),
  ]).then(([validator, store, ...files]) => ({
    Validator: validator.default,
    storeOf: store.storeOf,
    inferRdfs: store.inferRdfs,
    ...Object.fromEntries(
      Object.keys(SHAPES).map((name, i) => [name, parseTurtle(files[i].default)])
    ),
  }));
  return loaded;
}

/**
 * What the service description points at but does not describe, typed as its sources type
 * it: the TOOI TOP list, the life events (as Events), the EU language and country tables, the Europass channel table,
 * the legal sources, the services it requires and the attached rulesets. CPSV-AP checks the class of every value it
 * references (sh:class); examples/v2/context.ttl does the same for the hand-written example.
 * Validation only: never part of a published file.
 */
export function contextQuads(draft, countries = []) {
  const t = new Triples();
  const concept = n('skos:Concept');
  for (const code of draft.themes) t.add(n(`top:${code}`), rdf.type, concept);
  // a cv:LifeEvent is a cv:Event, which is the class cv:isGroupedBy asks for (no inference here)
  for (const iri of draft.lifeEvents ?? []) t.add(n(iri), rdf.type, n('cv:Event'));
  for (const l of derivedLanguages(draft))
    t.add(n(`lang:${LANGUAGES[l].code}`), rdf.type, [n('dct:LinguisticSystem'), concept]);
  for (const country of countries) t.add(n(country), rdf.type, n('dct:Location'));
  for (const process of PROCESSES)
    for (const channel of draft.processes[process.key].channels)
      t.add(n(`chan:${channelTypeByKey(channel.type).code}`), rdf.type, concept);
  for (const service of allRequires(draft)) t.add(n(service), rdf.type, n('cpsv:PublicService'));
  for (const legal of derivedLegalResources(draft))
    t.add(n(legal), rdf.type, n('http://data.europa.eu/eli/ontology#LegalResource'));
  for (const id of attachedRulesetIds(draft)) {
    const r = resolveRuleset(draft, id);
    t.add(n(rulesetIri(id)), rdf.type, n('cv:Output'))
      .add(n(rulesetIri(id)), n('dct:identifier'), lit(id))
      .add(n(rulesetIri(id)), n('dct:title'), lit(r.title, r.language));
  }
  return t.quads;
}

/** A term as a reader knows it: a prefixed name where a prefix fits, else the IRI. */
export function shortName(term) {
  if (!term) return '';
  for (const [prefix, ns] of Object.entries(NS))
    if (term.value.startsWith(ns) && term.value.length > ns.length)
      return `${prefix}:${term.value.slice(ns.length)}`;
  if (term.value.startsWith(RULES)) return term.value.slice(RULES.length);
  return term.value;
}

/**
 * Results that are known and expected while CPRMV decides. The first two are the ones
 * validate.sh expects for the hand-written example; the third shows only in a package.
 */
function knownReason(result, { catalogIri, variants }) {
  const component = result.sourceConstraintComponent?.value ?? '';
  const minCount = component.endsWith('MinCountConstraintComponent');
  const partShape = result.sourceShape?.value === `${NS.cprmv}hasPartShape`;
  const focus = result.focusNode?.value;
  if (partShape && focus === catalogIri)
    return 'Proposal of PLAN.md, 6.1: a cpsv:PublicService as a part of a cprmv:ServiceCatalog.';
  if (
    result.focusNode?.termType === 'BlankNode' &&
    result.path?.value === `${NS.cprmv}id` &&
    minCount
  )
    return 'CPRMV issue #72: the list node of cprmv:hasPart has no cprmv:id.';
  if (partShape && minCount && variants.has(focus))
    return (
      "A local variant lists no rules: under cprmv:isBasedOn it holds the original's rules " +
      'implicitly (principle 5), while the CPRMV core shapes ask every ruleset for ' +
      'cprmv:hasPart. To settle with CPRMV.'
    );
  return null;
}

const COMPONENT_TEXT = {
  MinCountConstraintComponent: 'is missing',
  MaxCountConstraintComponent: 'has too many values',
  ClassConstraintComponent: 'has a value of the wrong class',
  DatatypeConstraintComponent: 'has a value of the wrong datatype',
  NodeKindConstraintComponent: 'has a value of the wrong kind',
  InConstraintComponent: 'has a value outside the allowed list',
  PatternConstraintComponent: 'does not match the required pattern',
};

/** Which tab a result belongs to, from what it is about. */
function tabOf(focus, { catalogIri }) {
  if (/\/kanaal\//.test(focus)) return 'channels';
  if (focus !== catalogIri && focus.startsWith(RULES)) return 'rulesets';
  return 'service';
}

function describe(result, about) {
  const component = (result.sourceConstraintComponent?.value ?? '').split('#').pop();
  const focus =
    result.focusNode.termType === 'BlankNode'
      ? 'A list node of cprmv:hasPart'
      : shortName(result.focusNode);
  // CPRMV's hasPartShape walks into the list: its path is not one property.
  const path =
    result.path?.termType === 'BlankNode'
      ? `${shortName(result.sourceShape)} (the items of its list)`
      : shortName(result.path);
  const what = COMPONENT_TEXT[component] ?? `fails ${component}`;
  return {
    level: result.severity?.value.endsWith('Violation') ? 'error' : 'warning',
    focus,
    tab: tabOf(result.focusNode.value, about),
    message: `${focus}: ${path || 'a value'} ${what}`,
    known: knownReason(result, about),
  };
}

const quadsOf = (files, predicate) =>
  files
    .filter((f) => f.kind === 'turtle' && predicate(f.path))
    .flatMap((f) => parseTurtle(f.content));

/**
 * The rulesets the package refers to, with everything they are based on, as the CPRMV API
 * returns them (from the registry fixtures until phase 4). They are read so that a link to
 * them has a ruleset, or a rule, at its end; they are validated in their own publication.
 */
function referencedQuads(draft) {
  const own = new Set(ownRulesetIds(draft));
  const ids = closure(
    referencedRulesetIds(draft),
    (id) => resolveRuleset(draft, id)?.isBasedOn ?? []
  );
  return ids.filter((id) => !own.has(id)).flatMap((id) => rulesetQuads(draft, id));
}

const termKey = (term) => `${term.termType}:${term.value}`;

/** The three runs: each a set of shapes, and the files and context it reads. */
function runs(draft, files, shapes) {
  const description = quadsOf(files, (p) => p === 'service-description.ttl');
  const catalog = quadsOf(files, (p) => p === 'catalog.ttl');
  const organisation = quadsOf(files, (p) => p === 'organisation.ttl');
  const rulesets = quadsOf(files, (p) => p.startsWith('rulesets/'));
  const context = contextQuads(draft, spatialOf(organisation));
  // Results are reported only about what the package itself holds.
  const own = new Set(
    [description, catalog, organisation, rulesets].flat().map((q) => termKey(q.subject))
  );
  return [
    {
      key: 'cprmv',
      label: 'CPRMV 0.4.4 core',
      shapes: shapes.cprmvShapes,
      // CPRMV's kinds of method are data in its vocabulary, so the vocabulary goes in as data,
      // as validate.sh and CPRMV's own test.sh do; the catalog's method goes in on its own.
      data: [catalog, description, rulesets, referencedQuads(draft), shapes.method, shapes.cprmv],
      infer: true,
      own,
    },
    {
      key: 'cpsvAp',
      label: 'CPSV-AP 3.2.0',
      shapes: shapes.cpsvAp,
      data: [description, organisation, context, shapes.proposals],
      own,
    },
    {
      key: 'proposals',
      label: 'CPSV editor proposals',
      shapes: shapes.proposalShapes,
      data: [description, shapes.proposals],
      own,
    },
  ];
}

const spatialOf = (organisation) =>
  organisation.filter((q) => q.predicate.equals(n('dct:spatial'))).map((q) => q.object.value);

/**
 * Validates the package's files. Returns one entry per run: { key, label, results }, each
 * result { level, focus, tab, message, known }, where `known` says why an expected result
 * is expected.
 */
export async function validatePackage(draft, files) {
  const shapes = await load();
  const catalogIri = quadsOf(files, (p) => p === 'catalog.ttl').find(
    (q) => q.predicate.equals(rdf.type) && q.object.equals(n('cprmv:ServiceCatalog'))
  )?.subject.value;
  const about = { catalogIri, variants: new Set(draft.variants.map((v) => rulesetIri(v.id))) };
  const out = [];
  for (const run of runs(draft, files, shapes)) {
    const data = shapes.storeOf(...run.data);
    if (run.infer) shapes.inferRdfs(data);
    const report = await new shapes.Validator(shapes.storeOf(run.shapes)).validate(data);
    out.push({
      key: run.key,
      label: run.label,
      results: report.results
        .filter((r) => run.own.has(termKey(r.focusNode)))
        .map((r) => describe(r, about)),
    });
  }
  return out;
}
