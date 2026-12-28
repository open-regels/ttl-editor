// Workflow C of the service model repository (PLAN.md, 6.4): a ruleset that is already deployed
// in Operaton, perhaps without a service context. The package records the deployment as the
// ruleset's source, and a check says whether the deployment refers to its service: Operaton
// keeps that in the deployment's `source`, which can be set only when a deployment is created.
//
// Operaton is only read here, through its REST API, which a browser may read. Setting the source
// means a redeploy through the LDE backend, which today passes no source on (PLAN.md, 6.4).

import { loadMethods, publicationMethods } from './cprmv';
import { engineOf } from './publishers/iouOperaton';

const DEPLOYMENT_ID = /^DMN1\.3_([0-9a-f-]{36})R([0-9a-f-]{36})_\d{4}-\d{2}-\d{2}_\d+$/;
const KEY_ID = /^DMN1\.3_(.+)_\d{4}-\d{2}-\d{2}_(\d+)$/;

/**
 * What a CPRMV id of a DMN in Operaton names: { deploymentId } for an id built on a deployment
 * (DMN1.3_{deploymentid}R{resourceid}_…), { key, version } for one built on a decision key
 * (DMN1.3_{key}_{date}_{index}, the index the decision's version), else null.
 */
export function deploymentRef(id) {
  const byDeployment = DEPLOYMENT_ID.exec(id ?? '');
  if (byDeployment) return { deploymentId: byDeployment[1] };
  const byKey = KEY_ID.exec(id ?? '');
  return byKey ? { key: byKey[1], version: Number(byKey[2]) } : null;
}

/** The REST API of the Operaton that the CPRMV API publishes DMNs from, or null. */
export async function operatonEngine(fetchImpl = fetch) {
  const instances = publicationMethods(await loadMethods(fetchImpl));
  const instance = instances.find((m) => m.chain.includes('operaton') && engineOf(m));
  return instance ? engineOf(instance) : null;
}

async function read(url, fetchImpl) {
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`Operaton answered ${response.status}`);
  return response.json();
}

/**
 * The deployment that holds a DMN, by its CPRMV id: { id, name, source, url }, `source` null
 * where none is set. Null for an id that names no deployment, or a decision Operaton does not
 * hold (any longer).
 */
export async function deploymentOf(rulesetId, engine, fetchImpl = fetch) {
  const ref = deploymentRef(rulesetId);
  if (!ref || !engine) return null;
  let { deploymentId } = ref;
  if (!deploymentId) {
    const definitions = await read(
      `${engine}/decision-definition?key=${encodeURIComponent(ref.key)}&version=${ref.version}`,
      fetchImpl
    );
    deploymentId = definitions[0]?.deploymentId;
    if (!deploymentId) return null;
  }
  const url = `${engine}/deployment/${encodeURIComponent(deploymentId)}`;
  const response = await fetchImpl(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Operaton answered ${response.status}`);
  const deployment = await response.json();
  return {
    id: deployment.id,
    name: deployment.name ?? null,
    source: deployment.source ?? null,
    url,
  };
}

/**
 * Whether a deployment refers to its service: 'refers' when its source is the service's IRI,
 * 'none' when it has no source, 'other' when it names something else.
 */
export function referenceOf(deployment, service) {
  if (deployment.source === service) return 'refers';
  return deployment.source ? 'other' : 'none';
}
