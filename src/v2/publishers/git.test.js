import { exampleDraft } from '../fixtures/example';
import { fakeGithub } from '../fixtures/fakeGithub';
import { packageFiles } from '../package';
import { wholeCatalogFile } from '../serialize';
import {
  invalidateInGit,
  invalidationCatalogFile,
  latestVersion,
  nextIndex,
  parseRepository,
  planInvalidation,
  planPublish,
  publishToGit,
  readDescriptionVersions,
  readWholeCatalog,
  repositoryPaths,
} from './git';

const repo = { owner: 'open-regels', name: 'service-repository' };
const OWN = 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/';
const OTHER = 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen/';
const options = (fake) => ({
  repo,
  token: 'secret',
  validFrom: '2027-01-01',
  publishedOn: '2026-12-28',
  fetchImpl: fake.fetchImpl,
});

/** A repository whose latest catalog version lists another service and this one. */
function publishedBefore() {
  const draft = exampleDraft();
  draft.catalog = {
    validFrom: '2026-06-01',
    publishedOn: '2026-05-20',
    index: 1,
    descriptionIndex: 1,
  };
  return {
    'flevoland/catalogs/SC_pv24_2026-01-15_1/catalog.ttl': 'not read: an older version',
    'flevoland/catalogs/SC_pv24_2026-06-01_1/catalog.ttl': wholeCatalogFile(draft, [OTHER, OWN], {
      [OTHER]: 'PS_pv24_zonnepanelen_2026-01-15_1',
    }),
    'flevoland/services/thuisbatterij/PS_pv24_thuisbatterij_2027-01-01_1/manifest.ttl': '',
  };
}

describe('the repository', () => {
  test('is named as owner/name or by its GitHub URL', () => {
    expect(parseRepository('open-regels/service-repository')).toEqual(repo);
    expect(parseRepository('https://github.com/open-regels/service-repository.git')).toEqual(repo);
    expect(parseRepository('service-repository')).toBeNull();
    expect(parseRepository(undefined)).toBeNull();
  });

  test('holds organisation > service > version', () => {
    expect(repositoryPaths(exampleDraft(), 'SC_pv24_2026-03-01_1')).toEqual({
      catalogs: 'flevoland/catalogs',
      catalog: 'flevoland/catalogs/SC_pv24_2026-03-01_1/catalog.ttl',
      versions: 'flevoland/services/thuisbatterij',
      version: 'flevoland/services/thuisbatterij/PS_pv24_thuisbatterij_2026-03-01_1',
    });
  });

  test('versions sort by date, then index; the next index follows the highest on a date', () => {
    const ids = ['SC_x_2026-06-01_2', 'SC_x_2026-06-01_10', 'SC_x_2026-01-01_3', 'README'];
    expect(latestVersion(ids)).toBe('SC_x_2026-06-01_10');
    expect(latestVersion([])).toBeNull();
    expect(nextIndex(ids, 'SC_x', '2026-06-01')).toBe(11);
    expect(nextIndex(ids, 'SC_x', '2027-01-01')).toBe(1);
  });

  test('a whole catalog gives its services in order, and their description versions', () => {
    const files = publishedBefore();
    const catalog = readWholeCatalog(
      'SC_pv24_2026-06-01_1',
      files['flevoland/catalogs/SC_pv24_2026-06-01_1/catalog.ttl']
    );
    expect(catalog.services).toEqual([OTHER, OWN]);
    expect(catalog.descriptions).toEqual({
      [OTHER]: 'PS_pv24_zonnepanelen_2026-01-15_1',
      [OWN]: 'PS_pv24_thuisbatterij_2026-06-01_1',
    });
    expect(() => readWholeCatalog('SC_x', '<a> <b> <c> .')).toThrow(
      /holds no cprmv:ServiceCatalog/
    );
  });
});

