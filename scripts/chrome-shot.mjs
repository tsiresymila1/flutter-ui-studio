// Deterministic screenshot: wait for the Flutter canvas, then capture with CDP.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const [chrome, url, output, profile] = process.argv.slice(2);
if (!chrome || !url || !output || !profile) {
  console.error("usage: chrome-shot.mjs <chrome> <url> <output.png> <profile-dir>");
  process.exit(2);
}
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });
const portFile = join(profile, "DevToolsActivePort");
const child = spawn(chrome, [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--no-first-run",
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
  "--run-all-compositor-stages-before-draw", "--enable-unsafe-swiftshader",
  `--user-data-dir=${profile}`, "--remote-debugging-port=0", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (message) => { console.error(message); child.kill("SIGKILL"); process.exit(1); };

let port = 0;
for (let i = 0; i < 100; i++) {
  if (existsSync(portFile)) { port = Number(readFileSync(portFile, "utf8").split("\n")[0]); break; }
  await sleep(100);
}
if (!port) fail("Chrome did not open a debugging port");

let page;
for (let i = 0; i < 50; i++) {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    page = targets.find((t) => t.type === "page");
    if (page?.webSocketDebuggerUrl) break;
  } catch { /* still starting */ }
  await sleep(100);
}
if (!page?.webSocketDebuggerUrl) fail("Chrome page target not found");

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error))); else resolve(message.result);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const current = ++id;
  pending.set(current, { resolve, reject });
  ws.send(JSON.stringify({ id: current, method, params }));
});

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 393, height: 852, deviceScaleFactor: 1, mobile: true });
  await send("Page.navigate", { url });
  await send("Emulation.setVirtualTimePolicy", { policy: "advance", budget: 60000, maxVirtualTimeTaskStarvationCount: 10000 });
  const ready = `(function(){const c=document.querySelector('canvas');if(c&&c.width>0&&c.height>0)return true;const p=document.querySelector('flt-glass-pane');const s=p?.shadowRoot?.querySelector('canvas');return !!s&&s.width>0&&s.height>0;})()`;
  let painted = false;
  for (let i = 0; i < 300; i++) {
    const result = await send("Runtime.evaluate", { expression: ready, returnByValue: true });
    if (result.result?.value) { painted = true; break; }
    await sleep(100);
  }
  if (!painted) {
    const debug = await send("Runtime.evaluate", { expression: "JSON.stringify({ready:document.readyState, url:location.href, glasses:document.querySelectorAll('flt-glass-pane').length, canvases:document.querySelectorAll('canvas').length, shadowCanvas:(document.querySelector('flt-glass-pane')?.shadowRoot?.querySelectorAll('canvas')||[]).length, html:document.body?.innerHTML?.slice(-300)})", returnByValue: true });
    fail(`Flutter canvas never appeared: ${debug.result?.value}`);
  }
  await sleep(1200);
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false, fromSurface: true });
  writeFileSync(output, Buffer.from(shot.data, "base64"));
  console.log(`captured ${output}`);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  ws.close();
  child.kill("SIGKILL");
}
