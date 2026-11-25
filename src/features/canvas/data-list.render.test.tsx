// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { findNode } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { SCREEN_CONSTRAINTS } from "@/core/layout";
import { BASELINE_SCHEME } from "@/core/theme";
import { renderNode } from "./preview/render-node";

afterEach(cleanup);
const doc = createShowcaseProject();
const paint = (id: string) => {
  const node = findNode(doc.screens[0].root, id);
  if (!node) throw new Error(id);
  return render(<div>{renderNode(node, SCREEN_CONSTRAINTS, { theme: doc.theme, scheme: BASELINE_SCHEME })}</div>);
};

describe("list and grid with sample data (canvas)", () => {
  it("repeats the template once per row and fills the placeholders", () => {
    const { container } = paint("s-data-list");
    const titles = [...container.querySelectorAll('[data-node-id="s-data-title"]')].map((e) => e.textContent);
    expect(titles).toEqual(["Headphones", "Keyboard", 'It\'s a "quote" & $5']);
    expect([...container.querySelectorAll('[data-node-id="s-data-price"]')].map((e) => e.textContent)).toEqual(["Only $59", "Only $89", "Only $0"]);
  });

  it("renders grid cells from the first child, one per row", () => {
    const { container } = paint("s-data-grid");
    expect([...container.querySelectorAll('[data-node-id="s-data-card"]')].map((e) => e.textContent)).toEqual(["One", "Two", "Three", "Four"]);
  });
});
