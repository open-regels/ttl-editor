// The TOOI TOP list (thesaurus `tooitop`), the themes of a service (PLAN.md, 4.1): 16 top
// concepts, each with its narrower ones, two levels in all. The editor loads it from the TOOI
// resolver once per session; until that answers, or when it does not, it uses the copy below.

import { n, parseTurtle, rdf } from './rdf';
import { NS } from './vocab';

export const TOP_LIST_URL = 'https://identifier.overheid.nl/tooi/def/thes/top';

/**
 * The copy: version 1.1.5 of 2 July 2025, read from the resolver on 21 December 2026, as
 * [code, Dutch label, broader code]. The labels are the list's own, in lower case.
 */
export const BUILT_IN_TOP = [
  ['c_0361ffb3', 'cultuur en recreatie'],
  ['c_2408fb5a', 'cultureel erfgoed', 'c_0361ffb3'],
  ['c_f72b706a', 'cultuur', 'c_0361ffb3'],
  ['c_70e03904', 'evenementen', 'c_0361ffb3'],
  ['c_75809540', 'horeca', 'c_0361ffb3'],
  ['c_6b728132', 'media', 'c_0361ffb3'],
  ['c_a6c5e5b8', 'recreatie', 'c_0361ffb3'],
  ['c_e277e756', 'religie', 'c_0361ffb3'],
  ['c_d363776f', 'economie'],
  ['c_4d1c84a7', 'dienstensector', 'c_d363776f'],
  ['c_f4f1867a', 'energie', 'c_d363776f'],
  ['c_83db27fc', 'handel', 'c_d363776f'],
  ['c_87d3d66c', 'kenniseconomie', 'c_d363776f'],
  ['c_989e37d9', 'landbouw, visserij, voedselkwaliteit', 'c_d363776f'],
  ['c_dc437d00', 'markttoezicht', 'c_d363776f'],
  ['c_3afc269f', 'ondernemen', 'c_d363776f'],
  ['c_195b5b5e', 'transport', 'c_d363776f'],
  ['c_f47ad6ca', 'internationaal'],
  ['c_68609e19', 'Europese zaken', 'c_f47ad6ca'],
  ['c_daaa67b3', 'defensie', 'c_f47ad6ca'],
  ['c_576c2bd7', 'internationale betrekkingen', 'c_f47ad6ca'],
  ['c_8940ed07', 'ontwikkelingssamenwerking', 'c_f47ad6ca'],
  ['c_399f194b', 'migratie en integratie'],
  ['c_a94e1fa4', 'integratie', 'c_399f194b'],
  ['c_2e9944e7', 'migratie', 'c_399f194b'],
  ['c_afa30a11', 'natuur en milieu'],
  ['c_d96f9cd3', 'afval', 'c_afa30a11'],
  ['c_7ce8a10c', 'bodem', 'c_afa30a11'],
  ['c_9f410ab6', 'geluid', 'c_afa30a11'],
  ['c_79010191', 'klimaatverandering', 'c_afa30a11'],
  ['c_28ddcea5', 'lucht', 'c_afa30a11'],
  ['c_db2fbedb', 'natuur- en landschapsbeheer', 'c_afa30a11'],
  ['c_61d3e636', 'stoffen', 'c_afa30a11'],
  ['c_389a72e6', 'water', 'c_afa30a11'],
  ['c_c232ae4a', 'onderwijs en wetenschap'],
  ['c_7b01f260', 'basisonderwijs', 'c_c232ae4a'],
  ['c_b46b92e7', 'beroepsonderwijs', 'c_c232ae4a'],
  ['c_516ec027', 'hoger onderwijs', 'c_c232ae4a'],
  ['c_4eb912c1', 'onderwijsvoorzieningen', 'c_c232ae4a'],
  ['c_08d12aef', 'onderzoek en wetenschap', 'c_c232ae4a'],
  ['c_1f781691', 'speciaal onderwijs', 'c_c232ae4a'],
  ['c_980b8db2', 'voortgezet onderwijs', 'c_c232ae4a'],
  ['c_d58b78ca', 'openbare orde en veiligheid'],
  ['c_fcac43e4', 'criminaliteit', 'c_d58b78ca'],
  ['c_4872b086', 'terrorisme', 'c_d58b78ca'],
  ['c_d772bf06', 'veiligheid', 'c_d58b78ca'],
  ['c_3eb6243b', 'organisatie en bedrijfsvoering'],
  ['c_ee06665e', 'informatievoorziening en ICT', 'c_3eb6243b'],
  ['c_068da9fb', 'inkoop en beheer', 'c_3eb6243b'],
  ['c_f37fd49d', 'inrichting van de overheid', 'c_3eb6243b'],
  ['c_f6d7f591', 'interne organisatie', 'c_3eb6243b'],
  ['c_f28344a5', 'koninkrijksrelaties', 'c_3eb6243b'],
  ['c_f2c9a613', 'overheidspersoneel', 'c_3eb6243b'],
  ['c_391585db', 'overheidsfinanciën'],
  ['c_4348dad1', 'begroting', 'c_391585db'],
  ['c_25e30d03', 'belasting', 'c_391585db'],
  ['c_f4679acc', 'recht'],
  ['c_beb01b1c', 'bestuursrecht', 'c_f4679acc'],
  ['c_e3d35361', 'bezwaar en klachten', 'c_f4679acc'],
  ['c_824ce7ff', 'privaatrecht', 'c_f4679acc'],
  ['c_d2b1338a', 'rechten en vrijheden', 'c_f4679acc'],
  ['c_72138db9', 'rechtspraak', 'c_f4679acc'],
  ['c_1fe409d0', 'staatsrecht', 'c_f4679acc'],
  ['c_98e03e32', 'strafrecht', 'c_f4679acc'],
  ['c_cfc7d5ab', 'ruimte en infrastructuur'],
  ['c_85a72eb3', 'netwerken', 'c_cfc7d5ab'],
  ['c_9af4b880', 'ruimtelijke ordening', 'c_cfc7d5ab'],
  ['c_a71dc533', 'waterbeheer', 'c_cfc7d5ab'],
  ['c_d4890526', 'sociale zekerheid'],
  ['c_fc530104', 'arbeidsongeschiktheid en werkloosheid', 'c_d4890526'],
  ['c_76136c82', 'gezin en kinderen', 'c_d4890526'],
  ['c_1781ce20', 'ouderen', 'c_d4890526'],
  ['c_849842ac', 'verkeer'],
  ['c_2835e395', 'luchtvaart', 'c_849842ac'],
  ['c_319461d7', 'openbaar vervoer', 'c_849842ac'],
  ['c_f411e390', 'rail- en wegverkeer', 'c_849842ac'],
  ['c_d3b599f8', 'scheepvaart', 'c_849842ac'],
  ['c_9d1917e9', 'werk'],
  ['c_4e83eca7', 'arbeidsomstandigheden', 'c_9d1917e9'],
  ['c_1f37c612', 'arbeidsverhoudingen', 'c_9d1917e9'],
  ['c_124eaf3a', 'wonen'],
  ['c_a6a9eddd', 'bouwen en verbouwen', 'c_124eaf3a'],
  ['c_17a86a17', 'woningmarkt', 'c_124eaf3a'],
  ['c_d0463fb7', 'zorg en gezondheid'],
  ['c_218c52ee', 'ethiek', 'c_d0463fb7'],
  ['c_6b9627b5', 'geneesmiddelen en medische hulpmiddelen', 'c_d0463fb7'],
  ['c_8b081a63', "gezondheidsrisico's", 'c_d0463fb7'],
  ['c_0fe7c5e7', 'jeugdzorg', 'c_d0463fb7'],
  ['c_f02ce1b3', 'ouderenzorg', 'c_d0463fb7'],
  ['c_9a574af9', 'ziekten en behandelingen', 'c_d0463fb7'],
  ['c_7a0f87d5', 'zorginstellingen', 'c_d0463fb7'],
  ['c_341c5bef', 'zorgverzekeringen', 'c_d0463fb7'],
].map(([code, nl, broader = null]) => ({ code, nl, broader }));

