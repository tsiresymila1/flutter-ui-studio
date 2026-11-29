import { createId } from "./ids";
import { createWidgetNode } from "./factory";
import { stepsToFlow, type Step } from "./flow-model";
import type { FunctionDefinition } from "./functions";
import type { ProjectDocument, ScreenDocument, WidgetNode } from "./types";

/**
 * Full-featured starters built from one design system: a light editorial palette, an 8dp spacing rhythm,
 * card surfaces, clear type hierarchy and seeded sample data. Every app is editable in the studio.
 */

const PRIMARY = "#5B4AF7";
const PRIMARY_DARK = "#3E32B8";
const PRIMARY_SOFT = "#EDE9FE";
const INK = "#111827";
const MUTED = "#6B7280";
const WHITE = "#FFFFFF";
const MINT = "#10B981";
const AMBER = "#F59E0B";

const c = (hex: string) => ({ hex });
const pad = (top: number, right = top, bottom = top, left = right) => ({ top, right, bottom, left });
const shadow = { color: c("#1E1B4B1A"), offsetX: 0, offsetY: 6, blurRadius: 18, spreadRadius: 0 };

const node = (type: Parameters<typeof createWidgetNode>[0], props: Record<string, unknown> = {}, children: WidgetNode[] = []): WidgetNode => {
  const base = createWidgetNode(type);
  return { ...base, props: { ...(base as { props: object }).props, ...props }, children } as unknown as WidgetNode;
};

const txt = (text: string, style: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  node("Text", { text, style: { fontSize: 14, fontWeight: 400, color: c(INK), ...style }, ...extra });

const btn = (label: string, steps: Step[], options: Record<string, unknown> = {}) =>
  node("Button", {
    label,
    variant: "filled",
    enabled: true,
    backgroundColor: c(PRIMARY),
    foregroundColor: c(WHITE),
    borderRadius: 14,
    minHeight: 48,
    padding: pad(14, 22),
    fontSize: 15,
    fontWeight: 600,
    onPressed: stepsToFlow(steps),
    ...options,
  });

const softBtn = (label: string, steps: Step[], extra: Record<string, unknown> = {}) => btn(label, steps, { variant: "text", backgroundColor: c(PRIMARY_SOFT), foregroundColor: c(PRIMARY_DARK), minHeight: 40, minWidth: 72, padding: pad(10, 12), ...extra });

const card = (children: WidgetNode[], options: Record<string, unknown> = {}) => {
  const content = children.length === 1
    ? children[0]
    : node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "start", mainAxisSize: "min", spacing: 6 }, children);
  return node("Container", {
    width: "infinity",
    height: undefined,
    decoration: { color: c(WHITE), borderRadius: 18, boxShadow: [shadow] },
    padding: pad(16),
    ...options,
  }, [content]);
};

const header = (kicker: string, title: string, subtitle: string) =>
  node("Container", {
    width: "infinity",
    height: undefined,
    decoration: { color: c(PRIMARY), borderRadius: 28 },
    padding: pad(36, 24, 28),
  }, [
    node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "start", mainAxisSize: "min", spacing: 6 }, [
      txt(kicker, { fontSize: 11, fontWeight: 700, color: c("#D6D0FF") }),
      txt(title, { fontSize: 28, fontWeight: 700, color: c(WHITE) }),
      txt(subtitle, { fontSize: 13, color: c("#EDE9FE") }),
    ]),
  ]);

const sectionTitle = (title: string, action?: WidgetNode) =>
  node("Row", { mainAxisAlignment: "spaceBetween", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 12 }, [
    txt(title, { fontSize: 18, fontWeight: 700 }),
    ...(action ? [action] : []),
  ]);

const field = (label: string, variableId: string, extra: Record<string, unknown> = {}) =>
  node("TextField", { labelText: label, border: "outline", filled: true, fillColor: c(WHITE), valueVariable: variableId, ...extra });

const go = (screenId: string): Step => ({ type: "navigate", screenId, mode: "push" });
const back: Step = { type: "back" };
const call = (name: string, args: { type: "variable"; variableId: string }[] = []): Step => ({ type: "call", name, args });

const fn = (name: string, params: FunctionDefinition["params"], body: string, needsConvert = false): FunctionDefinition => ({
  id: createId("function"),
  name,
  params,
  body,
  imports: needsConvert ? ["dart:convert"] : [],
});

