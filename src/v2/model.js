// The v2 editor's draft: a small plain-object model of one service description
// (PLAN.md, 6.2), and what is derived from it. Phase 2 types it and puts an RDF
// store behind it; the shape stays.

import { organisationByIri, rulesetById } from './fixtures/registry';
import { LANGUAGES, PROCESSES } from './vocab';

const UPL = 'https://identifier.overheid.nl/tooi/id/upl/';

/** The draft the prototype opens with: the example of PLAN.md, section 6.2. */
export function exampleDraft() {
  return {
    organisation: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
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
      { id: 'CVDR_PLACEHOLDER_2026-03-01_1', process: 'contractManagement', role: 'follows' },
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
            openingHours: 'ma–vr 09:00–17:00',
          },
        ],
      },
    },
    // The catalog version a publish would create (written by the publish step).
    catalog: { validFrom: '2026-03-01', publishedOn: '2026-02-16', index: 1 },
  };
}

// ---------------------------------------------------------------------------- IRIs
// The IRI pattern is open decision D1; it lives here and nowhere else.

export function organisationOf(draft) {
  return organisationByIri(draft.organisation);
}

export function serviceIri(draft) {
  const org = organisationOf(draft);
  if (!org || !draft.slug) return null;
  return `${UPL}${org.type}/${org.slug}/${draft.slug}/`;
}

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

export function catalogServiceIri(draft) {
  const org = organisationOf(draft);
  return `${UPL}${org.type}/${org.slug}/dienstencatalogus/`;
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
      .map((id) => rulesetById(id)?.language)
      .filter(Boolean)
  );
  return Object.keys(LANGUAGES).filter((l) => found.has(l));
}

/** cv:hasLegalResource: the legal sources behind the attached rulesets. */
export function derivedLegalResources(draft) {
  return [
    ...new Set(
      attachedRulesetIds(draft)
        .map((id) => rulesetById(id)?.legalResource)
        .filter(Boolean)
    ),
  ];
}

/** dct:requires: services that produced a ruleset this service uses (principle 5). */
export function derivedRequires(draft) {
  const own = serviceIri(draft);
  return [
    ...new Set(
      attachedRulesetIds(draft)
        .map((id) => rulesetById(id)?.outputOf)
        .filter((service) => service && service !== own)
    ),
  ];
}

/** A process title is the service's Dutch title and the process name. */
export const processTitle = (draft, processKey) =>
  `${draft.title.nl}: ${PROCESSES.find((p) => p.key === processKey).labelNl}`;
