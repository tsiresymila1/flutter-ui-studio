import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/** Minimal JSON-RPC client for the Dart analysis server, used for editor features over the generated project. */
export type LspRequest = {
  action: "completion" | "hover" | "signature" | "definition";
  files: { path: string; content: string }[];
  /** File to query, e.g. lib/features/home/presentation/home_screen.dart. */
  path: string;
  /** 0-based line and character, as Monaco reports them. */
  line: number;
  character: number;
};
export type LspResult = { items?: { label: string; detail?: string; kind?: string; insertText?: string }[]; hover?: string; signature?: string; locations?: { path: string; line: number; character: number }[]; error?: string };

const SAFE_PATH = /^[A-Za-z0-9_.\-/]+$/;
const encode = (message: unknown): string => {
  const json = JSON.stringify(message);
  return `Content-Length: ${Buffer.byteLength(json, "utf8")}\r\n\r\n${json}`;
};

/** Reads `Content-Length` framed JSON-RPC messages from a byte stream. */
export function readMessages(chunks: Buffer[]): { messages: Record<string, unknown>[]; rest: Buffer } {
  let buffer = Buffer.concat(chunks);
  const messages: Record<string, unknown>[] = [];
  for (;;) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd < 0) break;
    const header = buffer.subarray(0, headerEnd).toString("ascii");
    const match = /Content-Length:\s*(\d+)/i.exec(header);
    if (!match) {
      buffer = buffer.subarray(headerEnd + 4);
      continue;
    }
    const length = Number(match[1]);
    const start = headerEnd + 4;
    if (buffer.length < start + length) break;
    try {
      messages.push(JSON.parse(buffer.subarray(start, start + length).toString("utf8")) as Record<string, unknown>);
    } catch {
      // Ignore a malformed notification.
    }
    buffer = buffer.subarray(start + length);
  }
  return { messages, rest: buffer };
}

class Client {
  private proc: ChildProcessWithoutNullStreams;
  private nextId = 1;
  private pending = new Map<number, (value: Record<string, unknown>) => void>();
  private chunks: Buffer[] = [];
  private readonly timer: NodeJS.Timeout;

  constructor(dir: string, dartBin: string) {
    this.proc = spawn(dartBin, ["language-server", "--client-id=flutter-ui-studio", "--client-version=1"], { cwd: dir });
    this.proc.stdout.on("data", (chunk: Buffer) => {
      this.chunks.push(chunk);
      const { messages, rest } = readMessages(this.chunks);
      this.chunks = [rest];
      for (const message of messages) {
        const id = typeof message.id === "number" ? message.id : null;
        if (id !== null && this.pending.has(id)) {
          this.pending.get(id)?.(message);
          this.pending.delete(id);
        }
      }
    });
    this.timer = setTimeout(() => this.close(), 30_000);
  }

  request(method: string, params: unknown): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Dart analysis server timed out on ${method}`));
      }, 12_000);
      this.pending.set(id, (value) => {
        clearTimeout(timeout);
        resolve(value);
      });
      this.proc.stdin.write(encode({ jsonrpc: "2.0", id, method, params }));
    });
  }

  notify(method: string, params: unknown): void {
    this.proc.stdin.write(encode({ jsonrpc: "2.0", method, params }));
  }

  close(): void {
    clearTimeout(this.timer);
    this.proc.kill("SIGKILL");
  }
}

/** Resolves packages of a temporary project so `package:flutter/...` imports are known to the analyser. */
function pubGet(dir: string, dartBin: string): Promise<void> {
  const flutterBin = process.env.FLUTTER_BIN?.trim() || "flutter";
  const executable = dartBin === "dart" ? flutterBin : path.join(path.dirname(dartBin), "flutter");
  return new Promise((resolve) => {
    const child = spawn(executable, ["pub", "get", "--offline"], { cwd: dir });
    const timer = setTimeout(() => child.kill("SIGKILL"), 60_000);
    child.on("error", () => { clearTimeout(timer); resolve(); });
    child.on("close", () => { clearTimeout(timer); resolve(); });
  });
}

const cache = new Map<string, LspResult>();
const CACHE_LIMIT = 40;

function uriFor(dir: string, file: string): string {
  return `file://${path.join(dir, file)}`;
}

