// The v2 CPSV editor prototype (PLAN.md, phase 1): four tabs, Check and Publish,
// on fixture data. Opened at /?v2, next to the current editor (decision D9).
// No sign-in: drafting is anonymous.

import { CheckCircle, Download, Info, RotateCcw, Send, X } from 'lucide-react';
import { useMemo, useState } from 'react';

import { runChecks } from './checks';
import { CURRENT_CATALOG } from './fixtures/registry';
import { catalogId, exampleDraft, organisationOf } from './model';
import { catalogTurtle, generateTurtle } from './serialize';
import ChannelsTab from './tabs/ChannelsTab';
import InsightTab from './tabs/InsightTab';
import RulesetsTab from './tabs/RulesetsTab';
import ServiceTab from './tabs/ServiceTab';
import { Badge, primaryButton, secondaryButton } from './ui';

const TABS = [
  { key: 'service', label: 'Service', Component: ServiceTab },
  { key: 'rulesets', label: 'Rulesets', Component: RulesetsTab },
  { key: 'channels', label: 'Channels', Component: ChannelsTab },
  { key: 'insight', label: 'Insight', Component: InsightTab },
];

const LEVEL = {
  error: { color: 'red', label: 'Error' },
  warning: { color: 'amber', label: 'Warning' },
  info: { color: 'gray', label: 'Note' },
};

