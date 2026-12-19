// The versions of a service's published rules.
//
// A publication describes the rules of one version, and a new one replaces it in
// TriplyDB. The list here is what stays: every version with the deployment that
// runs it, so that an application can still find and evaluate an earlier one.
//
// The version number is the entry decision's camunda:versionTag. Nobody types it,
// so the publication and the deployed DMN cannot name different versions.

import { getConfig } from '../config';
import { extractPrimaryDecisionKey } from './dmnHelpers';
import { buildDatasetSparqlUrl } from './serviceCatalogHelper';
import { endsStatement, escapeTTLString } from './ttlHelpers';

const ADMS_STATUS = 'http://purl.org/adms/status/';

// Part of an IRI and of a Turtle literal, hence the narrow set.
const VERSION_NUMBER = /^[0-9A-Za-z][0-9A-Za-z.-]{0,30}$/;

/**
 * @typedef {{number: string, deploymentId: string, decisionKey: string, issued: string,
 *   notes: string, example: boolean, previous: string|null}} RuleVersion
 *   `issued` is YYYY-MM-DD; `example` marks a version that is not for real use.
 * @typedef {{current: string|null, versions: RuleVersion[]}} RuleVersionList
 * @typedef {RuleVersionList & {draft: {number: string, notes: string, example: boolean}|null}}
 *   RuleVersionsState the list, with what the user filled in and for which version
 */

/** @type {RuleVersionsState} */
export const EMPTY_RULE_VERSIONS = { current: null, versions: [], draft: null };

/** Today in the user's own time zone, as YYYY-MM-DD. */
export const todayIso = () => new Date().toLocaleDateString('sv-SE');

/**
 * The version number of a DMN: camunda:versionTag on its entry decision.
 * @param {string} dmnXml
 * @returns {string|null} null when the DMN has none or cannot be read
 */
export const readVersionTag = (dmnXml) => {
  if (!dmnXml) return null;
  const doc = new DOMParser().parseFromString(dmnXml, 'text/xml');
  if (doc.getElementsByTagNameNS('*', 'parsererror').length > 0) return null;

  const key = extractPrimaryDecisionKey(dmnXml);
  const entry = Array.from(doc.getElementsByTagNameNS('*', 'decision')).find(
    (decision) => decision.getAttribute('id') === key
  );
  // By local name: the attribute's namespace differs between Camunda and Operaton.
  const tag = Array.from(entry?.attributes ?? []).find((a) => a.localName === 'versionTag');
  return tag?.value.trim() || null;
};

/**
 * The version that the DMN in the editor is, or null when it has no number.
 * @param {object} dmnData
 * @param {RuleVersionsState} state
 */
export const ownRuleVersion = (dmnData, state) => {
  // By number, so that the texts of one version never end up on another.
  const filledIn = (number) => {
    const source =
      state.draft?.number === number
        ? state.draft
        : state.versions.find((version) => version.number === number);
    return { notes: source?.notes ?? '', example: source?.example ?? false };
  };

  if (dmnData.isImported && dmnData.importedDmnBlocks) {
    const record = state.versions.find((version) => version.number === state.current);
    if (!record) return null;
    const { number, deploymentId, decisionKey } = record;
    return { number, deploymentId, decisionKey, tenant: null, ...filledIn(number) };
  }

  const number = readVersionTag(dmnData.content);
  if (!number) return null;
  return {
    number,
    deploymentId: dmnData.deploymentId,
    // The decision with the tag. The one chosen on the tab can be any other.
    decisionKey: extractPrimaryDecisionKey(dmnData.content),
    tenant: dmnData.deploymentTenant ?? null,
    ...filledIn(number),
  };
};

/** The newest version: the one that no other version names as its previous. */
const newestOf = (versions) =>
  versions.find(({ number }) => !versions.some(({ previous }) => previous === number));

/**
 * The list after publishing `own` as the current version. Earlier versions stay
 * as they were. The error messages are for the user.
 * @param {RuleVersionList} list the versions published so far
 * @param {NonNullable<ReturnType<typeof ownRuleVersion>>} own
 * @param {string} today YYYY-MM-DD, the publication date of a new version
 * @returns {RuleVersionList}
 * @throws {Error} when this version cannot be published
 */
