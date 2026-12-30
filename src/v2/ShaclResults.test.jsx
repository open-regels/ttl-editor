import { fireEvent, render, screen } from '@testing-library/react';

import { exampleDraft } from './fixtures/example';
import ShaclResults from './ShaclResults';

const shacl = vi.hoisted(() => ({ fail: false }));

vi.mock('./shacl', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    validatePackage: (...args) =>
      shacl.fail
        ? Promise.reject(new Error('shapes unavailable'))
        : actual.validatePackage(...args),
  };
});

const tabLabel = (key) => ({ service: 'Service', channels: 'Channels' })[key];

describe('ShaclResults', () => {
  afterEach(() => {
    shacl.fail = false;
  });

  test('asks for an organisation before it validates', () => {
    render(<ShaclResults draft={{ ...exampleDraft(), organisation: null }} tabLabel={tabLabel} />);
    expect(screen.getByText('Choose an organisation to validate the package.')).toBeInTheDocument();
    expect(screen.queryByText(/validating/)).not.toBeInTheDocument();
  });

  test('lists what is wrong, and leads to the tab it is on', async () => {
    const draft = exampleDraft();
    draft.description = { nl: '', en: '' };
    const onGoTo = vi.fn();
    render(<ShaclResults draft={draft} onGoTo={onGoTo} tabLabel={tabLabel} />);
    expect(screen.getByText(/validating/)).toBeInTheDocument();
    expect(
      await screen.findByText(/dct:description is missing/, {}, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(screen.getByText('1 result')).toBeInTheDocument();
    expect(screen.queryByText(/The package conforms/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Go to Service' }));
    expect(onGoTo).toHaveBeenCalledWith('service');
  });

  test('counts several results, and validates only the latest draft', async () => {
    const draft = exampleDraft();
    const { rerender } = render(<ShaclResults draft={draft} tabLabel={tabLabel} />);
    const changed = { ...draft, identifier: '', description: { nl: '', en: '' } };
    rerender(<ShaclResults draft={changed} tabLabel={tabLabel} />);
    expect(await screen.findByText(/^\d+ results$/, {}, { timeout: 5000 })).toBeInTheDocument();
  });

  test('says so when SHACL cannot run', async () => {
    shacl.fail = true;
    render(<ShaclResults draft={exampleDraft()} tabLabel={tabLabel} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'SHACL could not run: shapes unavailable'
    );
  });
});
