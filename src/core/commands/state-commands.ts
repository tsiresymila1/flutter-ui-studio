import { produce } from "immer";
import {
  STATE_PLACEHOLDER_PATTERN,
  STATE_VARIABLE_TYPES,
  countVariableUses,
  createId,
  defaultInitial,
  functionNameError,
  getVariable,
  projectVariableError,
  routingProblems,
  valueMatchesType,
  variablesOf,
  walkProjectNodes,
  type ProjectDocument,
  type StateScope,
  type StateVariable,
  type StateVariableType,
  type StateVariableValue,
} from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

export type NewVariable = { name: string; type: StateVariableType; initial?: StateVariableValue; scope?: StateScope; persist?: boolean };

function nameError(doc: ProjectDocument, name: string, exceptId?: string): string | null {
  const bad = functionNameError(name);
  if (bad) return bad;
  if (variablesOf(doc).some((v) => v.name === name && v.id !== exceptId)) return `A variable named "${name}" already exists`;
  return null;
}

function scopeError(doc: ProjectDocument, scope: StateScope): string | null {
  if (scope.type === "screen" && !doc.screens.some((s) => s.id === scope.screenId)) return "Screen not found";
  if (scope.type === "component" && !doc.components.some((c) => c.id === scope.componentId)) return "Component not found";
  return null;
}

export function addVariable(doc: ProjectDocument, args: NewVariable): CommandResult {
  const name = args.name.trim();
  const bad = nameError(doc, name);
  if (bad) return fail("invalid-props", bad);
  if (!STATE_VARIABLE_TYPES.includes(args.type)) return fail("invalid-props", "Unknown variable type");
  const initial = args.initial ?? defaultInitial(args.type);
  if (!valueMatchesType(args.type, initial)) return fail("invalid-props", `Initial value must be ${args.type === "int" ? "an" : "a"} ${args.type}`);
  const scope = args.scope ?? { type: "app" as const };
  const scopeProblem = scopeError(doc, scope);
  if (scopeProblem) return fail("not-found", scopeProblem);
  if (args.persist && scope.type !== "app") return fail("invalid-props", "Only global variables can be kept between launches");
  if (args.persist && args.type === "json") return fail("invalid-props", "A JSON variable cannot be kept between launches");
  const variable: StateVariable = { id: createId("variable"), name, type: args.type, initial, scope, ...(args.persist ? { persist: true } : {}) };
  const next = produce(doc, (d) => {
    d.state = { variables: [...(d.state?.variables ?? []), variable] };
  });
  return succeed(next, { label: "Add variable" });
}

/** Renaming also rewrites `{{state.old}}` placeholders; a type change needs an `initial` of the new type and an unused variable. */
export function updateVariable(doc: ProjectDocument, id: string, patch: { name?: string; type?: StateVariableType; initial?: StateVariableValue; scope?: StateScope; persist?: boolean }): CommandResult {
  const current = getVariable(doc, id);
  if (!current) return fail("not-found", "Variable not found");
  const name = patch.name === undefined ? current.name : patch.name.trim();
  if (name !== current.name) {
    const bad = nameError(doc, name, id);
    if (bad) return fail("invalid-props", bad);
  }
  const type = patch.type ?? current.type;
  if (type !== current.type) {
    if (patch.initial === undefined) return fail("invalid-props", "Give an initial value for the new type");
    const uses = countVariableUses(doc, current);
    if (uses > 0) return fail("in-use", `Variable is used ${uses} time${uses === 1 ? "" : "s"}; remove those uses before changing its type`);
  }
  const initial = patch.initial ?? current.initial;
  if (!valueMatchesType(type, initial)) return fail("invalid-props", `Initial value must be ${type === "int" ? "an" : "a"} ${type}`);
  const scope = patch.scope ?? current.scope;
  const scopeProblem = scopeError(doc, scope);
  if (scopeProblem) return fail("not-found", scopeProblem);

  const persist = scope.type === "app" && type !== "json" ? (patch.persist ?? current.persist ?? false) : false; // moving off the global scope (or to JSON) stops persisting
  if (patch.persist && type === "json") return fail("invalid-props", "A JSON variable cannot be kept between launches");
  if (patch.persist && scope.type !== "app") return fail("invalid-props", "Only global variables can be kept between launches");
  const next = produce(doc, (d) => {
    const v = d.state?.variables.find((x) => x.id === id);
    if (!v) return;
    if (persist) v.persist = true;
    else delete v.persist;
    const oldName = v.name;
    v.name = name;
    v.type = type;
    v.initial = initial;
    v.scope = scope;
    if (oldName !== name) {
      walkProjectNodes(d, (node) => {
        const rename = (text: string) => text.replace(STATE_PLACEHOLDER_PATTERN, (whole, n: string) => (n === oldName ? `{{state.${name}}}` : whole));
        if (node.type === "Text") node.props.text = rename(node.props.text);
        if (node.type === "Button") node.props.label = rename(node.props.label);
      });
    }
  });
  const scopeViolation = projectVariableError(next);
  if (scopeViolation) return fail("invalid-reference", scopeViolation);
  const routingViolation = routingProblems(next)[0];
  if (routingViolation) return fail("invalid-reference", routingViolation.message); // e.g. a guard reads this variable and it just left the global scope
  return succeed(next, { label: name !== current.name ? "Rename variable" : "Edit variable", coalesceKey: `var:${id}` });
}

export function deleteVariable(doc: ProjectDocument, id: string): CommandResult {
  const current = getVariable(doc, id);
  if (!current) return fail("not-found", "Variable not found");
  const uses = countVariableUses(doc, current);
  if (uses > 0) return fail("in-use", `Variable is used ${uses} time${uses === 1 ? "" : "s"}; remove those uses first`);
  return succeed(produce(doc, (d) => void (d.state = { variables: (d.state?.variables ?? []).filter((v) => v.id !== id) })), { label: "Delete variable" });
}
