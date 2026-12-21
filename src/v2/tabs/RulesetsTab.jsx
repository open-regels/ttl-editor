import { Plus } from 'lucide-react';
import { useState } from 'react';

import { METHODS, ownerName, rulesetById, searchRulesets } from '../fixtures/registry';
import {
  attachedIdFor,
  attachedRulesetIds,
  attachRuleset,
  detachRuleset,
  isForeign,
  organisationOf,
  resolveRuleset,
  rulesetsOf,
} from '../model';
import { Badge, dangerLink, primaryButton, secondaryButton, Section } from '../ui';
import { ECHELONS, LANGUAGES, processByKey, PROCESSES } from '../vocab';

const kindOf = (r) => METHODS[r.method].kind;
const shortLabel = (r) => `${kindOf(r)} (${r.language})`;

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

function RulesetRow({ attachment, draft, onRemove }) {
  const r = resolveRuleset(draft, attachment.id);
  const method = METHODS[r.method];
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
            <Badge>{r.echelon}</Badge>
            <Badge>{LANGUAGES[r.language].label}</Badge>
            <Badge>valid from {r.validFrom}</Badge>
            <Badge color={r.status === 'published' ? 'green' : 'amber'}>{r.status}</Badge>
            {method.proposed && <Badge color="amber">method proposed</Badge>}
            {r.variant && (
              <Badge color="purple" title="Reuse: this service is responsible for it">
                local variant
              </Badge>
            )}
            {foreign && <Badge color="red">another service: needs a local variant</Badge>}
          </div>
          {r.variant && (
            <p className="text-xs text-gray-600 mt-1">
              Reuses {rulesetById(r.implicitFrom).title}, by{' '}
              {ownerName(rulesetById(r.implicitFrom))}. Same method, so it contains all the
              original&apos;s rules without copying them.
            </p>
          )}
          <DependencyTree draft={draft} ids={r.isBasedOn} attached={attached} />
        </div>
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
    </li>
  );
}

function AddRuleset({ draft, update }) {
  const [query, setQuery] = useState('');
  const [process, setProcess] = useState('execution');
  const [role, setRole] = useState('follows');
  const [selected, setSelected] = useState(null);
  const results = searchRulesets(query);
  const effectiveRole = process === 'contractManagement' ? role : 'follows';
  const org = organisationOf(draft);
  const chosen = selected ? rulesetById(selected) : null;
  const reuse = Boolean(org && chosen && isForeign(draft, chosen));
  const target = selected && attachedIdFor(draft, selected);
  const already = selected
    ? draft.rulesets.some((a) => a.id === target && a.process === process)
    : false;
  return (
    <Section
      title="Add a ruleset"
      hint="Search the rules registry, or paste a CPRMV id. Everything else is fetched, not typed. (Fixture registry in this prototype.)"
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2">
          <label
            htmlFor="v2-ruleset-search"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            Ruleset
          </label>
          <input
            id="v2-ruleset-search"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            placeholder="Title or CPRMV id"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(null);
            }}
          />
          <ul className="mt-2 max-h-56 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-lg">
            {results.map((r) => (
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
              update((d) => attachRuleset(d, selected, process, effectiveRole));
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

export default function RulesetsTab({ draft, update }) {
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
                    onRemove={() => update((d) => detachRuleset(d, a))}
                  />
                ))}
              </ul>
            )}
          </Section>
        );
      })}
      <AddRuleset draft={draft} update={update} />
      <Outputs draft={draft} update={update} />
      <p className="text-sm text-gray-500">
        <button type="button" className={secondaryButton} disabled title="Phase 4">
          Create a new ruleset with an instrument…
        </button>{' '}
        Not in the prototype: picking an instrument to create a ruleset that does not exist yet.
      </p>
    </div>
  );
}
