import { channelIri, exampleDraft, outputIri, processIri, serviceIri } from './model';

describe('IRIs', () => {
  test('follow the organisation and the short name (pattern: D1)', () => {
    const draft = exampleDraft();
    const base = 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/';
    expect(serviceIri(draft)).toBe(base);
    expect(processIri(draft, 'execution')).toBe(`${base}uitvoering`);
    expect(channelIri(draft, 'support', 'telefoon')).toBe(`${base}ondersteuning/kanaal/telefoon`);
    expect(outputIri(draft, 'execution', 'beschikking')).toBe(
      `${base}uitvoering/output/beschikking`
    );
  });

  test('are all null until there is an organisation and a short name', () => {
    for (const change of [(d) => (d.organisation = null), (d) => (d.slug = '')]) {
      const draft = exampleDraft();
      change(draft);
      expect(serviceIri(draft)).toBeNull();
      expect(processIri(draft, 'execution')).toBeNull();
      expect(channelIri(draft, 'execution', 'web')).toBeNull();
      expect(outputIri(draft, 'execution', 'beschikking')).toBeNull();
    }
  });
});
