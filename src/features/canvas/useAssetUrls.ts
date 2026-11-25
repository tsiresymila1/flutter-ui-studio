"use client";

import { useEffect, useState } from "react";
import type { AssetDefinition } from "@/core/document";
import { getAssetStore } from "@/features/projects/asset-service";

/** Object URLs for the project's stored images, rebuilt when the asset list changes and revoked afterwards. */
export function useAssetUrls(projectId: string, assets: readonly AssetDefinition[]): Readonly<Record<string, string>> {
  const [urls, setUrls] = useState<Readonly<Record<string, string>>>({});
  const ids = assets.map((a) => a.id).join(",");

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    void (async () => {
      const next: Record<string, string> = {};
      for (const id of ids === "" ? [] : ids.split(",")) {
        try {
          const blob = await getAssetStore().get(projectId, id);
          if (blob) {
            const url = URL.createObjectURL(blob);
            created.push(url);
            next[id] = url;
          }
        } catch {
          /* storage unavailable: the image shows its placeholder */
        }
      }
      if (cancelled) created.forEach((u) => URL.revokeObjectURL(u));
      else setUrls(next);
    })();
    return () => {
      cancelled = true;
      // Keep the URLs alive until the next set has been applied, then free them.
      setTimeout(() => created.forEach((u) => URL.revokeObjectURL(u)), 1000);
    };
  }, [projectId, ids]);

  return urls;
}
