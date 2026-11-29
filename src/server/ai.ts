/**
 * AI provider for the studio. Local by default (Ollama on localhost), or any OpenAI-compatible endpoint through
 * AI_BASE_URL / AI_MODEL / AI_API_KEY. Keys live only in the server environment, never in a project or an export.
 */
export type AiConfig = { provider: "ollama" | "openai-compatible"; baseUrl: string; model: string; hasKey: boolean };
export type AiReply = { text: string; config: AiConfig };

export function aiConfig(): AiConfig {
  const configured = process.env.AI_BASE_URL?.trim();
  if (configured) {
    return {
      provider: "openai-compatible",
      baseUrl: configured.replace(/\/+$/, ""),
      model: process.env.AI_MODEL?.trim() || "gpt-4o-mini",
      hasKey: Boolean(process.env.AI_API_KEY?.trim()),
    };
  }
  return {
    provider: "ollama",
    baseUrl: process.env.OLLAMA_BASE_URL?.trim().replace(/\/+$/, "") || "http://127.0.0.1:11434",
    model: process.env.AI_MODEL?.trim() || "llama3.2",
    hasKey: false,
  };
}

/** Local providers must not be reachable from a remote browser; remote providers are opted in explicitly. */
export function aiAllowsRequest(config: AiConfig, isLocal: boolean): boolean {
  return config.provider === "openai-compatible" || isLocal;
}

const truncate = (text: string) => (text.length > 12000 ? `${text.slice(0, 12000)}\n…[truncated]` : text);

/** Sends one chat completion request and returns the assistant text. */
export async function askAi(prompt: string, system: string, context = ""): Promise<AiReply> {
  const config = aiConfig();
  if (!prompt.trim() || prompt.length > 6000) throw new Error("Prompt must be between 1 and 6000 characters");
  const userMessage = context ? `${truncate(context)}\n\n---\n\n${prompt}` : prompt;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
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
    if (error instanceof Error && error.name === "AbortError") throw new Error("The AI request timed out after 90 seconds");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
