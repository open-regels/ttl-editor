// Publish (PLAN.md, phase 7): a new catalog version and a new version of this service's
// description, as a pull request on the service model repository (publishers/git.js). The
// repository is the ground truth; nothing goes to the LDE or TriplyDB.

import { ExternalLink, GitPullRequest } from 'lucide-react';
import { useEffect, useState } from 'react';

import { rawFiles } from './cprmv';
import { catalogId, descriptionVersionId, ownRulesetIds, resolveRuleset } from './model';
import { packageFiles } from './package';
import {
  parseRepository,
  planPublish,
  publishToGit,
  repositoryPaths,
  TEST_REPOSITORY,
} from './publishers/git';
import { catalogTurtle } from './serialize';
import { primaryButton, secondaryButton } from './ui';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * The originals of the service's own rulesets, from the CPRMV API: { raw, missing }. Asked
 * again when the rulesets the service produces change.
 */
export function useRawFiles(draft) {
  const own = ownRulesetIds(draft);
  const key = own.join(' ');
  const [result, setResult] = useState({ raw: {}, missing: [], unknown: [], variants: [] });
  useEffect(() => {
    let cancelled = false;
    rawFiles(own.map((id) => resolveRuleset(draft, id))).then((r) => {
      if (!cancelled) setResult(r);
    });
    return () => {
      cancelled = true;
    };
    // The rulesets, not the whole draft: an edit elsewhere asks nothing again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return result;
}

const field = 'w-full px-2 py-1 border border-gray-300 rounded text-sm';

/**
 * The Publish dialog's content. The token is the caller's (V2App keeps it while the page is
 * open, never stored); `include` is the package panel's choice of other services' rulesets.
 */
export function PublishForm({ draft, findings, include, token, setToken, onPublished, onClose }) {
  const [repository, setRepository] = useState(TEST_REPOSITORY);
  const [validFrom, setValidFrom] = useState(draft.catalog.validFrom);
  const [plan, setPlan] = useState(null);
  const [step, setStep] = useState(null);
  const { raw, missing, unknown, variants = [] } = useRawFiles(draft);
  const repo = parseRepository(repository);
  const errors = findings.filter((f) => f.level === 'error');

  const read = async () => {
    setStep({ status: 'reading' });
    setPlan(null);
    try {
      setPlan(await planPublish(draft, { repo, token, validFrom, publishedOn: today() }));
      setStep(null);
    } catch (error) {
      setStep({ status: 'failed', message: error.message });
    }
  };

  const publish = async () => {
    setStep({ status: 'publishing' });
    try {
      const pull = await publishToGit(plan, packageFiles(plan.draft, include, raw), {
        repo,
        token,
      });
      setStep({ status: 'published', ...pull });
      onPublished(plan.draft.catalog);
    } catch (error) {
      setStep({ status: 'failed', message: error.message });
    }
  };

  // A new choice makes the plan stale: read the repository again.
  const reset = (set) => (e) => {
    set(e.target.value);
    setPlan(null);
    if (step?.status !== 'published') setStep(null);
  };

  return (
    <>
      <p className="text-sm text-gray-700 mb-3">
        Publishing creates a new, immutable version of the organisation&apos;s service catalog and
        of this service&apos;s description. It is a pull request on the service model repository,
        which is the ground truth; merging it publishes. Every version is a new folder, so the pull
        request only adds files.
      </p>
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label htmlFor="v2-publish-repository" className="block text-xs text-gray-600 mb-1">
            Service model repository
          </label>
          <input
            id="v2-publish-repository"
            className={field}
            value={repository}
            onChange={reset(setRepository)}
          />
          {!repo && <p className="text-xs text-red-700 mt-1">Give it as owner/name.</p>}
        </div>
        <div>
          <label htmlFor="v2-publish-valid-from" className="block text-xs text-gray-600 mb-1">
            Valid from
          </label>
          <input
            id="v2-publish-valid-from"
            type="date"
            className={field}
            value={validFrom}
            onChange={reset(setValidFrom)}
          />
        </div>
        <div className="col-span-2">
          <label htmlFor="v2-publish-token" className="block text-xs text-gray-600 mb-1">
            GitHub token
          </label>
          <input
            id="v2-publish-token"
            type="password"
            autoComplete="off"
            className={field}
            value={token}
            onChange={reset(setToken)}
          />
          <p className="text-xs text-gray-500 mt-1">
            A fine-grained token for this repository only, with Contents and Pull requests (read and
            write). The editor keeps it while this page is open, and never stores it.
          </p>
        </div>
      </div>

      <button
        type="button"
        className={`${secondaryButton} mb-3`}
        disabled={!repo || !token || !validFrom || step?.status === 'reading'}
        onClick={read}
      >
        Read the repository
      </button>
      {step?.status === 'reading' && <p className="text-xs text-gray-500">Reading…</p>}

      {plan && <Plan plan={plan} />}

      {missing.length > 0 && (
        <p className="text-xs text-amber-800 mb-3">
          The CPRMV API has no original of {missing.join(', ')}: the package holds only its RDF.
        </p>
      )}
      {unknown.length > 0 && (
        <p className="text-xs text-amber-800 mb-3">
          No original of {unknown.join(', ')}: the CPRMV API does not know{' '}
          {unknown.length > 1 ? 'them' : 'it'} (fixture data or a draft), so the package holds only{' '}
          {unknown.length > 1 ? 'their' : 'its'} RDF.
        </p>
      )}
      {variants.map((v) => (
        <p key={v.id} className="text-xs text-gray-600 mb-3">
          <span className="font-mono">{v.id}</span> is a local variant: it reuses the rules of{' '}
          <span className="font-mono">{v.basedOn}</span>, so it has no file of its own, and the
          package holds its RDF.
        </p>
      ))}
      {errors.length > 0 && (
        <p className="text-sm text-red-700 mb-3">
          {errors.length} error{errors.length > 1 ? 's' : ''} to fix first: run Check.
        </p>
      )}
      {step?.status === 'publishing' && <p className="text-xs text-gray-500">Publishing…</p>}
      {step?.status === 'failed' && (
        <p role="alert" className="text-sm text-red-700 mb-3">
          {step.message}
        </p>
      )}
      {step?.status === 'published' && (
        <p className="text-sm text-green-800 mb-3">
          Pull request{' '}
          <a href={step.url} target="_blank" rel="noreferrer" className="underline">
            #{step.number} <ExternalLink size={12} className="inline" />
          </a>{' '}
          opened, from {step.branch}. Merging it publishes the version.
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onClose}>
          Close
        </button>
        <button
          type="button"
          className={primaryButton}
          disabled={
            !plan || errors.length > 0 || ['publishing', 'published'].includes(step?.status)
          }
          onClick={publish}
        >
          <GitPullRequest size={16} /> Publish as a pull request
        </button>
      </div>
    </>
  );
}

function Plan({ plan }) {
  const { draft, previous, isChange, others } = plan;
  const paths = repositoryPaths(draft, catalogId(draft));
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 text-sm mb-3">
        <dt className="text-gray-500">New catalog version</dt>
        <dd className="font-mono break-all">{catalogId(draft)}</dd>
        <dt className="text-gray-500">Replaces</dt>
        <dd className="font-mono break-all">{previous?.id ?? 'nothing: the first version'}</dd>
        <dt className="text-gray-500">This service</dt>
        <dd>
          {isChange ? 'changed: a new version of its description' : 'new in this version'},{' '}
          <span className="font-mono break-all">{descriptionVersionId(draft)}</span>
        </dd>
        <dt className="text-gray-500">Unchanged</dt>
        <dd className="break-all">{others.length ? others.join(', ') : 'no other services'}</dd>
        <dt className="text-gray-500">Folder</dt>
        <dd className="font-mono break-all">{paths.version}/</dd>
      </dl>
      <pre className="text-xs bg-gray-900 text-gray-100 p-3 rounded overflow-x-auto mb-3">
        {catalogTurtle(draft, previous?.services ?? [], previous?.descriptions ?? {})}
      </pre>
    </>
  );
}
