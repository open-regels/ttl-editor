import { fakeGithub } from '../fixtures/fakeGithub';
import { exampleDraft } from '../model';
import { packageFiles } from '../package';
import { wholeCatalogFile } from '../serialize';
import {
  latestVersion,
  nextIndex,
  parseRepository,
  planPublish,
  publishToGit,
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
