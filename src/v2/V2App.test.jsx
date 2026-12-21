import { fireEvent, render, screen, within } from '@testing-library/react';

import { lookUpRuleset } from './cprmv';
import { rulesetById } from './fixtures/registry';
import { exampleDraft } from './model';
import { packageFiles, zipPackage } from './package';
import { serviceDescriptionFile } from './serialize';
import V2App from './V2App';

const contents = (path = 'service-description.ttl') =>
  screen.getByLabelText(`Contents of ${path}`).textContent;
const turtle = () => contents();
const openFile = (path) =>
  fireEvent.click(
    within(screen.getByRole('list', { name: 'Package files' })).getByRole('button', {
      name: new RegExp(path.replace(/[.()]/g, '\\$&')),
    })
  );

/** Downloads a logo into the draft through the Service tab, with fetch stubbed. */
async function addLogo() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, blob: async () => new Blob(['img'], { type: 'image/png' }) }))
  );
  fireEvent.change(screen.getByLabelText(/Logo: link/), {
    target: { value: 'https://www.flevoland.nl/logo.png' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Download into the package/ }));
  await screen.findByRole('img', { name: "The organisation's logo" });
}

describe('V2App', () => {
  test('opens on the example, showing the service description of its package', () => {
    render(<V2App />);
    expect(screen.getByRole('heading', { name: 'CPSV editor' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Service' })).toHaveAttribute('aria-selected', 'true');
    expect(turtle()).toBe(serviceDescriptionFile(exampleDraft()));
  });

  test('an edit on the Service tab shows in the Turtle at once', () => {
    render(<V2App />);
    fireEvent.change(screen.getByLabelText(/Title \(English\)/), {
      target: { value: 'Home battery grant' },
    });
    expect(turtle()).toContain('"Home battery grant"@en');
    expect(turtle()).not.toContain('"Home battery subsidy"@en');
  });

  test('a theme and a keyword are added and removed as chips', () => {
    render(<V2App />);
    fireEvent.click(screen.getByRole('button', { name: 'Natuur en milieu' }));
    expect(turtle()).toContain('top:c_afa30a11');

    const keyword = screen.getByLabelText('New keyword');
    fireEvent.change(keyword, { target: { value: 'subsidie' } });
    fireEvent.keyDown(keyword, { key: 'Enter' });
    expect(turtle()).toContain('"subsidie"@nl');
    fireEvent.click(screen.getByRole('button', { name: 'Remove keyword subsidie' }));
    expect(turtle()).not.toContain('"subsidie"@nl');
  });

  test('every file of the package can be opened, and other services’ rulesets included', () => {
    render(<V2App />);
    openFile('catalog.ttl');
    expect(contents('catalog.ttl')).toContain('cprmv:ServiceCatalog');
    openFile('organisation.ttl');
    expect(contents('organisation.ttl')).toContain('a cv:PublicOrganisation');
    openFile('manifest.ttl');
    expect(contents('manifest.ttl')).toContain('dct:references');

    fireEvent.change(screen.getByLabelText('Rulesets of other services'), {
      target: { value: 'direct' },
    });
    expect(screen.getByText('other service')).toBeInTheDocument();
    openFile('external/CVDR750157_1.ttl');
    expect(contents('external/CVDR750157_1.ttl')).toContain('Artikel%2010.');
  });

  test('a downloaded logo appears in the package and in organisation.ttl', async () => {
    render(<V2App />);
    await addLogo();
    openFile('logo.png');
    expect(screen.getByRole('img', { name: 'Contents of logo.png' })).toBeInTheDocument();
    openFile('organisation.ttl');
    expect(contents('organisation.ttl')).toContain('foaf:logo <logo.png>');

    // a file that disappears from the package falls back to the first one
    openFile('logo.png');
    fireEvent.click(screen.getByRole('button', { name: 'Remove the logo' }));
    expect(turtle()).toBe(serviceDescriptionFile(exampleDraft()));
    vi.unstubAllGlobals();
  });

  test('attaching a second version of a ruleset is caught by Check, which leads to the tab', () => {
    render(<V2App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Rulesets' }));
    fireEvent.click(screen.getByRole('button', { name: /\(correctie\)/ }));
    fireEvent.click(screen.getByRole('button', { name: /Attach/ }));
    expect(turtle()).toContain('EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_2');

    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    expect(
      screen.getByText(/has two versions of EXPL_thuisbatterij-nl_PLACEHOLDER/)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Insight' }));
    expect(
      within(screen.getByRole('tabpanel')).getAllByText(/two versions of EXPL_thuisbatterij-nl/)
    ).not.toHaveLength(0);
  });

  test('the PRA readiness on the Channels tab follows the attached explanations', () => {
    render(<V2App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Rulesets' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Remove EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1 from Execution',
      })
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Channels' }));
    expect(screen.getByText(/no explanation in English/)).toBeInTheDocument();
  });

  test('a new channel gets a Europass type in the Turtle', () => {
    render(<V2App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Channels' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a channel to Support' }));
    fireEvent.change(
      screen.getByLabelText('Type (Europass channel types)', {
        selector: '#v2-channel-support-1-type',
      }),
      { target: { value: 'email' } }
    );
    expect(turtle()).toContain('ondersteuning/kanaal/kanaal-2>');
    expect(turtle()).toContain('dct:type chan:1fc1caefa8');
  });

  test('Publish shows the catalog version it would create, and does not publish', () => {
    render(<V2App />);
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    const dialog = screen.getByRole('dialog', { name: 'Publish a new catalog version' });
    expect(within(dialog).getByText('SC_pv24_2026-03-01_1')).toBeInTheDocument();
    expect(within(dialog).getByText('SC_pv24_2026-01-15_1')).toBeInTheDocument();
    // the whole version: this service changed in its place, the other one unchanged
    expect(within(dialog).getByText('changed: its new description')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Subsidie zonnepanelen op bedrijfsdaken (placeholder)')
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/cprmv:hasPart/)).toHaveTextContent(
      /thuisbatterij\/> <.*zonnepanelen-bedrijfsdaken_PLACEHOLDER\/>/
    );
    expect(
      within(dialog).getByRole('button', { name: /Publish \(not in the prototype\)/ })
    ).toBeDisabled();
  });

  test('without an organisation the Turtle asks for one, and Reset brings the example back', async () => {
    render(<V2App />);
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(
      within(screen.getByRole('complementary')).getByText(
        'Choose an organisation on the Service tab.'
      )
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search an organisation'), {
      target: { value: 'Lelystad' },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Gemeente Lelystad/ }));
    await screen.findByText('Gemeente Lelystad');
    expect(turtle()).toContain(
      '<https://identifier.overheid.nl/tooi/id/upl/gemeente/lelystad/thuisbatterij/>'
    );

    fireEvent.click(screen.getByRole('button', { name: /Reset the example/ }));
    expect(turtle()).toBe(serviceDescriptionFile(exampleDraft()));
  });

  test('every tab renders', () => {
    render(<V2App />);
    for (const name of ['Rulesets', 'Channels', 'Insight', 'Service']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(screen.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Insight' }));
    expect(screen.getByRole('heading', { name: 'Parameters' })).toBeInTheDocument();
  });
});

describe('V2App, around the tabs', () => {
  afterEach(() => vi.restoreAllMocks());

  test('About opens and closes', () => {
    render(<V2App />);
    fireEvent.click(screen.getByRole('button', { name: /About/ }));
    expect(screen.getByRole('dialog', { name: 'About this prototype' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close the dialog' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('Check says when there are no findings, leads to a tab, and closes', async () => {
    render(<V2App />);
    await addLogo();
    vi.unstubAllGlobals();
    fireEvent.click(screen.getByRole('tab', { name: 'Channels' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[1]);
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    expect(screen.getByText('No findings.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Service' }));
    fireEvent.change(screen.getByLabelText(/Title \(Dutch\)/), { target: { value: '' } });
    expect(screen.getByText(/Untitled service/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Rulesets' }));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Service' }));
    expect(screen.getByRole('tab', { name: 'Service' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Close the check results' }));
    expect(screen.queryByText('Check', { selector: 'h2' })).not.toBeInTheDocument();
  });

  test('Publish counts the errors to fix, and a first version replaces nothing', async () => {
    render(<V2App />);
    fireEvent.change(screen.getByLabelText('Identifier'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    expect(screen.getByText('1 error to fix first: run Check.')).toBeInTheDocument();
    expect(screen.getByText(/to the Linked Data Explorer/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));

    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByRole('button', { name: /Publish…/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Search an organisation'), {
      target: { value: 'Lelystad' },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Gemeente Lelystad/ }));
    await screen.findByText('Gemeente Lelystad');
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    const dialog = screen.getByRole('dialog');
    // the identifier, and the province's regulation, which Lelystad cannot follow directly
    expect(within(dialog).getByText('2 errors to fix first: run Check.')).toBeInTheDocument();
    expect(within(dialog).getByText('nothing: the first version')).toBeInTheDocument();
  });

  test('Check also validates the package with SHACL', async () => {
    render(<V2App />);
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    const shacl = screen.getByRole('region', { name: 'SHACL validation' });
    expect(await within(shacl).findAllByText('conforms', {}, { timeout: 5000 })).toHaveLength(3);
    expect(within(shacl).getByText(/known, expected while CPRMV decides/)).toBeInTheDocument();
    expect(within(shacl).getByText(/The package conforms/)).toBeInTheDocument();
  });

  test('Open reads a downloaded package back into the editor', async () => {
    const draft = exampleDraft();
    draft.title.nl = 'Subsidie thuisbatterij, heropend';
    const file = new File([zipPackage(packageFiles(draft))], 'service-model.zip');
    render(<V2App />);
    fireEvent.change(screen.getByLabelText(/Open a package/), { target: { files: [file] } });
    expect(await screen.findByDisplayValue('Subsidie thuisbatterij, heropend')).toBeInTheDocument();
    expect(turtle()).toBe(serviceDescriptionFile(draft));
  });

  describe('Open asks the CPRMV API for the rulesets a package refers to', () => {
    // A ruleset the fixtures do not hold, as the CPRMV API would describe it.
    const live = {
      ...rulesetById('CVDR750157_2'),
      id: 'CVDR999_1',
      lineage: 'CVDR999',
      title: 'Een andere regeling',
    };
    const withLive = () => {
      const draft = exampleDraft();
      draft.registry = { [live.id]: live };
      draft.rulesets.push({ id: live.id, process: 'execution', role: 'follows' });
      return new File([zipPackage(packageFiles(draft))], 'service-model.zip');
    };

    test('and opens the package with what the API says', async () => {
      lookUpRuleset.mockResolvedValueOnce(structuredClone(live));
      render(<V2App />);
      fireEvent.change(screen.getByLabelText(/Open a package/), {
        target: { files: [withLive()] },
      });
      fireEvent.click(await screen.findByRole('tab', { name: 'Rulesets' }));
      expect(await screen.findByText('Een andere regeling')).toBeInTheDocument();
      expect(lookUpRuleset).toHaveBeenCalledWith('CVDR999_1', expect.anything());
    });

    test('and does not open it when the API cannot describe one', async () => {
      render(<V2App />);
      fireEvent.change(screen.getByLabelText(/Open a package/), {
        target: { files: [withLive()] },
      });
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'service-model.zip could not be opened: the CPRMV API did not describe CVDR999_1 (the CPRMV API does not know CVDR999_1).'
      );
    });
  });

  test('Open says why a file cannot be opened', async () => {
    render(<V2App />);
    const file = new File(['not a zip'], 'notes.zip');
    fireEvent.change(screen.getByLabelText(/Open a package/), { target: { files: [file] } });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'notes.zip could not be opened: This is not a zip file.'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close the message' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('Download saves the package as service-model.zip', () => {
    URL.createObjectURL = vi.fn(() => 'blob:zip');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<V2App />);
    fireEvent.click(screen.getByRole('button', { name: /Download service-model\.zip/ }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(click.mock.contexts[0].download).toBe('service-model.zip');
    expect(URL.createObjectURL.mock.calls[0][0].type).toBe('application/zip');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:zip');
  });
});
