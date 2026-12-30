// Small building blocks shared by the v2 tabs.

export function Section({ title, hint, children, actions }) {
  return (
    <section className="mb-8">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
          {hint && <p className="text-sm text-gray-600">{hint}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function TextField({ id, label, value, onChange, hint, multiline = false, lang }) {
  const className =
    'w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500';
  return (
    <div className="mb-4">
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">
        {label}
        {lang && <span className="ml-2 text-xs font-mono text-gray-500">@{lang}</span>}
      </label>
      {multiline ? (
        <textarea
          id={id}
          className={className}
          rows={2}
          value={value}
          lang={lang}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          className={className}
          value={value}
          lang={lang}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

const BADGE = {
  gray: 'bg-gray-100 text-gray-700',
  green: 'bg-green-100 text-green-800',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-800',
  indigo: 'bg-indigo-100 text-indigo-800',
  purple: 'bg-purple-100 text-purple-800',
};

export function Badge({ color = 'gray', children, title }) {
  return (
    <span
      title={title}
      className={`inline-block px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${BADGE[color]}`}
    >
      {children}
    </span>
  );
}

/** Read-only value, for what the editor derives or fetches. */
export function Derived({ label, children }) {
  return (
    <div className="mb-3">
      <div className="text-xs uppercase tracking-wide text-gray-500">{label}</div>
      <div className="text-sm text-gray-900 break-all">{children}</div>
    </div>
  );
}

export const buttonClass =
  'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
export const primaryButton = `${buttonClass} bg-indigo-600 text-white hover:bg-indigo-700`;
export const secondaryButton = `${buttonClass} bg-white text-gray-800 border border-gray-300 hover:bg-gray-50`;
/** A tool next to the editor, set apart from the editor's own actions by its colour. */
export const toolButton = `${buttonClass} bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100`;
export const dangerLink = 'text-sm text-red-600 hover:text-red-800 hover:underline';

/** A message as a sentence: with a full stop, unless it already ends a sentence. */
export const asSentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);
