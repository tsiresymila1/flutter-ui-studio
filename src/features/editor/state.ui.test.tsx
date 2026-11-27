// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addConnection, addFunction, addVariable, setNodeProp } from "@/core/commands";
import { createSampleProject, functionsOf, locateNodeInProject, variablesOf } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { InspectorPanel } from "@/features/inspector/InspectorPanel";
import { StatePanel } from "./StatePanel";
import { useEditorStore } from "./store";

const store = () => useEditorStore.getState();
const doc = () => store().history.present;
const idOf = (name: string) => variablesOf(doc()).find((v) => v.name === name)?.id ?? "";

// jsdom has no <dialog> modal API.
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

beforeEach(() => act(() => store().loadProject(createSampleProject())));
afterEach(cleanup);

describe("Logic panel: variables grouped by scope", () => {
  const group = (name: string) => screen.getByRole("region", { name: `${name} variables` });

  it("adds, renames (on blur) and deletes a global variable", () => {
    render(<StatePanel />);
    expect(within(group("Global")).getByText(/Shared by the whole app/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add variable to Global" }));
    expect(variablesOf(doc()).map((v) => [v.name, v.scope.type])).toEqual([["variable1", "app"]]);
    const name = screen.getByLabelText("Name of variable variable1") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "email" } });
    expect(variablesOf(doc())[0].name).toBe("variable1"); // not committed while typing
    fireEvent.blur(name);
    expect(variablesOf(doc())[0].name).toBe("email");
    fireEvent.click(screen.getByLabelText("Delete variable email"));
    expect(variablesOf(doc())).toEqual([]);
  });

  it("shows one group per screen and per component, each adding to its own scope", () => {
    act(() => store().loadProject(createShowcaseProject()));
    render(<StatePanel />);
    const screenName = doc().screens[0].name;
    const componentName = doc().components[0].name;
    fireEvent.click(screen.getByRole("button", { name: `Add variable to ${screenName}` }));
    fireEvent.click(screen.getByRole("button", { name: `Add variable to ${componentName}` }));
    fireEvent.click(screen.getByRole("button", { name: "Add variable to Global" }));
    const scopes = variablesOf(doc()).map((v) => v.scope.type).sort();
    expect(scopes).toEqual(["app", "component", "screen"]);
    expect(within(group(screenName)).getAllByRole("listitem")).toHaveLength(1);
    expect(within(group(componentName)).getAllByRole("listitem")).toHaveLength(1);
    expect(within(group(componentName)).getByText(/one copy per instance/)).toBeTruthy();
    expect(within(group("Global")).getAllByRole("listitem")).toHaveLength(1);
  });

  it("collapses and expands a group", () => {
    act(() => void store().run((d) => addVariable(d, { name: "kept", type: "string" })));
    render(<StatePanel />);
    expect(screen.getByLabelText("Name of variable kept")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Collapse Global" }));
    expect(screen.queryByLabelText("Name of variable kept")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Expand Global" }));
    expect(screen.getByLabelText("Name of variable kept")).toBeTruthy();
  });

  it("refuses an invalid name and says why, and refuses deleting a used variable", () => {
    act(() => void store().run((d) => addVariable(d, { name: "label", type: "string", initial: "Hi" })));
    render(<StatePanel />);
    const name = screen.getByLabelText("Name of variable label") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "Bad name" } });
    fireEvent.blur(name);
    expect(variablesOf(doc())[0].name).toBe("label");
    expect(store().notice?.message).toMatch(/lowerCamelCase/);
    const textId = "node-title";
    act(() => void store().run((d) => setNodeProp(d, textId, "text", "Hello {{state.label}}")));
    expect(screen.getByText(/Used 1 time/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Delete variable label"));
    expect(variablesOf(doc())).toHaveLength(1);
    expect(store().notice?.message).toMatch(/used 1 time/);
  });

  it("edits the initial value by type", () => {
    act(() => void store().run((d) => addVariable(d, { name: "count", type: "int", initial: 1 })));
    render(<StatePanel />);
    fireEvent.change(screen.getByLabelText("Initial value of count"), { target: { value: "5" } });
    expect(variablesOf(doc())[0].initial).toBe(5);
  });
});

