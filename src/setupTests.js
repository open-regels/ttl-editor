// jest-dom adds custom matchers for asserting on DOM nodes, so tests can say
// things like expect(element).toHaveTextContent(/react/i).
// https://github.com/testing-library/jest-dom
//
// The package keeps its name for historical reasons; nothing here runs on Jest.
// The suite is Vitest, and `vi` comes from `globals: true` in vite.config.mjs.
import '@testing-library/jest-dom';

import { configure } from '@testing-library/react';
import { vi } from 'vitest';

/**
 * How long a findBy query or a waitFor may keep looking before giving up.
 *
 * Testing Library's default is one second, which is generous on an idle machine
 * and not generous at all on a saturated one. The suite runs its files in
 * parallel, and under coverage instrumentation a control that appears in tens of
 * milliseconds alone can take well over a second when every core is busy — so
 * the failures this produces are unrelated to the test that reports them and
 * move around between runs.
 *
 * Five seconds is contention headroom, not a defect mask: an element that is
 * genuinely never rendered still fails, only later. The alternative — running
 * the files serially — would diverge from CI, cost real time on every run, and
 * hide the order dependencies that parallelism is good at exposing.
 */
configure({ asyncUtilTimeout: 5000 });

/**
 * Under Vitest no config.js is loaded, so the global the app reads its settings
 * from is set here. These are the development values; operatonUrl matches the
 * evaluate URLs the DMN tests expect.
 *
 * A few files opt into `@vitest-environment node` (they read source files and
 * render no app); there is no window there, and nothing in them reads the config.
 */
if (typeof window !== 'undefined') {
  window.__TTL_CONFIG__ = Object.freeze({
    backendUrl: 'http://localhost:3001',
    keycloakUrl: 'http://localhost:8080',
    keycloakRealm: 'ronl',
    keycloakClientId: 'ttl-editor',
    operatonUrl: 'https://operaton.open-regels.nl',
  });
}

/**
 * No test reaches TriplyDB over the network.
 *
 * useEditorState fetches the RONL concept vocabularies on mount, so every test
 * that renders <App /> was making a live request to TriplyDB — App.test.jsx and
 * App.lazyTabs.test.jsx among them, neither of which mocks it or cares about
 * the result.
 *
 * That made coverage depend on the machine. Whether the request came back
 * before the test ended decided whether the effect's continuation ran at all,
 * so useEditorState.js measured 83.33% branch coverage locally and 50% on CI —
 * the same commit, the same tests. It is also why acc went red the moment a
 * branch floor started reading those numbers: the floor was honest, the
 * measurement was not.
 *
 * The default here resolves empty, which is the shape callers already handle.
 * A test that wants a different answer overrides it in the normal way — a
 * file-level vi.mock replaces this one, as useEditorState.test.js does.
 */
vi.mock('./utils/ronlHelper', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchAllRonlConcepts: vi.fn().mockResolvedValue({ analysisConcepts: [], methodConcepts: [] }),
}));

/**
 * No test asks a real backend where TriplyDB is.
 *
 * The editor asks the backend for its read target on mount (the RONL concepts
 * wait for it) and its publish target. Unmocked, every App test made a real
 * request to localhost:3001, so which branch the effect took, and so whether
 * the tabs showed concepts or "not configured", depended on whether a backend
 * happened to be running on the machine. Both default to null here: the
 * backend has no TriplyDB. A test that wants a target overrides it with its own
 * file-level vi.mock, and triplydbHelper.test.js unmocks this to test the real
 * module.
 */
vi.mock('./utils/triplydbHelper', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchReadTarget: vi.fn().mockResolvedValue(null),
  fetchPublishTarget: vi.fn().mockResolvedValue(null),
}));

/**
 * No test reaches Keycloak (#163 in linked-data-explorer).
 *
 * Every suite runs signed in as an author, so Publish and Deploy behave as they
 * did before sign-in existed. A test about the signed-out states calls
 * setAuthState from src/testing/authState.js; each test starts as an author
 * again. auth.test.js unmocks this to test the real module.
 */
vi.mock('./utils/auth', async () => (await import('./testing/authState')).authMock);
afterEach(async () => {
  (await import('./testing/authState')).resetAuthState();
});

/**
 * No test reaches TOOI, ROO or the CPRMV API for an organisation (the v2 Service tab, PLAN.md
 * phase 3).
 *
 * The organisation search and description answer from the fixture organisations, and the
 * TOP list is the editor's own copy, so a test sees the same answers on every machine and
 * never waits on the network. organisations.test.js and themes.test.js unmock these to test
 * the real modules, with fetch stubbed.
 */
vi.mock('./v2/organisations', async (importOriginal) => {
  const { fixtureOrganisations } = await import('./v2/fixtures/registry');
  return {
    ...(await importOriginal()),
    searchOrganisations: vi.fn(fixtureOrganisations.searchOrganisations),
    describeOrganisation: vi.fn(fixtureOrganisations.describeOrganisation),
  };
});
vi.mock('./v2/themes', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    loadTopList: vi.fn().mockResolvedValue({ concepts: actual.BUILT_IN_TOP, source: 'built-in' }),
  };
});
// The CPRMV API (v2/cprmv.js, phase 4) answers from the fixtures' real rulesets, so the tests
// stay off the network; cprmv.test.js unmocks it and gives it its own fetch.
// The service model repository (v2/repository.js, phase 7): it holds no services, so the
// Service tab asks nothing of the network; repository.test.js unmocks it.
vi.mock('./v2/repository', async (importOriginal) => ({
  ...(await importOriginal()),
  cachedRepositoryServices: vi.fn(async () => []),
  latestDescriptionId: vi.fn(async () => {
    throw new Error('the tests have no service model repository');
  }),
  newerPackageRuleset: vi.fn(async () => null),
  requiredDescription: vi.fn(async () => null),
}));

// Operaton (v2/deployments.js, workflow C): the fixtures' DMNs have no deployment there, so the
// Rulesets tab asks nothing of the network; deployments.test.js unmocks it.
vi.mock('./v2/deployments', async (importOriginal) => ({
  ...(await importOriginal()),
  operatonEngine: vi.fn(async () => 'https://operaton.example/engine-rest'),
  deploymentOf: vi.fn(async () => null),
}));

vi.mock('./v2/cprmv', async (importOriginal) => {
  const actual = await importOriginal();
  const { fixtureCprmv } = await import('./v2/fixtures/registry');
  return {
    ...actual,
    lookUpRuleset: vi.fn(fixtureCprmv.lookUpRuleset),
    newerVersion: vi.fn(fixtureCprmv.newerVersion),
    // a package of the service model repository: the fixtures have none
    lookUpPackageRuleset: vi.fn(async (description, id) => {
      throw new Error(`the CPRMV API does not know ${id} in ${description}`);
    }),
    // /raw: the fixtures have no originals
    rawFiles: vi.fn(async () => ({ raw: {}, missing: [], unknown: [] })),
    // /methods as recorded: the publication methods the Rulesets tab offers (phase 4b)
    loadMethods: vi.fn(
      async () => (await import('./v2/fixtures/cprmv-answers.json')).default.publicationMethods
    ),
  };
});
