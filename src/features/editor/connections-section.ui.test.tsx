// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createProject, connectionsOf } from "@/core/document";
import { ConnectionsSection } from "./ConnectionsSection";
import { useEditorStore } from "./store";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) { this.removeAttribute("open"); };
});
beforeEach(() => act(() => useEditorStore.getState().loadProject(createProject("Import"))));
afterEach(cleanup);

describe("OpenAPI import panel", () => {
  it("previews and imports endpoints from a pasted document", () => {
    render(<ConnectionsSection />);
    fireEvent.click(screen.getByLabelText("Import OpenAPI"));
    fireEvent.change(screen.getByLabelText("OpenAPI JSON"), {
      target: { value: JSON.stringify({ openapi: "3.0.0", info: { title: "Pets" }, servers: [{ url: "https://pets.test" }], paths: { "/pets": { get: { operationId: "listPets", responses: {} } } } }) },
    });
    expect(screen.getByText("GET /pets")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Import endpoints"));
    expect(connectionsOf(useEditorStore.getState().history.present)).toMatchObject([{ name: "pets", baseUrl: "https://pets.test", endpoints: [{ name: "listPets", method: "GET", path: "/pets" }] }]);
  });
});
