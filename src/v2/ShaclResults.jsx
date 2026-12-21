// The SHACL part of Check (PLAN.md, 4.5 and phase 2): the package validated in the browser
// against CPRMV 0.4.4, CPSV-AP 3.2.0 and the proposal shapes. It runs again, shortly after
// the draft stops changing, for as long as the Check panel is open.

import { CheckCircle, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { organisationOf } from './model';
import { packageFiles } from './package';
import { validatePackage } from './shacl';
import { Badge } from './ui';

/** How long the draft has to stay unchanged before SHACL runs again, in milliseconds. */
export const SHACL_DELAY = 300;

/** The known results of a run, once per reason, with how often each occurs. */
function knownByReason(results) {
  const counts = new Map();
  for (const r of results.filter((x) => x.known))
    counts.set(r.known, (counts.get(r.known) ?? 0) + 1);
  return [...counts];
}

function Run({ run, onGoTo, tabLabel }) {
  const open = run.results.filter((r) => !r.known);
  const known = knownByReason(run.results);
  return (
    <li className="text-sm">
      <div className="flex items-center gap-2">
        <span className="font-medium">{run.label}</span>
        {open.length === 0 ? (
          <Badge color="green">conforms</Badge>
        ) : (
          <Badge color="red">
            {open.length} result{open.length > 1 ? 's' : ''}
          </Badge>
        )}
      </div>
      {open.length > 0 && (
        <ul className="mt-1 ml-4 space-y-1">
          {open.map((r, i) => (
            <li key={`${r.message}-${i}`} className="flex items-start gap-2">
              <span className="flex-1 break-all">{r.message}</span>
              <button
                type="button"
                className="text-indigo-700 hover:underline text-xs whitespace-nowrap"
                onClick={() => onGoTo(r.tab)}
              >
                Go to {tabLabel(r.tab)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {known.length > 0 && (
        <details className="mt-1 ml-4 text-xs text-gray-600">
          <summary>
            {known.reduce((sum, [, count]) => sum + count, 0)} known, expected while CPRMV decides
          </summary>
          <ul className="mt-1 ml-4 list-disc">
            {known.map(([reason, count]) => (
              <li key={reason}>
                {reason}
                {count > 1 && ` (${count}×)`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

export default function ShaclResults({ draft, onGoTo, tabLabel }) {
  // The latest finished validation, with the draft it was run on: while that is not the
  // current draft, a run is pending.
  const [state, setState] = useState({ draft: null });
  const org = organisationOf(draft);
  const running = Boolean(org) && state.draft !== draft;

  useEffect(() => {
    if (!org) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      validatePackage(draft, packageFiles(draft))
        .then((runs) => !cancelled && setState({ draft, runs }))
        .catch((error) => !cancelled && setState({ draft, error: error.message }));
    }, SHACL_DELAY);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, org]);

  return (
    <section aria-label="SHACL validation" className="mt-3 pt-3 border-t border-gray-100">
      <h3 className="text-sm font-semibold mb-1 flex items-center gap-2">
        SHACL
        {running && (
          <span className="text-xs font-normal text-gray-500 flex items-center gap-1">
            <Loader2 size={12} className="animate-spin" /> validating…
          </span>
        )}
      </h3>
      {!org ? (
        <p className="text-sm text-gray-600">Choose an organisation to validate the package.</p>
      ) : state.error ? (
        <p role="alert" className="text-sm text-red-800">
          SHACL could not run: {state.error}
        </p>
      ) : state.runs ? (
        <ul className="space-y-2">
          {state.runs.map((run) => (
            <Run key={run.key} run={run} onGoTo={onGoTo} tabLabel={tabLabel} />
          ))}
        </ul>
      ) : null}
      {state.runs?.every((run) => run.results.every((r) => r.known)) && (
        <p className="text-xs text-green-800 mt-2 flex items-center gap-1">
          <CheckCircle size={14} /> The package conforms, apart from what CPRMV is still to decide.
        </p>
      )}
    </section>
  );
}