/**
 * English names of the top concepts. The list has Dutch labels only; these are the editor's
 * own, and the narrower concepts are shown in Dutch.
 */
const TOP_EN = {
  c_391585db: 'Public finances',
  c_d4890526: 'Social security',
  c_9d1917e9: 'Work',
  c_124eaf3a: 'Housing',
  c_d0463fb7: 'Care and health',
  c_c232ae4a: 'Education and science',
  c_849842ac: 'Traffic and transport',
  c_d363776f: 'Economy',
  c_399f194b: 'Migration and integration',
  c_afa30a11: 'Nature and environment',
  c_0361ffb3: 'Culture and recreation',
  c_cfc7d5ab: 'Spatial planning and infrastructure',
  c_d58b78ca: 'Public order and safety',
  c_f4679acc: 'Law and justice',
  c_f47ad6ca: 'International affairs',
  c_3eb6243b: 'Government organisation and operations',
};

/** A label as the editor shows it: the list's lower-case label with a capital. */
export const display = (label) => label.charAt(0).toUpperCase() + label.slice(1);

/** The concepts as groups: each top concept with its narrower ones, both by label. */
export function themeGroups(concepts) {
  const byLabel = (a, b) => a.nl.localeCompare(b.nl, 'nl');
  return concepts
    .filter((c) => !c.broader)
    .sort(byLabel)
    .map((top) => ({
      ...top,
      en: TOP_EN[top.code] ?? null,
      narrower: concepts.filter((c) => c.broader === top.code).sort(byLabel),
    }));
}

/** The concepts of the TOP list in the resolver's Turtle. Throws on bad Turtle or an empty list. */
export function conceptsFromTurtle(text) {
  const quads = parseTurtle(text);
  const of = (subject, predicate) =>
    quads.find((q) => q.subject.equals(subject) && q.predicate.equals(n(predicate)))?.object;
  const concepts = quads
    .filter(
      (q) =>
        q.predicate.equals(rdf.type) &&
        q.object.equals(n('skos:Concept')) &&
        q.subject.value.startsWith(NS.top)
    )
    .map((q) => ({
      code: q.subject.value.slice(NS.top.length),
      nl: of(q.subject, 'skos:prefLabel')?.value ?? '',
      broader: of(q.subject, 'skos:broader')?.value.slice(NS.top.length) ?? null,
    }))
    .filter((c) => c.nl);
  if (!concepts.some((c) => !c.broader)) throw new Error('The TOP list has no top concepts.');
  return concepts;
}

let live;

/**
 * The TOP list from the resolver, once per session: { concepts, source }, where source is
 * 'resolver' or, when it does not answer, 'built-in'. Never rejects.
 */
export function loadTopList(fetchImpl = fetch) {
  live ??= fetchImpl(TOP_LIST_URL, { headers: { Accept: 'text/turtle' } })
    .then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.text();
    })
    .then((text) => ({ concepts: conceptsFromTurtle(text), source: 'resolver' }))
    .catch(() => {
      // Try again next time: a resolver that failed once may answer later.
      live = undefined;
      return { concepts: BUILT_IN_TOP, source: 'built-in' };
    });
  return live;
}

/** For tests: forget the loaded list. */
export const resetTopList = () => {
  live = undefined;
};
