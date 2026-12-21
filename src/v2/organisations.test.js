import {
  describeOrganisation,
  governmentLevel,
  partsOfIri,
  ROO_API,
  searchOrganisations,
  searchQuery,
  slugOf,
  sparqlString,
  TOOI_SPARQL,
} from './organisations';

// setupTests.js answers from the fixtures; this file tests the real module, with fetch stubbed.
vi.unmock('./organisations');

const PV24 = 'https://identifier.overheid.nl/tooi/id/provincie/pv24';
const GM0344 = 'https://identifier.overheid.nl/tooi/id/gemeente/gm0344';

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const binding = (uri, label, short) => ({
  uri: { type: 'uri', value: uri },
  label: { type: 'literal', value: label },
  ...(short ? { short: { type: 'literal', value: short } } : {}),
});
const sparql = (...bindings) => json({ results: { bindings } });

describe('the organisation search', () => {
  test('asks TOOI for organisations by name or code, leaving out dissolved ones', async () => {
    const fetchImpl = vi.fn(async () =>
      sparql(
        binding(GM0344, 'gemeente Utrecht', 'Utrecht'),
        binding(GM0344, 'gemeente Utrecht', 'Utrecht'),
        binding(PV24, 'provincie Flevoland')
      )
    );
    const hits = await searchOrganisations('  Utrecht ', { fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(TOOI_SPARQL);
    expect(init.method).toBe('POST');
    const query = new URLSearchParams(init.body).get('query');
    expect(query).toContain('CONTAINS(LCASE(STR(?label)), "utrecht")');
    expect(query).toContain('FILTER NOT EXISTS { ?uri tooiont:einddatum ?end }');
    // the same organisation once, with its name capitalised, its kind and code from its IRI
    expect(hits).toEqual([
      {
        iri: GM0344,
        code: 'gm0344',
        type: 'gemeente',
        name: 'Gemeente Utrecht',
        slug: 'utrecht',
        level: 'Municipal',
      },
      {
        iri: PV24,
        code: 'pv24',
        type: 'provincie',
        name: 'Provincie Flevoland',
        slug: 'provincie-flevoland',
        level: 'Provincial',
      },
    ]);
  });

  test('does not search for less than two characters', async () => {
    const fetchImpl = vi.fn();
    expect(await searchOrganisations(' u ', { fetchImpl })).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('says when TOOI does not answer', async () => {
    await expect(
      searchOrganisations('utrecht', { fetchImpl: async () => json({}, 503) })
    ).rejects.toThrow('TOOI answered 503');
  });

  test('what the user types can never end the SPARQL string', () => {
    expect(sparqlString('a"b\\c\nd\re')).toBe('"a\\"b\\\\c\\nd\\re"');
    expect(searchQuery('x") } DROP ALL #')).toContain('"x\\") } drop all #"');
  });
});

describe('the organisation description', () => {
  const hit = {
    iri: GM0344,
    code: 'gm0344',
    type: 'gemeente',
    name: 'Gemeente Utrecht',
    slug: 'utrecht',
  };
  const answering = (details, contact) =>
    vi.fn(async (url) => (url.endsWith('/contact') ? contact : details));

  test('takes the name and the general website from ROO, by TOOI IRI', async () => {
    const fetchImpl = answering(
      json({
        label: 'gemeente Utrecht',
        organisatiecode: 'gm0344',
        voorkeursnaamExclSoort: 'Utrecht',
      }),
      json({
        internetadressen: [
          { url: 'https://www.utrecht.nl/en', label: 'english' },
          { url: 'https://www.utrecht.nl', label: 'algemeen' },
        ],
      })
    );
    expect(await describeOrganisation(hit, { fetchImpl })).toEqual({
      iri: GM0344,
      code: 'gm0344',
      name: 'Gemeente Utrecht',
      type: 'gemeente',
      slug: 'utrecht',
      homepage: 'https://www.utrecht.nl',
      spatial: ['http://publications.europa.eu/resource/authority/country/NLD'],
    });
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      `${ROO_API}/${encodeURIComponent(GM0344)}`,
      `${ROO_API}/${encodeURIComponent(GM0344)}/contact`,
    ]);
  });

  test('falls back to the first website, and to the official name', async () => {
    const org = await describeOrganisation(hit, {
      fetchImpl: answering(
        json({ label: 'gemeente Utrecht', officieleNaamExclSoort: "'s-Hertogenbosch" }),
        json({ internetadressen: [{ url: 'https://example.nl', label: 'other' }] })
      ),
    });
    expect(org).toMatchObject({ homepage: 'https://example.nl', slug: 's-hertogenbosch' });
  });

  test('an organisation ROO does not know is described by the search hit alone', async () => {
    const org = await describeOrganisation(hit, {
      fetchImpl: answering(json({}, 404), json({}, 404)),
    });
    expect(org).toMatchObject({ name: 'Gemeente Utrecht', code: 'gm0344', homepage: null });
  });

  test('a record ROO refuses (403) is the search hit, with the homepage from /contact', async () => {
    const org = await describeOrganisation(hit, {
      fetchImpl: answering(
        json({}, 403),
        json({ internetadressen: [{ url: 'https://www.utrecht.nl', label: 'algemeen' }] })
      ),
    });
    expect(org).toEqual({
      iri: GM0344,
      code: 'gm0344',
      name: 'Gemeente Utrecht',
      type: 'gemeente',
      slug: 'utrecht',
      homepage: 'https://www.utrecht.nl',
      spatial: ['http://publications.europa.eu/resource/authority/country/NLD'],
    });
  });

  test('ROO without websites gives no homepage', async () => {
    const org = await describeOrganisation(hit, {
      fetchImpl: answering(json({ label: 'gemeente Utrecht' }), json({})),
    });
    expect(org.homepage).toBeNull();
  });

  test('says when ROO fails', async () => {
    await expect(
      describeOrganisation(hit, { fetchImpl: answering(json({}, 500), json({})) })
    ).rejects.toThrow('ROO answered 500');
  });
});

describe('what the TOOI IRI tells', () => {
  test('the kind of organisation and its code', () => {
    expect(partsOfIri(PV24)).toEqual({ type: 'provincie', code: 'pv24' });
    expect(partsOfIri('https://example.org/x')).toEqual({ type: '', code: '' });
  });

  test('the government level, from the kind of organisation', () => {
    expect(governmentLevel('provincie')).toBe('Provincial');
    expect(governmentLevel('zbo')).toBe('Independent administrative body');
    expect(governmentLevel('oorg')).toBe('Other public body');
  });

  test('the part of the service IRI: lower case, no accents, hyphens', () => {
    expect(slugOf('Súdwest-Fryslân')).toBe('sudwest-fryslan');
    expect(slugOf("'s-Hertogenbosch")).toBe('s-hertogenbosch');
    expect(slugOf('Bergen (NH.)')).toBe('bergen-nh');
  });
});
