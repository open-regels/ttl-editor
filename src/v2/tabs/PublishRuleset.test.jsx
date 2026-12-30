import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { setAuthState } from '../../testing/authState';
import { signIn } from '../../utils/auth';
import { loadMethods, lookUpRuleset } from '../cprmv';
import { exampleDraft } from '../fixtures/example';
import { rulesetById } from '../fixtures/registry';
import { checkDmn, keyedId, publishDmn, readiness, resourceOf } from '../publishers/iouOperaton';
import PublishRuleset from './PublishRuleset';
import RulesetsTab from './RulesetsTab';

// The module's network calls answer here; its pure parts (engineOf, mintId, …) stay real.
vi.mock('../publishers/iouOperaton', async (importOriginal) => ({
  ...(await importOriginal()),
  readiness: vi.fn(),
  checkDmn: vi.fn(),
  publishDmn: vi.fn(),
  resourceOf: vi.fn(),
  keyedId: vi.fn(),
}));

const ENGINE = 'https://operaton.open-regels.nl/engine-rest';
const AUTHOR = { ready: true, signedIn: true, isAuthor: true, name: 'Test Author' };
const OFFER = { enabled: true, tenantId: 'TestOnly', ttlHours: 48 };

function Harness({ initial }) {
  const [draft, setDraft] = useState(initial);
  const update = (mutate) =>
    setDraft((current) => {
      const next = structuredClone(current);
      mutate(next);
      return next;
    });
  return (
    <>
      <PublishRuleset draft={draft} update={update} />
      <output aria-label="draft">{JSON.stringify(draft)}</output>
    </>
  );
}
const draftNow = () => JSON.parse(screen.getByLabelText('draft').textContent);
const renderPanel = (mutate = () => {}) => {
  const initial = exampleDraft();
  mutate(initial);
  return render(<Harness initial={initial} />);
};
const choose = async (name) =>
  fireEvent.click(await screen.findByRole('radio', { name: new RegExp(name) }));
const dmnFile = () =>
  new File(['<definitions><decision id="subsidie"/></definitions>'], 'subsidie-thuisbatterij.dmn');
const pickFile = async () => {
  fireEvent.change(await screen.findByLabelText('DMN file'), { target: { files: [dmnFile()] } });
  await screen.findByText('subsidie-thuisbatterij.dmn');
};

beforeEach(() => {
  readiness.mockResolvedValue({ ready: true, engine: ENGINE, testDeploy: OFFER });
  checkDmn.mockResolvedValue({ valid: true, summary: { errors: 0, warnings: 0 } });
  publishDmn.mockResolvedValue({ deploymentId: 'd1', tenantId: null });
  resourceOf.mockResolvedValue('r1');
  // no key format, or no key: the deployment-based id
  keyedId.mockResolvedValue(null);
});
afterEach(() => setAuthState(AUTHOR));

const TWO_ROOTS = `<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/">
  <decision id="constanten" name="Constanten"/>
  <decision id="hoogte" name="Hoogte"><informationRequirement><requiredDecision href="#constanten"/></informationRequirement></decision>
  <decision id="recht" name="Recht"/>
</definitions>`;

