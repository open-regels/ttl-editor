// The git publisher (PLAN.md, phase 7): Publish writes the service model package to a service
// model repository, as a pull request (D4, D7, D13). The repository is the ground truth; the
// CPRMV API reads it through its git method, and the LDE may index it.
//
// Layout, organisation > service > ruleset:
//   {organisation}/catalogs/{SC id}/catalog.ttl          a whole catalog version
//   {organisation}/services/{service}/{PS id}/…          one version of the description: the package
// Every version is a new folder, so a publish only adds files.
//
// It speaks GitHub's REST API, with a token pasted in the editor for now (fine-grained, limited to
// the repository, kept for the session only); the token's source is the caller's, so a GitHub
// App or a Keycloak-brokered token can take its place later.

import { descriptionVersionId, organisationOf, serviceIri } from '../model';
import { n, parseTurtle, rdf } from '../rdf';
import { wholeCatalogFile } from '../serialize';

const GITHUB_API = 'https://api.github.com';

/** The test repository (PLAN.md, phase 7): test data only. */
export const TEST_REPOSITORY = 'open-regels/service-repository';

export class GitPublishError extends Error {}

/** owner/name from "owner/name" or a github.com URL; null otherwise. */
export function parseRepository(text) {
  const m = /^(?:https:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
    (text ?? '').trim()
  );
  return m ? { owner: m[1], name: m[2] } : null;
}

/** Where a draft's files go in the repository. */
export function repositoryPaths(draft, catalogIdValue) {
  const org = organisationOf(draft);
  return {
    catalogs: `${org.slug}/catalogs`,
    catalog: `${org.slug}/catalogs/${catalogIdValue}/catalog.ttl`,
    versions: `${org.slug}/services/${draft.slug}`,
    version: `${org.slug}/services/${draft.slug}/${descriptionVersionId(draft)}`,
  };
}

