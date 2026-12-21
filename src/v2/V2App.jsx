// The v2 CPSV editor prototype (PLAN.md, phases 1 to 4): four tabs, Check and Publish, with an
// RDF core: the package is written as RDF, read back by Open, and validated with SHACL under
// Check. The Service tab is live (organisations and the TOP list), and so are the rulesets the
// CPRMV API has; the rest is fixture data.
// Opened at /?v2, next to the current editor (decision D9).
// No sign-in: drafting is anonymous.

import {
  CheckCircle,
  Download,
  FileText,
  FolderOpen,
  Image,
  Info,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import { runChecks } from './checks';
import { lookUpRuleset } from './cprmv';
import { CURRENT_CATALOG, currentServices } from './fixtures/registry';
import {
  catalogId,
  exampleDraft,
  organisationOf,
  rememberRuleset,
  serviceIri,
  unknownRulesetIds,
} from './model';
import { INCLUDE_OPTIONS, PACKAGE_FOLDER, packageFiles, zipPackage } from './package';
import { readPackage, unzipPackage } from './read';
import { catalogTurtle } from './serialize';
import ShaclResults from './ShaclResults';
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

const tabLabel = (key) => TABS.find((t) => t.key === key)?.label;

function CheckPanel({ draft, findings, onGoTo, onClose }) {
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
                Go to {tabLabel(f.tab)}
              </button>
            </li>
          ))}
        </ul>
      )}
      <ShaclResults draft={draft} onGoTo={onGoTo} tabLabel={tabLabel} />
    </div>
  );
}

