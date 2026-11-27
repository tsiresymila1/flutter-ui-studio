import { call, named, printExpr, raw, ternary, type DartArg, type DartExpr } from "./dart-ast";

/**
 * Conditional values in the generated code. A widget (or a piece of screen chrome) is generated once as it is and once per rule with
 * that rule's value in place; `mergeVariants` then turns the differences into ternaries at the exact argument they touch:
 *
 *   Text('Hi', style: TextStyle(fontSize: ref.watch(sizeProvider) > 3 ? 20 : 14))
 *
 * so any property works (nested, unset, enums, colors, icons...) without per-property code. First matching rule wins, in the order
 * the rules are listed; the normal value is the default.
 */

export type Variant = {
  /** The property path the rule belongs to: the rules of one path are an ordered chain. */
  group: string;
  /** The Dart condition. */
  test: string;
  /** The generated expression with this rule's value in place. */
  expr: DartExpr;
};

/**
 * What an argument is while it is left out, when it is not nullable (`null` is wrong for `Row(spacing:)`, `Container(clipBehavior:)`...).
 * Keyed `Callee.argument`, then by `argument` alone. Anything else is `null`: a nullable parameter, whose default is exactly that.
 */
const ABSENT: Record<string, string> = {
  "Row.spacing": "0",
  "Column.spacing": "0",
  "Wrap.spacing": "0",
  "Wrap.runSpacing": "0",
  "Row.mainAxisAlignment": "MainAxisAlignment.start",
  "Column.mainAxisAlignment": "MainAxisAlignment.start",
  "Row.crossAxisAlignment": "CrossAxisAlignment.center",
  "Column.crossAxisAlignment": "CrossAxisAlignment.center",
  "Row.mainAxisSize": "MainAxisSize.max",
  "Column.mainAxisSize": "MainAxisSize.max",
  "Wrap.alignment": "WrapAlignment.start",
  "Wrap.runAlignment": "WrapAlignment.start",
  "Wrap.crossAxisAlignment": "WrapCrossAlignment.start",
  "Wrap.direction": "Axis.horizontal",
  "Container.clipBehavior": "Clip.none",
  "Card.clipBehavior": "Clip.none",
  "Stack.clipBehavior": "Clip.hardEdge",
  "Stack.alignment": "AlignmentDirectional.topStart",
  "Expanded.flex": "1",
  "Flexible.flex": "1",
  "Spacer.flex": "1",
  "BoxDecoration.shape": "BoxShape.rectangle",
  "SafeArea.top": "true",
  "SafeArea.bottom": "true",
  "SafeArea.left": "true",
  "SafeArea.right": "true",
  "AppBar.automaticallyImplyLeading": "true",
  "TabBar.isScrollable": "false",
  "TextField.obscureText": "false",
  "TextField.enabled": "true",
  "TextField.readOnly": "false",
  "TextField.autofocus": "false",
  "TextField.maxLines": "1",
  "Opacity.opacity": "1",
  "ListView.scrollDirection": "Axis.vertical",
  "ListView.shrinkWrap": "false",
  "ListView.reverse": "false",
  "GridView.scrollDirection": "Axis.vertical",
  "SingleChildScrollView.scrollDirection": "Axis.vertical",
  "Image.fit": "BoxFit.scaleDown",
  "BoxConstraints.minWidth": "0.0",
  "BoxConstraints.minHeight": "0.0",
  "BoxConstraints.maxWidth": "double.infinity",
  "BoxConstraints.maxHeight": "double.infinity",
  "enabled": "true",
};

const absent = (callee: string, arg: string): DartExpr => raw(ABSENT[`${callee}.${arg}`] ?? ABSENT[arg] ?? "null");

/** Value constructors: a rule picks the whole value (`c ? Color(0xFFFF0000) : Color(0xFF112233)`), it does not rewrite its digits. */
const VALUE_CALLS: ReadonlySet<string> = new Set(["Color", "Offset", "Size", "Duration", "Radius.circular", "BorderRadius.circular", "EdgeInsets.all", "EdgeInsets.symmetric", "EdgeInsets.only", "EdgeInsets.fromLTRB", "Alignment"]);

/** Argument bags where "nothing" and an empty one look the same: a rule can add to them piece by piece (`TextStyle(fontSize: c ? 20 : null)`) instead of replacing them. */
const EMPTY_IS_NULL: ReadonlySet<string> = new Set(["TextStyle", "BoxDecoration", "ElevatedButton.styleFrom", "FilledButton.styleFrom", "OutlinedButton.styleFrom", "TextButton.styleFrom"]);

const text = (expr: DartExpr): string => printExpr(expr, 0, 0);

/** The chain `t1 ? v1 : t2 ? v2 : base`: first matching rule wins. */
const chain = (base: DartExpr, variants: readonly Variant[]): DartExpr => variants.reduceRight<DartExpr>((otherwise, v) => ternary(v.test, v.expr, otherwise), base);

const positionals = (args: readonly DartArg[]): DartArg[] => args.filter((a) => a.name === undefined);

