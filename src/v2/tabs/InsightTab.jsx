import { runChecks, unboundConcepts } from '../checks';
import { CONCEPTS, METHODS, rulesetById } from '../fixtures/registry';
import { attachedRulesetIds, rulesetsOf } from '../model';
import { Badge, Section } from '../ui';
import { PROCESSES } from '../vocab';

export default function InsightTab({ draft }) {
  const ids = attachedRulesetIds(draft);
  const rulesets = ids.map(rulesetById).filter(Boolean);
  const concepts = [...new Set(rulesets.flatMap((r) => r.concepts))];
  const unbound = unboundConcepts(draft);
  const versionConflicts = runChecks(draft).filter((f) => f.message.includes('two versions'));
  return (
    <div>
      <p className="mb-6 text-sm text-gray-600">
        Read-only, from the attached rulesets through the CPRMV API. To change something, go to the
        instrument that owns the ruleset. <Badge color="amber">fictional fixture content</Badge>
      </p>

      <Section title="Conflicts">
        {versionConflicts.length + unbound.length === 0 ? (
          <p className="text-sm text-green-800">None found.</p>
        ) : (
          <ul aria-label="Conflicts" className="list-disc ml-5 text-sm space-y-1">
            {versionConflicts.map((f) => (
              <li key={f.message}>{f.message}</li>
            ))}
            {unbound.map((u) => (
              <li key={u.concept}>
                Concept <span className="font-mono">{u.concept}</span> appears as{' '}
                {u.names.map((n, i) => (
                  <span key={n}>
                    {i > 0 && ' and '}
                    <span className="font-mono">{n}</span>
                  </span>
                ))}
                , with no binding ruleset (ontologic echelon) to say they mean the same.
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Parameters" hint="Inputs, outputs and fixed values, by process.">
        {PROCESSES.map((p) => {
          const rows = rulesetsOf(draft, p.key)
            .map((a) => rulesetById(a.id))
            .filter(Boolean)
            .flatMap((r) => r.parameters.map((param) => ({ ...param, ruleset: r.id })));
          if (rows.length === 0) return null;
          return (
            <div key={p.key} className="mb-4">
              <h3 className="text-sm font-semibold text-gray-800 mb-1">{p.label}</h3>
              <table className="min-w-full text-sm border border-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    {['Parameter', 'Role', 'Type', 'Concept', 'Ruleset'].map((h) => (
                      <th
                        key={h}
                        scope="col"
                        className="px-3 py-1.5 text-left font-medium text-gray-700"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={`${row.ruleset}-${row.name}`} className="border-t border-gray-100">
                      <td className="px-3 py-1.5 font-mono">{row.name}</td>
                      <td className="px-3 py-1.5">{row.role}</td>
                      <td className="px-3 py-1.5">{row.type}</td>
                      <td className="px-3 py-1.5">
                        {row.concept ?? <Badge color="amber">no source</Badge>}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-xs text-gray-500">{row.ruleset}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </Section>

      <Section title="Concepts" hint="Used by the parameters, with their SKOS labels.">
        <dl className="text-sm">
          {concepts.map((c) => (
            <div key={c} className="py-1">
              <dt className="inline font-mono">{c}</dt>
              <dd className="inline text-gray-600"> — {CONCEPTS[c]}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section
        title="Rules"
        hint="Per ruleset, with the source text where the ruleset is a legal source."
      >
        {rulesets
          .filter((r) => r.rules.length)
          .map((r) => (
            <div key={r.id} className="mb-4">
              <h3 className="text-sm font-semibold text-gray-800">
                {r.title} <Badge>{METHODS[r.method]?.kind}</Badge>
              </h3>
              <ul className="ml-1 mt-1 space-y-1">
                {r.rules.map((rule) => (
                  <li key={rule.id} className="text-sm">
                    <span className="font-mono text-xs text-gray-500 mr-2">{rule.id}</span>
                    {rule.text}
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </Section>
    </div>
  );
}