type Var = { id: string; name: string; type: "string" | "int" | "double" | "bool" | "json"; initial: string | number | boolean; scope: { type: "app" }; persist?: boolean };
const vars = (defs: [string, Var["type"], Var["initial"], boolean?][]): Var[] =>
  defs.map(([name, type, initial, persist]) => ({
    id: createId("variable"),
    name,
    type,
    initial,
    scope: { type: "app" },
    ...(persist ? { persist: true } : {}),
  }));

/** Points a navigate step at a screen created after the button was built. */
const retarget = (widget: WidgetNode, screenId: string) => {
  const action = (widget as { props: { onPressed?: { type?: string; nodes?: { body: { type: string; screenId?: string } }[] } } }).props.onPressed;
  if (action?.type !== "flow") return;
  for (const item of action.nodes ?? []) if (item.body.type === "navigate") item.body.screenId = screenId;
};

const screen = (name: string, children: WidgetNode[], onLoad?: Step[]): ScreenDocument => ({
  id: createId("screen"),
  name,
  width: 393,
  height: 852,
  root: node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "stretch", mainAxisSize: "max", spacing: 0 }, [
    ...children,
  ]),
  scaffold: onLoad ? { onLoad: stepsToFlow(onLoad) } : undefined,
});

/** Scrollable body under a fixed header. */
const body = (children: WidgetNode[]) =>
  node("Expanded", { flex: 1 }, [
    node("SingleChildScrollView", { scrollDirection: "vertical", padding: pad(20) }, [
      node("Column", { mainAxisAlignment: "start", crossAxisAlignment: "stretch", mainAxisSize: "min", spacing: 16 }, children),
    ]),
  ]);

const listView = (variableId: string, fields: string[], rows: string[][], makeRow: (fields: string[]) => WidgetNode) => {
  const view = node("ListView", { scrollDirection: "vertical", shrinkWrap: true, itemSpacing: 12 }, [makeRow(fields)]);
  (view as { props: { data: unknown } }).props.data = { source: { variableId }, fields, rows };
  return view;
};

const READ = (name: string) => `List<Map<String, dynamic>>.from(ref.read(${name}Provider) as List? ?? const [])`;
const LOAD = (name: string) => `final decoded = jsonDecode(ref.read(savedProvider));\nref.read(${name}Provider.notifier).set(decoded is List ? List<Map<String, dynamic>>.from(decoded) : <Map<String, dynamic>>[]);`;

const statCard = (value: string, label: string, accent: string) =>
  node("Expanded", { flex: 1 }, [
    card([
      txt(value, { fontSize: 24, fontWeight: 700, color: c(accent) }),
      txt(label, { fontSize: 11, fontWeight: 500, color: c(MUTED) }),
    ], { padding: pad(14) }),
  ]);

export type StarterApp = { screens: ScreenDocument[]; state: { variables: Var[] }; functions: FunctionDefinition[] };

/* ─────────────────────────── Tasks ─────────────────────────── */

function todoApp(): StarterApp {
  const seed = '[{"title":"Prepare sprint demo","done":"false"},{"title":"Review pull requests","done":"false"},{"title":"Send weekly update","done":"true"}]';
  const v = vars([
    ["tasks", "json", seed],
    ["saved", "string", seed, true],
    ["input", "string", ""],
    ["done", "json", '[{"title":"Send weekly update"}]'],
  ]);
  const [tasks, , input, done] = v.map((x) => x.id);
  const functions = [
    fn("addTask", [], `final list = ${READ("tasks")};\nlist.add({'title': ref.read(inputProvider), 'done': 'false'});\nref.read(tasksProvider.notifier).set(list);\nref.read(savedProvider.notifier).set(jsonEncode(list));`, true),
    fn("finishTask", [], `final list = ${READ("tasks")};\nref.read(doneProvider.notifier).set(list.where((task) => task['done'] == 'true').toList());`),
    fn("loadTasks", [], LOAD("tasks"), true),
  ];
  const row = (f: string[]) => card([
    txt("{{title}}", { fontSize: 15, fontWeight: 600 }),
    txt(`{{${f[1]}}} · Due today`, { fontSize: 11, color: c(MUTED) }),
  ], { padding: pad(14) });
  const openDone = softBtn("Done", [go("__done")], { minWidth: 72, padding: pad(10, 12) });
  const main = screen("Tasks", [
    header("TODAY", "My tasks", "A calmer way to get things done."),
    body([
      node("Row", { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 12 }, [
        node("Expanded", { flex: 1 }, [field("New task", input)]),
        btn("Add", [call("addTask")], { minWidth: 72, fontSize: 14, padding: pad(12, 14) }),
      ]),
      sectionTitle("Your tasks", openDone),
      listView(tasks, ["title", "done"], [["Prepare sprint demo", "false"], ["Review pull requests", "false"], ["Send weekly update", "true"]], row),
    ]),
  ], [call("loadTasks")]);
  const doneScreen = screen("Completed", [
    header("PROGRESS", "Completed", "Small wins add up."),
    body([
      card([txt("3 tasks finished this week", { fontSize: 15, fontWeight: 600, color: c(MINT) })]),
      listView(done, ["title"], [["Send weekly update"]], () => card([txt("✓  {{title}}", { fontSize: 14, fontWeight: 600, color: c(MINT) })], { padding: pad(14) })),
      softBtn("← Back", [back]),
    ]),
  ]);
  retarget(openDone, doneScreen.id);
  return { screens: [main, doneScreen], state: { variables: v }, functions };
}

