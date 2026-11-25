"use client";

import { useEffect } from "react";
import { performAction } from "./shortcut-actions";
import { routeShortcut } from "./shortcuts";

export function useEditorShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = routeShortcut({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        defaultPrevented: e.defaultPrevented,
        target: e.target instanceof Element ? e.target : null,
      });
      if (!action) return;
      e.preventDefault();
      performAction(action);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
