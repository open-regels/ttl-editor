import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';

import { boundParameters } from '../authored';
import { runChecks, unboundConcepts } from '../checks';
import { loadMethods, publicationMethods } from '../cprmv';
import { decisionsOf } from '../dmn13';
import { attachedRulesetIds, registryRuleset, resolveRuleset, rulesetsOf } from '../model';
import { cockpitOf, engineOf } from '../publishers/iouOperaton';
import { Badge } from '../ui';
import { PROCESSES } from '../vocab';

// What the Insight tab showed (PLAN.md, 4.4 and phase 5), per ruleset, for the Rulesets tab
// (phase 8): read-only, from what the CPRMV API says of the attached rulesets. Where the API
// does not say something yet, it says so rather than guessing; what dmn13 does not give is
// asked of CPRMV in open-regels/cprmv#101.

export const LDE = 'https://linkeddata.open-regels.nl/';
const ISSUE_101 = 'The CPRMV API does not give it yet (open-regels/cprmv#101)';

/**
 * Where to change a ruleset: the instrument or publication that owns it, never a field here. A
 * decision model's is the Operaton the CPRMV API's methods name (`engine`), not a host written
 * into the editor: the build names none of its servers (scripts/runtime-config.mjs).
 */
export function changeLink(ruleset, engine) {
  if (ruleset.source !== 'cprmv') return null;
  if (ruleset.legalResource) return { href: ruleset.legalResource, label: 'its publication' };
  if (ruleset.method === 'dmn13' && engine) return { href: cockpitOf(engine), label: 'Operaton' };
  return null;
}

/** The Operaton engine of the CPRMV API's Operaton methods, or null until it is known. */
export function useOperatonEngine() {
  const [engine, setEngine] = useState(null);
  useEffect(() => {
    let live = true;
    loadMethods().then(
      (graph) => {
        const found = publicationMethods(graph)
          .filter((m) => m.chain.includes('operaton'))
          .map(engineOf)
          .find(Boolean);
        if (live) setEngine(found ?? null);
      },
      () => {} // no link then: the API's methods are not needed for anything else here
    );
    return () => {
      live = false;
    };
  }, []);
  return engine;
}

/** Whether a rule should state its source: not in a legal source, and in a DMN only a decision. */
const expectsSource = (ruleset, rule) =>
  ruleset.echelon !== 'Natural' &&
  (ruleset.method !== 'dmn13' ||
    ruleset.source !== 'cprmv' ||
    decisionsOf(ruleset.rules).includes(rule));

/** Rules that say they are based on this one, among the attached rulesets. */
const usedBy = (rulesets, rulesetId, ruleId) =>
  rulesets.flatMap((r) =>
    r.rules
      .filter((rule) =>
        (rule.basedOn ?? []).some((b) => b.ruleset === rulesetId && b.rule === ruleId)
      )
      .map((rule) => ({ ruleset: r, rule }))
  );

function RuleLinks({ draft, ruleset, rule, rulesets }) {
  const sources = rule.basedOn ?? [];
  const users = usedBy(rulesets, ruleset.id, rule.id);
  const missing = sources.length === 0 && expectsSource(ruleset, rule);
  if (!sources.length && !users.length && !missing) return null;
  return (
    <div className="ml-6 text-xs text-gray-600 space-y-0.5">
      {sources.map((b) => (
        <div key={`${b.ruleset}-${b.rule}`}>
          based on <span className="font-mono">{b.rule}</span> in{' '}
          {registryRuleset(draft, b.ruleset)?.title ?? b.ruleset}
        </div>
      ))}
      {users.map((u) => (
        <div key={`${u.ruleset.id}-${u.rule.id}`}>
          used by <span className="font-mono">{u.rule.id}</span> in {u.ruleset.title}
        </div>
      ))}
      {missing && (
        <Badge color="amber" title="The rule does not say which rule it is based on">
          no source given
        </Badge>
      )}
    </div>
  );
}