/* ─────────────────────────── Chat ─────────────────────────── */

function chatApp(): StarterApp {
  const seed = '[{"author":"Alice","body":"See you at 3?"},{"author":"me","body":"Sure, bringing notes."}]';
  const v = vars([
    ["messages", "json", seed],
    ["draft", "string", ""],
    ["contact", "string", "Alice"],
    ["saved", "string", seed, true],
    ["search", "string", ""],
  ]);
  const [messages, draft, , , search] = v.map((x) => x.id);
  const functions = [
    fn("sendMessage", [], `final list = ${READ("messages")};\nlist.add({'author': 'me', 'body': ref.read(draftProvider)});\nref.read(messagesProvider.notifier).set(list);\nref.read(savedProvider.notifier).set(jsonEncode(list));`, true),
    fn("loadMessages", [], LOAD("messages"), true),
  ];
  const open = btn("Open chat →", [go("__chat")], { minWidth: 130 });
  const contacts = screen("Chats", [
    header("MESSAGES", "Chats", "Stay close to the people who matter."),
    body([
      field("Search conversations", search, { prefixIcon: "search" }),
      sectionTitle("Recent", txt("2 chats", { fontSize: 12, color: c(MUTED) })),
      ...["Alice · Design sync", "Bob · Weekend plans"].map((t) => card([
        node("Row", { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 12 }, [
          node("Container", { width: 44, height: 44, decoration: { color: c(PRIMARY_SOFT), borderRadius: 14 }, alignment: "center" }, [txt(t[0], { fontSize: 16, fontWeight: 700, color: c(PRIMARY_DARK) })]),
          txt(t, { fontSize: 14, fontWeight: 600 }),
        ]),
      ])),
      open,
    ]),
  ]);
  const chat = screen("Conversation", [
    header("CHAT", "Alice", "Usually replies in a few minutes"),
    body([
      listView(messages, ["author", "body"], [["Alice", "See you at 3?"], ["me", "Sure, bringing notes."]], (f) => card([
        txt(`{{${f[0]}}}`, { fontSize: 12, fontWeight: 700, color: c(PRIMARY) }),
        txt(`{{${f[1]}}}`, { fontSize: 14 }),
      ], { padding: pad(14) })),
      node("Row", { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 12 }, [
        node("Expanded", { flex: 1 }, [field("Write a message", draft)]),
        btn("Send", [call("sendMessage")], { minWidth: 90 }),
      ]),
      softBtn("← Chats", [back]),
    ]),
  ], [call("loadMessages")]);
  retarget(open, chat.id);
  return { screens: [contacts, chat], state: { variables: v }, functions };
}

/* ─────────────────────────── Notes ─────────────────────────── */

