import { createId } from "./ids";
import { createWidgetNode } from "./factory";
import type { FunctionDefinition } from "./functions";
import { stepsToFlow } from "./flow-model";
import type { ProjectDocument, ScreenDocument, WidgetNode } from "./types";

/**
 * G-Spend: a complete expense tracker built from the studio's own model (screens, flows, state, custom widgets, functions).
 * Used as a starter and as a stress test for the whole editor/codegen chain.
 */

const node = (type: Parameters<typeof createWidgetNode>[0], props: Record<string, unknown> = {}, children: WidgetNode[] = []): WidgetNode => {
  const base = createWidgetNode(type);
  return { ...base, props: { ...(base as { props: object }).props, ...props }, children } as unknown as WidgetNode;
};
const text = (value: string) => node("Text", { text: value });
const button = (label: string, steps: Parameters<typeof stepsToFlow>[0]) => node("Button", { label, onPressed: stepsToFlow(steps) });
const fn = (name: string, params: FunctionDefinition["params"], body: string, doc: string, needsConvert = false): FunctionDefinition => ({
  id: createId("function"), name, params, body, doc, ...(needsConvert ? { imports: ["dart:convert"] } : {}),
});

const SUM = "list.fold<double>(0, (sum, expense) => sum + ((expense['amount'] as num?)?.toDouble() ?? 0))";
const READ_LIST = "List<Map<String, dynamic>>.from(ref.read(expensesProvider) as List? ?? const [])";

