import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeAll, vi } from 'vitest';

import { authorRuleset } from '../authored';
import { loadMethods, lookUpPackageRuleset, lookUpRuleset, newerVersion } from '../cprmv';
import { deploymentOf } from '../deployments';
import answers from '../fixtures/cprmv-answers.json';
import { exampleDraft } from '../fixtures/example';
import { organisationByIri, rulesetById } from '../fixtures/registry';
import { attachRuleset, rememberRuleset } from '../model';
import { describeOrganisation, searchOrganisations } from '../organisations';
import {
  cachedRepositoryServices,
  latestDescriptionId,
  newerPackageRuleset,
  requiredDescription,
} from '../repository';
import { BUILT_IN_TOP, loadTopList } from '../themes';
import ChannelsTab from './ChannelsTab';
import RulesetsTab, { shortId } from './RulesetsTab';
import ServiceTab from './ServiceTab';

/** Renders one tab on a draft, the way V2App does, and exposes the draft. */
function Harness({ Tab, initial }) {
  const [draft, setDraft] = useState(initial);
  const update = (mutate) =>
    setDraft((current) => {
      const next = structuredClone(current);
      mutate(next);
      return next;
    });
  return (
    <>
      <Tab draft={draft} update={update} />
      <output aria-label="draft">{JSON.stringify(draft)}</output>
    </>
  );
}

/** The Rulesets tab with the overview of all rulesets shown, as the tests of its rulesets need. */
const renderRulesets = (Tab, mutate) => {
  const view = renderTab(Tab, mutate);
  fireEvent.click(screen.getByLabelText('Show overview of all rulesets'));
  return view;
};
const draftNow = () => JSON.parse(screen.getByLabelText('draft').textContent);
const renderTab = (Tab, mutate = () => {}) => {
  const initial = exampleDraft();
  mutate(initial);
  return render(<Harness Tab={Tab} initial={initial} />);
};
const attach = (draft, id, process = 'execution', role = 'follows') =>
  draft.rulesets.push({ id, process, role });
/**
 * Choose a ruleset as an author does who knows its id: type it, Look up, and wait for what the
 * CPRMV API says (here the fixtures, setupTests.js).
 */
const lookUp = async (id) => {
  fireEvent.change(screen.getByLabelText('Ruleset'), { target: { value: id } });
  fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
  await screen.findByText(new RegExp(`^The CPRMV API describes ${id.replace(/[.]/g, '\\.')}`));
};
const ISDE = 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1';
const VARIANT = 'DMN1.3_ISDE_PLACEHOLDER_pv24_2026-03-01_1';
const reuseIsde = (d) => attachRuleset(d, ISDE, 'execution', 'follows');

/** A fetch that answers with an image of the given type, or fails. */
const fetchAnswering = (type, { ok = true } = {}) =>
  vi.fn(async () => ({
    ok,
    status: ok ? 200 : 404,
    blob: async () => new Blob(['img'], { type }),
  }));

describe('ServiceTab, required services', () => {
  test('the derived ones say which ruleset causes them', () => {
    renderTab(ServiceTab, reuseIsde);
    expect(screen.getByText(/it produced/)).toHaveTextContent(`it produced ${ISDE}`);
  });

  test('one of the organisation’s services is added by hand, and removed again', async () => {
    cachedRepositoryServices.mockResolvedValueOnce([
      {
        iri: 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/',
        title: 'Subsidie thuisbatterij',
        organisation: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
      },
      {
        iri: 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/',
        title: 'Subsidie zonnepanelen op bedrijfsdaken (placeholder)',
        organisation: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
      },
    ]);
    renderTab(ServiceTab);
    expect(screen.getByText('None: no ruleset comes from another service.')).toBeInTheDocument();
    const pick = await screen.findByLabelText("A service of the organisation's catalog");
    // the service itself is not offered
    expect(
      within(pick)
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual([
      "Add one of Provincie Flevoland's services…",
      'Subsidie zonnepanelen op bedrijfsdaken (placeholder) (in the service model repository)',
    ]);
    fireEvent.change(pick, {
      target: {
        value:
          'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/',
      },
    });
    expect(draftNow().requires).toEqual([
      'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/',
    ]);
    expect(
      screen.queryByLabelText("A service of the organisation's catalog")
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Remove required service Subsidie zonnepanelen op bedrijfsdaken (placeholder)',
      })
    );
    expect(draftNow().requires).toEqual([]);
  });

  test('a pasted IRI is added once, and only an http(s) one', () => {
    renderTab(ServiceTab, (d) => (d.organisation = { ...d.organisation, iri: 'https://x/org' }));
    expect(
      screen.queryByLabelText("A service of the organisation's catalog")
    ).not.toBeInTheDocument();
    const field = screen.getByLabelText('The IRI of a required service');
    const add = screen.getByRole('button', { name: 'Add the pasted service' });
    fireEvent.change(field, { target: { value: 'not an iri' } });
    expect(add).toBeDisabled();
    fireEvent.change(field, { target: { value: ' https://example.org/svc/ ' } });
    fireEvent.click(add);
    expect(draftNow().requires).toEqual(['https://example.org/svc/']);
    expect(field).toHaveValue('');
    // the IRI is its title where the catalog does not know it
    expect(screen.getByText('https://example.org/svc/')).toBeInTheDocument();
    fireEvent.change(field, { target: { value: 'https://example.org/svc/' } });
    expect(add).toBeDisabled();
  });
});