describe("Inspector with state", () => {
  beforeEach(() => {
    act(() => store().loadProject(createShowcaseProject()));
    act(() => void store().run((d) => addVariable(d, { name: "agree", type: "bool", initial: true })));
  });

  it("shows a note instead of the static value of a bound widget, and keeps the binding control", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-switch", "valueVariable", idOf("agree"))));
    act(() => store().select("s-switch"));
    render(<InspectorPanel />);
    expect(screen.getByText("Bound to agree")).toBeTruthy();
    expect(screen.getByLabelText("Bind to")).toBeTruthy();
    expect(screen.queryByLabelText("On")).toBeNull();
  });

  it("offers the binding control with a hint when no variable of the right type exists", () => {
    act(() => store().select("s-field"));
    render(<InspectorPanel />);
    expect(screen.getByLabelText("Bind to")).toBeTruthy();
    expect(screen.getByText(/Create a string variable in the State tab/)).toBeTruthy();
  });

  it("edits a Set variable action: variable and value", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", { type: "set", variableId: idOf("agree"), value: true })));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    expect(screen.getByLabelText("On press variable")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("On press value"));
    expect((locateNodeInProject(doc(), "s-btn")?.node as { props: { onPressed: { value: boolean } } }).props.onPressed.value).toBe(false);
  });

  it("shows a variable argument of a called function", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", { type: "call", name: "go", args: [{ type: "variable", variableId: idOf("agree") }] })));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    expect(screen.getByLabelText("On press argument 1")).toBeTruthy();
    expect(screen.getByLabelText("On press argument 1 type")).toBeTruthy();
  });
});

describe("Functions section and body editor", () => {
  beforeEach(() => {
    act(() => store().loadProject(createShowcaseProject()));
  });

  it("lists called functions without a body, with a way to write one", () => {
    render(<StatePanel />);
    expect(screen.getByLabelText("Function onLike without body")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Write body of onLike"));
    expect(functionsOf(doc()).map((f) => f.name)).toEqual(["onLike"]);
    expect(screen.getByRole("dialog", { hidden: true })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Function onLike/, hidden: true })).toBeTruthy();
  });

  it("renames (on blur) a function and the calls to it, and deletes the definition", () => {
    act(() => void store().run((d) => addFunction(d, { name: "onLike" })));
    render(<StatePanel />);
    const name = screen.getByLabelText("Name of function onLike") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "likeItem" } });
    fireEvent.blur(name);
    expect(functionsOf(doc())[0].name).toBe("likeItem");
    expect(JSON.stringify(doc().screens)).toContain('"name":"likeItem"');
    expect(JSON.stringify(doc().screens)).not.toContain('"name":"onLike"');
    fireEvent.click(screen.getByLabelText("Delete function likeItem"));
    expect(functionsOf(doc())).toEqual([]);
  });

  it("the call action offers the body editor, which shows the signature and refuses a broken draft", () => {
    act(() => store().select("s-ib"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Write body of onLike"));
    const dialog = screen.getByRole("dialog", { hidden: true });
    expect(dialog.textContent).toContain("void onLike(WidgetRef ref)");
    fireEvent.click(within(dialog).getByText("Write function body"));
    expect(functionsOf(doc()).some((f) => f.name === "onLike")).toBe(true);
  });
});

describe("Packages section", () => {
  beforeEach(() => {
    act(() => store().loadProject(createShowcaseProject()));
  });

  it("adds a package with its constraint, edits the version on blur, shows errors and removes it", () => {
    render(<StatePanel />);
    fireEvent.change(screen.getByLabelText("Package name"), { target: { value: "intl" } });
    fireEvent.change(screen.getByLabelText("Package version"), { target: { value: "^0.19.0" } });
    fireEvent.click(screen.getByLabelText("Add package"));
    expect(doc().dependencies).toEqual([{ name: "intl", version: "^0.19.0" }]);

    const version = screen.getByLabelText("Version of intl") as HTMLInputElement;
    fireEvent.change(version, { target: { value: "any" } });
    fireEvent.blur(version);
    expect(doc().dependencies).toEqual([{ name: "intl", version: "any" }]);

    fireEvent.change(screen.getByLabelText("Package name"), { target: { value: "go_router" } });
    fireEvent.click(screen.getByLabelText("Add package"));
    expect(screen.getByRole("alert").textContent).toMatch(/already declared/);

    fireEvent.click(screen.getByLabelText("Remove package intl"));
    expect(doc().dependencies).toBeUndefined();
  });
});

