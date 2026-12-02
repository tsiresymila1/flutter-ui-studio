// End-to-end UI check of the studio with headless Chrome driven over CDP.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const URL = process.env.STUDIO_URL || "http://localhost:3000";
const OUT = process.env.UI_E2E_OUT || "exports/ui-e2e";
const PROFILE = process.env.UI_E2E_PROFILE || join(tmpdir(), "studio-ui-e2e-profile");
mkdirSync(OUT, { recursive: true });
rmSync(PROFILE, { recursive: true, force: true });
mkdirSync(PROFILE, { recursive: true });

const chromeLog = join(OUT, "chrome-startup.log");
const child = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars", "--no-first-run",
  `--user-data-dir=${PROFILE}`, "--remote-debugging-port=0", "--window-size=1440,900", "about:blank",
], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SPEC = { name: "AI Profile", widgets: [{ type: "Text", text: "Welcome" }, { type: "Button", label: "Save" }] };
const die = (msg) => { console.error(msg); child.kill("SIGKILL"); process.exit(1); };
const portFile = join(PROFILE, "DevToolsActivePort");

let port = 0;
for (let i = 0; i < 300; i++) {
  if (existsSync(portFile)) { port = Number(readFileSync(portFile, "utf8").split("\n")[0]); break; }
  await sleep(100);
}
if (!port) { try { const log = readFileSync(chromeLog, "utf8").slice(-1500); die(`Chrome debugging port not available. Chrome log tail:\n${log}`); } catch { die("Chrome debugging port not available"); } }

let target;
for (let i = 0; i < 100; i++) {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    target = targets.find((t) => t.type === "page");
    if (target?.webSocketDebuggerUrl) break;
  } catch { /* starting */ }
  await sleep(100);
}
if (!target?.webSocketDebuggerUrl) die("Chrome page target not found");

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
const errors = [];
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.method === "Fetch.requestPaused") {
    const { requestId, request } = message.params;
    if (request.url.includes("/api/auth/session")) {
      void send("Fetch.fulfillRequest", {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
        body: Buffer.from(JSON.stringify({ mode: "off", configured: false, user: null })).toString("base64"),
      }).catch(() => undefined);
    } else if (request.method === "POST" && request.url.includes("/api/ai")) {
      void send("Fetch.fulfillRequest", {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
        body: Buffer.from(JSON.stringify({ text: JSON.stringify(SPEC) })).toString("base64"),
      }).catch(() => undefined);
    } else {
      void send("Fetch.continueRequest", { requestId }).catch(() => undefined);
    }
  }
  if (message.method === "Runtime.exceptionThrown") errors.push(message.params?.exceptionDetails?.text || "exception");
  if (message.method === "Log.entryAdded" && message.params?.entry?.level === "error") errors.push(message.params.entry.text);
  if (message.id && pending.has(message.id)) {
    const handlers = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) handlers.reject(new Error(JSON.stringify(message.error)));
    else handlers.resolve(message.result);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const current = ++id;
  pending.set(current, { resolve, reject });
  ws.send(JSON.stringify({ id: current, method, params }));
});
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  return r.result?.value;
};
const shot = async (name) => {
  const result = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(OUT, name), Buffer.from(result.data, "base64"));
};
const openTools = async () => {
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(100);
  await evaluate("document.querySelector('[aria-label=\\\"More tools\\\"]')?.click()");
  await sleep(300);
};

const waitFor = async (expression, label, timeout = 60000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(expression)) return;
    await sleep(250);
  }
  const dump = await evaluate("JSON.stringify({title:document.title,text:document.body?.innerText?.slice(0,600)})").catch(() => "unavailable");
  await shot("timeout.png").catch(() => undefined);
  die(`Timeout waiting for ${label}: ${dump} errors=${JSON.stringify(errors.slice(-8))}`);
};

