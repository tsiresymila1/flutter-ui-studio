import { describe, expect, it } from "vitest";
import { addGuard, addScreen, addVariable, deleteGuard, deleteScreen, deleteVariable, moveGuard, renameScreen, setRoutingScreen, setScreenRoute, updateGuard, updateVariable } from "@/core/commands";
import { createProject, validateInvariants, type Condition, type ProjectDocument } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const file = (doc: ProjectDocument, path: string) => generateDart(doc, { project: true }).files.find((f) => f.path === path)?.content ?? "";

/** Home, Login and Profile screens and a persisted global `isLoggedIn` flag. */
const app = () => {
  let doc = createProject("Routes");
  doc = ok(renameScreen(doc, doc.screens[0].id, "Home"));
  doc = ok(addScreen(doc, { name: "Login" }));
  doc = ok(addScreen(doc, { name: "Profile" }));
  doc = ok(addVariable(doc, { name: "isLoggedIn", type: "bool", initial: false, persist: true }));
  return doc;
};
const ids = (d: ProjectDocument) => ({ home: d.screens[0].id, login: d.screens[1].id, profile: d.screens[2].id, flag: d.state?.variables[0].id ?? "" });

describe("route guards", () => {
  const guarded = () => {
    let doc = app();
    const { login, flag } = ids(doc);
    doc = ok(addGuard(doc, { name: "Signed in only", redirectTo: login }));
    const condition: Condition = { type: "compare", left: { type: "variable", variableId: flag }, op: "eq", right: { type: "value", value: false } };
    return ok(updateGuard(doc, doc.routing?.guards[0].id ?? "", { condition }));
  };

  it("starts valid, with the first global yes/no variable as its condition", () => {
    const base = app();
    const doc = ok(addGuard(base, { redirectTo: ids(base).login }));
    const c = doc.routing?.guards[0].condition as Extract<Condition, { type: "compare" }>;
    expect(c.left.type).toBe("variable");
    expect(validateInvariants(doc)).toEqual([]);
  });

  it("exports the router as a provider whose redirect reads the variable and refreshes when it changes", () => {
    const router = file(guarded(), "lib/core/router/app_router.dart");
    expect(router).toContain("final routerProvider = Provider<GoRouter>((ref) {");
    expect(router).toContain("ref.listen(isLoggedInProvider, (_, __) => refresh.value++);");
    expect(router).toContain("refreshListenable: refresh,");
    expect(router).toContain("final path = state.fullPath;\n      if (path == null) return null;");
    expect(router).toContain("if (path != '/login' && (ref.read(isLoggedInProvider) == false)) return '/login';");
    expect(router).toContain("import '../../shared/state/app_state.dart';");
    expect(router).not.toContain("final GoRouter appRouter");
    expect(file(guarded(), "lib/app.dart")).toContain("routerConfig: ref.watch(routerProvider),");
    expect(file(guarded(), "lib/app.dart")).toContain("child: Consumer(");
  });

  it("scopes a guard to some screens, or to every screen but some", () => {
    let doc = guarded();
    const { home, login, profile } = ids(doc);
    const g = doc.routing?.guards[0].id ?? "";
    doc = ok(updateGuard(doc, g, { scope: { mode: "only", screenIds: [profile] } }));
    expect(file(doc, "lib/core/router/app_router.dart")).toContain("path != '/login' && {'/profile'}.contains(path) && (");
    doc = ok(updateGuard(doc, g, { scope: { mode: "except", screenIds: [home] } }));
    expect(file(doc, "lib/core/router/app_router.dart")).toContain("&& !{'/'}.contains(path) && (");
    expect(login).toBeTruthy();
  });

  it("checks guards in order and can be reordered", () => {
    let doc = guarded();
    const { profile } = ids(doc);
    doc = ok(addGuard(doc, { name: "Second", redirectTo: profile }));
    expect(doc.routing?.guards.map((g) => g.name)).toEqual(["Signed in only", "Second"]);
    doc = ok(moveGuard(doc, doc.routing?.guards[1].id ?? "", -1));
    expect(doc.routing?.guards.map((g) => g.name)).toEqual(["Second", "Signed in only"]);
    expect(moveGuard(doc, doc.routing?.guards[0].id ?? "", -1)).toMatchObject({ ok: false });
  });

  it("refuses conditions the router cannot evaluate, and redirects that loop or need parameters", () => {
    const doc = guarded();
    const g = doc.routing?.guards[0].id ?? "";
    const { login, home, profile } = ids(doc);
    const screenVar = ok(addVariable(doc, { name: "local", type: "bool", initial: false, scope: { type: "screen", screenId: home } }));
    const local: Condition = { type: "compare", left: { type: "variable", variableId: screenVar.state?.variables[1].id ?? "" }, op: "eq", right: { type: "value", value: true } };
    expect(updateGuard(screenVar, g, { condition: local })).toMatchObject({ ok: false });
    expect(updateGuard(doc, g, { condition: { type: "compare", left: { type: "event" }, op: "eq", right: { type: "value", value: 1 } } })).toMatchObject({ ok: false });
    expect(updateGuard(doc, g, { condition: { type: "compare", left: { type: "value", value: 1 }, op: "eq", right: { type: "value", value: "x" } } })).toMatchObject({ ok: false });
    expect(updateGuard(doc, g, { scope: { mode: "only", screenIds: [login] } })).toMatchObject({ ok: false }); // covers only its own target
    const withParam = ok(setScreenRoute(doc, profile, "/profile/:id"));
    expect(updateGuard(withParam, g, { redirectTo: profile })).toMatchObject({ ok: false });
  });

  it("a guard keeps its variable alive, and the variable cannot leave the global scope", () => {
    const doc = guarded();
    const { flag, home } = ids(doc);
    expect(deleteVariable(doc, flag)).toMatchObject({ ok: false });
    expect(updateVariable(doc, flag, { scope: { type: "screen", screenId: home } })).toMatchObject({ ok: false });
  });

  it("deleting a screen removes the guards that sent users there and the 404/error picks", () => {
    let doc = guarded();
    const { login, profile } = ids(doc);
    doc = ok(setRoutingScreen(doc, "notFound", profile));
    doc = ok(setRoutingScreen(doc, "error", profile));
    const afterProfile = ok(deleteScreen(doc, profile));
    expect(afterProfile.routing?.notFoundScreenId).toBeUndefined();
    expect(afterProfile.routing?.guards).toHaveLength(1);
    const afterLogin = ok(deleteScreen(doc, login));
    expect(afterLogin.routing?.guards ?? []).toHaveLength(0);
    expect(validateInvariants(afterLogin)).toEqual([]);
    const one = guarded();
    expect(ok(deleteGuard(one, one.routing?.guards[0].id ?? "")).routing).toBeUndefined();
  });

  it("needs a second screen", () => {
    expect(addGuard(createProject("One"))).toMatchObject({ ok: false });
  });
});

