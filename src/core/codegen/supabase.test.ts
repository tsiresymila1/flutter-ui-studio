import { describe, expect, it } from "vitest";
import { addConnection, addVariable, insertNode, removeConnection, setScaffoldPart } from "@/core/commands";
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

describe("Supabase query and realtime blocks", () => {
  const full = () => {
    const { doc: base, rows, email } = project();
    const doc = ok(addVariable(base, { name: "enabled", type: "bool", initial: false }));
    const enabled = (doc.state?.variables ?? []).find((v) => v.name === "enabled")?.id ?? "";
    return { doc, rows, email, enabled };
  };

  it("exports all account actions with only the fields each one needs", () => {
    const { doc: base, email } = project();
    const doc = withButton(base, [
      { type: "supabaseAuth", op: "magicLink", email: text("a@b.co") },
      { type: "supabaseAuth", op: "resetPassword", email: text("a@b.co") },
      { type: "supabaseAuth", op: "oauth", provider: "github" },
      { type: "supabaseAuth", op: "updateUser", data: text('{"name":"Ada"}') },
    ]);
    const code = home(doc);
    expect(code).toContain(".auth.signInWithOtp(email: 'a@b.co');");
    expect(code).toContain(".auth.resetPasswordForEmail('a@b.co');");
    expect(code).toContain(".auth.signInWithOAuth(OAuthProvider.github);");
    expect(code).toContain(".auth.updateUser(UserAttributes(data: jsonDecode('{\"name\":\"Ada\"}') as Map<String, dynamic>));");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    void email;
  });

  it("exports rich select filters, ordering, paging, upsert and column lists", () => {
    const { doc: base, rows } = project();
    const doc = withButton(base, [
      { type: "supabaseTable", op: "select", table: "todos", columns: "id,title", variableId: rows, filters: [
        { column: "age", op: "gte", value: { type: "value", value: 18 } },
        { column: "title", op: "ilike", value: text("%x%") },
        { column: "id", op: "in", value: text("1,2") },
        { column: "deleted", op: "is", value: { type: "value", value: "null" } },
      ], order: [{ column: "id", ascending: false }], limit: 10, offset: 5 },
      { type: "supabaseTable", op: "upsert", table: "todos", filters: [], data: text('{"id":1}'), onConflict: "id" },
    ]);
    const code = home(doc);
    for (const part of [
      ".select('id,title')", ".gte('age', 18)", ".ilike('title', '%x%')",
      ".inFilter('id', '1,2'.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList())",
      ".isFilter('deleted', null)", ".order('id', ascending: false)", ".range(5, 14)",
      ".upsert(jsonDecode('{\"id\":1}'), onConflict: 'id')",
    ]) expect(code, part).toContain(part);
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports rpc and Edge Function calls, optionally saving their result", () => {
    const { doc: base, rows } = project();
    const doc = withButton(base, [
      { type: "supabaseRpc", name: "get_total", args: text('{"user":"x"}'), variableId: rows, onError: [{ type: "snackbar", message: "RPC failed" }] },
      { type: "supabaseFunction", name: "send-mail", body: text('{"to":"a@b.co"}') },
    ]);
    const code = home(doc);
    expect(code).toContain("final result1 = await Supabase.instance.client.rpc('get_total', params: jsonDecode('{\"user\":\"x\"}') as Map<String, dynamic>?);");
    expect(code).toContain("jsonDecode('{\"user\":\"x\"}')");
    expect(code).toContain("await Supabase.instance.client.functions.invoke('send-mail', body: jsonDecode('{\"to\":\"a@b.co\"}'));");
    expect(code).toMatch(/try \{\n\s+final result1 = await[\s\S]*?\} catch \(_\) \{[\s\S]*?return;\n\s+\}/);
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports storage URLs and deletes", () => {
    const { doc: base, email } = project();
    const doc = withButton(base, [
      { type: "supabaseStorage", op: "publicUrl", bucket: "avatars", path: text("me.png"), into: email },
      { type: "supabaseStorage", op: "signedUrl", bucket: "avatars", path: text("me.png"), seconds: 600, into: email },
      { type: "supabaseStorage", op: "remove", bucket: "avatars", path: text("a.png,b.png") },
    ]);
    const code = home(doc);
    expect(code).toContain("ref.read(emailProvider.notifier).set(Supabase.instance.client.storage.from('avatars').getPublicUrl('me.png'));");
    expect(code).toContain("final url2 = await Supabase.instance.client.storage.from('avatars').createSignedUrl('me.png', 600);");
    expect(code).toContain("await Supabase.instance.client.storage.from('avatars').remove('a.png,b.png'.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList());");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("reads the current user into the chosen variables, without a context guard", () => {
    const { doc: base, email, enabled } = full();
    const doc = withButton(base, [{ type: "supabaseUser", idInto: email, emailInto: email, signedInInto: enabled }]);
    const code = home(doc);
    expect(code).toContain("final user1 = Supabase.instance.client.auth.currentUser;");
    expect(code).toContain("ref.read(emailProvider.notifier).set(user1?.id ?? '');");
    expect(code).toContain("ref.read(enabledProvider.notifier).set(user1 != null);");
    expect(code).not.toContain("if (!context.mounted) return;");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("keeps a JSON variable in sync with a realtime stream, stoppable from Dispose", () => {
    const { doc: base, rows } = project();
    const doc = ok(setScaffoldPart(
      withButton(base, [{ type: "supabaseStream", key: "todos", table: "todos", primaryKey: "id", filters: [{ column: "done", value: { type: "value", value: false } }], variableId: rows }]),
      base.screens[0].id, "onDispose", stepsToFlow([{ type: "supabaseStreamStop", key: "todos" }]),
    ));
    const f = files(doc);
    expect(f["lib/shared/supabase_streams.dart"]).toContain("void listenSupabaseStream<T>");
    expect(f["lib/shared/supabase_streams.dart"]).toContain("void stopSupabaseStream(String key)");
    const code = f["lib/features/home/presentation/home_screen.dart"];
    expect(code).toContain("import 'package:supabase_flutter/supabase_flutter.dart';");
    expect(code).toContain("listenSupabaseStream('todos', Supabase.instance.client.from('todos').stream(primaryKey: ['id']).eq('done', false), (rows1) {");
    expect(code).toContain("void dispose()");
    expect(code).toContain("stopSupabaseStream('todos');");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("validates the new blocks and their targets", () => {
    const { doc, rows, email, enabled } = full();
    expect(errors(doc, { type: "supabaseRpc", name: "get_total" })).toEqual([]);
    expect(errors(doc, { type: "supabaseRpc", name: "bad name" })[0]).toContain("not a table or column name");
    expect(errors(doc, { type: "supabaseFunction", name: "send-mail", variableId: email })[0]).toContain("not a JSON variable");
    expect(errors(doc, { type: "supabaseStorage", op: "publicUrl", bucket: "avatars", path: text("a.png"), into: rows })[0]).toContain("needs a text variable");
    expect(errors(doc, { type: "supabaseStorage", op: "remove", bucket: "bad bucket", path: text("a.png") })[0]).toContain("not a bucket name");
    expect(errors(doc, { type: "supabaseUser", idInto: email, signedInInto: enabled })).toEqual([]);
    expect(errors(doc, { type: "supabaseUser", signedInInto: email })[0]).toContain("yes/no variable");
    expect(errors(doc, { type: "supabaseUser" })[0]).toContain("at least one variable");
    const stream = (extra: Record<string, unknown>): Step => ({ type: "supabaseStream", key: "todos", table: "todos", filters: [], primaryKey: "id", variableId: rows, ...extra }) as Step;
    expect(errors(doc, stream({}))).toEqual([]);
    expect(errors(doc, stream({ variableId: email }))[0]).toContain("not a JSON variable");
    expect(errors(doc, stream({ key: "bad key" }))[0]).toContain("not valid");
    expect(errors(doc, stream({ filters: [{ column: "done", op: "ilike", value: text("x") }] }))[0]).toContain("does not support");
    expect(errors(doc, { type: "supabaseStreamStop", key: "bad key" })[0]).toContain("not valid");
    expect(errors(doc, { type: "supabaseTable", op: "upsert", table: "todos", filters: [{ column: "id", value: text("1") }], data: text("{}"), onConflict: "id" })[0]).toContain("takes no filters");
    expect(errors(doc, { type: "supabaseTable", op: "select", table: "todos", filters: [], variableId: rows, columns: "id;drop" })[0]).toContain("not a column list");
  });
});
