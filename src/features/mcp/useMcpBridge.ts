"use client";

import { useEffect, useRef, useState } from "react";
import { useEditorStore } from "@/features/editor/store";
import { executeStudioTool } from "./execute-tool";

const TOKEN_KEY = "studio.mcpToken";
export type BridgeStatus = "off" | "connecting" | "connected" | "error";

/** Keeps the studio tab connected to the MCP bridge and answers relayed tool calls. */
export function useMcpBridge() {
  const [token, setTokenState] = useState(() => (typeof window === "undefined" ? "" : window.localStorage.getItem(TOKEN_KEY) ?? ""));
  const [status, setStatus] = useState<BridgeStatus>(token ? "connecting" : "off");
  const tokenRef = useRef(token);

  const setToken = (value: string) => {
    const next = value.trim();
    tokenRef.current = next;
    setTokenState(next);
    setStatus(next ? "connecting" : "off");
    if (next) window.localStorage.setItem(TOKEN_KEY, next);
    else window.localStorage.removeItem(TOKEN_KEY);
  };

  useEffect(() => {
    if (!token) return;
    const source = new EventSource(`/api/bridge/stream?token=${encodeURIComponent(token)}`);
    source.addEventListener("ready", () => setStatus("connected"));
    source.onerror = () => setStatus("error");
    source.onmessage = (event) => {
      let call: { type?: string; id?: string; name?: string; args?: Record<string, unknown> };
      try {
        call = JSON.parse(event.data) as typeof call;
      } catch {
        return;
      }
      if (call.type !== "tool_call" || typeof call.id !== "string" || typeof call.name !== "string") return;
      void (async () => {
        let body: Record<string, unknown>;
        try {
          const store = useEditorStore.getState();
          const result = await executeStudioTool(call.name!, call.args ?? {}, store.run, () => useEditorStore.getState().history.present);
          body = { token: tokenRef.current, id: call.id, ok: true, result };
        } catch (error) {
          body = { token: tokenRef.current, id: call.id, ok: false, error: error instanceof Error ? error.message : "Tool failed" };
        }
        try {
          await fetch("/api/bridge/respond", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
        } catch {
          // The tab may have closed; the server expires the pending call on its own.
        }
      })();
    };
    return () => source.close();
  }, [token]);

  return { token, setToken, status };
}
