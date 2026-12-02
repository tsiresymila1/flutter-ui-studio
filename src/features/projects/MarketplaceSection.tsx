"use client";

import { Users } from "lucide-react";
import { useEffect, useState } from "react";
import { STARTER_LABELS, type StarterKind } from "@/core/document";

type CommunityTemplate = { id: string; name: string; description: string; category: string; author: string; starter: StarterKind };

/** Community template registry (loaded from /templates/community.json; extensible without a code change). */
export function MarketplaceSection({ onSelect }: { onSelect?: (template: CommunityTemplate) => void }) {
  const [templates, setTemplates] = useState<CommunityTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/templates/community.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((list: CommunityTemplate[]) => setTemplates(list.filter((t) => t.starter && t.starter in STARTER_LABELS)))
      .catch(() => setTemplates([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-[11px] text-[var(--studio-muted)]">Loading community templates…</p>;
  if (templates.length === 0) return null;

  const choose = (template: CommunityTemplate) => {
    setSelected(template.id);
    onSelect?.(template);
  };

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-xs font-semibold">Community templates</h3>
        <span className="flex items-center gap-1 text-[10px] text-[var(--studio-muted)]"><Users size={10} aria-hidden /> {templates.length}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {templates.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-label={`Use ${t.name} community template`}
            aria-pressed={selected === t.id}
            className={`rounded-lg border p-2 text-left transition-colors ${selected === t.id ? "border-[var(--studio-accent)] bg-[var(--studio-accent-soft)]" : "border-[var(--studio-border)] hover:border-[var(--studio-accent)]"}`}
            title={t.description}
            onClick={() => choose(t)}
          >
            <p className="truncate text-[11px] font-semibold">{t.name}</p>
            <p className="truncate text-[10px] text-[var(--studio-muted)]">{t.category} · {t.description}</p>
          </button>
        ))}
      </div>
      {selected && <p className="mt-1 text-[10px] text-[var(--studio-muted)]">Selected — click “New project” to create it.</p>}
    </div>
  );
}
