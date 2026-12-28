import { apiBase } from './cprmv';
import { latestPackage, RepositoryError, repositoryServices, serviceFromItem } from './repository';

/** An item of /services, as the CPRMV API lists a service of the repository. */
const item = (slug, name, catalog = 'SC_pv24_2026-03-01_3') => ({
  id: `https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/${slug}/`,
  name,
  type: null,
  register: 'git-service-repository',
  rules: `/rules/${catalog},${slug}`,
  organisation: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
  rulesets: [],
});

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

describe('serviceFromItem', () => {
  test('reads the catalog, the service and the lineage of its descriptions', () => {
    expect(serviceFromItem(item('thuisbatterij', 'Subsidie thuisbatterij'))).toEqual({
      iri: 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/',
      title: 'Subsidie thuisbatterij',
      organisation: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
      catalog: 'SC_pv24_2026-03-01_3',
      slug: 'thuisbatterij',
      lineage: 'PS_pv24_thuisbatterij',
    });
  });

  test('keeps an organisation code with an underscore whole', () => {
    expect(serviceFromItem(item('x', 'X', 'SC_gm_0363_2026-01-01_2')).lineage).toBe('PS_gm_0363_x');
  });

  test('falls back on the slug for a title, and on null for an organisation', () => {
    const bare = { ...item('thuisbatterij', 'unused'), name: undefined, organisation: undefined };
    expect(serviceFromItem(bare)).toMatchObject({ title: 'thuisbatterij', organisation: null });
  });

  test('is null for an item whose rule path is not a catalog service', () => {
    expect(serviceFromItem({ ...item('a', 'A'), rules: '/rules/DSO_123,activity' })).toBeNull();
    expect(serviceFromItem({ id: 'x' })).toBeNull();
  });
});

describe('repositoryServices', () => {
  test('reads every page of the register, sorted by title', async () => {
    const fetchImpl = vi.fn(async (url) =>
      url.includes('page=2')
        ? json({ items: [item('a', 'Alpha')], next: null })
        : json({
            items: [item('z', 'Zeta'), { ...item('b', 'B'), rules: '/rules/other' }],
            next: '/services?register=git-service-repository&page=2&page_size=100',
          })
    );
    const services = await repositoryServices(fetchImpl);
    expect(services.map((s) => s.title)).toEqual(['Alpha', 'Zeta']);
    expect(fetchImpl.mock.calls[0][0]).toBe(
      `${apiBase()}/services?register=git-service-repository&page_size=100`
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  test('reads an answer without items as none', async () => {
    expect(await repositoryServices(async () => json({ next: null }))).toEqual([]);
  });

  test('stops after twenty pages', async () => {
    const fetchImpl = vi.fn(async () => json({ items: [], next: '/services?page=n' }));
    await repositoryServices(fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(20);
  });

  test('says what the API answered when it fails', async () => {
    const promise = repositoryServices(async () => json({ detail: 'ls-remote failed' }, 502));
    await expect(promise).rejects.toThrow(RepositoryError);
    await expect(
      repositoryServices(async () => json({ detail: 'ls-remote failed' }, 502))
    ).rejects.toThrow(
      'the CPRMV API could not give the services of the repository (502: ls-remote failed)'
    );
  });

  test('gives the status alone when the error is not JSON', async () => {
    const fetchImpl = async () => ({
      ok: false,
      status: 500,
      json: async () => {
        throw new SyntaxError('no JSON');
      },
    });
    await expect(repositoryServices(fetchImpl)).rejects.toThrow(
      'the CPRMV API could not give the services of the repository (500)'
    );
  });
});

describe('latestPackage', () => {
  const service = serviceFromItem(item('thuisbatterij', 'Subsidie thuisbatterij'));
  const zip = (headers = {}) => ({
    ok: true,
    status: 200,
    headers: new Headers(headers),
    arrayBuffer: async () => new Uint8Array([80, 75, 3, 4]).buffer,
  });

  test('asks /raw for the lineage and names the zip as the API does', async () => {
    const fetchImpl = vi.fn(async () =>
      zip({
        'Content-Disposition': 'attachment; filename="PS_pv24_thuisbatterij_2026-03-01_3.zip"',
      })
    );
    const { bytes, name } = await latestPackage(service, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith(`${apiBase()}/raw/PS_pv24_thuisbatterij`);
    expect(name).toBe('PS_pv24_thuisbatterij_2026-03-01_3.zip');
    expect([...bytes]).toEqual([80, 75, 3, 4]);
  });

  test('names it by the lineage when the API gives no file name', async () => {
    expect((await latestPackage(service, async () => zip())).name).toBe(
      'PS_pv24_thuisbatterij.zip'
    );
  });

  test('says when the API has no package', async () => {
    await expect(
      latestPackage(service, async () => json({ detail: 'not found' }, 404))
    ).rejects.toThrow(
      'the CPRMV API could not give the package of Subsidie thuisbatterij (404: not found)'
    );
  });
});
