// The checks behind the v2 "Check" button (PLAN.md, 4.5), apart from SHACL, which
// phase 2 runs in the browser or through the backend (today: examples/v2/validate.sh).
//
// Each finding: { level: 'error' | 'warning' | 'info', tab, message }.

import { METHODS, rulesetById } from './fixtures/registry';
import { attachedRulesetIds, organisationOf, rulesetsOf } from './model';
import { LANGUAGES, PROCESSES } from './vocab';

const finding = (level, tab, message) => ({ level, tab, message });

function required(draft) {
  const out = [];
  if (!organisationOf(draft)) out.push(finding('error', 'service', 'Choose the organisation.'));
  if (!draft.slug?.trim()) out.push(finding('error', 'service', 'The service needs a short name.'));
  if (!draft.identifier?.trim())
    out.push(finding('error', 'service', 'The service needs an identifier.'));
  if (!draft.title.nl?.trim())
    out.push(finding('error', 'service', 'The service needs a Dutch title.'));
  if (!draft.description.nl?.trim())
    out.push(finding('error', 'service', 'The service needs a Dutch description.'));
  if (draft.themes.length === 0)
    out.push(finding('error', 'service', 'Choose at least one theme from the TOP list.'));
  for (const process of PROCESSES) {
    if (!draft.processes[process.key].description?.trim())
      out.push(
        finding('error', 'service', `${process.label} needs a description (CPSV-AP requires one).`)
      );
  }
  return out;
}

/** Principle 4: one version of a ruleset lineage per reference date. */
function oneVersionPerDate(draft) {
  const out = [];
  for (const process of PROCESSES) {
    const seen = new Map();
    for (const { id } of rulesetsOf(draft, process.key)) {
      const r = rulesetById(id);
      const key = `${r.lineage}@${r.validFrom}`;
      if (seen.has(key) && seen.get(key) !== id)
        out.push(
          finding(
            'error',
            'rulesets',
            `${process.label} has two versions of ${r.lineage} valid from ${r.validFrom}: ${seen.get(key)} and ${id}. Keep one.`
          )
        );
      seen.set(key, id);
    }
  }
  return out;
}

/** Principle 3: execution follows published rulesets only. */
function publishedInExecution(draft) {
  const produced = new Set(rulesetsOf(draft, 'contractManagement', 'produces').map((r) => r.id));
  return rulesetsOf(draft, 'execution')
    .map(({ id }) => rulesetById(id))
    .filter((r) => r.status !== 'published')
    .map((r) =>
      produced.has(r.id)
        ? finding(
            'warning',
            'rulesets',
            `${r.id} is a draft. Contract management produces it, so it is published together with the service.`
          )
        : finding(
            'error',
            'rulesets',
            `Execution follows ${r.id}, which is a draft that this service does not produce. Execution can only follow published rulesets.`
          )
    );
}

/** The PRA channel needs a decision model and an explanation per offered language. */
function praReadiness(draft) {
  const usesPra = draft.processes.execution.channels.some((c) => c.type === 'pra');
  if (!usesPra) return [];
  const followed = rulesetsOf(draft, 'execution')
    .map(({ id }) => rulesetById(id))
    .filter(Boolean);
  const out = [];
  if (!followed.some((r) => METHODS[r.method].kind === 'Decision model'))
    out.push(finding('error', 'channels', 'PRA channel: execution follows no decision model.'));
  const offered = Object.keys(draft.title).filter((l) => draft.title[l]?.trim());
  for (const lang of offered) {
    if (!followed.some((r) => METHODS[r.method].kind === 'Explanation' && r.language === lang))
      out.push(
        finding(
          'error',
          'channels',
          `PRA channel: no explanation in ${LANGUAGES[lang].label}, while the service has a title in it.`
        )
      );
  }
  if (!followed.some((r) => METHODS[r.method].kind === 'Q&A model'))
    out.push(
      finding('info', 'channels', 'PRA channel: a Q&A model is optional, and not attached.')
    );
  return out;
}

/** Coverage: what the echelon × process matrix would show as gaps. */
function coverage(draft) {
  const out = [];
  const attached = new Set(attachedRulesetIds(draft));
  for (const id of attached) {
    const r = rulesetById(id);
    for (const base of r.isBasedOn) {
      if (!attached.has(base))
        out.push(
          finding('warning', 'rulesets', `${id} is based on ${base}, which is not attached.`)
        );
    }
  }
  const org = draft.organisation;
  for (const { id, process } of draft.rulesets) {
    const r = rulesetById(id);
    if (process === 'execution' && r.owner !== org)
      out.push(
        finding(
          'info',
          'rulesets',
          `Execution follows ${id} from another organisation. Consider a local variant based on it.`
        )
      );
  }
  return out;
}

export function runChecks(draft) {
  return [
    ...required(draft),
    ...oneVersionPerDate(draft),
    ...publishedInExecution(draft),
    ...praReadiness(draft),
    ...coverage(draft),
  ];
}

/** Concepts that two rulesets name with different parameters, and no binding joins. */
export function unboundConcepts(draft) {
  const byConcept = new Map();
  for (const id of attachedRulesetIds(draft)) {
    for (const p of rulesetById(id).parameters) {
      if (!p.concept) continue;
      const names = byConcept.get(p.concept) ?? new Map();
      names.set(p.name, [...(names.get(p.name) ?? []), id]);
      byConcept.set(p.concept, names);
    }
  }
  return [...byConcept.entries()]
    .filter(([, names]) => names.size > 1)
    .map(([concept, names]) => ({ concept, names: [...names.keys()] }));
}