export function buildGSpend(doc: ProjectDocument): ProjectDocument {
  const variables = [
    { id: createId("variable"), name: "expenses", type: "json" as const, initial: "[]", scope: { type: "app" as const } },
    { id: createId("variable"), name: "saved", type: "string" as const, initial: "[]", scope: { type: "app" as const }, persist: true },
    { id: createId("variable"), name: "total", type: "double" as const, initial: 0, scope: { type: "app" as const } },
    { id: createId("variable"), name: "budget", type: "double" as const, initial: 1000, scope: { type: "app" as const } },
    { id: createId("variable"), name: "savedBudget", type: "string" as const, initial: "1000", scope: { type: "app" as const }, persist: true },
    { id: createId("variable"), name: "amountInput", type: "string" as const, initial: "", scope: { type: "app" as const } },
    { id: createId("variable"), name: "noteInput", type: "string" as const, initial: "", scope: { type: "app" as const } },
    { id: createId("variable"), name: "budgetInput", type: "string" as const, initial: "1000", scope: { type: "app" as const } },
    { id: createId("variable"), name: "category", type: "string" as const, initial: "food", scope: { type: "app" as const } },
    { id: createId("variable"), name: "darkMode", type: "bool" as const, initial: false, scope: { type: "app" as const } },
  ];
  const [expenses, , , , , amountInput, noteInput, budgetInput, category, darkMode] = variables.map((v) => v.id);

  const chartDef = {
    id: createId("customWidget"),
    name: "SpendChart",
    props: [
      { key: "title", label: "Title", type: "string" as const, default: "Spending by entry" },
      { key: "values", label: "Values", type: "string" as const, default: "12,25,18" },
      { key: "height", label: "Height", type: "double" as const, default: 160 },
    ],
    doc: "A bar chart drawn with plain Flutter widgets; works in the browser preview.",
    body: "final bars = values.split(',').map((s) => double.tryParse(s.trim()) ?? 0).toList();\nfinal biggest = bars.fold<double>(0, (a, b) => a > b ? a : b);\nreturn Column(crossAxisAlignment: CrossAxisAlignment.start, children: [\n  Text(title),\n  SizedBox(height: height, child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [\n    for (final value in bars) Expanded(child: Container(margin: const EdgeInsets.symmetric(horizontal: 2), height: biggest == 0 ? 0 : (value / biggest) * height, decoration: BoxDecoration(color: Colors.blue, borderRadius: BorderRadius.circular(4)))),\n  ])),\n]);\n",
  };

  const functions: FunctionDefinition[] = [
    fn("loadExpenses", [], [
      "final decoded = jsonDecode(ref.read(savedProvider));",
      `final list = decoded is List ? List<Map<String, dynamic>>.from(decoded) : <Map<String, dynamic>>[];`,
      "ref.read(expensesProvider.notifier).set(list);",
      `ref.read(totalProvider.notifier).set(${SUM});`,
      "ref.read(budgetProvider.notifier).set(double.tryParse(ref.read(savedBudgetProvider)) ?? 1000);",
    ].join("\n"), "Loads the saved expenses and budget on app start.", true),
    fn("addExpense", [
      { name: "amount", type: "string" }, { name: "categoryName", type: "string" }, { name: "note", type: "string" },
    ], [
      `final list = ${READ_LIST};`,
      "list.add({'title': note.trim().isEmpty ? categoryName : note.trim(), 'amount': double.tryParse(amount) ?? 0, 'category': categoryName});",
      "ref.read(expensesProvider.notifier).set(list);",
      `ref.read(totalProvider.notifier).set(${SUM});`,
      "ref.read(savedProvider.notifier).set(jsonEncode(list));",
    ].join("\n"), "Adds an expense and persists the list.", true),
    fn("clearAll", [], [
      "ref.read(expensesProvider.notifier).set(<Map<String, dynamic>>[]);",
      "ref.read(totalProvider.notifier).set(0);",
      "ref.read(savedProvider.notifier).set('[]');",
    ].join("\n"), "Deletes every expense."),
    fn("saveBudget", [{ name: "amountText", type: "string" }], [
      "final parsed = double.tryParse(amountText) ?? 1000;",
      "ref.read(budgetProvider.notifier).set(parsed);",
      "ref.read(savedBudgetProvider.notifier).set(parsed.toString());",
    ].join("\n"), "Saves the monthly budget."),
  ];

  const call = (name: string, args: { type: "variable"; variableId: string }[] = []) => ({ type: "call" as const, name, args });
  const go = (screenId: string) => ({ type: "navigate" as const, screenId, mode: "push" as const });

  const home = doc.screens[0];
  home.name = "Home";
  home.root = node("Column", {}, [
    text("G-Spend · expense tracker"),
    text("Spent: {{state.total}} / {{state.budget}}"),
    { ...createWidgetNode("CustomWidget"), props: { widgetId: chartDef.id, values: { title: "Recent spending", values: "12,25,18" } } } as WidgetNode,
    button("Add expense", []),
    button("Transactions", []),
    button("Budgets", []),
    button("Settings", []),
  ]);
  home.scaffold = { onLoad: stepsToFlow([call("loadExpenses")]) };

  const add = { ...home, id: createId("screen"), name: "Add expense" };
  add.root = node("Column", {}, [
    node("TextField", { labelText: "Amount", valueVariable: amountInput }),
    node("TextField", { labelText: "Note", valueVariable: noteInput }),
    button("Food", [{ type: "update", variableId: category, op: "set", value: { type: "value", value: "food" } }]),
    button("Transport", [{ type: "update", variableId: category, op: "set", value: { type: "value", value: "transport" } }]),
    button("Other", [{ type: "update", variableId: category, op: "set", value: { type: "value", value: "other" } }]),
    button("Save expense", [call("addExpense", [{ type: "variable", variableId: amountInput }, { type: "variable", variableId: category }, { type: "variable", variableId: noteInput }]), { type: "back" }]),
  ]);
  add.scaffold = undefined;

  const list = { ...home, id: createId("screen"), name: "Transactions" };
  const template = node("Card", {}, [text("{{title}} · {{amount}} {{category}}")]);
  const listView = node("ListView", { itemSpacing: 8 }, [template]);
  ((listView as { props: { data: unknown } }).props).data = { source: { variableId: expenses }, fields: ["title", "amount", "category"], rows: [["Coffee", "12", "food"], ["Bus", "25", "transport"]] };
  list.root = node("Column", {}, [text("All expenses"), listView, button("Clear all", [call("clearAll")]), button("Back", [{ type: "back" }])]);
  list.scaffold = undefined;

  const budgets = { ...home, id: createId("screen"), name: "Budgets" };
  budgets.root = node("Column", {}, [
    text("Monthly budget: {{state.budget}}"),
    node("TextField", { labelText: "Budget amount", valueVariable: budgetInput }),
    button("Save budget", [call("saveBudget", [{ type: "variable", variableId: budgetInput }])]),
    button("Back", [{ type: "back" }]),
  ]);
  budgets.scaffold = undefined;

  const settings = { ...home, id: createId("screen"), name: "Settings" };
  settings.root = node("Column", {}, [
    node("Switch", { value: false, valueVariable: darkMode }),
    text("Data is stored on this device."),
    button("Reset data", [call("clearAll")]),
    button("Back", [{ type: "back" }]),
  ]);
  settings.scaffold = undefined;

  const screens: ScreenDocument[] = [home, add, list, budgets, settings];
  // Wire navigation now that all screen ids exist.
  (home.root.children as WidgetNode[]).slice(3).forEach((child, i) => {
    ((child as { props: { onPressed: unknown } }).props).onPressed = go(screens[i + 1].id);
  });

  return {
    ...doc,
    screens,
    components: [],
    customWidgets: [chartDef],
    state: { variables },
    functions,
    connections: [],
    theme: { ...doc.theme, app: { seedColor: "#2196F3", themeMode: "system", useMaterial3: true } },
  };
}