function PublishDialog({ draft, findings, onClose }) {
  const org = organisationOf(draft);
  const current = CURRENT_CATALOG[org.iri];
  const own = serviceIri(draft);
  const others = currentServices(org.iri).filter((sv) => sv.iri !== own);
  const isChange = currentServices(org.iri).some((sv) => sv.iri === own);
  const errors = findings.filter((f) => f.level === 'error');
  return (
    <Dialog title="Publish a new catalog version" onClose={onClose}>
      <p className="text-sm text-gray-700 mb-3">
        Publishing creates a new, immutable version of {org.name}&apos;s service catalog. It holds
        this service&apos;s new description and the other services unchanged. A version can later be
        invalidated, never edited or deleted.
      </p>
      <p className="text-sm text-gray-700 mb-3">
        The editor is a component of the IOU, so Publish hands the service model package on: first
        the service description and the logo to the Linked Data Explorer, as the current editor
        does. Where the package itself is published is not decided yet (PLAN.md, D13).
      </p>
      <dl className="grid grid-cols-2 gap-2 text-sm mb-4">
        <dt className="text-gray-500">New version</dt>
        <dd className="font-mono">{catalogId(draft)}</dd>
        <dt className="text-gray-500">Replaces</dt>
        <dd className="font-mono">{current?.id ?? 'nothing: the first version'}</dd>
        <dt className="text-gray-500">Valid from</dt>
        <dd>{draft.catalog.validFrom}</dd>
        <dt className="text-gray-500">This service</dt>
        <dd>{isChange ? 'changed: its new description' : 'new in this version'}</dd>
        <dt className="text-gray-500">Unchanged</dt>
        <dd>{others.length ? others.map((sv) => sv.title).join(', ') : 'no other services'}</dd>
      </dl>
      <p className="text-xs text-gray-500 mb-3">
        The package&apos;s catalog.ttl holds only this service&apos;s part of the version, as the
        CPRMV API gives one rule wrapped in its ruleset; the whole version is the register&apos;s.
      </p>
      {errors.length > 0 && (
        <p className="text-sm text-red-700 mb-3">
          {errors.length} error{errors.length > 1 ? 's' : ''} to fix first: run Check.
        </p>
      )}
      <pre className="text-xs bg-gray-900 text-gray-100 p-3 rounded overflow-x-auto mb-4">
        {catalogTurtle(
          draft,
          currentServices(org.iri).map((sv) => sv.iri)
        )}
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

function PackagePanel({ draft }) {
  const [include, setInclude] = useState('none');
  const [selected, setSelected] = useState('service-description.ttl');
  const org = organisationOf(draft);
  const files = useMemo(() => (org ? packageFiles(draft, include) : []), [draft, org, include]);
  const file = files.find((f) => f.path === selected) ?? files[0];

  const download = () => {
    const blob = new Blob([zipPackage(files)], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${PACKAGE_FOLDER}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="xl:col-span-2 bg-white rounded-lg shadow-lg p-4 flex flex-col min-h-[400px]">
      <div className="flex items-center justify-between mb-1 gap-2">
        <h2 className="font-semibold">Service model package</h2>
        <button type="button" className={secondaryButton} onClick={download} disabled={!org}>
          <Download size={16} /> Download {PACKAGE_FOLDER}.zip
        </button>
      </div>
      <p className="text-xs text-gray-500 mb-3">
        What the editor builds and publishes, not only the service description (PLAN.md, 6.3).
      </p>
      {org ? (
        <>
          <ul aria-label="Package files" className="mb-3 text-sm font-mono">
            {files.map((f) => (
              <li key={f.path}>
                <button
                  type="button"
                  aria-pressed={f === file}
                  onClick={() => setSelected(f.path)}
                  className={`w-full text-left px-2 py-0.5 rounded flex items-center gap-2 ${
                    f === file ? 'bg-indigo-50 text-indigo-800' : 'hover:bg-gray-50'
                  }`}
                >
                  {f.kind === 'image' ? <Image size={14} /> : <FileText size={14} />}
                  <span className="break-all">{f.path}</span>
                  {f.external && <Badge color="indigo">other service</Badge>}
                </button>
              </li>
            ))}
          </ul>
          <label htmlFor="v2-include" className="block text-xs text-gray-600 mb-1">
            Rulesets of other services
          </label>
          <select
            id="v2-include"
            className="mb-3 px-2 py-1 border border-gray-300 rounded text-sm"
            value={include}
            onChange={(e) => setInclude(e.target.value)}
          >
            {INCLUDE_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
          {file.kind === 'image' ? (
            <img
              src={`data:${file.type};base64,${file.content}`}
              alt={`Contents of ${file.path}`}
              className="max-h-48 object-contain self-start border border-gray-200 rounded p-2"
            />
          ) : (
            <pre
              aria-label={`Contents of ${file.path}`}
              className="flex-1 text-xs bg-gray-900 text-gray-100 p-3 rounded overflow-auto xl:max-h-[calc(100vh-22rem)]"
            >
              {file.content}
            </pre>
          )}
        </>
      ) : (
        <p className="text-sm text-gray-600">Choose an organisation on the Service tab.</p>
      )}
    </aside>
  );
}

function AboutDialog({ onClose }) {
  return (
    <Dialog title="About this prototype" onClose={onClose}>
      <div className="text-sm text-gray-700 space-y-3">
        <p>
          This is the prototype of the plan to turn the TTL editor into a CPSV editor that follows
          CPRMV 0.4.4 (PLAN.md in the repository), at phase 6. It shows how the new editor would
          look and work, and the service model package it would write.
        </p>
        <p>
          Phase 2 put an RDF core under it (N3.js): every file of the package is written as RDF,
          Open reads a downloaded package back into the same draft, and Check validates the package
          with SHACL in the browser.
        </p>
        <p>
          Phase 3 made the Service tab live: the organisation is searched in TOOI and described by
          ROO, now through the CPRMV API, and the themes are the TOOI TOP list from its resolver.
        </p>
        <p>
          Phase 4 made the Rulesets tab live: a ruleset is added by its CPRMV id or a reference, and
          its title, method, echelon, validity and rules come from the CPRMV API, which also says
          when a newer version is in effect. The example&apos;s regulation is the real one.
        </p>
        <p>
          Phase 4b added the publisher modules: a ruleset that does not exist yet is published with
          the module for its CPRMV method, a link to its own application, or for a DMN, the
          IOU&apos;s Operaton through the Linked Data Explorer&apos;s backend. Publishing for real
          needs an author&apos;s sign-in; drafting needs none.
        </p>
        <p>
          Phase 5 put the Insight tab on the CPRMV API: the rules of every attached ruleset as a
          tree, and a decision model&apos;s inputs, outputs and fixed values as far as the API gives
          them. What it does not give yet (names, types, which decision uses which input, the rule a
          decision is based on) is marked, and asked of CPRMV in open-regels/cprmv#101.
        </p>
        <p>
          Phase 6 put the channels&apos; details in the graph: each channel&apos;s URL, phone,
          e-mail, address and opening hours go on a CPSV-AP contact point. The PRA, a PA and an API
          say which kind of &quot;Other&quot; channel they are, and the Channels tab says what the
          PRA and a PA still need.
        </p>
        <p>
          <strong>The rest comes from fixtures:</strong> the rulesets the CPRMV API does not have
          yet (the decision model and the PRA&apos;s explanations), and their rules, parameters and
          concepts. Their ids carry _PLACEHOLDER. Nothing is saved, and only a DMN is published. The
          Europass channel types are real, as a copy.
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
  const [openError, setOpenError] = useState(null);

  /** Open a downloaded service-model.zip: the draft it holds replaces the current one. */
  const openPackage = async (file) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const opened = readPackage(unzipPackage(bytes));
      // The package refers to registry rulesets by IRI: the CPRMV API says what they are.
      const ids = unknownRulesetIds(opened);
      const found = await Promise.allSettled(
        ids.map((id) => lookUpRuleset(id, { organisation: opened.organisation }))
      );
      const missing = ids.filter((_, i) => found[i].status === 'rejected');
      if (missing.length)
        throw new Error(
          `the CPRMV API did not describe ${missing.join(', ')} (${found.find((f) => f.status === 'rejected').reason.message}).`
        );
      for (const f of found) rememberRuleset(opened, f.value);
      setDraft(opened);
      setOpenError(null);
      setShowCheck(false);
    } catch (error) {
      setOpenError(`${file.name} could not be opened: ${error.message}`);
    }
  };

  /** Change the draft through a mutating function on a copy. */
  const update = (mutate) =>
    setDraft((current) => {
      const next = structuredClone(current);
      mutate(next);
      return next;
    });

  const org = organisationOf(draft);
  const findings = useMemo(() => runChecks(draft), [draft]);

  const { Component } = TABS.find((t) => t.key === tab);
  const errorCount = findings.filter((f) => f.level === 'error').length;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 py-6 px-4">
      <div className="max-w-[1600px] mx-auto">
        <div className="mb-4 px-4 py-2 rounded-lg bg-amber-100 text-amber-900 text-sm">
          Prototype (PLAN.md, phases 1 to 6). Organisations and themes are live, from TOOI and ROO,
          and rulesets from the CPRMV API where it has them; the rest is fixture data. Nothing is
          saved, and only a DMN is published.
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
            <label className={`${secondaryButton} cursor-pointer`}>
              <FolderOpen size={16} /> Open a package…
              <input
                type="file"
                accept=".zip,application/zip"
                className="sr-only"
                onChange={(e) => {
                  const [file] = e.target.files;
                  e.target.value = '';
                  if (file) openPackage(file);
                }}
              />
            </label>
            <button type="button" className={secondaryButton} onClick={() => setDialog('about')}>
              <Info size={16} /> About
            </button>
          </div>
        </header>

        {openError && (
          <div
            role="alert"
            className="mb-4 px-4 py-2 rounded-lg bg-red-100 text-red-900 text-sm flex items-start justify-between gap-2"
          >
            <span>{openError}</span>
            <button type="button" aria-label="Close the message" onClick={() => setOpenError(null)}>
              <X size={16} />
            </button>
          </div>
        )}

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
                  draft={draft}
                  findings={findings}
                  onGoTo={(key) => setTab(key)}
                  onClose={() => setShowCheck(false)}
                />
              )}
              <Component draft={draft} update={update} />
            </div>
          </main>

          <PackagePanel draft={draft} />
        </div>
      </div>

      {dialog === 'publish' && (
        <PublishDialog draft={draft} findings={findings} onClose={() => setDialog(null)} />
      )}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
