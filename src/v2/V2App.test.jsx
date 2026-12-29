import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { lookUpPackageRuleset, lookUpRuleset, rawFiles } from './cprmv';
import { exampleDraft } from './fixtures/example';
import { fakeGithub } from './fixtures/fakeGithub';
import { fixtureCprmv, rulesetById } from './fixtures/registry';
import { attachRuleset } from './model';
import { packageFiles, zipPackage } from './package';
import { serviceDescriptionFile, wholeCatalogFile } from './serialize';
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
    render(<V2App initialDraft={exampleDraft} />);
    expect(screen.getByRole('heading', { name: 'CPSV editor' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Service' })).toHaveAttribute('aria-selected', 'true');
    expect(turtle()).toBe(serviceDescriptionFile(exampleDraft()));
  });

  test('an edit on the Service tab shows in the Turtle at once', () => {
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.change(screen.getByLabelText(/Title \(English\)/), {
      target: { value: 'Home battery grant' },
    });
    expect(turtle()).toContain('"Home battery grant"@en');
    expect(turtle()).not.toContain('"Home battery subsidy"@en');
  });

  test('a theme and a keyword are added and removed as chips', () => {
    render(<V2App initialDraft={exampleDraft} />);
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
    render(<V2App initialDraft={exampleDraft} />);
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
    render(<V2App initialDraft={exampleDraft} />);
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

  test('attaching a second version of a ruleset is caught by Check, which leads to the tab', async () => {
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Rulesets' }));
    fireEvent.change(screen.getByLabelText('Ruleset'), {
      target: { value: 'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    await screen.findByText(
      /^The CPRMV API describes EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_2/
    );
    fireEvent.click(screen.getByRole('button', { name: /Attach/ }));
    expect(turtle()).toContain('EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_2');

    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    expect(
      screen.getByText(/has two versions of EXPL_thuisbatterij-nl_PLACEHOLDER/)
    ).toBeInTheDocument();

    // the Rulesets tab lists it among the conflicts of what is shown
    fireEvent.click(screen.getByLabelText('Show overview of all rulesets'));
    fireEvent.change(screen.getByLabelText('Group by'), { target: { value: 'conflicts' } });
    expect(
      within(screen.getByRole('list', { name: 'Conflicts' })).getAllByText(
        /two versions of EXPL_thuisbatterij-nl/
      )
    ).not.toHaveLength(0);
  });

  test('the PRA readiness on the Channels tab follows the attached explanations', () => {
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Rulesets' }));
    fireEvent.click(screen.getByLabelText('Show overview of all rulesets'));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Remove EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1 from Execution',
      })
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Channels' }));
    expect(screen.getByText(/no explanation in English/)).toBeInTheDocument();
  });

  test('a new channel gets a Europass type in the Turtle', () => {
    render(<V2App initialDraft={exampleDraft} />);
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

  test('Publish reads the repository, then opens a pull request with the package', async () => {
    const fake = fakeGithub();
    vi.stubGlobal('fetch', fake.fetchImpl);
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    const dialog = screen.getByRole('dialog', { name: 'Publish a new catalog version' });
    expect(within(dialog).getByLabelText('Service model repository')).toHaveValue(
      'open-regels/service-repository'
    );
    const read = within(dialog).getByRole('button', { name: 'Read the repository' });
    expect(read).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('GitHub token'), {
      target: { value: 'secret' },
    });
    fireEvent.change(within(dialog).getByLabelText('Valid from'), {
      target: { value: '2027-01-01' },
    });
    fireEvent.click(read);
    expect(await within(dialog).findByText('SC_pv24_2027-01-01_1')).toBeInTheDocument();
    expect(within(dialog).getByText('nothing: the first version')).toBeInTheDocument();
    expect(within(dialog).getByText('PS_pv24_thuisbatterij_2027-01-01_1')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /Publish as a pull request/ }));
    expect(await within(dialog).findByText(/opened, from publish\//)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /#1/ })).toHaveAttribute(
      'href',
      'https://github.com/open-regels/service-repository/pull/1'
    );
    expect(Object.keys(fake.created)).toContain(
      'flevoland/services/thuisbatterij/PS_pv24_thuisbatterij_2027-01-01_1/service-description.ttl'
    );
    expect(
      within(dialog).getByRole('button', { name: /Publish as a pull request/ })
    ).toBeDisabled();
    // the draft takes the published numbers: the package shows the new version
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    openFile('catalog.ttl');
    expect(contents('catalog.ttl')).toContain('SC_pv24_2027-01-01_1');
    expect(screen.getByText('published: PS_pv24_thuisbatterij_2027-01-01_1')).toBeInTheDocument();
  });

  test('the tabs run Service, Channels, Rulesets', () => {
    render(<V2App initialDraft={exampleDraft} />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Service',
      'Channels',
      'Rulesets',
    ]);
  });

  test('Publish a new ruleset is a tool in the header; the package is published from its panel', async () => {
    render(<V2App initialDraft={exampleDraft} />);
    const panel = screen.getByRole('complementary');
    expect(within(panel).getByRole('button', { name: /Publish…/ })).toBeEnabled();
    expect(within(panel).getByRole('button', { name: /Invalidate…/ })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /Publish a new ruleset…/ }));
    const dialog = screen.getByRole('dialog', { name: 'Publish a new ruleset' });
    expect(await within(dialog).findByText('Choose a publication method.')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Close/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a ruleset the service produces offers to publish a new one with its method', async () => {
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Rulesets' }));
    fireEvent.click(screen.getByLabelText('Show overview of all rulesets'));
    // the decision model and the explanations it produces, the last in the package itself; the
    // regulation it follows offers nothing
    // the decision model's link waits for the API's publication methods
    await screen.findByRole('button', { name: 'Publish a new DMN 1.3 ruleset' });
    const links = screen.getAllByRole('button', { name: /^Publish a new .* ruleset$/ });
    expect(links.map((l) => l.getAttribute('aria-label'))).toEqual([
      'Publish a new DMN 1.3 ruleset',
      'Publish a new PRA explanation ruleset',
      'Publish a new PRA explanation ruleset',
    ]);
    fireEvent.click(links[0]);
    const dialog = screen.getByRole('dialog', { name: 'Publish a new ruleset' });
    expect(await within(dialog).findByRole('radio', { name: /Operaton in the IOU/ })).toBeChecked();
  });

  test('Invalidate reads the service’s versions, then opens a pull request', async () => {
    const draft = exampleDraft();
    const own = 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/';
    const files = {
      'flevoland/catalogs/SC_pv24_2026-03-01_1/catalog.ttl': wholeCatalogFile(draft, [own], {}),
      'flevoland/services/thuisbatterij/PS_pv24_thuisbatterij_2026-03-01_1/manifest.ttl': '',
    };
    const fake = fakeGithub({ files });
    vi.stubGlobal('fetch', fake.fetchImpl);
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Invalidate…/ }));
    const dialog = screen.getByRole('dialog', { name: 'Invalidate a published version' });
    fireEvent.change(within(dialog).getByLabelText('GitHub token'), {
      target: { value: 'secret' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Read the repository' }));
    const version = await within(dialog).findByRole('radio', {
      name: /PS_pv24_thuisbatterij_2026-03-01_1/,
    });
    expect(within(dialog).getByText('in the latest catalog version')).toBeInTheDocument();
    const go = within(dialog).getByRole('button', { name: /Invalidate as a pull request/ });
    fireEvent.click(version);
    // a reason is asked for first
    expect(go).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Why it is invalidated'), {
      target: { value: 'Published by mistake.' },
    });
    expect(within(dialog).getByText('SC_pv24_2026-03-01_2')).toBeInTheDocument();
    expect(
      within(dialog).getByText('has no valid version left, and leaves the catalog')
    ).toBeInTheDocument();
    fireEvent.click(go);
    expect(await within(dialog).findByText(/Merging it invalidates the version/)).toHaveTextContent(
      'opened, from publish/PS_pv24_thuisbatterij_2026-03-01_1-invalidated. Merging it invalidates the version. To invalidate another version, read the repository again once it is merged or closed.'
    );
    // what was read is dropped: no plan is offered on it any more
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('SC_pv24_2026-03-01_2')).not.toBeInTheDocument();
    // reading again while the pull request is open is refused
    fake.pulls.push({
      number: 1,
      title: 'Invalidate PS_pv24_thuisbatterij_2026-03-01_1 in SC_pv24_2026-03-01_2',
      head: { ref: 'publish/PS_pv24_thuisbatterij_2026-03-01_1-invalidated' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Read the repository' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'An open pull request already publishes for Provincie Flevoland: #1'
    );
    vi.unstubAllGlobals();
  });

  test('Invalidate says what went wrong', async () => {
    vi.stubGlobal('fetch', fakeGithub().fetchImpl);
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Invalidate…/ }));
    const dialog = screen.getByRole('dialog', { name: 'Invalidate a published version' });
    fireEvent.change(within(dialog).getByLabelText('GitHub token'), {
      target: { value: 'secret' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Read the repository' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Provincie Flevoland has no catalog version in open-regels/service-repository.'
    );
    vi.unstubAllGlobals();
  });

  test('Publish says what GitHub refused, and a new choice asks to read again', async () => {
    vi.stubGlobal('fetch', fakeGithub({ status: 401 }).fetchImpl);
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('GitHub token'), { target: { value: 'x' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Read the repository' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/refused the token/);
    fireEvent.change(within(dialog).getByLabelText('Service model repository'), {
      target: { value: 'nonsense' },
    });
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(dialog).getByText('Give it as owner/name.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Read the repository' })).toBeDisabled();
  });

  test('a failing publish is shown, and Publish can be tried again', async () => {
    const fake = fakeGithub();
    vi.stubGlobal('fetch', async (url, init) =>
      url.endsWith('/pulls')
        ? {
            ok: false,
            status: 422,
            json: async () => ({ message: 'A pull request already exists' }),
          }
        : fake.fetchImpl(url, init)
    );
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('GitHub token'), { target: { value: 'x' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Read the repository' }));
    const publish = await within(dialog).findByRole('button', {
      name: /Publish as a pull request/,
    });
    await waitFor(() => expect(publish).toBeEnabled());
    fireEvent.click(publish);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'GitHub answered 422: A pull request already exists.'
    );
    expect(publish).toBeEnabled();
  });

  test('the package holds the original of an own ruleset the CPRMV API has', async () => {
    rawFiles.mockResolvedValueOnce({
      raw: {
        'DMN1.3_PLACEHOLDER_2026-03-01_1': {
          content: '<definitions />',
          extension: 'dmn',
          type: 'application/xml',
        },
      },
      missing: [],
    });
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(await screen.findByRole('button', { name: /PLACEHOLDER_2026-03-01_1\.dmn/ }));
    expect(contents('rulesets/DMN1.3_PLACEHOLDER_2026-03-01_1.dmn')).toBe('<definitions />');
    openFile('manifest.ttl');
    expect(contents('manifest.ttl')).toContain('"application/xml"');
  });

  test('Publish says which own rulesets have no original, and why', async () => {
    rawFiles.mockResolvedValue({ raw: {}, missing: ['CVDR1_1'], unknown: ['A_1', 'B_1'] });
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    expect(await screen.findByText(/The CPRMV API has no original of CVDR1_1/)).toBeInTheDocument();
    expect(
      screen.getByText(/No original of A_1, B_1: the CPRMV API does not know them/)
    ).toHaveTextContent(/holds only their RDF/);
    rawFiles.mockResolvedValue({ raw: {}, missing: [], unknown: ['A_1'] });
  });

  test('Publish says a local variant reuses its original’s rules, not that a file is missing', async () => {
    rawFiles.mockResolvedValue({
      raw: {},
      missing: [],
      unknown: [],
      variants: [{ id: 'DMN1.3_A_pv24_2026-03-01_1', basedOn: 'DMN1.3_A_2026-01-01_1' }],
    });
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    expect(await screen.findByText(/is a local variant: it reuses the rules of/)).toHaveTextContent(
      'DMN1.3_A_pv24_2026-03-01_1 is a local variant: it reuses the rules of DMN1.3_A_2026-01-01_1, so it has no file of its own, and the package holds its RDF.'
    );
    expect(screen.queryByText(/has no original of/)).not.toBeInTheDocument();
    rawFiles.mockResolvedValue({ raw: {}, missing: [], unknown: [] });
  });

  test('one unknown ruleset is named in the singular', async () => {
    rawFiles.mockResolvedValue({ raw: {}, missing: [], unknown: ['A_1'] });
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    expect(await screen.findByText(/does not know it/)).toHaveTextContent(/holds only its RDF/);
    rawFiles.mockResolvedValue({ raw: {}, missing: [], unknown: [] });
  });

  test('without an organisation the Turtle asks for one, and New service starts over', async () => {
    render(<V2App initialDraft={exampleDraft} />);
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

    fireEvent.click(screen.getByRole('button', { name: /New service/ }));
    expect(screen.getByLabelText('Search an organisation')).toHaveValue('');
    expect(
      within(screen.getByRole('complementary')).getByText(
        'Choose an organisation on the Service tab.'
      )
    ).toBeInTheDocument();
  });

  test('every tab renders', () => {
    render(<V2App initialDraft={exampleDraft} />);
    for (const name of ['Rulesets', 'Channels', 'Service']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(screen.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
    }
  });
});