function notesApp(): StarterApp {
  const seed = '[{"title":"Product ideas","body":"A calmer onboarding flow"},{"title":"Reading list","body":"Three books for the holidays"},{"title":"Trip plan","body":"Book the train, find a café"}]';
  const v = vars([
    ["notes", "json", seed],
    ["title", "string", ""],
    ["body", "string", ""],
    ["saved", "string", seed, true],
  ]);
  const [notes, title, bodyVar] = v.map((x) => x.id);
  const functions = [
    fn("saveNote", [], `final list = ${READ("notes")};\nlist.add({'title': ref.read(titleProvider), 'body': ref.read(bodyProvider)});\nref.read(notesProvider.notifier).set(list);\nref.read(savedProvider.notifier).set(jsonEncode(list));`, true),
    fn("loadNotes", [], LOAD("notes"), true),
  ];
  const newNote = btn("+  New note", [go("__edit")]);
  const grid = node("GridView", { scrollDirection: "vertical", crossAxisCount: 2, mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 0.92, shrinkWrap: true }, [
    card([txt("{{title}}", { fontSize: 15, fontWeight: 700 }), txt("{{body}}", { fontSize: 12, color: c(MUTED) }, { maxLines: 2, overflow: "ellipsis" })], { height: 150, padding: pad(16) }),
  ]);
  (grid as { props: { data: unknown } }).props.data = { source: { variableId: notes }, fields: ["title", "body"], rows: [["Product ideas", "A calmer onboarding flow"], ["Reading list", "Three books for the holidays"], ["Trip plan", "Book the train"]] };
  const home = screen("Notes", [
    header("LIBRARY", "My notes", "Ideas worth keeping, all in one place."),
    body([
      sectionTitle("All notes", txt("3 notes", { fontSize: 12, color: c(MUTED) })),
      grid,
      node("Expanded", { flex: 1 }, [newNote]),
    ]),
  ], [call("loadNotes")]);
  const editor = screen("Edit note", [
    header("NEW", "Write a note", "Give the idea a name, then let it flow."),
    body([
      field("Title", title),
      field("Note", bodyVar, { maxLines: 6 }),
      btn("Save note", [call("saveNote"), back]),
    ]),
  ]);
  retarget(newNote, editor.id);
  return { screens: [home, editor], state: { variables: v }, functions };
}

/* ─────────────────────────── Fitness ─────────────────────────── */

function fitnessApp(): StarterApp {
  const seed = '[{"kind":"Morning run","minutes":"35"},{"kind":"Strength","minutes":"50"},{"kind":"Cycling","minutes":"42"}]';
  const v = vars([
    ["workouts", "json", seed],
    ["minutes", "string", ""],
    ["saved", "string", seed, true],
    ["goal", "double", 300],
  ]);
  const [workouts, minutes, ,] = v.map((x) => x.id);
  const functions = [
    fn("addWorkout", [], `final list = ${READ("workouts")};\nlist.add({'kind': 'Training', 'minutes': ref.read(minutesProvider)});\nref.read(workoutsProvider.notifier).set(list);\nref.read(savedProvider.notifier).set(jsonEncode(list));`, true),
    fn("loadWorkouts", [], LOAD("workouts"), true),
  ];
  const history = softBtn("History →", [go("__history")]);
  const progress = card([
    txt("Weekly goal", { fontSize: 12, fontWeight: 600, color: c(MUTED) }),
    node("Row", { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 8 }, [
      txt("127", { fontSize: 28, fontWeight: 700, color: c(PRIMARY) }),
      txt("/ 300 min", { fontSize: 13, color: c(MUTED) }),
    ]),
    node("Container", { width: "infinity", height: 10, decoration: { color: c("#E5E7EB"), borderRadius: 8 } }, [
      node("Container", { width: 155, height: 10, decoration: { color: c(MINT), borderRadius: 8 } }, []),
    ]),
  ]);
  const main = screen("Workouts", [
    header("ACTIVITY", "Workouts", "Every minute counts. Keep going."),
    body([
      progress,
      sectionTitle("Recent activity", history),
      listView(workouts, ["kind", "minutes"], [["Morning run", "35"], ["Strength", "50"], ["Cycling", "42"]], (f) => card([
        node("Row", { mainAxisAlignment: "spaceBetween", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 12 }, [
          txt(`{{${f[0]}}}`, { fontSize: 14, fontWeight: 600 }),
          txt(`{{${f[1]}}} min`, { fontSize: 13, fontWeight: 700, color: c(PRIMARY) }),
        ]),
      ], { padding: pad(14) })),
      node("Row", { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 12 }, [
        node("Expanded", { flex: 1 }, [field("Minutes", minutes)]),
        btn("Log", [call("addWorkout")], { minWidth: 88 }),
      ]),
    ]),
  ], [call("loadWorkouts")]);
  const historyScreen = screen("History", [
    header("HISTORY", "All workouts", "Your consistency, in one list."),
    body([
      listView(workouts, ["kind", "minutes"], [["Morning run", "35"], ["Strength", "50"], ["Cycling", "42"]], (f) => card([txt(`{{${f[0]}}} · {{${f[1]}}} min`, { fontSize: 14 })], { padding: pad(14) })),
      softBtn("← Back", [back]),
    ]),
  ]);
  retarget(history, historyScreen.id);
  return { screens: [main, historyScreen], state: { variables: v }, functions };
}

