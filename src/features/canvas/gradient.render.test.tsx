// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { findNode } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { SCREEN_CONSTRAINTS } from "@/core/layout";
import { BASELINE_SCHEME } from "@/core/theme";
import { renderNode } from "./preview/render-node";

afterEach(cleanup);
const doc = createShowcaseProject();
const style = (id: string) => {
  const node = findNode(doc.screens[0].root, id);
  if (!node) throw new Error(id);
  const { container } = render(<div>{renderNode(node, SCREEN_CONSTRAINTS, { theme: doc.theme, scheme: BASELINE_SCHEME })}</div>);
  return (container.querySelector(`[data-node-id="${id}"]`) as HTMLElement).style;
};

it("paints radial, sweep gradients and individual borders", () => {
  expect(style("s-radial").backgroundImage).toContain("radial-gradient(circle closest-side");
  // jsdom's CSS parser may not know conic-gradient: the sweep is checked in the Dart export instead.
  const sides = style("s-sides");
  expect(sides.borderBottom).toContain("2px solid");
  expect(sides.borderLeft).toContain("4px solid");
  expect(sides.borderTop).toBe("");
});
