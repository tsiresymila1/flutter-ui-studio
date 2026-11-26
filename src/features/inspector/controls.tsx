"use client";

import { SuggestInput } from "./suggest";
import { Infinity as InfinityIcon, Link2, Unlink2, X } from "lucide-react";
import { useId, useState } from "react";
import { COLOR_ROLES, hexOpacity, hexWithOpacity, type ColorValue, type Dimension, type EdgeInsets, type PropertyControl, type ThemeDefinition } from "@/core/document";
import { useCanvasScheme } from "@/features/canvas/useScheme";
import { SimpleSelect } from "@/components/ui/select";

export type ControlProps<V> = {
  id: string;
  label: string;
  value: V;
  /** Returns an error message to show inline, or `null` if the edit was accepted. */
  onCommit: (value: unknown) => string | null;
};

/**
 * Local draft text while the user is editing. A draft is only shown while the document value it was typed
 * against is unchanged; as soon as the document moves (undo/redo, another panel) the field shows the document again.
 */
function useDraft(external: string) {
  const [draft, setDraft] = useState<{ text: string; base: string } | null>(null);
  return {
    value: draft && draft.base === external ? draft.text : external,
    setDraft: (text: string) => setDraft({ text, base: external }),
    reset: () => setDraft(null),
  };
}

export function TextControl({ id, label, value, onCommit, multiline }: ControlProps<string> & { multiline?: boolean }) {
  const { value: draft, setDraft, reset } = useDraft(value);
  const [error, setError] = useState<string | null>(null);
  const common = {
    id,
    "aria-label": label,
    className: "studio-input",
    value: draft,
    "aria-invalid": error ? true : undefined,
    onBlur: () => {
      reset();
      setError(null);
    },
  };
  const change = (next: string) => {
    setDraft(next);
    const err = onCommit(next);
    setError(err);
    if (!err) reset(); // accepted: the document is the source of truth again
  };
  return (
    <>
      {/* Typing # lists the values available here (variables, route parameters, list fields). */}
      {multiline ? (
        <SuggestInput {...common} multiline rows={2} onValueChange={change} />
      ) : (
        <SuggestInput {...common} onValueChange={change} />
      )}
      <FieldError id={`${id}-err`} message={error} />
    </>
  );
}

type NumberSpec = Extract<PropertyControl, { kind: "number" }>;

export function NumberInput({
  id,
  label,
  value,
  onCommit,
  spec,
  compact,
}: ControlProps<number | undefined> & { spec?: Partial<NumberSpec>; compact?: boolean }) {
  const { value: draft, setDraft, reset } = useDraft(value === undefined ? "" : String(value));
  const [error, setError] = useState<string | null>(null);

  const change = (text: string) => {
    setDraft(text);
    if (text.trim() === "") {
      setError("Enter a number");
      return;
    }
    const n = Number(text);
    if (!Number.isFinite(n)) return setError("Enter a number");
    if (spec?.integer && !Number.isInteger(n)) return setError("Enter a whole number");
    if (spec?.min !== undefined && n < spec.min) return setError(`Must be at least ${spec.min}`);
    if (spec?.max !== undefined && n > spec.max) return setError(`Must be at most ${spec.max}`);
    const err = onCommit(n);
    setError(err);
    if (!err) reset();
  };

  return (
    <>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className="studio-input"
        style={compact ? { padding: "0 4px" } : undefined}
        step={spec?.step}
        min={spec?.min}
        max={spec?.max}
        value={draft}
        onBlur={() => {
          reset();
          setError(null);
        }}
        onChange={(e) => change(e.target.value)}
      />
      {!compact && <FieldError id={`${id}-err`} message={error} />}
    </>
  );
}

export function SelectControl({
  id,
  label,
  value,
  onCommit,
  options,
}: ControlProps<string | number | undefined> & { options: { value: string | number; label: string }[] }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <SimpleSelect
        id={id}
        label={label}
        value={value === undefined ? undefined : String(value)}
        options={options.map((o) => ({ value: String(o.value), label: o.label }))}
        onValueChange={(next) => {
          const opt = options.find((o) => String(o.value) === next);
          setError(onCommit(opt ? opt.value : next));
        }}
      />
      <FieldError id={`${id}-err`} message={error} />
    </>
  );
}

