#!/usr/bin/env node
// Standalone Local Run for a hosted studio: `pnpm runner` (Node 22.18+).
// It exposes the same /run API as the studio's own server on 127.0.0.1, behind a pairing code, so the studio in your
// browser can build and hot-restart your project with the Flutter SDK installed on this machine.
import { randomBytes } from "node:crypto";
import http from "node:http";
import { detectFlutter, getState, run, stop } from "../src/server/flutter-runner.ts";

const PORT = Number(process.env.RUNNER_PORT ?? 4455);
const TOKEN = process.env.RUNNER_TOKEN || randomBytes(4).toString("hex").replace(/(.{4})(.{4})/, "$1-$2");
const MAX_BODY = 45 * 1024 * 1024;

const cors = (req) => ({
  "Access-Control-Allow-Origin": req.headers.origin ?? "*",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  // Chrome asks before a public https page may reach a private (localhost) address.
  "Access-Control-Allow-Private-Network": "true",
  "Access-Control-Max-Age": "600",
  Vary: "Origin",
});
const send = (req, res, status, body) => {
  res.writeHead(status, { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
};
const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("Project too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors(req));
    return res.end();
  }
  if (url.pathname === "/ping") return send(req, res, 200, { runner: "flutter-ui-studio", version: 1 });
  if (url.pathname !== "/run") return send(req, res, 404, { error: "Not found" });
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(req, res, 401, { error: "Wrong pairing code. Copy the code the runner printed." });
  try {
    if (req.method === "GET") {
      if (getState().flutter === null) await detectFlutter();
      return send(req, res, 200, getState());
    }
    if (req.method === "DELETE") {
      await stop();
      return send(req, res, 200, getState());
    }
    if (req.method === "POST") {
      const body = JSON.parse(await readBody(req));
      if (typeof body?.projectId !== "string" || !Array.isArray(body.files)) return send(req, res, 400, { error: "Bad request" });
      if ((await detectFlutter()) === null) return send(req, res, 424, { error: "Flutter was not found on this machine. Install it (flutter.dev) or set FLUTTER_BIN, then restart the runner." });
      void run(body.files, body.projectId);
      return send(req, res, 200, { started: true });
    }
    return send(req, res, 405, { error: "Method not allowed" });
  } catch (e) {
    return send(req, res, 400, { error: e instanceof Error ? e.message : "Bad request" });
  }
});

// Loopback only: nothing else on the network can reach it.
server.listen(PORT, "127.0.0.1", async () => {
  const flutter = await detectFlutter();
  console.log(`\nFlutter UI Studio runner listening on http://127.0.0.1:${PORT}`);
  console.log(flutter ? `Using ${flutter}` : "Flutter not found: install it or set FLUTTER_BIN.");
  console.log(`\n  Pairing code:  ${TOKEN}\n\nIn the studio, press Run, then paste this code. Ctrl+C stops the runner.\n`);
});
const quit = async () => {
  await stop();
  process.exit(0);
};
process.on("SIGINT", quit);
process.on("SIGTERM", quit);
