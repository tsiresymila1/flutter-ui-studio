"use client";

import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import type { ProjectDocument } from "@/core/document";

export type Peer = { id: number; name: string; color: string };

/** Connects the open project to a Yjs room. The whole document is stored as JSON in a Y.Text (last-write-wins MVP).
 * Returns presence (who is editing) and a function to broadcast a local change. */
export function useCollab(room: string | null, doc: ProjectDocument | null, localName: string) {
  const [peers, setPeers] = useState<Peer[]>([]);
  const [connected, setConnected] = useState(false);
  const ydocRef = useRef<Y.Doc | null>(null);
  const providerRef = useRef<WebsocketProvider | null>(null);
  const applyingRemote = useRef(false);

  useEffect(() => {
    if (!room) return;
    const ydoc = new Y.Doc();
    const url = process.env.NEXT_PUBLIC_COLLAB_URL || "ws://localhost:3101";
    const provider = new WebsocketProvider(url, room, ydoc);
    ydocRef.current = ydoc;
    providerRef.current = provider;
    provider.on("status", ({ status }: { status: string }) => setConnected(status === "connected"));
    const awareness = provider.awareness;
    awareness.setLocalStateField("user", { name: localName, color: "#5B4AF7" });
    const updatePeers = () => {
      const list: Peer[] = [];
      awareness.getStates().forEach((state, clientId) => {
        const user = state.user as { name?: string; color?: string } | undefined;
        if (user?.name) list.push({ id: clientId, name: user.name, color: user.color ?? "#5B4AF7" });
      });
      setPeers(list);
    };
    awareness.on("change", updatePeers);
    return () => {
      awareness.off("change", updatePeers);
      provider.destroy();
      ydoc.destroy();
      ydocRef.current = null;
      providerRef.current = null;
    };
  }, [room, localName]);

  /** Broadcast a local document change to the room. */
  const broadcast = (next: ProjectDocument) => {
    if (applyingRemote.current || !ydocRef.current) return;
    const text = ydocRef.current.getText("document");
    const serialized = JSON.stringify(next);
    if (text.toString() === serialized) return;
    text.delete(0, text.length);
    text.insert(0, serialized);
  };

  /** Called by the caller when a remote change arrives; returns the parsed document. */
  const onRemoteChange = (handler: (doc: ProjectDocument) => void) => {
    const ydoc = ydocRef.current;
    if (!ydoc) return () => undefined;
    const listener = () => {
      if (applyingRemote.current) return;
      const raw = ydoc.getText("document").toString();
      if (!raw) return;
      try {
        applyingRemote.current = true;
        handler(JSON.parse(raw) as ProjectDocument);
      } catch {
        // ignore malformed remote payloads
      } finally {
        applyingRemote.current = false;
      }
    };
    ydoc.on("update", listener);
    return () => ydoc.off("update", listener);
  };

  return { peers, connected, broadcast, onRemoteChange };
}
