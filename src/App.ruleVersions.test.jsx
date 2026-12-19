import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import App from './App';
import { setAuthState } from './testing/authState';
import { validateForm } from './utils';
import {
  DamagedVersionListError,
  fetchRuleVersions,
  splitRuleVersions,
} from './utils/ruleVersions';
import { publishToTriplyDB } from './utils/triplydbHelper';
import { generateTTL } from './utils/ttlGenerator';

vi.mock('./utils/triplydbHelper', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPublishTarget: vi.fn().mockResolvedValue({ baseUrl: 'https://t.example', account: 'acme' }),
  fetchReadTarget: vi.fn().mockResolvedValue(null),
  publishToTriplyDB: vi.fn(),
  saveTriplyDBConfig: vi.fn(),
}));
vi.mock('./utils', async (importOriginal) => ({
  ...(await importOriginal()),
  validateForm: vi.fn(),
}));
vi.mock('./utils/ruleVersions', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchRuleVersions: vi.fn(),
}));

/**
 * Publishing a version of the rules. A publish replaces the whole graph, so the
 * list that is already in the dataset has to be read first: what is not sent
 * along is gone. These tests import a real file and look at what is sent.
 */

const SERVICE = 'https://regels.overheid.nl/services/svc';
const first = {
  number: '2026.1',
  deploymentId: 'dep-1',
  decisionKey: 'prognose',
  issued: '2027-01-02',
  notes: 'Eerste versie.',
  example: true,
  previous: null,
};
const second = {
  ...first,
  number: '2026.2',
  deploymentId: 'dep-2',
  issued: '2027-01-03',
  notes: 'Tweede versie.',
  example: false,
  previous: '2026.1',
};
const EMPTY_LIST = { current: null, versions: [] };

const fileWith = (ruleVersionList) =>
  generateTTL({
    service: { identifier: 'svc', name: 'Dienst', description: 'Een dienst.', language: 'nl' },
    organization: { identifier: '', name: '' },
    legalResource: { bwbId: '' },
    temporalRules: [],
    parameters: [],
    cprmvRules: [],
    concepts: [],
    cost: { identifier: '' },
    output: { identifier: '' },
    dmnData: {
      isImported: true,
      importedDmnBlocks: `<${SERVICE}/dmn> a cprmv:DecisionModel ;\n    dct:identifier "prognose" .`,
    },
    ruleVersionList,
  });

const importFile = async (ttl) => {
  render(<App />);
  const input = screen.getByLabelText('Import TTL File');
  fireEvent.change(input, { target: { files: [new File([ttl], 'svc.ttl')] } });
  await screen.findByText(/TTL imported successfully/);
};
const publish = async () => {
  fireEvent.click(screen.getByRole('button', { name: /^Publish$/ }));
  fireEvent.click(await screen.findByRole('button', { name: /Publish to TriplyDB/ }));
};
const sentTtl = async () => {
  await waitFor(() => expect(publishToTriplyDB).toHaveBeenCalledTimes(1));
  return publishToTriplyDB.mock.calls[0][0].ttl;
};

beforeEach(() => {
  vi.clearAllMocks();
  setAuthState({ ready: true, signedIn: true, isAuthor: true });
  validateForm.mockReturnValue({ isValid: true, errors: [] });
  fetchRuleVersions.mockResolvedValue(EMPTY_LIST);
  publishToTriplyDB.mockResolvedValue({ url: 'x', graph: 'g', serviceUpdated: true, logos: [] });
});

describe('publishing a version of the rules', () => {
  test('asks the chosen dataset for the versions of this service', async () => {
    await importFile(fileWith({ current: '2026.1', versions: [first] }));
    await publish();
    await sentTtl();

    expect(fetchRuleVersions).toHaveBeenCalledWith(
      { baseUrl: 'https://t.example', account: 'acme', dataset: 'DMN-discovery' },
      SERVICE
    );
  });

  test('sends the published versions along, also when the file did not have them', async () => {
    fetchRuleVersions.mockResolvedValue({ current: '2026.1', versions: [first] });
    await importFile(fileWith({ current: '2026.2', versions: [{ ...second, previous: null }] }));
    await publish();

    const { list } = splitRuleVersions(await sentTtl());
    expect(list.current).toBe('2026.2');
    expect(list.versions.map((v) => v.number)).toEqual(['2026.2', '2026.1']);
    expect(list.versions[0].previous).toBe('2026.1');
    expect(list.versions[1]).toEqual(first);
  });

  test('keeps the published list, so that publishing again elsewhere has it too', async () => {
    fetchRuleVersions.mockResolvedValue({ current: '2026.1', versions: [first] });
    await importFile(fileWith({ current: '2026.2', versions: [second] }));
    await publish();
    await sentTtl();
    await screen.findAllByText(/Published successfully/);

    fireEvent.click(screen.getByRole('button', { name: /^DMN/ }));
    expect(await screen.findByText(/2026\.1, published on 2027-01-02/)).toBeInTheDocument();
  });

  test.each([
    [
      'another deployment under a published number',
      { current: '2026.1', versions: [{ ...first, deploymentId: 'dep-9' }] },
      { current: '2026.1', versions: [first] },
      /already published with another deployment/,
    ],
    [
      'a file without a version, for a service that has versions',
      { current: '2026.1', versions: [first] },
      undefined,
      /the DMN has no version number\. Publishing would remove the list/,
    ],
  ])('stops for %s', async (_, published, inFile, message) => {
    fetchRuleVersions.mockResolvedValue(published);
    await importFile(fileWith(inFile));
    await publish();

    expect(await screen.findAllByText(message)).not.toHaveLength(0);
    expect(publishToTriplyDB).not.toHaveBeenCalled();
  });

  test('stops for a version in the 0.3.2 export, which has no place for it', async () => {
    await importFile(fileWith({ current: '2026.1', versions: [first] }));
    fireEvent.change(screen.getByLabelText('CPRMV'), { target: { value: '0.3.2' } });
    await publish();

    expect(
      await screen.findAllByText(/Versions can only be published with CPRMV 0\.4\.1/)
    ).not.toHaveLength(0);
    expect(publishToTriplyDB).not.toHaveBeenCalled();
  });

  test('stops when the list cannot be read and the file holds a version', async () => {
    fetchRuleVersions.mockRejectedValue(new Error('HTTP 502'));
    await importFile(fileWith({ current: '2026.1', versions: [first] }));
    await publish();

    expect(
      await screen.findAllByText(/could not be read, so nothing was published/)
    ).not.toHaveLength(0);
    expect(publishToTriplyDB).not.toHaveBeenCalled();
  });

  test('stops for a damaged list, also when the file has no version', async () => {
    fetchRuleVersions.mockRejectedValue(new DamagedVersionListError());
    await importFile(fileWith());
    await publish();

    expect(await screen.findAllByText(/holds a damaged version list/)).not.toHaveLength(0);
    expect(publishToTriplyDB).not.toHaveBeenCalled();
  });

  test('publishes a service without versions when the list cannot be read, with a warning', async () => {
    fetchRuleVersions.mockRejectedValue(new Error('HTTP 502'));
    await importFile(fileWith());
    await publish();

    expect(await sentTtl()).not.toContain('/versions/');
    expect(await screen.findAllByText(/published versions could not be read/)).not.toHaveLength(0);
  });

  test('sends a service without versions exactly as it was', async () => {
    await importFile(fileWith());
    await publish();

    expect(await sentTtl()).not.toContain('adms:');
  });
});
