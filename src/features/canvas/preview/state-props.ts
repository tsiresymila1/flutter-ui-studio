import { BINDING_TYPES, STATE_PLACEHOLDER_PATTERN, isBindableWidget, type StateVariable, type WidgetNode } from "@/core/document";

/** `{{state.name}}` → the variable's initial value; unknown names stay as written. */
export function interpolateState(text: string, variables: readonly StateVariable[]): string {
  if (variables.length === 0) return text;
  return text.replace(STATE_PLACEHOLDER_PATTERN, (whole, name: string) => {
    const v = variables.find((x) => x.name === name);
    return v ? String(v.initial) : whole;
  });
}

/**
 * The node as the canvas shows it: bound widgets take their variable's `initial` value (clamped to what Flutter allows),
 * and `{{state.x}}` texts are filled in. The canvas has no run-time state; DartPad runs the real app.
 * Returns the same object when nothing changes.
 */
export function applyStateToNode(node: WidgetNode, variables: readonly StateVariable[]): WidgetNode {
  if (variables.length === 0 || node.type === "Unsupported") return node;
  if (node.type === "Text") {
    const text = interpolateState(node.props.text, variables);
    return text === node.props.text ? node : { ...node, props: { ...node.props, text } };
  }
  if (node.type === "Button") {
    const label = interpolateState(node.props.label, variables);
    return label === node.props.label ? node : { ...node, props: { ...node.props, label } };
  }
  if (!isBindableWidget(node.type)) return node;
  const id = (node.props as { valueVariable?: string }).valueVariable;
  const variable = id ? variables.find((v) => v.id === id) : undefined;
  if (!variable || variable.type !== BINDING_TYPES[node.type]) return node;
  const initial = variable.initial;
  switch (node.type) {
    case "Checkbox":
    case "Switch":
      return { ...node, props: { ...node.props, value: initial === true } } as WidgetNode;
    case "Slider": {
      const { min, max } = node.props;
      return { ...node, props: { ...node.props, value: Math.min(max, Math.max(min, Number(initial))) } };
    }
    case "RadioGroup":
      return { ...node, props: { ...node.props, selected: Math.min(node.props.options.length - 1, Math.max(0, Number(initial))) } };
    case "TextField":
      return typeof initial === "string" && initial !== "" ? ({ ...node, props: { ...node.props, value: initial } } as WidgetNode) : node;
    default:
      return node;
  }
}
