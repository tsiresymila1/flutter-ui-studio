"use client";

import { Package, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { removeDependency, setDependency } from "@/core/commands";
import { dependenciesOf, type DependencyDefinition } from "@/core/document";
import { PanelSection, SectionEmpty, focusSoon } from "@/shared/ui";
import { selectDoc, useEditorStore } from "./store";

/** Version input that commits on blur/Enter: a half-typed constraint is not valid yet. */
function VersionInput({ dep, onCommit }: { dep: DependencyDefinition; onCommit: (version: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== dep.version) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      className="studio-input w-20! shrink-0 font-mono"
      aria-label={`Version of ${dep.name}`}
      value={draft ?? dep.version}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

/** pub.dev packages the project depends on: written into `pubspec.yaml`, installed by Run. */
export function DependenciesSection() {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const [name, setName] = useState("");
  const [version, setVersion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const deps = dependenciesOf(doc);

  const add = () => {
    const result = run((d) => setDependency(d, { name, version }));
    if (result.ok) {
      setName("");
      setVersion("");
      setError(null);
    } else setError(result.error.message);
  };

  return (
    <PanelSection
      title="Packages"
      icon={Package}
      count={deps.length}
      storageKey="studio.logic.packages"
      action={({ expand }) => (
        <button
          type="button"
          className="studio-btn studio-btn-border h-6 shrink-0 px-2"
          aria-label="New package"
          onClick={() => {
            expand();
            focusSoon("package-name-input");
          }}
        >
          <Plus size={12} aria-hidden /> Add
        </button>
      )}
    >
      {deps.length === 0 && (
        <SectionEmpty icon={Package} title="No packages yet">
          pub.dev packages your functions can import (<code>package:intl/intl.dart</code>). They go into <code>pubspec.yaml</code>; Run installs them. Leave the version empty for <code>any</code>.
        </SectionEmpty>
      )}
      {deps.length > 0 && (
        <ul className="grid gap-1.5" aria-label="Package list">
          {deps.map((d) => (
            <li key={d.name} aria-label={`Package ${d.name}`} className="studio-card flex min-w-0 items-center gap-1.5 !py-1.5">
              <code className="min-w-0 flex-1 truncate text-xs" title={d.name}>
                {d.name}
              </code>
              <VersionInput dep={d} onCommit={(v) => void run((x) => setDependency(x, { name: d.name, version: v }))} />
              <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Remove package ${d.name}`} onClick={() => void run((x) => removeDependency(x, d.name))}>
                <Trash2 size={12} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid min-w-0 gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input id="package-name-input" className="studio-input min-w-0 font-mono" aria-label="Package name" placeholder="intl" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="flex items-center gap-1.5">
          <input className="studio-input min-w-0 flex-1 font-mono" aria-label="Package version" placeholder="^0.19.0" value={version} onChange={(e) => setVersion(e.target.value)} />
          <button type="submit" className="studio-btn studio-btn-border shrink-0" aria-label="Add package" disabled={name.trim() === ""}>
            <Plus size={13} aria-hidden /> Add
          </button>
        </div>
      </form>
      {error && (
        <p role="alert" className="text-[11px] text-[var(--studio-danger,#dc2626)]">
          {error}
        </p>
      )}
    </PanelSection>
  );
}
