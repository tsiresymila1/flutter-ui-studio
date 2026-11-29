/**
 * AI provider for the studio. Local by default (Ollama), or Claude / Codex through their APIs or their local CLIs.
 * Keys live only in the server environment, never in a project or an export.
 *
 * AI_PROVIDER = ollama | openai-compatible | anthropic | claude-cli | codex-cli | opencode-cli
 * AI_BASE_URL / AI_MODEL / AI_API_KEY configure API providers.
 * CLAUDE_BIN / CODEX_BIN / OPENCODE_BIN override the local CLI executables.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type AiProvider = "ollama" | "openai-compatible" | "anthropic" | "claude-cli" | "codex-cli" | "opencode-cli";
export type AiConfig = { provider: AiProvider; baseUrl: string; model: string; hasKey: boolean };
export type AiReply = { text: string; config: AiConfig };
/** Whether a local agent CLI is installed and runnable. */
export function cliAvailable(bin: string): boolean {
  try {
    return spawnSync(bin, ["--version"], { stdio: "ignore", timeout: 5000 }).status === 0;
  } catch {
    return false;
  }
}

export function aiConfig(): AiConfig {
  const explicit = process.env.AI_PROVIDER?.trim().toLowerCase() as AiProvider | undefined;
  let provider: AiProvider = explicit ?? "ollama";
  if (!explicit) {
    if (process.env.AI_BASE_URL?.trim()) provider = "openai-compatible";
    else if (process.env.ANTHROPIC_API_KEY?.trim()) provider = "anthropic";
  }
  switch (provider) {
    case "anthropic":
      return { provider, baseUrl: process.env.AI_BASE_URL?.trim().replace(/\/+$/, "") || "https://api.anthropic.com", model: process.env.AI_MODEL?.trim() || "claude-sonnet-4-5", hasKey: Boolean(process.env.ANTHROPIC_API_KEY?.trim()) };
    case "claude-cli":
      return { provider, baseUrl: process.env.CLAUDE_BIN?.trim() || "claude", model: "local CLI", hasKey: false };
    case "codex-cli":
      return { provider, baseUrl: process.env.CODEX_BIN?.trim() || "codex", model: "local CLI", hasKey: false };
    case "opencode-cli":
      return { provider, baseUrl: process.env.OPENCODE_BIN?.trim() || "opencode", model: process.env.AI_MODEL?.trim() || "opencode/hy4-flash-free", hasKey: false };
    case "openai-compatible":
      return { provider, baseUrl: process.env.AI_BASE_URL?.trim().replace(/\/+$/, "") || "", model: process.env.AI_MODEL?.trim() || "gpt-4o-mini", hasKey: Boolean(process.env.AI_API_KEY?.trim()) };
    default:
      return { provider: "ollama", baseUrl: process.env.OLLAMA_BASE_URL?.trim().replace(/\/+$/, "") || "http://127.0.0.1:11434", model: process.env.AI_MODEL?.trim() || "llama3.2", hasKey: false };
  }
}

/** Local providers must not be reachable from a remote browser; API providers are an explicit opt-in. */
export function aiAllowsRequest(config: AiConfig, isLocal: boolean): boolean {
  return config.provider !== "ollama" && config.provider !== "claude-cli" && config.provider !== "codex-cli" && config.provider !== "opencode-cli" || isLocal;
}

const truncate = (text: string) => (text.length > 12000 ? `${text.slice(0, 12000)}\n…[truncated]` : text);

/** Spawns the local Claude/Codex CLI in print mode and captures stdout. */
function runCli(bin: string, args: string[], lastMessageFile?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), 120_000);
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", (error) => { clearTimeout(timer); reject(new Error(`${bin} was not found (${error.message}). Install it or set CLAUDE_BIN / CODEX_BIN / OPENCODE_BIN.`)); });
    child.on("close", async (code) => {
      clearTimeout(timer);
      const fromFile = lastMessageFile ? await readFile(lastMessageFile, "utf8").catch(() => "") : "";
      const answer = (fromFile || stdout).trim();
      if (code !== 0 && !answer) reject(new Error(`${bin} exited with ${code}: ${stderr.slice(-400)}`));
      else resolve(answer);
    });
  });
}