describe('planPublish', () => {
  test('a change: the latest catalog version is replaced, the others carried', async () => {
    const fake = fakeGithub({ files: publishedBefore() });
    const plan = await planPublish(exampleDraft(), options(fake));
    expect(plan.previous.id).toBe('SC_pv24_2026-06-01_1');
    expect(plan.isChange).toBe(true);
    expect(plan.others).toEqual([OTHER]);
    // a description version on that date exists already
    expect(plan.draft.catalog).toEqual({
      validFrom: '2027-01-01',
      publishedOn: '2026-12-28',
      index: 1,
      descriptionIndex: 2,
    });
    expect(fake.calls[0].headers.Authorization).toBe('Bearer secret');
  });

  test('an empty organisation: the first version', async () => {
    const plan = await planPublish(exampleDraft(), options(fakeGithub()));
    expect(plan.previous).toBeNull();
    expect(plan.isChange).toBe(false);
    expect(plan.others).toEqual([]);
  });

  test.each([
    [401, /refused the token/],
    [403, /may not write to open-regels\/service-repository/],
    [500, /GitHub answered 500: refused/],
  ])('GitHub answering %i is explained', async (status, message) => {
    await expect(planPublish(exampleDraft(), options(fakeGithub({ status })))).rejects.toThrow(
      message
    );
  });

  test('an answer without JSON still gives the status', async () => {
    const fetchImpl = async () => ({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('not JSON');
      },
    });
    await expect(planPublish(exampleDraft(), { ...options({}), fetchImpl })).rejects.toThrow(
      'GitHub answered 502.'
    );
  });
});

