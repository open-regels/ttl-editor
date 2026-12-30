import { deploymentOf, deploymentRef, operatonEngine, referenceOf } from './deployments';
import answers from './fixtures/cprmv-answers.json';

// setupTests.js mocks this module for the other tests; here it is the real one.
vi.unmock('./deployments');

const ENGINE = 'https://operaton.open-regels.nl/engine-rest';
const DEPLOYMENT = '4edd50ee-f951-11f1-938d-9ede454954c0';
const RESOURCE = '4edd50f3-f951-11f1-938d-9ede454954c0';
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
/** A deployment as Operaton's REST API gives it (GET /deployment/{id}). */
const deployment = (source = null) => ({
  id: DEPLOYMENT,
  name: 'dynamischeSubsidie-dashboard',
  source,
  deploymentTime: '2026-12-16T10:00:00.000+0100',
});

describe('deploymentRef', () => {
  test.each([
    [`DMN1.3_${DEPLOYMENT}R${RESOURCE}_2026-12-21_1`, { deploymentId: DEPLOYMENT }],
    [
      'DMN1.3_SubsidieConstantenThuisbatterij_2026-12-16_27',
      { key: 'SubsidieConstantenThuisbatterij', version: 27 },
    ],
    ['CVDR750157_1', null],
    [undefined, null],
  ])('%s names %j', (id, expected) => expect(deploymentRef(id)).toEqual(expected));
});

describe('operatonEngine', () => {
  test('is the REST API of the Operaton instance among the publication methods', async () => {
    const fetchImpl = vi.fn(async () => json(answers.publicationMethods));
    expect(await operatonEngine(fetchImpl)).toBe(ENGINE);
  });
});

describe('deploymentOf', () => {
  test('a deployment-based id: the deployment it names', async () => {
    const fetchImpl = vi.fn(async () => json(deployment()));
    expect(
      await deploymentOf(`DMN1.3_${DEPLOYMENT}R${RESOURCE}_2026-12-21_1`, ENGINE, fetchImpl)
    ).toEqual({
      id: DEPLOYMENT,
      name: 'dynamischeSubsidie-dashboard',
      source: null,
      url: `${ENGINE}/deployment/${DEPLOYMENT}`,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  test('a key-based id: the deployment of that version of the decision', async () => {
    const fetchImpl = vi.fn(async (url) =>
      url.includes('/decision-definition?')
        ? json([{ key: 'SubsidieConstantenThuisbatterij', version: 27, deploymentId: DEPLOYMENT }])
        : json(deployment('Camunda Modeler'))
    );
    const found = await deploymentOf(
      'DMN1.3_SubsidieConstantenThuisbatterij_2026-12-16_27',
      ENGINE,
      fetchImpl
    );
    expect(found.source).toBe('Camunda Modeler');
    expect(fetchImpl).toHaveBeenCalledWith(
      `${ENGINE}/decision-definition?key=SubsidieConstantenThuisbatterij&version=27`
    );
  });

  test('none for a decision or deployment Operaton does not hold, or an id of another kind', async () => {
    expect(await deploymentOf('DMN1.3_Gone_2026-01-01_1', ENGINE, async () => json([]))).toBeNull();
    expect(
      await deploymentOf(`DMN1.3_${DEPLOYMENT}R${RESOURCE}_2026-12-21_1`, ENGINE, async () =>
        json({}, 404)
      )
    ).toBeNull();
    expect(await deploymentOf('CVDR750157_1', ENGINE, vi.fn())).toBeNull();
    expect(await deploymentOf('DMN1.3_A_2026-01-01_1', null, vi.fn())).toBeNull();
  });

  test('says what Operaton answered when it fails', async () => {
    await expect(
      deploymentOf('DMN1.3_A_2026-01-01_1', ENGINE, async () => json({}, 500))
    ).rejects.toThrow('Operaton answered 500');
    await expect(
      deploymentOf(`DMN1.3_${DEPLOYMENT}R${RESOURCE}_2026-12-21_1`, ENGINE, async () =>
        json({}, 503)
      )
    ).rejects.toThrow('Operaton answered 503');
  });
});

describe('referenceOf', () => {
  const service = 'https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/';
  test.each([
    [service, 'refers'],
    [null, 'none'],
    ['Camunda Modeler', 'other'],
  ])('a source %s: %s', (source, expected) =>
    expect(referenceOf({ source }, service)).toBe(expected)
  );
});
