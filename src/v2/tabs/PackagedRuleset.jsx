import { FileUp } from 'lucide-react';
import { useState } from 'react';

import { authorRuleset, parseFile, replaceFile, rulesFromFile } from '../authored';
import { METHODS, PACKAGED } from '../fixtures/registry';
import { attachedRulesetIds, organisationOf, resolveRuleset } from '../model';
import { primaryButton, secondaryButton } from '../ui';
import { LANGUAGES } from '../vocab';

const field = 'w-full px-2 py-1 border border-gray-300 rounded text-sm';

/** The text of a chosen file, or of what is pasted. */
const readText = (file) => file.text();

/**
 * Whether a file reads as one of this method, and how many parts it has, in words: an error
 * when it is not JSON, a note when it holds no parts the editor recognises.
 */
function fileState(method, text) {
  if (!text.trim()) return null;
  try {
    const parts = rulesFromFile(method, parseFile(text)).length;
    return { ok: true, parts };
  } catch (error) {
    return { ok: false, message: error.message };
  }
}

function FileState({ state }) {
  if (!state) return null;
  if (!state.ok)
    return (
      <p role="alert" className="text-xs text-red-700">
        The file cannot be used: {state.message}.
      </p>
    );
  return (
    <p className="text-xs text-gray-600">
      {state.parts === 0
        ? 'It holds no parts the editor recognises: it is kept as it is.'
        : `${state.parts} part${state.parts === 1 ? '' : 's'}, each a rule of the ruleset.`}
    </p>
  );
}

/**
 * A ruleset the service's package holds (authored.js): an explanation, a Q&A model or a
 * decision binding of the PRA, written as its JSON file. Contract management produces it and
 * execution follows it; it is based on one of the decision models the service has.
 */
export function PackagedPanel({ draft, update, method }) {
  const packaged = PACKAGED[method];
  const org = organisationOf(draft);
  const models = attachedRulesetIds(draft)
    .map((id) => resolveRuleset(draft, id))
    .filter((r) => r.method === 'dmn13');
  const [language, setLanguage] = useState('nl');
  const [basedOn, setBasedOn] = useState(models[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [added, setAdded] = useState(null);
  const state = fileState(method, text);
  return (
    <div className="space-y-3 text-sm">
      <p className="text-gray-700">
        Written here and published in the service&apos;s package, with its file in the PRA&apos;s
        JSON format: the CPRMV API serves it from the service model repository.
      </p>
      {packaged.languages && (
        <div>
          <label htmlFor="v2-packaged-language" className="block text-xs text-gray-600">
            Language
          </label>
          <select
            id="v2-packaged-language"
            className={field}
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          >
            {Object.entries(LANGUAGES).map(([key, l]) => (
              <option key={key} value={key}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="v2-packaged-based-on" className="block text-xs text-gray-600">
          Based on the decision model
        </label>
        <select
          id="v2-packaged-based-on"
          className={field}
          value={basedOn}
          onChange={(e) => setBasedOn(e.target.value)}
        >
          <option value="">(none)</option>
          {models.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="v2-packaged-title" className="block text-xs text-gray-600">
          Title
        </label>
        <input
          id="v2-packaged-title"
          className={field}
          value={title}
          placeholder={`${METHODS[method].kind} ${draft.title.nl || ''}`.trim()}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="v2-packaged-file" className="block text-xs text-gray-600">
          Its file (JSON): paste it, or choose one
        </label>
        <textarea
          id="v2-packaged-file"
          className={`${field} font-mono text-xs h-32`}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <label className={`${secondaryButton} cursor-pointer mt-1`}>
          <FileUp size={16} /> Choose a file…
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            aria-label="Choose its file"
            onChange={async (e) => {
              const [file] = e.target.files;
              e.target.value = '';
              if (file) setText(await readText(file));
            }}
          />
        </label>
        <FileState state={state} />
      </div>
      <button
        type="button"
        className={primaryButton}
        disabled={!org || !state?.ok}
        title={org ? undefined : 'Choose the organisation first'}
        onClick={() => {
          let id;
          update((d) => {
            id = authorRuleset(d, {
              method,
              language,
              basedOn: basedOn || null,
              title,
              content: text,
            });
          });
          setAdded(id);
          setText('');
          setTitle('');
        }}
      >
        Add to the package
      </button>
      {added && (
        <p role="status" className="text-xs text-green-800">
          Added as <span className="font-mono">{added}</span>: contract management produces it,
          execution follows it.
        </p>
      )}
    </div>
  );
}

/** A held ruleset's file: replaced by another, its rules follow it. */
export function ReplaceFile({ update, ruleset }) {
  const [error, setError] = useState(null);
  return (
    <div className="text-xs text-gray-600">
      <p>
        Held by this package, with its file <span className="font-mono">{ruleset.id}.json</span>.
      </p>
      <label className={`${secondaryButton} cursor-pointer mt-1`}>
        <FileUp size={16} /> Replace the file…
        <input
          type="file"
          accept=".json,application/json"
          className="sr-only"
          aria-label={`Replace the file of ${ruleset.id}`}
          onChange={async (e) => {
            const [file] = e.target.files;
            e.target.value = '';
            if (!file) return;
            const text = await readText(file);
            try {
              parseFile(text);
            } catch (failure) {
              setError(failure.message);
              return;
            }
            setError(null);
            update((d) => replaceFile(d, ruleset.id, text));
          }}
        />
      </label>
      {error && (
        <p role="alert" className="text-red-700 mt-1">
          The file cannot be used: {error}.
        </p>
      )}
    </div>
  );
}
