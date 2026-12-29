// The service model package (PLAN.md, 6.3 and 4.6): every file the editor builds for one
// service, and the zip a download gives. Publish puts the same files in the service model
// repository, as one version of the service's description (publishers/git.js).

import { strToU8, zipSync } from 'fflate';

import {
  includedExternalIds,
  logoFileName,
  ownRulesetIds,
  referencedRulesetIds,
  registryRuleset,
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
 * { path, kind: 'turtle' | 'image' | 'raw', content, type?, ruleset?, external? }; an image's
 * content is its base64 data. Needs an organisation.
 *
 * `raw` holds the original serialisations of the service's own rulesets, by id (cprmv.js,
 * rawFiles): each goes next to its RDF. Another service's ruleset never brings its original,
 * whatever `include` says: it is included as the TTL the CPRMV API gives (PLAN.md, phase 7).
 */
export function packageFiles(draft, include = 'none', raw = {}) {
  const files = [
    { path: 'service-description.ttl', kind: 'turtle', content: serviceDescriptionFile(draft) },
    { path: 'catalog.ttl', kind: 'turtle', content: catalogFile(draft) },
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
    // A ruleset the package holds has its file in the draft (authored.js); another one's
    // original is asked of the CPRMV API (cprmv.js, rawFiles).
    const held = registryRuleset(draft, id);
    const original = raw[id] ?? (held?.source === 'package' ? held.raw : null);
    if (original)
      files.push({
        path: `rulesets/${id}.${original.extension}`,
        kind: 'raw',
        type: original.type,
        ruleset: id,
        content: original.content,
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
