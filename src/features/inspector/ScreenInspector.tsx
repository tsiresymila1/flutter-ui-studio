"use client";

import { GitBranch, LayoutPanelTop, Plus, Trash2 } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { FlowEditor } from "@/features/flows/FlowEditor";
import { SCREEN_BODIES, bodyKindOf, setScaffoldPart, setScreenBody, type ScreenBody } from "@/core/commands";
import { SimpleSelect } from "@/components/ui/select";
import { CONDITIONAL_PARTS, SCAFFOLD_PARTS, SCREEN_EVENTS, conditionCountOf, type ConditionalPart, type PartSlot, SCREEN_EVENT_LABELS, getScreen, type ColorValue, type FlowAction, type ScaffoldConfig, type ScaffoldPart, type ScreenEventPart } from "@/core/document";
import { runInline } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { EmptyState, PanelHeader } from "@/shared/ui";
import { ClearButton, ColorControl } from "./controls";
import { ControlField } from "./control-field";
import { ItemConditionScope, ScaffoldCondition } from "./scaffold-condition";

const EVENT_HINTS: Record<ScreenEventPart, string> = {
  onLoad: "A flow that runs once when this screen opens, e.g. load data from an API or restore a saved session.",
  onDispose: "Runs when this screen is removed. Only updates, function calls and conditions: there is no BuildContext (no navigation, messages, waiting or network).",
  onResume: "Runs when the app comes back to the foreground, e.g. refresh data.",
  onPause: "Runs when the app goes to the background (or loses focus), e.g. save a draft.",
  onRefresh: "Runs on pull-to-refresh and keeps the spinner until it finishes. The screen body must scroll (List or Scroll view).",
};
const EVENT_TITLES: Record<ScreenEventPart, string> = {
  onLoad: "Screen opens",
  onDispose: "Screen disposed",
  onResume: "App resumed",
  onPause: "App paused",
  onRefresh: "Pull to refresh",
};

