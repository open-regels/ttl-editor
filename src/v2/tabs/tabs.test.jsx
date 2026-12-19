import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';

import { exampleDraft } from '../model';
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

describe('ServiceTab', () => {
  test('a chosen theme is switched off again', () => {
    renderTab(ServiceTab);
    fireEvent.click(screen.getByRole('button', { name: 'Wonen' }));
    expect(draftNow().themes).toEqual(['c_d363776f']);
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

  test('organisations are found by name or by code, and a choice stores the TOOI IRI', () => {
    renderTab(ServiceTab, (d) => (d.organisation = null));
    const search = screen.getByLabelText('Search an organisation');
    expect(screen.getByText('Choose an organisation and a short name.')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'nowhere' } });
    expect(screen.queryAllByRole('button', { name: /Gemeente|Provincie/ })).toHaveLength(0);

    fireEvent.change(search, { target: { value: 'gm0344' } });
    fireEvent.click(screen.getByRole('button', { name: /Gemeente Utrecht/ }));
    expect(draftNow().organisation).toBe('https://identifier.overheid.nl/tooi/id/gemeente/gm0344');
    expect(screen.getByText('Municipal')).toBeInTheDocument();
  });

  test('derived values say so when nothing is attached, and name a required service', () => {
    const { unmount } = renderTab(ServiceTab, (d) => (d.rulesets = []));
    expect(screen.getAllByText('none yet')).toHaveLength(2);
    unmount();

    renderTab(ServiceTab, (d) => attach(d, 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1'));
    expect(
      screen.getByText('https://identifier.overheid.nl/tooi/id/upl/PLACEHOLDER/isde/')
    ).toBeInTheDocument();
  });
});

describe('RulesetsTab', () => {
  test('marks a dependency that is not attached, a draft, and a ruleset of another organisation', () => {
    renderTab(RulesetsTab, (d) => {
      d.rulesets = d.rulesets.filter((r) => !r.id.startsWith('CVDR_'));
      attach(d, 'QA_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1', 'contractManagement', 'produces');
      attach(d, 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1');
    });
    expect(screen.getAllByText('not attached').length).toBeGreaterThan(0);
    expect(screen.getByText('draft')).toBeInTheDocument();
    expect(screen.getByText('A national organisation (fictional)')).toBeInTheDocument();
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

  test('a concept named by two parameters without a binding is a conflict', () => {
    renderTab(InsightTab, (d) => attach(d, 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1'));
    expect(screen.getByRole('list', { name: 'Conflicts' })).toHaveTextContent(
      'Concept aanschafprijs appears as aanschafprijs and aanschafkosten'
    );
  });
});
