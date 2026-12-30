// The life events a service is grouped by (CPSV-AP 3.2.0: cv:isGroupedBy, a cv:LifeEvent).
//
// The list is the editor's: life-events.json, taken over from the PRA (open-regels/pra,
// content/life-events, 13 December 2026), which gathered it from official publications. The
// 13 EU life events (http://data.europa.eu/ox8/life-event/) and, under them, the Dutch ones of
// rijksoverheid.nl's overview of life events. That overview is a web page, not a vocabulary,
// and TOOI defines no life events, so the Dutch ones keep the IRIs the PRA gave them (under
// open-regels.github.io/pra) for now. Titles in six languages; only the Dutch are reviewed.
// The icons are Tabler icon names, as the PRA shows them.

import LIST from './life-events.json';

export const LIFE_EVENTS = LIST.concepts;

const BY_IRI = new Map(LIFE_EVENTS.map((e) => [e.id, e]));

/** A life event of the list by its IRI, or null. */
export const lifeEventByIri = (iri) => BY_IRI.get(iri) ?? null;

/** Its title in `lang`, else the Dutch one; the IRI for one the list does not hold. */
export const lifeEventTitle = (iri, lang = 'nl') => {
  const e = lifeEventByIri(iri);
  return e ? (e.title[lang] ?? e.title.nl) : iri;
};

/**
 * The list as groups: each life event without a broader one (the EU ones, and a few Dutch
 * ones of their own), with the Dutch ones under it, in the list's order.
 */
export function lifeEventGroups(events = LIFE_EVENTS) {
  const groups = events.filter((e) => !e.broader).map((e) => ({ ...e, narrower: [] }));
  const byId = new Map(groups.map((g) => [g.id, g]));
  for (const e of events) if (e.broader) byId.get(e.broader)?.narrower.push(e);
  return groups;
}
