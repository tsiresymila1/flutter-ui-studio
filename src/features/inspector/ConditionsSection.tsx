"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ELSE_MODES, baseParamValue, canKeepSpace, customNodeValue, getComponent, getCustomWidget, getPathValue, resolveExposure, ruleContainerOf, ruleTargetOf, visibilityNodeError, type ProjectDocument, type ThemeDefinition, type WidgetNode } from "@/core/document";
import { addPropRule, clearPropRules, movePropRule, removePropRule, setNodeVisibility, setPropElse, setVisibilityElse, updatePropRule } from "@/core/commands";
import { runInline } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { FieldError } from "./controls";
import { ConditionPanel } from "./condition-panel";
import { RuleHostProvider, type RuleHost } from "./rules-ui";

/** The "Visible" row of a widget: Always, or When… with the condition written out; otherwise remove it or keep its space. */
export function VisibilitySection({ node }: { node: WidgetNode }) {
  const [error, setError] = useState<string | null>(null);
  const blocker = visibilityNodeError(node);
  // A slot's content is not a widget of its own: say where the condition goes instead of showing nothing.
  if (blocker) {
    return node.type === "SlotContent" ? (
      <section aria-label="Visibility" className="border-b border-[var(--studio-border)] py-2">
        <p className="text-[11px] text-[var(--studio-muted)]">Visible: {blocker}.</p>
      </section>
    ) : null;
  }
  const elseModes = ELSE_MODES.filter((m) => m === "remove" || canKeepSpace(node));
  return (
    <section aria-label="Visibility" className="border-b border-[var(--studio-border)] py-2">
      <ConditionPanel
        value={node.visibleWhen}
        elseModes={elseModes}
        onChange={(next) => setError(runInline((d) => setNodeVisibility(d, node.id, next)))}
        onElse={(m) => setError(runInline((d) => setVisibilityElse(d, node.id, m)))}
      />
      <FieldError id="visibility-err" message={error} />
    </section>
  );
}

/** The value a property shows now: an instance parameter's or a custom prop's falls back to the component's / definition's own value, a new rule starts from it. */
function valueOf(doc: ProjectDocument, node: WidgetNode, path: string): unknown {
  if (node.type === "ComponentInstance") {
    const component = getComponent(doc, node.props.componentId);
    const exposed = component?.exposedProps.find((e) => e.key === path);
    const res = component && exposed ? resolveExposure(component, exposed) : null;
    if (path in node.props.overrides) return node.props.overrides[path];
    return component && res?.ok ? baseParamValue(component, node.props.variant, path, res.current) : undefined;
  }
  if (node.type === "CustomWidget") {
    const prop = getCustomWidget(doc, node.props.widgetId)?.props.find((p) => p.key === path);
    return prop ? customNodeValue(node, prop) : undefined;
  }
  return getPathValue(ruleContainerOf(node), path);
}

/** The rule host of a widget (also a component instance or a custom widget): rules live on the node, paths are its props / parameters. */
export function useNodeRuleHost(node: WidgetNode, theme: ThemeDefinition): RuleHost {
  const doc = useEditorStore(selectDoc);
  return useMemo<RuleHost>(
    () => ({
      rules: node.propRules,
      elseValues: node.propElse,
      theme,
      target: (path) => ruleTargetOf(doc, node, path),
      valueAt: (path) => valueOf(doc, node, path),
      add: (path, rule) => runInline((d) => addPropRule(d, node.id, path, rule)),
      update: (path, index, patch) => runInline((d) => updatePropRule(d, node.id, path, index, patch)),
      remove: (path, index) => runInline((d) => removePropRule(d, node.id, path, index)),
      move: (path, index, delta) => runInline((d) => movePropRule(d, node.id, path, index, delta)),
      clear: (path) => runInline((d) => clearPropRules(d, node.id, path)),
      setElse: (path, value) => runInline((d) => setPropElse(d, node.id, path, value)),
    }),
    [doc, node, theme],
  );
}

/** Makes the property rows below it conditional-value capable for `node`. */
export function NodeRuleScope({ node, theme, children }: { node: WidgetNode; theme: ThemeDefinition; children: ReactNode }) {
  const host = useNodeRuleHost(node, theme);
  return <RuleHostProvider host={host}>{children}</RuleHostProvider>;
}
