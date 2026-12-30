import { Download, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { lifeEventGroups, lifeEventTitle } from '../lifeEvents';
import {
  addedRequires,
  derivedLanguages,
  derivedLegalResources,
  derivedRequirements,
  LOGO_TYPES,
  organisationOf,
  pinDescription,
  processTitle,
  serviceIri,
} from '../model';
import {
  describeOrganisation,
  governmentLevel,
  SEARCH_MIN_LENGTH,
  searchOrganisations,
} from '../organisations';
import { cachedRepositoryServices, requiredDescription } from '../repository';
import { BUILT_IN_TOP, display, loadTopList, themeGroups } from '../themes';
import { Badge, dangerLink, Derived, secondaryButton, Section, TextField } from '../ui';
import { LANGUAGES, NS, PROCESSES } from '../vocab';

/** How long typing has to pause before the organisation search runs, in milliseconds. */
export const SEARCH_DELAY = 300;

const COUNTRIES = {
  'http://publications.europa.eu/resource/authority/country/NLD': 'the Netherlands',
};

/** A blob's bytes as base64, for the draft (which must survive structuredClone). */
const toBase64 = (blob) =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
  });

/**
 * The logo, which ROO does not provide (PLAN.md, 4.1). The user gives the link where the
 * organisation publishes it; the editor downloads it into the package and records the link
 * and the time. A site that does not allow the browser to download its images needs a
 * server-side fetch, which waits for the editor's server (decision D14); until then the user
 * can choose the saved file.
 */
