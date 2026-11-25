import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen";
import { createProject, createWidgetNode, parseProject, serializeProject, validateInvariants, type ProjectDocument, type WidgetNode } from "@/core/document";
import { validateLayout } from "@/core/layout";
import { moveNode, setNodeProp, insertNode } from "@/core/commands";

/** A deep+wide tree of about `count` nodes: columns of rows of padded text, the shape of a long real screen. */
function bigDoc(count: number): ProjectDocument {
  const doc = createProject("Perf");
  const rows: WidgetNode[] = [];
  let made = 1;
  while (made < count) {
    const text = { ...createWidgetNode("Text"), props: { text: `Row ${rows.length}` } } as WidgetNode;
    const pad = { ...createWidgetNode("Padding"), children: [text] } as WidgetNode;
    const btn = createWidgetNode("Button") as WidgetNode;
    const row = { ...createWidgetNode("Row"), children: [pad, btn] } as WidgetNode;
    rows.push(row);
    made += 5;
  }
  doc.screens[0].root.children = rows;
  return doc;
}

const time = <T,>(fn: () => T): [T, number] => {
  const t = performance.now();
  const out = fn();
  return [out, performance.now() - t];
};

describe("large documents (3000 nodes)", () => {
  const doc = bigDoc(3000);

  it("stays interactive for every document-wide pass", () => {
    const [, validate] = time(() => validateInvariants(doc));
    const [, layout] = time(() => validateLayout(doc));
    const [, codegen] = time(() => generateDart(doc, { project: true }));
    const [parsed, parse] = time(() => parseProject(JSON.parse(JSON.stringify(serializeProject(doc)))));
    console.log(`validate ${validate.toFixed(0)}ms · layout ${layout.toFixed(0)}ms · codegen ${codegen.toFixed(0)}ms · parse ${parse.toFixed(0)}ms`);
    expect(parsed.ok).toBe(true);
    for (const ms of [validate, layout, codegen, parse]) expect(ms).toBeLessThan(1500);
  });

  it("applies a command quickly (every edit validates and clones structurally)", () => {
    const target = doc.screens[0].root.children[500].children[0].children[0];
    const [r, ms] = time(() => setNodeProp(doc, target.id, "text", "edited"));
    expect(r.ok).toBe(true);
    const [mv, moveMs] = time(() => moveNode(doc, { nodeId: doc.screens[0].root.children[10].id, newParentId: doc.screens[0].root.id, index: 900 }));
    const [ins, insMs] = time(() => insertNode(doc, { parentId: doc.screens[0].root.id, node: createWidgetNode("Text") }));
    console.log(`setNodeProp ${ms.toFixed(0)}ms · moveNode ${moveMs.toFixed(0)}ms · insertNode ${insMs.toFixed(0)}ms`);
    expect(mv.ok && ins.ok).toBe(true);
    for (const t of [ms, moveMs, insMs]) expect(t).toBeLessThan(200);
  });
});