/** Whether `expr` has the same outline as `base`, so the two can be merged piece by piece instead of as a whole. */
function sameShape(base: DartExpr, expr: DartExpr): boolean {
  if (base.kind !== expr.kind) return false;
  switch (base.kind) {
    case "call":
      return expr.kind === "call" && base.name === expr.name && !VALUE_CALLS.has(base.name) && positionals(base.args).length === positionals(expr.args).length;
    case "list":
      return expr.kind === "list" && base.items.length === expr.items.length;
    case "if":
      return expr.kind === "if" && base.test === expr.test;
    case "ternary":
      return expr.kind === "ternary" && base.test === expr.test;
    case "raw":
      return true;
  }
}

/** The groups (paths) of `variants`, each in its original order, that differ from `base` in at least one variant. */
function changedGroups(base: DartExpr, variants: readonly Variant[]): Variant[][] {
  const baseText = text(base);
  const groups = new Map<string, Variant[]>();
  for (const v of variants) groups.set(v.group, [...(groups.get(v.group) ?? []), v]);
  return [...groups.values()].filter((g) => g.some((v) => text(v.expr) !== baseText));
}

/**
 * Merges `base` with the variants that differ from it. Only the groups that actually change something at a given place take part in
 * that place's chain; a group's rules all do (an earlier rule equal to the default still wins over a later one).
 */
export function mergeVariants(declared: DartExpr, variants: readonly Variant[]): DartExpr {
  // An unset argument that rules fill with the same kind of bag is merged as an empty bag, so several rules combine.
  const callee = declared.kind === "raw" && declared.code === "null" ? variants.find((v) => v.expr.kind === "call")?.expr : undefined;
  const merged = callee?.kind === "call" && EMPTY_IS_NULL.has(callee.name) && variants.every((v) => (v.expr.kind === "call" && v.expr.name === callee.name) || text(v.expr) === "null");
  const base = merged && callee?.kind === "call" ? call(callee.name, []) : declared;
  // An unset bag and an empty one are the same: a variant that leaves it unset is "no change".
  const groups = changedGroups(base, merged ? variants.map((v) => (text(v.expr) === "null" ? { ...v, expr: base } : v)) : variants);
  if (groups.length === 0) return declared;
  const shaped = groups.filter((g) => g.every((v) => sameShape(base, v.expr))).flat();
  const loose = groups.filter((g) => !g.every((v) => sameShape(base, v.expr))).flat();
  // Rules whose result has another outline (a different widget, a list of another length): the whole expression is chosen.
  const inner = shaped.length === 0 ? base : mergeShaped(base, shaped);
  return loose.length === 0 ? inner : chain(inner, loose);
}

function mergeShaped(base: DartExpr, variants: readonly Variant[]): DartExpr {
  switch (base.kind) {
    case "call": {
      const callee = base.name;
      const asCall = (v: Variant): Extract<DartExpr, { kind: "call" }> => v.expr as Extract<DartExpr, { kind: "call" }>;
      const namedOrder: string[] = [];
      for (const a of [base, ...variants.map(asCall)].flatMap((c) => c.args)) if (a.name !== undefined && !namedOrder.includes(a.name)) namedOrder.push(a.name);
      const mergeArg = (find: (c: Extract<DartExpr, { kind: "call" }>) => DartArg | undefined, fallback: DartExpr): DartExpr => {
        const own = find(base)?.value ?? fallback;
        const parts: Variant[] = variants.map((v) => ({ ...v, expr: find(asCall(v))?.value ?? fallback }));
        return mergeVariants(own, parts);
      };
      const out: DartArg[] = [];
      // Positional arguments keep their places; named ones keep the base order, then the ones only a rule adds.
      positionals(base.args).forEach((arg, i) => {
        const at = (c: Extract<DartExpr, { kind: "call" }>) => positionals(c.args)[i];
        out.push({ value: mergeArg(at, arg.value) });
      });
      const named_ = namedOrder.map((name) => ({ name, value: mergeArg((c) => c.args.find((a) => a.name === name), absent(callee, name)) }));
      // Keep the original argument order of the base call (positional first, as generated).
      const order = base.args.map((a) => a.name);
      const sorted = [...named_].sort((a, b) => {
        const ia = order.indexOf(a.name);
        const ib = order.indexOf(b.name);
        return (ia === -1 ? order.length : ia) - (ib === -1 ? order.length : ib);
      });
      const args = [...out, ...sorted.map((n) => named(n.name, n.value))];
      // `child` / `children` stay last (Flutter's `sort_child_properties_last`), also when a rule adds an argument.
      const isChild = (a: DartArg) => a.name === "child" || a.name === "children";
      return call(callee, [...args.filter((a) => !isChild(a)), ...args.filter(isChild)]);
    }
    case "list": {
      const items = base.items.map((item, i) => mergeVariants(item, variants.map((v) => ({ ...v, expr: (v.expr as Extract<DartExpr, { kind: "list" }>).items[i] }))));
      return { kind: "list", items };
    }
    case "if":
      return { kind: "if", test: base.test, then: mergeVariants(base.then, variants.map((v) => ({ ...v, expr: (v.expr as Extract<DartExpr, { kind: "if" }>).then }))) };
    case "ternary": {
      const as = (v: Variant) => v.expr as Extract<DartExpr, { kind: "ternary" }>;
      return {
        kind: "ternary",
        test: base.test,
        then: mergeVariants(base.then, variants.map((v) => ({ ...v, expr: as(v).then }))),
        otherwise: mergeVariants(base.otherwise, variants.map((v) => ({ ...v, expr: as(v).otherwise }))),
      };
    }
    case "raw":
      return chain(base, variants);
  }
}
