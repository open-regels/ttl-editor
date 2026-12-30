// The v2 CPSV editor prototype (PLAN.md, phases 1 to 8): three tabs, Check and Publish, with an
// RDF core: the package is written as RDF, read back by Open, and validated with SHACL under
// Check. The Service tab is live (organisations and the TOP list), and so are the rulesets the
// CPRMV API has; the rest is fixture data.
// Opened at /?v2, next to the current editor (decision D9).
// No sign-in: drafting is anonymous.

import {
  Ban,
  CheckCircle,
  Database,
  Download,
  FilePlus,
  FileText,
  FolderOpen,
  Image,
  Info,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import { runChecks } from './checks';
import { InvalidateForm } from './Invalidate';
import {
  addedRequires,
  descriptionVersionId,
  emptyDraft,
  organisationOf,
  rememberRuleset,
  unknownRulesetIds,
} from './model';
import { OpenRepositoryForm } from './OpenRepository';
import { INCLUDE_OPTIONS, PACKAGE_FOLDER, packageFiles, zipPackage } from './package';
import { PublishForm, useRawFiles } from './Publish';
import { readPackage, unzipPackage } from './read';
import { lookUpPinnedRuleset } from './repository';
import ShaclResults from './ShaclResults';
import ChannelsTab from './tabs/ChannelsTab';
import PublishRuleset from './tabs/PublishRuleset';
import RulesetsTab from './tabs/RulesetsTab';
import ServiceTab from './tabs/ServiceTab';
import { asSentence, Badge, primaryButton, secondaryButton, toolButton } from './ui';

const TABS = [
  { key: 'service', label: 'Service', Component: ServiceTab },
  { key: 'channels', label: 'Channels', Component: ChannelsTab },
  { key: 'rulesets', label: 'Rulesets', Component: RulesetsTab },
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

function PublishDialog(props) {
  return (
    <Dialog title="Publish a new catalog version" onClose={props.onClose}>
      <PublishForm {...props} />
    </Dialog>
  );
}

function InvalidateDialog(props) {
  return (
    <Dialog title="Invalidate a published version" onClose={props.onClose}>
      <InvalidateForm {...props} />
    </Dialog>
  );
}

function PublishRulesetDialog({ onClose, ...props }) {
  return (
    <Dialog title="Publish a new ruleset" onClose={onClose}>
      <PublishRuleset {...props} />
    </Dialog>
  );
}

function OpenRepositoryDialog(props) {
  return (
    <Dialog title="Open from the repository" onClose={props.onClose}>
      <OpenRepositoryForm {...props} />
    </Dialog>
  );
}

function PackagePanel({ draft, include, setInclude, onPublish, onInvalidate }) {
  const [selected, setSelected] = useState('service-description.ttl');
  const org = organisationOf(draft);
  const { raw } = useRawFiles(draft);
  const files = useMemo(
    () => (org ? packageFiles(draft, include, raw) : []),
    [draft, org, include, raw]
  );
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
        <div className="flex flex-col items-end gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              className={primaryButton}
              disabled={!org}
              title={org ? undefined : 'Choose an organisation first'}
              onClick={onPublish}
            >
              <Send size={16} /> Publish…
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={!org}
              title={org ? undefined : 'Choose an organisation first'}
              onClick={onInvalidate}
            >
              <Ban size={16} /> Invalidate…
            </button>
          </div>
          <button type="button" className={secondaryButton} onClick={download} disabled={!org}>
            <Download size={16} /> Download {PACKAGE_FOLDER}.zip
          </button>
        </div>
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
                  {f.kind === 'raw' && <Badge color="gray">original</Badge>}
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
          CPRMV 0.4.4 (PLAN.md in the repository), at phase 8. It shows how the new editor would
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
          when a newer version is in effect.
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
          Phase 7 publishes to a service model repository, a git repository that is the ground
          truth: a pull request adds a new catalog version and a new version of this service&apos;s
          description, each in a folder of its own. The package holds the originals of the
          service&apos;s own rulesets, never those of another service. Publishing needs a GitHub
          token for the repository, which the editor keeps only while the page is open. Open from
          the repository lists the services the CPRMV API reads there, and opens the latest version
          of one, to edit it and publish the next; that needs no token. A required service the
          repository holds is pinned to a version of its description, and a newer one is offered.
          Add a ruleset also offers the rulesets in other services' packages. A DMN deployed in
          Operaton says whether its deployment refers to the service. Invalidate… invalidates a
          published version of the description, by a pull request.
        </p>
        <p>
          Phase 8 makes the Rulesets tab calmer. The tabs run Service, Channels, Rulesets.
          Publishing a new ruleset is a tool next to the editor, opened from the header or from a
          ruleset the service produces, with its method chosen; the package is published from its
          panel. Add a ruleset comes first: on execution and support, producing adds an output that
          conforms to a ruleset, and the list holds what the package already uses. Coverage selects
          what is shown beneath it, one block per ruleset, which now holds what the Insight tab
          showed; the Insight tab is gone. Another service's ruleset is followed as it is or
          attached as a local variant, as the author chooses; a law or regulation is followed as it
          is by default.
        </p>
        <p>
          The editor opens empty and offers the services of the service model repository as
          examples, each built from published rulesets only: Thuisbatterij, Zorgtoeslag 2026,
          Loonheffingen PA, ISDE and Dakisolatie. The fictional rulesets of earlier phases are only
          in the tests. A ruleset fetched outside a service model context is owned by the competent
          authority its publication names. Nothing is saved in the browser. The Europass channel
          types are real, as a copy. Terms under cprmvp: are proposals to CPRMV, not part of it.
        </p>
        <p>
          The current editor is unchanged, at the same address without ?v2. The changelog moves here
          when v2 replaces it.
        </p>
      </div>
    </Dialog>
  );
}

/** Whether the editor shows the draft it opened with, untouched: it then offers the examples. */
const untouched = (draft) =>
  !draft.organisation && !draft.title.nl && !draft.title.en && !draft.rulesets.length;

/** Start from an example: the services of the service model repository, above an empty draft. */
function StartPanel({ onOpen }) {
  return (
    <section
      aria-labelledby="v2-start"
      className="mb-6 p-4 rounded-lg border border-blue-200 bg-blue-50"
    >
      <h2 id="v2-start" className="text-lg font-semibold text-gray-900 mb-1">
        Start from an example
      </h2>
      <OpenRepositoryForm
        onOpen={onOpen}
        intro="The services in the service model repository, as the CPRMV API lists them for today. Open one to edit its latest description version, or describe a new service below."
      />
    </section>
  );
}

/** The v2 editor. `initialDraft` makes the draft it opens with: an empty one, but for the tests. */
export default function V2App({ initialDraft = emptyDraft }) {
  const [draft, setDraft] = useState(initialDraft);
  const [tab, setTab] = useState('service');
  const [showCheck, setShowCheck] = useState(false);
  const [dialog, setDialog] = useState(null);
  // The method the Publish a new ruleset dialog opens with: a ruleset's, or none.
  const [rulesetMethod, setRulesetMethod] = useState(null);
  const openPublishRuleset = (method) => {
    setRulesetMethod(method);
    setDialog('ruleset');
  };
  const [openError, setOpenError] = useState(null);
  const [include, setInclude] = useState('none');
  // The GitHub token Publish uses: kept while the page is open, never stored (PLAN.md, phase 7).
  const [token, setToken] = useState('');

  // Where the draft's description version came from: opened (from a file or the repository)
  // or published. Null for a new draft. The header names that version.
  const [origin, setOrigin] = useState(null);

  /**
   * Open a service-model.zip: the draft it holds replaces the current one. Throws when the
   * package cannot be read, or names a ruleset the CPRMV API does not describe.
   */
  const openBytes = async (bytes, from) => {
    const opened = readPackage(unzipPackage(bytes));
    // The package refers to registry rulesets by IRI: the CPRMV API says what they are, one
    // taken from another service's package through the package its service is pinned to.
    const ids = unknownRulesetIds(opened);
    const found = await Promise.allSettled(
      ids.map((id) =>
        lookUpPinnedRuleset(id, opened.requiresDescriptions, { organisation: opened.organisation })
      )
    );
    const missing = ids.filter((_, i) => found[i].status === 'rejected');
    if (missing.length)
      throw new Error(
        `the CPRMV API did not describe ${missing.join(', ')} (${found.find((f) => f.status === 'rejected').reason.message})`
      );
    for (const f of found) rememberRuleset(opened, f.value);
    // What they derive was read as required by hand: it is derived now.
    opened.requires = addedRequires(opened);
    setDraft(opened);
    setOrigin(from);
    setOpenError(null);
    setShowCheck(false);
  };

  /** Open a downloaded service-model.zip. */
  const openPackage = async (file) => {
    try {
      await openBytes(new Uint8Array(await file.arrayBuffer()), 'opened from a file');
    } catch (error) {
      setOpenError(asSentence(`${file.name} could not be opened: ${error.message}`));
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
          Prototype (PLAN.md, phases 1 to 8). Organisations, themes and rulesets are live, from
          TOOI, ROO and the CPRMV API. Start from an example service in the service model
          repository, or describe a new one. Publish opens a pull request on that repository, and a
          DMN can be published.
        </div>
        <header className="bg-white rounded-lg shadow-lg p-5 mb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">CPSV editor</h1>
            <p className="text-gray-600">
              {draft.title.nl || 'Untitled service'}
              {org && <> · {org.name}</>} · <Badge color="amber">draft</Badge>
              {origin && (
                <>
                  {' '}
                  <Badge color="gray" title="The description version this draft started from">
                    {origin}: {descriptionVersionId(draft)}
                  </Badge>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={secondaryButton}
              onClick={() => {
                setDraft(emptyDraft());
                setOrigin(null);
                setShowCheck(false);
              }}
            >
              <FilePlus size={16} /> New service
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
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setDialog('repository')}
            >
              <Database size={16} /> Open from the repository…
            </button>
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
                  className={toolButton}
                  title="A tool next to the editor: publish a ruleset the description can then refer to"
                  onClick={() => openPublishRuleset(null)}
                >
                  <Upload size={16} /> Publish a new ruleset…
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
              {!origin && untouched(draft) && (
                <StartPanel onOpen={(bytes) => openBytes(bytes, 'opened from the repository')} />
              )}
              <Component draft={draft} update={update} onPublishRuleset={openPublishRuleset} />
            </div>
          </main>

          <PackagePanel
            draft={draft}
            include={include}
            setInclude={setInclude}
            onPublish={() => setDialog('publish')}
            onInvalidate={() => setDialog('invalidate')}
          />
        </div>
      </div>

      {dialog === 'publish' && (
        <PublishDialog
          draft={draft}
          findings={findings}
          include={include}
          token={token}
          setToken={setToken}
          // The draft takes the published version's numbers, so the package matches the repository.
          onPublished={(catalog) => {
            update((d) => {
              d.catalog = catalog;
            });
            setOrigin('published');
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'invalidate' && (
        <InvalidateDialog
          draft={draft}
          token={token}
          setToken={setToken}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'ruleset' && (
        <PublishRulesetDialog
          draft={draft}
          update={update}
          method={rulesetMethod}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'repository' && (
        <OpenRepositoryDialog
          onOpen={async (bytes) => {
            await openBytes(bytes, 'opened from the repository');
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
