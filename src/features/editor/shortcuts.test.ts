import { describe, expect, it } from "vitest";
import { isEditableTarget, routeShortcut, type KeyInfo } from "./shortcuts";

const key = (k: string, extra: Partial<KeyInfo> = {}): KeyInfo => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  target: { tagName: "DIV" },
  ...extra,
});

describe("routeShortcut", () => {
  it("routes undo/redo with Ctrl or Cmd", () => {
    expect(routeShortcut(key("z", { ctrlKey: true }))).toBe("undo");
    expect(routeShortcut(key("z", { metaKey: true }))).toBe("undo");
    expect(routeShortcut(key("Z", { metaKey: true, shiftKey: true }))).toBe("redo");
    expect(routeShortcut(key("y", { ctrlKey: true }))).toBe("redo");
  });

  it("routes editing, movement and zoom actions", () => {
    expect(routeShortcut(key("Delete"))).toBe("delete");
    expect(routeShortcut(key("d", { metaKey: true }))).toBe("duplicate");
    expect(routeShortcut(key("ArrowUp", { altKey: true }))).toBe("moveUp");
    expect(routeShortcut(key("ArrowDown", { altKey: true }))).toBe("moveDown");
    expect(routeShortcut(key("ArrowLeft", { altKey: true }))).toBe("outdent");
    expect(routeShortcut(key("ArrowRight", { altKey: true }))).toBe("indent");
    expect(routeShortcut(key("Enter", { shiftKey: true }))).toBe("selectParent");
    expect(routeShortcut(key("=", { ctrlKey: true }))).toBe("zoomIn");
    expect(routeShortcut(key("-", { ctrlKey: true }))).toBe("zoomOut");
    expect(routeShortcut(key("1", { ctrlKey: true }))).toBe("zoomFit");
  });

  it("does not fire while typing in inputs, textareas, selects, contenteditable or Monaco", () => {
    for (const target of [
      { tagName: "INPUT" },
      { tagName: "TEXTAREA" },
      { tagName: "SELECT" },
      { tagName: "DIV", isContentEditable: true },
      { tagName: "DIV", closest: (sel: string) => (sel.includes("monaco-editor") ? {} : null) },
    ]) {
      expect(isEditableTarget(target)).toBe(true);
      expect(routeShortcut(key("z", { ctrlKey: true, target }))).toBeNull();
      expect(routeShortcut(key("Delete", { target }))).toBeNull();
    }
  });

  it("ignores already-handled events and unknown keys", () => {
    expect(routeShortcut(key("Delete", { defaultPrevented: true }))).toBeNull();
    expect(routeShortcut(key("a"))).toBeNull();
    expect(routeShortcut(key("z"))).toBeNull();
  });
});