export const mergeRuleVersions = (list, own, today) => {
  const { number, deploymentId, decisionKey, tenant, notes, example } = own;

  if (!VERSION_NUMBER.test(number)) {
    throw new Error(`The version number "${number}" in the DMN is not valid.`);
  }
  if (!deploymentId) {
    throw new Error(`Deploy the DMN before you publish version ${number}.`);
  }
  if (tenant) {
    throw new Error(
      `Version ${number} is a temporary test deployment. Sign in as an author and deploy it again.`
    );
  }

  const published = list.versions.find((version) => version.number === number);
  if (published && published.deploymentId !== deploymentId) {
    throw new Error(
      `Version ${number} is already published with another deployment. Import its .ttl to publish it again, or give the DMN a new version number.`
    );
  }

  const version = {
    number,
    deploymentId,
    decisionKey,
    issued: published?.issued ?? today,
    notes,
    example,
    previous: published ? published.previous : (newestOf(list.versions)?.number ?? null),
  };
  return {
    current: number,
    versions: [version, ...list.versions.filter((other) => other.number !== number)],
  };
};

const versionUri = (serviceUri, number) => `${serviceUri}/versions/${number}`;

/**
 * The lines about the versions in the service's own statement. One object per
 * line, because the editor's parser reads a file line by line.
 * @param {string} serviceUri
 * @param {RuleVersionList} list
 * @returns {string}
 */
export const versionPredicates = (serviceUri, { current, versions }) =>
  [
    `    dcat:hasCurrentVersion <${versionUri(serviceUri, current)}> ;\n`,
    ...versions.map(({ number }) => `    dcat:hasVersion <${versionUri(serviceUri, number)}> ;\n`),
  ].join('');

/**
 * One statement per version. Typed dcat:Resource and not cprmv:DecisionModel:
 * the Linked Data Explorer lists every decision model as a decision of its own.
 * @param {string} serviceUri
 * @param {RuleVersionList} list
 * @returns {string}
 */
export const versionBlocks = (serviceUri, { versions }) =>
  versions
    .map((version) => {
      const properties = [
        `dcat:version "${version.number}"`,
        version.previous && `dcat:previousVersion <${versionUri(serviceUri, version.previous)}>`,
        `dct:issued "${version.issued}"^^xsd:date`,
        version.notes && `adms:versionNotes "${escapeTTLString(version.notes)}"@nl`,
        `adms:status <${ADMS_STATUS}${version.example ? 'UnderDevelopment' : 'Completed'}>`,
        `dct:identifier "${escapeTTLString(version.decisionKey)}"`,
        `cprmv:deploymentId "${escapeTTLString(version.deploymentId)}"`,
      ].filter(Boolean);
      const subject = versionUri(serviceUri, version.number);
      return `<${subject}> a dcat:Resource ;\n    ${properties.join(' ;\n    ')} .\n\n`;
    })
    .join('');

const VERSION_SUBJECT = /^<[^>]+\/versions\/([^>/]+)>\s+a\s+dcat:Resource\b/;
const CURRENT_VERSION = /^dcat:hasCurrentVersion\s+<[^>]+\/versions\/([^>/]+)>/;

const ESCAPES = { n: '\n', r: '\r', t: '\t' };
// In one pass, so that an escaped backslash before an "n" stays a backslash.
const unescapeLiteral = (text) => text.replace(/\\(.)/g, (_, char) => ESCAPES[char] ?? char);

const readVersionBlock = (number, lines) => {
  const literal = (predicate) => {
    const line = lines.find((l) => l.startsWith(`${predicate} "`));
    return unescapeLiteral(line?.match(/"((?:[^"\\]|\\.)*)"/)?.[1] ?? '');
  };
  const line = (predicate) => lines.find((l) => l.startsWith(`${predicate} <`)) ?? '';
  return {
    number,
    deploymentId: literal('cprmv:deploymentId'),
    decisionKey: literal('dct:identifier'),
    issued: literal('dct:issued'),
    notes: literal('adms:versionNotes'),
    example: line('adms:status').includes(`${ADMS_STATUS}UnderDevelopment>`),
    previous: line('dcat:previousVersion').match(/\/versions\/([^>/]+)>/)?.[1] ?? null,
  };
};

/**
 * Take the version statements out of a file this editor wrote. The parser gets
 * the rest, so they can never end up in the DMN it preserves.
 * @param {string} ttl
 * @returns {{ttl: string, list: RuleVersionList}}
 */
