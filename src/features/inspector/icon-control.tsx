"use client";

import { ChevronDown, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { ICON_NAMES, type IconName } from "@/core/document";
import { PREVIEW_ICONS } from "@/features/canvas/preview/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FieldError } from "./controls";

type Props = {
  id: string;
  label: string;
  value: IconName | undefined;
  onCommit: (value: unknown) => string | null;
};

const readable = (name: string) => name.replace(/_/g, " ");

/** Icon chooser: a button showing the current icon that opens a searchable grid of the available Material icons. */
export function IconControl({ id, label, value, onCommit }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const Current = value ? PREVIEW_ICONS[value] : null;

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, "_");
    return q ? ICON_NAMES.filter((name) => name.includes(q)) : ICON_NAMES;
  }, [query]);

  return (
    <div className="grid gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" id={id} className="studio-input flex items-center gap-2 text-left" aria-label={label} aria-haspopup="dialog">
            {Current && <Current size={16} aria-hidden />}
            <span className="min-w-0 flex-1 truncate">{value ? readable(value) : "Choose icon"}</span>
            <ChevronDown size={13} aria-hidden className="shrink-0 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[272px] p-2" aria-label={`${label} picker`}>
          <label className="relative mb-2 block">
            <span className="sr-only">Search icons</span>
            <Search size={12} className="pointer-events-none absolute left-2 top-2 text-[var(--studio-muted)]" aria-hidden />
            <input autoFocus type="search" className="studio-input pl-6" placeholder="Search icons" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          {matches.length === 0 ? (
            <p className="px-1 py-3 text-center text-xs text-[var(--studio-muted)]">No icon matches “{query}”.</p>
          ) : (
            <ul className="grid max-h-60 grid-cols-7 gap-1 overflow-y-auto" aria-label={`${label} options`}>
              {matches.map((name) => {
                const Icon = PREVIEW_ICONS[name];
                const selected = name === value;
                return (
                  <li key={name}>
                    <button
                      type="button"
                      title={readable(name)}
                      aria-label={readable(name)}
                      aria-pressed={selected}
                      className="grid h-8 w-full place-items-center rounded hover:bg-[var(--studio-accent-soft)]"
                      style={selected ? { background: "var(--studio-accent-soft)", color: "var(--studio-accent)", outline: "1px solid var(--studio-accent)" } : undefined}
                      onClick={() => {
                        const err = onCommit(name);
                        setError(err);
                        if (!err) setOpen(false);
                      }}
                    >
                      <Icon size={16} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </PopoverContent>
      </Popover>
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}
