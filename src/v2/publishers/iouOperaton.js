// The Operaton publisher module of an IOU environment (PLAN.md, 4.7, phase 4b): upload a DMN 1.3
// file, check it and publish it in the IOU's Operaton, through the Linked Data Explorer's
// backend, as v1's DMN tab does. It serves the CPRMV method iou-operaton, "Operaton as
// repository in an IOU environment", and so every instance built on it, such as
// operaton.open-regels.nl: publishing through the LDE is what makes it IOU-specific. A plain
// Operaton would need a module of its own.
//
// The backend deploys to its own Operaton only, never to one the caller names, so an instance is
// offered only when that is the instance's server. Publishing for real needs the realm role
// lde-author; signed out, the backend makes a test deploy where its tier allows one.
// The LDE backend is used as it is: nothing in the LDE repository changes for v2 (PLAN.md, D14).

import { getConfig } from '../../config';
import { authHeaders } from '../../utils/auth';
import { extractPrimaryDecisionKey } from '../../utils/dmnHelpers';
import { getProblemDetail } from '../../utils/problem';

export const IOU_OPERATON = {
  id: 'iou-operaton',
  serves: 'iou-operaton',
  label: 'Operaton in the IOU: upload, check and publish a DMN 1.3 decision model',
};

/** The instance's Operaton REST API, from its location format (…/engine-rest/deployment/…). */
export const engineOf = (instance) =>
  /^(https?:\/\/[^/]+\/engine-rest)\//.exec(instance.locationFormat ?? '')?.[1] ?? null;

/** The server's admin pages, for anything more than publishing (PLAN.md, 4.7). */
export const cockpitOf = (engine) => engine.replace(/\/engine-rest$/, '/operaton/app/cockpit/');

/** The LDE backend the editor is configured with, or null when it is not configured. */
export function backendUrl() {
  try {
    return getConfig().backendUrl;
  } catch {
    return null;
  }
}

const read = async (response) => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

/**
 * Whether this editor can publish to the instance: { ready, reason, engine, testDeploy }. Ready
 * when the backend is configured and deploys to the instance's server, and that server answers.
 * `testDeploy` is the backend's offer for a signed-out user ({ tenantId, ttlHours }), or null.
 */
export async function readiness(instance, fetchImpl = fetch) {
  const engine = engineOf(instance);
  if (!engine) return { ready: false, reason: `${instance.label} names no Operaton server.` };
  const backend = backendUrl();
  if (!backend)
    return {
      ready: false,
      engine,
      reason: 'The editor has no backend configured (BACKEND_URL), so it cannot publish.',
    };
  try {
    const target = await read(await fetchImpl(`${backend}/v1/dmns/process/deploy-target`));
    const deploysTo = target?.data?.operatonUrl?.replace(/\/$/, '');
    if (deploysTo !== engine)
      return {
        ready: false,
        engine,
        reason: deploysTo
          ? `The editor's backend publishes to ${deploysTo}, not to ${engine}.`
          : 'The editor\u2019s backend does not say where it publishes.',
      };
    const reach = await fetchImpl(`${engine}/deployment/count`);
    if (!reach.ok) return { ready: false, engine, reason: `${engine} answered ${reach.status}.` };
    const options = await read(await fetchImpl(`${backend}/v1/dmns/deploy/options`));
    const offer = options?.data?.testDeploy;
    return { ready: true, engine, testDeploy: offer?.enabled ? offer : null };
  } catch (error) {
    return { ready: false, engine, reason: `It could not be reached: ${error.message}.` };
  }
}

/**
 * The LDE backend's check of a DMN (POST /v1/dmns/validate): { valid, summary: { errors,
 * warnings, infos }, layers }. Throws with the backend's own words when it refuses.
 */