function Dialog({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="v2-dialog-title"
        className="bg-white rounded-lg shadow-xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6"
      >
        <div className="flex items-start justify-between mb-4">
          <h2 id="v2-dialog-title" className="text-xl font-semibold">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close the dialog"
            onClick={onClose}
            className="p-1 rounded hover:bg-gray-100"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function CheckPanel({ findings, onGoTo, onClose }) {
  return (
    <div className="mb-6 p-4 rounded-lg border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-semibold">Check</h2>
        <button
          type="button"
          aria-label="Close the check results"
          onClick={onClose}
          className="p-1 rounded hover:bg-gray-100"
        >
          <X size={16} />
        </button>
      </div>
      {findings.length === 0 ? (
        <p className="text-sm text-green-800 flex items-center gap-2">
          <CheckCircle size={16} /> No findings.
        </p>
      ) : (
        <ul className="space-y-1">
          {findings.map((f) => (
            <li key={f.message} className="text-sm flex items-start gap-2">
              <Badge color={LEVEL[f.level].color}>{LEVEL[f.level].label}</Badge>
              <span className="flex-1">{f.message}</span>
              <button
                type="button"
                className="text-indigo-700 hover:underline text-xs whitespace-nowrap"
                onClick={() => onGoTo(f.tab)}
              >
                Go to {TABS.find((t) => t.key === f.tab)?.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-gray-500 mt-2">
        SHACL (CPRMV 0.4.4, CPSV-AP 3.2.0 and the proposal shapes) runs in phase 2; until then
        examples/v2/validate.sh checks the example.
      </p>
    </div>
  );
}

function PublishDialog({ draft, findings, onClose }) {
  const org = organisationOf(draft);
  const current = CURRENT_CATALOG[org.iri];
  const errors = findings.filter((f) => f.level === 'error');
  return (
    <Dialog title="Publish a new catalog version" onClose={onClose}>
      <p className="text-sm text-gray-700 mb-3">
        Publishing creates a new, immutable version of {org.name}&apos;s service catalog. It holds
        this service&apos;s new description and the other services unchanged. A version can later be
        invalidated, never edited or deleted.
      </p>
      <dl className="grid grid-cols-2 gap-2 text-sm mb-4">
        <dt className="text-gray-500">New version</dt>
        <dd className="font-mono">{catalogId(draft)}</dd>
        <dt className="text-gray-500">Replaces</dt>
        <dd className="font-mono">{current?.id ?? 'nothing: the first version'}</dd>
        <dt className="text-gray-500">Valid from</dt>
        <dd>{draft.catalog.validFrom}</dd>
      </dl>
      {errors.length > 0 && (
        <p className="text-sm text-red-700 mb-3">
          {errors.length} error{errors.length > 1 ? 's' : ''} to fix first: run Check.
        </p>
      )}
      <pre className="text-xs bg-gray-900 text-gray-100 p-3 rounded overflow-x-auto mb-4">
        {catalogTurtle(draft, current?.services)}
      </pre>
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onClose}>
          Close
        </button>
        <button
          type="button"
          className={primaryButton}
          disabled
          title="Phase 7: the service register"
        >
          <Send size={16} /> Publish (not in the prototype)
        </button>
      </div>
    </Dialog>
  );
}

function AboutDialog({ onClose }) {
  return (
    <Dialog title="About this prototype" onClose={onClose}>
      <div className="text-sm text-gray-700 space-y-3">
        <p>
          This is phase 1 of the plan to turn the TTL editor into a CPSV editor that follows CPRMV
          0.4.4 (PLAN.md in the repository). It shows how the new editor would look and work, and
          the service description it would write.
        </p>
        <p>
          <strong>Everything comes from fixtures:</strong> organisations, rulesets, rules,
          parameters and concepts. Ruleset ids carry _PLACEHOLDER. Nothing is fetched, saved or
          published. The code lists are real: the TOOI TOP list and the Europass channel types.
        </p>
        <p>
          With the example unchanged, the Turtle on the right is the same graph as
          examples/v2/service-description.ttl, which validates against CPRMV 0.4.4 and CPSV-AP
          3.2.0. Terms under cprmvp: are proposals to CPRMV, not part of it.
        </p>
        <p>
          The current editor is unchanged, at the same address without ?v2. The changelog moves here
          when v2 replaces it.
        </p>
      </div>
    </Dialog>
  );
}

export default function V2App() {
  const [draft, setDraft] = useState(exampleDraft);
  const [tab, setTab] = useState('service');
  const [showCheck, setShowCheck] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [withCatalog, setWithCatalog] = useState(true);

  /** Change the draft through a mutating function on a copy. */
  const update = (mutate) =>
    setDraft((current) => {
      const next = structuredClone(current);
      mutate(next);
      return next;
    });

  const org = organisationOf(draft);
  const findings = useMemo(() => runChecks(draft), [draft]);
  const turtle = useMemo(() => {
    if (!org) return '# Choose an organisation on the Service tab.\n';
    return generateTurtle(draft, { catalog: withCatalog });
  }, [draft, org, withCatalog]);

  const download = () => {
    const blob = new Blob([turtle], { type: 'text/turtle' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'service-description.ttl';
    a.click();
    URL.revokeObjectURL(url);
  };

  const { Component } = TABS.find((t) => t.key === tab);
  const errorCount = findings.filter((f) => f.level === 'error').length;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 py-6 px-4">
      <div className="max-w-[1600px] mx-auto">
        <div className="mb-4 px-4 py-2 rounded-lg bg-amber-100 text-amber-900 text-sm">
          Prototype on fixture data (PLAN.md, phase 1). Nothing is fetched, saved or published.
        </div>
        <header className="bg-white rounded-lg shadow-lg p-5 mb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">CPSV editor</h1>
            <p className="text-gray-600">
              {draft.title.nl || 'Untitled service'}
              {org && <> · {org.name}</>} · <Badge color="amber">draft</Badge>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={secondaryButton}
              onClick={() => {
                setDraft(exampleDraft());
                setShowCheck(false);
              }}
            >
              <RotateCcw size={16} /> Reset the example
            </button>
            <button type="button" className={secondaryButton} onClick={() => setDialog('about')}>
              <Info size={16} /> About
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
          <main className="xl:col-span-3 bg-white rounded-lg shadow-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between border-b border-gray-200 px-4">
              <div role="tablist" aria-label="Editor sections" className="flex">
                {TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    id={`v2-tab-${t.key}`}
                    aria-selected={tab === t.key}
                    aria-controls="v2-tabpanel"
                    onClick={() => setTab(t.key)}
                    className={`px-4 py-3 text-sm font-medium border-b-2 -mb-px ${
                      tab === t.key
                        ? 'border-indigo-600 text-indigo-700'
                        : 'border-transparent text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 py-2">
                <button
                  type="button"
                  className={secondaryButton}
                  onClick={() => setShowCheck(true)}
                >
                  <CheckCircle size={16} /> Check
                  {errorCount > 0 && <Badge color="red">{errorCount}</Badge>}
                </button>
                <button
                  type="button"
                  className={primaryButton}
                  disabled={!org}
                  title={org ? undefined : 'Choose an organisation first'}
                  onClick={() => setDialog('publish')}
                >
                  <Send size={16} /> Publish…
                </button>
              </div>
            </div>
            <div id="v2-tabpanel" role="tabpanel" aria-labelledby={`v2-tab-${tab}`} className="p-6">
              {showCheck && (
                <CheckPanel
                  findings={findings}
                  onGoTo={(key) => setTab(key)}
                  onClose={() => setShowCheck(false)}
                />
              )}
              <Component draft={draft} update={update} />
            </div>
          </main>

          <aside className="xl:col-span-2 bg-white rounded-lg shadow-lg p-4 flex flex-col min-h-[400px]">
            <div className="flex items-center justify-between mb-2 gap-2">
              <h2 className="font-semibold">service-description.ttl</h2>
              <button type="button" className={secondaryButton} onClick={download} disabled={!org}>
                <Download size={16} /> Download
              </button>
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700 mb-2">
              <input
                type="checkbox"
                checked={withCatalog}
                onChange={(e) => setWithCatalog(e.target.checked)}
              />
              Include the catalog version a publish would create
            </label>
            <pre
              aria-label="Generated Turtle"
              className="flex-1 text-xs bg-gray-900 text-gray-100 p-3 rounded overflow-auto xl:max-h-[calc(100vh-14rem)]"
            >
              {turtle}
            </pre>
          </aside>
        </div>
      </div>

      {dialog === 'publish' && (
        <PublishDialog draft={draft} findings={findings} onClose={() => setDialog(null)} />
      )}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
