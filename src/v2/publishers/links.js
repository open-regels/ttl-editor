// Link-out publisher modules (PLAN.md, 4.7): for methods whose rulesets are published by an
// established application of their own, the editor links to it and attaches what it publishes
// by looking up the id, as for any other ruleset.

/** One module per method type it serves (a local name in a method instance's chain). */
export const LINK_MODULES = [
  {
    id: 'bwb',
    serves: 'bwb',
    label: 'National legislation (BWB)',
    text: 'Laws and other national regulations are published in the BWB by the ministries, through their own publication process; they appear on wetten.overheid.nl.',
    url: 'https://wetten.overheid.nl',
    site: 'wetten.overheid.nl',
  },
  {
    id: 'cvdr',
    serves: 'cvdr',
    label: 'Local regulation (CVDR)',
    text: "Regulations of provinces, municipalities and water authorities are published in the CVDR through the organisation's own publication software; they appear on lokaleregelgeving.overheid.nl.",
    url: 'https://lokaleregelgeving.overheid.nl',
    site: 'lokaleregelgeving.overheid.nl',
  },
  {
    id: 'sttr',
    serves: 'sttr',
    label: 'Applicable rules of the Omgevingswet (STTR)',
    text: "Applicable rules are made with the DSO's tools for applicable rules, and published in the DSO; the public face is the Omgevingsloket.",
    url: 'https://omgevingswet.overheid.nl',
    site: 'omgevingswet.overheid.nl',
  },
];
