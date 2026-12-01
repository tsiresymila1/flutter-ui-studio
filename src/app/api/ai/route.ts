import { aiAllowsRequest, aiConfig, askAi, cliAvailable } from "@/server/ai";

export const dynamic = "force-dynamic";

function isLocal(request: Request): boolean {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  const origin = request.headers.get("origin");
  let originHost = host;
  try {
    if (origin) originHost = new URL(origin).hostname;
  } catch {
    return false;
  }
  const loopback = (h: string) => h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";
  return loopback(host) && loopback(originHost);
}

const SYSTEM_GENERATE = `You design screens for a visual Flutter editor. Reply with ONE JSON object and nothing else, no markdown fences:
{"name":"Screen name","widgets":[{"type":"Text","text":"Hello"},{"type":"Button","label":"Continue"},{"type":"TextField","labelText":"Email","variableName":"email"},{"type":"Card","text":"A card"},{"type":"Switch","label":"Enabled","variableName":"enabled"},{"type":"ListView","itemLabel":"title"}]}
Allowed types: Text, Button, TextField, Card, Switch, ListView, Row, Column. Keep 2-8 widgets. Use only properties shown in the example. Do not invent actions, imports or Dart code.`;
const SYSTEM_EXPLAIN = `You are a senior Flutter engineer reviewing a visual project description. Explain what the app does, point out missing behaviour and suggest concrete next features in a short, structured answer. Be specific about screens, state and navigation.`;
const SYSTEM_FLOW = `You design action flows for a visual Flutter editor. Reply with ONE JSON array of step objects and nothing else, no markdown fences. Each step is one of: {"type":"update","variableId":"<id>","op":"set|increment|decrement|toggle","value":{"type":"value","value":1}}, {"type":"call","name":"functionName","args":[{"type":"variable","variableId":"<id>"}],"await":true}, {"type":"navigate","screenId":"<id>","mode":"push"}, {"type":"back"}, {"type":"snackbar","message":"done"}, {"type":"wait","ms":500}, {"type":"set","variableId":"<id>","value":{"type":"value","value":"hi"}}, {"type":"if","condition":{"type":"compare","left":{"type":"variable","variableId":"<id>"},"op":"==","right":{"type":"value","value":"x"}},"then":[{"type":"snackbar","message":"ok"}]}. Keep 1 to 6 steps. Use only variable ids listed in the project context. Do not include comments or explanations.`;

export async function POST(request: Request): Promise<Response> {
  const config = aiConfig();
  if (!aiAllowsRequest(config, isLocal(request))) return Response.json({ error: "The local AI provider is only available from this machine. Set AI_BASE_URL to use a remote provider." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { prompt?: string; mode?: string; context?: string } | null;
  if (!body || typeof body.prompt !== "string") return Response.json({ error: "Bad request" }, { status: 400 });
  const mode = body.mode === "generate" ? "generate" : "explain";
  try {
    const system = body.mode === "generate_flow" ? SYSTEM_FLOW : body.mode === "generate" ? SYSTEM_GENERATE : SYSTEM_EXPLAIN;
    const expectJson = body.mode !== "explain";
    const reply = await askAi(body.prompt, system, typeof body.context === "string" ? body.context : "", expectJson);
    return Response.json(reply);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "AI request failed" }, { status: 502 });
  }
}

export async function GET() {
  const config = aiConfig();
  return Response.json({ provider: config.provider, model: config.model, baseUrl: config.provider === "ollama" ? config.baseUrl : "(configured)", hasKey: config.hasKey, claudeCli: cliAvailable(process.env.CLAUDE_BIN?.trim() || "claude"), codexCli: cliAvailable(process.env.CODEX_BIN?.trim() || "codex"), opencodeCli: cliAvailable(process.env.OPENCODE_BIN?.trim() || "opencode") });
}
