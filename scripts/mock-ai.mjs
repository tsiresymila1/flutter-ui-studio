// Minimal OpenAI-compatible endpoint for the CI AI round-trip. Returns one valid studio screen spec.
import { createServer } from "node:http";

const screenSpec = {
  name: "AI Profile",
  widgets: [
    { type: "Text", text: "Welcome" },
    { type: "Card", text: "Profile card" },
    { type: "Button", label: "Save" },
  ],
};
const flowSpec = [
  { type: "snackbar", message: "Done" },
  { type: "back" },
];

createServer((request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  if (request.method === "OPTIONS") {
    response.writeHead(204).end();
    return;
  }
  if (request.url !== "/chat/completions") {
    response.writeHead(404).end();
    return;
  }
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    let spec = screenSpec;
    try {
      const parsed = JSON.parse(body || "{}");
      const promptText = String(parsed.prompt || parsed.messages?.[0]?.content || "");
      if (/flow|tap|message/i.test(promptText)) spec = flowSpec;
    } catch {
      // ignore malformed bodies; return the default screen spec
    }
    response.setHeader("Content-Type", "application/json");
    response.writeHead(200);
    response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(spec) } }] }));
  });
}).listen(Number(process.env.MOCK_AI_PORT || 4010), "127.0.0.1", () => {
  console.log(`mock AI listening on ${process.env.MOCK_AI_PORT || 4010}`);
});
