// The v2 editor's RDF core (PLAN.md, phase 2), on N3.js: terms, a small builder for the
// triples the editor writes, Turtle in and out, and the RDFS step SHACL runs on.
//
// Everything the editor writes goes through here as quads; no Turtle is built as a string.
// The store and the RDFS step are in rdfStore.js: only SHACL needs them, and N3's store
// brings a stream library the rest of the editor can do without.

import { DataFactory, Parser, Writer } from 'n3';

import { NS } from './vocab';

const { namedNode, literal, blankNode, quad } = DataFactory;

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';

export const rdf = {
  type: namedNode(`${RDF}type`),
  first: namedNode(`${RDF}first`),
  rest: namedNode(`${RDF}rest`),
  nil: namedNode(`${RDF}nil`),
};

/**
 * A named node from a full IRI, or from a prefixed name with a prefix of vocab.js
 * (`dct:title`). Anything else, such as `logo.png`, is taken as it is: a relative IRI.
 */
export function n(value) {
  const match = /^([a-z]+):(.*)$/.exec(value);
  if (match && NS[match[1]] && !match[2].startsWith('//'))
    return namedNode(NS[match[1]] + match[2]);
  return namedNode(value);
}

/** A plain or language-tagged literal. */
export const lit = (value, lang) => literal(String(value), lang || undefined);

/** A typed literal, the datatype as a prefixed name: typed('2026-03-01', 'xsd:date'). */
export const typed = (value, datatype) => literal(String(value), n(datatype));

/** Collects the triples of one graph in the order they are added, which is the order written. */
export class Triples {
  constructor() {
    this.quads = [];
  }

  /** subject, predicate, and one object or a list of them; null, undefined and [] add nothing. */
  add(subject, predicate, objects) {
    const list = Array.isArray(objects) ? objects : [objects];
    for (const object of list) {
      if (object == null) continue;
      this.quads.push(quad(subject, predicate, object));
    }
    return this;
  }

  /** An RDF list of the items; returns its head (rdf:nil when empty). */
  list(items) {
    if (items.length === 0) return rdf.nil;
    const nodes = items.map(() => blankNode());
    nodes.forEach((node, i) => {
      this.add(node, rdf.first, items[i]);
      this.add(node, rdf.rest, nodes[i + 1] ?? rdf.nil);
    });
    return nodes[0];
  }

  /** A blank node with these [predicate, object] pairs; returns the node. */
  blank(pairs) {
    const node = blankNode();
    for (const [predicate, object] of pairs) this.add(node, predicate, object);
    return node;
  }
}

const key = (term) => `${term.termType}:${term.value}`;

const IND = '    ';
const PROBE_S = namedNode('urn:x-cpsv-editor:s');
const PROBE_P = namedNode('urn:x-cpsv-editor:p');
const PROBE = '<urn:x-cpsv-editor:s> <urn:x-cpsv-editor:p> ';

/**
 * One term as N3.js writes it with these prefixes: a prefixed name or <IRI>, an escaped
 * literal with its language or datatype. N3.js does all the encoding; this module only
 * lays the encoded terms out.
 */
function encoder(prefixes) {
  const writer = new Writer({ prefixes });
  return (term) => {
    if (term.equals(rdf.type)) return 'a';
    const line = writer.quadToString(PROBE_S, PROBE_P, term);
    return line.slice(PROBE.length, -' .\n'.length);
  };
}

/**
 * The quads of one section as Turtle, without prefix declarations, laid out as the
 * hand-written example: a block per subject, in the order it first appears, one predicate
 * per line, several objects aligned under each other. Lists are written as ( … ) and a
 * blank node used once as [ … ].
 */
function sectionTurtle(quads, prefixes) {
  const encode = encoder(prefixes);
  const bySubject = new Map();
  const uses = new Map();
  for (const q of quads) {
    if (!bySubject.has(key(q.subject))) bySubject.set(key(q.subject), []);
    bySubject.get(key(q.subject)).push(q);
    if (q.object.termType === 'BlankNode')
      uses.set(key(q.object), (uses.get(key(q.object)) ?? 0) + 1);
  }
  const isListNode = (term) =>
    term.termType === 'BlankNode' &&
    (bySubject.get(key(term)) ?? []).some((q) => q.predicate.equals(rdf.first));
  const inlined = (term) => term.termType === 'BlankNode' && uses.get(key(term)) === 1;

  const object = (term) => {
    if (term.equals(rdf.nil)) return '()';
    if (isListNode(term)) {
      const items = [];
      for (let node = term; !node.equals(rdf.nil);) {
        const own = bySubject.get(key(node));
        items.push(object(own.find((q) => q.predicate.equals(rdf.first)).object));
        node = own.find((q) => q.predicate.equals(rdf.rest)).object;
      }
      return `( ${items.join(' ')} )`;
    }
    if (inlined(term)) {
      const pairs = bySubject
        .get(key(term))
        .map((q) => `${encode(q.predicate)} ${object(q.object)}`);
      return `[ ${pairs.join(' ; ')} ]`;
    }
    return encode(term);
  };

  const blocks = [];
  for (const own of bySubject.values()) {
    const subject = own[0].subject;
    if (isListNode(subject) || inlined(subject)) continue;
    const predicates = new Map();
    for (const q of own) {
      const p = encode(q.predicate);
      if (!predicates.has(p)) predicates.set(p, []);
      predicates.get(p).push(object(q.object));
    }
    const lines = [...predicates].map(([p, objects]) => {
      const pad = ' '.repeat(IND.length + p.length + 1);
      return `${IND}${p} ${objects.join(` ,\n${pad}`)}`;
    });
    blocks.push(`${encode(subject)}\n${lines.join(' ;\n')} .\n`);
  }
  return blocks.join('\n');
}

/** @prefix lines for these prefixes of vocab.js. */
export const prefixLines = (names) =>
  names.map((p) => `@prefix ${`${p}:`.padEnd(14)}<${NS[p]}> .`).join('\n') + '\n';

/**
 * A Turtle file: prefix declarations, then each section ({ comment?, quads }) with its
 * comment lines above it. Comments carry what is not in the graph (yet), such as the
 * channel details that wait for decision D5.
 */
export function writeTurtle(sections, prefixNames) {
  const prefixes = Object.fromEntries(prefixNames.map((p) => [p, NS[p]]));
  const parts = [prefixLines(prefixNames)];
  for (const { comment, quads } of sections) {
    const lines = comment ? `${comment.replace(/^/gm, '# ')}\n` : '';
    const body = quads.length ? sectionTurtle(quads, prefixes) : '';
    if (lines || body) parts.push(lines && body ? `${lines}\n${body}` : lines + body);
  }
  return parts.join('\n');
}

/** The quads of a Turtle text. Relative IRIs resolve against `baseIRI` when one is given. */
export const parseTurtle = (text, baseIRI) => new Parser({ baseIRI }).parse(text);