const checks = [];
const check = (name, value) => { checks.push({ name, pass: Boolean(value) }); console.log(`${value ? "PASS" : "FAIL"} ${name}`); };

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Network.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*api/ai*", requestStage: "Request" }, { urlPattern: "*api/auth/session*", requestStage: "Request" }] });
  await send("Page.navigate", { url: URL });
  await waitFor("!!document.querySelector(\"[aria-label='Open projects']\")", "studio load");

  check("toolbar renders Projects button", await evaluate("!!document.querySelector('[aria-label=\"Open projects\"]')"));
  check("toolbar renders More tools dropdown", await evaluate("!!document.querySelector('[aria-label=\"More tools\"]')"));
  await openTools();
  check("tools menu has AI and MCP", await evaluate("!!document.querySelector('[aria-label=\"AI assistant\"]') && !!document.querySelector('[aria-label=\"Claude Code MCP bridge\"]')"));
  await evaluate("document.querySelector('[aria-label=\"More tools\"]')?.click()");
  await shot("01-studio.png");

  await evaluate("document.querySelector('[aria-label=\"Open projects\"]').click()");
  await waitFor("!!document.querySelector('[aria-labelledby=\"projects-title\"]')", "projects dialog");
  check("template picker shows 10 real thumbnails", await evaluate("document.querySelectorAll('[aria-labelledby=\"projects-title\"] img[src*=\"/templates/\"]').length === 10"));
  check("thumbnails load", await evaluate("[...document.querySelectorAll('[aria-labelledby=\"projects-title\"] img')].every(i => i.complete && i.naturalWidth > 0)"));
  check("community templates are selectable", await evaluate("!!document.querySelector('[aria-label=\\\"Use Onboarding flow community template\\\"]')"));
  await evaluate("document.querySelector('[aria-label=\\\"Use Onboarding flow community template\\\"]')?.click()");
  await sleep(200);
  const projName = await evaluate("document.querySelector('[aria-labelledby=\\\"projects-title\\\"] [aria-label=\\\"Project name\\\"]')?.value");
  check("community template sets the project name", projName === 'Onboarding flow');
  if (false) console.log("debug");
  await shot("01b-projects.png");
  await evaluate("document.querySelector('[aria-labelledby=\"projects-title\"]').close()");
  await sleep(200);

  await openTools();
  await evaluate("document.querySelector('[aria-label=\"AI assistant\"]').click()");
  await waitFor("!!document.querySelector('[aria-labelledby=\"ai-title\"]')", "AI dialog");
  check("AI dialog opens", await evaluate("!!document.querySelector('[aria-labelledby=\"ai-title\"]')"));
  check("AI dialog has mode cards", await evaluate("document.body.innerText.includes('Generate a screen') && document.body.innerText.includes('Explain the project')"));
  check("AI dialog has prompt textarea", await evaluate("!!document.querySelector('[aria-label=\"AI prompt\"]')"));
  check("AI dialog has send button", await evaluate("!!document.querySelector('[aria-label=\"Send prompt to AI\"]')"));
  check("AI chat empty state", await evaluate("document.body.innerText.includes('What can I help you build')"));
  await shot("02-ai-dialog.png");

  await evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Explain the project'))?.click()");
  await evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('What does this app do'))?.click()");
  check("suggestion fills the prompt", await evaluate("document.querySelector('[aria-label=\"AI prompt\"]').value.length > 10"));

  await evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Generate a screen'))?.click()");
  await evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('A profile screen'))?.click()");
  await evaluate("document.querySelector('[aria-label=\"Send prompt to AI\"]').click()");
  await waitFor("[...document.querySelectorAll('button')].some(b=>b.innerText.includes('Add screen'))", "generated screen card");
  check("assistant answers with a validated spec", await evaluate("document.body.innerText.includes('AI Profile')"));
  await evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Add screen'))?.click()");
  await sleep(500);
  check("generated screen inserted into the editor", await evaluate("(() => { const el = document.querySelector('[aria-labelledby=\"ai-title\"]'); return (!el || !el.open) && document.body.innerText.includes('AI Profile'); })()"));
  await evaluate("document.querySelector('[aria-label=\"Close AI assistant\"]').click()");
  await sleep(300);
  check("AI dialog closes", await evaluate("(() => { const el = document.querySelector('[aria-labelledby=\"ai-title\"]'); return !el || !el.open; })()"));

  await openTools();
  await evaluate("document.querySelector('[aria-label=\"Claude Code MCP bridge\"]').click()");
  await waitFor("document.body.innerText.includes('Claude Code → Studio')", "MCP panel");
  check("MCP panel opens with token field", await evaluate("!!document.querySelector('[aria-label=\"Studio MCP token\"]') && document.body.innerText.includes('Claude Code → Studio')"));
  await shot("03-mcp-panel.png");
  await evaluate("document.querySelector('[aria-label=\\\"Claude Code MCP bridge\\\"]')?.click()");
  await sleep(300);

  check("Push dialog opens", await (async () => {
    await openTools();
    await evaluate("document.querySelector('[aria-label=\"Send push notification\"]')?.click()");
    await waitFor("!!document.querySelector('[aria-labelledby=\"push-title\"]')", "push dialog");
    const ok = await evaluate("!!document.querySelector('[aria-label=\"Notification title\"]')");
    await evaluate("document.querySelector('[aria-label=\"Close push dialog\"]')?.click()");
    return ok;
  })());

  check("Mobile app panel opens with permissions", await (async () => {
    await evaluate("[...document.querySelectorAll('[role=\\\"tablist\\\"]')][0].querySelectorAll('[id^=tab-]')[8]?.click()");
    await waitFor("document.body.innerText.includes('Permissions')", "mobile panel");
    const ok = await evaluate("document.body.innerText.toUpperCase().includes('MOBILE APP') && document.body.innerText.includes('Permissions')");
    return ok;
  })());

  check("Collaboration dialog opens", await (async () => {
    await openTools();
    await evaluate("document.querySelector('[aria-label=\\\"Collaborate in real time\\\"]')?.click()");
    await waitFor("!!document.querySelector('[aria-labelledby=\\\"collab-title\\\"]')", "collab dialog");
    const ok = await evaluate("!!document.querySelector('[aria-label=\\\"Your display name\\\"]')");
    await evaluate("document.querySelector('[aria-label=\\\"Close collaboration dialog\\\"]')?.click()");
    return ok;
  })());

  check("no console errors", errors.length === 0);
  const report = { url: URL, checks, consoleErrors: errors, screenshots: ["01-studio.png", "01b-projects.png", "02-ai-dialog.png", "03-mcp-panel.png"] };
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (checks.some((c) => !c.pass) || errors.length) process.exitCode = 1;
} finally {
  ws.close();
  child.kill("SIGKILL");
}