/** A screen event: a flow that runs at one moment of the screen's life. */
function ScreenEventSection({ part, value, onCommit, screenName }: { part: ScreenEventPart; value: FlowAction | undefined; onCommit: (flow: FlowAction | undefined) => string | null; screenName: string }) {
  const label = SCREEN_EVENT_LABELS[part];
  const [open, setOpen] = useState(false);
  // The Flows tab asks for this screen event's flow to be opened.
  const requested = useEditorStore((s) => s.flowRequest?.nodeId === null && s.flowRequest.path === part);
  const closeFlow = () => {
    setOpen(false);
    if (requested) useEditorStore.getState().requestFlow(null);
  };
  const [error, setError] = useState<string | null>(null);
  const commit = (flow: FlowAction | undefined) => {
    const err = onCommit(flow);
    setError(err);
    return err;
  };
  return (
    <section aria-label={label} className="mb-4 border-t border-[var(--studio-border)] pt-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="studio-section-title">{label}</h3>
        {value && (
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Remove ${label}`} title={`Remove ${label}`} onClick={() => commit(undefined)}>
            <Trash2 size={12} aria-hidden />
          </button>
        )}
      </div>
      <p className="mb-2 text-[11px] leading-snug text-[var(--studio-muted)]">{EVENT_HINTS[part]}</p>
      <button
        type="button"
        className="studio-btn studio-btn-border w-full justify-start"
        aria-label={value ? `Edit ${label} flow` : `Add an ${label} flow`}
        onClick={() => {
          if (value || commit({ type: "flow", nodes: [], edges: [], start: { x: 0, y: 0 } }) === null) setOpen(true);
        }}
      >
        {value ? `Edit flow (${value.nodes.length} node${value.nodes.length === 1 ? "" : "s"})` : <><Plus size={13} aria-hidden /> Add a flow</>}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-[11px] text-[var(--studio-danger)]">
          {error}
        </p>
      )}
      {value && <FlowEditor flow={value} event={null} eventLabel={EVENT_TITLES[part]} title={`${screenName} · ${label}`} open={open || requested} onClose={closeFlow} onChange={(next) => commit(next)} />}
    </section>
  );
}

/** The pieces of a part (besides its list items) that can have their own condition. */
const SLOT_ROWS: Partial<Record<ConditionalPart, { slot: PartSlot; label: string }[]>> = {
  appBar: [
    { slot: "title", label: "Title" },
    { slot: "leading", label: "Back / menu button" },
  ],
  drawer: [{ slot: "header", label: "Header" }],
  endDrawer: [{ slot: "header", label: "Header" }],
};

/** "Title  [branch]": one slot of a part with its own compact condition. */
function SlotCondition({ screenId, part, slot, label }: { screenId: string; part: ConditionalPart; slot: PartSlot; label: string }) {
  return (
    <ScaffoldCondition screenId={screenId} target={{ part, slot }}>
      {({ button, body }) => (
        <div className="mb-1.5 grid gap-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[var(--studio-muted)]">{label} shown only when…</span>
            {button}
          </div>
          {body}
        </div>
      )}
    </ScaffoldCondition>
  );
}

const BODY_LABEL: Record<ScreenBody, string> = {
  column: "Column",
  listView: "List (scrolls)",
  scroll: "Scroll view (Column inside)",
  stack: "Stack",
  center: "Center",
};

/** Shown when no widget is selected on a screen: the screen's Scaffold slots (app bar, bottom navigation, FAB, drawer). */
export function ScreenInspector() {
  const doc = useEditorStore(selectDoc);
  const screenId = useEditorStore((s) => s.activeScreenId);
  const screen = getScreen(doc, screenId) ?? doc.screens[0];
  const scaffold: ScaffoldConfig = screen.scaffold ?? {};
  const bgId = useId();

  const commit = (part: ScaffoldPart, value: unknown) => runInline((d) => setScaffoldPart(d, screen.id, part, value));

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Inspector" />
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <h3 className="studio-section-title">Screen</h3>
        <p className="mb-3 text-xs text-[var(--studio-muted)]">
          <b>{screen.name}</b>: select a widget to edit it, or set up the screen chrome below.
        </p>

        <div className="mb-3 grid grid-cols-[84px_1fr] items-start gap-x-2 py-1">
          <span className="pt-1.5 text-xs text-[var(--studio-muted)]">Body</span>
          <div className="grid gap-1">
            <SimpleSelect
              label="Screen body"
              value={bodyKindOf(screen.root) ?? "custom"}
              options={[...SCREEN_BODIES.map((b) => ({ value: b, label: BODY_LABEL[b] })), ...(bodyKindOf(screen.root) === null ? [{ value: "custom", label: `Custom (${screen.root.type})` }] : [])]}
              onValueChange={(b) => b !== "custom" && useEditorStore.getState().run((d) => setScreenBody(d, screen.id, b as ScreenBody))}
            />
            <p className="text-[11px] text-[var(--studio-muted)]">The widget at the top of this screen. Your widgets are kept.</p>
          </div>
        </div>

        <div className="mb-3 grid grid-cols-[84px_1fr] items-start gap-x-2 py-1">
          <label htmlFor={bgId} className="pt-1.5 text-xs text-[var(--studio-muted)]">
            Background
          </label>
          <div className="flex items-start gap-1">
            <div className="min-w-0 flex-1">
              {scaffold.backgroundColor ? (
                <ColorControl id={bgId} label="Page background" value={scaffold.backgroundColor as ColorValue} theme={doc.theme} onCommit={(v) => commit("backgroundColor", v)} />
              ) : (
                <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" onClick={() => commit("backgroundColor", { hex: "#FFFFFF" })}>
                  + Set background
                </button>
              )}
            </div>
            {scaffold.backgroundColor && <ClearButton label="Clear page background" onClick={() => commit("backgroundColor", undefined)} />}
          </div>
        </div>

        {SCREEN_EVENTS.map((part) => (
          <ScreenEventSection key={part} part={part} value={scaffold[part]} onCommit={(v) => commit(part, v)} screenName={screen.name} />
        ))}

        {SCAFFOLD_PARTS.map((part) => {
          const value = scaffold[part.key];
          const conditional = (CONDITIONAL_PARTS as readonly string[]).includes(part.key) ? (part.key as ConditionalPart) : null;
          const conditions = conditional ? conditionCountOf(scaffold, conditional) : 0;
          const header = (cond: { button?: ReactNode } | null) => (
            <div className="mb-1 flex items-center justify-between gap-2">
              <h3 className="studio-section-title flex items-center gap-1">
                {part.label}
                {conditions > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-[var(--studio-accent)]" role="img" aria-label={`${conditions} condition${conditions === 1 ? "" : "s"}`} title={`${conditions} visibility condition${conditions === 1 ? "" : "s"} on this part`} data-testid={`conditions-${part.key}`}>
                    <GitBranch size={11} aria-hidden />
                    <span className="text-[10px] normal-case tracking-normal">{conditions}</span>
                  </span>
                )}
              </h3>
              <span className="flex items-center gap-1">
                {value && cond?.button}
                {value ? (
                  <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Remove ${part.label}`} title={`Remove ${part.label}`} onClick={() => commit(part.key, undefined)}>
                    <Trash2 size={12} aria-hidden />
                  </button>
                ) : (
                  <button type="button" className="studio-btn studio-btn-border" aria-label={`Add ${part.label}`} onClick={() => commit(part.key, part.initial())}>
                    <Plus size={13} aria-hidden /> Add
                  </button>
                )}
              </span>
            </div>
          );
          const content = (cond: { body?: ReactNode } | null) => (
            <>
              <p className="mb-2 text-[11px] leading-snug text-[var(--studio-muted)]">{part.hint}</p>
              {value && cond?.body && <div className="mb-2">{cond.body}</div>}
              {value && conditional && SLOT_ROWS[conditional]?.filter((slot) => !(slot.slot === "leading" && (value as { automaticallyImplyLeading?: boolean }).automaticallyImplyLeading === false)).map((slot) => <SlotCondition key={slot.slot} screenId={screen.id} part={conditional} slot={slot.slot} label={slot.label} />)}
              {value && (
                <ItemConditionScope.Provider value={conditional ? { screenId: screen.id, part: conditional } : null}>
                  <ControlField id={`scaffold-${part.key}`} label={part.label} control={{ kind: "object", fields: part.fields }} value={value} theme={doc.theme} onCommit={(v) => commit(part.key, v)} />
                </ItemConditionScope.Provider>
              )}
            </>
          );
          return (
            <section key={part.key} aria-label={part.label} className="mb-4 border-t border-[var(--studio-border)] pt-3">
              {conditional ? (
                <ScaffoldCondition screenId={screen.id} target={{ part: conditional }}>
                  {(cond) => (
                    <>
                      {header(cond)}
                      {content(cond)}
                    </>
                  )}
                </ScaffoldCondition>
              ) : (
                <>
                  {header(null)}
                  {content(null)}
                </>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Placeholder for places that have no screen (component editing). */
export function NothingSelected() {
  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Inspector" />
      <EmptyState icon={LayoutPanelTop} title="Nothing selected">
        Select a widget on the canvas or in Layers to edit its properties.
      </EmptyState>
    </div>
  );
}
