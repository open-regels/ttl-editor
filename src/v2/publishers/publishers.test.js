import { afterEach, describe, expect, test, vi } from 'vitest';

import { setAuthState } from '../../testing/authState';
import { publicationMethods } from '../cprmv';
import answers from '../fixtures/cprmv-answers.json';
import { modulesFor, publishable } from '.';
import {
  backendUrl,
  checkDmn,
  cockpitOf,
  decisionKeys,
  engineOf,
  keyedId,
  mintId,
  publishDmn,
  readiness,
  resourceOf,
} from './iouOperaton';

const ENGINE = 'https://operaton.open-regels.nl/engine-rest';
const BACKEND = 'http://localhost:3001'; // setupTests.js
const instances = publicationMethods(answers.publicationMethods);
const operaton = instances.find((m) => m.id === 'operaton.open-regels.nl');

const json = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
/** A fetch that answers by URL: the first key the URL ends with. */
const answering = (table) =>
  vi.fn(async (url) => {
    const key = Object.keys(table).find((k) => url.endsWith(k));
    if (!key) throw new Error(`unexpected ${url}`);
    const answer = table[key];
    if (answer instanceof Error) throw answer;
    return answer;
  });

describe('which module publishes what', () => {
  test('each publication method gets the modules for the types in its chain', () => {
    expect(
      publishable(instances).map(({ instance, modules }) => [instance.id, modules.map((m) => m.id)])
    ).toEqual([
      ['repository-overheid-nl-bwb', ['bwb']],
      ['repository-overheid-nl-cvdr', ['cvdr']],
      ['dso', ['sttr']],
      ['operaton.open-regels.nl', ['iou-operaton']],
    ]);
  });

  test('a register is a publication method no module serves', () => {
    expect(modulesFor(instances.find((m) => m.id === 'roo-uri'))).toEqual([]);
  });

  test('the Operaton module serves the IOU method, not every Operaton', () => {
    expect(modulesFor({ chain: ['some-operaton', 'operaton', 'dmn13'] })).toEqual([]);
  });
});

