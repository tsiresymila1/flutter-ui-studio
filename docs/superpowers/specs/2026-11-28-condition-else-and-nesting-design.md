# Conditions: nested and/or and visibility else-if — short design

**Status:** approved (user chose option 1: else-if in visibility + nested and/or, before nullable)

## Intent
Conditions are used in flows, widget visibility and property rules. The editor only supports a flat list joined by one `and` or `or`; nested groups are shown as "kept as is". Visibility has a single `when` and one final `else`, so there is no else-if.

## Goals
- Edit nested `and` / `or` groups in the shared condition editor, everywhere conditions are edited.
- Add else-if branches to widget visibility and screen-chrome visibility.
- Keep the same semantics in validation, canvas preview and Dart export.

## Non-goals
- Else-if in property rules: they are already an ordered first-match list with an explicit Otherwise value.
- Changing flow `if` / `elseIf`: already done.

## Constraints
- `schemaVersion` stays 1; `elseIf` is optional, existing documents unchanged.
- One condition evaluator per surface: canvas preview, scaffold preview and Dart export must agree.
- Limit: 8 else-if branches, 10 items per group (existing), nesting depth capped in the editor.

## Design
- `Visibility = { when, elseIf?: Condition[], else }`; helper `visibilityHolds(v, holds)` returns true when `when` or any `elseIf` holds.
- Codegen: `visibilityExpr` joins the conditions with ` || ` for widget visibility, chrome parts and list items; `itemTests` uses the same helper.
- Canvas/scaffold preview use `visibilityHolds`.
- `ConditionEditor` becomes recursive: each item can be a comparison, a `not`, or a nested `and`/`or` group, with add-condition / add-group / remove controls.
- `ConditionPanel` shows the `when` condition, a list of else-if rows with their own condition editors, and the final Otherwise choice.