export async function checkDmn(xml, fetchImpl = fetch) {
  const response = await fetchImpl(`${backendUrl()}/v1/dmns/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: xml }),
  });
  const body = await read(response);
  if (!response.ok || !body?.success)
    throw new Error(getProblemDetail(body, `the check failed (${response.status})`));
  return body.data;
}

/**
 * Publish a DMN (POST /v1/dmns/deploy): an author's deploy with the token, otherwise the test
 * deploy. Gives { deploymentId, tenantId }.
 */
export async function publishDmn({ xml, filename }, { author, fetchImpl = fetch }) {
  const token = author ? await authHeaders() : {};
  // A lapsed session would otherwise turn the author's deploy into an anonymous test deploy.
  if (author && !token.Authorization)
    throw new Error('Your session has expired. Sign in again to publish.');
  const response = await fetchImpl(`${backendUrl()}/v1/dmns/deploy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...token },
    body: JSON.stringify({ xml, deploymentName: filename.replace(/\.dmn$/i, ''), filename }),
  });
  if (response.status === 429)
    throw new Error('Too many test deploys from this address; try again later.');
  const body = await read(response);
  if (!response.ok || !body?.success)
    throw new Error(getProblemDetail(body, `publishing failed (${response.status})`));
  return { deploymentId: body.data.deploymentId, tenantId: body.data.tenantId ?? null };
}

/** The id of the DMN resource in a deployment, which the CPRMV id needs. */
export async function resourceOf(engine, deploymentId, fetchImpl = fetch) {
  const response = await fetchImpl(`${engine}/deployment/${deploymentId}/resources`);
  if (!response.ok) throw new Error(`Operaton answered ${response.status}`);
  const resource = (await response.json()).find((r) => /\.dmn$/i.test(r.name));
  if (!resource) throw new Error(`deployment ${deploymentId} holds no DMN`);
  return resource.id;
}

/**
 * The CPRMV id of the publication, by the instance's publication-id-format, today
 * DMN1.3_{deploymentid}R{resourceid}_{date}_{index}: two generated ids that change with every
 * redeploy (PLAN.md, section 7, item 10, asks for one built on the decision key).
 */
export const mintId = (format, values) =>
  format.replace(/\{(\w+)\}/g, (whole, key) => String(values[key] ?? whole));

/**
 * The decisions of the DMN being published, from the file itself: { decisions, primary }. Each
 * decision is { key, name, root }; a root is a decision no other decision requires. `primary` is
 * the key v1's DMN tab and the LDE would use (utils/dmnHelpers.js): the first root, skipping p_*
 * constants. Any decision key names the whole model in the CPRMV API, so which one does is the
 * publisher's choice (open-regels/cprmv#101); the author can pick another.
 */
export function decisionKeys(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const elements = [...doc.getElementsByTagNameNS('*', 'decision')];
  const required = new Set(
    elements.flatMap((d) =>
      [...d.getElementsByTagNameNS('*', 'requiredDecision')].map((r) =>
        (r.getAttribute('href') ?? '').replace(/^#/, '')
      )
    )
  );
  const decisions = elements
    .map((d) => ({
      key: d.getAttribute('id') ?? '',
      name: d.getAttribute('name') || null,
      root: !required.has(d.getAttribute('id')),
    }))
    .filter((d) => d.key);
  return { decisions, primary: decisions.length ? extractPrimaryDecisionKey(xml) || null : null };
}

/**
 * The CPRMV id of a published DMN by its decision key, as the instance's key-id-format writes it
 * (DMN1.3_{key}_{date}_{index}): the deployment's date and the decision's version in Operaton.
 * Null where the instance has no key format, so the deployment-based id is used instead.
 */
export async function keyedId(instance, engine, { deploymentId, key }, fetchImpl = fetch) {
  if (!instance.keyIdFormat || !key) return null;
  const [definitions, deployment] = await Promise.all(
    [
      `${engine}/decision-definition?deploymentId=${encodeURIComponent(deploymentId)}&key=${encodeURIComponent(key)}`,
      `${engine}/deployment/${encodeURIComponent(deploymentId)}`,
    ].map(async (url) => {
      const response = await fetchImpl(url);
      if (!response.ok) throw new Error(`Operaton answered ${response.status}`);
      return response.json();
    })
  );
  const definition = definitions.find((d) => d.key === key);
  if (!definition) throw new Error(`deployment ${deploymentId} holds no decision ${key}`);
  return mintId(instance.keyIdFormat, {
    key,
    date: String(deployment.deploymentTime).slice(0, 10),
    index: definition.version,
  });
}
