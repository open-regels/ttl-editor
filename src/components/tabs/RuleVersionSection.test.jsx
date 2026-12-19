import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

import { EMPTY_RULE_VERSIONS } from '../../utils/ruleVersions';
import RuleVersionSection from './RuleVersionSection';

/**
 * The version of the rules on the DMN tab. The number is shown, not typed: it
 * comes from the DMN. Only what changed and whether it is an example are the
 * user's to fill in.
 */

const own = { number: '2026.2', deploymentId: 'dep-2', notes: 'Oud.', example: false };
const first = { number: '2026.1', issued: '2027-01-02', notes: 'Eerste versie.', example: true };

const Harness = ({ initial = EMPTY_RULE_VERSIONS, onChange = () => {}, ...props }) => {
  const [ruleVersions, setRuleVersions] = useState(initial);
  return (
    <RuleVersionSection
      ownVersion={{ ...own, ...ruleVersions.draft }}
      ruleVersions={ruleVersions}
      setRuleVersions={(next) => {
        setRuleVersions(next);
        onChange(next);
      }}
      {...props}
    />
  );
};

describe('RuleVersionSection', () => {
  test('shows nothing without a DMN', () => {
    const { container } = render(<Harness ownVersion={null} />);

    expect(container).toBeEmptyDOMElement();
  });

  test('says how to add a version when the uploaded DMN has none', () => {
    const { container } = render(<Harness ownVersion={null} hasDmnFile />);

    expect(container).toHaveTextContent(
      'No version number. Add camunda:versionTag to the main decision in the DMN to publish this as a version of the rules.'
    );
    expect(screen.queryByLabelText('What changed')).not.toBeInTheDocument();
  });

  test('shows the number and keeps what the user fills in', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    expect(screen.getByRole('heading', { name: 'Version 2026.2' })).toBeInTheDocument();
    expect(screen.getByLabelText('What changed')).toHaveValue('Oud.');
    fireEvent.change(screen.getByLabelText('What changed'), { target: { value: 'Nieuw.' } });
    fireEvent.click(screen.getByLabelText('Example, not for real use'));

    expect(onChange).toHaveBeenLastCalledWith({
      ...EMPTY_RULE_VERSIONS,
      draft: { number: '2026.2', notes: 'Nieuw.', example: true },
    });
  });

  test('lists the other versions, read only', () => {
    render(
      <Harness
        initial={{
          ...EMPTY_RULE_VERSIONS,
          current: '2026.2',
          versions: [{ ...first, number: '2026.2' }, first],
        }}
      />
    );

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent('2026.1, published on 2027-01-02 (example)');
  });

  test('does not mention other versions when there are none', () => {
    render(<Harness />);

    expect(screen.queryByText(/Other versions/)).not.toBeInTheDocument();
  });
});
