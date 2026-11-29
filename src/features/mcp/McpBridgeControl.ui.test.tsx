// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { McpBridgeControl } from "./McpBridgeControl";

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, () => void>();
  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }
  addEventListener(name: string, fn: () => void) {
    this.listeners.set(name, fn);
  }
  close() {
    /* no-op */
  }
  emitReady() {
    this.listeners.get("ready")?.();
  }
}

const memory = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
};

beforeEach(() => {
  memory.clear();
  Object.defineProperty(window, "localStorage", { value: localStorageMock, configurable: true });
  MockEventSource.instances = [];
  vi.stubGlobal("EventSource", MockEventSource);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("MCP bridge control rendering", () => {
  it("shows the disconnected state and the setup panel", () => {
    render(<McpBridgeControl />);
    const button = screen.getByRole("button", { name: "Claude Code MCP bridge" });
    expect(button).toBeTruthy();
    fireEvent.click(button);
    expect(screen.getByText("Claude Code → Studio")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Not connected");
    expect(screen.getByLabelText("Studio MCP token")).toBeTruthy();
    expect(screen.queryByText(/claude mcp add --transport http studio/)).toBeNull();
  });

  it("generates the Claude Code command when a token is entered", () => {
    render(<McpBridgeControl />);
    fireEvent.click(screen.getByRole("button", { name: "Claude Code MCP bridge" }));
    fireEvent.change(screen.getByLabelText("Studio MCP token"), { target: { value: "my-token" } });
    expect(screen.getByText(/claude mcp add --transport http studio/).textContent).toContain('Authorization: Bearer my-token');
    expect(MockEventSource.instances.at(-1)?.url).toContain("token=my-token");
    act(() => MockEventSource.instances.at(-1)?.emitReady());
    expect(screen.getByRole("status").textContent).toContain("Connected");
  });
});
