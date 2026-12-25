import { runChecks } from './checks';
import { organisationByIri } from './fixtures/registry';
import { attachRuleset, exampleDraft } from './model';

const ISDE = 'DMN1.3_ISDE_PLACEHOLDER_2026-01-01_1';
const LOGO_NOTE = 'No logo: ROO does not provide one, and channels such as the PRA show it.';

const messages = (draft, level) =>
  runChecks(draft)
    .filter((f) => !level || f.level === level)
    .map((f) => f.message);

describe('runChecks', () => {
  test('the example has no errors or warnings, only the optional Q&A and the logo notes', () => {
    expect(messages(exampleDraft(), 'error')).toEqual([]);
    expect(messages(exampleDraft(), 'warning')).toEqual([]);
    expect(messages(exampleDraft(), 'info')).toEqual([
      'PRA channel: a Q&A model is optional, and not attached.',
      'PRA channel: a binding (ontologic echelon) is optional, and not attached.',
      LOGO_NOTE,
    ]);
  });

  test('a logo ends the logo note; without an organisation there is no note at all', () => {
    const draft = exampleDraft();
    draft.logo = {
      source: 'https://x.example/l.png',
      retrievedAt: '',
      type: 'image/png',
      data: '',
    };
    expect(messages(draft, 'info')).not.toContain(LOGO_NOTE);
    draft.logo = null;
    draft.organisation = null;
    expect(messages(draft, 'info')).not.toContain(LOGO_NOTE);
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

  test('a PA channel needs its address, and rulesets the CPRMV API knows', () => {
    const draft = exampleDraft();
    draft.processes.execution.channels.push({ id: 'pa', type: 'pa', description: '' });
    const pa = messages(draft, 'error').filter((m) => m.startsWith('PA channel'));
    expect(pa[0]).toBe('PA channel: pa has no address: give the address of the PA.');
    // the example's fixtures are not in the API; its regulation is
    expect(pa.slice(1).join('\n')).not.toContain('CVDR750157_1');
    expect(
      pa.slice(1).every((m) => m.includes('so the PA cannot read its published versions'))
    ).toBe(true);
    expect(pa.length).toBeGreaterThan(1);
    // the PRA's optional parts are not asked of a PA
    expect(messages(draft, 'info').some((m) => m.startsWith('PA channel'))).toBe(false);
  });

  test('a PA without a decision model or an explanation has the PRA\u2019s to-dos', () => {
    const draft = exampleDraft();
    draft.processes.execution.channels = [
      { id: 'pa', type: 'pa', description: '', url: 'https://pa.example.org' },
    ];
    draft.rulesets = draft.rulesets.filter((r) => r.process !== 'execution');
    expect(messages(draft, 'error').filter((m) => m.startsWith('PA channel'))).toEqual([
      'PA channel: execution follows no decision model.',
      'PA channel: no explanation in Dutch, while the service has a title in it.',
      'PA channel: no explanation in English, while the service has a title in it.',
    ]);
  });

  test('an address the Turtle cannot hold is an error on the Channels tab', () => {
    const draft = exampleDraft();
    draft.processes.execution.channels[0].url = 'loket.example.org';
    expect(runChecks(draft).find((f) => f.tab === 'channels' && f.level === 'error')).toEqual({
      level: 'error',
      tab: 'channels',
      message:
        'Execution: the address of channel web is not a web address (http or https), so it is left out.',
    });
  });

  test('names a missing legal source of the own organisation', () => {
    const draft = exampleDraft();
    draft.rulesets = draft.rulesets.filter((r) => !r.id.startsWith('CVDR'));
    expect(messages(draft, 'warning')).toEqual([
      'DMN1.3_PLACEHOLDER_2026-03-01_1 is based on CVDR750157_1, which is not attached.',
    ]);
  });

  test('reuse through a local variant is fine; its original is referenced, not attached', () => {
    const draft = exampleDraft();
    attachRuleset(draft, ISDE, 'execution', 'follows');
    expect(messages(draft, 'error')).toEqual([]);
    expect(messages(draft, 'warning')).toEqual([
      'DMN1.3_ISDE_PLACEHOLDER_pv24_2026-03-01_1 is a draft. Contract management produces it, so it is published together with the service.',
    ]);
  });

  test('a ruleset of another service attached directly is an error (principle 5)', () => {
    const draft = exampleDraft();
    draft.rulesets.push({ id: ISDE, process: 'execution', role: 'follows' });
    expect(messages(draft, 'error')).toEqual([
      `${ISDE} comes from another service and is attached directly. Remove it and attach it again: reuse creates a local variant.`,
    ]);

    // the same happens to the province's regulation when the organisation changes
    const moved = exampleDraft();
    moved.organisation = organisationByIri(
      'https://identifier.overheid.nl/tooi/id/gemeente/gm0995'
    );
    expect(messages(moved, 'error')).toEqual([
      expect.stringMatching(/^CVDR750157_1 comes from another service/),
    ]);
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
