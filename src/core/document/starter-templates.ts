import { createId } from "./ids";
import { createWidgetNode } from "./factory";
import { stepsToFlow, type Step } from "./flow-model";
import type { FunctionDefinition } from "./functions";
import type { ProjectDocument, ScreenDocument, WidgetNode } from "./types";

/** Shared helpers to build real, editable projects from a declarative description. */

type Child = WidgetNode;
const node = (type: Parameters<typeof createWidgetNode>[0], props: Record<string, unknown> = {}, children: Child[] = []): WidgetNode => {
  const base = createWidgetNode(type);
  return { ...base, props: { ...(base as { props: object }).props, ...props }, children } as unknown as WidgetNode;
};
const text = (value: string) => node("Text", { text: value });
const button = (label: string, steps: Step[]) => node("Button", { label, onPressed: stepsToFlow(steps) });
const field = (labelText: string, variableId: string) => node("TextField", { labelText, valueVariable: variableId });
const card = (children: Child[]) => node("Card", {}, children);
const col = (children: Child[]) => node("Column", {}, children);
const listOf = (fields: string[], sourceId?: string, rows: string[][] = []) => {
  const view = node("ListView", { itemSpacing: 8 }, [card([text(fields.map((f) => `{{${f}}}`).join(" · "))])]);
  (view as { props: { data: unknown } }).props.data = { source: sourceId ? { variableId: sourceId } : undefined, fields, rows };
  return view;
};
const go = (screenId: string): Step => ({ type: "navigate", screenId, mode: "push" });
const back: Step = { type: "back" };
const call = (name: string, args: { type: "variable"; variableId: string }[] = []): Step => ({ type: "call", name, args });
const fn = (name: string, params: FunctionDefinition["params"], body: string, needsConvert = false): FunctionDefinition => ({
  id: createId("function"), name, params, body, ...(needsConvert ? { imports: ["dart:convert"] } : {}),
});

type Var = { id: string; name: string; type: "string" | "int" | "double" | "bool" | "json"; initial: string | number | boolean; scope: { type: "app" }; persist?: boolean };
const vars = (defs: [string, Var["type"], Var["initial"], boolean?][]): Var[] => defs.map(([name, type, initial, persist]) => ({
  id: createId("variable"), name, type, initial, scope: { type: "app" }, ...(persist ? { persist: true } : {}),
}));
const screen = (name: string, children: Child[], onLoad?: Step[]): ScreenDocument => ({
  id: createId("screen"), name, width: 393, height: 852, root: col(children), scaffold: onLoad ? { onLoad: stepsToFlow(onLoad) } : undefined,
});

const READ = "List<Map<String, dynamic>>.from(ref.read(ITEMS) as List? ?? const [])";


/** Points the `navigate` step inside a button's flow at a screen created after the button was built. */
const retarget = (widget: WidgetNode, screenId: string): void => {
  const action = (widget as { props: { onPressed?: { type?: string; nodes?: { body: { type: string; screenId?: string } }[] } } }).props.onPressed;
  if (!action || action.type !== "flow") return;
  for (const flowNode of action.nodes ?? []) {
    if (flowNode.body.type === "navigate") flowNode.body.screenId = screenId;
  }
};

/** Full-featured app specifications. Each builder returns screens, variables and functions. */
export type StarterApp = { screens: ScreenDocument[]; state: { variables: Var[] }; functions: FunctionDefinition[]; customWidgets?: never[] };

function todoApp(): StarterApp {
  const v = vars([["tasks", "json", "[]"], ["saved", "string", "[]", true], ["input", "string", ""], ["done", "json", "[]"]]);
  const [tasks, , input, done] = v.map((x) => x.id);
  const functions = [
    fn("addTask", [], `final list = ${READ.replace("ITEMS", "tasksProvider")};\nlist.add({'title': ref.read(inputProvider), 'done': false});\nref.read(tasksProvider.notifier).set(list);\nref.read(savedProvider.notifier).set(jsonEncode(list));`, true),
    fn("finishTask", [], `final list = ${READ.replace("ITEMS", "tasksProvider")};\nref.read(doneProvider.notifier).set(list.where((task) => task['done'] == true).toList());`),
    fn("loadTasks", [], "final decoded = jsonDecode(ref.read(savedProvider));\nref.read(tasksProvider.notifier).set(decoded is List ? List<Map<String, dynamic>>.from(decoded) : <Map<String, dynamic>>[]);", true),
  ];
  const home = screen("Tasks", [text("My tasks"), field("New task", input), button("Add", [call("addTask")]), listOf(["title", "done"], tasks, [["Buy milk", "false"]]), button("Completed", [go("__done")])], [call("loadTasks")]);
  const doneScreen = screen("Completed", [text("Completed tasks"), listOf(["title"], done, []), button("Back", [back])]);
  retarget(home.root.children[4], doneScreen.id);
  return { screens: [home, doneScreen], state: { variables: v }, functions };
}

