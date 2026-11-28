import { produce } from "immer";
import {
  FUNCTION_DOC_LIMIT,
  FUNCTION_IMPORT_LIMIT,
  functionParamsError,
  type FunctionParam,
  type FunctionValueType,
  createId,
  defaultFunctionBody,
  functionBodyError,
  functionImportError,
  functionNameError,
  functionsOf,
  getFunction,
  renameCalls,
  variablesOf,
  type ProjectDocument,
} from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

function nameError(doc: ProjectDocument, name: string, exceptId?: string): string | null {
  const bad = functionNameError(name);
  if (bad) return bad;
  if (functionsOf(doc).some((f) => f.name === name && f.id !== exceptId)) return `A function named "${name}" already exists`;
  if (variablesOf(doc).some((v) => `${v.name}Provider` === name)) return `"${name}" is the name of a state provider`;
  return null;
}

function importsError(imports: readonly string[]): string | null {
  if (imports.length > FUNCTION_IMPORT_LIMIT) return `At most ${FUNCTION_IMPORT_LIMIT} imports`;
  for (const uri of imports) {
    const bad = functionImportError(uri);
    if (bad) return bad;
  }
  return null;
}

export function addFunction(doc: ProjectDocument, args: { name: string; body?: string; imports?: string[] }): CommandResult {
  const name = args.name.trim();
  const bad = nameError(doc, name);
  if (bad) return fail(functionsOf(doc).some((f) => f.name === name) ? "duplicate-id" : "invalid-props", bad);
  const body = args.body ?? defaultFunctionBody(name);
  const bodyBad = functionBodyError(body);
  if (bodyBad) return fail("invalid-props", bodyBad);
  const importsBad = importsError(args.imports ?? []);
  if (importsBad) return fail("invalid-props", importsBad);
  const definition = { id: createId("function"), name, body, ...(args.imports?.length ? { imports: args.imports } : {}) };
  return succeed(produce(doc, (d) => void (d.functions = [...(d.functions ?? []), definition])), { label: "Add function" });
}

/**
 * The body, imports and signature are edited together or alone; a body that would break the generated file is refused.
 * `params: []` declares "no parameters"; `null` for `params`/`returns` goes back to inferring them from the call sites.
 */
export function updateFunction(
  doc: ProjectDocument,
  id: string,
  patch: { body?: string; imports?: string[]; params?: FunctionParam[] | null; returns?: FunctionValueType | "void" | null; returnsNullable?: boolean | null; doc?: string },
): CommandResult {
  if (!getFunction(doc, id)) return fail("not-found", "Function not found");
  if (patch.body !== undefined) {
    const bad = functionBodyError(patch.body);
    if (bad) return fail("invalid-props", bad);
  }
  if (patch.imports !== undefined) {
    const bad = importsError(patch.imports);
    if (bad) return fail("invalid-props", bad);
  }
  if (patch.params) {
    const bad = functionParamsError(patch.params);
    if (bad) return fail("invalid-props", bad);
  }
  if (patch.doc !== undefined && patch.doc.length > FUNCTION_DOC_LIMIT) return fail("invalid-props", `The description is longer than ${FUNCTION_DOC_LIMIT} characters`);
  const next = produce(doc, (d) => {
    const f = d.functions?.find((x) => x.id === id);
    if (!f) return;
    if (patch.params === null) delete f.params;
    else if (patch.params) f.params = patch.params;
    if (patch.returns === null) {
      delete f.returns;
      delete f.returnsNullable;
    } else if (patch.returns) f.returns = patch.returns;
    if (patch.returnsNullable === null) delete f.returnsNullable;
    else if (patch.returnsNullable !== undefined) f.returnsNullable = patch.returnsNullable;
    if (patch.doc !== undefined) {
      if (patch.doc.trim()) f.doc = patch.doc;
      else delete f.doc;
    }
    if (patch.body !== undefined) f.body = patch.body;
    if (patch.imports !== undefined) {
      if (patch.imports.length > 0) f.imports = patch.imports;
      else delete f.imports;
    }
  });
  return succeed(next, { label: "Edit function", coalesceKey: `fn:${id}` });
}

/** Renames the definition and every `call` action that uses the old name (widgets, scaffold, components, overrides). */
export function renameFunction(doc: ProjectDocument, id: string, name: string): CommandResult {
  const current = getFunction(doc, id);
  if (!current) return fail("not-found", "Function not found");
  const next = name.trim();
  if (next === current.name) return succeed(doc, { label: "Rename function" });
  const bad = nameError(doc, next, id);
  if (bad) return fail(functionsOf(doc).some((f) => f.name === next) ? "duplicate-id" : "invalid-props", bad);
  const result = produce(doc, (d) => {
    const f = d.functions?.find((x) => x.id === id);
    if (f) f.name = next;
    for (const s of d.screens) {
      renameCalls(s.root, current.name, next);
      renameCalls(s.scaffold, current.name, next);
    }
    for (const c of d.components) {
      renameCalls(c.root, current.name, next);
      renameCalls(c.variants, current.name, next);
    }
  });
  return succeed(result, { label: "Rename function", coalesceKey: `fn-name:${id}` });
}

/** Calls keep working: a function without a definition is exported as a TODO stub. */
export function deleteFunction(doc: ProjectDocument, id: string): CommandResult {
  if (!getFunction(doc, id)) return fail("not-found", "Function not found");
  return succeed(produce(doc, (d) => void (d.functions = (d.functions ?? []).filter((f) => f.id !== id))), { label: "Delete function" });
}
