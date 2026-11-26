"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type InputHTMLAttributes, type KeyboardEvent, type TextareaHTMLAttributes } from "react";
import { getNodePath, locateNodeInProject, routeParams, type WidgetNode } from "@/core/document";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { applyToken, filterSuggestions, hashQuery, type Suggestion } from "./hash-token";
import { useVisibleVariables } from "./variables";

/** Extra names a place offers on top of the variables (the flow editor adds the results of earlier steps and the event value). */
export const SuggestContext = createContext<{ extra: Suggestion[] }>({ extra: [] });

/** What `#` can insert at the current selection: variables, route parameters, list-item fields, and what the surrounding editor adds. */
export function useSuggestions(): Suggestion[] {
  const doc = useEditorStore(selectDoc);
  const selectedId = useEditorStore((s) => s.selectedNodeId);
  const activeScreenId = useEditorStore((s) => s.activeScreenId);
  const variables = useVisibleVariables();
  const { extra } = useContext(SuggestContext);
  return useMemo(() => {
    const out: Suggestion[] = variables
      .filter((v) => v.type !== "json") // a JSON variable is not text: read a value out of it first
      .map((v) => ({ id: `state:${v.id}`, group: v.scope.type === "app" ? "Global" : v.scope.type === "screen" ? "Screen" : "Component", label: v.name, token: `{{state.${v.name}}}`, hint: v.type }));
    const screen = doc.screens.find((s) => s.id === activeScreenId);
    for (const p of routeParams(screen?.route ?? "")) out.push({ id: `route:${p}`, group: "Route", label: p, token: `{{${p}}}`, hint: "route parameter" });
    // Fields of every list/grid the selected widget sits in (its item template).
    const loc = selectedId ? locateNodeInProject(doc, selectedId) : null;
    const root = loc ? (loc.owner.kind === "screen" ? doc.screens.find((s) => s.id === loc.owner.id)?.root : doc.components.find((c) => c.id === loc.owner.id)?.root) : undefined;
    if (root && selectedId) {
      const byId = new Map<string, WidgetNode>();
      const index = (n: WidgetNode) => {
        byId.set(n.id, n);
        n.children.forEach(index);
      };
      index(root);
      for (const id of getNodePath(root, selectedId).slice(0, -1)) {
        const node = byId.get(id);
        if (node && (node.type === "ListView" || node.type === "GridView") && node.props.data) {
          for (const f of node.props.data.fields) out.push({ id: `field:${id}:${f}`, group: "Item", label: f, token: `{{${f}}}`, hint: "list item field" });
        }
      }
    }
    return [...out, ...extra];
  }, [doc, selectedId, activeScreenId, variables, extra]);
}

type Shared = { value: string; onValueChange: (next: string) => void };
type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & Shared & { multiline?: false };
type AreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & Shared & { multiline: true };

/**
 * A text input where typing `#` opens a list of the values available here (variables, results of earlier steps, route
 * parameters, list-item fields). Arrow keys move, Enter or Tab inserts the token (`{{state.count}}`), Escape closes.
 */
export function SuggestInput(props: InputProps | AreaProps) {
  const { value, onValueChange, multiline, ...rest } = props;
  const all = useSuggestions();
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);

  const hit = hashQuery(value, caret);
  const items = useMemo(() => (hit ? filterSuggestions(all, hit.query) : []), [all, hit]);
  const open = hit !== null && items.length > 0 && dismissed !== `${hit.start}:${value.length}`;
  const index = Math.min(active, Math.max(0, items.length - 1));

  useLayoutEffect(() => {
    if (pendingCaret.current !== null && ref.current) {
      ref.current.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  });

  const pick = (s: Suggestion) => {
    const next = applyToken(value, caret, s.token);
    pendingCaret.current = next.caret;
    setCaret(next.caret);
    setActive(0);
    onValueChange(next.text);
    ref.current?.focus();
  };
  const track = (el: HTMLInputElement | HTMLTextAreaElement) => setCaret(el.selectionStart ?? el.value.length);
  const onChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    track(e.target);
    setActive(0);
    onValueChange(e.target.value);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      pick(items[index]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // the dialog around must not close on the same key
      if (hit) setDismissed(`${hit.start}:${value.length}`);
    }
  };
  const shared = {
    ...rest,
    ref,
    value,
    onChange,
    onKeyDown,
    onKeyUp: (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => track(e.currentTarget),
    onClick: (e: React.MouseEvent<HTMLInputElement | HTMLTextAreaElement>) => track(e.currentTarget),
    "aria-autocomplete": "list" as const,
    "aria-expanded": open,
    "aria-controls": open ? "suggest-list" : undefined,
  };
  return (
    <PopoverPrimitive.Root open={open}>
      <PopoverPrimitive.Anchor asChild>{multiline ? <textarea {...(shared as TextareaHTMLAttributes<HTMLTextAreaElement>)} /> : <input type="text" {...(shared as InputHTMLAttributes<HTMLInputElement>)} />}</PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          className="z-[60] max-h-56 w-[var(--radix-popover-trigger-width)] min-w-56 overflow-y-auto rounded-md border border-[var(--studio-border)] bg-[var(--studio-panel)] p-1 text-xs text-[var(--studio-text)] shadow-xl outline-none"
        >
          <ul id="suggest-list" role="listbox" aria-label="Values you can insert" className="grid gap-0.5">
            {items.map((s, i) => (
              <li
                key={s.id}
                role="option"
                aria-selected={i === index}
                className="flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1.5"
                style={{ background: i === index ? "var(--studio-accent-soft)" : undefined }}
                onMouseDown={(e) => {
                  e.preventDefault(); // keep the focus in the field
                  pick(s);
                }}
                onMouseEnter={() => setActive(i)}
              >
                <span className="min-w-0 truncate font-mono">{s.label}</span>
                <span className="shrink-0 text-[10px] text-[var(--studio-muted)]">
                  {s.group}
                  {s.hint ? ` · ${s.hint}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
