"use client";

import { WRAPPERS, wrapNode, type Wrapper } from "@/core/commands";
import { SimpleSelect } from "@/components/ui/select";
import { useEditorStore } from "@/features/editor/store";

const LABEL: Record<Wrapper, string> = {
  Padding: "Padding",
  Center: "Center",
  Container: "Container",
  SizedBox: "SizedBox",
  Card: "Card",
  Expanded: "Expanded",
  SingleChildScrollView: "Scroll view",
};

/** "Wrap in…": puts the selected widget inside a new Padding, Center, Container, SizedBox, Card, Expanded or scroll view. */
export function WrapMenu({ nodeId }: { nodeId: string }) {
  const run = useEditorStore((s) => s.run);
  return (
    <div className="w-[104px]">
      <SimpleSelect
        label="Wrap in"
        value=""
        placeholder="Wrap in…"
        options={WRAPPERS.map((w) => ({ value: w, label: LABEL[w] }))}
        onValueChange={(w) => w && run((d) => wrapNode(d, nodeId, w as Wrapper))}
      />
    </div>
  );
}
