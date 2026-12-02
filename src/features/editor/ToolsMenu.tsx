"use client";

import { Bell, Keyboard, MoreHorizontal, Play, Sparkles, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type ToolsMenuProps = {
  onOpenAi: () => void;
  onOpenPush: () => void;
  onOpenCollab: () => void;
  onOpenShortcuts: () => void;
  runOpen: boolean;
  runHidden: boolean;
  onRun: () => void;
  onOpenDartPad: () => void;
};

const item = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--studio-accent-soft)]";

/** Groups the secondary toolbar actions into one dropdown to keep the app bar clean. */
export function ToolsMenu({ onOpenAi, onOpenPush, onOpenCollab, onOpenShortcuts, runOpen, runHidden, onRun, onOpenDartPad }: ToolsMenuProps) {
  const [open, setOpen] = useState(false);
  const action = (fn: () => void, label: string, icon: ReactNode, hint?: string, ariaLabel?: string) => (
    <button role="menuitem" type="button" aria-label={ariaLabel ?? label} className={item} onClick={() => { setOpen(false); fn(); }} title={hint}>
      {icon} {label}
    </button>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="studio-btn" aria-label="More tools" aria-haspopup="menu" aria-expanded={open} title="More tools (Run, AI, MCP, Push, Share, DartPad, Shortcuts)">
          <MoreHorizontal size={15} aria-hidden /> <span className="hidden 2xl:inline">More</span>
        </button>
      </PopoverTrigger>
      {open && (
        <PopoverContent align="end" role="menu" aria-label="More tools" className="w-52 p-1">
          {action(onRun, runOpen ? (runHidden ? "Show running app" : "Hide running app") : "Run app", <Play size={13} aria-hidden />, "Run with your own Flutter SDK")}
          {action(onOpenAi, "AI assistant", <Sparkles size={13} aria-hidden />, undefined, "AI assistant")}
          {action(onOpenPush, "Send push", <Bell size={13} aria-hidden />, undefined, "Send push notification")}
          {action(onOpenCollab, "Share in real time", <Users size={13} aria-hidden />, undefined, "Collaborate in real time")}
          {action(onOpenDartPad, "DartPad preview", <Play size={13} aria-hidden />)}
          <div className="my-1 border-t border-[var(--studio-border)]" role="separator" />
          {action(onOpenShortcuts, "Keyboard shortcuts", <Keyboard size={13} aria-hidden />)}
        </PopoverContent>
      )}
    </Popover>
  );
}