describe('publishing a new ruleset', () => {
  test('an author names the model by a decision key: v1\u2019s root by default, or another', async () => {
    const id = 'DMN1.3_recht_2026-12-21_3';
    keyedId.mockResolvedValueOnce(id);
    lookUpRuleset.mockImplementationOnce(async () => ({
      ...structuredClone(rulesetById('DMN1.3_PLACEHOLDER_2026-03-01_1')),
      id,
      source: 'cprmv',
    }));
    renderPanel((d) => (d.rulesets = []));
    await choose('Operaton in the IOU');
    fireEvent.change(await screen.findByLabelText('DMN file'), {
      target: { files: [new File([TWO_ROOTS], 'model.dmn')] },
    });
    const key = await screen.findByLabelText('Name it by the decision');
    expect(key).toHaveValue('hoogte');
    expect(
      within(key)
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual([
      'Hoogte (hoogte), a root decision',
      'Recht (recht), a root decision',
      'Constanten (constanten)',
    ]);
    expect(screen.getByText('DMN1.3_hoogte_{date}_{index}')).toBeInTheDocument();
    fireEvent.change(key, { target: { value: 'recht' } });
    expect(screen.getByText('DMN1.3_recht_{date}_{index}')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByText('The check finds no errors.');
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText(/Published as/)).toHaveTextContent(`Published as ${id},`);
    expect(keyedId).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'operaton.open-regels.nl' }),
      ENGINE,
      { deploymentId: 'd1', key: 'recht' }
    );
    expect(resourceOf).not.toHaveBeenCalled();
    expect(draftNow().rulesets[0]).toEqual({ id, process: 'contractManagement', role: 'produces' });
  });

  test('offers the CPRMV API’s publication methods that a module serves', async () => {
    renderPanel();
    // four of the API's, and the three methods whose rulesets the package itself holds
    expect(await screen.findAllByRole('radio')).toHaveLength(7);
    for (const name of [
      /National legislation \(BWB\) repository-overheid-nl-bwb/,
      /Local regulation \(CVDR\) repository-overheid-nl-cvdr/,
      /Applicable rules of the Omgevingswet \(STTR\) dso/,
      /Operaton in the IOU.*operaton\.open-regels\.nl/,
      /PRA explanation pra-explanation\s*in the package/,
      /PRA Q&A model pra-qa\s*in the package/,
      /PRA decision binding pra-binding\s*in the package/,
    ])
      expect(screen.getByRole('radio', { name })).toBeInTheDocument();
    expect(screen.getByText('Choose a publication method.')).toBeInTheDocument();
  });

  test('says so when the API does not give its methods', async () => {
    loadMethods.mockRejectedValueOnce(new Error('the CPRMV API answered 503'));
    renderPanel();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The CPRMV API did not give its publication methods: the CPRMV API answered 503.'
    );
  });

  test('a method with an application of its own links to it', async () => {
    renderPanel();
    await choose('Local regulation');
    const link = screen.getByRole('link', { name: /Open lokaleregelgeving.overheid.nl/ });
    expect(link).toHaveAttribute('href', 'https://lokaleregelgeving.overheid.nl');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test('Operaton that this editor cannot publish to says why', async () => {
    readiness.mockResolvedValueOnce({ ready: false, reason: 'It could not be reached: offline.' });
    renderPanel();
    await choose('Operaton in the IOU');
    expect(await screen.findByRole('note')).toHaveTextContent(
      'Not available here: It could not be reached: offline.'
    );
  });

  test('an author uploads, checks and publishes a DMN; it is attached under its CPRMV id', async () => {
    const id = `DMN1.3_d1Rr1_${new Date().toISOString().slice(0, 10)}_1`;
    lookUpRuleset.mockResolvedValueOnce({
      ...structuredClone(rulesetById('DMN1.3_PLACEHOLDER_2026-03-01_1')),
      id,
      title: 'DMN 1.3 DMN1.3_d1Rr1',
      owner: null,
      ownerName: 'Provincie Flevoland (oid)',
      source: 'cprmv',
    });
    renderPanel((d) => (d.rulesets = []));
    await choose('Operaton in the IOU');
    expect(await screen.findByText(/Publishes to/)).toHaveTextContent(ENGINE);
    expect(screen.getByRole('link', { name: /Operaton.s own pages/ })).toHaveAttribute(
      'href',
      'https://operaton.open-regels.nl/operaton/app/cockpit/'
    );
    expect(
      screen.getByText('Signed in as Test Author, an author: Publish deploys it.')
    ).toBeInTheDocument();
    const publish = screen.getByRole('button', { name: 'Publish' });
    expect(publish).toBeDisabled();

    await pickFile();
    expect(publish).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(await screen.findByText('The check finds no errors.')).toBeInTheDocument();
    fireEvent.click(publish);

    expect(await screen.findByText(/Published as/)).toHaveTextContent(
      `Published as ${id}, and attached: contract management produces it, execution follows it.`
    );
    expect(publishDmn).toHaveBeenCalledWith(
      {
        xml: '<definitions><decision id="subsidie"/></definitions>',
        filename: 'subsidie-thuisbatterij.dmn',
      },
      { author: true }
    );
    expect(resourceOf).toHaveBeenCalledWith(ENGINE, 'd1');
    expect(draftNow().rulesets).toEqual([
      { id, process: 'contractManagement', role: 'produces' },
      { id, process: 'execution', role: 'follows' },
    ]);
    // the editor published it for this organisation: its own, under the file's name
    expect(draftNow().registry[id]).toMatchObject({
      title: 'subsidie-thuisbatterij',
      owner: 'https://identifier.overheid.nl/tooi/id/provincie/pv24',
      ownerName: 'Provincie Flevoland',
      outputOf: 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/',
    });
    expect(draftNow().variants).toEqual([]);
  });

  test('signed out, it is a test deploy, and the attached ruleset says so', async () => {
    setAuthState({ ready: true, signedIn: false, isAuthor: false });
    lookUpRuleset.mockImplementationOnce(async (id) => ({
      ...structuredClone(rulesetById('DMN1.3_PLACEHOLDER_2026-03-01_1')),
      id,
      source: 'cprmv',
    }));
    const initial = exampleDraft();
    initial.rulesets = [];
    const { container } = render(<RulesetsTabHarness initial={initial} />);
    await choose('Operaton in the IOU');
    expect(
      await screen.findByText(
        /Without it, Publish makes a test deploy to TestOnly, removed after 48 hours./
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in: Medewerker' }));
    expect(signIn).toHaveBeenCalledWith('medewerker');
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByText('The check finds no errors.');
    fireEvent.click(screen.getByRole('button', { name: 'Publish as a test deploy' }));
    await screen.findByText(/Published as/);
    expect(publishDmn).toHaveBeenCalledWith(expect.anything(), { author: false });
    fireEvent.click(screen.getByLabelText('Show overview of all rulesets'));
    expect(within(container).getAllByText('test deploy: removed after 48 hours')).toHaveLength(1);
    // Coverage marks it
    expect(
      within(container).getAllByRole('button', { name: /^DMN1\.3_d1Rr1.*a test deploy/ })
    ).toHaveLength(2);
  });

  test('signed in without the role, where no test deploy is offered, nothing is published', async () => {
    setAuthState({ ready: true, signedIn: true, isAuthor: false, name: 'Viewer' });
    readiness.mockResolvedValueOnce({ ready: true, engine: ENGINE, testDeploy: null });
    renderPanel();
    await choose('Operaton in the IOU');
    expect(
      await screen.findByText(
        'Signed in as Viewer, without the role to publish (lde-author). This environment offers no test deploy.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sign in:/ })).not.toBeInTheDocument();
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByText('The check finds no errors.');
    expect(screen.getByRole('button', { name: 'Publish as a test deploy' })).toBeDisabled();
  });

  test.each([
    [
      { valid: false, summary: { errors: 1, warnings: 0 } },
      'The check finds 1 error: fix the DMN before publishing it.',
    ],
    [
      { valid: false, summary: { errors: 2, warnings: 1 } },
      'The check finds 2 errors and 1 warning: fix the DMN before publishing it.',
    ],
    [{ valid: false }, 'The check finds 0 errors: fix the DMN before publishing it.'],
  ])('a DMN the check refuses is not published (%j)', async (result, message) => {
    checkDmn.mockResolvedValueOnce(result);
    renderPanel();
    await choose('Operaton in the IOU');
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();
  });

  test.each([
    [
      { valid: true, summary: { errors: 0, warnings: 1 } },
      'The check finds no errors (1 warning).',
    ],
    [
      { valid: true, summary: { errors: 0, warnings: 3 } },
      'The check finds no errors (3 warnings).',
    ],
    [{ valid: true }, 'The check finds no errors.'],
  ])('warnings do not stop it (%j)', async (result, message) => {
    checkDmn.mockResolvedValueOnce(result);
    renderPanel();
    await choose('Operaton in the IOU');
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  test('a check that fails, and a file chosen again, which needs a new check', async () => {
    checkDmn.mockRejectedValueOnce(new Error('the check failed (502)'));
    renderPanel();
    await choose('Operaton in the IOU');
    fireEvent.change(await screen.findByLabelText('DMN file'), { target: { files: [] } });
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'It could not be checked: the check failed (502).'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByText('The check finds no errors.');
    await pickFile();
    expect(screen.queryByText('The check finds no errors.')).not.toBeInTheDocument();
  });

  test.each([
    [
      'publishing fails',
      () => publishDmn.mockRejectedValueOnce(new Error('publishing failed (500)')),
      'It could not be published: publishing failed (500).',
    ],
    [
      'the CPRMV API cannot describe what was published',
      () => lookUpRuleset.mockRejectedValueOnce(new Error('the CPRMV API answered 502')),
      /^It is published, but the CPRMV API could not describe DMN1\.3_d1Rr1_.*: the CPRMV API answered 502\. Look it up above later\.$/,
    ],
  ])('says so when %s, and attaches nothing', async (_, arrange, message) => {
    arrange();
    renderPanel((d) => (d.rulesets = []));
    await choose('Operaton in the IOU');
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByText('The check finds no errors.');
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(draftNow().rulesets).toEqual([]);
  });

  test('without an organisation nothing is published', async () => {
    renderPanel((d) => (d.organisation = null));
    await choose('Operaton in the IOU');
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByText('The check finds no errors.');
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Publish' })).toHaveAttribute(
      'title',
      'Choose the organisation first'
    );
  });

  test('switching methods asks again whether it can be reached', async () => {
    renderPanel();
    await choose('Operaton in the IOU');
    await screen.findByText(/Publishes to/);
    await choose('Local regulation');
    await choose('Operaton in the IOU');
    await waitFor(() => expect(readiness).toHaveBeenCalledTimes(2));
  });

  test('a ruleset’s method chooses the publication method it opens with', async () => {
    render(<PublishRuleset draft={exampleDraft()} update={() => {}} method="cvdr" />);
    expect(await screen.findByRole('radio', { name: /Local regulation/ })).toBeChecked();
    expect(screen.getByRole('link', { name: /Open lokaleregelgeving/ })).toBeInTheDocument();
    // another choice still wins
    await choose('National legislation');
    expect(screen.getByRole('radio', { name: /Local regulation/ })).not.toBeChecked();
  });

  test('a method no module serves opens with nothing chosen', async () => {
    render(<PublishRuleset draft={exampleDraft()} update={() => {}} method="elifmx4" />);
    expect(await screen.findByText('Choose a publication method.')).toBeInTheDocument();
  });

  test('a method the package holds opens its panel', async () => {
    render(<PublishRuleset draft={exampleDraft()} update={() => {}} method="praQa" />);
    expect(await screen.findByRole('radio', { name: /PRA Q&A model/ })).toBeChecked();
    expect(screen.getByLabelText('Language')).toBeInTheDocument();
  });
});

/** The tool next to the whole Rulesets tab, for the badge a test deploy gets in its rows. */
function RulesetsTabHarness({ initial }) {
  const [draft, setDraft] = useState(initial);
  const update = (mutate) =>
    setDraft((current) => {
      const next = structuredClone(current);
      mutate(next);
      return next;
    });
  return (
    <>
      <PublishRuleset draft={draft} update={update} />
      <RulesetsTab draft={draft} update={update} />
    </>
  );
}

describe('a ruleset the package holds', () => {
  const QA = JSON.stringify({
    type: 'cprmv:QA',
    questions: [
      { id: 'wie', question: 'Wie kan subsidie krijgen?', answer: 'Eigenaren en huurders.' },
      { id: 'hoeveel', question: 'Hoeveel?', answer: 'Tot 2.500 euro.' },
    ],
  });
  const paste = (text) =>
    fireEvent.change(screen.getByLabelText(/Its file \(JSON\)/), { target: { value: text } });

  test('is written as its file, and produced and followed by the service', async () => {
    renderPanel();
    await choose('PRA Q&A model');
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'en' } });
    paste(QA);
    expect(screen.getByText('2 parts, each a rule of the ruleset.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add to the package' }));
    const id = 'QA_thuisbatterij-en_pv24_2026-03-01_1';
    expect(await screen.findByText(id)).toBeInTheDocument();
    const draft = draftNow();
    expect(draft.registry[id]).toMatchObject({
      method: 'praQa',
      language: 'en',
      source: 'package',
      isBasedOn: ['DMN1.3_PLACEHOLDER_2026-03-01_1'],
      rules: [
        { id: 'wie', text: 'Eigenaren en huurders.' },
        { id: 'hoeveel', text: 'Tot 2.500 euro.' },
      ],
      raw: { extension: 'json', type: 'application/json', content: QA },
    });
    expect(draft.rulesets.filter((a) => a.id === id)).toEqual([
      { id, process: 'contractManagement', role: 'produces' },
      { id, process: 'execution', role: 'follows' },
    ]);
  });

  test('a binding has no language, and a second one gets the next number', async () => {
    renderPanel();
    await choose('PRA decision binding');
    expect(screen.queryByLabelText('Language')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Based on the decision model'), {
      target: { value: '' },
    });
    const binding = JSON.stringify({ fields: [{ id: 'huurder', type: 'boolean' }] });
    paste(binding);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the package' }));
    paste(binding);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the package' }));
    const draft = draftNow();
    expect(draft.registry['BIND_thuisbatterij_pv24_2026-03-01_1']).toMatchObject({
      isBasedOn: [],
      rules: [{ id: 'huurder', text: 'boolean' }],
    });
    expect(draft.registry['BIND_thuisbatterij_pv24_2026-03-01_2']).toBeDefined();
  });

  test('a file that is not JSON cannot be added', async () => {
    renderPanel();
    await choose('PRA explanation');
    paste('{ not json');
    expect(screen.getByRole('alert')).toHaveTextContent(/The file cannot be used: it is not JSON/);
    expect(screen.getByRole('button', { name: 'Add to the package' })).toBeDisabled();
    paste('[1, 2]');
    expect(screen.getByRole('alert')).toHaveTextContent('it is not a JSON object');
    paste('{"other": true}');
    expect(
      screen.getByText('It holds no parts the editor recognises: it is kept as it is.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to the package' })).toBeEnabled();
  });

  test('a file can be chosen instead of pasted', async () => {
    renderPanel();
    await choose('PRA explanation');
    const file = new File(
      [JSON.stringify({ sections: [{ id: 'a', title: 'T', body: 'B' }] })],
      'e.json'
    );
    fireEvent.change(screen.getByLabelText('Choose its file'), { target: { files: [file] } });
    expect(await screen.findByText('1 part, each a rule of the ruleset.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Choose its file'), { target: { files: [] } });
    expect(screen.getByText('1 part, each a rule of the ruleset.')).toBeInTheDocument();
  });

  test('needs an organisation', async () => {
    renderPanel((d) => {
      d.organisation = null;
    });
    await choose('PRA explanation');
    paste('{}');
    expect(screen.getByRole('button', { name: 'Add to the package' })).toBeDisabled();
  });
});
