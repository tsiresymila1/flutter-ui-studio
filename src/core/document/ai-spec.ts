import { z } from "zod";
import { createWidgetNode } from "./factory";
import { stepSchema, stepsToFlow, type Step } from "./flow-model";
import type { StateVariable } from "./state";
import type { WidgetNode } from "./types";

/** Strict spec accepted from the AI. Anything outside it is refused before touching the document. */
const widgetSpec = z.strictObject({
  type: z.enum(["Text", "Button", "TextField", "Card", "Switch", "ListView", "Row", "Column"]),
  text: z.string().max(200).optional(),
  label: z.string().max(60).optional(),
  labelText: z.string().max(60).optional(),
  variableName: z.string().max(40).optional(),
  itemLabel: z.string().max(40).optional(),
});
export const aiScreenSchema = z.strictObject({ name: z.string().min(1).max(60), widgets: z.array(widgetSpec).min(1).max(12) });
export type AiScreenSpec = z.infer<typeof aiScreenSchema>;

/** Parses an AI reply that may be wrapped in markdown fences. */
export function parseAiScreen(text: string): { ok: true; spec: AiScreenSpec } | { ok: false; error: string } {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  let value: unknown;
  try {
    value = JSON.parse(cleaned);
  } catch {
    return { ok: false, error: "The AI did not reply with valid JSON." };
  }
  const parsed = aiScreenSchema.safeParse(value);
  if (!parsed.success) return { ok: false, error: `Invalid screen spec: ${parsed.error.issues[0]?.message ?? "unknown field"}` };
  return { ok: true, spec: parsed.data };
}

/** Converts the validated spec into studio nodes. Variable names are bound only when they already exist. */
export function aiSpecToNodes(spec: AiScreenSpec, variables: readonly StateVariable[]): WidgetNode[] {
  const byName = new Map(variables.map((v) => [v.name, v.id]));
  return spec.widgets.map((widget) => {
    const variableId = widget.variableName ? byName.get(widget.variableName) : undefined;
    const props: Record<string, unknown> = {};
    switch (widget.type) {
      case "Text": props.text = widget.text ?? widget.label ?? ""; break;
      case "Button": props.label = widget.label ?? widget.text ?? "Continue"; break;
      case "TextField": props.labelText = widget.labelText ?? widget.label ?? "Value"; if (variableId) props.valueVariable = variableId; break;
      case "Card": break;
      case "Switch": props.value = false; if (variableId) props.valueVariable = variableId; break;
      case "ListView": props.data = { fields: [widget.itemLabel ?? "title"], rows: [] }; break;
      case "Row":
      case "Column": props.mainAxisAlignment = "start"; props.crossAxisAlignment = "start"; break;
    }
    const base = createWidgetNode(widget.type);
    const children = widget.type === "Card" ? [{ ...createWidgetNode("Text"), props: { text: widget.text ?? widget.label ?? "Card" }, children: [] } as WidgetNode] : [];
    return { ...base, props: { ...(base as { props: object }).props, ...props }, children } as WidgetNode;
  });
}


/** Strict spec accepted for an AI-generated action flow. Accepts either a raw step array or `{ steps: [...] }`. */
export function parseAiFlow(text: string): { ok: true; steps: Step[] } | { ok: false; error: string } {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  let value: unknown;
  try {
    value = JSON.parse(cleaned);
  } catch {
    return { ok: false, error: "The AI did not reply with valid JSON." };
  }
  const candidate = (typeof value === "object" && value !== null && !Array.isArray(value) && Array.isArray((value as { steps?: unknown }).steps))
    ? (value as { steps: unknown }).steps
    : value;
  const parsed = z.array(stepSchema).min(1).max(20).safeParse(candidate);
  if (!parsed.success) return { ok: false, error: `Invalid flow: ${parsed.error.issues[0]?.message ?? "unknown step"}` };
  return { ok: true, steps: parsed.data };
}

/** Converts validated steps into a FlowAction ready for a widget's onPressed or a screen's onLoad. */
export function aiFlowToAction(steps: Step[]): ReturnType<typeof stepsToFlow> {
  return stepsToFlow(steps);
}