async function github(repo, path, { token, method = 'GET', body, raw = false, fetchImpl }) {
  const response = await fetchImpl(`${GITHUB_API}/repos/${repo.owner}/${repo.name}${path}`, {
    method,
    headers: {
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    let message = '';
    try {
      message = (await response.json()).message ?? '';
    } catch {
      // no JSON: the status says enough
    }
    throw new GitPublishError(explain(response.status, message, repo));
  }
  return raw ? response.text() : response.json();
}

function explain(status, message, repo) {
  const where = `${repo.owner}/${repo.name}`;
  if (status === 401) return `GitHub refused the token (401): paste a valid one.`;
  if (status === 403)
    return `The token may not write to ${where} (403): it needs Contents and Pull requests, read and write.`;
  if (status === 409 && /empty/i.test(message))
    return `${where} is empty: give it a first commit, such as a README, then publish again.`;
  return `GitHub answered ${status}${message ? `: ${message}` : ''}.`;
}

/** The names of the folders in a directory of the default branch; none if it does not exist. */
async function folders(repo, path, options) {
  const listing = await github(repo, `/contents/${path}`, options);
  return Array.isArray(listing) ? listing.filter((e) => e.type === 'dir').map((e) => e.name) : [];
}

/**
 * The open pull requests that publish for an organisation: their branch is publish/PS_{code}_….
 * Each adds a catalog version of the organisation, so while one is open, another publish would
 * count the same versions and choose the same catalog id.
 */
async function openPublishes(repo, code, options) {
  const pulls = (await github(repo, '/pulls?state=open&per_page=100', options)) ?? [];
  return pulls.filter((p) => p.head?.ref?.startsWith(`publish/PS_${code}_`));
}

/** Refuses while another publish for the organisation is open (see openPublishes). */
async function refuseWhileOpen(repo, org, options) {
  const open = await openPublishes(repo, org.code, options);
  if (!open.length) return;
  const named = open.map((p) => `#${p.number} (${p.title})`).join(', ');
  const one = open.length === 1;
  throw new GitPublishError(
    `${one ? 'An open pull request already publishes' : 'Open pull requests already publish'} for ${org.name}: ${named}. ${one ? 'It adds' : 'Each adds'} a catalog version, so this publish would choose the same one. Merge or close ${one ? 'it' : 'them'}, then read the repository again.`
  );
}

const VERSION = /_(\d{4}-\d{2}-\d{2})_(\d+)$/;

/** The latest of a list of version ids ({…}_{date}_{index}), by date and then index. */
export function latestVersion(ids) {
  const parsed = ids
    .map((id) => ({ id, m: VERSION.exec(id) }))
    .filter((v) => v.m)
    .map(({ id, m }) => ({ id, date: m[1], index: Number(m[2]) }));
  parsed.sort((a, b) => a.date.localeCompare(b.date) || a.index - b.index);
  return parsed.at(-1)?.id ?? null;
}

/** The next index for a version on a date: one more than the highest already there. */
export function nextIndex(ids, prefix, date) {
  const used = ids
    .filter((id) => id.startsWith(`${prefix}_${date}_`))
    .map((id) => Number(VERSION.exec(id)?.[2] ?? 0));
  return Math.max(0, ...used) + 1;
}

/**
 * A whole catalog version as the repository holds it: its services in order, and the
 * description version of each, by service IRI.
 */
export function readWholeCatalog(id, turtle) {
  const quads = parseTurtle(turtle);
  const catalog = quads.find(
    (q) => q.predicate.equals(rdf.type) && q.object.equals(n('cprmv:ServiceCatalog'))
  )?.subject;
  if (!catalog) throw new GitPublishError(`${id} holds no cprmv:ServiceCatalog.`);
  const object = (s, p) =>
    quads.find((q) => q.subject.equals(s) && q.predicate.equals(typeof p === 'string' ? n(p) : p))
      ?.object;
  const services = [];
  for (let node = object(catalog, 'cprmv:hasPart'); node && !node.equals(rdf.nil);) {
    services.push(object(node, rdf.first).value);
    node = object(node, rdf.rest);
  }
  const descriptions = {};
  for (const q of quads.filter((x) => x.predicate.equals(n('cprmvp:describes')))) {
    const versionId = quads.find(
      (x) => x.subject.equals(q.subject) && x.predicate.equals(n('dct:identifier'))
    )?.object.value;
    descriptions[q.object.value] =
      versionId ?? decodeURIComponent(q.subject.value.split('/').at(-1));
  }
  return { id, services, descriptions };
}

/**
 * What a publish would create, read from the repository: the catalog version it replaces (or
 * none), the new catalog index and description index on the chosen date, and the draft as it
 * would be published.
 */
export async function planPublish(
  draft,
  { repo, token, validFrom, publishedOn, fetchImpl = fetch }
) {
  const options = { token, fetchImpl };
  const org = organisationOf(draft);
  await refuseWhileOpen(repo, org, options);
  const probe = { ...draft, catalog: { ...draft.catalog, validFrom } };
  const paths = repositoryPaths(probe, '');
  const [catalogs, versions] = await Promise.all([
    folders(repo, paths.catalogs, options),
    folders(repo, paths.versions, options),
  ]);
  const previousId = latestVersion(catalogs);
  const previous = previousId
    ? readWholeCatalog(
        previousId,
        (await github(repo, `/contents/${paths.catalogs}/${previousId}/catalog.ttl`, {
          ...options,
          raw: true,
        })) ?? ''
      )
    : null;
  const published = {
    ...draft,
    catalog: {
      validFrom,
      publishedOn,
      index: nextIndex(catalogs, `SC_${org.code}`, validFrom),
      descriptionIndex: nextIndex(versions, `PS_${org.code}_${draft.slug}`, validFrom),
    },
  };
  const own = serviceIri(draft);
  return {
    draft: published,
    previous,
    isChange: Boolean(previous?.services.includes(own)),
    others: (previous?.services ?? []).filter((iri) => iri !== own),
  };
}

const toBlob = (file) =>
  file.kind === 'image'
    ? { content: file.content, encoding: 'base64' }
    : { content: file.content, encoding: 'utf-8' };

/**
 * Publishes: a branch publish/{PS id} with one commit that adds the whole catalog version and
 * the package, and a pull request into the default branch. `files` are packageFiles() of
 * plan.draft. Gives { url, number, branch }.
 */
export async function publishToGit(plan, files, { repo, token, fetchImpl = fetch }) {
  const options = { token, fetchImpl };
  const { draft, previous } = plan;
  const catalogIdValue = `SC_${organisationOf(draft).code}_${draft.catalog.validFrom}_${draft.catalog.index}`;
  const paths = repositoryPaths(draft, catalogIdValue);
  const meta = await github(repo, '', options);
  if (!meta)
    throw new GitPublishError(
      `${repo.owner}/${repo.name} does not exist, or the token may not see it.`
    );
  const base = meta.default_branch;
  const head = await github(repo, `/git/ref/heads/${base}`, options);
  if (!head) throw new GitPublishError(`${repo.owner}/${repo.name} has no branch ${base}.`);
  const parent = await github(repo, `/git/commits/${head.object.sha}`, options);
  // What was read may be out of date: a publish merged, or one opened, since.
  await refuseWhileOpen(repo, organisationOf(draft), options);
  for (const folder of [`${paths.catalogs}/${catalogIdValue}`, paths.version])
    if (await github(repo, `/contents/${folder}?ref=${encodeURIComponent(base)}`, options))
      throw new GitPublishError(
        `${folder.split('/').pop()} was published after the repository was read: read it again.`
      );

  const all = [
    {
      path: paths.catalog,
      kind: 'turtle',
      content: wholeCatalogFile(draft, previous?.services ?? [], previous?.descriptions ?? {}),
    },
    ...files.map((f) => ({ ...f, path: `${paths.version}/${f.path}` })),
  ];
  const tree = [];
  for (const file of all) {
    const blob = await github(repo, '/git/blobs', {
      ...options,
      method: 'POST',
      body: toBlob(file),
    });
    tree.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const newTree = await github(repo, '/git/trees', {
    ...options,
    method: 'POST',
    body: { base_tree: parent.tree.sha, tree },
  });
  const versionId = descriptionVersionId(draft);
  const title = `Publish ${versionId} in ${catalogIdValue}`;
  const commit = await github(repo, '/git/commits', {
    ...options,
    method: 'POST',
    body: {
      message: `${title}\n\n${draft.title.nl || draft.slug}: ${plan.isChange ? 'a new version of its description' : 'a new service'}, valid from ${draft.catalog.validFrom}.`,
      tree: newTree.sha,
      parents: [head.object.sha],
    },
  });
  const branch = `publish/${versionId}`;
  await github(repo, '/git/refs', {
    ...options,
    method: 'POST',
    body: { ref: `refs/heads/${branch}`, sha: commit.sha },
  });
  const pull = await github(repo, '/pulls', {
    ...options,
    method: 'POST',
    body: {
      title,
      head: branch,
      base,
      body: pullRequestBody(plan, catalogIdValue, versionId, paths),
    },
  });
  return { url: pull.html_url, number: pull.number, branch };
}

function pullRequestBody(plan, catalogIdValue, versionId, paths) {
  const { draft, previous } = plan;
  return [
    `A new catalog version, **${catalogIdValue}**, valid from ${draft.catalog.validFrom}${
      previous ? `, replacing ${previous.id}` : ', the first'
    }.`,
    '',
    `- ${draft.title.nl || draft.slug}: ${plan.isChange ? 'a new version of its description' : 'new in this version'}, **${versionId}** (\`${paths.version}/\`).`,
    `- Unchanged: ${plan.others.length ? plan.others.map((iri) => `<${iri}>`).join(', ') : 'no other services'}.`,
    '',
    'Merging publishes it. Every version is a new folder: this pull request only adds files.',
  ].join('\n');
}
