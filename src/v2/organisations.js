// The competent authority, live (PLAN.md, 4.1 and phase 3): searched by name or code, and
// described as the register of public organisations (ROO) describes it.
//
// PLAN.md routes this through the CPRMV API, whose register methods can serve other kinds of
// service organisations, and other countries, later. Its ROO method by URI (roo-uri) gives the
// organisation's record, and a browser may call it since open-regels/cprmv#93. What the API does
// not serve yet comes from the sources behind it (open-regels/cprmv#80):
// - the search: TOOI's SPARQL endpoint, which holds every TOOI organisation;
// - the website: ROO's own API, /contact, by TOOI URI (no key needed).
// Only this module knows where an organisation comes from.

import { apiBase } from './cprmv';

export const TOOI_SPARQL = 'https://standaarden.overheid.nl/tooi/sparql';
export const ROO_API = 'https://api-organisaties.overheid.nl/v1/overheidsorganisaties';

const NLD = 'http://publications.europa.eu/resource/authority/country/NLD';
const TOOI_ID = 'https://identifier.overheid.nl/tooi/id/';

/** The government level follows from the kind of organisation in its TOOI IRI; never asked for. */
export const GOVERNMENT_LEVEL = {
  provincie: 'Provincial',
  gemeente: 'Municipal',
  waterschap: 'Water authority',
  ministerie: 'National',
  zbo: 'Independent administrative body',
  so: 'Joint arrangement',
  col: 'Caribbean public body',
};

export const governmentLevel = (type) => GOVERNMENT_LEVEL[type] ?? 'Other public body';

/** How many hits a search shows, and from how many characters it searches. */
export const SEARCH_LIMIT = 20;
export const SEARCH_MIN_LENGTH = 2;

/** Text as a SPARQL string literal: what the user typed can never end the string. */
export const sparqlString = (text) =>
  `"${text.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;

/** The kind of organisation and its code, from the TOOI URI: …/tooi/id/{type}/{code}. */
export function partsOfIri(iri) {
  const [type, code] = iri.startsWith(TOOI_ID) ? iri.slice(TOOI_ID.length).split('/') : [];
  return { type: type ?? '', code: code ?? '' };
}

/** The register's lower-case "provincie Flevoland" as a name: "Provincie Flevoland". */
const asName = (label) => label.charAt(0).toUpperCase() + label.slice(1);

/**
 * The organisation's part of a service IRI (pattern: open decision D1): its name without the
 * kind of organisation, in lower case, without accents, words joined by hyphens.
 */
export const slugOf = (name) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function searchQuery(text) {
  const q = sparqlString(text.trim().toLowerCase());
  return `PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX tooiont: <https://identifier.overheid.nl/tooi/def/ont/>