export const splitRuleVersions = (ttl) => {
  const rest = [];
  const list = { current: null, versions: [] };
  let block = null;

  for (const raw of ttl.split('\n')) {
    const line = raw.trim();
    const number = block ? null : line.match(VERSION_SUBJECT)?.[1];
    if (number) block = { number, lines: [] };

    if (block) {
      block.lines.push(line);
      if (endsStatement(line)) {
        list.versions.push(readVersionBlock(block.number, block.lines));
        block = null;
      }
    } else {
      list.current = line.match(CURRENT_VERSION)?.[1] ?? list.current;
      rest.push(raw);
    }
  }
  return { ttl: rest.join('\n'), list };
};

const publishedVersionsQuery = (serviceUri) =>
  `
PREFIX adms:  <http://www.w3.org/ns/adms#>
PREFIX cprmv: <https://standaarden.open-regels.nl/standards/cprmv/0.4.1#>
PREFIX dcat:  <http://www.w3.org/ns/dcat#>
PREFIX dct:   <http://purl.org/dc/terms/>
SELECT ?current ?version ?number ?deploymentId ?decisionKey ?issued ?notes ?status ?previous WHERE {
  <${serviceUri}> dcat:hasVersion ?version .
  OPTIONAL { <${serviceUri}> dcat:hasCurrentVersion ?current }
  OPTIONAL { ?version dcat:version ?number }
  OPTIONAL { ?version cprmv:deploymentId ?deploymentId }
  OPTIONAL { ?version dct:identifier ?decisionKey }
  OPTIONAL { ?version dct:issued ?issued }
  OPTIONAL { ?version adms:versionNotes ?notes }
  OPTIONAL { ?version adms:status ?status }
  OPTIONAL { ?version dcat:previousVersion ?previous }
}
`.trim();

/** A list that was read, but that cannot be relied on. Trying again does not help. */
export class DamagedVersionListError extends Error {
  constructor() {
    super(
      'The dataset holds a damaged version list for this service, or more than one, so nothing was published. Check the graphs of this service in TriplyDB.'
    );
  }
}

const numberOf = (versionIri) => versionIri?.split('/versions/')[1] ?? null;

/**
 * The versions of a service that a dataset holds now, the current one first.
 * Everything that is not a complete list is an error: a publish replaces the
 * graph, so a version that is missed here would be lost there.
 * @param {{baseUrl?: string, account?: string, dataset?: string}} config
 * @param {string} serviceUri
 * @returns {Promise<RuleVersionList>} empty for a service without versions
 * @throws {DamagedVersionListError} when the list is incomplete or stands there twice
 * @throws {Error} when the list cannot be read
 */
export const fetchRuleVersions = async (config, serviceUri) => {
  const endpoint = buildDatasetSparqlUrl(config);
  if (!endpoint) throw new Error('No dataset to read the published versions from');

  const response = await fetch(`${getConfig().backendUrl}/v1/triplydb/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint, query: publishedVersionsQuery(serviceUri) }),
  });
  if (!response.ok) {
    throw new Error(`Failed to read the published versions: HTTP ${response.status}`);
  }
  const data = await response.json();
  if (!data.success || !data.results?.bindings) {
    throw new Error('Failed to read the published versions: invalid response from backend');
  }

  const rows = data.results.bindings;
  if (rows.length === 0) return { current: null, versions: [] };

  const current = numberOf(rows[0].current?.value);
  const versions = rows.map((row) => ({
    number: row.number?.value,
    deploymentId: row.deploymentId?.value,
    decisionKey: row.decisionKey?.value,
    issued: row.issued?.value,
    notes: row.notes?.value ?? '',
    example: row.status?.value === `${ADMS_STATUS}UnderDevelopment`,
    previous: numberOf(row.previous?.value),
  }));

  // One row per version. A property with two values, or a second graph with a
  // list of this service, gives a version twice.
  const complete =
    versions.every((v) => v.number && v.deploymentId && v.decisionKey && v.issued) &&
    new Set(versions.map((v) => v.number)).size === versions.length &&
    versions.some((v) => v.number === current);
  if (!complete) throw new DamagedVersionListError();

  return {
    current,
    versions: [
      ...versions.filter((v) => v.number === current),
      ...versions.filter((v) => v.number !== current),
    ],
  };
};