/** Runs one LSP request against a freshly prepared project directory; results are cached by request + content hash. */
export async function lspRequest(request: LspRequest, dartBin = process.env.DART_BIN?.trim() || "dart"): Promise<LspResult> {
  if (!SAFE_PATH.test(request.path) || request.path.includes("..") || request.line < 0 || request.character < 0) return { error: "Invalid request" };
  const key = createHash("sha1").update(JSON.stringify(request)).digest("hex");
  const cached = cache.get(key);
  if (cached) return cached;
  const dir = await mkdtemp(path.join(os.tmpdir(), "studio-lsp-"));
  let client: Client | null = null;
  try {
    for (const file of request.files) {
      if (!SAFE_PATH.test(file.path) || file.path.includes("..") || file.content.length > 2_000_000) continue;
      const target = path.join(dir, file.path);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, file.content);
    }
    await pubGet(dir, dartBin);
    client = new Client(dir, dartBin);
    await client.request("initialize", {
      processId: process.pid,
      rootUri: `file://${dir}`,
      capabilities: { textDocument: { completion: { completionItem: { snippetSupport: true } } } },
      workspaceFolders: null,
    });
    client.notify("initialized", {});
    const content = request.files.find((f) => f.path === request.path)?.content ?? "";
    client.notify("textDocument/didOpen", { textDocument: { uri: uriFor(dir, request.path), languageId: "dart", version: 1, text: content } });
    const params = { textDocument: { uri: uriFor(dir, request.path) }, position: { line: request.line, character: request.character } };
    if (request.action === "completion") {
      const reply = await client.request("textDocument/completion", { ...params, context: { triggerKind: 1 } });
      const list = (Array.isArray(reply.result) ? reply.result : ((reply.result as { items?: unknown[] })?.items ?? [])) as Record<string, unknown>[];
      return finish(cache, key, { items: list.slice(0, 40).map((item) => ({
        label: String(item.label ?? ""),
        detail: item.detail ? String(item.detail) : undefined,
        kind: typeof item.kind === "number" ? String(item.kind) : undefined,
        insertText: typeof item.insertText === "string" ? item.insertText : undefined,
      })) });
    }
    if (request.action === "hover") {
      const reply = await client.request("textDocument/hover", params) as { result?: { contents?: { value?: string } | { value?: string }[] } };
      const contents = reply.result?.contents;
      const text = Array.isArray(contents) ? contents.map((c) => c.value ?? "").join("\n") : (contents as { value?: string } | undefined)?.value ?? "";
      return finish(cache, key, { hover: text });
    }
    if (request.action === "signature") {
      const reply = await client.request("textDocument/signatureHelp", params) as { result?: { signatures?: { label: string; documentation?: { value?: string } | string }[] } };
      const signature = reply.result?.signatures?.[0];
      return finish(cache, key, { signature: signature ? `${signature.label}${signature.documentation ? `\n${typeof signature.documentation === "string" ? signature.documentation : signature.documentation.value ?? ""}` : ""}` : "" });
    }
    const reply = await client.request("textDocument/definition", params) as { result?: { uri?: string; range?: { start?: { line?: number; character?: number } } }[] | { uri?: string; range?: { start?: { line?: number; character?: number } } } };
    const found = Array.isArray(reply.result) ? reply.result : reply.result ? [reply.result] : [];
    return finish(cache, key, { locations: found.map((loc) => ({ path: path.relative(dir, decodeURIComponent(loc.uri ?? "")), line: (loc.range?.start?.line ?? 0) + 1, character: (loc.range?.start?.character ?? 0) + 1 })) });
  } finally {
    client?.close();
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function finish(cache: Map<string, LspResult>, key: string, result: LspResult): LspResult {
  cache.set(key, result);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  return result;
}
