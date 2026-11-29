import { createId } from "./ids";
import { createWidgetNode } from "./factory";
import type { FunctionDefinition } from "./functions";
import { stepsToFlow, type Step } from "./flow-model";
import type { ProjectDocument, ScreenDocument, WidgetNode } from "./types";

/**
 * G-Spend: a complete expense tracker built from the studio's own model (screens, flows, state, custom widgets, functions).
 * Used as a starter and as a stress test for the whole editor/codegen chain. The visual language matches the other starters.
 */

const PRIMARY = "#5B4AF7";
const PRIMARY_DARK = "#3E32B8";
const PRIMARY_SOFT = "#EDE9FE";
const INK = "#111827";
const MUTED = "#6B7280";
const WHITE = "#FFFFFF";
const MINT = "#10B981";

const c = (hex: string) => ({ hex });
const pad = (top: number, right = top, bottom = top, left = right) => ({ top, right, bottom, left });
const shadow = { color: c("#1E1B4B1A"), offsetX: 0, offsetY: 6, blurRadius: 18, spreadRadius: 0 };

const node = (type: Parameters<typeof createWidgetNode>[0], props: Record<string, unknown> = {}, children: WidgetNode[] = []): WidgetNode => {
  const base = createWidgetNode(type);
  return { ...base, props: { ...(base as { props: object }).props, ...props }, children } as unknown as WidgetNode;
};
const text = (value: string, style: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  node("Text", { text: value, style: { fontSize: 14, fontWeight: 400, color: c(INK), ...style }, ...extra });
const btn = (label: string, steps: Step[], options: Record<string, unknown> = {}) =>
  node("Button", {
    label, variant: "filled", enabled: true, backgroundColor: c(PRIMARY), foregroundColor: c(WHITE),
    borderRadius: 14, minHeight: 48, padding: pad(14, 22), fontSize: 15, fontWeight: 600,
    onPressed: stepsToFlow(steps), ...options,
  });
const softBtn = (label: string, steps: Step[]) =>
  btn(label, steps, { variant: "text", backgroundColor: c(PRIMARY_SOFT), foregroundColor: c(PRIMARY_DARK), minHeight: 40, minWidth: 72, padding: pad(10, 12) });
const card = (children: WidgetNode[], options: Record<string, unknown> = {}) => node("Container", {
  width: "infinity", height: undefined,
  decoration: { color: c(WHITE), borderRadius: 18, boxShadow: [shadow] }, padding: pad(16), ...options,
}, [children.length === 1 ? children[0] : node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "start", mainAxisSize: "min", spacing: 6 }, children)]);
const header = (kicker: string, title: string, subtitle: string) => node("Container", {
  width: "infinity", height: undefined, decoration: { color: c(PRIMARY), borderRadius: 28 }, padding: pad(36, 24, 28),
}, [node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "start", mainAxisSize: "min", spacing: 6 }, [
  text(kicker, { fontSize: 11, fontWeight: 700, color: c("#D6D0FF") }),
  text(title, { fontSize: 28, fontWeight: 700, color: c(WHITE) }),
  text(subtitle, { fontSize: 13, color: c("#EDE9FE") }),
])]);
const sectionTitle = (title: string) => text(title, { fontSize: 18, fontWeight: 700 });
const body = (children: WidgetNode[]) => node("Expanded", { flex: 1 }, [
  node("SingleChildScrollView", { scrollDirection: "vertical", padding: pad(20) }, [
    node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "stretch", mainAxisSize: "min", spacing: 16 }, children),
  ]),
]);
const statCard = (value: string, label: string, accent: string) => node("Expanded", { flex: 1 }, [
  card([text(value, { fontSize: 24, fontWeight: 700, color: c(accent) }), text(label, { fontSize: 11, fontWeight: 500, color: c(MUTED) })], { padding: pad(14) }),
]);

const fn = (name: string, params: FunctionDefinition["params"], body: string, doc: string, needsConvert = false): FunctionDefinition => ({
  id: createId("function"), name, params, body, doc, ...(needsConvert ? { imports: ["dart:convert"] } : {}),
});

const SUM = "list.fold<double>(0, (sum, expense) => sum + ((expense['amount'] as num?)?.toDouble() ?? 0))";
const READ_LIST = "List<Map<String, dynamic>>.from(ref.read(expensesProvider) as List? ?? const [])";