describe('V2App, around the tabs', () => {
  afterEach(() => vi.restoreAllMocks());

  test('About opens and closes', () => {
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /About/ }));
    expect(screen.getByRole('dialog', { name: 'About this prototype' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close the dialog' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('Check says when there are no findings, leads to a tab, and closes', async () => {
    render(<V2App initialDraft={exampleDraft} />);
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
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.change(screen.getByLabelText('Identifier'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    expect(screen.getByText('1 error to fix first: run Check.')).toBeInTheDocument();
    expect(screen.getByText(/a pull request on the service model repository/)).toBeInTheDocument();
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
    // the identifier only: Lelystad may follow the province's regulation as it is
    expect(within(dialog).getByText('1 error to fix first: run Check.')).toBeInTheDocument();
  });

  test('Check also validates the package with SHACL', async () => {
    render(<V2App initialDraft={exampleDraft} />);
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
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.change(screen.getByLabelText(/Open a package/), { target: { files: [file] } });
    expect(await screen.findByDisplayValue('Subsidie thuisbatterij, heropend')).toBeInTheDocument();
    expect(turtle()).toBe(serviceDescriptionFile(draft));
    expect(
      screen.getByText('opened from a file: PS_pv24_thuisbatterij_2026-03-01_1')
    ).toBeInTheDocument();
    // New service starts over, from nowhere
    fireEvent.click(screen.getByRole('button', { name: /New service/ }));
    expect(screen.queryByText(/opened from a file/)).not.toBeInTheDocument();
  });

  describe('Open from the repository', () => {
    const FLEVOLAND = 'https://identifier.overheid.nl/tooi/id/provincie/pv24';
    const listed = (name, rules, organisation = FLEVOLAND) => ({
      id: 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/',
      name,
      register: 'git-service-repository',
      rules,
      organisation,
    });
    const THUISBATTERIJ = listed(
      'Subsidie thuisbatterij',
      '/rules/SC_pv24_2026-03-01_3,thuisbatterij'
    );
    const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
    /** The third description version of the example, as /raw/PS_pv24_thuisbatterij gives it. */
    const versionThree = () => {
      const draft = exampleDraft();
      draft.title.nl = 'Subsidie thuisbatterij, uit de repository';
      draft.catalog.descriptionIndex = 3;
      const bytes = zipPackage(packageFiles(draft));
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          'Content-Disposition': 'attachment; filename="PS_pv24_thuisbatterij_2026-03-01_3.zip"',
        }),
        arrayBuffer: async () => bytes.slice().buffer,
      };
    };
    /**
     * fetch, answering /services with `list`, /raw/… with `raw`, and /organisations with the
     * register's name of Flevoland only.
     */
    const stub = ({ list = json({ items: [THUISBATTERIJ], next: null }), raw = versionThree() }) =>
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url) => {
          if (url.includes('/services?')) return list;
          if (url.includes('/raw/PS_')) return raw;
          if (url.includes('/organisations?'))
            return json({
              items: url.includes(encodeURIComponent(FLEVOLAND))
                ? [{ id: FLEVOLAND, name: 'Provincie Flevoland' }]
                : [],
            });
          return json({ detail: 'not recorded' }, 404);
        })
      );
    const openDialog = () => {
      fireEvent.click(screen.getByRole('button', { name: /Open from the repository/ }));
      return screen.getByRole('dialog', { name: 'Open from the repository' });
    };

    test('lists the services and opens the latest version of one', async () => {
      stub({});
      render(<V2App initialDraft={exampleDraft} />);
      const dialog = openDialog();
      expect(within(dialog).getByText('Reading the repository…')).toBeInTheDocument();
      expect(await within(dialog).findByText('Subsidie thuisbatterij')).toBeInTheDocument();
      expect(within(dialog).getByText(/Provincie Flevoland · in/)).toBeInTheDocument();
      expect(within(dialog).getByText('SC_pv24_2026-03-01_3')).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Open Subsidie thuisbatterij' }));
      expect(
        await screen.findByDisplayValue('Subsidie thuisbatterij, uit de repository')
      ).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(
        screen.getByText('opened from the repository: PS_pv24_thuisbatterij_2026-03-01_3')
      ).toBeInTheDocument();
    });

    test('names an organisation the register does not name by its code', async () => {
      stub({
        list: json({
          items: [
            listed(
              'Parkeervergunning',
              '/rules/SC_gm0363_2026-01-01_1,parkeren',
              'https://identifier.overheid.nl/tooi/id/gemeente/gm0363'
            ),
          ],
        }),
      });
      render(<V2App initialDraft={exampleDraft} />);
      const dialog = openDialog();
      expect(await within(dialog).findByText(/gm0363 · in/)).toBeInTheDocument();
    });

    test('an empty editor offers the services to start from, until one is open', async () => {
      stub({});
      render(<V2App />);
      const start = screen.getByRole('region', { name: 'Start from an example' });
      expect(await within(start).findByText('Subsidie thuisbatterij')).toBeInTheDocument();
      // nothing to cancel: it is part of the page, not a dialog
      expect(within(start).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
      fireEvent.click(within(start).getByRole('button', { name: 'Open Subsidie thuisbatterij' }));
      expect(
        await screen.findByDisplayValue('Subsidie thuisbatterij, uit de repository')
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('region', { name: 'Start from an example' })
      ).not.toBeInTheDocument();
    });

    test('the start goes once the author begins a service, and New service brings it back', async () => {
      stub({});
      render(<V2App />);
      await screen.findByText('Subsidie thuisbatterij');
      fireEvent.change(screen.getByLabelText(/^Title \(Dutch\)/), {
        target: { value: 'Iets nieuws' },
      });
      expect(
        screen.queryByRole('region', { name: 'Start from an example' })
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /New service/ }));
      expect(screen.getByRole('region', { name: 'Start from an example' })).toBeInTheDocument();
    });

    test('says when the repository holds no services', async () => {
      stub({ list: json({ items: [], next: null }) });
      render(<V2App initialDraft={exampleDraft} />);
      const dialog = openDialog();
      expect(
        await within(dialog).findByText('The repository holds no services yet.')
      ).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    test('says why the services could not be listed', async () => {
      stub({ list: json({ detail: 'ls-remote failed' }, 502) });
      render(<V2App initialDraft={exampleDraft} />);
      const dialog = openDialog();
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'The services could not be listed: the CPRMV API could not give the services of the repository (502: ls-remote failed).'
      );
    });

    test('says why a package could not be fetched, and lets the user try again', async () => {
      stub({ raw: json({ detail: 'not found' }, 404) });
      render(<V2App initialDraft={exampleDraft} />);
      const dialog = openDialog();
      const open = await within(dialog).findByRole('button', {
        name: 'Open Subsidie thuisbatterij',
      });
      fireEvent.click(open);
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Subsidie thuisbatterij could not be opened: the CPRMV API could not give the package of Subsidie thuisbatterij (404: not found).'
      );
      expect(open).toBeEnabled();
      expect(screen.queryByText(/opened from the repository/)).not.toBeInTheDocument();
    });

    test('says why a package could not be read', async () => {
      const notAZip = {
        ...versionThree(),
        arrayBuffer: async () => new TextEncoder().encode('no').buffer,
      };
      stub({ raw: notAZip });
      render(<V2App initialDraft={exampleDraft} />);
      const dialog = openDialog();
      fireEvent.click(
        await within(dialog).findByRole('button', { name: 'Open Subsidie thuisbatterij' })
      );
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Subsidie thuisbatterij could not be opened: This is not a zip file.'
      );
    });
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
      draft.registry = { ...draft.registry, [live.id]: live };
      draft.rulesets.push({ id: live.id, process: 'execution', role: 'follows' });
      return new File([zipPackage(packageFiles(draft))], 'service-model.zip');
    };

    // The API as the fixtures stand for it, and knowing `live` too: Open asks for every ruleset
    // the package refers to, so a single queued answer could go to another.
    beforeEach(() => {
      lookUpRuleset.mockImplementation(async (id, options) =>
        id === live.id ? structuredClone(live) : fixtureCprmv.lookUpRuleset(id, options)
      );
    });
    afterEach(() => {
      lookUpRuleset.mockImplementation(fixtureCprmv.lookUpRuleset);
      lookUpPackageRuleset.mockImplementation(async (description, id) => {
        throw new Error(`the CPRMV API does not know ${id} in ${description}`);
      });
    });

    test('and opens the package with what the API says', async () => {
      render(<V2App initialDraft={exampleDraft} />);
      fireEvent.change(screen.getByLabelText(/Open a package/), {
        target: { files: [withLive()] },
      });
      fireEvent.click(await screen.findByRole('tab', { name: 'Rulesets' }));
      expect((await screen.findAllByText('Een andere regeling')).length).toBeGreaterThan(0);
      expect(lookUpRuleset).toHaveBeenCalledWith('CVDR999_1', expect.anything());
    });

    test('one taken from another service’s package, through the package its service is pinned to', async () => {
      const zon = 'https://example.org/zon/';
      const taken = {
        ...live,
        id: 'DMN1.3_ZON_2026-01-01_1',
        lineage: 'DMN1.3_ZON',
        title: 'Beslismodel zonnepanelen',
        method: 'dmn13',
        owner: null,
        outputOf: zon,
        fromPackage: 'PS_pv24_zon_2026-01-01_2',
      };
      const draft = exampleDraft();
      draft.registry = { ...draft.registry, [taken.id]: taken };
      attachRuleset(draft, taken.id, 'execution', 'follows');
      // only its pinned package holds it; Open asks that package for every ruleset first
      lookUpPackageRuleset.mockImplementation(async (description, id) => {
        if (id === taken.id) return structuredClone(taken);
        throw new Error(`the CPRMV API does not know ${id} in ${description}`);
      });
      render(<V2App initialDraft={exampleDraft} />);
      fireEvent.change(screen.getByLabelText(/Open a package/), {
        target: { files: [new File([zipPackage(packageFiles(draft))], 'service-model.zip')] },
      });
      fireEvent.click(await screen.findByRole('tab', { name: 'Rulesets' }));
      expect((await screen.findAllByText(/Beslismodel zonnepanelen/)).length).toBeGreaterThan(0);
      expect(lookUpPackageRuleset).toHaveBeenCalledWith(
        'PS_pv24_zon_2026-01-01_2',
        taken.id,
        expect.objectContaining({ service: zon })
      );
      expect(lookUpRuleset).not.toHaveBeenCalledWith(taken.id, expect.anything());
      // its service is derived from the variant again, not required by hand
      fireEvent.click(screen.getByRole('tab', { name: 'Service' }));
      expect(await screen.findByText(/it produced/)).toHaveTextContent(`it produced ${taken.id}`);
      expect(
        screen.getByText('None. Add one only where no ruleset links the two services.')
      ).toBeInTheDocument();
    });

    test('and does not open it when the API cannot describe one', async () => {
      lookUpRuleset.mockImplementation(fixtureCprmv.lookUpRuleset);
      render(<V2App initialDraft={exampleDraft} />);
      fireEvent.change(screen.getByLabelText(/Open a package/), {
        target: { files: [withLive()] },
      });
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'service-model.zip could not be opened: the CPRMV API did not describe CVDR999_1 (the CPRMV API does not know CVDR999_1).'
      );
    });
  });

  test('Open says why a file cannot be opened', async () => {
    render(<V2App initialDraft={exampleDraft} />);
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
    render(<V2App initialDraft={exampleDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Download service-model\.zip/ }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(click.mock.contexts[0].download).toBe('service-model.zip');
    expect(URL.createObjectURL.mock.calls[0][0].type).toBe('application/zip');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:zip');
  });
});