describe('publishToGit', () => {
  test('adds the whole catalog version and the package in one branch, and opens a pull request', async () => {
    const fake = fakeGithub({ files: publishedBefore() });
    const plan = await planPublish(exampleDraft(), options(fake));
    const files = packageFiles(plan.draft);
    const pull = await publishToGit(plan, files, options(fake));
    expect(pull).toEqual({
      url: 'https://github.com/open-regels/service-repository/pull/1',
      number: 1,
      branch: 'publish/PS_pv24_thuisbatterij_2027-01-01_2',
    });
    const version = 'flevoland/services/thuisbatterij/PS_pv24_thuisbatterij_2027-01-01_2';
    expect(Object.keys(fake.created)).toEqual([
      'flevoland/catalogs/SC_pv24_2027-01-01_1/catalog.ttl',
      ...files.map((f) => `${version}/${f.path}`),
    ]);
    // the other service is carried with its description version, in its place
    const catalog = readWholeCatalog(
      'SC_pv24_2027-01-01_1',
      fake.created['flevoland/catalogs/SC_pv24_2027-01-01_1/catalog.ttl'].content
    );
    expect(catalog.services).toEqual([OTHER, OWN]);
    expect(catalog.descriptions[OTHER]).toBe('PS_pv24_zonnepanelen_2026-01-15_1');
    expect(catalog.descriptions[OWN]).toBe('PS_pv24_thuisbatterij_2027-01-01_2');

    const pr = fake.calls.find((c) => c.path === '/pulls' && c.method === 'POST').body;
    expect(pr).toMatchObject({
      title: 'Publish PS_pv24_thuisbatterij_2027-01-01_2 in SC_pv24_2027-01-01_1',
      head: 'publish/PS_pv24_thuisbatterij_2027-01-01_2',
      base: 'main',
    });
    expect(pr.body).toContain('replacing SC_pv24_2026-06-01_1');
    expect(pr.body).toContain(`Unchanged: <${OTHER}>`);
    expect(
      fake.calls.find((c) => c.path === '/git/commits' && c.method === 'POST').body
    ).toMatchObject({ parents: ['commit0'], tree: 'tree1' });
  });

  test('a first version, with an image as base64', async () => {
    const fake = fakeGithub();
    const plan = await planPublish(exampleDraft(), options(fake));
    const files = [
      ...packageFiles(plan.draft),
      { path: 'logo.png', kind: 'image', content: btoa('PNG') },
    ];
    await publishToGit(plan, files, options(fake));
    const version = 'flevoland/services/thuisbatterij/PS_pv24_thuisbatterij_2027-01-01_1';
    expect(fake.created[`${version}/logo.png`]).toEqual({
      content: btoa('PNG'),
      encoding: 'base64',
    });
    const pr = fake.calls.find((c) => c.path === '/pulls' && c.method === 'POST').body.body;
    expect(pr).toContain(', the first.');
    expect(pr).toContain('Unchanged: no other services.');
    expect(pr).toContain('new in this version');
  });

  test('an empty repository, or one the token cannot see, is said so', async () => {
    const plan = await planPublish(exampleDraft(), options(fakeGithub()));
    await expect(publishToGit(plan, [], options(fakeGithub({ empty: true })))).rejects.toThrow(
      /is empty: give it a first commit/
    );
    await expect(publishToGit(plan, [], options(fakeGithub({ missing: true })))).rejects.toThrow(
      /does not exist, or the token may not see it/
    );
  });

  test('a branch that is not there is said so', async () => {
    const plan = await planPublish(exampleDraft(), options(fakeGithub()));
    const fake = fakeGithub();
    const fetchImpl = async (url, init) =>
      url.endsWith('/git/ref/heads/main')
        ? { ok: false, status: 404, json: async () => ({}) }
        : fake.fetchImpl(url, init);
    await expect(publishToGit(plan, [], { ...options(fake), fetchImpl })).rejects.toThrow(
      'open-regels/service-repository has no branch main.'
    );
  });

  const pull = (number, versionId) => ({
    number,
    title: `Publish ${versionId}`,
    head: { ref: `publish/${versionId}` },
  });

  test('is refused while another publish for the organisation is open', async () => {
    const fake = fakeGithub({
      files: publishedBefore(),
      pulls: [pull(6, 'PS_pv24_thuisbatterij_2026-03-01_5')],
    });
    await expect(planPublish(exampleDraft(), options(fake))).rejects.toThrow(
      'An open pull request already publishes for Provincie Flevoland: #6 (Publish PS_pv24_thuisbatterij_2026-03-01_5). It adds a catalog version, so this publish would choose the same one. Merge or close it, then read the repository again.'
    );
  });

  test('names each open publish when there are several', async () => {
    const fake = fakeGithub({
      pulls: [pull(6, 'PS_pv24_a_2026-03-01_1'), pull(7, 'PS_pv24_b_2026-03-01_1')],
    });
    await expect(planPublish(exampleDraft(), options(fake))).rejects.toThrow(
      /^Open pull requests already publish for .*#6 .*#7 .*Each adds a catalog version.*Merge or close them/
    );
  });

  test('another organisation’s publish, or another pull request, does not stop it', async () => {
    const fake = fakeGithub({
      pulls: [
        pull(8, 'PS_gm0363_parkeren_2026-03-01_1'),
        { number: 9, title: 'Fix the README', head: { ref: 'docs/readme' } },
      ],
    });
    await expect(planPublish(exampleDraft(), options(fake))).resolves.toBeTruthy();
  });

  test('is refused when a publish was opened after the repository was read', async () => {
    const fake = fakeGithub({ files: publishedBefore() });
    const plan = await planPublish(exampleDraft(), options(fake));
    fake.pulls.push(pull(6, 'PS_pv24_thuisbatterij_2026-03-01_5'));
    await expect(publishToGit(plan, [], options(fake))).rejects.toThrow(
      /An open pull request already publishes for Provincie Flevoland: #6/
    );
    expect(fake.calls.some((c) => c.path === '/git/blobs')).toBe(false);
  });

  test('is refused when its catalog version was merged after the repository was read', async () => {
    const files = publishedBefore();
    const fake = fakeGithub({ files });
    const plan = await planPublish(exampleDraft(), options(fake));
    files['flevoland/catalogs/SC_pv24_2027-01-01_1/catalog.ttl'] = 'merged meanwhile';
    await expect(publishToGit(plan, [], options(fake))).rejects.toThrow(
      'SC_pv24_2027-01-01_1 was published after the repository was read: read it again.'
    );
  });

  test('is refused when its description version was merged after the repository was read', async () => {
    const files = publishedBefore();
    const fake = fakeGithub({ files });
    const plan = await planPublish(exampleDraft(), options(fake));
    files['flevoland/services/thuisbatterij/PS_pv24_thuisbatterij_2027-01-01_2/manifest.ttl'] =
      'merged meanwhile';
    await expect(publishToGit(plan, [], options(fake))).rejects.toThrow(
      'PS_pv24_thuisbatterij_2027-01-01_2 was published after the repository was read'
    );
  });

  test('the fake knows only what the publisher asks', async () => {
    const { fetchImpl } = fakeGithub();
    const response = await fetchImpl('https://api.github.com/repos/o/r/issues');
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('does not know GET /issues');
  });
});