SELECT ?uri ?label ?short WHERE {
  ?uri a ?type ; rdfs:label ?label ; tooiont:organisatiecode ?code .
  OPTIONAL { ?uri tooiont:voorkeursnaamExclSoort ?short }
  FILTER NOT EXISTS { ?uri tooiont:einddatum ?end }
  FILTER(STRSTARTS(STR(?type), STR(tooiont:)))
  FILTER(CONTAINS(LCASE(STR(?label)), ${q}) || LCASE(STR(?code)) = ${q})
} ORDER BY STRLEN(STR(?label)) ?label LIMIT ${SEARCH_LIMIT}`;
}

/**
 * Organisations whose name contains the text, or whose code it is: [{ iri, code, type, name,
 * slug, level }], shortest name first. Organisations that no longer exist are left out.
 */
export async function searchOrganisations(text, { signal, fetchImpl = fetch } = {}) {
  if (text.trim().length < SEARCH_MIN_LENGTH) return [];
  const response = await fetchImpl(TOOI_SPARQL, {
    method: 'POST',
    headers: {
      Accept: 'application/sparql-results+json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ query: searchQuery(text) }).toString(),
    signal,
  });
  if (!response.ok) throw new Error(`TOOI answered ${response.status}`);
  const { results } = await response.json();
  const seen = new Set();
  return results.bindings
    .filter((b) => !seen.has(b.uri.value) && seen.add(b.uri.value))
    .map((b) => {
      const { type, code } = partsOfIri(b.uri.value);
      return {
        iri: b.uri.value,
        code,
        type,
        name: asName(b.label.value),
        slug: slugOf(b.short?.value ?? b.label.value),
        level: governmentLevel(type),
      };
    });
}

/** The organisation's website, from ROO's contact details: the general one first. */
function homepageOf(contact) {
  const sites = contact?.internetadressen ?? [];
  return (sites.find((s) => s.label === 'algemeen') ?? sites[0])?.url ?? null;
}

/**
 * The CPRMV API's ruleset id for an organisation's ROO record: roo-uri's format
 * ROOURI{uri}_{date}_{index}, without date and index (the record as it is today). The URI goes
 * in encoded, and the id is encoded again as a path segment.
 */
export const rooUriId = (iri) => `ROOURI${encodeURIComponent(iri)}`;

/** The record's fields, which roo-uri gives as rules: { label: 'provincie Flevoland', … }. */
function recordOf(answer) {
  const local = (iri) => iri.split(/[#/]/).pop();
  const entry = (o, name) => Object.entries(o ?? {}).find(([k]) => local(k) === name)?.[1];
  return Object.fromEntries(
    Object.entries(entry(answer, 'hasPart') ?? {})
      .map(([key, rule]) => [entry(rule, 'id') ?? key, entry(rule, 'definition')])
      .filter(([, value]) => typeof value === 'string')
  );
}

/** The record from the CPRMV API, or null where neither it nor ROO knows the organisation. */
async function rooRecord(iri, { signal, fetchImpl }) {
  const url = `${apiBase()}/rules/${encodeURIComponent(rooUriId(iri))}`;
  const response = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal });
  let body = null;
  try {
    body = await response.json();
  } catch {
    // not JSON: the status says enough
  }
  // ROO's own "not known" comes back as an error of the API: {"error": "HTTP Error 404: …"}.
  if (response.status === 404 || /\b40[34]\b/.test(body?.error ?? '')) return null;
  if (!response.ok || body?.error)
    throw new Error(`the CPRMV API answered ${body?.error ?? response.status}`);
  return recordOf(body);
}

/**
 * The organisation as the draft holds it, from a search hit and what the register adds:
 * { iri, code, name, type, slug, homepage, spatial }. ROO does not hold every TOOI
 * organisation; for one it does not know, the hit is enough, without a homepage.
 * Jurisdiction: ROO gives the country; the organisation's own territory joins once the
 * register provides it (PLAN.md, 4.1).
 */
export async function describeOrganisation(hit, { signal, fetchImpl = fetch } = {}) {
  const contactOf = async () => {
    const url = `${ROO_API}/${encodeURIComponent(hit.iri)}/contact`;
    const response = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal });
    // Not known (404), or refused (403, as ROO refuses its main record to browsers since 21
    // December 2026): the organisation is described without a website.
    if (response.status === 404 || response.status === 403) return null;
    if (!response.ok) throw new Error(`ROO answered ${response.status}`);
    return response.json();
  };
  const [details, contact] = await Promise.all([
    rooRecord(hit.iri, { signal, fetchImpl }),
    contactOf(),
  ]);
  const name = details?.label ? asName(details.label) : hit.name;
  const short = details?.voorkeursnaamExclSoort ?? details?.officieleNaamExclSoort;
  return {
    iri: hit.iri,
    code: details?.organisatiecode ?? hit.code,
    name,
    type: hit.type,
    slug: short ? slugOf(short) : hit.slug,
    homepage: homepageOf(contact),
    spatial: [NLD],
  };
}
