"use client";

import { useState } from "react";
import { ENTRANCE_PRESETS, animationLabel, DEFAULT_ANIMATION } from "@/core/document/animation";
import { setEntrancePreset, setWidgetAnimation, setPageTransition } from "@/core/commands";
import type { WidgetNode } from "@/core/document";
import { PAGE_TRANSITIONS } from "@/core/document/animation";
import { runInline } from "@/features/editor/actions";
import { useEditorStore, selectDoc } from "@/features/editor/store";
import { SimpleSelect } from "@/components/ui/select";

/** Entrance animation of a widget, and page transition when the screen inspector is used. */
export function AnimationSection({ node }: { node: WidgetNode }) {
  const [error, setError] = useState<string | null>(null);
  const animation = node.animation;
  return (
    <section aria-label="Animation" className="border-b border-[var(--studio-border)] py-2">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Animation</p>
      <div className="grid grid-cols-2 gap-2">
        <SimpleSelect
          label="Entrance"
          value={animation?.preset ?? "none"}
          options={ENTRANCE_PRESETS.map((p) => ({ value: p, label: animationLabel(p) }))}
          onValueChange={(preset) => setError(runInline((d) => setEntrancePreset(d, node.id, preset as typeof ENTRANCE_PRESETS[number])))}
        />
        <SimpleSelect
          label="Duration"
          value={String(animation?.durationMs ?? DEFAULT_ANIMATION.durationMs)}
          options={[200, 300, 500, 800, 1200].map((n) => ({ value: String(n), label: `${n} ms` }))}
          onValueChange={(value) => {
            const durationMs = Number(value);
            const preset = animation?.preset ?? "fade";
            setError(runInline((d) => setWidgetAnimation(d, node.id, { preset, durationMs })));
          }}
        />
      </div>
      {error && <p role="alert" className="mt-1 text-[10px] text-red-500">{error}</p>}
    </section>
  );
}

/** Page transition selector for the screen inspector. */
export function PageTransitionSection() {
  const doc = useEditorStore(selectDoc);
  const screenId = useEditorStore((s) => s.activeScreenId);
  const screen = doc.screens.find((s) => s.id === screenId) ?? doc.screens[0];
  if (!screen) return null;
  return (
    <div className="mb-3 grid grid-cols-[84px_1fr] items-start gap-x-2 py-1">
      <span className="pt-1.5 text-xs text-[var(--studio-muted)]">Transition</span>
      <SimpleSelect
        label="Page transition"
        value={screen.pageTransition ?? "default"}
        options={PAGE_TRANSITIONS.map((p) => ({ value: p, label: p === "default" ? "Default (Material)" : p[0].toUpperCase() + p.slice(1) }))}
        onValueChange={(value) => runInline((d) => setPageTransition(d, screen.id, value as typeof PAGE_TRANSITIONS[number]))}
      />
    </div>
  );
}
