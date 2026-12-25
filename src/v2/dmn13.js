// The parameters of a DMN 1.3 decision model, from the rule tree the CPRMV API gives for it
// (PLAN.md, 4.4 and phase 5). The API's dmn13 module turns each DMN XML element into a
// cprmv:Rule with an id and a text, and keeps little else: no element kind, no names, no types,
// no requirements (open-regels/cprmv#101). The editor never reads the DMN XML itself, so it
// takes what the tree allows:
//
// - a decision is a top-level part that is not one of DMN's other top-level elements;
// - an input is a decision table input, named by the text of its input expression;
// - an output is a decision table output, or a decision without a table; the API gives no
//   name for it, so its id stands in, marked as such;
// - a decision with no inputs and no requirements gives fixed values (constants);
// - a model without decision tables (literal expressions only) shows its input data as its
//   inputs, by id, as the API gives neither their names nor which decision uses them.
//
// The element kinds are read from the id prefixes the DMN modellers write (bpmn.io's
// defaults). Ids are the modeller's choice, so this holds only as far as they follow them;
// #101 asks for the kind as a property, and then this module reads that instead.

/** Top-level DMN elements that are not decisions. */
const INPUT_DATA = /^InputData_/;
const NOT_A_DECISION =
  /^(InputData|BusinessKnowledgeModel|KnowledgeSource|DecisionService|TextAnnotation|Association|ItemDefinition|Group)_/;
const TABLE = /^DecisionTable_/;
const INPUT = /^(Input|InputClause)_/;
const OUTPUT = /^(Output|OutputClause)_/;
const EXPRESSION = /^(InputExpression|LiteralExpression)_/;
const REQUIREMENT = /^(InformationRequirement|KnowledgeRequirement)_/;

const partsOf = (rule, pattern) => (rule.parts ?? []).filter((p) => pattern.test(p.id));

/** The decisions of the model: its top-level rules that are decisions. */
export const decisionsOf = (rules) =>
  rules.filter((r) => r.id && !NOT_A_DECISION.test(r.id) && (r.parts ?? []).length > 0);

/**
 * The parameters of a decision model, each once:
 * { name, role: 'input' | 'output' | 'constant', type, concept, decisions, named }.
 * `named` is false where the id stands in for a name the API does not give; `type` and
 * `concept` are null, as the API gives neither (#101).
 */
export function dmnParameters(rules) {
  const params = new Map();
  const add = (name, role, decision, named) => {
    const key = `${role} ${name}`;
    const p = params.get(key) ?? { name, role, type: null, concept: null, decisions: [], named };
    if (!p.decisions.includes(decision)) p.decisions.push(decision);
    params.set(key, p);
  };
  for (const decision of decisionsOf(rules)) {
    const tables = partsOf(decision, TABLE);
    const inputs = tables.flatMap((t) => partsOf(t, INPUT));
    const constant = inputs.length === 0 && partsOf(decision, REQUIREMENT).length === 0;
    for (const input of inputs) {
      const expression = partsOf(input, EXPRESSION)[0]?.own;
      add(expression || input.id, 'input', decision.id, Boolean(expression));
    }
    const outputs = tables.flatMap((t) => partsOf(t, OUTPUT));
    if (outputs.length === 0)
      add(decision.id, constant ? 'constant' : 'output', decision.id, false);
    for (const output of outputs)
      add(output.id, constant ? 'constant' : 'output', decision.id, false);
  }
  if (![...params.values()].some((p) => p.role === 'input'))
    for (const data of rules.filter((r) => INPUT_DATA.test(r.id))) {
      const p = {
        name: data.id,
        role: 'input',
        type: null,
        concept: null,
        decisions: [],
        named: false,
      };
      params.set(`input ${data.id}`, p);
    }
  return [...params.values()];
}