describe('the IOU Operaton module', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('the server and its admin pages, from the location format', () => {
    expect(engineOf(operaton)).toBe(ENGINE);
    expect(engineOf({ locationFormat: 'https://x/other/{id}' })).toBeNull();
    expect(engineOf({})).toBeNull();
    expect(cockpitOf(ENGINE)).toBe('https://operaton.open-regels.nl/operaton/app/cockpit/');
  });

  test('the backend is the configured one; without configuration there is none', () => {
    expect(backendUrl()).toBe(BACKEND);
    vi.stubGlobal('__TTL_CONFIG__', undefined);
    expect(backendUrl()).toBeNull();
  });

  test('the CPRMV id, by the method’s format', () => {
    expect(
      mintId(operaton.idFormat, {
        deploymentid: 'd1',
        resourceid: 'r1',
        date: '2026-12-21',
        index: 1,
      })
    ).toBe('DMN1.3_d1Rr1_2026-12-21_1');
    expect(mintId('X_{nope}', {})).toBe('X_{nope}');
  });

  describe('whether it can publish', () => {
    const target = (url) => json({ success: true, data: { operatonUrl: url } });
    const offer = json({
      data: { testDeploy: { enabled: true, tenantId: 'TestOnly', ttlHours: 48 } },
    });

    test('ready: the backend publishes to the instance, which answers', async () => {
      const fetchImpl = answering({
        '/deploy-target': target(`${ENGINE}/`),
        '/deployment/count': json({ count: 1 }),
        '/deploy/options': offer,
      });
      expect(await readiness(operaton, fetchImpl)).toEqual({
        ready: true,
        engine: ENGINE,
        testDeploy: { enabled: true, tenantId: 'TestOnly', ttlHours: 48 },
      });
    });

    test('ready, without a test deploy where the tier offers none', async () => {
      const fetchImpl = answering({
        '/deploy-target': target(ENGINE),
        '/deployment/count': json({ count: 1 }),
        '/deploy/options': json({ data: { testDeploy: { enabled: false } } }),
      });
      expect(await readiness(operaton, fetchImpl)).toMatchObject({ ready: true, testDeploy: null });
    });

    test.each([
      [
        'no server',
        { label: 'X', locationFormat: 'https://x/{id}' },
        {},
        'X names no Operaton server.',
      ],
      [
        'another server',
        operaton,
        { '/deploy-target': target('http://localhost:8081/engine-rest') },
        `The editor's backend publishes to http://localhost:8081/engine-rest, not to ${ENGINE}.`,
      ],
      [
        'a backend that does not say',
        operaton,
        { '/deploy-target': json({}, 503) },
        'The editor’s backend does not say where it publishes.',
      ],
      [
        'a server that does not answer',
        operaton,
        { '/deploy-target': target(ENGINE), '/deployment/count': json({}, 401) },
        `${ENGINE} answered 401.`,
      ],
      [
        'no network',
        operaton,
        { '/deploy-target': new TypeError('Failed to fetch') },
        'It could not be reached: Failed to fetch.',
      ],
    ])('not ready: %s', async (_, instance, table, reason) => {
      expect(await readiness(instance, answering(table))).toMatchObject({ ready: false, reason });
    });

    test('not ready without a configured backend', async () => {
      vi.stubGlobal('__TTL_CONFIG__', undefined);
      expect(await readiness(operaton, answering({}))).toMatchObject({
        ready: false,
        reason: 'The editor has no backend configured (BACKEND_URL), so it cannot publish.',
      });
    });

    test('an answer that is not JSON counts as no answer', async () => {
      const fetchImpl = answering({
        '/deploy-target': { ok: true, status: 200, json: async () => JSON.parse('<') },
      });
      expect(await readiness(operaton, fetchImpl)).toMatchObject({ ready: false });
    });
  });

  test('the check is the backend’s', async () => {
    const fetchImpl = answering({
      '/v1/dmns/validate': json({ success: true, data: { valid: true, summary: { errors: 0 } } }),
    });
    expect(await checkDmn('<xml/>', fetchImpl)).toEqual({ valid: true, summary: { errors: 0 } });
    expect(fetchImpl).toHaveBeenCalledWith(`${BACKEND}/v1/dmns/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: '<xml/>' }),
    });
    await expect(
      checkDmn('<xml/>', answering({ '/validate': json({ detail: 'too big' }, 413) }))
    ).rejects.toThrow('too big');
  });

  describe('publishing', () => {
    afterEach(() =>
      setAuthState({ ready: true, signedIn: true, isAuthor: true, name: 'Test Author' })
    );
    const deployed = json({ success: true, data: { deploymentId: 'd1' } });

    test('an author publishes with the token', async () => {
      const fetchImpl = answering({ '/v1/dmns/deploy': deployed });
      expect(
        await publishDmn({ xml: '<x/>', filename: 'subsidie.dmn' }, { author: true, fetchImpl })
      ).toEqual({ deploymentId: 'd1', tenantId: null });
      expect(fetchImpl).toHaveBeenCalledWith(`${BACKEND}/v1/dmns/deploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-token' },
        body: JSON.stringify({ xml: '<x/>', deploymentName: 'subsidie', filename: 'subsidie.dmn' }),
      });
    });

    test('anyone else makes a test deploy, without a token', async () => {
      const fetchImpl = answering({
        '/v1/dmns/deploy': json({
          success: true,
          data: { deploymentId: 'd2', tenantId: 'TestOnly' },
        }),
      });
      expect(
        await publishDmn({ xml: '<x/>', filename: 'a.dmn' }, { author: false, fetchImpl })
      ).toEqual({ deploymentId: 'd2', tenantId: 'TestOnly' });
      expect(fetchImpl.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json' });
    });

    test('an author whose session lapsed is told, rather than test-deploying', async () => {
      setAuthState({ ready: true, signedIn: false, isAuthor: false });
      await expect(
        publishDmn({ xml: '<x/>', filename: 'a.dmn' }, { author: true, fetchImpl: answering({}) })
      ).rejects.toThrow('Your session has expired. Sign in again to publish.');
    });

    test.each([
      [json({}, 429), 'Too many test deploys from this address; try again later.'],
      [json({ detail: 'Decision key "x" already exists' }, 409), 'Decision key "x" already exists'],
      [json({}, 500), 'publishing failed (500)'],
    ])('says why it was not published', async (response, message) => {
      await expect(
        publishDmn(
          { xml: '<x/>', filename: 'a.dmn' },
          { author: false, fetchImpl: answering({ '/deploy': response }) }
        )
      ).rejects.toThrow(message);
    });
  });

  test('the DMN resource of a deployment', async () => {
    const resources = json([
      { id: 'r0', name: 'diagram.png' },
      { id: 'r1', name: 'subsidie.dmn' },
    ]);
    const fetchImpl = answering({ '/deployment/d1/resources': resources });
    expect(await resourceOf(ENGINE, 'd1', fetchImpl)).toBe('r1');
    await expect(
      resourceOf(ENGINE, 'd1', answering({ '/resources': json([{ id: 'r0', name: 'x.bpmn' }]) }))
    ).rejects.toThrow('deployment d1 holds no DMN');
    await expect(
      resourceOf(ENGINE, 'd1', answering({ '/resources': json({}, 404) }))
    ).rejects.toThrow('Operaton answered 404');
  });
});

