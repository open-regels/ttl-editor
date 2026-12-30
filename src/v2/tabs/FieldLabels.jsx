import { declaredFields, missingLabels, ownExplanations, setFieldLabels } from '../authored';
import { Section } from '../ui';
import { LANGUAGES } from '../vocab';

const input = 'w-full px-2 py-1 border border-gray-300 rounded text-sm';

const languageLabel = (lang) => LANGUAGES[lang]?.label ?? lang;

/**
 * The words the PRA asks a declared field with (PLAN.md, 4.3): the fields the bindings of
 * execution declare are not My Data fields the app knows, so each explanation this service
 * writes labels them in its language: a label, an optional hint, and for a code field a label
 * per option. They are written into the explanation's file (`fields`), as the PRA reads it.
 */
export default function FieldLabels({ draft, update }) {
  if (!draft.processes.execution.channels.some((c) => c.type === 'pra')) return null;
  const fields = declaredFields(draft);
  if (!fields.length) return null;
  const explanations = ownExplanations(draft);
  const change = (id, field, labels, patch) =>
    update((d) => setFieldLabels(d, id, field.id, { ...labels, ...patch }));

  return (
    <Section
      title="Field labels"
      hint="The fields the binding declares, which the PRA asks the citizen for. Each explanation labels them in its language; the PRA shows the code where a label is missing."
    >
      {explanations.length === 0 ? (
        <p className="text-sm text-gray-500">
          No explanation this service writes is followed in execution: its labels have nowhere to
          go.
        </p>
      ) : (
        <ul className="space-y-4">
          {fields.map((field) => (
            <li key={field.id} className="border border-gray-200 rounded-lg p-3">
              <p className="text-sm">
                <span className="font-mono font-medium">{field.id}</span>{' '}
                <span className="text-gray-500">({field.type})</span>
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
                {explanations.map(({ ruleset, labels: all }) => {
                  const labels = all[field.id] ?? {};
                  const lang = languageLabel(ruleset.language);
                  const missing = missingLabels(field, labels);
                  return (
                    <fieldset key={ruleset.id} className="space-y-1">
                      <legend className="text-xs font-medium text-gray-700">
                        {lang} <span className="font-mono text-gray-400">({ruleset.id})</span>
                      </legend>
                      <input
                        className={input}
                        aria-label={`Label of ${field.id} in ${lang}`}
                        placeholder="Label"
                        value={labels.label ?? ''}
                        onChange={(e) =>
                          change(ruleset.id, field, labels, { label: e.target.value })
                        }
                      />
                      <input
                        className={input}
                        aria-label={`Hint for ${field.id} in ${lang}`}
                        placeholder="Hint (optional)"
                        value={labels.hint ?? ''}
                        onChange={(e) =>
                          change(ruleset.id, field, labels, { hint: e.target.value })
                        }
                      />
                      {field.options.map((option) => (
                        <label key={option} className="flex items-center gap-2 text-xs">
                          <span className="font-mono w-40 shrink-0 truncate" title={option}>
                            {option}
                          </span>
                          <input
                            className={input}
                            aria-label={`Label of ${field.id} ${option} in ${lang}`}
                            value={labels.options?.[option] ?? ''}
                            onChange={(e) =>
                              change(ruleset.id, field, labels, {
                                options: { ...labels.options, [option]: e.target.value },
                              })
                            }
                          />
                        </label>
                      ))}
                      {missing.length > 0 && (
                        <p className="text-xs text-amber-800">Lacks {missing.join(' and ')}.</p>
                      )}
                    </fieldset>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
