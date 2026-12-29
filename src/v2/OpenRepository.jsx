// Open from the repository (PLAN.md, phase 7, batch 3): pick a service of the service model
// repository, as the CPRMV API lists it, and open the package of its latest description
// version, to edit it and publish the next one.

import { FolderOpen } from 'lucide-react';
import { useEffect, useState } from 'react';

import { latestPackage, organisationNames, repositoryServices } from './repository';
import { asSentence, secondaryButton } from './ui';

/** An organisation by the name the register gives it, else by its TOOI code. */
const organisationLabel = (names, iri) => names[iri] ?? iri?.split('/').pop() ?? 'no organisation';

const INTRO =
  'The services of the service model repository, as the CPRMV API lists them for today. Open ' +
  'one to edit its latest description version; Publish then adds the next version.';

/**
 * The services of the repository, each with an Open button. onOpen(bytes, name) receives the
 * package; it may throw, and then says why the package could not be opened. Cancel is shown
 * where there is something to close (onClose).
 */
export function OpenRepositoryForm({ onOpen, onClose, intro = INTRO }) {
  const [services, setServices] = useState(null);
  const [names, setNames] = useState({});
  const [error, setError] = useState(null);
  const [opening, setOpening] = useState(null);

  useEffect(() => {
    let live = true;
    repositoryServices()
      .then((found) => {
        if (!live) return;
        setServices(found);
        organisationNames(found.map((s) => s.organisation)).then((n) => live && setNames(n));
      })
      .catch((e) => live && setError(asSentence(`The services could not be listed: ${e.message}`)));
    return () => {
      live = false;
    };
  }, []);

  const open = async (service) => {
    setOpening(service.lineage);
    setError(null);
    try {
      const { bytes, name } = await latestPackage(service);
      await onOpen(bytes, name);
    } catch (e) {
      setError(asSentence(`${service.title} could not be opened: ${e.message}`));
      setOpening(null);
    }
  };

  return (
    <div>
      <p className="text-sm text-gray-600 mb-3">{intro}</p>
      {error && (
        <p role="alert" className="text-sm text-red-700 mb-3">
          {error}
        </p>
      )}
      {!services && !error && <p className="text-sm text-gray-500">Reading the repository…</p>}
      {services?.length === 0 && (
        <p className="text-sm text-gray-500">The repository holds no services yet.</p>
      )}
      {services?.length > 0 && (
        <ul className="divide-y divide-gray-200 border border-gray-200 rounded mb-3">
          {services.map((s) => (
            <li key={s.lineage} className="flex items-center justify-between gap-3 px-3 py-2">
              <div>
                <div className="font-medium text-gray-900">{s.title}</div>
                <div className="text-xs text-gray-600">
                  {organisationLabel(names, s.organisation)} · in <code>{s.catalog}</code> ·
                  versions <code>{s.lineage}_…</code>
                </div>
              </div>
              <button
                type="button"
                className={secondaryButton}
                disabled={opening !== null}
                aria-label={`Open ${s.title}`}
                onClick={() => open(s)}
              >
                <FolderOpen size={16} /> {opening === s.lineage ? 'Opening…' : 'Open'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {onClose && (
        <div className="flex justify-end">
          <button type="button" className={secondaryButton} onClick={onClose}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
