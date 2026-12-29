import { strFromU8, unzipSync } from 'fflate';

import { exampleDraft } from './fixtures/example';
import { organisationByIri } from './fixtures/registry';
import { attachRuleset } from './model';
import { packageFiles, zipPackage } from './package';
import { serviceDescriptionFile } from './serialize';

const paths = (files) => files.map((f) => f.path);
const LOGO = {
  source: 'https://www.flevoland.nl/logo.png',
  retrievedAt: '2026-12-21T09:00:00.000Z',
  type: 'image/png',
  data: btoa('PNG bytes'),
};

describe('packageFiles', () => {
  test('the example: description, catalog, organisation, its own rulesets and a manifest', () => {
    const files = packageFiles(exampleDraft());
    expect(paths(files)).toEqual([
      'service-description.ttl',
      'catalog.ttl',
      'organisation.ttl',
      'rulesets/DMN1.3_PLACEHOLDER_2026-03-01_1.ttl',
      'rulesets/EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1.ttl',
      // a ruleset the package holds brings its file from the draft (authored.js)
      'rulesets/EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1.json',
      'rulesets/EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1.ttl',
      'rulesets/EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1.json',
      'manifest.ttl',
    ]);
    expect(files[0].content).toBe(serviceDescriptionFile(exampleDraft()));
    expect(files[1].content).toContain('cprmv:ServiceCatalog');
    const manifest = files.at(-1).content;
    expect(manifest).toContain('dct:references <https://cprmv.open-regels.nl/rules/CVDR750157_1>');
  });

  test('a logo and included rulesets of other services join the package', () => {
    const draft = exampleDraft();
    draft.logo = LOGO;
    attachRuleset(draft, 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1', 'execution', 'follows');
    const files = packageFiles(draft, 'all');
    expect(paths(files)).toEqual(
      expect.arrayContaining([
        'logo.png',
        'rulesets/DMN1.3_ISDE_PLACEHOLDER_pv24_2026-03-01_1.ttl',
        'external/CVDR750157_1.ttl',
        'external/DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1.ttl',
        'external/BWB_ISDE_PLACEHOLDER_2026-01-01_1.ttl',
      ])
    );
    expect(files.find((f) => f.path === 'logo.png')).toMatchObject({ kind: 'image' });
    // everything is included, so nothing is left to refer to
    expect(files.at(-1).content).not.toContain('dct:references');
  });

  test('the original of an own ruleset goes next to its RDF, that of another service never', () => {
    const draft = exampleDraft();
    attachRuleset(draft, 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1', 'execution', 'follows');
    const original = { content: '<definitions/>', extension: 'dmn', type: 'application/xml' };
    const files = packageFiles(draft, 'all', {
      'DMN1.3_PLACEHOLDER_2026-03-01_1': original,
      'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1': original,
    });
    const own = files.find((f) => f.path === 'rulesets/DMN1.3_PLACEHOLDER_2026-03-01_1.dmn');
    expect(own).toMatchObject({ kind: 'raw', type: 'application/xml', content: '<definitions/>' });
    expect(paths(files).filter((p) => p.endsWith('.dmn'))).toEqual([own.path]);
    expect(files.at(-1).content).toContain('"application/xml"');
    // the zip holds it as it is
    const zip = unzipSync(zipPackage(files));
    expect(strFromU8(zip[`service-model/${own.path}`])).toBe('<definitions/>');
  });

  test('an organisation without a catalog yet gets a first catalog version', () => {
    const draft = exampleDraft();
    draft.organisation = organisationByIri(
      'https://identifier.overheid.nl/tooi/id/gemeente/gm0995'
    );
    expect(packageFiles(draft)[1].content).toContain('cprmv:id "SC_gm0995_2026-03-01_1"');
  });
});

describe('zipPackage', () => {
  test('puts every file under service-model/, the logo as its bytes', () => {
    const draft = exampleDraft();
    draft.logo = LOGO;
    const files = packageFiles(draft);
    const unzipped = unzipSync(zipPackage(files));
    expect(Object.keys(unzipped)).toEqual(files.map((f) => `service-model/${f.path}`));
    expect(strFromU8(unzipped['service-model/logo.png'])).toBe('PNG bytes');
    expect(strFromU8(unzipped['service-model/service-description.ttl'])).toBe(files[0].content);
  });
});