describe('invalidating a description version (D6, open-regels/cprmv#118)', () => {
  const PS = (i) => `PS_pv24_thuisbatterij_2026-03-01_${i}`;
  const AT = '2026-12-28T12:00:00.000Z';
  /** Thuisbatterij has versions 1 to 3; the latest catalog version holds version 3. */
  function threeVersions(invalidations = {}, own = PS(3)) {
    const draft = exampleDraft();
    draft.catalog = {
      validFrom: '2026-03-01',
      publishedOn: '2026-12-20',
      index: 6,
      descriptionIndex: 3,
    };
    const files = {
      'flevoland/catalogs/SC_pv24_2026-03-01_5/catalog.ttl': 'not read: an older version',
      'flevoland/catalogs/SC_pv24_2026-03-01_6/catalog.ttl': wholeCatalogFile(
        draft,
        [OWN, OTHER],
        { [OTHER]: 'PS_pv24_zonnepanelen_2026-01-15_1' },
        { invalidations, own }
      ),
    };
    for (const i of [1, 2, 3]) files[`flevoland/services/thuisbatterij/${PS(i)}/manifest.ttl`] = '';
    return files;
  }
  const read = (files) => readDescriptionVersions(exampleDraft(), options(fakeGithub({ files })));
  const invalidate = async (files, versionId, reason = 'Published without its decision model.') =>
    planInvalidation(exampleDraft(), await read(files), {
      versionId,
      reason,
      at: AT,
      publishedOn: '2026-12-28',
    });

  test('the versions are read newest first, with the one the catalog holds', async () => {
    const { versions, previous } = await read(threeVersions({ [PS(1)]: { at: AT, reason: null } }));
    expect(versions).toEqual([
      { id: PS(3), invalidated: false, current: true },
      { id: PS(2), invalidated: false, current: false },
      { id: PS(1), invalidated: true, current: false },
    ]);
    expect(previous.id).toBe('SC_pv24_2026-03-01_6');
    expect(previous.invalidations).toEqual({ [PS(1)]: { at: AT, reason: null } });
  });

  test('a service with no catalog version yet is said so', async () => {
    await expect(read({})).rejects.toThrow(
      'Provincie Flevoland has no catalog version in open-regels/service-repository.'
    );
  });

  test('the version the catalog holds: the service goes back to the version before it', async () => {
    const plan = await invalidate(threeVersions(), PS(3));
    expect(plan.fallback).toBe(PS(2));
    // the next catalog version, valid from the same date as the latest
    expect(plan.draft.catalog).toMatchObject({ validFrom: '2026-03-01', index: 7 });
    const turtle = invalidationCatalogFile(plan).replace(/\s+/g, ' ');
    expect(turtle).toContain(
      `<https://cprmv.open-regels.nl/rules/${PS(2)}> cprmvp:describes <${OWN}>`
    );
    expect(turtle).toContain(
      `<https://cprmv.open-regels.nl/rules/${PS(3)}> prov:invalidatedAtTime "${AT}"^^xsd:dateTime ; dct:description "Published without its decision model."@en`
    );
    expect(turtle).not.toContain(`${PS(3)}> cprmvp:describes`);
  });

  test('an older version: the service keeps the one the catalog holds', async () => {
    const plan = await invalidate(threeVersions(), PS(2));
    expect(plan.fallback).toBe(PS(3));
  });

  test('earlier invalidations are skipped, and carried on', async () => {
    const plan = await invalidate(threeVersions({ [PS(2)]: { at: AT, reason: null } }), PS(3));
    expect(plan.fallback).toBe(PS(1));
    expect(Object.keys(plan.invalidations)).toEqual([PS(2), PS(3)]);
  });

  test('its last valid version: the service leaves the catalog', async () => {
    const files = threeVersions({
      [PS(1)]: { at: AT, reason: null },
      [PS(2)]: { at: AT, reason: null },
    });
    const plan = await invalidate(files, PS(3));
    expect(plan.fallback).toBeNull();
    const turtle = invalidationCatalogFile(plan);
    expect(turtle).toContain(`cprmv:hasPart ( <${OTHER}> )`);
  });

  test('refuses a version that is invalidated already, or is not this service’s', async () => {
    await expect(
      invalidate(threeVersions({ [PS(3)]: { at: AT, reason: null } }), PS(3))
    ).rejects.toThrow(`${PS(3)} is invalidated already.`);
    await expect(invalidate(threeVersions(), 'PS_pv24_other_2026-01-01_1')).rejects.toThrow(
      'PS_pv24_other_2026-01-01_1 is not a version of this service.'
    );
  });

  test('opens a pull request that adds the next catalog version only', async () => {
    const files = threeVersions();
    const plan = await invalidate(files, PS(3));
    const fake = fakeGithub({ files });
    const pull = await invalidateInGit(plan, options(fake));
    expect(pull.branch).toBe(`publish/${PS(3)}-invalidated`);
    expect(Object.keys(fake.created)).toEqual([
      'flevoland/catalogs/SC_pv24_2026-03-01_7/catalog.ttl',
    ]);
    const request = fake.calls.find((c) => c.path === '/pulls' && c.method === 'POST').body;
    expect(request.title).toBe(`Invalidate ${PS(3)} in SC_pv24_2026-03-01_7`);
    expect(request.body).toContain('Subsidie thuisbatterij is described by');
    expect(request.body).toContain(PS(2));
    // an open invalidation counts as an open publish for the organisation
    fake.pulls.push({ number: 9, title: request.title, head: { ref: request.head } });
    await expect(readDescriptionVersions(exampleDraft(), options(fake))).rejects.toThrow(
      /#9 \(Invalidate/
    );
  });

  test('its pull request says when the service leaves the catalog', async () => {
    const files = threeVersions({
      [PS(1)]: { at: AT, reason: null },
      [PS(2)]: { at: AT, reason: null },
    });
    const plan = await invalidate(files, PS(3), '');
    const fake = fakeGithub({ files });
    await invalidateInGit(plan, options(fake));
    const request = fake.calls.find((c) => c.path === '/pulls' && c.method === 'POST').body;
    expect(request.body).toContain('has no valid version left, so it leaves the catalog');
    expect(request.body).toContain(
      'is invalidated (`prov:invalidatedAtTime`, open-regels/cprmv#118).'
    );
  });

  test('a later publish carries the invalidations on', async () => {
    const files = threeVersions({ [PS(2)]: { at: AT, reason: 'wrong' } });
    const fake = fakeGithub({ files });
    const plan = await planPublish(exampleDraft(), options(fake));
    await publishToGit(plan, [], options(fake));
    const catalog = Object.entries(fake.created).find(([path]) => path.includes('/catalogs/'))[1];
    expect(catalog.content).toContain('prov:invalidatedAtTime');
    expect(readWholeCatalog('x', catalog.content).invalidations).toEqual({
      [PS(2)]: { at: AT, reason: 'wrong' },
    });
  });
});
