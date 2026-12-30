// The example draft, for the tests only (PLAN.md, 6.2).

import { ORGANISATIONS, RULESETS } from './registry';

/**
 * The example of PLAN.md, section 6.2, for the tests: the draft the prototype opened with until
 * phase 8, batch 6. Its rulesets are fictional (registry.js, RULESETS) but for the regulation,
 * and they are all in its registry, as the CPRMV API would have given them; the app itself opens
 * empty and starts from a service in the service model repository.
 */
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
    // Verhuizen (EU), and under it buying a house
    lifeEvents: [
      'http://data.europa.eu/ox8/life-event/MOV',
      'https://open-regels.github.io/pra/content/life-events/woning-kopen',
    ],
    otherLifeEvents: {},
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
    // Rulesets fetched from the CPRMV API, by id (types.js, ServiceDescription): here every
    // fixture ruleset.
    registry: Object.fromEntries(RULESETS.map((r) => [r.id, structuredClone(r)])),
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
