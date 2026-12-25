// An N3 store for the SHACL validator, and the RDFS step SHACL is run on (PLAN.md, phase 2).
// Kept apart from rdf.js: N3's store brings a stream library, and only the SHACL chunk,
// loaded when Check first runs, needs it.

import { DataFactory, Store } from 'n3';

import { rdf } from './rdf';

const { namedNode, quad } = DataFactory;
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';

/** A store (an RDF/JS DatasetCore) holding these quads. */
export const storeOf = (...quadLists) => {
  const store = new Store();
  for (const quads of quadLists) store.addQuads(quads);
  return store;
};

/**
 * The RDFS entailments SHACL is run on, added to the store until nothing new follows:
 * rdfs:domain and rdfs:range type the subjects and objects of a property, rdfs:subClassOf
 * passes a type up and rdfs:subPropertyOf a statement. pyshacl's `-i both` in
 * examples/v2/validate.sh does this and more; for CPRMV's own vocabulary this is the part
 * that counts (a catalog's isOutputOf target becomes a cpsv:PublicService through its range).
 */
export function inferRdfs(store) {
  const rule = (predicate) => store.getQuads(null, namedNode(`${RDFS}${predicate}`), null, null);
  let added = true;
  const add = (s, p, o) => {
    if (store.has(quad(s, p, o))) return;
    store.addQuad(s, p, o);
    added = true;
  };
  while (added) {
    added = false;
    for (const { subject: property, object: cls } of rule('domain'))
      for (const q of store.getQuads(null, property, null, null)) add(q.subject, rdf.type, cls);
    for (const { subject: property, object: cls } of rule('range'))
      for (const q of store.getQuads(null, property, null, null))
        if (q.object.termType !== 'Literal') add(q.object, rdf.type, cls);
    for (const { subject: sub, object: sup } of rule('subClassOf'))
      for (const q of store.getQuads(null, rdf.type, sub, null)) add(q.subject, rdf.type, sup);
    for (const { subject: sub, object: sup } of rule('subPropertyOf'))
      if (sup.termType === 'NamedNode')
        for (const q of store.getQuads(null, sub, null, null)) add(q.subject, sup, q.object);
  }
  return store;
}
