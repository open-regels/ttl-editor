import { Cog, LifeBuoy, Plus, ScrollText, Search } from 'lucide-react';
import { useEffect, useState } from 'react';

import { lookUpPackageRuleset, lookUpRuleset, newerVersion } from '../cprmv';
import { deploymentOf, deploymentRef, operatonEngine, referenceOf } from '../deployments';
import { methodOf, ownerName, searchRulesets } from '../fixtures/registry';
import {
  attachedIdFor,
  attachedRulesetIds,
  attachRuleset,
  detachRuleset,
  isForeign,
  moveToVersion,
  organisationOf,
  registryRuleset,
  rememberRuleset,
  resolveRuleset,
  rulesetsOf,
  serviceIri,
  variantByDefault,
} from '../model';
import { cachedRepositoryServices, latestDescriptionId, newerPackageRuleset } from '../repository';
import { Badge, dangerLink, primaryButton, secondaryButton, Section } from '../ui';
import { ECHELONS, LANGUAGES, processByKey, PROCESSES } from '../vocab';
import { ReplaceFile } from './PackagedRuleset';
import { publicationMethodFor, usePublicationMethods } from './PublishRuleset';
import {
  ComposedInLde,
  Concepts,
  Conflict,
  conflictsOf,
  ParameterTable,
  processesOf,
  ruleCount,
  Rules,
  useOperatonEngine,
} from './RulesetInsight';

const kindOf = (r) => methodOf(r).kind;
const shortLabel = (r) => (r.language ? `${kindOf(r)} (${r.language})` : kindOf(r));

/**
 * Whether a newer version of a registry ruleset is in effect, by the CPRMV API (PLAN.md, 4.2),
 * as useRulesetStatus asked it. Moving to it changes the service description; `moveLabel` says
 * what the move does.
 */
function Versions({ state, update, of, moveLabel }) {
  const shown = state ?? { status: 'checking' };
  if (shown.status === 'checking')
    return <p className="text-xs text-gray-500 mt-1">Asking the CPRMV API for newer versions…</p>;
  if (shown.status === 'failed')
    return (
      <p className="text-xs text-gray-500 mt-1">
        The CPRMV API could not say whether a newer version is in effect: {shown.error.message}.
      </p>
    );
  if (shown.status === 'current')
    return <p className="text-xs text-gray-500 mt-1">No newer version is in effect.</p>;
  return (
    <div role="note" className="text-xs text-amber-900 bg-amber-50 rounded p-2 mt-1">
      A newer version is in effect: <span className="font-mono">{shown.newer.id}</span>, valid from{' '}
      {shown.newer.validFrom}. {moveLabel}{' '}
      <button
        type="button"
        className="underline font-medium"
        onClick={() => update((d) => moveToVersion(d, of.id, shown.newer))}
      >
        Move to {shown.newer.id}
      </button>
    </div>
  );
}

/**
 * The Operaton deployment of a DMN this service produces (workflow C, PLAN.md 6.4): whether it
 * refers to the service, through the deployment's source. Found, it is kept with the ruleset, so
 * the package records it (dct:source), as useRulesetStatus asked it. Operaton is only read: a source is set when a deployment
 * is created, and the LDE backend, which deploys, passes none on yet.
 */
function Deployment({ draft, state }) {
  const shown = state ?? { status: 'checking' };
  if (shown.status === 'checking')
    return <p className="text-xs text-gray-500 mt-1">Asking Operaton for its deployment…</p>;
  if (shown.status === 'failed')
    return (
      <p className="text-xs text-gray-500 mt-1">
        Operaton could not be asked for its deployment: {shown.error.message}.
      </p>
    );
  if (shown.status === 'absent')
    return <p className="text-xs text-gray-500 mt-1">Operaton holds no deployment of it.</p>;
  const { deployment } = shown;
  const service = serviceIri(draft);
  const reference = referenceOf(deployment, service);
  const named = (
    <>
      Deployed in Operaton as {deployment.name ?? 'an unnamed deployment'} (
      <span className="font-mono">{deployment.id}</span>)
    </>
  );
  if (reference === 'refers')
    return (
      <p className="text-xs text-gray-500 mt-1">
        {named}, which refers to this service. The package records the deployment as its source.
      </p>
    );
  return (
    <div role="note" className="text-xs text-amber-900 bg-amber-50 rounded p-2 mt-1">
      {named}{' '}
      {reference === 'none' ? (
        'without a service context: its source is empty.'
      ) : (
        <>
          with the source <span className="font-mono">{deployment.source}</span>, not this service.
        </>
      )}{' '}
      The package records the deployment as its source, and Publish puts the deployed file in the
      package. A redeploy with the source <span className="font-mono">{service}</span> would make it
      refer to this service. The editor cannot do that yet: the LDE backend, which deploys, passes
      no source on to Operaton.
    </div>
  );
}

/**
 * What the CPRMV API and Operaton say of the attached rulesets, asked once per ruleset while the
 * tab is open, so Coverage can mark them and each ruleset's details show them:
 * - `versions[id]`, whether a newer version is in effect, for every CPRMV ruleset and the
 *   original of every local variant;
 * - `deployments[id]`, the Operaton deployment of each DMN the service produces. Found, it is
 *   kept with the ruleset, so the package records it (dct:source).
 * Each is { status: 'checking' | 'newer' | 'current' | 'found' | 'absent' | 'failed', … }.
 */
