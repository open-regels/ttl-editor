// Invalidating a published version of this service's description (PLAN.md, D6, phase 7, batch 5;
// open-regels/cprmv#118). A version cannot be changed or deleted, only invalidated: the next
// catalog version states prov:invalidatedAtTime for it, and the version before it is in effect
// again. Like Publish, it is a pull request on the service model repository.

import { ExternalLink, GitPullRequest } from 'lucide-react';
import { useState } from 'react';

import { catalogId } from './model';
import {
  invalidateInGit,
  invalidationCatalogFile,
  parseRepository,
  planInvalidation,
  readDescriptionVersions,
  TEST_REPOSITORY,
} from './publishers/git';
import { Badge, primaryButton, secondaryButton } from './ui';

const field = 'w-full px-2 py-1 border border-gray-300 rounded text-sm';
const today = () => new Date().toISOString().slice(0, 10);

/** The Invalidate dialog's content. The token is the caller's, shared with Publish. */
export function InvalidateForm({ draft, token, setToken, onClose, now = () => new Date() }) {
  const [repository, setRepository] = useState(TEST_REPOSITORY);
  const [read, setRead] = useState(null);
  const [chosen, setChosen] = useState('');
  const [reason, setReason] = useState('');
  const [step, setStep] = useState(null);
  const repo = parseRepository(repository);

  const readRepository = async () => {
    setStep({ status: 'reading' });
    setRead(null);
    setChosen('');
    try {
      setRead(await readDescriptionVersions(draft, { repo, token }));
      setStep(null);
    } catch (error) {
      setStep({ status: 'failed', message: error.message });
    }
  };

  let plan = null;
  let planError = null;
  if (read && chosen && reason.trim())
    try {
      plan = planInvalidation(draft, read, {
        versionId: chosen,
        reason: reason.trim(),
        at: now().toISOString(),
        publishedOn: today(),
      });
    } catch (error) {
      planError = error.message;
    }

  const invalidate = async () => {
    setStep({ status: 'invalidating' });
    try {
      setStep({ status: 'opened', ...(await invalidateInGit(plan, { repo, token })) });
      // What was read is out of date now: the pull request adds the next catalog version, so
      // another invalidation planned on it would choose the same one.
      setRead(null);
      setChosen('');
      setReason('');
    } catch (error) {
      setStep({ status: 'failed', message: error.message });
    }
  };

  const reset = (set) => (e) => {
    set(e.target.value);
    setRead(null);
    if (step?.status !== 'opened') setStep(null);
  };

  return (
    <>
      <p className="text-sm text-gray-700 mb-3">
        A published version cannot be changed or deleted, only invalidated, for example when it was
        published by mistake. The next catalog version states that it is invalidated, and the
        version before it is in effect again. The version stays in the repository and keeps
        resolving by its id. It is a pull request, like Publish; merging it invalidates.
      </p>
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label htmlFor="v2-invalidate-repository" className="block text-xs text-gray-600 mb-1">
            Service model repository
          </label>
          <input
            id="v2-invalidate-repository"
            className={field}
            value={repository}
            onChange={reset(setRepository)}
          />
          {!repo && <p className="text-xs text-red-700 mt-1">Give it as owner/name.</p>}
        </div>
        <div>
          <label htmlFor="v2-invalidate-token" className="block text-xs text-gray-600 mb-1">
            GitHub token
          </label>
          <input
            id="v2-invalidate-token"
            type="password"
            autoComplete="off"
            className={field}
            value={token}
            onChange={reset(setToken)}
          />
        </div>
      </div>
      <button
        type="button"
        className={`${secondaryButton} mb-3`}
        disabled={!repo || !token || step?.status === 'reading'}
        onClick={readRepository}
      >
        Read the repository
      </button>
      {step?.status === 'reading' && <p className="text-xs text-gray-500">Reading…</p>}

      {read && (
        <fieldset className="mb-3">
          <legend className="block text-sm font-medium text-gray-700 mb-1">
            The version to invalidate
          </legend>
          {read.versions.length === 0 && (
            <p className="text-sm text-gray-500">This service has no published version yet.</p>
          )}
          {read.versions.map((v) => (
            <label key={v.id} className="flex items-center gap-2 text-sm py-0.5">
              <input
                type="radio"
                name="v2-invalidate-version"
                value={v.id}
                disabled={v.invalidated}
                checked={chosen === v.id}
                onChange={() => setChosen(v.id)}
              />
              <span className="font-mono">{v.id}</span>
              {v.current && <Badge color="green">in the latest catalog version</Badge>}
              {v.invalidated && <Badge color="gray">invalidated</Badge>}
            </label>
          ))}
        </fieldset>
      )}
      {read && (
        <div className="mb-3">
          <label htmlFor="v2-invalidate-reason" className="block text-xs text-gray-600 mb-1">
            Why it is invalidated
          </label>
          <input
            id="v2-invalidate-reason"
            className={field}
            placeholder="For example: published without its decision model."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      )}
      {planError && (
        <p role="alert" className="text-sm text-red-700 mb-3">
          {planError}
        </p>
      )}
      {plan && <InvalidationPlan plan={plan} />}

      {step?.status === 'invalidating' && <p className="text-xs text-gray-500">Invalidating…</p>}
      {step?.status === 'failed' && (
        <p role="alert" className="text-sm text-red-700 mb-3">
          {step.message}
        </p>
      )}
      {step?.status === 'opened' && (
        <p className="text-sm text-green-800 mb-3">
          Pull request{' '}
          <a href={step.url} target="_blank" rel="noreferrer" className="underline">
            #{step.number} <ExternalLink size={12} className="inline" />
          </a>{' '}
          opened, from {step.branch}. Merging it invalidates the version. To invalidate another
          version, read the repository again once it is merged or closed.
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onClose}>
          Close
        </button>
        <button
          type="button"
          className={primaryButton}
          disabled={!plan || ['invalidating', 'opened'].includes(step?.status)}
          onClick={invalidate}
        >
          <GitPullRequest size={16} /> Invalidate as a pull request
        </button>
      </div>
    </>
  );
}

function InvalidationPlan({ plan }) {
  const { draft, previous, versionId, fallback } = plan;
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 text-sm mb-3">
        <dt className="text-gray-500">New catalog version</dt>
        <dd className="font-mono break-all">{catalogId(draft)}</dd>
        <dt className="text-gray-500">Replaces</dt>
        <dd className="font-mono break-all">{previous.id}</dd>
        <dt className="text-gray-500">Invalidates</dt>
        <dd className="font-mono break-all">{versionId}</dd>
        <dt className="text-gray-500">This service then</dt>
        <dd>
          {fallback ? (
            <>
              is described by <span className="font-mono break-all">{fallback}</span>
            </>
          ) : (
            'has no valid version left, and leaves the catalog'
          )}
        </dd>
      </dl>
      <pre className="text-xs bg-gray-900 text-gray-100 p-3 rounded overflow-x-auto mb-3">
        {invalidationCatalogFile(plan)}
      </pre>
    </>
  );
}
