import { Download, X } from 'lucide-react';
import { useState } from 'react';

import { governmentLevel, organisationByIri, searchOrganisations } from '../fixtures/registry';
import {
  derivedLanguages,
  derivedLegalResources,
  derivedRequires,
  LOGO_TYPES,
  processTitle,
  serviceIri,
} from '../model';
import { Badge, dangerLink, Derived, secondaryButton, Section, TextField } from '../ui';
import { LANGUAGES, PROCESSES, TOP_THEMES } from '../vocab';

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
 * and the time. A site that does not allow the browser to download its images needs the
 * server-side fetch of phase 3; until then the user can choose the saved file.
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
        'The browser could not download it: the site does not allow that. Save the image and choose the file below; in phase 3 the server downloads it.'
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
          title="Needs a server-side fetch of the homepage (PLAN.md, section 7)"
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

function OrganisationPicker({ draft, update }) {
  const [query, setQuery] = useState('');
  const org = organisationByIri(draft.organisation);
  const results = searchOrganisations(query);
  return (
    <Section
      title="Organisation"
      hint="Searched in ROO through the CPRMV API; the TOOI identifier is stored. Read-only: the CPSV editor is not a CPOV editor. (Fixture data in this prototype.)"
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
              <Derived label="Homepage">{org.homepage}</Derived>
              <Derived label="Jurisdiction (from the register)">
                {org.spatial.map((s) => COUNTRIES[s]).join(', ')}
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
          <ul className="mt-2 divide-y divide-gray-100 border border-gray-200 rounded-lg empty:hidden">
            {results.map((o) => (
              <li key={o.iri}>
                <button
                  type="button"
                  className="w-full text-left px-3 py-2 hover:bg-indigo-50"
                  onClick={() => {
                    update((d) => (d.organisation = o.iri));
                    setQuery('');
                  }}
                >
                  <span className="font-medium">{o.name}</span>{' '}
                  <span className="text-xs text-gray-500">{o.iri}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

function Themes({ draft, update }) {
  const toggle = (code) =>
    update((d) => {
      d.themes = d.themes.includes(code) ? d.themes.filter((c) => c !== code) : [...d.themes, code];
    });
  return (
    <Section
      title="Themes"
      hint="The TOOI TOP list, the same list the PRA uses. OWMS is not offered."
    >
      <div className="flex flex-wrap gap-2">
        {TOP_THEMES.map((t) => {
          const on = draft.themes.includes(t.code);
          return (
            <button
              key={t.code}
              type="button"
              aria-pressed={on}
              title={`top:${t.code} (${t.en})`}
              onClick={() => toggle(t.code)}
              className={`px-3 py-1 rounded-full text-sm border ${
                on
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-gray-700 border-gray-300 hover:border-indigo-400'
              }`}
            >
              {t.nl}
            </button>
          );
        })}
      </div>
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

export default function ServiceTab({ draft, update }) {
  const iri = serviceIri(draft);
  const languages = derivedLanguages(draft);
  const legal = derivedLegalResources(draft);
  const requires = derivedRequires(draft);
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

      <Section title="Derived" hint="Never typed in: these follow from the attached rulesets.">
        <Derived label="Languages (from the rulesets)">
          {languages.length ? languages.map((l) => LANGUAGES[l].label).join(', ') : 'none yet'}
        </Derived>
        <Derived label="Legal resources">{legal.length ? legal.join(', ') : 'none yet'}</Derived>
        <Derived label="Required services">
          {requires.length ? requires.join(', ') : 'none: no ruleset comes from another service'}
        </Derived>
        <p className="text-sm text-gray-600 mt-2">
          <Badge>Removed</Badge> Cost, the language field and the required-services list: see
          PLAN.md, section 4.1.
        </p>
      </Section>
    </div>
  );
}