function LogoField({ draft, update }) {
  const [link, setLink] = useState('');
  const [problem, setProblem] = useState(null);
  const { logo } = draft;
  const validLink = /^https?:\/\/\S+$/.test(link.trim());

  const store = async (blob) => {
    if (!LOGO_TYPES.includes(blob.type)) {
      setProblem(`Not an image the package accepts (${blob.type || 'unknown type'}).`);
      return;
    }
    const data = await toBase64(blob);
    const source = link.trim();
    update((d) => {
      d.logo = { source, retrievedAt: new Date().toISOString(), type: blob.type, data };
    });
    setProblem(null);
    setLink('');
  };

  const download = async () => {
    try {
      const response = await fetch(link.trim());
      if (!response.ok) throw new Error(String(response.status));
      await store(await response.blob());
    } catch {
      setProblem(
        "The browser could not download it: the site does not allow that. Save the image and choose the file below; a server-side download waits for the editor's server."
      );
    }
  };

  if (logo) {
    return (
      <div className="mt-4 flex items-start gap-4">
        <img
          src={`data:${logo.type};base64,${logo.data}`}
          alt="The organisation's logo"
          className="h-16 max-w-[12rem] object-contain border border-gray-200 rounded bg-white p-1"
        />
        <div className="min-w-0">
          <Derived label="Logo taken from">{logo.source}</Derived>
          <Derived label="Downloaded at">{logo.retrievedAt}</Derived>
          <button
            type="button"
            className={dangerLink}
            onClick={() => update((d) => (d.logo = null))}
          >
            Remove the logo
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-4">
      <label htmlFor="v2-logo-link" className="block text-sm font-medium text-gray-700 mb-1">
        Logo: link to where the organisation publishes it
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="v2-logo-link"
          className="flex-1 min-w-[16rem] px-3 py-2 border border-gray-300 rounded-lg"
          placeholder="https://…/logo.svg"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
        <button type="button" className={secondaryButton} disabled={!validLink} onClick={download}>
          <Download size={16} /> Download into the package
        </button>
        <button
          type="button"
          className={secondaryButton}
          disabled
          title="Needs a server-side fetch of the homepage (PLAN.md, section 7, and decision D14)"
        >
          Suggest from the homepage
        </button>
      </div>
      <label htmlFor="v2-logo-file" className="block text-xs text-gray-600 mt-2">
        Or choose the saved file (the link above is still recorded as its source)
      </label>
      <input
        id="v2-logo-file"
        type="file"
        accept={LOGO_TYPES.join(',')}
        disabled={!validLink}
        className="text-sm"
        onChange={(e) => e.target.files[0] && store(e.target.files[0])}
      />
      {problem && (
        <p role="alert" className="text-sm text-amber-800 mt-2">
          {problem}
        </p>
      )}
      <p className="text-xs text-gray-500 mt-2">
        ROO has no logo, while channels such as the PRA need one. The organisation publishes its own
        logo, and uses it here for its own services.
      </p>
    </div>
  );
}

/**
 * The search: TOOI by name or code while the user types, then ROO's description of the
 * organisation chosen, through the CPRMV API (organisations.js). Each search waits for a pause in the typing and
 * replaces the one before it.
 */
function OrganisationSearch({ onChoose }) {
  const [query, setQuery] = useState('');
  // The latest finished search, with the text it was for: while that is not the current text,
  // a search is pending.
  const [found, setFound] = useState({ query: '', hits: [] });
  const [choosing, setChoosing] = useState(null);
  const [problem, setProblem] = useState(null);
  const text = query.trim();
  const long = text.length >= SEARCH_MIN_LENGTH;
  const searching = long && found.query !== text;

  useEffect(() => {
    if (text.length < SEARCH_MIN_LENGTH) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchOrganisations(text, { signal: controller.signal })
        .then((hits) => setFound({ query: text, hits }))
        .catch((error) => {
          if (!controller.signal.aborted)
            setFound({ query: text, hits: [], error: `The search failed: ${error.message}.` });
        });
    }, SEARCH_DELAY);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [text]);

  const choose = async (hit) => {
    setChoosing(hit.iri);
    setProblem(null);
    try {
      onChoose(await describeOrganisation(hit));
    } catch (error) {
      setProblem(`${hit.name} could not be described: ${error.message}. Try again.`);
      setChoosing(null);
    }
  };

  const hits = long && found.query === text ? found.hits : [];
  return (
    <div>
      <label htmlFor="v2-org-search" className="block text-sm font-medium text-gray-700 mb-1">
        Search an organisation
      </label>
      <input
        id="v2-org-search"
        className="w-full px-3 py-2 border border-gray-300 rounded-lg"
        placeholder="For example: Flevoland, Utrecht, gm0344"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <p aria-live="polite" className="text-xs text-gray-500 mt-1 min-h-[1rem]">
        {searching ? (
          <span className="inline-flex items-center gap-1">
            <Loader2 size={12} className="animate-spin" /> Searching TOOI…
          </span>
        ) : long && !found.error ? (
          `${hits.length === 0 ? 'No' : hits.length} organisation${hits.length === 1 ? '' : 's'} found.`
        ) : null}
      </p>
      {(found.error || problem) && !searching && (
        <p role="alert" className="text-sm text-red-800">
          {problem ?? found.error}
        </p>
      )}
      <ul className="mt-1 divide-y divide-gray-100 border border-gray-200 rounded-lg empty:hidden">
        {hits.map((o) => (
          <li key={o.iri}>
            <button
              type="button"
              className="w-full text-left px-3 py-2 hover:bg-indigo-50 disabled:opacity-60"
              disabled={Boolean(choosing)}
              onClick={() => choose(o)}
            >
              <span className="font-medium">{o.name}</span>{' '}
              <span className="text-xs text-gray-600">{governmentLevel(o.type)}</span>{' '}
              <span className="text-xs text-gray-500">{o.iri}</span>
              {choosing === o.iri && (
                <Loader2 size={12} className="inline ml-2 animate-spin" aria-label="Loading" />
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OrganisationPicker({ draft, update }) {
  const org = organisationOf(draft);
  return (
    <Section
      title="Organisation"
      hint="Searched in TOOI, and described by ROO through the CPRMV API, live. The TOOI identifier is stored. Read-only: the CPSV editor is not a CPOV editor."
    >
      {org ? (
        <div className="p-4 rounded-lg border border-gray-200 bg-gray-50">
          <div className="flex items-start justify-between gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
              <Derived label="Name">{org.name}</Derived>
              <Derived label="Government level (derived from the TOOI type)">
                {governmentLevel(org.type)}
              </Derived>
              <Derived label="TOOI identifier">{org.iri}</Derived>
              <Derived label="Homepage (from ROO)">
                {org.homepage ?? <span className="text-gray-500">not in ROO</span>}
              </Derived>
              <Derived label="Jurisdiction (from the register)">
                {org.spatial.map((s) => COUNTRIES[s] ?? s).join(', ') || (
                  <span className="text-gray-500">not given</span>
                )}
              </Derived>
            </div>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => update((d) => (d.organisation = null))}
            >
              Change
            </button>
          </div>
          <LogoField draft={draft} update={update} />
        </div>
      ) : (
        <OrganisationSearch onChoose={(o) => update((d) => (d.organisation = o))} />
      )}
    </Section>
  );
}

/**
 * The TOOI TOP list, as groups that start collapsed: choosing a top concept opens its group,
 * so a narrower theme can be chosen as well. Closing it removes the group's narrower themes.
 */
function Themes({ draft, update }) {
  const [list, setList] = useState(null);
  useEffect(() => {
    let current = true;
    loadTopList().then((loaded) => current && setList(loaded));
    return () => {
      current = false;
    };
  }, []);
  const groups = themeGroups(list?.concepts ?? BUILT_IN_TOP);
  const known = new Set(groups.flatMap((g) => [g.code, ...g.narrower.map((c) => c.code)]));
  const unknown = draft.themes.filter((code) => !known.has(code));
  const on = (code) => draft.themes.includes(code);

  const toggleNarrower = (code) =>
    update((d) => {
      d.themes = d.themes.includes(code) ? d.themes.filter((c) => c !== code) : [...d.themes, code];
    });
  const toggleGroup = (group) =>
    update((d) => {
      const members = [group.code, ...group.narrower.map((c) => c.code)];
      d.themes = d.themes.includes(group.code)
        ? d.themes.filter((c) => !members.includes(c))
        : [...d.themes, group.code];
    });

  const chip = (selected) =>
    `px-3 py-1 rounded-full text-sm border ${
      selected
        ? 'bg-indigo-600 text-white border-indigo-600'
        : 'bg-white text-gray-700 border-gray-300 hover:border-indigo-400'
    }`;

  return (
    <Section
      title="Themes"
      hint="The TOOI TOP list, the same list the PRA uses. Choose a theme to see its narrower themes. OWMS is not offered."
    >
      <div className="flex flex-wrap gap-2">
        {groups.map((group) => {
          const open = on(group.code) || group.narrower.some((c) => on(c.code));
          const top = (
            <button
              type="button"
              aria-pressed={on(group.code)}
              aria-expanded={open}
              title={`top:${group.code}${group.en ? ` (${group.en})` : ''}`}
              onClick={() => toggleGroup(group)}
              className={chip(on(group.code))}
            >
              {display(group.nl)}
            </button>
          );
          if (!open) return <span key={group.code}>{top}</span>;
          return (
            <div
              key={group.code}
              role="group"
              aria-label={`Narrower themes of ${display(group.nl)}`}
              className="basis-full pl-3 border-l-2 border-indigo-200"
            >
              {top}
              <div className="flex flex-wrap gap-2 mt-2">
                {group.narrower.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    aria-pressed={on(c.code)}
                    title={`top:${c.code}`}
                    onClick={() => toggleNarrower(c.code)}
                    className={`${chip(on(c.code))} text-xs`}
                  >
                    {display(c.nl)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {unknown.length > 0 && (
        <p className="text-sm text-amber-800 mt-3">
          Not in the TOP list:{' '}
          {unknown.map((code) => (
            <button
              key={code}
              type="button"
              className={`${dangerLink} mr-2`}
              onClick={() => update((d) => (d.themes = d.themes.filter((c) => c !== code)))}
            >
              remove {NS.top}
              {code}
            </button>
          ))}
        </p>
      )}
      <p className="text-xs text-gray-500 mt-3">
        {list === null
          ? 'Loading the TOP list from the TOOI resolver…'
          : list.source === 'resolver'
            ? 'The TOP list as the TOOI resolver gives it today.'
            : 'The TOOI resolver did not answer: the TOP list is the copy in the editor (version 1.1.5).'}
      </p>
    </Section>
  );
}

/**
 * The life events the service is grouped by (cv:isGroupedBy), from the editor's list
 * (lifeEvents.js): the EU life events, each opening to the Dutch ones under it when chosen,
 * as the themes do. Closing one removes the Dutch ones under it. Optional in CPSV-AP; the PRA
 * shows a service under its life events.
 */
function LifeEvents({ draft, update }) {
  const groups = lifeEventGroups();
  const known = new Set(groups.flatMap((g) => [g.id, ...g.narrower.map((e) => e.id)]));
  const chosen = draft.lifeEvents ?? [];
  const other = chosen.filter((iri) => !known.has(iri));
  const on = (iri) => chosen.includes(iri);
  const toggle = (iri) =>
    update((d) => {
      d.lifeEvents = on(iri) ? d.lifeEvents.filter((x) => x !== iri) : [...d.lifeEvents, iri];
    });
  const toggleGroup = (group) =>
    update((d) => {
      const members = [group.id, ...group.narrower.map((e) => e.id)];
      d.lifeEvents = on(group.id)
        ? d.lifeEvents.filter((x) => !members.includes(x))
        : [...d.lifeEvents, group.id];
    });
  const chip = (selected) =>
    `px-3 py-1 rounded-full text-sm border ${
      selected
        ? 'bg-indigo-600 text-white border-indigo-600'
        : 'bg-white text-gray-700 border-gray-300 hover:border-indigo-400'
    }`;
  return (
    <Section
      title="Life events"
      hint="The EU life events, with the Dutch ones of rijksoverheid.nl under them: the list the PRA shows services by. Choose one to see the life events under it. Optional."
    >
      <div className="flex flex-wrap gap-2">
        {groups.map((group) => {
          const open = on(group.id) || group.narrower.some((e) => on(e.id));
          const top = (
            <button
              type="button"
              aria-pressed={on(group.id)}
              aria-expanded={group.narrower.length ? open : undefined}
              title={group.id}
              onClick={() => toggleGroup(group)}
              className={chip(on(group.id))}
            >
              {group.title.nl}
            </button>
          );
          if (!open || !group.narrower.length) return <span key={group.id}>{top}</span>;
          return (
            <div
              key={group.id}
              role="group"
              aria-label={`Life events under ${group.title.nl}`}
              className="basis-full pl-3 border-l-2 border-indigo-200"
            >
              {top}
              <div className="flex flex-wrap gap-2 mt-2">
                {group.narrower.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={on(e.id)}
                    title={e.id}
                    onClick={() => toggle(e.id)}
                    className={`${chip(on(e.id))} text-xs`}
                  >
                    {e.title.nl}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {other.length > 0 && (
        <p className="text-sm text-amber-800 mt-3">
          Not in the editor&rsquo;s list:{' '}
          {other.map((iri) => (
            <button
              key={iri}
              type="button"
              className={`${dangerLink} mr-2`}
              onClick={() => update((d) => (d.lifeEvents = d.lifeEvents.filter((x) => x !== iri)))}
            >
              remove {draft.otherLifeEvents?.[iri]?.title?.nl ?? lifeEventTitle(iri)}
            </button>
          ))}
        </p>
      )}
    </Section>
  );
}

function Keywords({ draft, update }) {
  const [value, setValue] = useState('');
  const [lang, setLang] = useState('nl');
  const add = () => {
    const v = value.trim();
    if (!v) return;
    update((d) => {
      if (!d.keywords.some((k) => k.value === v && k.lang === lang))
        d.keywords.push({ value: v, lang });
    });
    setValue('');
  };
  return (
    <Section title="Keywords" hint="Each keyword is its own dcat:keyword, with its language.">
      <div className="flex flex-wrap gap-2 mb-3">
        {draft.keywords.map((k, i) => (
          <span
            key={`${k.lang}-${k.value}`}
            className="inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-full bg-gray-100 text-sm"
          >
            {k.value}
            <span className="text-xs font-mono text-gray-500">@{k.lang}</span>
            <button
              type="button"
              aria-label={`Remove keyword ${k.value}`}
              className="p-0.5 rounded-full hover:bg-gray-300"
              onClick={() => update((d) => d.keywords.splice(i, 1))}
            >
              <X size={14} />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <label htmlFor="v2-keyword" className="sr-only">
          New keyword
        </label>
        <input
          id="v2-keyword"
          className="flex-1 px-3 py-2 border border-gray-300 rounded-lg"
          placeholder="Type a keyword and press Enter"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <label htmlFor="v2-keyword-lang" className="sr-only">
          Keyword language
        </label>
        <select
          id="v2-keyword-lang"
          className="px-2 border border-gray-300 rounded-lg"
          value={lang}
          onChange={(e) => setLang(e.target.value)}
        >
          {Object.keys(LANGUAGES).map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <button type="button" className={secondaryButton} onClick={add}>
          Add
        </button>
      </div>
    </Section>
  );
}

/**
 * The services the editor knows of the organisation: those the service model repository holds
 * for it, marked `inRepository`, once they are read; if it cannot be read, none (the pins say
 * why).
 */
function useKnownServices(organisation) {
  const [repository, setRepository] = useState([]);
  useEffect(() => {
    let live = true;
    cachedRepositoryServices().then(
      (services) => live && setRepository(services),
      () => live && setRepository([])
    );
    return () => {
      live = false;
    };
  }, []);
  return repository
    .filter((sv) => sv.organisation === organisation)
    .map((sv) => ({ iri: sv.iri, title: sv.title, inRepository: true }));
}

/** A service's title where the editor knows it (useKnownServices), else its IRI. */
const serviceTitle = (known, iri) => known.find((sv) => sv.iri === iri)?.title ?? iri;

/**
 * The version of a required service's description this one is pinned to (PLAN.md, 6.4):
 * cprmvp:requiresDescription. A required service in the service model repository is pinned to
 * its latest version when it is first seen; a newer version is offered, as a newer ruleset
 * version is. One the repository does not hold is required by its IRI only.
 */
function PinnedVersion({ draft, update, service }) {
  const [state, setState] = useState({ service: null, status: 'checking' });
  const pinned = draft.requiresDescriptions?.[service];
  useEffect(() => {
    let live = true;
    requiredDescription(service).then(
      (found) => {
        if (!live) return;
        setState({
          service,
          status: found ? 'found' : 'absent',
          latest: found?.latest,
          invalidated: found?.invalidated ?? [],
        });
        if (found && !pinned) update((d) => pinDescription(d, service, found.latest));
      },
      (error) => live && setState({ service, status: 'failed', error })
    );
    return () => {
      live = false;
    };
    // Asked again for another service only: a pin set here must not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service]);
  const shown = state.service === service ? state : { status: 'checking' };
  const note = 'text-xs text-gray-500';
  if (shown.status === 'checking')
    return <p className={note}>Asking the service model repository for its description…</p>;
  if (shown.status === 'failed')
    return (
      <p className={note}>
        The repository could not be asked for its description: {shown.error.message}.
        {pinned && (
          <>
            {' '}
            Pinned to <span className="font-mono">{pinned}</span>.
          </>
        )}
      </p>
    );
  if (shown.status === 'absent')
    return pinned ? (
      <p className={note}>
        Pinned to <span className="font-mono">{pinned}</span>; the repository no longer lists the
        service.
      </p>
    ) : (
      <p className={note}>Not in the service model repository: required by its IRI only.</p>
    );
  if (!pinned || pinned === shown.latest)
    return (
      <p className={note}>
        Pinned to <span className="font-mono">{shown.latest}</span>, its latest description.
      </p>
    );
  return (
    <div role="note" className="text-xs text-amber-900 bg-amber-50 rounded p-2 mt-1">
      Pinned to <span className="font-mono">{pinned}</span>
      {shown.invalidated.includes(pinned) ? (
        <>
          , which is invalidated. Its valid description is{' '}
          <span className="font-mono">{shown.latest}</span>.
        </>
      ) : (
        <>
          . A newer description is published: <span className="font-mono">{shown.latest}</span>.
        </>
      )}{' '}
      Moving to it changes this description only.{' '}
      <button
        type="button"
        className="underline font-medium"
        onClick={() => update((d) => pinDescription(d, service, shown.latest))}
      >
        Move to {shown.latest}
      </button>
    </div>
  );
}

/**
 * dct:requires: the services this one makes use of. Most are derived from the rulesets
 * (principle 5); one with no ruleset between the two, such as an earlier service whose decision
 * is a precondition, is added by hand: picked from the organisation's catalog or the service model repository,
 * or pasted.
 * Context only: the order in which they run is the BPMN's.
 */
function RequiredServices({ draft, update }) {
  const [pasted, setPasted] = useState('');
  const derived = derivedRequirements(draft);
  const added = addedRequires(draft);
  const own = serviceIri(draft);
  const taken = new Set([own, ...derived.map((r) => r.service), ...added]);
  const known = useKnownServices(organisationOf(draft)?.iri);
  const offered = known.filter((sv) => !taken.has(sv.iri));
  const valid = /^https?:\/\/\S+$/.test(pasted.trim());
  const add = (iri) =>
    update((d) => {
      if (!d.requires.includes(iri)) d.requires.push(iri);
    });
  return (
    <Section
      title="Required services"
      hint="The services this one makes use of (dct:requires). Context only: the order they run in is the BPMN's."
    >
      <p className="text-sm font-medium text-gray-700">From the rulesets</p>
      {derived.length ? (
        <ul className="text-sm mb-3">
          {derived.map(({ service, rulesets }) => (
            <li key={service}>
              {serviceTitle(known, service)}{' '}
              <span className="text-xs text-gray-500">
                (it produced <span className="font-mono">{rulesets.join(', ')}</span>)
              </span>
              <PinnedVersion draft={draft} update={update} service={service} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-500 mb-3">None: no ruleset comes from another service.</p>
      )}
      <p className="text-sm font-medium text-gray-700">Added by hand</p>
      {added.length ? (
        <ul className="text-sm mb-2">
          {added.map((iri) => (
            <li key={iri}>
              <div className="flex items-center gap-2">
                <span>{serviceTitle(known, iri)}</span>
                <button
                  type="button"
                  className={dangerLink}
                  aria-label={`Remove required service ${serviceTitle(known, iri)}`}
                  onClick={() => update((d) => (d.requires = d.requires.filter((s) => s !== iri)))}
                >
                  Remove
                </button>
              </div>
              <PinnedVersion draft={draft} update={update} service={iri} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-500 mb-2">
          None. Add one only where no ruleset links the two services.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {offered.length > 0 && (
          <>
            <label htmlFor="v2-requires-pick" className="sr-only">
              A service of the organisation&apos;s catalog
            </label>
            <select
              id="v2-requires-pick"
              className="px-2 py-2 border border-gray-300 rounded-lg"
              value=""
              onChange={(e) => e.target.value && add(e.target.value)}
            >
              <option value="">Add one of {organisationOf(draft).name}&apos;s services…</option>
              {offered.map((sv) => (
                <option key={sv.iri} value={sv.iri}>
                  {sv.inRepository ? `${sv.title} (in the service model repository)` : sv.title}
                </option>
              ))}
            </select>
          </>
        )}
        <label htmlFor="v2-requires-uri" className="sr-only">
          The IRI of a required service
        </label>
        <input
          id="v2-requires-uri"
          className="flex-1 px-3 py-2 border border-gray-300 rounded-lg font-mono text-sm"
          placeholder="or paste a service IRI (https://…)"
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
        />
        <button
          type="button"
          className={secondaryButton}
          disabled={!valid || taken.has(pasted.trim())}
          aria-label="Add the pasted service"
          onClick={() => {
            add(pasted.trim());
            setPasted('');
          }}
        >
          Add
        </button>
      </div>
    </Section>
  );
}

export default function ServiceTab({ draft, update }) {
  const iri = serviceIri(draft);
  const languages = derivedLanguages(draft);
  const legal = derivedLegalResources(draft);
  return (
    <div>
      <OrganisationPicker draft={draft} update={update} />

      <Section title="The service">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6">
          <TextField
            id="v2-slug"
            label="Short name"
            hint="Part of the service IRI."
            value={draft.slug}
            onChange={(v) => update((d) => (d.slug = v.toLowerCase().replace(/[^a-z0-9-]/g, '-')))}
          />
          <TextField
            id="v2-identifier"
            label="Identifier"
            value={draft.identifier}
            onChange={(v) => update((d) => (d.identifier = v))}
          />
        </div>
        <Derived label="Service IRI (pattern: open decision D1)">
          {iri ?? <span className="text-gray-500">Choose an organisation and a short name.</span>}
        </Derived>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 mt-4">
          {['nl', 'en'].map((lang) => (
            <div key={lang}>
              <TextField
                id={`v2-title-${lang}`}
                label={`Title (${LANGUAGES[lang].label})`}
                lang={lang}
                value={draft.title[lang]}
                onChange={(v) => update((d) => (d.title[lang] = v))}
              />
              <TextField
                id={`v2-description-${lang}`}
                label={`Short description (${LANGUAGES[lang].label})`}
                lang={lang}
                multiline
                value={draft.description[lang]}
                onChange={(v) => update((d) => (d.description[lang] = v))}
              />
            </div>
          ))}
        </div>
      </Section>

      <Themes draft={draft} update={update} />
      <LifeEvents draft={draft} update={update} />
      <Keywords draft={draft} update={update} />

      <Section
        title="Processes"
        hint="The USM processes, each a sub-service of this one. Their rulesets and channels are on the next tabs."
      >
        {PROCESSES.map((p) => (
          <TextField
            key={p.key}
            id={`v2-process-${p.key}`}
            label={`${p.label}: ${processTitle(draft, p.key)}`}
            hint={p.hint}
            lang="nl"
            multiline
            value={draft.processes[p.key].description}
            onChange={(v) => update((d) => (d.processes[p.key].description = v))}
          />
        ))}
      </Section>

      <RequiredServices draft={draft} update={update} />

      <Section title="Derived" hint="Never typed in: these follow from the attached rulesets.">
        <Derived label="Languages (from the rulesets)">
          {languages.length ? languages.map((l) => LANGUAGES[l].label).join(', ') : 'none yet'}
        </Derived>
        <Derived label="Legal resources">{legal.length ? legal.join(', ') : 'none yet'}</Derived>
        <p className="text-sm text-gray-600 mt-2">
          <Badge>Removed</Badge> Cost and the language field: see PLAN.md, section 4.1.
        </p>
      </Section>
    </div>
  );
}