export function buildGSpend(doc: ProjectDocument): ProjectDocument {
  const seed = '[{"title":"Weekly groceries","amount":42,"category":"food"},{"title":"Metro card","amount":25,"category":"transport"},{"title":"Coffee with team","amount":12,"category":"food"}]';
  const variables = [
    { id: createId("variable"), name: "expenses", type: "json" as const, initial: seed, scope: { type: "app" as const } },
    { id: createId("variable"), name: "saved", type: "string" as const, initial: seed, scope: { type: "app" as const }, persist: true },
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
  const go = (screenId: string): Step => ({ type: "navigate", screenId, mode: "push" });
  const back: Step = { type: "back" };

  const addExpenseBtn = btn("Add expense", [go("__add")]);
  const transactionsBtn = softBtn("Transactions →", [go("__list")]);
  const budgetsBtn = softBtn("Budgets →", [go("__budgets")]);
  const settingsBtn = softBtn("Settings →", [go("__settings")]);

  const home = doc.screens[0];
  home.name = "Home";
  home.root = node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "stretch", mainAxisSize: "max", spacing: 0 }, [
    header("G-SPEND", "Overview", "Track every franc with clarity."),
    body([
      node("Row", { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 12 }, [
        statCard("€{{state.total}}", "Spent", PRIMARY),
        statCard("€{{state.budget}}", "Budget", MINT),
      ]),
      card([node("CustomWidget", { widgetId: chartDef.id, values: { title: "Recent spending", values: "12,25,18" } } as never)]),
      sectionTitle("Manage"),
      addExpenseBtn,
      transactionsBtn,
      budgetsBtn,
      settingsBtn,
    ]),
  ]);
  home.scaffold = { onLoad: stepsToFlow([call("loadExpenses")]) };

  const add = { ...home, id: createId("screen"), name: "Add expense" };
  add.root = node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "stretch", mainAxisSize: "max", spacing: 0 }, [
    header("NEW", "Add expense", "Small entries, clearer picture."),
    body([
      card([
        node("TextField", { labelText: "Amount", valueVariable: amountInput, border: "outline", filled: true, fillColor: c(WHITE) }),
        node("TextField", { labelText: "Note", valueVariable: noteInput, border: "outline", filled: true, fillColor: c(WHITE) }),
      ]),
      node("Wrap", { spacing: 8, direction: "horizontal", alignment: "start" }, [
        btn("Food", [{ type: "update", variableId: category, op: "set", value: { type: "value", value: "food" } }], { variant: "outlined", backgroundColor: c(WHITE), foregroundColor: c(PRIMARY), minWidth: 84, minHeight: 40 }),
        btn("Transport", [{ type: "update", variableId: category, op: "set", value: { type: "value", value: "transport" } }], { variant: "outlined", backgroundColor: c(WHITE), foregroundColor: c(PRIMARY), minWidth: 104, minHeight: 40 }),
        btn("Other", [{ type: "update", variableId: category, op: "set", value: { type: "value", value: "other" } }], { variant: "outlined", backgroundColor: c(WHITE), foregroundColor: c(PRIMARY), minWidth: 84, minHeight: 40 }),
      ]),
      btn("Save expense", [call("addExpense", [{ type: "variable", variableId: amountInput }, { type: "variable", variableId: category }, { type: "variable", variableId: noteInput }]), back]),
      softBtn("← Back", [back]),
    ]),
  ]);
  add.scaffold = undefined;

  const list = { ...home, id: createId("screen"), name: "Transactions" };
  const template = node("Card", {}, [text("{{title}} · {{amount}} {{category}}")]);
  const listView = node("ListView", { itemSpacing: 8, shrinkWrap: true }, [template]);
  ((listView as { props: { data: unknown } }).props).data = { source: { variableId: expenses }, fields: ["title", "amount", "category"], rows: [["Weekly groceries", "42", "food"], ["Metro card", "25", "transport"]] };
  list.root = node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "stretch", mainAxisSize: "max", spacing: 0 }, [
    header("HISTORY", "Transactions", "Every entry, in one place."),
    body([listView, softBtn("Clear all", [call("clearAll")]), softBtn("← Back", [back])]),
  ]);
  list.scaffold = undefined;

  const budgets = { ...home, id: createId("screen"), name: "Budgets" };
  budgets.root = node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "stretch", mainAxisSize: "max", spacing: 0 }, [
    header("PLAN", "Budgets", "Give every franc a purpose."),
    body([
      card([text("Monthly budget: €{{state.budget}}", { fontSize: 17, fontWeight: 700 }), text("You are on track this month.", { fontSize: 12, color: c(MUTED) })]),
      card([node("TextField", { labelText: "Budget amount", valueVariable: budgetInput, border: "outline" }), btn("Save budget", [call("saveBudget", [{ type: "variable", variableId: budgetInput }])])]),
      softBtn("← Back", [back]),
    ]),
  ]);
  budgets.scaffold = undefined;

  const settings = { ...home, id: createId("screen"), name: "Settings" };
  settings.root = node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "stretch", mainAxisSize: "max", spacing: 0 }, [
    header("PREFERENCES", "Settings", "Make the app yours."),
    body([
      card([node("Switch", { value: false, valueVariable: darkMode }), text("Data is stored on this device.", { fontSize: 12, color: c(MUTED) })]),
      softBtn("Reset data", [call("clearAll")]),
      softBtn("← Back", [back]),
    ]),
  ]);
  settings.scaffold = undefined;

  const screens: ScreenDocument[] = [home, add, list, budgets, settings];
  retarget(addExpenseBtn, screens[1].id);
  retarget(transactionsBtn, screens[2].id);
  retarget(budgetsBtn, screens[3].id);
  retarget(settingsBtn, screens[4].id);

  return {
    ...doc,
    screens,
    components: [],
    customWidgets: [chartDef],
    state: { variables },
    functions,
    connections: [],
    theme: { ...doc.theme, app: { seedColor: PRIMARY, themeMode: "light", useMaterial3: true } },
  };
}

/** Points a navigate step at a screen created after the button was built. */
function retarget(widget: WidgetNode, screenId: string): void {
  const action = (widget as { props: { onPressed?: { type?: string; nodes?: { body: { type: string; screenId?: string } }[] } } }).props.onPressed;
  if (action?.type !== "flow") return;
  for (const item of action.nodes ?? []) if (item.body.type === "navigate") item.body.screenId = screenId;
}