describe("Function signature editor", () => {
  beforeEach(() => {
    act(() => store().loadProject(createShowcaseProject()));
  });

  it("declares parameters, edits a name on blur, refuses a reserved one, and goes back to inference", () => {
    act(() => void store().run((d) => addFunction(d, { name: "onLike" })));
    render(<StatePanel />);
    fireEvent.click(screen.getByLabelText("Edit body of onLike"));
    fireEvent.click(screen.getByLabelText("Declare parameters", { selector: "button" }));
    expect(functionsOf(doc())[0].params).toEqual([]);
    fireEvent.click(screen.getByLabelText("Add parameter"));
    expect(functionsOf(doc())[0].params).toEqual([{ name: "arg1", type: "string" }]);

    const name = screen.getByLabelText("Parameter 1 name") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "ref" } });
    fireEvent.blur(name);
    expect(screen.getByRole("alert").textContent).toMatch(/used by the generated code/);
    expect(functionsOf(doc())[0].params?.[0].name).toBe("arg1");

    fireEvent.change(screen.getByLabelText("Parameter 1 name"), { target: { value: "postId" } });
    fireEvent.blur(screen.getByLabelText("Parameter 1 name"));
    expect(functionsOf(doc())[0].params?.[0].name).toBe("postId");

    fireEvent.click(screen.getByLabelText("Infer parameters from calls"));
    expect(functionsOf(doc())[0].params).toBeUndefined();
  });
});

describe("Connections section", () => {
  beforeEach(() => {
    act(() => store().loadProject(createShowcaseProject()));
    const memory = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("adds a connection, a secret header (value kept in the browser only) and an endpoint with an input", () => {
    render(<StatePanel />);
    fireEvent.change(screen.getByLabelText("Connection name"), { target: { value: "api" } });
    fireEvent.change(screen.getByLabelText("Base URL"), { target: { value: "https://api.test/v1" } });
    fireEvent.click(screen.getByLabelText("Add connection"));
    expect(doc().connections?.[0]).toMatchObject({ name: "api", baseUrl: "https://api.test/v1" });

    fireEvent.change(screen.getByLabelText("New header of api"), { target: { value: "Authorization" } });
    fireEvent.click(screen.getByLabelText("Add header to api"));
    fireEvent.click(screen.getByLabelText("Authorization is secret"));
    expect(doc().connections?.[0].headers).toEqual([{ name: "Authorization", secret: true }]);
    fireEvent.change(screen.getByLabelText("Secret value of Authorization"), { target: { value: "Bearer abc" } });
    expect(JSON.stringify(doc())).not.toContain("Bearer abc");
    expect(localStorage.getItem(`studio.secrets.${doc().id}`)).toContain("API_AUTHORIZATION");

    fireEvent.change(screen.getByLabelText("New endpoint of api"), { target: { value: "getUser" } });
    fireEvent.change(screen.getByLabelText("Path of the new endpoint of api"), { target: { value: "/users/{id}" } });
    fireEvent.click(screen.getByLabelText("Add endpoint to api"));
    expect(screen.getByRole("alert").textContent).toMatch(/no input/);
    fireEvent.change(screen.getByLabelText("Path of the new endpoint of api"), { target: { value: "/users" } });
    fireEvent.click(screen.getByLabelText("Add endpoint to api"));
    fireEvent.change(screen.getByLabelText("New input of getUser"), { target: { value: "limit" } });
    fireEvent.click(screen.getByLabelText("Add input to getUser"));
    expect(doc().connections?.[0].endpoints[0]).toMatchObject({ name: "getUser", method: "GET", path: "/users", inputs: [{ name: "limit", type: "string" }] });

    fireEvent.click(screen.getByLabelText("Remove connection api"));
    expect(doc().connections).toBeUndefined();
  });
  it("shows a Supabase connection with the anon key kept in the browser only, and hides the Supabase type once there is one", () => {
    act(() => void store().run((d) => addConnection(d, { name: "supabase", baseUrl: "https://abc.supabase.co", kind: "supabase" })));
    render(<StatePanel />);
    expect(screen.getByLabelText("Project URL of supabase")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Anon key of supabase"), { target: { value: "eyJ-secret" } });
    expect(JSON.stringify(doc())).not.toContain("eyJ-secret");
    expect(localStorage.getItem(`studio.secrets.${doc().id}`)).toContain("SUPABASE_ANON_KEY");
    fireEvent.change(screen.getByLabelText("Project URL of supabase"), { target: { value: "https://xyz.supabase.co" } });
    fireEvent.blur(screen.getByLabelText("Project URL of supabase"));
    expect(doc().connections?.[0]).toMatchObject({ kind: "supabase", baseUrl: "https://xyz.supabase.co" });
    fireEvent.click(screen.getByLabelText("Remove connection supabase"));
    expect(doc().connections).toBeUndefined();
  });
});