describe("404 and error screens", () => {
  it("shows the 404 screen from the router and the error screen in place of the build-error widget", () => {
    let doc = app();
    const { login, profile } = ids(doc);
    doc = ok(setRoutingScreen(doc, "notFound", login));
    doc = ok(setRoutingScreen(doc, "error", profile));
    expect(file(doc, "lib/core/router/app_router.dart")).toContain("errorBuilder: (context, state) => const LoginScreen(),");
    const main = file(doc, "lib/main.dart");
    expect(main).toContain("import 'package:flutter/foundation.dart' show kReleaseMode;");
    expect(main).toContain("if (kReleaseMode) ErrorWidget.builder = (FlutterErrorDetails details) => const ProfileScreen();");
    expect(main).toContain("await Persistence.load();");
    expect(file(doc, "lib/core/router/app_router.dart")).toContain("final GoRouter appRouter = GoRouter("); // no guards: still a plain global
  });

  it("refuses a screen that needs route parameters, and can be cleared", () => {
    let doc = app();
    const { profile } = ids(doc);
    doc = ok(setRoutingScreen(doc, "notFound", profile));
    expect(ok(setRoutingScreen(doc, "notFound", undefined)).routing).toBeUndefined();
    expect(setScreenRoute(doc, profile, "/profile/:id")).toMatchObject({ ok: false }); // it is the 404 screen now
    const plain = app();
    const withParam = ok(setScreenRoute(plain, ids(plain).profile, "/profile/:id"));
    expect(setRoutingScreen(withParam, "error", ids(plain).profile)).toMatchObject({ ok: false });
  });
});

