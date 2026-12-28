// The service model repository, read through the CPRMV API (PLAN.md, phase 7, batch 3): the
// services it holds, and the package of a service's latest description version. The CPRMV
// method git-service-repository serves both (open-regels/cprmv#113), so reading needs no
// GitHub token; only Publish, which writes, does.

import { apiBase } from './cprmv';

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
