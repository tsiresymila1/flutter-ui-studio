"use client";

import { ArrowDown, ArrowUp, GitBranch, Plus, Trash2 } from "lucide-react";
import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { PROP_RULE_LIMIT, ruleSeed, type Condition, type PropElse, type PropRule, type PropRules, type RuleTarget, type ThemeDefinition } from "@/core/document";
import { ConditionEditor } from "@/features/flows/fields";
import { ControlField } from "./control-field";
import { FieldError } from "./controls";
import { NO_VARIABLES, alignCondition, conditionSummary, defaultCondition, useConditionScope } from "./condition-panel";

/**
 * Conditional values on any property. A "rule host" says where the rules of the surrounding editor live (a widget, a screen's
 * chrome...), how a path resolves to a control, and how rules are changed; every property row asks the host for its own path and
 * gets the same compact branch button (with the rule count) and the same panel: a fixed value, or `when <condition> -> value` rules.
 */

export type RuleHost = {
  /** What the host edits, for accessible labels (`widget`, `screen chrome`...). */
  rules: PropRules | undefined;
  /** Explicit else values, keyed by path. */
  elseValues: PropElse | undefined;
  theme: ThemeDefinition;
  /** The control of `path`, or why it cannot change with conditions. */
  target: (path: string) => RuleTarget | string;
  /** The value `path` has now (a new rule starts from it). */
  valueAt: (path: string) => unknown;
  add: (path: string, rule: PropRule) => string | null;
  update: (path: string, index: number, patch: { when?: Condition; value?: unknown }) => string | null;
  remove: (path: string, index: number) => string | null;
  move: (path: string, index: number, delta: -1 | 1) => string | null;
  clear: (path: string) => string | null;
  /** Set (or clear with `undefined`) the value used when no rule matches. */
  setElse: (path: string, value: unknown | undefined) => string | null;
};

const RuleHostContext = createContext<RuleHost | null>(null);

/** Gives the property rows below it a host. `null` switches conditional values off (inside a rule's own value editor). */
export function RuleHostProvider({ host, children }: { host: RuleHost | null; children: ReactNode }) {
  return <RuleHostContext.Provider value={host}>{children}</RuleHostContext.Provider>;
}

export const useRuleHost = (): RuleHost | null => useContext(RuleHostContext);

/** The compact branch button: accent color and a badge with the rule count when the property is conditional. */
function RuleButton({ label, count, open, onToggle }: { label: string; count: number; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="studio-btn studio-icon-btn relative h-6 w-6 shrink-0"
      style={{ color: count > 0 || open ? "var(--studio-accent)" : "var(--studio-muted)" }}
      aria-label={`Conditional values for ${label}`}
      aria-expanded={open}
      title={count > 0 ? `${label}: ${count} condition${count === 1 ? "" : "s"}` : `${label}: fixed value (click to make it conditional)`}
      onClick={onToggle}
    >
      <GitBranch size={12} aria-hidden />
      {count > 0 && (
        <span aria-hidden className="absolute -right-0.5 -top-0.5 grid h-3 min-w-3 place-items-center rounded-full bg-[var(--studio-accent)] px-0.5 text-[8px] leading-none text-white">
          {count}
        </span>
      )}
    </button>
  );
}

/**
 * What a property row needs for conditional values: the branch `button` for its control row and the `panel` that opens under the row.
 * Both are `null` where the property cannot change with conditions (or there is no host).
 */
export function useRuleRow(path: string | undefined, label: string): { button: ReactNode; panel: ReactNode; count: number } {
  const host = useRuleHost();
  const [open, setOpen] = useState(false);
  const target = host && path !== undefined ? host.target(path) : null;
  if (!host || path === undefined || target === null || typeof target === "string") return { button: null, panel: null, count: 0 };
  const count = host.rules?.[path]?.length ?? 0;
  return {
    count,
    button: <RuleButton label={label} count={count} open={open} onToggle={() => setOpen((o) => !o)} />,
    panel: open ? <RulePanel host={host} path={path} label={label} target={target} /> : null,
  };
}

/** A row of tiny branch buttons for the parts of a composite value (the sides of a padding, the corners of a radius). */
export function PartRuleButtons({ basePath, label, parts }: { basePath: string | undefined; label: string; parts: readonly { key: string; short: string }[] }) {
  const host = useRuleHost();
  if (!host || basePath === undefined) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1" role="group" aria-label={`${label} conditional parts`}>
      {parts.map((part) => (
        <PartRule key={part.key} path={`${basePath}.${part.key}`} label={`${label} ${part.key}`} short={part.short} />
      ))}
    </div>
  );
}

function PartRule({ path, label, short }: { path: string; label: string; short: string }) {
  const { button, panel } = useRuleRow(path, label);
  if (!button) return null;
  return (
    <>
      <span className="inline-flex items-center gap-0.5 text-[10px] uppercase text-[var(--studio-muted)]">
        {short}
        {button}
      </span>
      {panel && <div className="basis-full">{panel}</div>}
    </>
  );
}