/** Extracts assistant text from `opencode run --format json` JSONL events. */
export function extractJsonlText(output: string): string {
  const parts: string[] = [];
  for (const line of output.split("\n")) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line) as { type?: string; part?: { type?: string; text?: string } };
      if (event.type === "text" && typeof event.part?.text === "string") parts.push(event.part.text);
    } catch {
      // Ignore non-JSON lines (e.g. a CLI notice printed to stdout).
    }
  }
  return parts.join("");
}

/** Forces Codex to emit a machine-readable screen spec when the caller asks for generation. */
const SCREEN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "widgets"],
  properties: {
    name: { type: "string", minLength: 1, maxLength: 60 },
    widgets: {
      type: "array", minItems: 1, maxItems: 12,
      items: {
        type: "object", additionalProperties: false,
        properties: {
          type: { type: "string", enum: ["Text", "Button", "TextField", "Card", "Switch", "ListView", "Row", "Column"] },
          text: { type: "string" }, label: { type: "string" }, labelText: { type: "string" }, variableName: { type: "string" }, itemLabel: { type: "string" },
        },
        required: ["type"],
      },
    },
  },
};

/** Sends one chat request and returns the assistant text. */
export async function askAi(prompt: string, system: string, context = "", expectJson = false): Promise<AiReply> {
  const config = aiConfig();
  if (!prompt.trim() || prompt.length > 6000) throw new Error("Prompt must be between 1 and 6000 characters");
  const userMessage = context ? `${truncate(context)}\n\n---\n\n${prompt}` : prompt;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  try {
    if (config.provider === "claude-cli") {
      const text = await runCli(config.baseUrl, ["-p", "--system-prompt", system, userMessage]);
      return { text, config };
    }
    if (config.provider === "opencode-cli") {
      const args = ["run", "--model", config.model, "--format", "json", "--archived", "--title", "Studio AI", `${system}\n\nDo not use any tools or edit files.\n\n${userMessage}`];
      const output = await runCli(config.baseUrl, args);
      return { text: extractJsonlText(output) || output, config };
    }
    if (config.provider === "codex-cli") {
      const dir = await mkdtemp(path.join(os.tmpdir(), "studio-codex-"));
      const messageFile = path.join(dir, "message.txt");
      try {
        const args = ["exec", "--color", "never", "-o", messageFile];
        if (expectJson) {
          const schemaFile = path.join(dir, "schema.json");
          await writeFile(schemaFile, JSON.stringify(SCREEN_SCHEMA));
          args.push("--output-schema", schemaFile);
        }
        args.push(`${system}\n\n${userMessage}`);
        const text = await runCli(config.baseUrl, args, messageFile);
        return { text, config };
      } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
    if (config.provider === "anthropic") {
      const response = await fetch(`${config.baseUrl}/v1/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY?.trim() ?? "", "anthropic-version": "2023-06-01" },
        signal: controller.signal,
        body: JSON.stringify({ model: config.model, max_tokens: 2048, system, messages: [{ role: "user", content: userMessage }] }),
      });
      if (!response.ok) throw new Error(`Claude API returned ${response.status}`);
      const data = (await response.json()) as { content?: { type?: string; text?: string }[] };
      return { text: (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n"), config };
    }
    if (config.provider === "ollama") {
      const response = await fetch(`${config.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ model: config.model, stream: false, messages: [{ role: "system", content: system }, { role: "user", content: userMessage }] }),
      });
      if (!response.ok) throw new Error(`Ollama returned ${response.status}. Start it and pull ${config.model} (ollama pull ${config.model}).`);
      const data = (await response.json()) as { message?: { content?: string } };
      return { text: data.message?.content ?? "", config };
    }
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(config.hasKey ? { Authorization: `Bearer ${process.env.AI_API_KEY!.trim()}` } : {}) },
      signal: controller.signal,
      body: JSON.stringify({ model: config.model, temperature: 0.2, messages: [{ role: "system", content: system }, { role: "user", content: userMessage }] }),
    });
    if (!response.ok) throw new Error(`AI API returned ${response.status}`);
    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    return { text: data.choices?.[0]?.message?.content ?? "", config };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("The AI request timed out after 120 seconds");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
