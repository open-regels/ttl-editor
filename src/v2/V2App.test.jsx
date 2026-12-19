import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen, within } from '@testing-library/react';

import V2App from './V2App';

const generated = readFileSync(
  join(__dirname, '..', '..', 'examples', 'v2', 'service-description.generated.ttl'),
  'utf8'
);
const turtle = () => screen.getByLabelText('Generated Turtle').textContent;

describe('V2App', () => {
  test('opens on the example and shows exactly the generated example file', () => {
    render(<V2App />);
    expect(screen.getByRole('heading', { name: 'CPSV editor' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Service' })).toHaveAttribute('aria-selected', 'true');
    expect(turtle()).toBe(generated);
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

  test('leaving out the catalog writes the service description only', () => {
    render(<V2App />);
    fireEvent.click(screen.getByLabelText(/Include the catalog version/));
    expect(turtle()).not.toContain('cprmv:ServiceCatalog');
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
    expect(
      within(dialog).getByRole('button', { name: /Publish \(not in the prototype\)/ })
    ).toBeDisabled();
  });

  test('without an organisation the Turtle asks for one, and Reset brings the example back', () => {
    render(<V2App />);
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(turtle()).toBe('# Choose an organisation on the Service tab.\n');

    fireEvent.change(screen.getByLabelText('Search an organisation'), {
      target: { value: 'Lelystad' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Gemeente Lelystad/ }));
    expect(turtle()).toContain(
      '<https://identifier.overheid.nl/tooi/id/upl/gemeente/lelystad/thuisbatterij/>'
    );

    fireEvent.click(screen.getByRole('button', { name: /Reset the example/ }));
    expect(turtle()).toBe(generated);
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

  test('Check says when there are no findings, leads to a tab, and closes', () => {
    render(<V2App />);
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

  test('Publish counts the errors to fix, and a first version replaces nothing', () => {
    render(<V2App />);
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByRole('button', { name: /Publish…/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Search an organisation'), {
      target: { value: 'Lelystad' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Gemeente Lelystad/ }));
    fireEvent.change(screen.getByLabelText('Identifier'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/Title \(Dutch\)/), { target: { value: '' } });

    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('2 errors to fix first: run Check.')).toBeInTheDocument();
    expect(within(dialog).getByText('nothing: the first version')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));

    fireEvent.change(screen.getByLabelText('Identifier'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: /Publish…/ }));
    expect(screen.getByText('1 error to fix first: run Check.')).toBeInTheDocument();
  });

  test('Download saves the Turtle as service-description.ttl', () => {
    URL.createObjectURL = vi.fn(() => 'blob:turtle');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<V2App />);
    fireEvent.click(screen.getByRole('button', { name: /Download/ }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(click.mock.contexts[0].download).toBe('service-description.ttl');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:turtle');
  });
});