export function BooleanControl({ id, label, value, onCommit }: ControlProps<boolean>) {
  return (
    <input
      id={id}
      type="checkbox"
      aria-label={label}
      className="h-4 w-4 accent-[var(--studio-accent)]"
      checked={value}
      onChange={(e) => void onCommit(e.target.checked)}
    />
  );
}

/** Opacity slider (0–100 %) for a color; the native color input has no alpha channel. */
export function OpacityControl({ label, hex, onChange }: { label: string; hex: string; onChange: (hex: string) => void }) {
  const pct = hexOpacity(hex);
  return (
    <div className="flex items-center gap-1.5 text-xs text-[var(--studio-muted)]">
      <span aria-hidden>Opacity</span>
      <input type="range" min={0} max={100} step={1} aria-label={`${label} opacity`} className="min-w-0 flex-1 accent-[var(--studio-accent)]" value={pct} onChange={(e) => onChange(hexWithOpacity(hex, Number(e.target.value)))} />
      <span className="w-9 text-right tabular-nums">{pct}%</span>
    </div>
  );
}

const HEX_RE = /^#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;

export function ColorControl({
  id,
  label,
  value,
  onCommit,
  theme,
}: ControlProps<ColorValue | undefined> & { theme: ThemeDefinition }) {
  const hex = value && "hex" in value ? value.hex : undefined;
  const tokenId = value && "tokenId" in value ? value.tokenId : "";
  const role = value && "role" in value ? value.role : undefined;
  const { value: draft, setDraft, reset } = useDraft(hex ?? "");
  const [error, setError] = useState<string | null>(null);
  const customValue = "__custom__";

  const scheme = useCanvasScheme(theme);
  const tokenValue = theme.colors.find((t) => t.id === tokenId);
  const swatch = hex ?? (scheme.isDark && tokenValue?.darkValue ? tokenValue.darkValue : tokenValue?.value) ?? (role ? scheme[role] : undefined) ?? "#000000";
  const source = role ? `role:${role}` : tokenId ? `token:${tokenId}` : customValue;

  return (
    <div className="grid gap-1">
      <SimpleSelect
        label={`${label} source`}
        value={source}
        options={[
          { value: customValue, label: "Custom color" },
          ...theme.colors.map((t) => ({ value: `token:${t.id}`, label: `Token: ${t.name}` })),
          ...COLOR_ROLES.map((r) => ({ value: `role:${r}`, label: `Theme: ${r}` })),
        ]}
        onValueChange={(v) => {
          if (v === customValue) setError(onCommit({ hex: swatch.length === 7 || swatch.length === 9 ? swatch.toUpperCase() : "#000000" }));
          else if (v.startsWith("role:")) setError(onCommit({ role: v.slice(5) }));
          else setError(onCommit({ tokenId: v.slice(6) }));
        }}
      />
      {!tokenId && !role && (
        <div className="flex items-center gap-1.5">
          <input
            type="color"
            aria-label={`${label} picker`}
            className="h-7 w-8 shrink-0 cursor-pointer rounded border border-[var(--studio-border)] bg-transparent p-0.5"
            value={swatch.slice(0, 1) + swatch.slice(-6)}
            onChange={(e) => setError(onCommit({ hex: hexWithOpacity(e.target.value, hexOpacity(swatch)) }))}
          />
          <input
            id={id}
            type="text"
            aria-label={`${label} hex`}
            aria-invalid={error ? true : undefined}
            className="studio-input font-mono"
            placeholder="#RRGGBB or #AARRGGBB"
            value={draft}
            onBlur={() => {
              reset();
              setError(null);
            }}
            onChange={(e) => {
              const text = e.target.value;
              setDraft(text);
              const err = HEX_RE.test(text) ? onCommit({ hex: text.toUpperCase() }) : "Use #RRGGBB or #AARRGGBB";
              setError(err);
              if (!err) reset();
            }}
          />
        </div>
      )}
      {!tokenId && !role && hex && <OpacityControl label={label} hex={hex} onChange={(next) => setError(onCommit({ hex: next }))} />}
      {tokenId && (
        <div className="flex items-center gap-2 text-xs text-[var(--studio-muted)]">
          <span className="inline-block h-4 w-4 rounded border border-[var(--studio-border)]" style={{ background: tokenValue?.value.slice(0, 7) }} aria-hidden />
          {tokenValue ? tokenValue.value : "Missing token"}
        </div>
      )}
      {role && (
        <div className="flex items-center gap-2 text-xs text-[var(--studio-muted)]">
          <span className="inline-block h-4 w-4 rounded border border-[var(--studio-border)]" style={{ background: scheme[role] }} aria-hidden />
          colorScheme.{role} · follows the app theme
        </div>
      )}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

export function DimensionControl({ id, label, value, onCommit }: ControlProps<Dimension | undefined>) {
  const infinite = value === "infinity";
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex items-start gap-1.5">
      <div className="min-w-0 flex-1">
        {infinite ? (
          <input className="studio-input" disabled aria-label={label} id={id} value="∞ (fills available space)" readOnly />
        ) : (
          <NumberInput id={id} label={label} value={typeof value === "number" ? value : undefined} spec={{ min: 0, step: 1 }} onCommit={onCommit} />
        )}
        <FieldError id={`${id}-err`} message={error} />
      </div>
      <button
        type="button"
        className="studio-btn studio-icon-btn studio-btn-border shrink-0"
        aria-pressed={infinite}
        aria-label={`${label}: ${infinite ? "use fixed size" : "fill available space (infinity)"}`}
        title={infinite ? "Use fixed size" : "Fill available space (double.infinity)"}
        onClick={() => setError(onCommit(infinite ? 100 : "infinity"))}
      >
        <InfinityIcon size={14} aria-hidden />
      </button>
    </div>
  );
}

const SIDES = ["top", "right", "bottom", "left"] as const;

export function EdgeInsetsControl({ id, label, value, onCommit }: ControlProps<EdgeInsets | undefined>) {
  const v: EdgeInsets = value ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const uniform = v.top === v.right && v.right === v.bottom && v.bottom === v.left;
  const [linked, setLinked] = useState(uniform);
  const [error, setError] = useState<string | null>(null);

  const setSide = (side: (typeof SIDES)[number], n: unknown) => {
    const next: EdgeInsets = linked ? { top: n as number, right: n as number, bottom: n as number, left: n as number } : { ...v, [side]: n as number };
    return onCommit(next);
  };

  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-1">
        <div className="grid flex-1 grid-cols-4 gap-1">
          {SIDES.map((side) => (
            <label key={side} className="grid gap-0.5 text-center text-[10px] uppercase text-[var(--studio-muted)]">
              {side[0]}
              <NumberInput
                id={`${id}-${side}`}
                label={`${label} ${side}`}
                value={v[side]}
                spec={{ min: 0, step: 1 }}
                compact
                onCommit={(n) => {
                  const err = setSide(side, n);
                  setError(err);
                  return err;
                }}
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          className="studio-btn studio-icon-btn studio-btn-border shrink-0 self-end"
          aria-pressed={linked}
          aria-label={linked ? `${label}: edit sides separately` : `${label}: link all sides`}
          title={linked ? "Edit sides separately" : "Link all sides"}
          onClick={() => setLinked((l) => !l)}
        >
          {linked ? <Link2 size={14} aria-hidden /> : <Unlink2 size={14} aria-hidden />}
        </button>
      </div>
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

export function FieldError({ id, message }: { id: string; message: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-[11px] text-[var(--studio-danger)]">
      {message}
    </p>
  );
}

export function ClearButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={label} title={label} onClick={onClick}>
      <X size={12} aria-hidden />
    </button>
  );
}

export function useFieldId() {
  return useId();
}