/** The panel of one property: a fixed value or conditional rules (first match wins; the value in the row above is the default). */
function RulePanel({ host, path, label, target }: { host: RuleHost; path: string; label: string; target: RuleTarget }) {
  const { scope, usable } = useConditionScope();
  const [error, setError] = useState<string | null>(null);
  const baseId = useId();
  const rules = host.rules?.[path] ?? [];
  const conditional = rules.length > 0;
  const start = defaultCondition(usable);
  const current = host.valueAt(path);
  const seed = () => ruleSeed(target, current, host.theme.textStyles.map((t) => t.id));
  const run = (error: string | null) => setError(error);
  const addRule = () => start && run(host.add(path, { when: start, value: seed() }));
  const full = rules.length >= PROP_RULE_LIMIT;

  return (
    <div className="col-span-2 grid gap-1.5 rounded border border-[var(--studio-border)] bg-[var(--studio-panel-2)] p-1.5" role="group" aria-label={`${label} rules`}>
      <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label={`${label} value kind`}>
        <ModeButton label={`${label}: fixed value`} text="Fixed value" active={!conditional} onClick={() => conditional && run(host.clear(path))} />
        <ModeButton label={`${label}: conditional`} text="Conditional" active={conditional} disabled={!conditional && start === null} title={start === null ? NO_VARIABLES : undefined} onClick={() => !conditional && addRule()} />
      </div>
      {!conditional && <p className="text-[11px] text-[var(--studio-muted)]">{start === null ? NO_VARIABLES : "The value in the row above is always used. Choose Conditional to change it while a condition on your variables holds."}</p>}
      {rules.map((rule, i) => (
        <div key={i} className="grid gap-1.5 rounded border border-[var(--studio-border)] bg-[var(--studio-panel)] p-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="min-w-0 truncate text-[11px] font-medium" title={conditionSummary(rule.when, usable)}>
              Rule {i + 1}: when {conditionSummary(rule.when, usable)}
            </span>
            <span className="flex shrink-0 items-center">
              <RuleIcon label={`Move rule ${i + 1} up`} icon={ArrowUp} disabled={i === 0} onClick={() => run(host.move(path, i, -1))} />
              <RuleIcon label={`Move rule ${i + 1} down`} icon={ArrowDown} disabled={i === rules.length - 1} onClick={() => run(host.move(path, i, 1))} />
              <RuleIcon label={`Remove rule ${i + 1}`} icon={Trash2} onClick={() => run(host.remove(path, i))} />
            </span>
          </div>
          <ConditionEditor label={`Rule ${i + 1} when`} value={rule.when} scope={scope} onChange={(when) => run(host.update(path, i, { when: alignCondition(when, usable) }))} />
          <div className="grid grid-cols-[40px_1fr] items-start gap-x-2">
            <span className="pt-1.5 text-xs text-[var(--studio-muted)]">then</span>
            <div className="min-w-0">
              {/* A rule's value is plain: no conditions inside it. */}
              <RuleHostProvider host={null}>
                <ControlField id={`${baseId}-${i}`} label={`${label} rule ${i + 1} value`} control={target.control} value={rule.value} theme={host.theme} onCommit={(value) => host.update(path, i, { value })} />
              </RuleHostProvider>
            </div>
          </div>
        </div>
      ))}
      {conditional && (
        <>
          <div className="grid grid-cols-[40px_1fr] items-start gap-x-2 rounded border border-[var(--studio-border)] bg-[var(--studio-panel)] p-1.5">
            <div className="pt-1.5 text-xs text-[var(--studio-muted)]">else</div>
            <div className="grid gap-1">
              <RuleHostProvider host={null}>
                <ControlField id={`${baseId}-else`} label={`${label} else value`} control={target.control} value={host.elseValues?.[path]?.value ?? current} theme={host.theme} onCommit={(value) => host.setElse(path, value)} />
              </RuleHostProvider>
              {host.elseValues?.[path] ? (
                <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Use row value for ${label}`} onClick={() => run(host.setElse(path, undefined))}>
                  Use the value in the row above instead
                </button>
              ) : (
                <p className="text-[10px] text-[var(--studio-muted)]">{current === undefined ? "Otherwise: not set (Flutter's default)." : "Otherwise: the value in the row above."}</p>
              )}
            </div>
          </div>
          <p className="text-[11px] text-[var(--studio-muted)]">The first matching rule wins; else applies when none matches.</p>
          <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Add rule for ${label}`} disabled={start === null || full} onClick={addRule}>
            <Plus size={12} aria-hidden /> Add rule
          </button>
        </>
      )}
      <FieldError id={`${baseId}-err`} message={error} />
    </div>
  );
}

function ModeButton({ label, text, active, disabled, title, onClick }: { label: string; text: string; active: boolean; disabled?: boolean; title?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      aria-label={label}
      title={title}
      disabled={disabled}
      className="studio-btn h-7 justify-center border text-xs"
      style={{ borderColor: active ? "var(--studio-accent)" : "var(--studio-border)", color: active ? "var(--studio-accent)" : "var(--studio-muted)", background: active ? "var(--studio-panel)" : "transparent" }}
      onClick={onClick}
    >
      {text}
    </button>
  );
}

function RuleIcon({ label, icon: Icon, onClick, disabled }: { label: string; icon: typeof ArrowUp; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <Icon size={12} aria-hidden />
    </button>
  );
}
