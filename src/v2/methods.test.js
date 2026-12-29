import { methodOf, METHODS, rulesetIri } from './methods';

describe('methodOf', () => {
  test('is the editor’s own entry for a method it knows', () => {
    expect(methodOf({ method: 'bwb', methodInfo: { label: 'other' } })).toBe(METHODS.bwb);
  });

  test('is what /methods said of a method the editor does not know', () => {
    const methodInfo = { label: 'Something new' };
    expect(methodOf({ method: 'unknown', methodInfo })).toBe(methodInfo);
  });
});

test('a ruleset’s IRI is its id under the CPRMV rules', () => {
  expect(rulesetIri('CVDR750157_1')).toMatch(/CVDR750157_1$/);
});