describe('naming a DMN by a decision key', () => {
  const xml = `<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/">
    <decision id="p_tarief"/>
    <decision id="hoogte" name="Hoogte"><informationRequirement><requiredDecision href="#recht"/></informationRequirement></decision>
    <decision id="recht"/>
  </definitions>`;

  test('the decisions, their roots, and the key v1 would use', () => {
    expect(decisionKeys(xml)).toEqual({
      decisions: [
        { key: 'p_tarief', name: null, root: true },
        { key: 'hoogte', name: 'Hoogte', root: true },
        { key: 'recht', name: null, root: false },
      ],
      primary: 'hoogte',
    });
    expect(decisionKeys('<definitions/>')).toEqual({ decisions: [], primary: null });
  });

  const instance = { keyIdFormat: 'DMN1.3_{key}_{date}_{index}' };
  const answers = (definitions, deployment = { deploymentTime: '2026-12-21T10:00:00.000+0000' }) =>
    vi.fn(async (url) => ({
      ok: true,
      json: async () => (url.includes('decision-definition') ? definitions : deployment),
    }));

  test('the id from the deployment date and the decision\u2019s version in Operaton', async () => {
    const fetchImpl = answers([{ key: 'recht', version: 27 }]);
    expect(
      await keyedId(
        instance,
        'https://e/engine-rest',
        { deploymentId: 'd 1', key: 'recht' },
        fetchImpl
      )
    ).toBe('DMN1.3_recht_2026-12-21_27');
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://e/engine-rest/decision-definition?deploymentId=d%201&key=recht'
    );
    expect(fetchImpl).toHaveBeenCalledWith('https://e/engine-rest/deployment/d%201');
  });

  test('none without a key format or a key; an error when Operaton does not know it', async () => {
    const fetchImpl = answers([]);
    expect(await keyedId({}, 'e', { deploymentId: 'd', key: 'k' }, fetchImpl)).toBeNull();
    expect(await keyedId(instance, 'e', { deploymentId: 'd', key: null }, fetchImpl)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    await expect(
      keyedId(instance, 'e', { deploymentId: 'd', key: 'k' }, fetchImpl)
    ).rejects.toThrow('deployment d holds no decision k');
    const failing = vi.fn(async () => ({ ok: false, status: 500 }));
    await expect(keyedId(instance, 'e', { deploymentId: 'd', key: 'k' }, failing)).rejects.toThrow(
      'Operaton answered 500'
    );
  });
});
