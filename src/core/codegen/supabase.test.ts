import { describe, expect, it } from "vitest";
import { addConnection, addVariable, insertNode, removeConnection } from "@/core/commands";
import { connectionSecrets, createProject, createWidgetNode, flowErrors, stepsToFlow, supabaseEnvKey, connectionsOf, type ProjectDocument, type Step, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const button = (steps: Step[]): WidgetNode => {
  const n = createWidgetNode("Button") as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, onPressed: { type: "flow", steps } } } as unknown as WidgetNode;
};
const text = (value: string) => ({ type: "value", value }) as const;
const files = (doc: ProjectDocument) => Object.fromEntries(generateDart(doc, { project: true }).files.map((f) => [f.path, f.content]));

function project(): { doc: ProjectDocument; rows: string; email: string } {
  let doc = ok(addVariable(createProject("Sb"), { name: "rows", type: "json", initial: "null" }));
  doc = ok(addVariable(doc, { name: "email", type: "string", initial: "" }));
  doc = ok(addConnection(doc, { name: "supabase", baseUrl: "https://abc.supabase.co", kind: "supabase" }));
  const [rows, email] = (doc.state?.variables ?? []).map((v) => v.id);
  return { doc, rows, email };
}
const withButton = (base: ProjectDocument, steps: Step[]) => ok(insertNode(base, { parentId: base.screens[0].root.id, node: button(steps) }));
const home = (doc: ProjectDocument) => files(doc)["lib/features/home/presentation/home_screen.dart"];
const errors = (doc: ProjectDocument, step: Step) => flowErrors(doc, stepsToFlow([step]), { owner: { screenId: doc.screens[0].id }, event: "none" });

describe("Supabase connection export", () => {
  it("initialises Supabase in main.dart, reads the anon key from --dart-define and never stores it", () => {
    const { doc } = project();
    const f = files(doc);
    expect(f["lib/main.dart"]).toContain("import 'package:supabase_flutter/supabase_flutter.dart';");
    expect(f["lib/main.dart"]).toContain("import 'env.dart';");
    expect(f["lib/main.dart"]).toContain("Future<void> main() async {");
    expect(f["lib/main.dart"]).toContain("WidgetsFlutterBinding.ensureInitialized();");
    expect(f["lib/main.dart"]).toContain("await Supabase.initialize(url: 'https://abc.supabase.co', publishableKey: Env.supabaseAnonKey);");
    expect(f["lib/env.dart"]).toContain("static const String supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY');");
    expect(f["pubspec.yaml"]).toContain("  supabase_flutter: ^2.15.0");
    expect(f["pubspec.yaml"]).not.toContain("  http:");
    expect(f["lib/api.dart"]).toBeUndefined();
    expect(f["README.md"]).toContain("--dart-define=SUPABASE_ANON_KEY=...");
    expect(JSON.stringify(doc)).not.toContain("SUPABASE_ANON_KEY");
    expect(connectionSecrets(doc)).toEqual([{ key: supabaseEnvKey(connectionsOf(doc)[0]), field: "supabaseAnonKey", connection: "supabase", label: "anon key" }]);
  });

  it("a project without a Supabase connection keeps the plain main and no Supabase package", () => {
    const f = files(createProject("Plain"));
    expect(f["lib/main.dart"]).toContain("void main() => runApp(const App());");
    expect(f["pubspec.yaml"]).not.toContain("supabase_flutter");
  });
});