describe('ServiceTab, required services from the service model repository', () => {
  const TEST2 =
    'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij2test/';
  const inRepository = (
    iri,
    title,
    organisation = 'https://identifier.overheid.nl/tooi/id/provincie/pv24'
  ) => ({
    iri,
    title,
    organisation,
  });

  test('the organisation’s services in the repository are offered too, and pinned when picked', async () => {
    cachedRepositoryServices.mockResolvedValueOnce([
      inRepository(TEST2, 'Subsidie thuisbatterij 2 test'),
      // the service itself, another organisation's, and a third of this one
      inRepository(
        'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/',
        'Subsidie thuisbatterij'
      ),
      inRepository(
        'https://example.org/other/',
        'Elders',
        'https://identifier.overheid.nl/tooi/id/gemeente/gm0363'
      ),
      inRepository(
        'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/',
        'Zonnepanelen'
      ),
    ]);
    requiredDescription.mockResolvedValueOnce({
      service: { iri: TEST2 },
      latest: 'PS_pv24_thuisbatterij2test_2026-03-01_1',
    });
    renderTab(ServiceTab);
    const pick = await screen.findByLabelText("A service of the organisation's catalog");
    expect(
      within(pick)
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual([
      "Add one of Provincie Flevoland's services…",
      'Subsidie thuisbatterij 2 test (in the service model repository)',
      'Zonnepanelen (in the service model repository)',
    ]);
    fireEvent.change(pick, { target: { value: TEST2 } });
    expect(draftNow().requires).toEqual([TEST2]);
    expect(screen.getByText('Subsidie thuisbatterij 2 test')).toBeInTheDocument();
    expect(await screen.findByText(/its latest description/)).toHaveTextContent(
      'Pinned to PS_pv24_thuisbatterij2test_2026-03-01_1, its latest description.'
    );
  });

  test('a repository that cannot be read offers none of the organisation’s services', async () => {
    cachedRepositoryServices.mockRejectedValueOnce(new Error('offline'));
    renderTab(ServiceTab);
    await waitFor(() => expect(cachedRepositoryServices).toHaveBeenCalled());
    expect(
      screen.queryByLabelText("A service of the organisation's catalog")
    ).not.toBeInTheDocument();
    // a service is still required by pasting its IRI
    expect(screen.getByLabelText('The IRI of a required service')).toBeInTheDocument();
  });
});

describe('ServiceTab, the description version a required service is pinned to', () => {
  const ZON =
    'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/';
  const requireZon = (pin) => (d) => {
    d.requires = [ZON];
    if (pin) d.requiresDescriptions = { [ZON]: pin };
  };
  const found = (latest) => ({ service: { iri: ZON }, latest });

  test('one in the repository is pinned to its latest description', async () => {
    requiredDescription.mockResolvedValueOnce(found('PS_pv24_zon_2026-01-01_2'));
    renderTab(ServiceTab, requireZon());
    expect(
      screen.getByText('Asking the service model repository for its description…')
    ).toBeInTheDocument();
    expect(await screen.findByText(/its latest description/)).toHaveTextContent(
      'Pinned to PS_pv24_zon_2026-01-01_2, its latest description.'
    );
    expect(draftNow().requiresDescriptions).toEqual({ [ZON]: 'PS_pv24_zon_2026-01-01_2' });
    expect(requiredDescription).toHaveBeenCalledWith(ZON);
  });

  test('a newer description is offered, and moving to it pins that one', async () => {
    requiredDescription.mockResolvedValueOnce(found('PS_pv24_zon_2026-01-01_2'));
    renderTab(ServiceTab, requireZon('PS_pv24_zon_2026-01-01_1'));
    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent(
      'Pinned to PS_pv24_zon_2026-01-01_1. A newer description is published: PS_pv24_zon_2026-01-01_2.'
    );
    fireEvent.click(within(note).getByRole('button', { name: 'Move to PS_pv24_zon_2026-01-01_2' }));
    expect(draftNow().requiresDescriptions[ZON]).toBe('PS_pv24_zon_2026-01-01_2');
  });

  test('an invalidated pin says so, and offers the valid version', async () => {
    requiredDescription.mockResolvedValueOnce({
      ...found('PS_pv24_zon_2026-01-01_1'),
      invalidated: ['PS_pv24_zon_2026-01-01_2'],
    });
    renderTab(ServiceTab, requireZon('PS_pv24_zon_2026-01-01_2'));
    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent(
      'Pinned to PS_pv24_zon_2026-01-01_2, which is invalidated. Its valid description is PS_pv24_zon_2026-01-01_1. Moving to it changes this description only.'
    );
    fireEvent.click(within(note).getByRole('button', { name: 'Move to PS_pv24_zon_2026-01-01_1' }));
    expect(draftNow().requiresDescriptions[ZON]).toBe('PS_pv24_zon_2026-01-01_1');
  });

  test('one the repository does not hold is required by its IRI only', async () => {
    renderTab(ServiceTab, requireZon());
    expect(
      await screen.findByText('Not in the service model repository: required by its IRI only.')
    ).toBeInTheDocument();
    expect(draftNow().requiresDescriptions).toEqual({});
  });

  test('a pin stays when the repository no longer lists the service', async () => {
    renderTab(ServiceTab, requireZon('PS_pv24_zon_2026-01-01_1'));
    expect(await screen.findByText(/no longer lists the service/)).toHaveTextContent(
      'Pinned to PS_pv24_zon_2026-01-01_1; the repository no longer lists the service.'
    );
  });

  test('says when the repository cannot be asked, with the pin it keeps', async () => {
    requiredDescription.mockRejectedValueOnce(new Error('offline'));
    renderTab(ServiceTab, requireZon('PS_pv24_zon_2026-01-01_1'));
    expect(await screen.findByText(/could not be asked/)).toHaveTextContent(
      'The repository could not be asked for its description: offline. Pinned to PS_pv24_zon_2026-01-01_1.'
    );
  });

  test('says when the repository cannot be asked, for a service not pinned yet', async () => {
    requiredDescription.mockRejectedValueOnce(new Error('offline'));
    renderTab(ServiceTab, requireZon());
    expect(await screen.findByText(/could not be asked/)).toHaveTextContent(
      'The repository could not be asked for its description: offline.'
    );
  });
});

describe('ServiceTab, life events', () => {
  const EU = 'http://data.europa.eu/ox8/life-event/';
  const PRA = 'https://open-regels.github.io/pra/content/life-events/';

  test('an EU life event opens to the Dutch ones under it; closing it drops them', () => {
    renderTab(ServiceTab, (d) => (d.lifeEvents = []));
    // the EU one, and the Dutch one under it of the same name (as the PRA has them)
    const retiring = () => screen.getAllByRole('button', { name: 'Met pensioen gaan' })[0];
    expect(retiring()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(retiring());
    expect(draftNow().lifeEvents).toEqual([`${EU}RET`]);
    const group = screen.getByRole('group', { name: 'Life events under Met pensioen gaan' });
    const dutch = within(group).getAllByRole('button', { name: 'Met pensioen gaan' })[1];
    expect(dutch).toHaveAttribute('title', `${PRA}met-pensioen`);
    fireEvent.click(dutch);
    expect(draftNow().lifeEvents).toEqual([`${EU}RET`, `${PRA}met-pensioen`]);
    fireEvent.click(dutch);
    expect(draftNow().lifeEvents).toEqual([`${EU}RET`]);
    fireEvent.click(dutch);
    fireEvent.click(retiring());
    expect(draftNow().lifeEvents).toEqual([]);
  });

  test('a life event with none under it is a plain choice', () => {
    renderTab(ServiceTab, (d) => (d.lifeEvents = []));
    const adult = screen.getByRole('button', { name: '18 jaar worden' });
    expect(adult).not.toHaveAttribute('aria-expanded');
    fireEvent.click(adult);
    expect(draftNow().lifeEvents).toEqual([`${PRA}18-jaar-worden`]);
  });

  test('one the list does not hold is offered for removal, by its title where the package gave one', () => {
    renderTab(ServiceTab, (d) => {
      d.lifeEvents = ['https://example.org/a', 'https://example.org/b'];
      d.otherLifeEvents = { 'https://example.org/a': { identifier: 'a', title: { nl: 'Iets' } } };
    });
    fireEvent.click(screen.getByRole('button', { name: 'remove Iets' }));
    expect(draftNow().lifeEvents).toEqual(['https://example.org/b']);
    expect(
      screen.getByRole('button', { name: 'remove https://example.org/b' })
    ).toBeInTheDocument();
  });
});

describe('ChannelsTab, field labels', () => {
  const withBinding = (d) =>
    authorRuleset(d, {
      method: 'praBinding',
      content: JSON.stringify({
        fields: [
          { id: 'woning.relatie', type: 'code', options: ['EIGENAAR', 'HUURDER'] },
          { id: 'woning.gebouwdVoor2019', type: 'boolean' },
        ],
      }),
    });
  const EXPL_NL = 'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1';

  test('labels each declared field per explanation, into its file', () => {
    renderTab(ChannelsTab, withBinding);
    const region = screen.getByRole('region', { name: 'PRA readiness' });
    expect(within(region).getAllByText(/lacks its label/)).toHaveLength(4);
    fireEvent.change(screen.getByLabelText('Label of woning.relatie in Dutch'), {
      target: { value: 'Uw relatie tot de woning' },
    });
    fireEvent.change(screen.getByLabelText('Hint for woning.relatie in Dutch'), {
      target: { value: 'Eigenaar of huurder' },
    });
    fireEvent.change(screen.getByLabelText('Label of woning.relatie EIGENAAR in Dutch'), {
      target: { value: 'Eigenaar' },
    });
    const file = JSON.parse(draftNow().registry[EXPL_NL].raw.content);
    expect(file.fields['woning.relatie']).toEqual({
      label: 'Uw relatie tot de woning',
      hint: 'Eigenaar of huurder',
      options: { EIGENAAR: 'Eigenaar' },
    });
    expect(screen.getAllByText('Lacks labels for HUURDER.')).toHaveLength(1);
    expect(screen.getByLabelText('Label of woning.relatie in Dutch')).toHaveValue(
      'Uw relatie tot de woning'
    );
  });

  test('a missing label is a warning: the readiness box is amber, and ready', () => {
    renderTab(ChannelsTab, withBinding);
    const region = screen.getByRole('region', { name: 'PRA readiness' });
    expect(within(region).getByText('Ready, with warnings:')).toBeInTheDocument();
    expect(region).toHaveClass('bg-amber-50');
  });

  test('Coverage marks an explanation that lacks labels', () => {
    renderTab(RulesetsTab, withBinding);
    expect(
      screen.getAllByRole('button', { name: new RegExp(`^${EXPL_NL}.*field labels missing`) })
    ).not.toHaveLength(0);
  });

  test('says when no explanation of its own can take them', () => {
    renderTab(ChannelsTab, (d) => {
      withBinding(d);
      d.rulesets = d.rulesets.filter(
        (a) => !(a.id.startsWith('EXPL_') && a.process === 'contractManagement')
      );
    });
    expect(screen.getByText(/its labels have nowhere to go/)).toBeInTheDocument();
  });

  test('is not shown without a declared field', () => {
    renderTab(ChannelsTab);
    expect(screen.queryByText('Field labels')).not.toBeInTheDocument();
  });

  test('is not shown without a PRA channel', () => {
    renderTab(ChannelsTab, (d) => {
      withBinding(d);
      d.processes.execution.channels = d.processes.execution.channels.filter(
        (c) => c.type !== 'pra'
      );
    });
    expect(screen.queryByText('Field labels')).not.toBeInTheDocument();
  });
});

describe('ServiceTab', () => {
  test('a chosen theme is switched off again', () => {
    renderTab(ServiceTab);
    fireEvent.click(screen.getByRole('button', { name: 'Wonen' }));
    expect(draftNow().themes).toEqual(['c_d363776f']);
  });

  test('theme groups start closed; choosing one opens it, closing it drops its narrower themes', async () => {
    renderTab(ServiceTab, (d) => (d.themes = []));
    const wonen = screen.getByRole('button', { name: 'Wonen' });
    expect(wonen).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Woningmarkt' })).not.toBeInTheDocument();

    fireEvent.click(wonen);
    expect(draftNow().themes).toEqual(['c_124eaf3a']);
    const group = screen.getByRole('group', { name: 'Narrower themes of Wonen' });
    fireEvent.click(within(group).getByRole('button', { name: 'Woningmarkt' }));
    expect(draftNow().themes).toEqual(['c_124eaf3a', 'c_17a86a17']);
    expect(screen.getByRole('button', { name: 'Woningmarkt' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Woningmarkt' }));
    expect(draftNow().themes).toEqual(['c_124eaf3a']);
    fireEvent.click(screen.getByRole('button', { name: 'Woningmarkt' }));

    fireEvent.click(screen.getByRole('button', { name: 'Wonen' }));
    expect(draftNow().themes).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Woningmarkt' })).not.toBeInTheDocument();
    expect(
      await screen.findByText(/The TOOI resolver did not answer: the TOP list is the copy/)
    ).toBeInTheDocument();
  });

  test('a narrower theme alone keeps its group open; a theme outside the list can be removed', () => {
    renderTab(ServiceTab, (d) => (d.themes = ['c_17a86a17', 'c_00000000']));
    expect(screen.getByRole('button', { name: 'Wonen' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Woningmarkt' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(screen.getByRole('button', { name: /remove .*c_00000000/ }));
    expect(draftNow().themes).toEqual(['c_17a86a17']);
  });

  test('says when the TOP list comes from the resolver', async () => {
    loadTopList.mockResolvedValueOnce({ concepts: BUILT_IN_TOP, source: 'resolver' });
    renderTab(ServiceTab);
    expect(
      await screen.findByText('The TOP list as the TOOI resolver gives it today.')
    ).toBeInTheDocument();
  });

  test('says when the organisation search or the description fails', async () => {
    renderTab(ServiceTab, (d) => (d.organisation = null));
    const search = screen.getByLabelText('Search an organisation');
    searchOrganisations.mockRejectedValueOnce(new Error('offline'));
    fireEvent.change(search, { target: { value: 'utrecht' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('The search failed: offline.');

    fireEvent.change(search, { target: { value: 'gm0344' } });
    describeOrganisation.mockRejectedValueOnce(new Error('ROO answered 500'));
    fireEvent.click(await screen.findByRole('button', { name: /Gemeente Utrecht/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Gemeente Utrecht could not be described: ROO answered 500. Try again.'
    );
    expect(screen.getByRole('button', { name: /Gemeente Utrecht/ })).toBeEnabled();
    expect(draftNow().organisation).toBeNull();
  });

  test('keywords: Add takes the chosen language; empty and duplicate keywords are ignored', () => {
    renderTab(ServiceTab);
    const input = screen.getByLabelText('New keyword');
    const count = () => draftNow().keywords.length;

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(count()).toBe(4);

    fireEvent.change(input, { target: { value: 'thuisbatterij' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(count()).toBe(4);

    fireEvent.change(input, { target: { value: 'battery' } });
    fireEvent.keyDown(input, { key: 'a' });
    expect(count()).toBe(4);
    fireEvent.change(screen.getByLabelText('Keyword language'), { target: { value: 'en' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(draftNow().keywords.at(-1)).toEqual({ value: 'battery', lang: 'en' });
  });

  test('the short name is kept to IRI-safe characters', () => {
    renderTab(ServiceTab);
    fireEvent.change(screen.getByLabelText('Short name'), { target: { value: 'Thuis Batterij!' } });
    expect(draftNow().slug).toBe('thuis-batterij-');
  });

  test('organisations are found by name or by code, and a choice stores the organisation', async () => {
    renderTab(ServiceTab, (d) => (d.organisation = null));
    const search = screen.getByLabelText('Search an organisation');
    expect(screen.getByText('Choose an organisation and a short name.')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'nowhere' } });
    expect(await screen.findByText('No organisations found.')).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /Gemeente|Provincie/ })).toHaveLength(0);

    fireEvent.change(search, { target: { value: 'utrecht' } });
    expect(await screen.findByText('2 organisations found.')).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'gm0344' } });
    expect(screen.getByText(/Searching TOOI/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /Gemeente Utrecht/ }));
    // the description replaces the search
    expect(await screen.findByRole('button', { name: 'Change' })).toBeInTheDocument();
    expect(screen.getByText('Municipal')).toBeInTheDocument();
    expect(draftNow().organisation).toMatchObject({
      iri: 'https://identifier.overheid.nl/tooi/id/gemeente/gm0344',
      code: 'gm0344',
      homepage: 'https://www.utrecht.nl',
    });
  });

  test('derived values say so when nothing is attached, and name a required service', () => {
    const { unmount } = renderTab(ServiceTab, (d) => (d.rulesets = []));
    expect(screen.getAllByText('none yet')).toHaveLength(2);
    unmount();

    renderTab(ServiceTab, reuseIsde);
    expect(
      screen.getByText('https://identifier.overheid.nl/tooi/id/upl/PLACEHOLDER/isde/')
    ).toBeInTheDocument();
  });

  test('the organisation shows its jurisdiction from the register', () => {
    renderTab(ServiceTab);
    expect(screen.getByText('the Netherlands')).toBeInTheDocument();
  });
});

describe('ServiceTab, the logo', () => {
  afterEach(() => vi.unstubAllGlobals());
  const link = () => screen.getByLabelText(/Logo: link/);

  test('a link is downloaded into the draft, with its source and time, and can be removed', async () => {
    vi.stubGlobal('fetch', fetchAnswering('image/png'));
    renderTab(ServiceTab);
    expect(screen.getByRole('button', { name: /Download into the package/ })).toBeDisabled();
    fireEvent.change(link(), { target: { value: 'https://www.flevoland.nl/logo.png' } });
    fireEvent.click(screen.getByRole('button', { name: /Download into the package/ }));

    expect(await screen.findByRole('img', { name: "The organisation's logo" })).toBeInTheDocument();
    expect(draftNow().logo).toMatchObject({
      source: 'https://www.flevoland.nl/logo.png',
      type: 'image/png',
      data: btoa('img'),
    });
    expect(draftNow().logo.retrievedAt).toMatch(/^\d{4}-\d\d-\d\dT/);

    fireEvent.click(screen.getByRole('button', { name: 'Remove the logo' }));
    expect(draftNow().logo).toBeNull();
  });

  test('a site that refuses, or answers with an error, leads to choosing the file', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch')))
    );
    renderTab(ServiceTab);
    fireEvent.change(link(), { target: { value: 'https://www.flevoland.nl/logo.png' } });
    fireEvent.click(screen.getByRole('button', { name: /Download into the package/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not download it');

    vi.stubGlobal('fetch', fetchAnswering('image/png', { ok: false }));
    fireEvent.click(screen.getByRole('button', { name: /Download into the package/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not download it');
    expect(draftNow().logo).toBeNull();
  });

  test('what is not an image is refused', async () => {
    vi.stubGlobal('fetch', fetchAnswering('text/html'));
    renderTab(ServiceTab);
    fireEvent.change(link(), { target: { value: 'https://www.flevoland.nl/' } });
    fireEvent.click(screen.getByRole('button', { name: /Download into the package/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not an image the package accepts (text/html).'
    );

    vi.stubGlobal('fetch', fetchAnswering(''));
    fireEvent.click(screen.getByRole('button', { name: /Download into the package/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('(unknown type)');
  });

  test('a chosen file is stored with the link as its source', async () => {
    renderTab(ServiceTab);
    const file = screen.getByLabelText(/Or choose the saved file/);
    expect(file).toBeDisabled();
    fireEvent.change(link(), { target: { value: 'https://www.flevoland.nl/logo.svg' } });
    fireEvent.change(file, { target: { files: [] } });
    expect(draftNow().logo).toBeNull();
    fireEvent.change(file, {
      target: { files: [new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' })] },
    });
    expect(await screen.findByRole('img', { name: "The organisation's logo" })).toBeInTheDocument();
    expect(draftNow().logo).toMatchObject({
      source: 'https://www.flevoland.nl/logo.svg',
      type: 'image/svg+xml',
    });
  });
});

describe('RulesetsTab, a ruleset of another service in the service model repository', () => {
  const ZON =
    'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/zonnepanelen-bedrijfsdaken_PLACEHOLDER/';
  const ZON_DMN = 'DMN1.3_ZON_2026-01-01_1';
  const listed = (iri, title, rulesets) => ({ iri, title, rulesets, lineage: 'PS_pv24_zon' });
  const zonDmn = (id = ZON_DMN, fromPackage = 'PS_pv24_zon_2026-01-01_2') => ({
    ...structuredClone(rulesetById(ISDE)),
    id,
    lineage: 'DMN1.3_ZON',
    title: 'Beslismodel zonnepanelen',
    owner: null,
    outputOf: ZON,
    source: 'cprmv',
    fromPackage,
  });

  test('is picked by service, looked up in its latest package, and attached as a local variant', async () => {
    cachedRepositoryServices.mockResolvedValueOnce([
      listed(ZON, 'Subsidie zonnepanelen', [ZON_DMN, 'DMN1.3_PLACEHOLDER_2026-03-01_1']),
      // the service itself is not offered
      listed(
        'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/',
        'Subsidie thuisbatterij',
        ['X_1']
      ),
    ]);
    latestDescriptionId.mockResolvedValueOnce('PS_pv24_zon_2026-01-01_2');
    lookUpPackageRuleset.mockResolvedValueOnce(zonDmn());
    renderRulesets(RulesetsTab);
    const service = await screen.findByLabelText('A service in the service model repository');
    expect(
      within(service)
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual(['Choose a service…', 'Subsidie zonnepanelen']);
    fireEvent.change(service, { target: { value: ZON } });
    const ruleset = screen.getByLabelText('A ruleset of Subsidie zonnepanelen');
    // one the draft already refers to is not offered
    expect(
      within(ruleset)
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual(['Choose one of its rulesets…', ZON_DMN]);
    fireEvent.change(ruleset, { target: { value: ZON_DMN } });
    expect(
      await screen.findByText(
        `The CPRMV API describes ${ZON_DMN}, in PS_pv24_zon_2026-01-01_2, valid from 2026-01-01.`
      )
    ).toBeInTheDocument();
    expect(lookUpPackageRuleset).toHaveBeenCalledWith('PS_pv24_zon_2026-01-01_2', ZON_DMN, {
      service: ZON,
      organisation: expect.objectContaining({ code: 'pv24' }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Attach as a local variant' }));
    const draft = draftNow();
    expect(draft.variants).toEqual([
      { id: 'DMN1.3_ZON_pv24_2026-03-01_1', lineage: 'DMN1.3_ZON_pv24', basedOn: ZON_DMN },
    ]);
    expect(draft.requiresDescriptions).toEqual({ [ZON]: 'PS_pv24_zon_2026-01-01_2' });
  });

  test('typed, a ruleset of another service is offered, and looked up in its package', async () => {
    cachedRepositoryServices.mockResolvedValueOnce([
      listed(ZON, 'Subsidie zonnepanelen', [ZON_DMN]),
    ]);
    latestDescriptionId.mockResolvedValueOnce('PS_pv24_zon_2026-01-01_2');
    lookUpPackageRuleset.mockResolvedValueOnce(zonDmn());
    renderRulesets(RulesetsTab);
    await screen.findByLabelText('A service in the service model repository');
    fireEvent.change(screen.getByLabelText('Ruleset'), { target: { value: 'zon' } });
    const list = screen.getByRole('list', { name: 'Rulesets to choose from' });
    expect(within(list).getByText('In the service model repository')).toBeInTheDocument();
    fireEvent.click(within(list).getByRole('button', { name: new RegExp(ZON_DMN) }));
    expect(await screen.findByText(/The CPRMV API describes DMN1.3_ZON/)).toBeInTheDocument();
    // as an output of execution: it conforms to the local variant, which execution follows
    fireEvent.click(screen.getByLabelText(/produces it: an output/));
    fireEvent.change(screen.getByLabelText('Output identifier'), { target: { value: 'advies' } });
    fireEvent.click(screen.getByRole('button', { name: /Add the output/ }));
    const draft = draftNow();
    const variant = 'DMN1.3_ZON_pv24_2026-03-01_1';
    expect(draft.processes.execution.outputs.at(-1)).toEqual({
      id: 'advies',
      title: '',
      conformsTo: variant,
    });
    expect(draft.rulesets).toEqual(
      expect.arrayContaining([
        { id: variant, process: 'contractManagement', role: 'produces' },
        { id: variant, process: 'execution', role: 'follows' },
      ])
    );
  });

  test('says when it cannot be looked up', async () => {
    cachedRepositoryServices.mockResolvedValueOnce([
      listed(ZON, 'Subsidie zonnepanelen', [ZON_DMN]),
    ]);
    renderRulesets(RulesetsTab);
    fireEvent.change(await screen.findByLabelText('A service in the service model repository'), {
      target: { value: ZON },
    });
    fireEvent.change(screen.getByLabelText('A ruleset of Subsidie zonnepanelen'), {
      target: { value: ZON_DMN },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      `${ZON_DMN} of Subsidie zonnepanelen could not be looked up: the tests have no service model repository.`
    );
  });

  test('is not offered while the repository holds no other service, or cannot be read', async () => {
    cachedRepositoryServices.mockRejectedValueOnce(new Error('offline'));
    renderRulesets(RulesetsTab);
    await waitFor(() => expect(cachedRepositoryServices).toHaveBeenCalled());
    expect(
      screen.queryByLabelText('A service in the service model repository')
    ).not.toBeInTheDocument();
  });

  test('its newer version is asked of its service’s packages, and moving to it moves the pin', async () => {
    newerPackageRuleset.mockResolvedValueOnce(
      zonDmn('DMN1.3_ZON_2026-06-01_1', 'PS_pv24_zon_2026-06-01_1')
    );
    renderRulesets(RulesetsTab, (d) => {
      rememberRuleset(d, zonDmn());
      attachRuleset(d, ZON_DMN, 'execution', 'follows');
    });
    const note = await waitFor(() => {
      const found = screen
        .getAllByRole('note')
        .find((n) =>
          n.textContent.startsWith('A newer version is in effect: DMN1.3_ZON_2026-06-01_1')
        );
      expect(found).toBeTruthy();
      return found;
    });
    expect(newerPackageRuleset).toHaveBeenCalledWith(
      expect.objectContaining({ id: ZON_DMN }),
      expect.anything()
    );
    fireEvent.click(within(note).getByRole('button', { name: 'Move to DMN1.3_ZON_2026-06-01_1' }));
    expect(draftNow().requiresDescriptions[ZON]).toBe('PS_pv24_zon_2026-06-01_1');
    expect(draftNow().variants[0].basedOn).toBe('DMN1.3_ZON_2026-06-01_1');
  });
});

describe('RulesetsTab, a DMN this service produces that is deployed in Operaton (workflow C)', () => {
  const OWN = 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/';
  const DMN = 'DMN1.3_SubsidieConstantenThuisbatterij_2026-12-16_27';
  const URL = 'https://operaton.example/engine-rest/deployment/d1';
  const produced = (d) => {
    rememberRuleset(d, {
      ...structuredClone(rulesetById('DMN1.3_PLACEHOLDER_2026-03-01_1')),
      id: DMN,
      lineage: 'DMN1.3_SubsidieConstantenThuisbatterij',
      source: 'cprmv',
      outputOf: OWN,
    });
    attach(d, DMN, 'contractManagement', 'produces');
  };
  const deployed = (source) => ({
    id: 'd1',
    name: 'dynamischeSubsidie-dashboard',
    source,
    url: URL,
  });
  const deploymentNote = () =>
    waitFor(() => {
      const found = screen
        .getAllByRole('note')
        .find((n) => n.textContent.startsWith('Deployed in Operaton'));
      if (!found) throw new Error('no deployment note yet');
      return found;
    });

  test('one without a service context says so, and what a redeploy would set', async () => {
    deploymentOf.mockResolvedValueOnce(deployed(null));
    renderRulesets(RulesetsTab, produced);
    expect(screen.getByText('Asking Operaton for its deployment…')).toBeInTheDocument();
    const note = await deploymentNote();
    expect(note).toHaveTextContent(
      `Deployed in Operaton as dynamischeSubsidie-dashboard (d1) without a service context: its source is empty. The package records the deployment as its source, and Publish puts the deployed file in the package. A redeploy with the source ${OWN} would make it refer to this service. The editor cannot do that yet: the LDE backend, which deploys, passes no source on to Operaton.`
    );
    expect(deploymentOf).toHaveBeenCalledWith(DMN, 'https://operaton.example/engine-rest');
    // kept with the ruleset, so the package records it
    expect(draftNow().registry[DMN].deployment).toEqual(deployed(null));
  });

  test('one whose source names something else, such as the modeler it came from', async () => {
    deploymentOf.mockResolvedValueOnce(deployed('Camunda Modeler'));
    renderRulesets(RulesetsTab, produced);
    expect(await deploymentNote()).toHaveTextContent(
      'with the source Camunda Modeler, not this service.'
    );
  });

  test('one that refers to this service says so', async () => {
    deploymentOf.mockResolvedValueOnce(deployed(OWN));
    renderRulesets(RulesetsTab, produced);
    expect(await screen.findByText(/which refers to this service/)).toHaveTextContent(
      'Deployed in Operaton as dynamischeSubsidie-dashboard (d1), which refers to this service. The package records the deployment as its source.'
    );
  });

  test('says when Operaton holds no deployment of it, or cannot be asked', async () => {
    renderRulesets(RulesetsTab, produced);
    expect(await screen.findByText('Operaton holds no deployment of it.')).toBeInTheDocument();
  });

  test('says when Operaton cannot be asked', async () => {
    deploymentOf.mockRejectedValueOnce(new Error('Operaton answered 503'));
    renderRulesets(RulesetsTab, produced);
    expect(
      await screen.findByText(
        'Operaton could not be asked for its deployment: Operaton answered 503.'
      )
    ).toBeInTheDocument();
  });

  test('a DMN the service follows, or a fixture, is not asked about', () => {
    renderRulesets(RulesetsTab);
    expect(screen.queryByText('Asking Operaton for its deployment…')).not.toBeInTheDocument();
  });
});

describe('RulesetsTab', () => {
  test('marks a dependency that is not attached, a draft, and a ruleset attached directly', () => {
    renderRulesets(RulesetsTab, (d) => {
      d.rulesets = d.rulesets.filter((r) => !r.id.startsWith('CVDR'));
      attach(d, 'QA_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1', 'contractManagement', 'produces');
      attach(d, ISDE);
    });
    expect(screen.getAllByText('not attached').length).toBeGreaterThan(0);
    expect(screen.getByText('draft')).toBeInTheDocument();
    expect(screen.getByText('another service’s: followed as it is')).toBeInTheDocument();
  });

  test('a local variant says what it reuses, and its original is referenced', () => {
    renderRulesets(RulesetsTab, reuseIsde);
    expect(screen.getAllByText('local variant')).toHaveLength(1);
    expect(
      screen.getAllByText(/by A national organisation \(fictional\)\. Same method/)
    ).toHaveLength(1);
    expect(screen.getAllByText('another service: referenced').length).toBeGreaterThan(0);
  });

  test('another organisation reusing the province’s model names the province', () => {
    renderRulesets(RulesetsTab, (d) => {
      d.organisation = organisationByIri('https://identifier.overheid.nl/tooi/id/gemeente/gm0344');
      d.rulesets = [];
      attachRuleset(d, 'DMN1.3_PLACEHOLDER_2026-03-01_1', 'execution', 'follows');
    });
    expect(screen.getAllByText(/by Provincie Flevoland\./)).toHaveLength(1);
  });

  test('attaching a ruleset of another service creates a local variant', async () => {
    renderRulesets(RulesetsTab);
    await lookUp(ISDE);
    // a decision model: a local variant by default
    expect(screen.getByLabelText('Attach as a local variant')).toBeChecked();
    expect(
      screen.getAllByRole('note').some((n) => /Execution follows the variant\./.test(n.textContent))
    ).toBe(true);
    fireEvent.click(screen.getByLabelText('Contract management'));
    expect(screen.queryByText(/follows the variant\./)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/produces it/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Execution'));
    fireEvent.click(screen.getByRole('button', { name: 'Attach as a local variant' }));
    expect(draftNow().variants).toEqual([
      { id: VARIANT, lineage: 'DMN1.3_ISDE_PLACEHOLDER_pv24', basedOn: ISDE },
    ]);

    // the original now counts as attached, through its variant
    await lookUp(ISDE);
    expect(screen.getByText('Already attached to this process.')).toBeInTheDocument();
  });

  test('another service’s ruleset can be followed as it is, never produced', async () => {
    renderRulesets(RulesetsTab, (d) => (d.rulesets = []));
    await lookUp(ISDE);
    fireEvent.click(screen.getByLabelText('Attach as a local variant'));
    expect(
      screen.getByText(/^It is followed as it is published, and stays its owner’s/)
    ).toHaveTextContent(
      'It is followed as it is published, and stays its owner’s: this service cannot produce it.'
    );
    // contract management can only follow it
    fireEvent.click(screen.getByLabelText('Contract management'));
    expect(screen.getByLabelText(/produces it \(this service owns it\)/)).toBeDisabled();
    expect(screen.getByLabelText(/follows it \(for example/)).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
    expect(draftNow().variants).toEqual([]);
    expect(draftNow().rulesets).toEqual([
      { id: ISDE, process: 'contractManagement', role: 'follows' },
    ]);
  });

  test('a law of another organisation is followed as it is by default', async () => {
    renderRulesets(RulesetsTab, (d) => (d.rulesets = []));
    await lookUp('BWB_ISDE_PLACEHOLDER_2026-01-01_1');
    expect(screen.getByLabelText('Attach as a local variant')).not.toBeChecked();
    expect(
      screen.getByText(/A ruleset at the natural echelon, such as a law, is usually followed/)
    ).toBeInTheDocument();
    // chosen otherwise, it is a variant after all
    fireEvent.click(screen.getByLabelText('Attach as a local variant'));
    fireEvent.click(screen.getByRole('button', { name: 'Attach as a local variant' }));
    expect(draftNow().variants).toHaveLength(1);
  });

  test('removing what contract management produces of a variant removes it everywhere', () => {
    renderRulesets(RulesetsTab, reuseIsde);
    expect(
      screen.getByRole('button', { name: `Remove ${VARIANT} from Contract management` })
    ).toHaveAttribute('title', 'Removes the local variant from every process');
    fireEvent.click(
      screen.getByRole('button', { name: `Remove ${VARIANT} from Contract management` })
    );
    expect(draftNow().variants).toEqual([]);
    expect(draftNow().rulesets.some((a) => a.id === VARIANT)).toBe(false);
  });

  test('nothing can be attached before the organisation is chosen', () => {
    renderRulesets(RulesetsTab, (d) => (d.organisation = null));
    fireEvent.click(screen.getByRole('button', { name: /^Nadere regels.*CVDR750157_1/ }));
    expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  test('contract management can produce or follow; a new process starts at follows', async () => {
    renderRulesets(RulesetsTab, (d) => (d.rulesets = []));
    await lookUp('CVDR750157_1');
    fireEvent.click(screen.getByLabelText('Contract management'));
    fireEvent.click(screen.getByLabelText(/follows it/));
    fireEvent.click(screen.getByRole('button', { name: /Attach/ }));
    expect(draftNow().rulesets).toEqual([
      { id: 'CVDR750157_1', process: 'contractManagement', role: 'follows' },
    ]);

    fireEvent.click(screen.getByRole('button', { name: /^Nadere regels.*CVDR750157_1/ }));
    fireEvent.click(screen.getByLabelText(/produces it/));
    fireEvent.click(screen.getByLabelText('Execution'));
    expect(screen.getByLabelText('follows it')).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Attach/ }));
    expect(draftNow().rulesets[1]).toEqual({
      id: 'CVDR750157_1',
      process: 'execution',
      role: 'follows',
    });
  });

  describe('live from the CPRMV API', () => {
    const lelystad = organisationByIri('https://identifier.overheid.nl/tooi/id/gemeente/gm0995');

    test('a regulation offers the newer version in effect; moving changes every use of it', async () => {
      renderRulesets(RulesetsTab);
      const note = await screen.findByRole('note');
      expect(note).toHaveTextContent(
        'A newer version is in effect: CVDR750157_2, valid from 2026-10-01. Every process that uses this version moves with it.'
      );
      fireEvent.click(within(note).getByRole('button', { name: 'Move to CVDR750157_2' }));
      expect(draftNow().rulesets).toContainEqual({
        id: 'CVDR750157_2',
        process: 'contractManagement',
        role: 'follows',
      });
      expect(draftNow().rulesets.some((a) => a.id === 'CVDR750157_1')).toBe(false);
      expect(draftNow().registry).toHaveProperty('CVDR750157_2');
      expect(await screen.findByText('No newer version is in effect.')).toBeInTheDocument();
      // the decision model is still based on version 1: that is the registry's to say
      expect(screen.getAllByText('not attached').length).toBeGreaterThan(0);
    });

    test('says so when the API cannot tell whether a newer version is in effect', async () => {
      newerVersion.mockRejectedValueOnce(new Error('the CPRMV API answered 503'));
      renderRulesets(RulesetsTab);
      expect(
        await screen.findByText(
          'The CPRMV API could not say whether a newer version is in effect: the CPRMV API answered 503.'
        )
      ).toBeInTheDocument();
    });

    test('a local variant offers to be based on the newer version of its original', async () => {
      renderRulesets(RulesetsTab, (d) => {
        d.organisation = structuredClone(lelystad);
        d.rulesets = [];
        attachRuleset(d, 'CVDR750157_1', 'execution', 'follows');
      });
      const note = await screen.findByRole('note');
      expect(note).toHaveTextContent('The local variant would be based on it instead.');
      fireEvent.click(within(note).getByRole('button', { name: 'Move to CVDR750157_2' }));
      expect(draftNow().variants[0].basedOn).toBe('CVDR750157_2');
    });

    test('a ruleset is looked up by id, and attached with what the API says', async () => {
      const live = {
        ...rulesetById('CVDR750157_2'),
        id: 'CVDR999_1',
        lineage: 'CVDR999',
        title: 'Een andere regeling',
      };
      lookUpRuleset.mockResolvedValueOnce(live);
      renderRulesets(RulesetsTab, (d) => (d.rulesets = []));
      fireEvent.change(screen.getByLabelText('Ruleset'), { target: { value: 'CVDR999_1' } });
      fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
      expect(screen.getByText('Asking the CPRMV API for CVDR999_1…')).toHaveAttribute(
        'role',
        'status'
      );
      expect(
        await screen.findByText('The CPRMV API describes CVDR999_1, valid from 2026-10-01.')
      ).toBeInTheDocument();
      const hit = screen.getByRole('button', { name: /^Een andere regeling/ });
      expect(hit).toHaveAttribute('aria-pressed', 'true');
      expect(within(hit).getByText('CPRMV API')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
      expect(draftNow().rulesets).toEqual([
        { id: 'CVDR999_1', process: 'execution', role: 'follows' },
      ]);
      expect(draftNow().registry.CVDR999_1.title).toBe('Een andere regeling');
      expect(lookUpRuleset).toHaveBeenCalledWith('CVDR999_1', {
        organisation: expect.objectContaining({ code: 'pv24' }),
      });
    });

    test('the output of this very service is preselected as produced, so it goes in the package', async () => {
      const own = {
        ...rulesetById('DMN1.3_PLACEHOLDER_2026-03-01_1'),
        id: 'DMN1.3_RechtOpSubsidieThuisbatterij_2026-12-16_27',
        lineage: 'DMN1.3_RechtOpSubsidieThuisbatterij',
        title: 'Recht op subsidie',
        owner: null,
        source: 'cprmv',
      };
      lookUpRuleset.mockResolvedValueOnce(own);
      renderRulesets(RulesetsTab, (d) => (d.rulesets = []));
      fireEvent.change(screen.getByLabelText('Ruleset'), { target: { value: own.id } });
      fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
      await screen.findByText(`The CPRMV API describes ${own.id}, valid from 2026-03-01.`);
      fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
      expect(draftNow().rulesets).toEqual([
        { id: own.id, process: 'contractManagement', role: 'produces' },
      ]);
      expect(draftNow().variants).toEqual([]);
    });

    test('a look-up the API cannot answer says why, and the Enter key looks up too', async () => {
      renderRulesets(RulesetsTab);
      const input = screen.getByLabelText('Ruleset');
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(lookUpRuleset).not.toHaveBeenCalled();
      fireEvent.change(input, { target: { value: 'nope' } });
      fireEvent.keyDown(input, { key: 'a' });
      expect(lookUpRuleset).not.toHaveBeenCalled();
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'nope could not be looked up: the CPRMV API does not know nope.'
      );
      fireEvent.change(input, { target: { value: 'nope2' } });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  test('a ruleset is not attached twice to one process', () => {
    renderRulesets(RulesetsTab);
    fireEvent.click(screen.getByRole('button', { name: /Beslismodel subsidie thuisbatterij/ }));
    expect(screen.getByText('Already attached to this process.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Attach/ })).toBeDisabled();
  });

  test('an output of execution conforms to a ruleset, which execution then follows', async () => {
    renderRulesets(RulesetsTab, (d) => (d.rulesets = []));
    await lookUp('CVDR750157_1');
    fireEvent.click(screen.getByLabelText(/produces it: an output/));
    expect(screen.getByText(/which execution then follows/)).toHaveTextContent(
      'Conforms to CVDR750157_1, which execution then follows.'
    );
    const add = screen.getByRole('button', { name: /Add the output/ });
    // an identifier first
    expect(add).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Output identifier'), {
      target: { value: 'beschikking' },
    });
    // the example's execution has that output already
    expect(add).toBeDisabled();
    expect(screen.getByText('Execution has an output beschikking already.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Output identifier'), {
      target: { value: 'afwijzing' },
    });
    fireEvent.change(screen.getByLabelText(/Output short description/), {
      target: { value: 'Afwijzing' },
    });
    fireEvent.click(add);
    expect(draftNow().processes.execution.outputs[1]).toEqual({
      id: 'afwijzing',
      title: 'Afwijzing',
      conformsTo: 'CVDR750157_1',
    });
    expect(draftNow().rulesets).toEqual([
      { id: 'CVDR750157_1', process: 'execution', role: 'follows' },
    ]);
    // the form is cleared
    expect(screen.getByLabelText('Output identifier')).toHaveValue('');
  });

  test('an output of support conforms to no ruleset when none is chosen', () => {
    renderRulesets(RulesetsTab, (d) => (d.rulesets = []));
    fireEvent.click(screen.getByLabelText('Support'));
    fireEvent.click(screen.getByLabelText(/produces it: an output/));
    expect(
      screen.getByText('Conforms to no ruleset: choose one on the left, or add it without.')
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Output identifier'), { target: { value: 'antwoord' } });
    fireEvent.click(screen.getByRole('button', { name: /Add the output/ }));
    expect(draftNow().processes.support.outputs).toEqual([
      { id: 'antwoord', title: '', conformsTo: null },
    ]);
    expect(draftNow().rulesets).toEqual([]);
    // listed under its process, with what support follows to conform to
    expect(
      screen.getByRole('list', { name: 'Outputs of Support that conform to no ruleset' })
    ).toBeInTheDocument();
  });

  test('outputs are edited and removed under their process', () => {
    renderRulesets(RulesetsTab);
    const list = screen.getByRole('list', { name: 'Outputs of Execution that conform to it' });
    fireEvent.change(within(list).getByLabelText('Identifier'), { target: { value: 'besluit' } });
    fireEvent.change(within(list).getByLabelText(/Short description/), {
      target: { value: 'Besluit' },
    });
    fireEvent.change(within(list).getByLabelText('Conforms to'), { target: { value: '' } });
    expect(draftNow().processes.execution.outputs).toEqual([
      { id: 'besluit', title: 'Besluit', conformsTo: null },
    ]);
    // conforming to nothing, it is listed under its process
    const none = screen.getByRole('list', {
      name: 'Outputs of Execution that conform to no ruleset',
    });
    fireEvent.click(
      within(none).getByRole('button', { name: 'Remove the output besluit of Execution' })
    );
    expect(draftNow().processes.execution.outputs).toEqual([]);
    expect(screen.queryByRole('list', { name: /^Outputs of Execution/ })).not.toBeInTheDocument();
  });

  test('with nothing typed, the list holds what the package uses and what that is based on', () => {
    renderRulesets(RulesetsTab);
    const list = screen.getByRole('list', { name: 'Rulesets to choose from' });
    expect(within(list).getByText('In this package')).toBeInTheDocument();
    expect(within(list).getByText('CVDR750157_1')).toBeInTheDocument();
    // typed, only what matches in the package or the repository: a ruleset elsewhere is
    // looked up by its id
    fireEvent.change(screen.getByLabelText('Ruleset'), { target: { value: 'correctie' } });
    expect(screen.queryByRole('list', { name: 'Rulesets to choose from' })).not.toBeInTheDocument();
  });
});

describe('ChannelsTab', () => {
  test('the example is ready for the PRA', () => {
    renderTab(ChannelsTab);
    expect(screen.getByText('Ready.')).toBeInTheDocument();
  });

  test('without a PRA channel there is no readiness block', () => {
    renderTab(ChannelsTab, (d) => {
      d.processes.execution.channels = d.processes.execution.channels.filter(
        (c) => c.type !== 'pra'
      );
    });
    expect(screen.queryByText('PRA readiness')).not.toBeInTheDocument();
  });

  test('a channel is edited field by field, and removed', () => {
    renderTab(ChannelsTab);
    fireEvent.change(screen.getByLabelText(/^URL/), { target: { value: 'https://loket.example' } });
    fireEvent.change(screen.getAllByLabelText('Identifier')[0], {
      target: { value: 'Web Loket' },
    });
    fireEvent.click(screen.getAllByLabelText('Run by the organisation itself')[0]);
    fireEvent.change(screen.getByLabelText('Opening hours'), { target: { value: 'altijd' } });
    const web = draftNow().processes.execution.channels[0];
    expect(web).toMatchObject({
      id: 'web-loket',
      url: 'https://loket.example',
      ownedByOrganisation: false,
    });
    expect(draftNow().processes.support.channels[0].openingHours).toBe('altijd');

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    expect(draftNow().processes.execution.channels.map((c) => c.id)).toEqual(['pra']);
  });

  test('an API channel has a base URL and an access type', () => {
    renderTab(ChannelsTab);
    fireEvent.change(screen.getAllByLabelText('Type (Europass channel types)')[0], {
      target: { value: 'api' },
    });
    fireEvent.change(screen.getByLabelText('Base URL'), {
      target: { value: 'https://api.example.org' },
    });
    expect(screen.getByLabelText('Access')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Access'), { target: { value: 'iam' } });
    expect(draftNow().processes.execution.channels[0]).toMatchObject({
      type: 'api',
      url: 'https://api.example.org',
      accessType: 'iam',
    });
    fireEvent.change(screen.getByLabelText('Access'), { target: { value: '' } });
    expect(draftNow().processes.execution.channels[0].accessType).toBeUndefined();
  });

  test('a PA channel: its address, where it comes from, and its readiness', () => {
    renderTab(ChannelsTab, (d) => {
      d.processes.execution.channels.push({ id: 'pa', type: 'pa', description: '' });
    });
    expect(
      screen.getByText(/No channel publisher module is configured to generate a PA/)
    ).toBeInTheDocument();
    const block = screen.getByRole('region', { name: 'PA readiness' });
    expect(
      within(block).getByText('pa has no address: give the address of the PA.')
    ).toBeInTheDocument();
    expect(within(block).queryByText('Ready.')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Address of the PA'), {
      target: { value: 'https://pa.example.org' },
    });
    expect(within(block).queryByText(/has no address/)).not.toBeInTheDocument();
    // the PRA's block is there beside it, and ready
    expect(
      within(screen.getByRole('region', { name: 'PRA readiness' })).getByText('Ready.')
    ).toBeInTheDocument();
  });

  test('without an organisation a channel has no IRI yet', () => {
    renderTab(ChannelsTab, (d) => (d.organisation = null));
    expect(screen.queryByText(/kanaal\/web/)).not.toBeInTheDocument();
  });
});

describe('RulesetsTab: what the Insight tab showed', () => {
  const showAll = () => fireEvent.click(screen.getByLabelText('Show overview of all rulesets'));
  const groupBy = (value) =>
    fireEvent.change(screen.getByLabelText('Group by'), { target: { value } });
  const block = (title) => screen.getByRole('group', { name: new RegExp(`^${title} \\(`) });

  test('the example’s only conflict: two fixed values with no source', () => {
    renderTab(RulesetsTab);
    showAll();
    groupBy('conflicts');
    expect(screen.getByRole('list', { name: 'Conflicts' })).toHaveTextContent(
      /^2 fixed values of Beslismodel subsidie thuisbatterij have no source: no concept or legal source gives them\.$/
    );
  });

  test('a binding gives inputs their source, and its fixed numbers count as fixed values', () => {
    const DMN = 'DMN1.3_PLACEHOLDER_2026-03-01_1';
    renderTab(RulesetsTab, (d) => {
      // the example's inputs, as if the API gave them no concept
      d.registry[DMN] = {
        ...d.registry[DMN],
        parameters: d.registry[DMN].parameters.map((p) =>
          p.role === 'input' ? { ...p, concept: null } : p
        ),
      };
      authorRuleset(d, {
        method: 'praBinding',
        basedOn: DMN,
        content: JSON.stringify({
          inputs: {
            heeftZonnepanelen: { field: 'woning.zonnepanelen' },
            aanschafprijs: { constant: 1 },
          },
        }),
      });
    });
    showAll();
    groupBy('conflicts');
    expect(screen.getByRole('list', { name: 'Conflicts' })).toHaveTextContent(
      /^1 input of Beslismodel subsidie thuisbatterij has no source: no concept or binding says what it means; 3 fixed values have no source: no concept or legal source gives them\.$/
    );
    groupBy('parameters');
    const table = screen.getByRole('table', {
      name: 'Parameters of Beslismodel subsidie thuisbatterij',
    });
    expect(within(table).getByText('woning.zonnepanelen')).toBeInTheDocument();
    expect(within(table).getByText(/^\(via BIND_/)).toBeInTheDocument();
    expect(within(table).getByText('fixed: 1')).toBeInTheDocument();
    // only the input nothing fills is marked; the output needs no source
    expect(within(table).getAllByText('no source')).toHaveLength(3);
  });

  test('without parameters there are no conflicts', () => {
    renderTab(RulesetsTab, (d) => (d.rulesets = d.rulesets.filter((a) => a.id === 'CVDR750157_1')));
    showAll();
    groupBy('conflicts');
    expect(screen.getByText('None found.')).toBeInTheDocument();
    groupBy('parameters');
    expect(screen.getByText('None: no ruleset here names parameters.')).toBeInTheDocument();
    groupBy('concepts');
    expect(
      screen.getByText('None published yet: no semantic ruleset here gives concepts.')
    ).toBeInTheDocument();
    groupBy('bindings');
    expect(screen.getByText('None attached here.')).toBeInTheDocument();
  });

  test('rules show the rule they are based on, and the rules that use them', () => {
    renderTab(RulesetsTab);
    showAll();
    expect(
      screen.getAllByText(
        (_, el) =>
          el.textContent ===
          'based on Artikel 10. in Nadere regels Subsidie Thuisbatterij Provincie Flevoland'
      )
    ).not.toHaveLength(0);
    expect(
      screen.getAllByText(
        (_, el) =>
          el.textContent === 'used by recht-op-subsidie in Beslismodel subsidie thuisbatterij'
      )
    ).not.toHaveLength(0);
    expect(screen.queryByText('no source given')).not.toBeInTheDocument();
  });

  test('a rule that does not say what it is based on is marked; a variant has its rules implicitly', () => {
    renderTab(RulesetsTab, (d) => {
      attach(d, ISDE);
      reuseIsde(d);
    });
    showAll();
    expect(screen.getByText('no source given')).toBeInTheDocument();
    expect(
      screen.getByText(/All the rules of Beslismodel investeringssubsidie/)
    ).toBeInTheDocument();
  });

  describe('with a decision model the CPRMV API describes', () => {
    let live;
    beforeAll(async () => {
      // the real client, which setupTests.js replaces
      const cprmv = await vi.importActual('../cprmv');
      live = cprmv.rulesetFromAnswer(answers.dmn, cprmv.describeMethod(answers.methods, 'dmn13'));
    });
    const withLive = (d) => {
      d.registry[live.id] = live;
      attach(d, live.id);
    };

    test('its parameters: names where the tree gives them, ids where it does not', () => {
      renderTab(RulesetsTab, withLive);
      showAll();
      const row = (name) => screen.getByRole('row', { name: new RegExp(`^${name} `) });
      expect(row('aanvragerFailliet')).toHaveTextContent(
        /^aanvragerFailliet\s*inputnot givenno sourceRechtOpSubsidieThuisbatterij/
      );
      expect(row('Output_RechtOpSubsidie')).toHaveTextContent(/id: name not given\s*output/);
      expect(row('Output_Constanten_SubsidieMinimum')).toHaveTextContent('fixed value');
      groupBy('conflicts');
      expect(screen.getByRole('list', { name: 'Conflicts' })).toHaveTextContent(
        `5 inputs of ${live.title} have no source: no concept or binding says what they mean; 4 fixed values have no source`
      );
    });

    test('its rules: decisions without a source are marked, the parts nested', async () => {
      renderTab(RulesetsTab, withLive);
      showAll();
      const rules = block(live.title);
      expect(within(rules).getByText('CPRMV API')).toBeInTheDocument();
      expect(within(rules).getAllByText('no source given')).toHaveLength(2);
      expect(
        within(rules).getByText('DecisionTable_RechtOpSubsidieThuisbatterij')
      ).toBeInTheDocument();
      // the engine is the one the CPRMV API's methods name: it comes once they are loaded
      expect(
        await within(rules).findByRole('link', { name: /Change it in Operaton/ })
      ).toHaveAttribute('href', 'https://operaton.open-regels.nl/operaton/app/cockpit/');
    });

    test('without the API’s methods a decision model has no change link', async () => {
      loadMethods.mockRejectedValue(new Error('offline'));
      renderTab(RulesetsTab, withLive);
      showAll();
      const rules = block(live.title);
      await waitFor(() => expect(loadMethods).toHaveBeenCalled());
      expect(within(rules).queryByRole('link', { name: /Change it in Operaton/ })).toBeNull();
      loadMethods.mockReset();
      loadMethods.mockImplementation(
        async () => (await import('../fixtures/cprmv-answers.json')).default.publicationMethods
      );
    });
  });

  test('a ruleset attached to two processes has one block, and one parameter table naming both', () => {
    renderTab(RulesetsTab);
    showAll();
    expect(
      screen.getAllByRole('group', { name: /^Beslismodel subsidie thuisbatterij \(/ })
    ).toHaveLength(1);
    groupBy('parameters');
    expect(screen.getAllByRole('table', { name: /^Parameters of / })).toHaveLength(1);
    expect(
      screen.getByRole('heading', { name: /^Beslismodel subsidie thuisbatterij/ })
    ).toHaveTextContent('Contract management, Execution');
  });

  test('a legal source links to its publication; a fixture to nothing', () => {
    renderTab(RulesetsTab);
    showAll();
    const regulation = block('Nadere regels Subsidie Thuisbatterij Provincie Flevoland');
    expect(
      within(regulation).getByRole('link', { name: /Change it in its publication/ })
    ).toHaveAttribute('href', 'https://lokaleregelgeving.overheid.nl/CVDR750157/1');
    const model = block('Beslismodel subsidie thuisbatterij');
    expect(within(model).getByText('fixture')).toBeInTheDocument();
    expect(within(model).queryByRole('link')).not.toBeInTheDocument();
  });

  test('a binding ruleset is listed', () => {
    renderTab(RulesetsTab, (d) => {
      d.registry.BIND_1 = {
        ...rulesetById('CVDR750157_2'),
        id: 'BIND_1',
        title: 'Koppeling begrippen',
        echelon: 'Ontologic',
        rules: [],
      };
      attach(d, 'BIND_1');
    });
    showAll();
    expect(within(block('Koppeling begrippen')).getByText(/A binding:/)).toBeInTheDocument();
    groupBy('bindings');
    expect(screen.getByRole('list', { name: 'Bindings' })).toHaveTextContent('Koppeling begrippen');
    expect(screen.getByRole('link', { name: 'Linked Data Explorer' })).toHaveAttribute(
      'href',
      'https://linkeddata.open-regels.nl/'
    );
  });

  test('a concept named by two parameters without a binding is a conflict', () => {
    renderTab(RulesetsTab, reuseIsde);
    showAll();
    groupBy('conflicts');
    expect(screen.getByRole('list', { name: 'Conflicts' })).toHaveTextContent(
      'Concept aanschafprijs appears as aanschafprijs and aanschafkosten'
    );
    groupBy('concepts');
    expect(screen.getByText('aanschafprijs')).toBeInTheDocument();
  });
});

describe('RulesetsTab: Coverage selects what is shown', () => {
  const selected = () =>
    screen.queryAllByRole('group', { name: / \(/ }).map((g) => g.getAttribute('aria-label'));
  const pressed = (name) => screen.getByRole('button', { name, pressed: true });

  test('nothing is shown until something is selected', () => {
    renderTab(RulesetsTab);
    expect(screen.getByText(/^Nothing selected\./)).toBeInTheDocument();
    expect(
      screen.getByText('Click an echelon, a process or a ruleset to see its details.')
    ).toBeInTheDocument();
    expect(selected()).toEqual([]);
    expect(screen.getByLabelText('Show overview of all rulesets')).not.toBeChecked();
  });

  test('an echelon, a process, both, and again to clear', () => {
    renderTab(RulesetsTab);
    fireEvent.click(screen.getByRole('button', { name: /^Logic/ }));
    expect(screen.getByRole('heading', { name: 'Showing the logic echelon' })).toBeInTheDocument();
    expect(selected()).toEqual([
      'Beslismodel subsidie thuisbatterij (DMN1.3_PLACEHOLDER_2026-03-01_1)',
    ]);
    fireEvent.click(screen.getByRole('button', { name: /^Natural/ }));
    expect(selected()).toEqual([
      'Nadere regels Subsidie Thuisbatterij Provincie Flevoland (CVDR750157_1)',
    ]);
    // with a process: what sits in both
    fireEvent.click(screen.getByRole('button', { name: /^Execution/ }));
    expect(
      screen.getByRole('heading', { name: 'Showing the natural echelon in execution' })
    ).toBeInTheDocument();
    expect(selected()).toEqual([]);
    expect(screen.getByText('No rulesets attached here.')).toBeInTheDocument();
    fireEvent.click(pressed(/^Natural/));
    expect(selected()).toHaveLength(3);
    fireEvent.click(pressed(/^Execution/));
    expect(screen.getByText(/^Nothing selected\./)).toBeInTheDocument();
  });

  test('a ruleset badge shows that ruleset, opened, and again to clear', () => {
    renderTab(RulesetsTab);
    const badge = screen.getAllByRole('button', { name: /^CVDR750157_1/ })[0];
    fireEvent.click(badge);
    const block = screen.getByRole('group', { name: /CVDR750157_1/ });
    expect(block).toHaveAttribute('open');
    expect(
      screen.getByRole('heading', {
        name: 'Showing Nadere regels Subsidie Thuisbatterij Provincie Flevoland',
      })
    ).toBeInTheDocument();
    fireEvent.click(pressed(/^CVDR750157_1/));
    expect(screen.getByText(/^Nothing selected\./)).toBeInTheDocument();
  });

  test('a process shows the outputs of it that conform to no ruleset', () => {
    renderTab(RulesetsTab, (d) =>
      d.processes.support.outputs.push({ id: 'antwoord', title: '', conformsTo: null })
    );
    fireEvent.click(
      within(screen.getByRole('columnheader', { name: /Support/ })).getByRole('button')
    );
    expect(
      screen.getByRole('list', { name: 'Outputs of Support that conform to no ruleset' })
    ).toBeInTheDocument();
  });

  test('what needs attention is marked on the badge and its headers', () => {
    renderTab(RulesetsTab);
    // the decision model's parameters have no source: a conflict
    expect(
      screen.getAllByRole('button', {
        name: /^DMN1.3_PLACEHOLDER.*a conflict$/,
      })
    ).toHaveLength(2);
    expect(screen.getByRole('button', { name: /^Logic!: see its rulesets/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Natural$/ })).toBeInTheDocument();
  });

  test('a badge names the ruleset by its id, and its kind on hover', () => {
    renderTab(RulesetsTab);
    expect(screen.getAllByRole('button', { name: /^CVDR750157_1$/ })[0]).toHaveAttribute(
      'title',
      'Legal source (nl)'
    );
  });

  test('ids named by an Operaton deployment are shortened, keeping each UUID’s ends', () => {
    expect(
      shortId(
        'DMN1.3_4edd50ee-f951-11f1-938d-9ede454954c0R4edd50f3-f951-11f1-938d-9ede454954c0_2026-12-28_1'
      )
    ).toBe('DMN1.3_4edd…54c0R4edd…54c0_2026-12-28_1');
    expect(shortId('CVDR750157_1')).toBe('CVDR750157_1');
  });
});

describe('RulesetsTab: a ruleset the package holds', () => {
  let id;
  const held = (d) => {
    id = authorRuleset(d, {
      method: 'praQa',
      language: 'nl',
      basedOn: null,
      content: '{"questions":[{"id":"a","answer":"Ja."}]}',
    });
  };
  const choose = (name, text) =>
    fireEvent.change(screen.getByLabelText(`Replace the file of ${id}`), {
      target: { files: [new File([text], name)] },
    });

  test('says so, and its file can be replaced', async () => {
    renderRulesets(RulesetsTab, held);
    const block = screen.getByRole('group', { name: new RegExp(id) });
    expect(within(block).getAllByText('in this package').length).toBeGreaterThan(0);
    choose('qa.json', '{"questions":[{"id":"b","answer":"Nee."}]}');
    await waitFor(() => expect(draftNow().registry[id].rules).toEqual([{ id: 'b', text: 'Nee.' }]));
  });

  test('a file that is not JSON is refused, and nothing changes', async () => {
    renderRulesets(RulesetsTab, held);
    choose('qa.json', 'nope');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /The file cannot be used: it is not JSON/
    );
    expect(draftNow().registry[id].rules).toEqual([{ id: 'a', text: 'Ja.' }]);
    fireEvent.change(screen.getByLabelText(`Replace the file of ${id}`), { target: { files: [] } });
  });
});
