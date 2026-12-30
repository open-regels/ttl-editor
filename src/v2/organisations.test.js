import { apiBase } from './cprmv';
import {
  describeOrganisation,
  governmentLevel,
  partsOfIri,
  ROO_API,
  rooUriId,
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
  const C = 'https://standaarden.open-regels.nl/standards/cprmv/0.4.4#';
  /** The record as the CPRMV API's roo-uri method gives it: ROO's fields as rules. */
  const record = (fields) =>
    json({
      [`${C}type`]: `${C}RuleSet`,
      [`${C}hasPart`]: {
        ...Object.fromEntries(
          Object.entries(fields).map(([id, definition]) => [
            id,
            { [`${C}type`]: `${C}Rule`, [`${C}id`]: id, [`${C}definition`]: definition },
          ])
        ),
        // a field that is a list is a rule with parts, and is not read
        owmsId: { [`${C}id`]: 'owmsId', [`${C}hasPart`]: {} },
      },
    });
  const answering = (details, contact) =>
    vi.fn(async (url) => (url.endsWith('/contact') ? contact : details));
  const websites = json({
    internetadressen: [
      { url: 'https://www.utrecht.nl/en', label: 'english' },
      { url: 'https://www.utrecht.nl', label: 'algemeen' },
    ],
  });

  test('the record from the CPRMV API (roo-uri), the general website from ROO', async () => {
    const fetchImpl = answering(
      record({
        label: 'gemeente Utrecht',
        organisatiecode: 'gm0344',
        voorkeursnaamExclSoort: 'Utrecht',
      }),
      websites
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
      `${apiBase()}/rules/ROOURIhttps%253A%252F%252Fidentifier.overheid.nl%252Ftooi%252Fid%252Fgemeente%252Fgm0344`,
      `${ROO_API}/${encodeURIComponent(GM0344)}/contact`,
    ]);
  });

  test('the id is the URI, encoded, after ROOURI', () => {
    expect(rooUriId(GM0344)).toBe(
      'ROOURIhttps%3A%2F%2Fidentifier.overheid.nl%2Ftooi%2Fid%2Fgemeente%2Fgm0344'
    );
  });

  test('falls back to the first website, and to the official name', async () => {
    const org = await describeOrganisation(hit, {
      fetchImpl: answering(
        record({ label: 'gemeente Utrecht', officieleNaamExclSoort: "'s-Hertogenbosch" }),
        json({ internetadressen: [{ url: 'https://example.nl', label: 'other' }] })
      ),
    });
    expect(org).toMatchObject({ homepage: 'https://example.nl', slug: 's-hertogenbosch' });
  });

  test.each([
    ['the API says 404', json({}, 404)],
    ['ROO says 404 through the API', json({ error: 'HTTP Error 404: Not Found' }, 502)],
    ['ROO refuses through the API', json({ error: 'HTTP Error 403: Forbidden' }, 502)],
  ])('an organisation the register does not give (%s) is the search hit', async (_, details) => {
    const org = await describeOrganisation(hit, {
      fetchImpl: answering(details, json({}, 404)),
    });
    expect(org).toMatchObject({ name: 'Gemeente Utrecht', code: 'gm0344', homepage: null });
  });

  test('a website ROO refuses (403) is left out', async () => {
    const org = await describeOrganisation(hit, {
      fetchImpl: answering(record({ label: 'gemeente Utrecht' }), json({}, 403)),
    });
    expect(org).toMatchObject({ name: 'Gemeente Utrecht', homepage: null });
  });

  test('ROO without websites gives no homepage', async () => {
    const org = await describeOrganisation(hit, {
      fetchImpl: answering(record({ label: 'gemeente Utrecht' }), json({})),
    });
    expect(org.homepage).toBeNull();
  });

  test.each([
    ['the API fails', json({ error: 'boom' }, 500), json({}), 'the CPRMV API answered boom'],
    [
      'the API fails without JSON',
      {
        ok: false,
        status: 503,
        json: async () => {
          throw new SyntaxError('x');
        },
      },
      json({}),
      'the CPRMV API answered 503',
    ],
    ['ROO fails', record({ label: 'x' }), json({}, 500), 'ROO answered 500'],
  ])('says when %s', async (_, details, contact, message) => {
    await expect(
      describeOrganisation(hit, { fetchImpl: answering(details, contact) })
    ).rejects.toThrow(message);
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