/* ─────────────────────────── Recipes ─────────────────────────── */

function recipesApp(): StarterApp {
  const seed = '[{"name":"Creamy pasta","time":"20 min"},{"name":"Garden salad","time":"10 min"},{"name":"Salmon bowl","time":"25 min"},{"name":"Berry oats","time":"8 min"}]';
  const v = vars([
    ["recipes", "json", seed],
    ["favorites", "json", "[]"],
    ["name", "string", ""],
    ["saved", "string", seed, true],
  ]);
  const [recipes, , name] = v.map((x) => x.id);
  const functions = [
    fn("addRecipe", [], `final list = ${READ("recipes")};\nlist.add({'name': ref.read(nameProvider), 'time': '20 min'});\nref.read(recipesProvider.notifier).set(list);\nref.read(savedProvider.notifier).set(jsonEncode(list));`, true),
    fn("loadRecipes", [], LOAD("recipes"), true),
  ];
  const detail = btn("See details →", [go("__detail")], { minWidth: 130 });
  const chips = node("Wrap", { spacing: 8, direction: "horizontal", alignment: "start" }, [
    node("Container", { width: 90, height: 34, decoration: { color: c(PRIMARY), borderRadius: 17 }, alignment: "center" }, [txt("All", { fontSize: 12, fontWeight: 600, color: c(WHITE) })]),
    node("Container", { width: 90, height: 34, decoration: { color: c(WHITE), borderRadius: 17 }, alignment: "center" }, [txt("Quick", { fontSize: 12, color: c(MUTED) })]),
    node("Container", { width: 90, height: 34, decoration: { color: c(WHITE), borderRadius: 17 }, alignment: "center" }, [txt("Healthy", { fontSize: 12, color: c(MUTED) })]),
  ]);
  const grid = node("GridView", { scrollDirection: "vertical", crossAxisCount: 2, mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 0.82, shrinkWrap: true }, [
    card([
      node("Container", { width: "infinity", height: 76, decoration: { color: c(PRIMARY_SOFT), borderRadius: 14 }, alignment: "center" }, [txt("✦", { fontSize: 26, color: c(PRIMARY) })]),
      txt("{{name}}", { fontSize: 14, fontWeight: 700 }),
      txt("{{time}} · Easy", { fontSize: 11, color: c(MUTED) }),
    ], { padding: pad(12) }),
  ]);
  (grid as { props: { data: unknown } }).props.data = { source: { variableId: recipes }, fields: ["name", "time"], rows: [["Creamy pasta", "20 min"], ["Garden salad", "10 min"], ["Salmon bowl", "25 min"], ["Berry oats", "8 min"]] };
  const home = screen("Recipes", [
    header("DISCOVER", "Recipes", "Good food, made simple."),
    body([
      chips,
      sectionTitle("For you", detail),
      grid,
      node("Row", { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 12 }, [
        node("Expanded", { flex: 1 }, [field("Recipe name", name)]),
        btn("Add", [call("addRecipe")], { minWidth: 88 }),
      ]),
    ]),
  ], [call("loadRecipes")]);
  const detailScreen = screen("Recipe detail", [
    header("DETAIL", "{{state.name}}", "A simple favourite from your collection."),
    body([
      card([txt("Ingredients", { fontSize: 16, fontWeight: 700 }), txt("Fresh, seasonal and easy to find.", { fontSize: 13, color: c(MUTED) })]),
      card([txt("Steps", { fontSize: 16, fontWeight: 700 }), txt("Prepare, cook, enjoy.", { fontSize: 13, color: c(MUTED) })]),
      softBtn("← Back", [back]),
    ]),
  ]);
  retarget(detail, detailScreen.id);
  return { screens: [home, detailScreen], state: { variables: v }, functions };
}


/* ─────────────────────────── Blank ─────────────────────────── */

