// The service model repository, read through the CPRMV API (PLAN.md, phase 7, batch 3): the
// services it holds, and the package of a service's latest description version. The CPRMV
// method git-service-repository serves both (open-regels/cprmv#113), so reading needs no
// GitHub token; only Publish, which writes, does.

import { apiBase, lineageOf, lookUpPackageRuleset, lookUpRuleset } from './cprmv';
import { latestVersion } from './publishers/git';
import { parseTurtle } from './rdf';

/** The CPRMV method that reads the service model repository. */
export const REGISTER = 'git-service-repository';

/** At most this many pages of /services are read: a register that pages on is cut off. */
const MAX_PAGES = 20;

export class RepositoryError extends Error {}

/** What the API says went wrong: the detail of its error answer, or the status. */
async function failure(response, what) {
  let detail = '';
  try {
    detail = (await response.json())?.detail ?? '';
  } catch {
    // not JSON: the status says enough
  }
  return new RepositoryError(
    `the CPRMV API could not give ${what} (${response.status}${detail ? `: ${detail}` : ''})`
  );
}

/**
 * A service of the repository, from an item of /services: its IRI, title and organisation, the
 * catalog version in effect today that lists it, and the lineage of its description versions
 * (PS_{organisation code}_{service}). Null for an item whose rule path is not a catalog's.
 */
export function serviceFromItem(item) {
  const match = /^\/rules\/(SC_(.+)_\d{4}-\d{2}-\d{2}_\d+),([^,/]+)$/.exec(item.rules ?? '');
  if (!match) return null;
  const [, catalog, organisationCode, slug] = match;
  return {
    iri: item.id,
    title: item.name ?? slug,
    organisation: item.organisation ?? null,
    catalog,
    slug,
    lineage: `PS_${organisationCode}_${slug}`,
    rulesets: item.rulesets ?? [],
  };
}

/**
 * The services in the repository, as the CPRMV API lists them for today, every page, by title.
 */
