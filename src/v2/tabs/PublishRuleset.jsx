import { ExternalLink, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useAuth } from '../../hooks/useAuth';
import { initAuth, signIn } from '../../utils/auth';
import { loadMethods, lookUpRuleset, publicationMethods } from '../cprmv';
import { METHODS, PACKAGED } from '../fixtures/registry';
import { attachRuleset, organisationOf, rememberRuleset, serviceIri } from '../model';
import { publishable } from '../publishers';
import {
  backendUrl,
  checkDmn,
  cockpitOf,
  decisionKeys,
  keyedId,
  mintId,
  publishDmn,
  readiness,
  resourceOf,
} from '../publishers/iouOperaton';
import { Badge, primaryButton, secondaryButton } from '../ui';
import { PackagedPanel } from './PackagedRuleset';

const SIGN_IN_ROUTES = [
  { route: 'flevoland', label: 'Flevoland-account' },
  { route: 'medewerker', label: 'Medewerker' },
];

const today = () => new Date().toISOString().slice(0, 10);

function LinkPanel({ module }) {
  return (
    <div className="text-sm text-gray-700 space-y-2">
      <p>{module.text}</p>
      <p>
        <a className={secondaryButton} href={module.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={16} /> Open {module.site}
        </a>
      </p>
      <p className="text-xs text-gray-500">
        Once it is published, add it on the Rulesets tab by its id or a link to it.
      </p>
    </div>
  );
}

/** Sign-in for publishing only: drafting needs none (principle 7). */
function SignIn({ testDeploy }) {
  const { signedIn, isAuthor, name } = useAuth();
  if (isAuthor)
    return (
      <p className="text-xs text-gray-600">Signed in as {name}, an author: Publish deploys it.</p>
    );
  return (
    <div className="text-xs text-gray-600 space-y-1">
      <p>
        {signedIn
          ? `Signed in as ${name}, without the role to publish (lde-author).`
          : 'Publishing for real needs an author’s sign-in.'}{' '}
        {testDeploy
          ? `Without it, Publish makes a test deploy to ${testDeploy.tenantId}, removed after ${testDeploy.ttlHours} hours.`
          : 'This environment offers no test deploy.'}
      </p>
      {!signedIn && (
        <p className="flex flex-wrap gap-2">
          {SIGN_IN_ROUTES.map(({ route, label }) => (
            <button
              key={route}
              type="button"
              className={secondaryButton}
              onClick={() => void signIn(route)}
            >
              Sign in: {label}
            </button>
          ))}
        </p>
      )}
    </div>
  );
}

function CheckResult({ result }) {
  const { errors = 0, warnings = 0 } = result.summary ?? {};
  if (result.valid)
    return (
      <p role="status" className="text-xs text-green-800">
        The check finds no errors
        {warnings ? ` (${warnings} warning${warnings === 1 ? '' : 's'})` : ''}.
      </p>
    );
  return (
    <p role="alert" className="text-xs text-red-700">
      The check finds {errors} error{errors === 1 ? '' : 's'}
      {warnings ? ` and ${warnings} warning${warnings === 1 ? '' : 's'}` : ''}: fix the DMN before
      publishing it.
    </p>
  );
}

function OperatonPanel({ instance, draft, update }) {
  const { isAuthor } = useAuth();
  const org = organisationOf(draft);
  const [ready, setReady] = useState(null);
  const [file, setFile] = useState(null);
  const [check, setCheck] = useState(null);
  const [step, setStep] = useState(null);
  // The decision whose key names the model in the CPRMV API (open-regels/cprmv#101).
  const [key, setKey] = useState(null);

  useEffect(() => {
    let live = true;
    readiness(instance).then((r) => live && setReady(r));
    // A returning author's session, restored silently; never a redirect (utils/auth.js).
    if (backendUrl()) initAuth().catch(() => {});
    return () => {
      live = false;
    };
  }, [instance]);

  if (!ready) return <p className="text-sm text-gray-500">Asking whether it can be reached…</p>;
  if (!ready.ready)
    return (
      <p role="note" className="text-sm text-amber-900 bg-amber-50 rounded p-2">
        Not available here: {ready.reason}
      </p>
    );

  const choose = async (event) => {
    const chosen = event.target.files?.[0];
    if (!chosen) return;
    const xml = await chosen.text();
    const keys = decisionKeys(xml);
    setFile({ name: chosen.name, xml, decisions: keys.decisions });
    setKey(keys.primary);
    setCheck(null);
    setStep(null);
  };
  const runCheck = async () => {
    setCheck({ status: 'checking' });
    try {
      setCheck({ status: 'done', result: await checkDmn(file.xml) });
    } catch (error) {
      setCheck({ status: 'failed', error });
    }
  };
  const canPublish =
    file && check?.status === 'done' && check.result.valid && org && (isAuthor || ready.testDeploy);

  const publish = async () => {
    setStep({ status: 'publishing' });
    let id;
    try {
      const { deploymentId } = await publishDmn(
        { xml: file.xml, filename: file.name },
        { author: isAuthor }
      );
      // An author's deploy is named by its decision key, which survives a redeploy. A test
      // deploy keeps the deployment-based id: its tenant repeats keys of the real decisions.
      id = isAuthor ? await keyedId(instance, ready.engine, { deploymentId, key }) : null;
      if (!id) {
        const resourceId = await resourceOf(ready.engine, deploymentId);
        id = mintId(instance.idFormat, {
          deploymentid: deploymentId,
          resourceid: resourceId,
          date: today(),
          index: 1,
        });
      }
    } catch (error) {
      setStep({ status: 'failed', error: `It could not be published: ${error.message}.` });
      return;
    }
    try {
      const described = await lookUpRuleset(id, { organisation: org });
      // Published by this editor for this organisation and service: it is their own.
      const r = {
        ...described,
        title: file.name.replace(/\.dmn$/i, ''),
        owner: org.iri,
        ownerName: org.name,
        outputOf: serviceIri(draft),
        status: 'published',
        ...(isAuthor ? {} : { testDeploy: ready.testDeploy }),
      };
      update((d) => {
        rememberRuleset(d, r);
        attachRuleset(d, r.id, 'contractManagement', 'produces');
        attachRuleset(d, r.id, 'execution', 'follows');
      });
      setStep({ status: 'done', id });
    } catch (error) {
      setStep({
        status: 'failed',
        error: `It is published, but the CPRMV API could not describe ${id}: ${error.message}. Look it up above later.`,
      });
    }
  };

  return (
    <div className="text-sm text-gray-700 space-y-3">
      <p>
        Publishes to <span className="font-mono">{ready.engine}</span>, through the Linked Data
        Explorer&apos;s backend. For anything more, use{' '}
        <a
          className="text-indigo-700 underline"
          href={cockpitOf(ready.engine)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Operaton&apos;s own pages
        </a>
        .
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className={secondaryButton}>
          <Upload size={16} /> {file ? 'Another DMN file…' : 'Choose a DMN file…'}
          <input
            type="file"
            accept=".dmn,.xml"
            className="sr-only"
            aria-label="DMN file"
            onChange={choose}
          />
        </label>
        {file && <span className="font-mono text-xs">{file.name}</span>}
      </div>
      {file?.decisions?.length > 0 && isAuthor && instance.keyIdFormat && (
        <div className="text-xs text-gray-700">
          <label htmlFor="v2-publish-key" className="block font-medium mb-1">
            Name it by the decision
          </label>
          <select
            id="v2-publish-key"
            className="px-2 py-1 border border-gray-300 rounded"
            value={key ?? ''}
            onChange={(e) => setKey(e.target.value)}
          >
            {[...file.decisions]
              .sort((a, b) => Number(b.root) - Number(a.root))
              .map((d) => (
                <option key={d.key} value={d.key}>
                  {d.name ? `${d.name} (${d.key})` : d.key}
                  {d.root ? ', a root decision' : ''}
                </option>
              ))}
          </select>
          <p className="text-gray-500 mt-1">
            Any decision&apos;s key names the whole model; this one gives its CPRMV id,{' '}
            <span className="font-mono">
              {mintId(instance.keyIdFormat, { key: key ?? '{key}' })}
            </span>
            , the date and version as Operaton gives them.
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={secondaryButton}
          disabled={!file || check?.status === 'checking'}
          onClick={runCheck}
        >
          Check
        </button>
      </div>
      {check?.status === 'checking' && <p className="text-xs text-gray-500">Checking…</p>}
      {check?.status === 'done' && <CheckResult result={check.result} />}
      {check?.status === 'failed' && (
        <p role="alert" className="text-xs text-red-700">
          It could not be checked: {check.error.message}.
        </p>
      )}
      <SignIn testDeploy={ready.testDeploy} />
      <button
        type="button"
        className={primaryButton}
        disabled={!canPublish || step?.status === 'publishing'}
        title={org ? undefined : 'Choose the organisation first'}
        onClick={publish}
      >
        {isAuthor ? 'Publish' : 'Publish as a test deploy'}
      </button>
      {step?.status === 'publishing' && <p className="text-xs text-gray-500">Publishing…</p>}
      {step?.status === 'done' && (
        <p role="status" className="text-xs text-green-800">
          Published as <span className="font-mono">{step.id}</span>, and attached: contract
          management produces it, execution follows it.
        </p>
      )}
      {step?.status === 'failed' && (
        <p role="alert" className="text-xs text-red-700">
          {step.error}
        </p>
      )}
    </div>
  );
}

/** The publication methods some module of the editor serves, from the CPRMV API's /methods. */
export function usePublicationMethods() {
  const [methods, setMethods] = useState({ status: 'loading' });
  useEffect(() => {
    let live = true;
    loadMethods().then(
      (graph) =>
        live && setMethods({ status: 'ready', list: publishable(publicationMethods(graph)) }),
      (error) => live && setMethods({ status: 'failed', error })
    );
    return () => {
      live = false;
    };
  }, []);
  return methods;
}

/**
 * The publication method for a ruleset's method (a key of METHODS, such as dmn13 or cvdr): the
 * first one whose chain includes it, or undefined where the editor has no module for it.
 */
export const publicationMethodFor = (list, method) =>
  PACKAGED[method]
    ? { packaged: method }
    : list?.find((p) => method && p.instance.chain.includes(method));

/**
 * A ruleset that does not exist yet, published with the module for its method (PLAN.md, 4.7):
 * the publication methods are the CPRMV API's (/methods), each with the modules that serve it.
 * It is a tool next to the editor, opened as a dialog: what it publishes, the description then
 * refers to by its id. `method`, a ruleset's method, chooses its publication method up front.
 */
export default function PublishRuleset({ draft, update, method }) {
  const methods = usePublicationMethods();
  const [chosen, setChosen] = useState(null);
  // The CPRMV API's publication methods by their instance id; the package's own by method key.
  const initial = publicationMethodFor(methods.list, method);
  const choice =
    chosen ?? (initial?.packaged ? `package:${initial.packaged}` : initial?.instance.id);
  const held = choice?.startsWith('package:') ? choice.slice('package:'.length) : null;
  const selected = held ? null : methods.list?.find((p) => p.instance.id === choice);
  return (
    <div>
      <p className="text-sm text-gray-600 mb-4">
        A tool next to the editor, for a ruleset that does not exist yet: choose how it is
        published. The methods are the CPRMV API&apos;s; what is published, the description refers
        to by its id.
      </p>
      {methods.status === 'loading' && (
        <p className="text-sm text-gray-500">Asking the CPRMV API for its publication methods…</p>
      )}
      {methods.status === 'failed' && (
        <p role="alert" className="text-sm text-red-700">
          The CPRMV API did not give its publication methods: {methods.error.message}.
        </p>
      )}
      {methods.status === 'ready' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <fieldset>
            <legend className="block text-sm font-medium text-gray-700 mb-1">
              Publication method
            </legend>
            {methods.list.map(({ instance, modules }) => (
              <label key={instance.id} className="flex items-start gap-2 text-sm py-0.5">
                <input
                  type="radio"
                  name="v2-publication-method"
                  className="mt-1"
                  checked={choice === instance.id}
                  onChange={() => setChosen(instance.id)}
                />
                <span>
                  {modules[0].label}{' '}
                  <span className="block font-mono text-xs text-gray-500">{instance.id}</span>
                  {modules[0].link && <Badge>link</Badge>}
                </span>
              </label>
            ))}
            {Object.keys(PACKAGED).map((key) => (
              <label key={key} className="flex items-start gap-2 text-sm py-0.5">
                <input
                  type="radio"
                  name="v2-publication-method"
                  className="mt-1"
                  checked={held === key}
                  onChange={() => setChosen(`package:${key}`)}
                />
                <span>
                  {METHODS[key].label}{' '}
                  <span className="block font-mono text-xs text-gray-500">
                    {METHODS[key].term.replace('cprmvmethods:', '')}
                  </span>
                  <Badge>in the package</Badge>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="md:col-span-2">
            {!selected && !held && (
              <p className="text-sm text-gray-500">Choose a publication method.</p>
            )}
            {held && <PackagedPanel key={held} draft={draft} update={update} method={held} />}
            {selected?.modules[0].link && <LinkPanel module={selected.modules[0]} />}
            {selected && !selected.modules[0].link && (
              <OperatonPanel instance={selected.instance} draft={draft} update={update} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