function chatApp(): StarterApp {
  const v = vars([["messages", "json", "[]"], ["draft", "string", ""], ["contact", "string", "Alice"], ["saved", "string", "[]", true]]);
  const [messages, draft, ,] = v.map((x) => x.id);
  const functions = [
    fn("sendMessage", [], `final list = ${READ.replace("ITEMS", "messagesProvider")};\nlist.add({'author': 'me', 'body': ref.read(draftProvider)});\nref.read(messagesProvider.notifier).set(list);\nref.read(savedProvider.notifier).set(jsonEncode(list));`, true),
    fn("loadMessages", [], "final decoded = jsonDecode(ref.read(savedProvider));\nref.read(messagesProvider.notifier).set(decoded is List ? List<Map<String, dynamic>>.from(decoded) : <Map<String, dynamic>>[]);", true),
  ];
  const chat = screen("Conversation", [text("Chat with {{state.contact}}"), listOf(["author", "body"], messages, [["Alice", "Hello!"]]), field("Message", draft), button("Send", [call("sendMessage")])], [call("loadMessages")]);
  const contacts = screen("Chats", [text("Conversations"), card([text("Alice")]), card([text("Bob")]), button("Open chat", [go(chat.id)])]);
  return { screens: [contacts, chat], state: { variables: v }, functions };
}

function notesApp(): StarterApp {
  const v = vars([["notes", "json", "[]"], ["title", "string", ""], ["body", "string", ""], ["saved", "string", "[]", true]]);
  const [notes, title, body] = v.map((x) => x.id);
  const functions = [
    fn("saveNote", [], `final list = ${READ.replace("ITEMS", "notesProvider")};\nlist.add({'title': ref.read(titleProvider), 'body': ref.read(bodyProvider)});\nref.read(notesProvider.notifier).set(list);\nref.read(savedProvider.notifier).set(jsonEncode(list));`, true),
    fn("loadNotes", [], "final decoded = jsonDecode(ref.read(savedProvider));\nref.read(notesProvider.notifier).set(decoded is List ? List<Map<String, dynamic>>.from(decoded) : <Map<String, dynamic>>[]);", true),
  ];
  const home = screen("Notes", [text("My notes"), listOf(["title", "body"], notes, [["Idea", "A new app"]]), button("New note", [go("__edit")])], [call("loadNotes")]);
  const editor = screen("Edit note", [field("Title", title), field("Note", body), button("Save", [call("saveNote"), back])]);
  retarget(home.root.children[2], editor.id);
  return { screens: [home, editor], state: { variables: v }, functions };
}

function fitnessApp(): StarterApp {
  const v = vars([["workouts", "json", "[]"], ["minutes", "string", ""], ["saved", "string", "[]", true], ["goal", "double", 300]]);
  const [workouts, minutes, ,] = v.map((x) => x.id);
  const functions = [
    fn("addWorkout", [], `final list = ${READ.replace("ITEMS", "workoutsProvider")};\nlist.add({'kind': 'Training', 'minutes': ref.read(minutesProvider)});\nref.read(workoutsProvider.notifier).set(list);\nref.read(savedProvider.notifier).set(jsonEncode(list));`, true),
    fn("loadWorkouts", [], "final decoded = jsonDecode(ref.read(savedProvider));\nref.read(workoutsProvider.notifier).set(decoded is List ? List<Map<String, dynamic>>.from(decoded) : <Map<String, dynamic>>[]);", true),
  ];
  const home = screen("Workouts", [text("Weekly goal: {{state.goal}} min"), listOf(["kind", "minutes"], workouts, [["Training", "45"]]), field("Minutes", minutes), button("Log workout", [call("addWorkout")]), button("History", [go("__history")])], [call("loadWorkouts")]);
  const history = screen("History", [text("All workouts"), listOf(["kind", "minutes"], workouts, []), button("Back", [back])]);
  retarget(home.root.children[4], history.id);
  return { screens: [home, history], state: { variables: v }, functions };
}

function recipesApp(): StarterApp {
  const v = vars([["recipes", "json", "[]"], ["favorites", "json", "[]"], ["name", "string", ""], ["saved", "string", "[]", true]]);
  const [recipes, , name] = v.map((x) => x.id);
  const functions = [
    fn("addRecipe", [], `final list = ${READ.replace("ITEMS", "recipesProvider")};\nlist.add({'name': ref.read(nameProvider), 'time': '20 min'});\nref.read(recipesProvider.notifier).set(list);\nref.read(savedProvider.notifier).set(jsonEncode(list));`, true),
    fn("loadRecipes", [], "final decoded = jsonDecode(ref.read(savedProvider));\nref.read(recipesProvider.notifier).set(decoded is List ? List<Map<String, dynamic>>.from(decoded) : <Map<String, dynamic>>[]);", true),
  ];
  const grid = node("GridView", { crossAxisCount: 2 }, [card([text("{{name}} · {{time}}")])]);
  (grid as { props: { data: unknown } }).props.data = { source: { variableId: recipes }, fields: ["name", "time"], rows: [["Pasta", "20 min"], ["Salad", "10 min"]] };
  const home = screen("Recipes", [text("Find something good"), grid, field("Recipe name", name), button("Add recipe", [call("addRecipe")]), button("Detail", [go("__detail")])], [call("loadRecipes")]);
  const detail = screen("Recipe detail", [text("{{state.name}}"), text("Ingredients"), listOf(["name", "time"], recipes, []), button("Back", [back])]);
  retarget(home.root.children[4], detail.id);
  return { screens: [home, detail], state: { variables: v }, functions };
}

const BUILDERS: Record<string, () => StarterApp> = { todo: todoApp, chat: chatApp, notes: notesApp, fitness: fitnessApp, recipes: recipesApp };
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
    theme: { ...doc.theme, app: { seedColor: "#2196F3", themeMode: "system", useMaterial3: true } },
  };
}