function useRulesetStatus(draft, update) {
  const org = organisationOf(draft);
  const ids = attachedRulesetIds(draft);
  const versionTargets = [
    ...new Map(
      ids
        .map((id) => resolveRuleset(draft, id))
        .map((r) => (r.variant ? registryRuleset(draft, r.implicitFrom) : r))
        .filter((r) => r?.source === 'cprmv')
        .map((r) => [r.id, r])
    ).values(),
  ];
  const deploymentTargets = ids.filter((id) => {
    const r = resolveRuleset(draft, id);
    return (
      r.source === 'cprmv' &&
      !r.variant &&
      deploymentRef(id) &&
      rulesetsOf(draft, 'contractManagement', 'produces').some((a) => a.id === id)
    );
  });
  const [versions, setVersions] = useState({});
  const [deployments, setDeployments] = useState({});
  const versionKey = `${org?.code} ${versionTargets.map((r) => r.id).join(' ')}`;
  const deploymentKey = deploymentTargets.join(' ');
  useEffect(() => {
    let live = true;
    for (const r of versionTargets)
      // One from another service's package has its versions in that service's packages.
      (r.fromPackage ? newerPackageRuleset : newerVersion)(r, { organisation: org }).then(
        (newer) =>
          live &&
          setVersions((v) => ({ ...v, [r.id]: { status: newer ? 'newer' : 'current', newer } })),
        (error) => live && setVersions((v) => ({ ...v, [r.id]: { status: 'failed', error } }))
      );
    return () => {
      live = false;
    };
    // the ids, not the records, which change with every edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versionKey]);
  useEffect(() => {
    let live = true;
    for (const id of deploymentTargets)
      operatonEngine()
        .then((engine) => deploymentOf(id, engine))
        .then(
          (deployment) => {
            if (!live) return;
            setDeployments((v) => ({
              ...v,
              [id]: { status: deployment ? 'found' : 'absent', deployment },
            }));
            if (deployment && registryRuleset(draft, id)?.deployment?.url !== deployment.url)
              update((d) => rememberRuleset(d, { ...registryRuleset(d, id), deployment }));
          },
          (error) => live && setDeployments((v) => ({ ...v, [id]: { status: 'failed', error } }))
        );
    return () => {
      live = false;
    };
    // the ids, not the records, which this very effect changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deploymentKey]);
  return { versions, deployments };
}

/** What Coverage marks on a ruleset: what needs the author's attention, in a sentence each. */
function warningsOf(draft, id, status, conflicts) {
  const r = resolveRuleset(draft, id);
  const original = r.variant ? registryRuleset(draft, r.implicitFrom) : null;
  const deployment = status.deployments[id];
  return [
    status.versions[(original ?? r).id]?.status === 'newer' && 'a newer version is in effect',
    deployment?.status === 'found' &&
      referenceOf(deployment.deployment, serviceIri(draft)) !== 'refers' &&
      'its deployment does not refer to this service',
    r.testDeploy && 'a test deploy',
    conflicts.some((c) => c.ids.includes(id)) && 'a conflict',
  ].filter(Boolean);
}

/** An icon per USM process, also what a collapsed column shows. */
const PROCESS_ICONS = { contractManagement: ScrollText, execution: Cog, support: LifeBuoy };

/**
 * A CPRMV id, shortened where it holds UUIDs (a DMN named by its Operaton deployment): each
 * keeps its first and last four characters.
 */
export const shortId = (id) =>
  id.replace(
    /([0-9a-f]{4})[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{8}([0-9a-f]{4})/g,
    '$1…$2'
  );

const pressable = (pressed) =>
  `rounded px-1 -mx-1 text-left hover:bg-indigo-50 hover:text-indigo-800 cursor-pointer ${
    pressed ? 'bg-indigo-100 text-indigo-900 ring-1 ring-indigo-300' : ''
  }`;

function Marker({ warnings }) {
  if (!warnings.length) return null;
  return (
    <span
      className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-400 text-amber-950 text-[10px] font-bold ml-1"
      title={warnings.join('; ')}
    >
      !<span className="sr-only">: {warnings.join('; ')}</span>
    </span>
  );
}

/**
 * Echelon × USM process: where the attached rulesets sit, and where nothing does. Echelons,
 * processes and rulesets select what the tab shows beneath it (`selection`); `warnings(id)` is
 * what a ruleset is marked for. On a narrow screen a process column that is not selected shows
 * its icon and a count only.
 */
function Coverage({ draft, selection, onSelect, warnings }) {
  const toggle = (key, value) =>
    onSelect({ ...selection, ruleset: null, [key]: selection[key] === value ? null : value });
  const cellOf = (e, p) =>
    rulesetsOf(draft, p)
      .map((a) => ({ ...a, r: resolveRuleset(draft, a.id) }))
      .filter((a) => a.r.echelon === e);
  const marked = (attachments) => attachments.some((a) => warnings(a.id).length);
  return (
    <Section
      title="Coverage"
      hint="Echelon × USM process: where the attached rulesets sit, and where nothing does."
    >
      <p className="text-sm text-gray-700 mb-2">
        Click an echelon, a process or a ruleset to see its details.
      </p>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm border border-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium text-gray-700">
                Echelon
              </th>
              {PROCESSES.map((p) => {
                const Icon = PROCESS_ICONS[p.key];
                const open = selection.process === p.key;
                return (
                  <th key={p.key} scope="col" className="px-3 py-2 text-left font-medium">
                    <button
                      type="button"
                      aria-pressed={open}
                      title={p.hint}
                      className={`inline-flex items-center gap-1 ${pressable(open)}`}
                      onClick={() => toggle('process', p.key)}
                    >
                      <Icon size={14} aria-hidden="true" />
                      <span className={open ? '' : 'sr-only md:not-sr-only'}>{p.label}</span>
                      {marked(rulesetsOf(draft, p.key)) && (
                        <Marker warnings={['see its rulesets']} />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {ECHELONS.map((e) => {
              const open = selection.echelon === e.key;
              const row = PROCESSES.flatMap((p) => cellOf(e.key, p.key));
              return (
                <tr key={e.key} className="border-t border-gray-200">
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <button
                      type="button"
                      aria-pressed={open}
                      title={e.hint}
                      className={pressable(open)}
                      onClick={() => toggle('echelon', e.key)}
                    >
                      {e.label}
                      {marked(row) && <Marker warnings={['see its rulesets']} />}
                    </button>
                  </th>
                  {PROCESSES.map((p) => {
                    const here = cellOf(e.key, p.key);
                    const collapsed = selection.process !== p.key;
                    return (
                      <td key={p.key} className="px-3 py-2 align-top">
                        {here.length === 0 ? (
                          <span className="text-gray-300">–</span>
                        ) : (
                          <>
                            {collapsed && (
                              <span className="md:hidden text-xs text-gray-600">{here.length}</span>
                            )}
                            <div
                              className={`${collapsed ? 'hidden md:flex' : 'flex'} flex-wrap gap-1`}
                            >
                              {here.map((a) => {
                                const pressed = selection.ruleset === a.id;
                                return (
                                  <button
                                    key={`${a.id}-${a.role}`}
                                    type="button"
                                    aria-pressed={pressed}
                                    title={shortLabel(a.r)}
                                    className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap cursor-pointer ${
                                      a.role === 'produces'
                                        ? 'bg-purple-100 text-purple-800 hover:bg-purple-200'
                                        : 'bg-indigo-100 text-indigo-800 hover:bg-indigo-200'
                                    } ${pressed ? 'ring-2 ring-offset-1 ring-indigo-500' : ''}`}
                                    onClick={() =>
                                      onSelect({
                                        echelon: null,
                                        process: null,
                                        ruleset: pressed ? null : a.id,
                                      })
                                    }
                                  >
                                    <span className="font-mono">{shortId(a.id)}</span>
                                    <Marker warnings={warnings(a.id)} />
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500 mt-2">
        <Badge color="purple">produced</Badge> by the process ·{' '}
        <Badge color="indigo">followed</Badge> by the process · hover a ruleset for its kind ·{' '}
        <Marker warnings={['needs attention']} /> needs attention: hover it to see why
      </p>
    </Section>
  );
}

/** The isBasedOn tree. The visited set stops a circular isBasedOn from looping. */
function DependencyTree({ draft, ids, attached, seen = new Set(), depth = 0 }) {
  if (!ids.length) return null;
  return (
    <ul className={depth ? 'ml-4 border-l border-gray-200 pl-3' : ''}>
      {ids.map((id) => {
        const r = resolveRuleset(draft, id);
        const foreign = isForeign(draft, r);
        const again = seen.has(id);
        return (
          <li key={id} className="text-xs text-gray-600 py-0.5">
            based on <span className="font-mono">{id}</span>{' '}
            {foreign && <Badge color="indigo">another service: referenced</Badge>}
            {!foreign && !attached.has(id) && <Badge color="amber">not attached</Badge>}
            {again ? (
              <Badge color="amber">circular</Badge>
            ) : (
              <DependencyTree
                draft={draft}
                ids={r.isBasedOn}
                attached={attached}
                seen={new Set([...seen, id])}
                depth={depth + 1}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Everything about one attached ruleset, collapsible: what it is, its versions and deployment,
 * what it is based on, where it is attached, the outputs that conform to it, and what the
 * Insight tab showed (its rules, parameters, concepts, conflicts and binding).
 */
function RulesetBlock({ draft, update, id, status, conflicts, warnings, engine, onPublish, open }) {
  const r = resolveRuleset(draft, id);
  const method = methodOf(r);
  const original = r.variant ? registryRuleset(draft, r.implicitFrom) : null;
  const foreign = isForeign(draft, r);
  const attached = new Set(attachedRulesetIds(draft));
  const attachments = draft.rulesets.filter((a) => a.id === id);
  const produced = attachments.some((a) => a.role === 'produces');
  const all = attachedRulesetIds(draft).map((x) => resolveRuleset(draft, x));
  const own = conflicts.filter((c) => c.ids.includes(id));
  return (
    <details
      open={open}
      className="mb-3 border border-gray-200 rounded"
      aria-label={`${r.title} (${id})`}
    >
      <summary className="cursor-pointer px-3 py-2 text-sm">
        <span className="font-semibold text-gray-800">{r.title}</span> <Badge>{kindOf(r)}</Badge>{' '}
        {r.source === 'cprmv' && (
          <Badge color="green" title="Described by the CPRMV API">
            CPRMV API
          </Badge>
        )}
        {r.source === 'package' && (
          <Badge color="purple" title="Held by this package, with its file">
            in this package
          </Badge>
        )}
        {!['cprmv', 'package'].includes(r.source) && <Badge color="amber">fixture</Badge>}{' '}
        <span className="font-mono text-xs text-gray-500" title={id}>
          {shortId(id)}
        </span>{' '}
        <span className="text-gray-500">{ruleCount(r)}</span>
        <Marker warnings={warnings} />
      </summary>
      <div className="px-3 pb-3 space-y-3">
        <div>
          <div className="font-mono text-xs text-gray-500 break-all">{id}</div>
          <div className="flex flex-wrap gap-1 mt-1">
            <Badge title="Instrument (CPRMV method)">
              {method.label} · {method.instrument}
            </Badge>
            <Badge>{r.echelon ?? 'echelon unknown'}</Badge>
            {r.language && <Badge>{LANGUAGES[r.language].label}</Badge>}
            <Badge>valid from {r.validFrom}</Badge>
            <Badge color={r.status === 'published' ? 'green' : 'amber'}>{r.status}</Badge>
            {r.testDeploy && (
              <Badge color="amber" title={`Deployed to ${r.testDeploy.tenantId}`}>
                test deploy: removed after {r.testDeploy.ttlHours} hours
              </Badge>
            )}
            {r.variant && (
              <Badge color="purple" title="Reuse: this service is responsible for it">
                local variant
              </Badge>
            )}
            {foreign && (
              <Badge color="indigo" title="Followed as it is published, not as a local variant">
                another service’s: followed as it is
              </Badge>
            )}
          </div>
          {r.variant && (
            <p className="text-xs text-gray-600 mt-1">
              Reuses {original.title}, by {ownerName(original) ?? 'an unnamed owner'}. Same method,
              so it contains all the original&apos;s rules without copying them.
            </p>
          )}
          {r.source === 'cprmv' && !r.variant && (
            <Versions
              state={status.versions[id]}
              update={update}
              of={r}
              moveLabel="Every process that uses this version moves with it."
            />
          )}
          {r.source === 'cprmv' && !r.variant && produced && deploymentRef(id) && (
            <Deployment draft={draft} state={status.deployments[id]} />
          )}
          {original?.source === 'cprmv' && produced && (
            <Versions
              state={status.versions[original.id]}
              update={update}
              of={original}
              moveLabel="The local variant would be based on it instead."
            />
          )}
          <DependencyTree draft={draft} ids={r.isBasedOn} attached={attached} />
          {r.source === 'package' && <ReplaceFile update={update} ruleset={r} />}
        </div>

        <div>
          <h4 className="text-sm font-medium text-gray-700">Attached to</h4>
          <ul aria-label={`Attachments of ${id}`} className="text-sm">
            {attachments.map((a) => {
              const removesVariant =
                r.variant && a.process === 'contractManagement' && a.role === 'produces';
              return (
                <li key={`${a.process}-${a.role}`} className="flex items-center gap-3 py-0.5">
                  <span>
                    {processByKey(a.process).label}{' '}
                    <Badge color={a.role === 'produces' ? 'purple' : 'indigo'}>{a.role}</Badge>
                  </span>
                  <button
                    type="button"
                    className={dangerLink}
                    onClick={() => update((d) => detachRuleset(d, a))}
                    title={
                      removesVariant ? 'Removes the local variant from every process' : undefined
                    }
                    aria-label={`Remove ${id} from ${processByKey(a.process).label}`}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
          {onPublish && (
            <button
              type="button"
              className="text-sm text-indigo-700 hover:underline mt-1"
              onClick={() => onPublish(r.method)}
              title="Opens the tool to publish a new ruleset, with this ruleset's method chosen"
              aria-label={`Publish a new ${method.label} ruleset`}
            >
              Publish a new ruleset with this method…
            </button>
          )}
        </div>

        {PROCESSES.map((p) => (
          <Outputs
            key={p.key}
            draft={draft}
            update={update}
            process={p.key}
            which={(o) => o.conformsTo === id}
            heading={`Outputs of ${p.label} that conform to it`}
          />
        ))}

        <details>
          <summary className="cursor-pointer text-sm font-medium text-gray-700">Rules</summary>
          <div className="mt-1">
            <Rules draft={draft} ruleset={r} rulesets={all} engine={engine} />
          </div>
        </details>
        <details>
          <summary className="cursor-pointer text-sm font-medium text-gray-700">Parameters</summary>
          <div className="mt-1">
            <ParameterTable ruleset={r} />
          </div>
        </details>
        {r.concepts.length > 0 && (
          <div>
            <h4 className="text-sm font-medium text-gray-700">Concepts</h4>
            <Concepts rulesets={[r]} />
          </div>
        )}
        {own.length > 0 && (
          <div>
            <h4 className="text-sm font-medium text-gray-700">Conflicts</h4>
            <ul className="list-disc ml-5 text-sm space-y-1">
              {own.map((c) => (
                <li key={c.key}>
                  <Conflict conflict={c} />
                </li>
              ))}
            </ul>
          </div>
        )}
        {r.echelon === 'Ontologic' && (
          <p className="text-sm text-gray-700">
            A binding: it says parameters with different names mean the same concept.
          </p>
        )}
      </div>
    </details>
  );
}

/** The services the service model repository holds, or [] while unread or unreadable. */
function useRepositoryServices() {
  const [services, setServices] = useState([]);
  useEffect(() => {
    let live = true;
    cachedRepositoryServices().then(
      (listed) => live && setServices(listed),
      () => live && setServices([])
    );
    return () => {
      live = false;
    };
  }, []);
  return services;
}

/** Other services in the repository, each with the rulesets the draft does not refer to yet. */
function otherServices(draft, services) {
  const own = serviceIri(draft);
  const referred = new Set([...attachedRulesetIds(draft), ...draft.variants.map((v) => v.basedOn)]);
  return services
    .filter((s) => s.iri !== own)
    .map((s) => ({ ...s, offered: s.rulesets.filter((id) => !referred.has(id)) }))
    .filter((s) => s.offered.length);
}

/**
 * What the package refers to, to attach to another process: the attached rulesets (a local
 * variant by the ruleset it is based on, which attaching reuses) and what they are based on,
 * where the draft knows them.
 */
export function packageRulesets(draft) {
  const variants = new Map(draft.variants.map((v) => [v.id, v.basedOn]));
  const attached = attachedRulesetIds(draft).map((id) => variants.get(id) ?? id);
  const basedOn = attached.flatMap((id) => registryRuleset(draft, id)?.isBasedOn ?? []);
  return [...new Set([...attached, ...basedOn])]
    .map((id) => registryRuleset(draft, id))
    .filter(Boolean);
}

const matches = (text, ...values) =>
  values.some((v) => v?.toLowerCase().includes(text.toLowerCase()));

/**
 * A ruleset from another service's package in the service model repository (PLAN.md, 6.4,
 * workflow B): a service, then one of the rulesets its current package holds. Rulesets the
 * draft already refers to are not offered. Shows nothing while the repository holds no other
 * service, or cannot be read.
 */
function FromRepository({ draft, services, onPick }) {
  const [chosen, setChosen] = useState('');
  const others = otherServices(draft, services);
  if (!others.length) return null;
  const service = others.find((s) => s.iri === chosen);
  return (
    <div className="mt-3">
      <p className="text-sm font-medium text-gray-700 mb-1">
        Or one of another service in the service model repository
      </p>
      <div className="flex flex-wrap gap-2">
        <label htmlFor="v2-repository-service" className="sr-only">
          A service in the service model repository
        </label>
        <select
          id="v2-repository-service"
          className="px-2 py-2 border border-gray-300 rounded-lg"
          value={service ? chosen : ''}
          onChange={(e) => setChosen(e.target.value)}
        >
          <option value="">Choose a service…</option>
          {others.map((s) => (
            <option key={s.iri} value={s.iri}>
              {s.title}
            </option>
          ))}
        </select>
        {service && (
          <>
            <label htmlFor="v2-repository-ruleset" className="sr-only">
              {`A ruleset of ${service.title}`}
            </label>
            <select
              id="v2-repository-ruleset"
              className="px-2 py-2 border border-gray-300 rounded-lg font-mono text-sm"
              value=""
              onChange={(e) => e.target.value && onPick(service, e.target.value)}
            >
              <option value="">Choose one of its rulesets…</option>
              {service.offered.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
    </div>
  );
}

const ROLES = {
  contractManagement: [
    ['produces', 'produces it (this service owns it)'],
    ['follows', 'follows it (for example the regulation)'],
  ],
  other: [
    ['follows', 'follows it'],
    ['produces', 'produces it: an output that conforms to it, such as a decision letter'],
  ],
};

/**
 * Candidates for the ruleset field: with nothing typed, what the package refers to; with text,
 * what matches it there, in the service model repository, and among the example's fixtures.
 */
function candidates(draft, query, services) {
  const text = query.trim();
  const own = packageRulesets(draft).filter((r) => !text || matches(text, r.id, r.title));
  if (!text) return own.map((r) => ({ r, from: 'package' }));
  const seen = new Set(own.map((r) => r.id));
  const repository = otherServices(draft, services).flatMap((service) =>
    service.offered
      .filter((id) => !seen.has(id) && matches(text, id, service.title))
      .map((id) => ({ id, service, from: 'repository' }))
  );
  for (const c of repository) seen.add(c.id);
  const fixtures = searchRulesets(text)
    .filter((r) => !seen.has(r.id))
    .map((r) => ({ r, from: 'fixture' }));
  return [...own.map((r) => ({ r, from: 'package' })), ...repository, ...fixtures];
}

const FROM = {
  package: 'In this package',
  repository: 'In the service model repository',
  fixture: 'Example fixtures',
};

function AddRuleset({ draft, update }) {
  const [query, setQuery] = useState('');
  const [process, setProcess] = useState('execution');
  const [role, setRole] = useState('follows');
  const [selected, setSelected] = useState(null);
  const [output, setOutput] = useState({ id: '', title: '' });
  // The author's choice whether another service's ruleset becomes a local variant, for the
  // ruleset it was made for; until then variantByDefault decides.
  const [variantChoice, setVariantChoice] = useState(null);
  // A look-up in the CPRMV API: { query, status: 'looking' | 'found' | 'failed', ruleset, error }.
  const [lookup, setLookup] = useState(null);
  const services = useRepositoryServices();
  const org = organisationOf(draft);
  const found = lookup?.status === 'found' ? lookup.ruleset : null;
  const chosen = selected
    ? found?.id === selected
      ? found
      : registryRuleset(draft, selected)
    : null;
  const lookUp = () => {
    const text = query.trim();
    if (!text) return;
    setLookup({ query: text, status: 'looking' });
    lookUpRuleset(text, { organisation: org }).then(
      (ruleset) => {
        setLookup({ query: text, status: 'found', ruleset });
        setSelected(ruleset.id);
        // The output of this very service: contract management produces it, so it is in the package.
        if (ruleset.outputOf && ruleset.outputOf === serviceIri(draft)) {
          setProcess('contractManagement');
          setRole('produces');
        }
      },
      (error) => setLookup({ query: text, status: 'failed', error })
    );
  };
  /** Look up a ruleset in the latest package of another service (FromRepository). */
  const lookUpInPackage = (service, id) => {
    const text = `${id} of ${service.title}`;
    setQuery('');
    setSelected(null);
    setLookup({ query: text, status: 'looking' });
    latestDescriptionId(service)
      .then((description) =>
        lookUpPackageRuleset(description, id, { service: service.iri, organisation: org })
      )
      .then(
        (ruleset) => {
          setLookup({ query: text, status: 'found', ruleset });
          setSelected(ruleset.id);
        },
        (error) => setLookup({ query: text, status: 'failed', error })
      );
  };
  const reuse = Boolean(org && chosen && isForeign(draft, chosen));
  const asVariant =
    reuse && (variantChoice?.for === selected ? variantChoice.value : variantByDefault(chosen));
  const cm = process === 'contractManagement';
  // On execution and support, "produces" adds an output that conforms to the ruleset.
  const addsOutput = !cm && role === 'produces';
  // A local variant is produced by contract management; another service's ruleset that is not
  // one is only ever followed.
  const effectiveRole = cm && asVariant ? 'produces' : reuse ? 'follows' : role;
  const target = selected && (asVariant ? attachedIdFor(draft, selected) : selected);
  const already = selected
    ? draft.rulesets.some(
        (a) => a.id === target && a.process === process && (addsOutput || a.role === effectiveRole)
      )
    : false;
  const outputId = output.id.trim();
  const outputTaken = draft.processes[process].outputs.some((o) => o.id === outputId);
  const listed = [
    ...(found ? [{ r: found, from: 'cprmv' }] : []),
    ...candidates(draft, query, services).filter((c) => (c.r?.id ?? c.id) !== found?.id),
  ];

  const attach = () => {
    update((d) => {
      if (chosen === found) rememberRuleset(d, found);
      attachRuleset(d, selected, process, effectiveRole, { asVariant });
    });
    setSelected(null);
  };
  const addOutput = () => {
    update((d) => {
      let conformsTo = null;
      if (selected) {
        if (chosen === found) rememberRuleset(d, found);
        // The process follows what its output conforms to (a local variant, if it is reused).
        conformsTo = attachRuleset(d, selected, process, 'follows', { asVariant });
      }
      d.processes[process].outputs.push({ id: outputId, title: output.title.trim(), conformsTo });
    });
    setSelected(null);
    setOutput({ id: '', title: '' });
  };

  return (
    <Section
      title="Add a ruleset"
      hint="Look up a CPRMV id or a reference (a link to the publication, a juriconnect reference or an ELI) in the CPRMV API, or pick one this package already uses. Everything else is fetched, not typed."
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2">
          <label
            htmlFor="v2-ruleset-search"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            Ruleset
          </label>
          <div className="flex gap-2">
            <input
              id="v2-ruleset-search"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              placeholder="CPRMV id or reference, or part of an id or title"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelected(null);
                setLookup(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') lookUp();
              }}
            />
            <button
              type="button"
              className={secondaryButton}
              disabled={!query.trim() || lookup?.status === 'looking'}
              onClick={lookUp}
            >
              <Search size={16} /> Look up
            </button>
          </div>
          <p role="status" className="text-xs text-gray-600 mt-1 min-h-4">
            {lookup?.status === 'looking' && `Asking the CPRMV API for ${lookup.query}…`}
            {lookup?.status === 'found' &&
              `The CPRMV API describes ${lookup.ruleset.id}${lookup.ruleset.fromPackage ? `, in ${lookup.ruleset.fromPackage}` : ''}, valid from ${lookup.ruleset.validFrom}.`}
          </p>
          {lookup?.status === 'failed' && (
            <p role="alert" className="text-xs text-red-700">
              {lookup.query} could not be looked up: {lookup.error.message}.
            </p>
          )}
          <FromRepository draft={draft} services={services} onPick={lookUpInPackage} />
          {listed.length > 0 && (
            <ul
              aria-label="Rulesets to choose from"
              className="mt-2 max-h-56 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-lg"
            >
              {listed.map((c, i) => {
                const id = c.r?.id ?? c.id;
                const heading = c.from !== listed[i - 1]?.from && FROM[c.from];
                return (
                  <li key={`${c.from} ${id}`}>
                    {heading && (
                      <div className="px-3 pt-2 text-xs uppercase tracking-wide text-gray-500">
                        {heading}
                      </div>
                    )}
                    <button
                      type="button"
                      aria-pressed={selected === id}
                      className={`w-full text-left px-3 py-2 ${
                        selected === id ? 'bg-indigo-50' : 'hover:bg-gray-50'
                      }`}
                      onClick={() =>
                        c.from === 'repository' ? lookUpInPackage(c.service, id) : setSelected(id)
                      }
                    >
                      {c.r ? (
                        <>
                          <span className="text-sm font-medium">{c.r.title}</span>{' '}
                          <span className="text-xs text-gray-500">{shortLabel(c.r)}</span>
                        </>
                      ) : (
                        <span className="text-sm font-medium">{c.service.title}</span>
                      )}
                      {c.from === 'cprmv' && (
                        <>
                          {' '}
                          <Badge color="green">CPRMV API</Badge>
                        </>
                      )}
                      <div className="font-mono text-xs text-gray-500">{id}</div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div>
          <fieldset className="mb-3">
            <legend className="block text-sm font-medium text-gray-700 mb-1">USM process</legend>
            {PROCESSES.map((p) => (
              <label key={p.key} className="flex items-center gap-2 text-sm py-0.5">
                <input
                  type="radio"
                  name="v2-add-process"
                  value={p.key}
                  checked={process === p.key}
                  onChange={() => {
                    setProcess(p.key);
                    setRole('follows');
                  }}
                />
                {p.label}
              </label>
            ))}
          </fieldset>
          {!(cm && asVariant) && (
            <fieldset className="mb-3">
              <legend className="block text-sm font-medium text-gray-700 mb-1">
                {processByKey(process).label}…
              </legend>
              {ROLES[cm ? 'contractManagement' : 'other'].map(([value, label]) => (
                <label key={value} className="flex items-start gap-2 text-sm py-0.5">
                  <input
                    type="radio"
                    name="v2-add-role"
                    className="mt-1"
                    value={value}
                    checked={(cm ? effectiveRole : role) === value}
                    disabled={cm && reuse && value === 'produces'}
                    onChange={() => setRole(value)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
          {addsOutput && (
            <div className="mb-3 space-y-2">
              <div>
                <label htmlFor="v2-new-output-id" className="block text-xs text-gray-600">
                  Output identifier
                </label>
                <input
                  id="v2-new-output-id"
                  className="w-full px-2 py-1 border border-gray-300 rounded"
                  value={output.id}
                  onChange={(e) => setOutput({ ...output, id: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="v2-new-output-title" className="block text-xs text-gray-600">
                  Output short description <span className="font-mono">@nl</span>
                </label>
                <input
                  id="v2-new-output-title"
                  className="w-full px-2 py-1 border border-gray-300 rounded"
                  value={output.title}
                  onChange={(e) => setOutput({ ...output, title: e.target.value })}
                />
              </div>
              <p className="text-xs text-gray-600">
                {selected ? (
                  <>
                    Conforms to <span className="font-mono">{target}</span>, which{' '}
                    {processByKey(process).label.toLowerCase()} then follows.
                  </>
                ) : (
                  'Conforms to no ruleset: choose one on the left, or add it without.'
                )}
              </p>
              {outputTaken && (
                <p className="text-xs text-gray-500">
                  {processByKey(process).label} has an output {outputId} already.
                </p>
              )}
            </div>
          )}
          {reuse && (
            <div role="note" className="text-xs text-purple-900 bg-purple-50 rounded p-2 mb-3">
              <p>From another service, by {ownerName(chosen) ?? 'another organisation'}.</p>
              <label className="flex items-start gap-2 mt-1 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={asVariant}
                  onChange={(e) => setVariantChoice({ for: selected, value: e.target.checked })}
                />
                Attach as a local variant
              </label>
              <p className="mt-1">
                {asVariant ? (
                  <>
                    Contract management produces a <strong>local variant</strong> based on it, even
                    if you do not change it, so {org.name} is responsible for the reuse.
                    {!cm && ` ${processByKey(process).label} follows the variant.`}
                  </>
                ) : (
                  <>
                    It is followed as it is published, and stays its owner’s: this service cannot
                    produce it.
                    {variantByDefault(chosen)
                      ? ''
                      : ' A ruleset at the natural echelon, such as a law, is usually followed this way.'}
                  </>
                )}
              </p>
            </div>
          )}
          {addsOutput ? (
            <button
              type="button"
              className={primaryButton}
              disabled={!outputId || outputTaken || (selected && !org)}
              title={selected && !org ? 'Choose the organisation first' : undefined}
              onClick={addOutput}
            >
              <Plus size={16} /> Add the output
            </button>
          ) : (
            <button
              type="button"
              className={primaryButton}
              disabled={!selected || already || !org}
              title={org ? undefined : 'Choose the organisation first'}
              onClick={attach}
            >
              <Plus size={16} /> {asVariant ? 'Attach as a local variant' : 'Attach'}
            </button>
          )}
          {already && !addsOutput && (
            <p className="text-xs text-gray-500 mt-1">Already attached to this process.</p>
          )}
        </div>
      </div>
    </Section>
  );
}

/**
 * A process's outputs that `which` picks, editable: each conforms to a ruleset the process
 * follows, or to none.
 */
function Outputs({ draft, update, process, which = () => true, heading }) {
  const followed = rulesetsOf(draft, process, 'follows').map((a) => a.id);
  const label = processByKey(process).label;
  const outputs = draft.processes[process].outputs
    .map((o, i) => ({ o, i }))
    .filter(({ o }) => which(o));
  if (!outputs.length) return null;
  return (
    <div>
      <h4 className="text-sm font-medium text-gray-700">{heading}</h4>
      <ul aria-label={heading} className="divide-y divide-gray-100">
        {outputs.map(({ o, i }) => {
          const field = (name) => `v2-output-${process}-${name}-${i}`;
          const set = (key, value) => update((d) => (d.processes[process].outputs[i][key] = value));
          return (
            <li key={i} className="py-2 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
              <div>
                <label htmlFor={field('id')} className="block text-xs text-gray-600">
                  Identifier
                </label>
                <input
                  id={field('id')}
                  className="w-full px-2 py-1 border border-gray-300 rounded"
                  value={o.id}
                  onChange={(e) => set('id', e.target.value)}
                />
              </div>
              <div>
                <label htmlFor={field('title')} className="block text-xs text-gray-600">
                  Short description <span className="font-mono">@nl</span>
                </label>
                <input
                  id={field('title')}
                  className="w-full px-2 py-1 border border-gray-300 rounded"
                  value={o.title}
                  onChange={(e) => set('title', e.target.value)}
                />
              </div>
              <div>
                <label htmlFor={field('conforms')} className="block text-xs text-gray-600">
                  Conforms to
                </label>
                <select
                  id={field('conforms')}
                  className="w-full px-2 py-1 border border-gray-300 rounded"
                  value={o.conformsTo ?? ''}
                  onChange={(e) => set('conformsTo', e.target.value || null)}
                >
                  <option value="">(none)</option>
                  {[...new Set([...followed, ...(o.conformsTo ? [o.conformsTo] : [])])].map(
                    (id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    )
                  )}
                </select>
              </div>
              <button
                type="button"
                className={`${dangerLink} justify-self-start`}
                aria-label={`Remove the output ${o.id || i + 1} of ${label}`}
                onClick={() => update((d) => d.processes[process].outputs.splice(i, 1))}
              >
                Remove
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const GROUPS = [
  ['rulesets', 'Rulesets'],
  ['conflicts', 'Conflicts'],
  ['parameters', 'Parameters'],
  ['concepts', 'Concepts'],
  ['bindings', 'Bindings'],
];

/** The attached rulesets a Coverage selection picks; none while nothing is selected. */
function selectedIds(draft, selection, all) {
  const { echelon, process, ruleset } = selection;
  if (!all && !echelon && !process && !ruleset) return [];
  return attachedRulesetIds(draft).filter(
    (id) =>
      (!ruleset || id === ruleset) &&
      (!echelon || resolveRuleset(draft, id).echelon === echelon) &&
      (!process || rulesetsOf(draft, process).some((a) => a.id === id))
  );
}

/** The selection in words, for the heading of what it shows. */
function selectionLabel(draft, { echelon, process, ruleset }, all) {
  if (ruleset) return resolveRuleset(draft, ruleset).title;
  const parts = [
    echelon && `the ${ECHELONS.find((e) => e.key === echelon).label.toLowerCase()} echelon`,
    process && processByKey(process).label.toLowerCase(),
  ].filter(Boolean);
  return parts.length ? parts.join(' in ') : all ? 'all rulesets' : '';
}

/**
 * The Rulesets tab (PLAN.md, phase 8): adding comes first; Coverage then selects what is shown
 * beneath it, grouped by ruleset or by what the Insight tab used to list.
 * `onPublishRuleset(method)` opens the tool to publish a new ruleset. A ruleset the service
 * produces offers it where the editor has a module for its method; one it only follows is
 * another organisation's to publish.
 */
export default function RulesetsTab({ draft, update, onPublishRuleset }) {
  const methods = usePublicationMethods();
  const engine = useOperatonEngine();
  const status = useRulesetStatus(draft, update);
  const [selection, setSelection] = useState({ echelon: null, process: null, ruleset: null });
  const [all, setAll] = useState(false);
  const [group, setGroup] = useState('rulesets');
  const attached = attachedRulesetIds(draft);
  const conflicts = conflictsOf(draft, attached);
  const warnings = (id) => warningsOf(draft, id, status, conflicts);
  const ids = selectedIds(draft, selection, all);
  const shown = ids.map((id) => resolveRuleset(draft, id));
  const publishFor = (id) =>
    onPublishRuleset &&
    draft.rulesets.some((a) => a.id === id && a.role === 'produces') &&
    publicationMethodFor(methods.list, resolveRuleset(draft, id).method)
      ? onPublishRuleset
      : undefined;
  const label = selectionLabel(draft, selection, all);
  const processesShown = PROCESSES.filter(
    (p) => (all || selection.process === p.key) && !selection.ruleset && !selection.echelon
  );
  return (
    <div>
      <AddRuleset draft={draft} update={update} />
      <Coverage draft={draft} selection={selection} onSelect={setSelection} warnings={warnings} />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          Show overview of all rulesets
        </label>
        <label className="flex items-center gap-2 text-sm">
          Group by
          <select
            className="px-2 py-1 border border-gray-300 rounded"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            {GROUPS.map(([key, text]) => (
              <option key={key} value={key}>
                {text}
                {key === 'rulesets' ? ' (default)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!label ? (
        <p className="text-sm text-gray-500">
          Nothing selected. Click an echelon, a process or a ruleset in Coverage, or show the
          overview of all rulesets.
        </p>
      ) : (
        <section aria-label="Selected rulesets">
          <h3 className="text-base font-semibold text-gray-900 mb-2">Showing {label}</h3>
          {ids.length === 0 && group === 'rulesets' && (
            <p className="text-sm text-gray-500 mb-3">No rulesets attached here.</p>
          )}
          {group === 'rulesets' && (
            <>
              {ids.map((id) => (
                <RulesetBlock
                  key={id}
                  draft={draft}
                  update={update}
                  id={id}
                  status={status}
                  conflicts={conflicts}
                  warnings={warnings(id)}
                  engine={engine}
                  onPublish={publishFor(id)}
                  open={Boolean(selection.ruleset)}
                />
              ))}
              {processesShown.map((p) => (
                <Outputs
                  key={p.key}
                  draft={draft}
                  update={update}
                  process={p.key}
                  which={(o) => !o.conformsTo}
                  heading={`Outputs of ${p.label} that conform to no ruleset`}
                />
              ))}
            </>
          )}
          {group === 'conflicts' &&
            (conflictsOf(draft, ids).length ? (
              <ul aria-label="Conflicts" className="list-disc ml-5 text-sm space-y-1">
                {conflictsOf(draft, ids).map((c) => (
                  <li key={c.key}>
                    <Conflict conflict={c} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-green-800">None found.</p>
            ))}
          {group === 'parameters' &&
            (shown.some((r) => r.parameters.length) ? (
              shown
                .filter((r) => r.parameters.length)
                .map((r) => (
                  <div key={r.id} className="mb-4">
                    <h4 className="text-sm font-semibold text-gray-800 mb-1" title={r.id}>
                      {r.title}{' '}
                      <span className="font-normal text-gray-500">
                        {processesOf(draft, r.id).join(', ')}
                      </span>
                    </h4>
                    <ParameterTable ruleset={r} />
                  </div>
                ))
            ) : (
              <p className="text-sm text-gray-500">None: no ruleset here names parameters.</p>
            ))}
          {group === 'concepts' && <Concepts rulesets={shown} />}
          {group === 'bindings' && (
            <>
              {shown.some((r) => r.echelon === 'Ontologic') ? (
                <ul aria-label="Bindings" className="list-disc ml-5 text-sm">
                  {shown
                    .filter((r) => r.echelon === 'Ontologic')
                    .map((r) => (
                      <li key={r.id}>{r.title}</li>
                    ))}
                </ul>
              ) : (
                <p className="text-sm text-gray-500">None attached here.</p>
              )}
              <ComposedInLde />
            </>
          )}
        </section>
      )}
    </div>
  );
}
