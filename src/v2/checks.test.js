import { runChecks } from './checks';
import { exampleDraft } from './model';

const messages = (draft, level) =>
  runChecks(draft)
    .filter((f) => !level || f.level === level)
    .map((f) => f.message);

describe('runChecks', () => {
  test('the example has no errors or warnings, only the optional Q&A note', () => {
    expect(messages(exampleDraft(), 'error')).toEqual([]);
    expect(messages(exampleDraft(), 'warning')).toEqual([]);
    expect(messages(exampleDraft(), 'info')).toEqual([
      'PRA channel: a Q&A model is optional, and not attached.',
    ]);
  });

  test('flags two versions of one ruleset valid from the same date (principle 4)', () => {
    const draft = exampleDraft();
    draft.rulesets.push({
      id: 'EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_2',
      process: 'execution',
      role: 'follows',
    });
    expect(messages(draft, 'error')).toEqual([
      expect.stringContaining('two versions of EXPL_thuisbatterij-nl_PLACEHOLDER'),
    ]);
  });

  test('a draft ruleset in execution is an error unless this service produces it (principle 3)', () => {
    const draft = exampleDraft();
    draft.rulesets.push({
      id: 'QA_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1',
      process: 'execution',
      role: 'follows',
    });
    expect(messages(draft, 'error')).toEqual([expect.stringContaining('which is a draft')]);

    draft.rulesets.push({
      id: 'QA_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1',
      process: 'contractManagement',
      role: 'produces',
    });
    expect(messages(draft, 'error')).toEqual([]);
    expect(messages(draft, 'warning')).toEqual([
      expect.stringContaining('published together with the service'),
    ]);
  });

  test('the PRA channel needs an explanation in every language the service is offered in', () => {
    const draft = exampleDraft();
    draft.rulesets = draft.rulesets.filter(
      (r) => !(r.process === 'execution' && r.id.startsWith('EXPL_thuisbatterij-en'))
    );
    expect(messages(draft, 'error')).toEqual([
      'PRA channel: no explanation in English, while the service has a title in it.',
    ]);
  });

  test('without the PRA channel there is no readiness check', () => {
    const draft = exampleDraft();
    draft.processes.execution.channels = draft.processes.execution.channels.filter(
      (c) => c.type !== 'pra'
    );
    draft.rulesets = draft.rulesets.filter((r) => r.process !== 'execution');
    expect(messages(draft).some((m) => m.startsWith('PRA channel'))).toBe(false);
  });

  test('names a missing legal source, and suggests a local variant for reuse', () => {
    const draft = exampleDraft();
    draft.rulesets = draft.rulesets.filter((r) => !r.id.startsWith('CVDR_'));
    draft.rulesets.push({
      id: 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1',
      process: 'execution',
      role: 'follows',
    });
    expect(messages(draft, 'warning')).toEqual([
      'DMN1.3_PLACEHOLDER_2026-03-01_1 is based on CVDR_PLACEHOLDER_2026-03-01_1, which is not attached.',
    ]);
    expect(messages(draft, 'info')).toContainEqual(expect.stringContaining('local variant'));
  });

  test('asks for the required service fields', () => {
    const draft = exampleDraft();
    draft.title.nl = '';
    draft.themes = [];
    draft.processes.support.description = '';
    expect(messages(draft, 'error')).toEqual([
      'The service needs a Dutch title.',
      'Choose at least one theme from the TOP list.',
      'Support needs a description (CPSV-AP requires one).',
    ]);
  });
});

describe('runChecks, more fields', () => {
  test('asks for a short name, an identifier and a Dutch description', () => {
    const draft = exampleDraft();
    draft.slug = ' ';
    draft.identifier = '';
    draft.description.nl = '';
    expect(messages(draft, 'error')).toEqual([
      'The service needs a short name.',
      'The service needs an identifier.',
      'The service needs a Dutch description.',
    ]);
  });

  test('asks for the organisation', () => {
    const draft = exampleDraft();
    draft.organisation = null;
    expect(messages(draft, 'error')).toContain('Choose the organisation.');
  });

  test('the PRA channel needs a decision model in execution', () => {
    const draft = exampleDraft();
    draft.rulesets = draft.rulesets.filter(
      (r) => !(r.process === 'execution' && r.id.startsWith('DMN1.3_'))
    );
    expect(messages(draft, 'error')).toEqual(['PRA channel: execution follows no decision model.']);
  });
});