/** A rule's parts, nested, each with its own text. */
function Parts({ parts }) {
  if (!parts?.length) return null;
  return (
    <ul className="ml-4 border-l border-gray-200 pl-3 space-y-0.5">
      {parts.map((part, i) => (
        <li key={`${part.id}-${i}`} className="text-sm">
          <span className="font-mono text-xs text-gray-500 mr-2">{part.id}</span>
          {part.own}
          <Parts parts={part.parts} />
        </li>
      ))}
    </ul>
  );
}

/** Where to change it, and its rules with what they are based on and what uses them. */
export function Rules({ draft, ruleset, rulesets, engine }) {
  const change = changeLink(ruleset, engine);
  return (
    <div>
      {change && (
        <p className="text-xs mb-2">
          <a
            className="inline-flex items-center gap-1 text-indigo-700 underline"
            href={change.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={12} /> Change it in {change.label}
          </a>
        </p>
      )}
      {ruleset.implicitFrom ? (
        <p className="text-sm text-gray-600">
          All the rules of{' '}
          {registryRuleset(draft, ruleset.implicitFrom)?.title ?? ruleset.implicitFrom}, implicitly:
          a local variant with the same method copies none.
        </p>
      ) : ruleset.rules.length ? (
        <ul aria-label={`Rules of ${ruleset.title}`} className="ml-1 space-y-1">
          {ruleset.rules.map((rule, i) => (
            <li key={`${rule.id}-${i}`} className="text-sm">
              <span className="font-mono text-xs text-gray-500 mr-2">{rule.id}</span>
              {rule.own ?? rule.text}
              <RuleLinks draft={draft} ruleset={ruleset} rule={rule} rulesets={rulesets} />
              <Parts parts={rule.parts} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-500">No rules given.</p>
      )}
    </div>
  );
}

/** How many rules a ruleset has, for its summary. */
export const ruleCount = (ruleset) =>
  ruleset.implicitFrom
    ? 'its original’s rules'
    : `${ruleset.rules.length} rule${ruleset.rules.length === 1 ? '' : 's'}`;

const ROLE = { input: 'input', output: 'output', constant: 'fixed value' };

function ParameterRow({ row }) {
  return (
    <tr className="border-t border-gray-100">
      <td className="px-3 py-1.5 font-mono">
        {row.name}{' '}
        {row.named === false && (
          <Badge color="amber" title={ISSUE_101}>
            id: name not given
          </Badge>
        )}
      </td>
      <td className="px-3 py-1.5">{ROLE[row.role] ?? row.role}</td>
      <td className="px-3 py-1.5">
        {row.type ?? (
          <span className="text-gray-500" title={ISSUE_101}>
            not given
          </span>
        )}
      </td>
      <td className="px-3 py-1.5">
        {row.concept ? (
          <>
            {row.concept}
            {row.via && <span className="text-xs text-gray-500"> (via {row.via})</span>}
          </>
        ) : 'fixed' in row ? (
          <Badge color="amber" title={`Set by ${row.via}: a fixed value, with no legal source`}>
            fixed: {String(row.fixed)}
          </Badge>
        ) : row.filled ? (
          <span className="text-xs text-gray-500">filled by {row.via}</span>
        ) : row.role !== 'output' ? (
          <Badge color="amber">no source</Badge>
        ) : (
          <span className="text-gray-400">—</span>
        )}
      </td>
      <td className="px-3 py-1.5 font-mono text-xs">{(row.decisions ?? []).join(', ')}</td>
    </tr>
  );
}

/** The processes a ruleset is attached to, in USM order. */
export const processesOf = (draft, id) =>
  PROCESSES.filter((p) => rulesetsOf(draft, p.key).some((a) => a.id === id)).map((p) => p.label);

/** A ruleset's inputs, outputs and fixed values. */
export function ParameterTable({ draft, ruleset }) {
  const rows = draft ? boundParameters(draft, ruleset) : ruleset.parameters;
  if (!ruleset.parameters.length)
    return <p className="text-sm text-gray-500">It names no parameters.</p>;
  return (
    <table
      className="min-w-full text-sm border border-gray-200"
      aria-label={`Parameters of ${ruleset.title}`}
    >
      <thead className="bg-gray-50">
        <tr>
          {['Parameter', 'Role', 'Type', 'Concept', 'Decision'].map((h) => (
            <th key={h} scope="col" className="px-3 py-1.5 text-left font-medium text-gray-700">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <ParameterRow key={`${row.role}-${row.name}`} row={row} />
        ))}
      </tbody>
    </table>
  );
}

/**
 * The conflicts among these rulesets, each with the rulesets it concerns: two versions of one
 * lineage in a process, a concept two parameters name differently without a binding, and
 * parameters no concept gives a meaning.
 */
export function conflictsOf(draft, ids) {
  const shown = new Set(ids);
  const versions = runChecks(draft)
    .filter((f) => f.message.includes('two versions'))
    .map((f) => ({
      key: f.message,
      kind: 'versions',
      message: f.message,
      ids: attachedRulesetIds(draft).filter((id) => f.message.includes(id)),
    }));
  const unbound = unboundConcepts(draft).map((u) => ({
    key: u.concept,
    kind: 'unbound',
    ...u,
    ids: attachedRulesetIds(draft).filter((id) =>
      (resolveRuleset(draft, id)?.parameters ?? []).some((p) => p.concept === u.concept)
    ),
  }));
  // Not the outputs: an output means what the model makes of it. A binding gives an input the
  // My Data field it is filled from. A fixed value, a constant of the model or a number its
  // binding fills in, is named apart: it should have a legal source, not a concept alone.
  const unsourced = ids
    .map((id) => resolveRuleset(draft, id))
    .map((r) => {
      const open = boundParameters(draft, r).filter((p) => !p.concept && p.role !== 'output');
      const fixed = (p) => p.role === 'constant' || 'fixed' in p;
      return {
        r,
        count: open.filter((p) => !fixed(p) && !p.filled).length,
        fixed: open.filter(fixed).length,
      };
    })
    .filter((u) => u.count || u.fixed)
    .map((u) => ({ key: `unsourced ${u.r.id}`, kind: 'unsourced', ...u, ids: [u.r.id] }));
  return [...versions, ...unbound, ...unsourced].filter((c) => c.ids.some((id) => shown.has(id)));
}

/** One conflict, as a sentence. */
export function Conflict({ conflict: c }) {
  if (c.kind === 'versions') return c.message;
  if (c.kind === 'unbound')
    return (
      <>
        Concept <span className="font-mono">{c.concept}</span> appears as{' '}
        {c.names.map((n, i) => (
          <span key={n}>
            {i > 0 && ' and '}
            <span className="font-mono">{n}</span>
          </span>
        ))}
        , with no binding ruleset (ontologic echelon) to say they mean the same.
      </>
    );
  const parts = [];
  if (c.count)
    parts.push(
      c.count === 1
        ? `1 input of ${c.r.title} has no source: no concept or binding says what it means`
        : `${c.count} inputs of ${c.r.title} have no source: no concept or binding says what they mean`
    );
  if (c.fixed)
    parts.push(
      `${c.fixed === 1 ? '1 fixed value' : `${c.fixed} fixed values`}${parts.length ? '' : ` of ${c.r.title}`} ${c.fixed === 1 ? 'has' : 'have'} no source: no concept or legal source gives ${c.fixed === 1 ? 'it' : 'them'}`
    );
  return `${parts.join('; ')}.`;
}

/** The concepts these rulesets' parameters use, by their identifiers. */
export function Concepts({ rulesets }) {
  const concepts = [...new Set(rulesets.flatMap((r) => r.concepts))];
  if (!concepts.length)
    return (
      <p className="text-sm text-gray-500">
        None published yet: no semantic ruleset here gives concepts.
      </p>
    );
  return (
    <dl className="text-sm">
      {concepts.map((c) => (
        <div key={c} className="py-1">
          <dt className="inline font-mono">{c}</dt>
        </div>
      ))}
    </dl>
  );
}

/** Where chains of decisions are composed, for the bindings. */
export function ComposedInLde() {
  return (
    <p className="text-xs text-gray-600 mt-1">
      Chains of decisions that share parameters are composed in the{' '}
      <a className="text-indigo-700 underline" href={LDE} target="_blank" rel="noopener noreferrer">
        Linked Data Explorer
      </a>
      .
    </p>
  );
}
