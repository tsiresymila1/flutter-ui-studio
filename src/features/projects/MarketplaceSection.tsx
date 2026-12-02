"use client";

import { Users } from "lucide-react";
import { useEffect, useState } from "react";

type CommunityTemplate = { id: string; name: string; description: string; category: string; author: string };

/** Community template registry (loaded from /templates/community.json; extensible without a code change). */
export function MarketplaceSection() {
  const [templates, setTemplates] = useState<CommunityTemplate[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void fetch("/templates/community.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((list: CommunityTemplate[]) => setTemplates(list))
      .catch(() => setTemplates([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-[11px] text-[var(--studio-muted)]">Loading community templates…</p>;
  if (templates.length === 0) return null;

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-xs font-semibold">Community templates</h3>
        <span className="flex items-center gap-1 text-[10px] text-[var(--studio-muted)]"><Users size={10} aria-hidden /> {templates.length}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {templates.map((t) => (
          <button key={t.id} type="button" className="rounded-lg border border-[var(--studio-border)] p-2 text-left hover:border-[var(--studio-accent)]" title={t.description}>
            <p className="truncate text-[11px] font-semibold">{t.name}</p>
            <p className="truncate text-[10px] text-[var(--studio-muted)]">{t.category} · {t.description}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
