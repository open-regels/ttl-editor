import { Plus, Search } from 'lucide-react';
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
} from '../model';
import { cachedRepositoryServices, latestDescriptionId, newerPackageRuleset } from '../repository';
import { Badge, dangerLink, primaryButton, secondaryButton, Section } from '../ui';
import { ECHELONS, LANGUAGES, processByKey, PROCESSES } from '../vocab';
import { publicationMethodFor, usePublicationMethods } from './PublishRuleset';

const kindOf = (r) => methodOf(r).kind;
const shortLabel = (r) => (r.language ? `${kindOf(r)} (${r.language})` : kindOf(r));

/**
 * Whether a newer version of a registry ruleset is in effect, by the CPRMV API (PLAN.md, 4.2).
 * Moving to it changes the service description; `moveLabel` says what the move does.
 */
function Versions({ draft, update, of, moveLabel }) {
  const [state, setState] = useState({ id: null, status: 'checking' });
  const org = organisationOf(draft);
  useEffect(() => {
    let live = true;
    // One from another service's package has its versions in that service's packages.
    (of.fromPackage ? newerPackageRuleset : newerVersion)(of, { organisation: org }).then(
      (newer) => live && setState({ id: of.id, status: newer ? 'newer' : 'current', newer }),
      (error) => live && setState({ id: of.id, status: 'failed', error })
    );
    return () => {
      live = false;
    };
  }, [of, org]);
  const shown = state.id === of.id ? state : { status: 'checking' };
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
 * the package records it (dct:source). Operaton is only read: a source is set when a deployment
 * is created, and the LDE backend, which deploys, passes none on yet.
 */
function Deployment({ draft, update, of }) {
  const [state, setState] = useState({ id: null, status: 'checking' });
  useEffect(() => {
    let live = true;
    operatonEngine()
      .then((engine) => deploymentOf(of.id, engine))
      .then(
        (deployment) => {
          if (!live) return;
          setState({ id: of.id, status: deployment ? 'found' : 'absent', deployment });
          if (deployment && of.deployment?.url !== deployment.url)
            update((d) => rememberRuleset(d, { ...registryRuleset(d, of.id), deployment }));
        },
        (error) => live && setState({ id: of.id, status: 'failed', error })
      );
    return () => {
      live = false;
    };
    // the ruleset's id, not the record, which this very effect changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of.id]);
  const shown = state.id === of.id ? state : { status: 'checking' };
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

function Matrix({ draft }) {
  return (
    <Section
      title="Coverage"
      hint="Echelon × USM process: where the attached rulesets sit, and where nothing does."
    >
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm border border-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium text-gray-700">
                Echelon
              </th>
              {PROCESSES.map((p) => (
                <th
                  key={p.key}
                  scope="col"
                  className="px-3 py-2 text-left font-medium text-gray-700"
                >
                  {p.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ECHELONS.map((e) => (
              <tr key={e.key} className="border-t border-gray-200">
                <th
                  scope="row"
                  className="px-3 py-2 text-left font-normal text-gray-700"
                  title={e.hint}
                >
                  {e.label}
                </th>
                {PROCESSES.map((p) => {
                  const here = rulesetsOf(draft, p.key)
                    .map((a) => ({ ...a, r: resolveRuleset(draft, a.id) }))
                    .filter((a) => a.r.echelon === e.key);
                  return (
                    <td key={p.key} className="px-3 py-2 align-top">
                      {here.length === 0 ? (
                        <span className="text-gray-300">–</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {here.map((a) => (
                            <Badge
                              key={`${a.id}-${a.role}`}
                              color={a.role === 'produces' ? 'purple' : 'indigo'}
                              title={`${a.role}: ${a.id}`}
                            >
                              {shortLabel(a.r)}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500 mt-2">
        <Badge color="purple">produces</Badge> the process owns the ruleset ·{' '}
        <Badge color="indigo">follows</Badge> the process operates under it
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

function RulesetRow({ attachment, draft, update, onRemove, onPublish }) {
  const r = resolveRuleset(draft, attachment.id);
  const method = methodOf(r);
  const original = r.variant ? registryRuleset(draft, r.implicitFrom) : null;
  const foreign = isForeign(draft, r);
  const attached = new Set(attachedRulesetIds(draft));
  const removesVariant =
    r.variant && attachment.process === 'contractManagement' && attachment.role === 'produces';
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="font-medium text-gray-900">{r.title}</div>
          <div className="font-mono text-xs text-gray-500 break-all">{r.id}</div>
          <div className="flex flex-wrap gap-1 mt-1">
            <Badge color={attachment.role === 'produces' ? 'purple' : 'indigo'}>
              {attachment.role}
            </Badge>
            <Badge>{kindOf(r)}</Badge>
            <Badge title="Instrument (CPRMV method)">
              {method.label} · {method.instrument}
            </Badge>
            <Badge>{r.echelon ?? 'echelon unknown'}</Badge>
            {r.language && <Badge>{LANGUAGES[r.language].label}</Badge>}
            <Badge>valid from {r.validFrom}</Badge>
            <Badge color={r.status === 'published' ? 'green' : 'amber'}>{r.status}</Badge>
            {r.source === 'cprmv' && (
              <Badge color="green" title="Described by the CPRMV API">
                CPRMV API
              </Badge>
            )}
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
            {foreign && <Badge color="red">another service: needs a local variant</Badge>}
          </div>
          {r.variant && (
            <p className="text-xs text-gray-600 mt-1">
              Reuses {original.title}, by {ownerName(original) ?? 'an unnamed owner'}. Same method,
              so it contains all the original&apos;s rules without copying them.
            </p>
          )}
          {r.source === 'cprmv' && !r.variant && (
            <Versions
              draft={draft}
              update={update}
              of={r}
              moveLabel="Every process that uses this version moves with it."
            />
          )}
          {r.source === 'cprmv' &&
            !r.variant &&
            attachment.role === 'produces' &&
            deploymentRef(r.id) && <Deployment draft={draft} update={update} of={r} />}
          {original?.source === 'cprmv' && attachment.role === 'produces' && (
            <Versions
              draft={draft}
              update={update}
              of={original}
              moveLabel="The local variant would be based on it instead."
            />
          )}
          <DependencyTree draft={draft} ids={r.isBasedOn} attached={attached} />
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          {onPublish && (
            <button
              type="button"
              className="text-sm text-indigo-700 hover:underline"
              onClick={() => onPublish(r.method)}
              title="Opens the tool to publish a new ruleset, with this ruleset's method chosen"
              aria-label={`Publish a new ${method.label} ruleset`}
            >
              Publish…
            </button>
          )}
          <button
            type="button"
            className={dangerLink}
            onClick={onRemove}
            title={removesVariant ? 'Removes the local variant from every process' : undefined}
            aria-label={`Remove ${r.id} from ${processByKey(attachment.process).label}`}
          >
            Remove
          </button>
        </div>
      </div>
    </li>
  );
}

/**
 * A ruleset from another service's package in the service model repository (PLAN.md, 6.4,
 * workflow B): a service, then one of the rulesets its current package holds. Rulesets the
 * draft already refers to are not offered. Shows nothing while the repository holds no other
 * service, or cannot be read.
 */
function FromRepository({ draft, onPick }) {
  const [services, setServices] = useState([]);
  const [chosen, setChosen] = useState('');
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
  const own = serviceIri(draft);
  const referred = new Set([...attachedRulesetIds(draft), ...draft.variants.map((v) => v.basedOn)]);
  const others = services
    .filter((s) => s.iri !== own)
    .map((s) => ({ ...s, offered: s.rulesets.filter((id) => !referred.has(id)) }))
    .filter((s) => s.offered.length);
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

function AddRuleset({ draft, update }) {
  const [query, setQuery] = useState('');
  const [process, setProcess] = useState('execution');
  const [role, setRole] = useState('follows');
  const [selected, setSelected] = useState(null);
  // A look-up in the CPRMV API: { query, status: 'looking' | 'found' | 'failed', ruleset, error }.
  const [lookup, setLookup] = useState(null);
  const results = searchRulesets(query);
  const effectiveRole = process === 'contractManagement' ? role : 'follows';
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
  const target = selected && attachedIdFor(draft, selected);
  const already = selected
    ? draft.rulesets.some((a) => a.id === target && a.process === process)
    : false;
  return (
    <Section
      title="Add a ruleset"
      hint="Look up a CPRMV id or a reference (a link to the publication, a juriconnect reference or an ELI) in the CPRMV API, or pick one of the example's rulesets. Everything else is fetched, not typed."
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
              placeholder="CPRMV id, reference, or a title in the example"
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
          <FromRepository draft={draft} onPick={lookUpInPackage} />
          <ul className="mt-2 max-h-56 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-lg">
            {[...(found ? [found] : []), ...results.filter((r) => r.id !== found?.id)].map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  aria-pressed={selected === r.id}
                  className={`w-full text-left px-3 py-2 ${
                    selected === r.id ? 'bg-indigo-50' : 'hover:bg-gray-50'
                  }`}
                  onClick={() => setSelected(r.id)}
                >
                  <span className="text-sm font-medium">{r.title}</span>{' '}
                  <span className="text-xs text-gray-500">{shortLabel(r)}</span>
                  {r === found && (
                    <>
                      {' '}
                      <Badge color="green">CPRMV API</Badge>
                    </>
                  )}
                  <div className="font-mono text-xs text-gray-500">{r.id}</div>
                </button>
              </li>
            ))}
          </ul>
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
                  onChange={() => setProcess(p.key)}
                />
                {p.label}
              </label>
            ))}
          </fieldset>
          {process === 'contractManagement' && !reuse && (
            <fieldset className="mb-3">
              <legend className="block text-sm font-medium text-gray-700 mb-1">
                Contract management…
              </legend>
              {[
                ['produces', 'produces it (this service owns it)'],
                ['follows', 'follows it (for example the regulation)'],
              ].map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm py-0.5">
                  <input
                    type="radio"
                    name="v2-add-role"
                    value={value}
                    checked={role === value}
                    onChange={() => setRole(value)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
          {reuse && (
            <p role="note" className="text-xs text-purple-900 bg-purple-50 rounded p-2 mb-3">
              From another service. Attaching creates a <strong>local variant</strong> based on it,
              even if you do not change it: contract management produces the variant, so {org.name}{' '}
              is responsible for the reuse.
              {process !== 'contractManagement' && ` ${processByKey(process).label} follows it.`}
            </p>
          )}
          <button
            type="button"
            className={primaryButton}
            disabled={!selected || already || !org}
            title={org ? undefined : 'Choose the organisation first'}
            onClick={() => {
              update((d) => {
                if (chosen === found) rememberRuleset(d, found);
                attachRuleset(d, selected, process, effectiveRole);
              });
              setSelected(null);
            }}
          >
            <Plus size={16} /> {reuse ? 'Attach as a local variant' : 'Attach'}
          </button>
          {already && (
            <p className="text-xs text-gray-500 mt-1">Already attached to this process.</p>
          )}
        </div>
      </div>
    </Section>
  );
}

function Outputs({ draft, update }) {
  const followed = rulesetsOf(draft, 'execution').map((a) => a.id);
  const outputs = draft.processes.execution.outputs;
  return (
    <Section
      title="Outputs of execution"
      hint="What execution produces, such as the decision letter, and the ruleset it conforms to."
      actions={
        <button
          type="button"
          className={secondaryButton}
          onClick={() =>
            update((d) =>
              d.processes.execution.outputs.push({
                id: `output-${d.processes.execution.outputs.length + 1}`,
                title: '',
                conformsTo: followed[0] ?? null,
              })
            )
          }
        >
          <Plus size={16} /> Output
        </button>
      }
    >
      <ul aria-label="Outputs" className="divide-y divide-gray-100">
        {outputs.map((o, i) => (
          <li key={i} className="py-2 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label htmlFor={`v2-output-id-${i}`} className="block text-xs text-gray-600">
                Identifier
              </label>
              <input
                id={`v2-output-id-${i}`}
                className="w-full px-2 py-1 border border-gray-300 rounded"
                value={o.id}
                onChange={(e) =>
                  update((d) => (d.processes.execution.outputs[i].id = e.target.value))
                }
              />
            </div>
            <div>
              <label htmlFor={`v2-output-title-${i}`} className="block text-xs text-gray-600">
                Title <span className="font-mono">@nl</span>
              </label>
              <input
                id={`v2-output-title-${i}`}
                className="w-full px-2 py-1 border border-gray-300 rounded"
                value={o.title}
                onChange={(e) =>
                  update((d) => (d.processes.execution.outputs[i].title = e.target.value))
                }
              />
            </div>
            <div>
              <label htmlFor={`v2-output-conforms-${i}`} className="block text-xs text-gray-600">
                Conforms to
              </label>
              <select
                id={`v2-output-conforms-${i}`}
                className="w-full px-2 py-1 border border-gray-300 rounded"
                value={o.conformsTo ?? ''}
                onChange={(e) =>
                  update(
                    (d) => (d.processes.execution.outputs[i].conformsTo = e.target.value || null)
                  )
                }
              >
                <option value="">(none)</option>
                {followed.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className={`${dangerLink} justify-self-start`}
              onClick={() => update((d) => d.processes.execution.outputs.splice(i, 1))}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * `onPublishRuleset(method)` opens the tool to publish a new ruleset. A ruleset the service
 * produces offers it where the editor has a module for its method; one it only follows is
 * another organisation's to publish.
 */
export default function RulesetsTab({ draft, update, onPublishRuleset }) {
  const methods = usePublicationMethods();
  const publishFor = (a) =>
    onPublishRuleset &&
    a.role === 'produces' &&
    publicationMethodFor(methods.list, resolveRuleset(draft, a.id).method)
      ? onPublishRuleset
      : undefined;
  return (
    <div>
      <Matrix draft={draft} />
      {PROCESSES.map((p) => {
        const attached = rulesetsOf(draft, p.key);
        return (
          <Section key={p.key} title={p.label} hint={p.hint}>
            {attached.length === 0 ? (
              <p className="text-sm text-gray-500">No rulesets attached.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {attached.map((a) => (
                  <RulesetRow
                    key={`${a.id}-${a.role}`}
                    attachment={a}
                    draft={draft}
                    update={update}
                    onRemove={() => update((d) => detachRuleset(d, a))}
                    onPublish={publishFor(a)}
                  />
                ))}
              </ul>
            )}
          </Section>
        );
      })}
      <AddRuleset draft={draft} update={update} />
      <Outputs draft={draft} update={update} />
    </div>
  );
}
