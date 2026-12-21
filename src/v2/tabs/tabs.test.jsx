import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';

import { organisationByIri } from '../fixtures/registry';
import { attachRuleset, exampleDraft } from '../model';
import { describeOrganisation, searchOrganisations } from '../organisations';
import { BUILT_IN_TOP, loadTopList } from '../themes';
import ChannelsTab from './ChannelsTab';
import InsightTab from './InsightTab';
import RulesetsTab from './RulesetsTab';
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

const draftNow = () => JSON.parse(screen.getByLabelText('draft').textContent);
const renderTab = (Tab, mutate = () => {}) => {
  const initial = exampleDraft();
  mutate(initial);
  return render(<Harness Tab={Tab} initial={initial} />);
};
const attach = (draft, id, process = 'execution', role = 'follows') =>
  draft.rulesets.push({ id, process, role });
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

describe('RulesetsTab', () => {
  test('marks a dependency that is not attached, a draft, and a ruleset attached directly', () => {
    renderTab(RulesetsTab, (d) => {
      d.rulesets = d.rulesets.filter((r) => !r.id.startsWith('CVDR_'));
      attach(d, 'QA_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1', 'contractManagement', 'produces');
      attach(d, ISDE);
    });
    expect(screen.getAllByText('not attached').length).toBeGreaterThan(0);
    expect(screen.getByText('draft')).toBeInTheDocument();
    expect(screen.getByText('another service: needs a local variant')).toBeInTheDocument();
  });

  test('a local variant says what it reuses, and its original is referenced', () => {
    renderTab(RulesetsTab, reuseIsde);
    expect(screen.getAllByText('local variant')).toHaveLength(2);
    expect(
      screen.getAllByText(/by A national organisation \(fictional\)\. Same method/)
    ).toHaveLength(2);
    expect(screen.getAllByText('another service: referenced').length).toBeGreaterThan(0);
  });

  test('another organisation reusing the province’s model names the province', () => {
    renderTab(RulesetsTab, (d) => {
      d.organisation = organisationByIri('https://identifier.overheid.nl/tooi/id/gemeente/gm0344');
      d.rulesets = [];
      attachRuleset(d, 'DMN1.3_PLACEHOLDER_2026-03-01_1', 'execution', 'follows');
    });
    expect(screen.getAllByText(/by Provincie Flevoland\./)).toHaveLength(2);
  });

  test('attaching a ruleset of another service creates a local variant', () => {
    renderTab(RulesetsTab);
    fireEvent.change(screen.getByLabelText('Ruleset'), { target: { value: 'ISDE' } });
    fireEvent.click(screen.getByRole('button', { name: /Beslismodel investeringssubsidie/ }));
    expect(screen.getByRole('note')).toHaveTextContent('Execution follows it.');
    fireEvent.click(screen.getByLabelText('Contract management'));
    expect(screen.getByRole('note')).not.toHaveTextContent('follows it.');
    expect(screen.queryByLabelText(/produces it/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Execution'));
    fireEvent.click(screen.getByRole('button', { name: 'Attach as a local variant' }));
    expect(draftNow().variants).toEqual([
      { id: VARIANT, lineage: 'DMN1.3_ISDE_PLACEHOLDER_pv24', basedOn: ISDE },
    ]);

    // the original now counts as attached, through its variant
    fireEvent.click(
      screen.getByRole('button', {
        name: /Beslismodel investeringssubsidie duurzame energie \(andere/,
      })
    );
    expect(screen.getByText('Already attached to this process.')).toBeInTheDocument();
  });

  test('removing what contract management produces of a variant removes it everywhere', () => {
    renderTab(RulesetsTab, reuseIsde);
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
    renderTab(RulesetsTab, (d) => (d.organisation = null));
    fireEvent.click(screen.getByRole('button', { name: /Subsidieregeling thuisbatterij/ }));
    expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  test('contract management can produce or follow; execution always follows', () => {
    renderTab(RulesetsTab, (d) => (d.rulesets = []));
    fireEvent.change(screen.getByLabelText('Ruleset'), { target: { value: 'regeling' } });
    fireEvent.click(screen.getByRole('button', { name: /Subsidieregeling thuisbatterij/ }));
    fireEvent.click(screen.getByLabelText('Contract management'));
    fireEvent.click(screen.getByLabelText(/follows it/));
    fireEvent.click(screen.getByRole('button', { name: /Attach/ }));
    expect(draftNow().rulesets).toEqual([
      { id: 'CVDR_PLACEHOLDER_2026-03-01_1', process: 'contractManagement', role: 'follows' },
    ]);

    fireEvent.click(screen.getByRole('button', { name: /Subsidieregeling thuisbatterij/ }));
    fireEvent.click(screen.getByLabelText(/produces it/));
    fireEvent.click(screen.getByLabelText('Execution'));
    expect(screen.queryByLabelText(/produces it/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Attach/ }));
    expect(draftNow().rulesets[1]).toEqual({
      id: 'CVDR_PLACEHOLDER_2026-03-01_1',
      process: 'execution',
      role: 'follows',
    });
  });

  test('a ruleset is not attached twice to one process', () => {
    renderTab(RulesetsTab);
    fireEvent.click(screen.getByRole('button', { name: /Beslismodel subsidie thuisbatterij/ }));
    expect(screen.getByText('Already attached to this process.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Attach/ })).toBeDisabled();
  });

  test('outputs are added, edited and removed', () => {
    renderTab(RulesetsTab);
    fireEvent.click(screen.getByRole('button', { name: /Output/ }));
    expect(draftNow().processes.execution.outputs[1]).toEqual({
      id: 'output-2',
      title: '',
      conformsTo: 'DMN1.3_PLACEHOLDER_2026-03-01_1',
    });
    fireEvent.change(screen.getAllByLabelText('Identifier')[1], { target: { value: 'afwijzing' } });
    fireEvent.change(screen.getAllByLabelText(/Title/)[1], { target: { value: 'Afwijzing' } });
    fireEvent.change(screen.getAllByLabelText('Conforms to')[1], { target: { value: '' } });
    expect(draftNow().processes.execution.outputs[1]).toEqual({
      id: 'afwijzing',
      title: 'Afwijzing',
      conformsTo: null,
    });
    fireEvent.click(
      within(screen.getByRole('list', { name: 'Outputs' })).getAllByText('Remove')[0]
    );
    expect(draftNow().processes.execution.outputs.map((o) => o.id)).toEqual(['afwijzing']);
  });

  test('a new output conforms to nothing while execution follows nothing', () => {
    renderTab(RulesetsTab, (d) => {
      d.rulesets = [];
      d.processes.execution.outputs = [];
    });
    expect(screen.getAllByText('No rulesets attached.')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: /Output/ }));
    expect(draftNow().processes.execution.outputs[0].conformsTo).toBeNull();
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

  test('without an organisation a channel has no IRI yet', () => {
    renderTab(ChannelsTab, (d) => (d.organisation = null));
    expect(screen.queryByText(/kanaal\/web/)).not.toBeInTheDocument();
  });
});

describe('InsightTab', () => {
  test('the example has no conflicts', () => {
    renderTab(InsightTab);
    expect(screen.getByText('None found.')).toBeInTheDocument();
  });

  test('rules show the rule they are based on, and the rules that use them', () => {
    renderTab(InsightTab);
    expect(
      screen.getAllByText(
        (_, el) =>
          el.textContent === 'based on artikel-2 in Subsidieregeling thuisbatterij Flevoland'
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
    renderTab(InsightTab, (d) => {
      attach(d, ISDE);
      reuseIsde(d);
    });
    expect(screen.getByText('no source given')).toBeInTheDocument();
    expect(
      screen.getByText(/All the rules of Beslismodel investeringssubsidie/)
    ).toBeInTheDocument();
  });

  test('a concept named by two parameters without a binding is a conflict', () => {
    renderTab(InsightTab, reuseIsde);
    expect(screen.getByRole('list', { name: 'Conflicts' })).toHaveTextContent(
      'Concept aanschafprijs appears as aanschafprijs and aanschafkosten'
    );
  });
});