function blankApp(): StarterApp {
  const v = vars([["title", "string", ""]]);
  return {
    screens: [screen("Home", [
      header("START", "Your canvas", "A clean screen, ready for your idea."),
      body([
        card([txt("Build something great", { fontSize: 17, fontWeight: 700 }), txt("Drag widgets from the library, then shape the theme and add logic in the panels.", { fontSize: 13, color: c(MUTED) })]),
        card([txt("Next steps", { fontSize: 15, fontWeight: 700 }), txt("1. Add a screen  2. Drop a widget  3. Preview in DartPad", { fontSize: 13, color: c(MUTED) })]),
        btn("Start building", [], {}),
      ]),
    ])],
    state: { variables: v },
    functions: [],
  };
}

/* ─────────────────────────── Auth ─────────────────────────── */

function authApp(): StarterApp {
  const v = vars([["email", "string", ""], ["password", "string", ""], ["signedIn", "bool", false, true]]);
  const [email, password] = v.map((x) => x.id);
  const functions = [
    fn("signIn", [], `if (ref.read(emailProvider).trim().isNotEmpty && ref.read(passwordProvider).isNotEmpty) {\n  ref.read(signedInProvider.notifier).set(true);\n}`),
  ];
  const create = btn("Create an account →", [go("__signup")], { variant: "outlined", backgroundColor: c(WHITE), foregroundColor: c(PRIMARY) });
  const signInBtn = btn("Sign in", [call("signIn"), go("__home")]);
  const main = screen("Sign in", [
    header("WELCOME", "Sign in", "Good to see you again."),
    body([
      card([
        txt("Account", { fontSize: 17, fontWeight: 700 }),
        field("Email", email),
        field("Password", password, { obscureText: true }),
        signInBtn,
        txt("Use any email and password to continue.", { fontSize: 11, color: c(MUTED) }),
      ]),
      softBtn("Forgot password?", []),
      create,
    ]),
  ]);
  const signup = screen("Create account", [
    header("JOIN", "Create account", "A few details and you are in."),
    body([
      card([field("Email", email), field("Password", password, { obscureText: true }), btn("Create account", [back])]),
      softBtn("← Back to sign in", [back]),
    ]),
  ]);
  const home = screen("Home", [
    header("SIGNED IN", "Welcome!", "You are ready to go."),
    body([card([txt("Authentication complete", { fontSize: 17, fontWeight: 700 }), txt("This screen is protected by your sign-in flow.", { fontSize: 13, color: c(MUTED) })]), softBtn("← Sign out", [back])]),
  ]);
  retarget(create, signup.id);
  retarget(signInBtn, home.id);
  return { screens: [main, signup, home], state: { variables: v }, functions };
}

/* ─────────────────────────── Dashboard ─────────────────────────── */

function dashboardApp(): StarterApp {
  const seed = '[{"label":"New order","detail":"#1042 · €49.00"},{"label":"New signup","detail":"amira@example.com"},{"label":"Payment received","detail":"€129.00"}]';
  const v = vars([["activity", "json", seed], ["saved", "string", seed, true]]);
  const [activity] = v.map((x) => x.id);
  const functions = [fn("loadActivity", [], LOAD("activity"), true)];
  const report = btn("View report →", [go("__report")], { variant: "text", backgroundColor: c(PRIMARY_SOFT), foregroundColor: c(PRIMARY_DARK), minWidth: 100 });
  const main = screen("Dashboard", [
    header("OVERVIEW", "Dashboard", "Here is what is happening today."),
    body([
      node("Row", { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 12 }, [
        statCard("€12.4k", "Revenue", PRIMARY),
        statCard("1,284", "Users", MINT),
        statCard("96", "Orders", AMBER),
      ]),
      sectionTitle("Recent activity", report),
      card([
        txt("Sales this week", { fontSize: 15, fontWeight: 700 }),
        node("Container", { width: "infinity", height: 14, decoration: { color: c("#E5E7EB"), borderRadius: 8 } }, [
          node("Container", { width: 220, height: 14, decoration: { color: c(PRIMARY), borderRadius: 8 } }, []),
        ]),
      ]),
      listView(activity, ["label", "detail"], [["New order", "#1042 · €49.00"], ["New signup", "amira@example.com"], ["Payment received", "€129.00"]], (f) => card([
        txt(`{{${f[0]}}}`, { fontSize: 14, fontWeight: 600 }),
        txt(`{{${f[1]}}}`, { fontSize: 11, color: c(MUTED) }),
      ], { padding: pad(14) })),
    ]),
  ], [call("loadActivity")]);
  const reportScreen = screen("Report", [
    header("REPORT", "This month", "The numbers behind the work."),
    body([
      node("Row", { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 12 }, [statCard("+18%", "Growth", MINT), statCard("4.8", "Rating", AMBER)]),
      card([txt("Steady growth", { fontSize: 15, fontWeight: 700 }), txt("Revenue is up every week this month.", { fontSize: 13, color: c(MUTED) })]),
      softBtn("← Back", [back]),
    ]),
  ]);
  retarget(report, reportScreen.id);
  return { screens: [main, reportScreen], state: { variables: v }, functions };
}

