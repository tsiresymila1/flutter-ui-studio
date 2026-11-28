// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addConnection, addEndpoint, insertNode, setNodeProp } from "@/core/commands";
import { createProject, createWidgetNode, connectionsOf, singleNodeFlow, type ProjectDocument, type WidgetNode } from "@/core/document";
import { ConnectionsSection } from "./ConnectionsSection";
import { useEditorStore } from "./store";

vi.mock("@monaco-editor/react", () => ({
  default: ({ value, onChange, options }: { value: string; onChange?: (v: string | undefined) => void; options?: { ariaLabel?: string } }) => (
    <textarea aria-label={options?.ariaLabel} value={value} onChange={(e) => onChange?.(e.target.value)} />
  ),
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) { this.removeAttribute("open"); };
});
beforeEach(() => act(() => useEditorStore.getState().loadProject(createProject("Import"))));
afterEach(cleanup);

describe("OpenAPI import panel", () => {
  it("previews and imports endpoints from a pasted document", async () => {
    render(<ConnectionsSection />);
    fireEvent.click(screen.getByLabelText("Import OpenAPI"));
    fireEvent.change(await screen.findByLabelText("OpenAPI JSON"), {
      target: { value: JSON.stringify({ openapi: "3.0.0", info: { title: "Pets" }, servers: [{ url: "https://pets.test" }], paths: { "/pets": { get: { operationId: "listPets", responses: {} } } } }) },
    });
    expect(screen.getByText("GET")).toBeTruthy();
    expect(screen.getByText("/pets")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Import endpoints"));
    expect(connectionsOf(useEditorStore.getState().history.present)).toMatchObject([{ name: "pets", baseUrl: "https://pets.test", endpoints: [{ name: "listPets", method: "GET", path: "/pets" }] }]);
  });

  it("links to the flow block that still calls an endpoint", async () => {
    const ok = (r: unknown): ProjectDocument => {
      const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
      if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
      return s.doc;
    };
    let doc = ok(addConnection(createProject("Ref"), { name: "api", baseUrl: "https://api.test" }));
    const cid = connectionsOf(doc)[0].id;
    doc = ok(addEndpoint(doc, cid, { name: "getUser", method: "GET", path: "/users", inputs: [] }));
    const eid = connectionsOf(doc)[0].endpoints[0].id;
    const button = createWidgetNode("Button") as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: button }));
    doc = ok(setNodeProp(doc, button.id, "onPressed", singleNodeFlow({ type: "endpoint", connectionId: cid, endpointId: eid, args: {} })));
    act(() => useEditorStore.getState().loadProject(doc));
    render(<ConnectionsSection />);
    fireEvent.click(screen.getByLabelText("Remove endpoint getUser"));
    const link = await screen.findByLabelText('Open Button "Button"');
    fireEvent.click(link);
    expect(useEditorStore.getState().flowRequest).toMatchObject({ path: "onPressed", screenId: doc.screens[0].id });
    expect(useEditorStore.getState().flowRequest?.nodeId).toBeTruthy();
  });
});
