// The service model package (PLAN.md, 6.3 and 4.6): every file the editor builds for one
// service, and the zip a download gives. The CPRMV API will serve the same package for the
// rule path {catalog id},{service id} once the register exists (phase 7).

import { strToU8, zipSync } from 'fflate';

import { CURRENT_CATALOG } from './fixtures/registry';
import {
  includedExternalIds,
  logoFileName,
  organisationIri,
  ownRulesetIds,
  referencedRulesetIds,
} from './model';
import {
  catalogFile,
  manifestFile,
  organisationFile,
  rulesetFile,
  serviceDescriptionFile,
} from './serialize';

/** How much of other services' rulesets a package bundles (PLAN.md, 6.3). */
export const INCLUDE_OPTIONS = [
  { key: 'none', label: 'None: refer to them only (the default)' },
  { key: 'direct', label: 'Direct: also what this service follows or builds on' },
  { key: 'all', label: 'All: also everything those are based on' },
];

export const PACKAGE_FOLDER = 'service-model';

/**
 * The files of the package, in the order a reader meets them. Each is
 * { path, kind: 'turtle' | 'image', content, ruleset?, external? }; an image's content is
 * its base64 data. Needs an organisation.
 */
export function packageFiles(draft, include = 'none') {
  const other = CURRENT_CATALOG[organisationIri(draft)]?.services;
  const files = [
    { path: 'service-description.ttl', kind: 'turtle', content: serviceDescriptionFile(draft) },
    { path: 'catalog.ttl', kind: 'turtle', content: catalogFile(draft, other) },
    { path: 'organisation.ttl', kind: 'turtle', content: organisationFile(draft) },
  ];
  if (draft.logo) {
    files.push({
      path: logoFileName(draft.logo),
      kind: 'image',
      type: draft.logo.type,
      content: draft.logo.data,
    });
  }
  for (const id of ownRulesetIds(draft)) {
    files.push({
      path: `rulesets/${id}.ttl`,
      kind: 'turtle',
      ruleset: id,
      content: rulesetFile(draft, id),
    });
  }
  const external = includedExternalIds(draft, include);
  for (const id of external) {
    files.push({
      path: `external/${id}.ttl`,
      kind: 'turtle',
      ruleset: id,
      external: true,
      content: rulesetFile(draft, id),
    });
  }
  const bundled = new Set(external);
  const references = referencedRulesetIds(draft).filter((id) => !bundled.has(id));
  files.push({
    path: 'manifest.ttl',
    kind: 'turtle',
    content: manifestFile(draft, { files, references }),
  });
  return files;
}

const fromBase64 = (data) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));

/** The package as a zip, every file under service-model/. */
export function zipPackage(files) {
  const entries = Object.fromEntries(
    files.map((f) => [
      `${PACKAGE_FOLDER}/${f.path}`,
      f.kind === 'image' ? fromBase64(f.content) : strToU8(f.content),
    ])
  );
  return zipSync(entries);
}
