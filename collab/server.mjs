// Yjs WebSocket collaboration server. Syncs a shared Y.Doc per room (URL path = room name).
// Uses y-websocket's in-memory persistence: documents survive as long as the process runs.
import { WebSocketServer } from "ws";
import { setupWSConnection, setPersistence } from "y-websocket/bin/utils";

setPersistence({
  bindState: async () => {
    // In-memory only for MVP; production would read from Postgres/Redis.
  },
  writeState: async () => {
    // In-memory only for MVP.
  },
});

const port = Number(process.env.COLLAB_PORT || 3101);
const wss = new WebSocketServer({ port });
wss.on("connection", (ws, req) => {
  const room = (req.url ?? "/").slice(1).split("?")[0] || "default";
  setupWSConnection(ws, req, { docName: room });
  console.log("client joined", room);
});
console.log(`collab server listening on ${port}`);
