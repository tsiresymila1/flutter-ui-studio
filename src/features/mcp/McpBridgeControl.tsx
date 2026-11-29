"use client";

import { Check, Copy, Plug, Unplug } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMcpBridge, type BridgeStatus } from "./useMcpBridge";

const LABELS: Record<BridgeStatus, string> = {
  off: "Not connected",
  connecting: "Connecting…",
  connected: "Connected — Claude Code can drive this tab",
  error: "Connection failed — check the server token",
};

/** Toolbar control for the inverse MCP bridge: Claude Code local → studio tab. */
export function McpBridgeControl() {
  const { token, setToken, status } = useMcpBridge();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const command = `claude mcp add --transport http studio ${origin}/api/mcp/server --header "Authorization: Bearer ${token || "TOKEN"}"`;
  const dot = status === "connected" ? "bg-emerald-500" : status === "error" ? "bg-red-500" : status === "connecting" ? "bg-amber-500 animate-pulse" : "bg-zinc-500";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="studio-btn hidden xl:inline-flex"
          aria-label="Claude Code MCP bridge"
          aria-pressed={status === "connected"}
          title="Let Claude Code drive this studio tab through MCP"
        >
          {status === "connected" ? <Plug size={13} aria-hidden /> : <Unplug size={13} aria-hidden />}
          <span className="hidden 2xl:inline">MCP</span>
          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dot}`} />
        </button>
      </PopoverTrigger>
      {open && (
        <PopoverContent align="end" aria-label="MCP bridge" className="w-[min(420px,92vw)] space-y-3 p-3 text-xs">
          <div>
            <h3 className="text-sm font-semibold">Claude Code → Studio</h3>
            <p className="mt-0.5 text-[11px] text-[var(--studio-muted)]">Keep this tab open. Your projects stay in this browser; the server only relays tool calls.</p>
          </div>
          <div className="flex items-center gap-2 rounded-md border border-[var(--studio-border)] px-2 py-1.5">
            <span aria-hidden className={`h-2 w-2 rounded-full ${dot}`} />
            <span role="status" className="text-[11px]">{LABELS[status]}</span>
          </div>
          <label className="grid gap-1">
            Studio token (same as <code>STUDIO_MCP_TOKEN</code> on the server)
            <input
              type="password"
              className="studio-input font-mono text-[11px]"
              aria-label="Studio MCP token"
              placeholder="Paste the server token"
              value={token}
              onChange={(event) => setToken(event.target.value)}
            />
          </label>
          {token && (
            <div className="grid gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Run in Claude Code</span>
              <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded bg-[var(--studio-bg)] p-2 font-mono text-[10px] text-[var(--studio-muted)]">{command}</pre>
              <button
                type="button"
                className="studio-btn studio-btn-border w-full justify-center text-[11px]"
                onClick={() => {
                  void navigator.clipboard.writeText(command).then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  });
                }}
              >
                {copied ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />} {copied ? "Copied" : "Copy command"}
              </button>
            </div>
          )}
          <p className="text-[10px] leading-relaxed text-[var(--studio-muted)]">Tools: project status, screen list, summary, add screen/widget, rename screen, export project. All edits are undoable with Ctrl/⌘+Z.</p>
        </PopoverContent>
      )}
    </Popover>
  );
}