export async function repositoryServices(fetchImpl = fetch) {
  const services = [];
  let path = `/services?register=${REGISTER}&page_size=100`;
  for (let page = 0; path && page < MAX_PAGES; page++) {
    const response = await fetchImpl(`${apiBase()}${path}`);
    if (!response.ok) throw await failure(response, 'the services of the repository');
    const body = await response.json();
    services.push(...(body.items ?? []).map(serviceFromItem).filter(Boolean));
    path = body.next;
  }
  return services.sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * The package of a service's latest description version, as a zip: { bytes, name }. The name is
 * the file name the API gives (PS_…_{index}.zip), or the lineage's.
 */
export async function latestPackage(service, fetchImpl = fetch) {
  const response = await fetchImpl(`${apiBase()}/raw/${encodeURIComponent(service.lineage)}`);
  if (!response.ok) throw await failure(response, `the package of ${service.title}`);
  const disposition = response.headers?.get?.('content-disposition') ?? '';
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? `${service.lineage}.zip`;
  return { bytes: new Uint8Array(await response.arrayBuffer()), name };
}

/**
 * The names of organisations, by TOOI IRI, as the organisation register the CPRMV API reads
 * gives them (/organisations?register=roo-catalogus&id=…). One the register does not name, or
 * that could not be asked, is left out.
 */
export async function organisationNames(iris, fetchImpl = fetch) {
  const named = await Promise.all(
    [...new Set(iris.filter(Boolean))].map(async (iri) => {
      try {
        const response = await fetchImpl(
          `${apiBase()}/organisations?register=roo-catalogus&id=${encodeURIComponent(iri)}`
        );
        const name = response.ok ? (await response.json()).items?.[0]?.name : null;
        return name ? [[iri, name]] : [];
      } catch {
        return [];
      }
    })
  );
  return Object.fromEntries(named.flat());
}

// ------------------------------------------------------------------ pinned requirements

let listed = null;

/** The repository's services, asked once while the page is open; asked again after a failure. */
export function cachedRepositoryServices(fetchImpl = fetch) {
  listed ??= repositoryServices(fetchImpl).catch((error) => {
    listed = null;
    throw error;
  });
  return listed;
}

/** Forget the services asked for (tests). */
export const resetRepositoryServices = () => {
  listed = null;
};

const PROPOSED = 'https://standaarden.open-regels.nl/standards/cprmv/proposed#';
const DCT_IDENTIFIER = 'http://purl.org/dc/terms/identifier';
const PROV_INVALIDATED = 'http://www.w3.org/ns/prov#invalidatedAtTime';

/**
 * The id of a service's latest description version, from the CPRMV API's answer for its lineage
 * (/rules/PS_{organisation code}_{service}). That answer holds the catalog version, which lists
 * the description versions of all its services, so the version is the highest one that
 * cprmvp:describes this service. It is read as Turtle: the JSON view keeps one value of each
 * property, and so names one of the catalog's description versions, not always this service's.
 */
export async function latestDescriptionId(service, fetchImpl = fetch) {
  return (await descriptionVersions(service, fetchImpl)).latest;
}

/**
 * A service's latest valid description version and its invalidated ones, from the same answer:
 * { latest, invalidated }. A version the catalog version states is invalidated
 * (prov:invalidatedAtTime, D6, open-regels/cprmv#118) is never the latest.
 */
export async function descriptionVersions(service, fetchImpl = fetch) {
  const response = await fetchImpl(
    `${apiBase()}/rules/${encodeURIComponent(service.lineage)}?format=turtle`
  );
  if (!response.ok) throw await failure(response, `the description of ${service.title}`);
  const quads = parseTurtle(await response.text());
  const ownId = (iri) => decodeURIComponent(iri.split('/').at(-1));
  const invalidated = quads
    .filter((q) => q.predicate.value === PROV_INVALIDATED)
    .map((q) => ownId(q.subject.value))
    .filter((id) => id.startsWith(`${service.lineage}_`));
  const versions = quads
    .filter((q) => q.predicate.value === `${PROPOSED}describes` && q.object.value === service.iri)
    .map((q) => q.subject.value);
  const ids = quads
    .filter((q) => q.predicate.value === DCT_IDENTIFIER && versions.includes(q.subject.value))
    .map((q) => q.object.value)
    .filter((id) => id.startsWith(`${service.lineage}_`) && !invalidated.includes(id));
  const latest = latestVersion(ids);
  if (!latest) throw new RepositoryError(`the CPRMV API names no description of ${service.title}`);
  return { latest, invalidated };
}

/**
 * A required service as the repository has it: { service, latest, invalidated } with the id of
 * its latest valid description version and of its invalidated ones, or null when the repository
 * does not hold the service.
 */
export async function requiredDescription(iri, fetchImpl = fetch) {
  const service = (await cachedRepositoryServices(fetchImpl)).find((s) => s.iri === iri);
  if (!service) return null;
  return { service, ...(await descriptionVersions(service, fetchImpl)) };
}

/**
 * A newer version of a ruleset taken from another service's package (workflow B), or null: the
 * version of its lineage in that service's latest description version, when the repository
 * lists one other than the ruleset's own. The same ruleset in a later package is no newer: the
 * pin of the required service says which package (Service tab).
 */
export async function newerPackageRuleset(r, { organisation = null, fetchImpl = fetch } = {}) {
  const service = (await cachedRepositoryServices(fetchImpl)).find((s) => s.iri === r.outputOf);
  if (!service) throw new RepositoryError('the repository no longer lists its service');
  const id = latestVersion(service.rulesets.filter((other) => lineageOf(other) === r.lineage));
  if (!id || id === r.id) return null;
  const description = await latestDescriptionId(service, fetchImpl);
  return lookUpPackageRuleset(description, id, { service: service.iri, organisation, fetchImpl });
}

/**
 * A ruleset an opened package refers to: from the package of a required service it is pinned
 * to (`pins`, service → description version), the first that holds it, else by its id. A
 * ruleset taken from another service's package has no answer by its id alone, and a DMN's id
 * can name a deployment instead.
 */
export async function lookUpPinnedRuleset(id, pins, options = {}) {
  for (const [service, description] of Object.entries(pins ?? {})) {
    try {
      return await lookUpPackageRuleset(description, id, { ...options, service });
    } catch {
      // not in this package: try the next
    }
  }
  return lookUpRuleset(id, options);
}