/* ─────────────────────────── Commerce ─────────────────────────── */

function commerceApp(): StarterApp {
  const seed = '[{"name":"Linen shirt","price":"€49"},{"name":"Ceramic mug","price":"€18"},{"name":"Desk lamp","price":"€79"},{"name":"Canvas tote","price":"€24"}]';
  const v = vars([["products", "json", seed], ["cart", "json", "[]"], ["saved", "string", seed, true]]);
  const [products] = v.map((x) => x.id);
  const functions = [fn("loadProducts", [], LOAD("products"), true)];
  const grid = node("GridView", { scrollDirection: "vertical", crossAxisCount: 2, mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 0.78, shrinkWrap: true }, [
    card([
      node("Container", { width: "infinity", height: 88, decoration: { color: c(PRIMARY_SOFT), borderRadius: 14 }, alignment: "center" }, [txt("✦", { fontSize: 28, color: c(PRIMARY) })]),
      txt("{{name}}", { fontSize: 14, fontWeight: 700 }),
      txt("{{price}}", { fontSize: 13, fontWeight: 700, color: c(PRIMARY) }),
    ], { padding: pad(12) }),
  ]);
  (grid as { props: { data: unknown } }).props.data = { source: { variableId: products }, fields: ["name", "price"], rows: [["Linen shirt", "€49"], ["Ceramic mug", "€18"], ["Desk lamp", "€79"], ["Canvas tote", "€24"]] };
  const cart = btn("View cart →", [go("__cart")]);
  const main = screen("Products", [
    header("SHOP", "Products", "A few things worth keeping."),
    body([
      node("Wrap", { spacing: 8, direction: "horizontal", alignment: "start" }, [
        node("Container", { width: 84, height: 34, decoration: { color: c(PRIMARY), borderRadius: 17 }, alignment: "center" }, [txt("All", { fontSize: 12, fontWeight: 600, color: c(WHITE) })]),
        node("Container", { width: 84, height: 34, decoration: { color: c(WHITE), borderRadius: 17 }, alignment: "center" }, [txt("Home", { fontSize: 12, color: c(MUTED) })]),
        node("Container", { width: 84, height: 34, decoration: { color: c(WHITE), borderRadius: 17 }, alignment: "center" }, [txt("Gifts", { fontSize: 12, color: c(MUTED) })]),
      ]),
      sectionTitle("New arrivals", cart),
      grid,
    ]),
  ], [call("loadProducts")]);
  const cartScreen = screen("Cart", [
    header("BAG", "Your cart", "Ready when you are."),
    body([
      card([txt("3 items", { fontSize: 16, fontWeight: 700 }), txt("Free delivery on orders over €50.", { fontSize: 12, color: c(MUTED) })]),
      softBtn("← Continue shopping", [back]),
    ]),
  ]);
  retarget(cart, cartScreen.id);
  return { screens: [main, cartScreen], state: { variables: v }, functions };
}

const BUILDERS: Record<string, () => StarterApp> = { blank: blankApp, auth: authApp, dashboard: dashboardApp, commerce: commerceApp, todo: todoApp, chat: chatApp, notes: notesApp, fitness: fitnessApp, recipes: recipesApp };
export const hasFullTemplate = (kind: string): boolean => kind in BUILDERS;

/** Applies a full-featured template to a fresh document. */
export function applyFullTemplate(doc: ProjectDocument, kind: string): ProjectDocument {
  const build = BUILDERS[kind];
  if (!build) return doc;
  const app = build();
  return {
    ...doc,
    screens: app.screens,
    state: app.state,
    functions: app.functions,
    components: [],
    connections: [],
    theme: { ...doc.theme, app: { seedColor: PRIMARY, themeMode: "light", useMaterial3: true } },
  };
}
