/**
 * AI provider for the studio. Local by default (Ollama), or Claude / Codex through their APIs or their local CLIs.
 * Keys live only in the server environment, never in a project or an export.
 *
 * AI_PROVIDER = ollama | openai-compatible | anthropic | claude-cli | codex-cli
 * AI_BASE_URL / AI_MODEL / AI_API_KEY configure API providers.
 * CLAUDE_BIN / CODEX_BIN override the local CLI executables.
 */
import { spawn } from "node:child_process";

export type AiProvider = "ollama" | "openai-compatible" | "anthropic" | "claude-cli" | "codex-cli";
export type AiConfig = { provider: AiProvider; baseUrl: string; model: string; hasKey: boolean };
export type AiReply = { text: string; config: AiConfig };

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
    case "openai-compatible":
      return { provider, baseUrl: process.env.AI_BASE_URL?.trim().replace(/\/+$/, "") || "", model: process.env.AI_MODEL?.trim() || "gpt-4o-mini", hasKey: Boolean(process.env.AI_API_KEY?.trim()) };
    default:
      return { provider: "ollama", baseUrl: process.env.OLLAMA_BASE_URL?.trim().replace(/\/+$/, "") || "http://127.0.0.1:11434", model: process.env.AI_MODEL?.trim() || "llama3.2", hasKey: false };
  }
}

/** Local providers must not be reachable from a remote browser; API providers are an explicit opt-in. */
export function aiAllowsRequest(config: AiConfig, isLocal: boolean): boolean {
  return config.provider !== "ollama" && config.provider !== "claude-cli" && config.provider !== "codex-cli" || isLocal;
}

const truncate = (text: string) => (text.length > 12000 ? `${text.slice(0, 12000)}\n…[truncated]` : text);

/** Spawns the local Claude/Codex CLI in print mode and captures stdout. */
function runCli(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { env: process.env });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), 120_000);
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", (error) => { clearTimeout(timer); reject(new Error(`${bin} was not found (${error.message}). Install it or set ${bin === "claude" ? "CLAUDE_BIN" : "CODEX_BIN"}.`)); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 && !stdout.trim()) reject(new Error(`${bin} exited with ${code}: ${stderr.slice(-400)}`));
      else resolve(stdout.trim());
    });
  });
}

/** Sends one chat request and returns the assistant text. */
export async function askAi(prompt: string, system: string, context = ""): Promise<AiReply> {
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
    if (config.provider === "codex-cli") {
      const text = await runCli(config.baseUrl, ["exec", `${system}\n\n${userMessage}`]);
      return { text, config };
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