describe("Supabase blocks", () => {
  it("export account calls with an error branch that stops the flow", () => {
    const { doc: base, email } = project();
    const doc = withButton(base, [
      { type: "supabaseAuth", op: "signUp", email: { type: "variable", variableId: email }, password: text("secret"), onError: [{ type: "snackbar", message: "Failed" }] },
      { type: "supabaseAuth", op: "signIn", email: text("a@b.co"), password: text("pw") },
      { type: "supabaseAuth", op: "signOut" },
    ]);
    const code = home(doc);
    expect(code).toContain("import 'package:supabase_flutter/supabase_flutter.dart';");
    expect(code).toMatch(/try \{\n\s+await Supabase\.instance\.client\.auth\.signUp\(email: ref\.read\(emailProvider\), password: 'secret'\);\n\s+\} catch \(_\) \{[\s\S]*?return;\n\s+\}/);
    expect(code).toContain("await Supabase.instance.client.auth.signInWithPassword(email: 'a@b.co', password: 'pw');");
    expect(code).toContain("await Supabase.instance.client.auth.signOut();");
    expect(code).toContain("if (!context.mounted) return;");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("export table operations with equality filters; select fills a JSON variable", () => {
    const { doc: base, rows, email } = project();
    const doc = withButton(base, [
      { type: "supabaseTable", op: "select", table: "todos", filters: [{ column: "owner", value: { type: "variable", variableId: email } }, { column: "done", value: { type: "value", value: false } }], variableId: rows },
      { type: "supabaseTable", op: "insert", table: "todos", filters: [], data: text('{"title":"x"}') },
      { type: "supabaseTable", op: "update", table: "todos", filters: [{ column: "id", value: { type: "value", value: 3 } }], data: text('{"done":true}') },
      { type: "supabaseTable", op: "delete", table: "todos", filters: [{ column: "id", value: { type: "value", value: 3 } }], onError: [{ type: "snackbar", message: "No" }] },
    ]);
    const code = home(doc);
    expect(code).toContain("final rows1 = await Supabase.instance.client.from('todos').select().eq('owner', ref.read(emailProvider)).eq('done', false);");
    expect(code).toMatch(/rows1\);/);
    expect(code).toContain(`await Supabase.instance.client.from('todos').insert(jsonDecode('{"title":"x"}'));`);
    expect(code).toContain(`await Supabase.instance.client.from('todos').update(jsonDecode('{"done":true}') as Map<String, dynamic>).eq('id', 3);`);
    expect(code).toContain("await Supabase.instance.client.from('todos').delete().eq('id', 3);");
    expect(code).toContain("import 'dart:convert';");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("validates connection, credentials, table, filters, data and target variable", () => {
    const { doc, rows, email } = project();
    expect(errors(doc, { type: "supabaseAuth", op: "signIn", email: text("a"), password: text("b") })).toEqual([]);
    expect(errors(doc, { type: "supabaseAuth", op: "signIn", email: text("a") })[0]).toContain("password needs a value");
    expect(errors(doc, { type: "supabaseAuth", op: "signIn", email: { type: "value", value: 5 }, password: text("b") })[0]).toContain("email must be text");
    expect(errors(doc, { type: "supabaseAuth", op: "signOut", email: text("a") })[0]).toContain("takes no email");
    expect(errors(createProject("None"), { type: "supabaseAuth", op: "signOut" })[0]).toContain("Supabase connection");

    const table = (extra: Record<string, unknown>): Step => ({ type: "supabaseTable", op: "select", table: "todos", filters: [], variableId: rows, ...extra }) as Step;
    expect(errors(doc, table({}))).toEqual([]);
    expect(errors(doc, table({ table: "to-dos" }))[0]).toContain("not a table or column name");
    expect(errors(doc, table({ filters: [{ column: "a b", value: text("1") }] }))[0]).toContain("not a table or column name");
    expect(errors(doc, table({ filters: [{ column: "id", value: text("1") }, { column: "id", value: text("2") }] }))[0]).toContain("listed twice");
    expect(errors(doc, table({ variableId: undefined }))[0]).toContain("needs a JSON variable");
    expect(errors(doc, table({ variableId: email }))[0]).toContain("not a JSON variable");
    expect(errors(doc, table({ op: "delete", variableId: undefined }))[0]).toContain("at least one filter");
    expect(errors(doc, table({ op: "update", variableId: undefined, filters: [{ column: "id", value: text("1") }] }))[0]).toContain("needs the data");
    expect(errors(doc, table({ op: "insert", variableId: undefined, data: text("{}"), filters: [{ column: "id", value: text("1") }] }))[0]).toContain("no filters");
    expect(errors(doc, table({ op: "insert", variableId: undefined, data: { type: "value", value: 1 } }))[0]).toContain("must be JSON text");
    expect(errors(doc, table({ data: text("{}") }))[0]).toContain("takes no data");
  });

  it("refuses to remove the Supabase connection while a Supabase block uses it", () => {
    const { doc: base } = project();
    const doc = withButton(base, [{ type: "supabaseAuth", op: "signOut" }]);
    const id = connectionsOf(doc)[0].id;
    expect(removeConnection(doc, id)).toMatchObject({ ok: false, error: { code: "in-use" } });
    expect(removeConnection(base, id).ok).toBe(true);
  });
});
