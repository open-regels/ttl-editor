import { apiBase, lookUpPackageRuleset, lookUpRuleset } from './cprmv';
import {
  cachedRepositoryServices,
  descriptionVersions,
  latestDescriptionId,
  latestPackage,
  lookUpPinnedRuleset,
  newerPackageRuleset,
  organisationNames,
  RepositoryError,
  repositoryServices,
  requiredDescription,
  resetRepositoryServices,
  serviceFromItem,
} from './repository';

// setupTests.js mocks requiredDescription for the other tests; here it is the real one.
vi.unmock('./repository');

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
      rulesets: [],
    });
  });

  test('keeps an organisation code with an underscore whole', () => {
    expect(serviceFromItem(item('x', 'X', 'SC_gm_0363_2026-01-01_2')).lineage).toBe('PS_gm_0363_x');
  });

  test('falls back on the slug for a title, on null for an organisation, and on no rulesets', () => {
    const bare = {
      ...item('thuisbatterij', 'unused'),
      name: undefined,
      organisation: undefined,
      rulesets: undefined,
    };
    expect(serviceFromItem(bare)).toMatchObject({
      title: 'thuisbatterij',
      organisation: null,
      rulesets: [],
    });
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

describe('organisationNames', () => {
  test('names each organisation once, as the register does, and leaves out what it cannot', async () => {
    const pv24 = 'https://identifier.overheid.nl/tooi/id/provincie/pv24';
    const gm0363 = 'https://identifier.overheid.nl/tooi/id/gemeente/gm0363';
    const fetchImpl = vi.fn(async (url) => {
      if (url.includes(encodeURIComponent(pv24)))
        return json({ items: [{ id: pv24, name: 'Provincie Flevoland' }] });
      if (url.includes(encodeURIComponent(gm0363))) return json({ items: [] });
      if (url.includes('down')) throw new Error('offline');
      return json({ detail: 'bad' }, 500);
    });
    expect(
      await organisationNames([pv24, pv24, gm0363, null, 'https://down/', 'https://x/'], fetchImpl)
    ).toEqual({ [pv24]: 'Provincie Flevoland' });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(fetchImpl.mock.calls[0][0]).toBe(
      `${apiBase()}/organisations?register=roo-catalogus&id=${encodeURIComponent(pv24)}`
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

const ORG = 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland';
/** The CPRMV API's Turtle answer for a lineage: a catalog version and its description versions. */
const catalogAnswer = (...versions) => {
  const node = ([id, slug]) =>
    `<https://cprmv.open-regels.nl/rules/${id}> a cprmvp:ServiceDescription ; dct:identifier "${id}" ; cprmvp:describes <${ORG}/${slug}/> .`;
  const text = [
    '@prefix cprmvp: <https://standaarden.open-regels.nl/standards/cprmv/proposed#> .',
    '@prefix dct: <http://purl.org/dc/terms/> .',
    `<https://cprmv.open-regels.nl/rules/SC_pv24_2026-03-01_6> cprmvp:hasServiceDescription ${versions
      .map(([id]) => `<https://cprmv.open-regels.nl/rules/${id}>`)
      .join(' , ')} .`,
    ...versions.map(node),
  ].join('\n');
  return { ok: true, status: 200, text: async () => text };
};

describe('latestDescriptionId', () => {
  const service = serviceFromItem(item('thuisbatterij', 'Subsidie thuisbatterij'));

  test('is the highest version that describes the service, asked as Turtle', async () => {
    const fetchImpl = vi.fn(async () =>
      catalogAnswer(
        // another service whose name starts with this one's, as the JSON view gave
        ['PS_pv24_thuisbatterij2test_2026-03-01_1', 'thuisbatterij2test'],
        ['PS_pv24_thuisbatterij_2026-03-01_5', 'thuisbatterij'],
        ['PS_pv24_thuisbatterij_2026-03-01_4', 'thuisbatterij']
      )
    );
    expect(await latestDescriptionId(service, fetchImpl)).toBe(
      'PS_pv24_thuisbatterij_2026-03-01_5'
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      `${apiBase()}/rules/PS_pv24_thuisbatterij?format=turtle`
    );
  });

  test('skips a version the catalog version states is invalidated', async () => {
    const answer = catalogAnswer(
      ['PS_pv24_thuisbatterij_2026-03-01_5', 'thuisbatterij'],
      ['PS_pv24_thuisbatterij_2026-03-01_4', 'thuisbatterij']
    );
    const text = `${await answer.text()}\n<https://cprmv.open-regels.nl/rules/PS_pv24_thuisbatterij_2026-03-01_5> <http://www.w3.org/ns/prov#invalidatedAtTime> "2026-12-28T12:00:00Z" .`;
    const found = await descriptionVersions(service, async () => ({
      ...answer,
      text: async () => text,
    }));
    expect(found).toEqual({
      latest: 'PS_pv24_thuisbatterij_2026-03-01_4',
      invalidated: ['PS_pv24_thuisbatterij_2026-03-01_5'],
    });
  });

  test('says when no version describes the service, rather than give another one', async () => {
    const answer = catalogAnswer(['PS_pv24_thuisbatterij2test_2026-03-01_1', 'thuisbatterij2test']);
    await expect(latestDescriptionId(service, async () => answer)).rejects.toThrow(
      'the CPRMV API names no description of Subsidie thuisbatterij'
    );
  });

  test('says what the API answered when it fails', async () => {
    await expect(
      latestDescriptionId(service, async () => json({ detail: 'no such lineage' }, 404))
    ).rejects.toThrow(
      'the CPRMV API could not give the description of Subsidie thuisbatterij (404: no such lineage)'
    );
  });
});

describe('requiredDescription', () => {
  const THUISBATTERIJ = item('thuisbatterij', 'Subsidie thuisbatterij');
  const answering = () =>
    vi.fn(async (url) =>
      url.includes('/services?')
        ? json({ items: [THUISBATTERIJ], next: null })
        : catalogAnswer(['PS_pv24_thuisbatterij_2026-03-01_4', 'thuisbatterij'])
    );
  beforeEach(resetRepositoryServices);

  test('gives the latest version of a service the repository holds', async () => {
    const found = await requiredDescription(THUISBATTERIJ.id, answering());
    expect(found.latest).toBe('PS_pv24_thuisbatterij_2026-03-01_4');
    expect(found.service.lineage).toBe('PS_pv24_thuisbatterij');
  });

  test('is null for a service the repository does not hold', async () => {
    expect(await requiredDescription('https://example.org/other/', answering())).toBeNull();
  });

  test('asks for the services once while the page is open', async () => {
    const fetchImpl = answering();
    await requiredDescription(THUISBATTERIJ.id, fetchImpl);
    await requiredDescription('https://example.org/other/', fetchImpl);
    expect(fetchImpl.mock.calls.filter(([url]) => url.includes('/services?'))).toHaveLength(1);
  });

  test('asks again after a failure', async () => {
    const failing = async () => json({ detail: 'down' }, 502);
    await expect(cachedRepositoryServices(failing)).rejects.toThrow('502: down');
    expect(await cachedRepositoryServices(answering())).toHaveLength(1);
  });
});

describe('newerPackageRuleset', () => {
  const OLD = 'DMN1.3_SubsidieConstantenThuisbatterij_2026-12-16_26';
  const NEW = 'DMN1.3_SubsidieConstantenThuisbatterij_2026-12-16_27';
  const THUISBATTERIJ = {
    ...item('thuisbatterij', 'Subsidie thuisbatterij'),
    rulesets: [NEW, 'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1'],
  };
  const taken = (id) => ({
    id,
    lineage: 'DMN1.3_SubsidieConstantenThuisbatterij',
    outputOf: THUISBATTERIJ.id,
    fromPackage: 'PS_pv24_thuisbatterij_2026-03-01_4',
  });
  const answering = () =>
    vi.fn(async (url) =>
      url.includes('/services?')
        ? json({ items: [THUISBATTERIJ], next: null })
        : catalogAnswer(['PS_pv24_thuisbatterij_2026-03-01_5', 'thuisbatterij'])
    );
  beforeEach(resetRepositoryServices);

  test('is the version of its lineage in the service’s latest package', async () => {
    lookUpPackageRuleset.mockResolvedValueOnce({ id: NEW });
    const fetchImpl = answering();
    expect(await newerPackageRuleset(taken(OLD), { fetchImpl })).toEqual({ id: NEW });
    expect(lookUpPackageRuleset).toHaveBeenCalledWith('PS_pv24_thuisbatterij_2026-03-01_5', NEW, {
      service: THUISBATTERIJ.id,
      organisation: null,
      fetchImpl,
    });
  });

  test('is none when the latest package holds the same version', async () => {
    expect(await newerPackageRuleset(taken(NEW), { fetchImpl: answering() })).toBeNull();
  });

  test('is none when the latest package holds no version of its lineage', async () => {
    const other = { ...taken(OLD), lineage: 'DMN1.3_Elders' };
    expect(await newerPackageRuleset(other, { fetchImpl: answering() })).toBeNull();
  });

  test('says when the repository no longer lists its service', async () => {
    const gone = { ...taken(OLD), outputOf: 'https://example.org/gone/' };
    await expect(newerPackageRuleset(gone, { fetchImpl: answering() })).rejects.toThrow(
      'the repository no longer lists its service'
    );
  });
});

describe('lookUpPinnedRuleset', () => {
  const ZON = 'https://example.org/zon/';
  const WIND = 'https://example.org/wind/';
  const pins = { [ZON]: 'PS_pv24_zon_2026-01-01_2', [WIND]: 'PS_pv24_wind_2026-01-01_1' };

  test('is found in the first pinned package that holds it', async () => {
    lookUpPackageRuleset
      .mockRejectedValueOnce(new Error('not here'))
      .mockResolvedValueOnce({ id: 'X', fromPackage: 'PS_pv24_wind_2026-01-01_1' });
    const found = await lookUpPinnedRuleset('X', pins, { organisation: null });
    expect(found.fromPackage).toBe('PS_pv24_wind_2026-01-01_1');
    expect(lookUpPackageRuleset).toHaveBeenLastCalledWith('PS_pv24_wind_2026-01-01_1', 'X', {
      organisation: null,
      service: WIND,
    });
    expect(lookUpRuleset).not.toHaveBeenCalledWith('X', expect.anything());
  });

  test('is asked by its id when no pinned package holds it, or there are no pins', async () => {
    lookUpRuleset.mockResolvedValueOnce({ id: 'CVDR1_1' }).mockResolvedValueOnce({ id: 'CVDR2_1' });
    expect(await lookUpPinnedRuleset('CVDR1_1', pins, { organisation: null })).toEqual({
      id: 'CVDR1_1',
    });
    expect(await lookUpPinnedRuleset('CVDR2_1', undefined)).toEqual({ id: 'CVDR2_1' });
    expect(lookUpRuleset).toHaveBeenCalledWith('CVDR1_1', { organisation: null });
  });
});
