import { ChevronDown, ChevronRight } from "lucide-react";
import { Component, type ComponentType, type KeyboardEvent, type ReactNode } from "react";
import { useCallback, useEffect, useId, useState } from "react";
import type { LucideProps } from "lucide-react";

type IconType = ComponentType<LucideProps>;

export function IconButton({
  label,
  icon: Icon,
  onClick,
  disabled,
  pressed,
  className = "",
}: {
  label: string;
  icon: IconType;
  onClick?: () => void;
  disabled?: boolean;
  pressed?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`studio-btn studio-icon-btn ${className}`}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon size={15} aria-hidden />
    </button>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: IconType; title: string; children?: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      <Icon size={22} className="text-[var(--studio-muted)]" aria-hidden />
      <p className="text-[13px] font-medium">{title}</p>
      {children && <p className="max-w-[220px] text-xs leading-relaxed text-[var(--studio-muted)]">{children}</p>}
    </div>
  );
}

export function PanelHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--studio-border)] px-3">
      <h2 className="studio-section-title">{title}</h2>
      <div className="flex items-center gap-1">{children}</div>
    </div>
  );
}

/** A small pill with a count (or a short label). */
export function CountBadge({ children }: { children: ReactNode }) {
  return (
    <span className="shrink-0 rounded-full bg-[var(--studio-bg)] px-1.5 text-[10px] font-semibold leading-4 text-[var(--studio-muted)] tabular-nums">
      {children}
    </span>
  );
}

/** A compact, dashed empty state for a section or a list (icon, one line of explanation, optional action). */
export function SectionEmpty({ icon: Icon, title, children }: { icon: IconType; title: string; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-dashed border-[var(--studio-border)] px-3 py-2.5">
      <Icon size={16} className="mt-0.5 shrink-0 text-[var(--studio-muted)]" aria-hidden />
      <div className="min-w-0">
        <p className="text-xs font-medium">{title}</p>
        {children && <div className="mt-0.5 text-[11px] leading-snug text-[var(--studio-muted)]">{children}</div>}
      </div>
    </div>
  );
}

/** Open/closed state remembered in `localStorage` (per viewer; a blocked or empty store just gives the default). */
export function usePersistentOpen(key: string, initial: boolean): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState(initial);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      // Read after mount (not in the initializer) so server and client renders match.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved === "1" || saved === "0") setOpenState(saved === "1");
    } catch {
      /* storage unavailable: keep the default */
    }
  }, [key]);
  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      try {
        window.localStorage.setItem(key, next ? "1" : "0");
      } catch {
        /* storage unavailable: the state still works for this visit */
      }
    },
    [key],
  );
  return [open, setOpen];
}

/** A flat collapsible group of an inspector: a quiet header with a chevron over its rows. Open state is remembered per `storageKey`. */
export function CollapsibleGroup({ title, storageKey, children }: { title: string; storageKey: string; children: ReactNode }) {
  const [open, setOpen] = usePersistentOpen(storageKey, true);
  const bodyId = useId();
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section aria-label={title} className="border-b border-[var(--studio-border)] py-1 last:border-b-0">
      <h3>
        <button type="button" className="studio-section-title flex h-7 w-full items-center gap-1 rounded px-0.5 text-left hover:bg-[var(--studio-panel-2)]" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
          <Chevron size={12} aria-hidden className="shrink-0" />
          {title}
        </button>
      </h3>
      {open && (
        <div id={bodyId} className="pb-1.5">
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * A top-level collapsible section of a long panel: a sticky header (icon, title, count, optional Add button) over a body.
 * The collapsed state is remembered per `storageKey`.
 */
export function PanelSection({
  title,
  icon: Icon,
  count,
  storageKey,
  action,
  children,
}: {
  title: string;
  icon: IconType;
  count?: number;
  storageKey: string;
  /** The header button(s); a function gets `expand` so the button can open a collapsed section first. */
  action?: ReactNode | ((api: { expand: () => void }) => ReactNode);
  children: ReactNode;
}) {
  const [open, setOpen] = usePersistentOpen(storageKey, true);
  const bodyId = useId();
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section aria-label={title} className="rounded-lg border border-[var(--studio-border)]">
      <div className="sticky top-0 z-10 flex items-center gap-1 rounded-t-[7px] border-b border-[var(--studio-border)] bg-[var(--studio-panel-2)] py-1 pl-1 pr-1.5" style={open ? undefined : { borderBottomColor: "transparent", borderRadius: 7 }}>
        <button
          type="button"
          className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded px-1.5 text-left hover:bg-[var(--studio-accent-soft)]"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={`${open ? "Collapse" : "Expand"} ${title}`}
          onClick={() => setOpen(!open)}
        >
          <Chevron size={13} aria-hidden className="shrink-0 text-[var(--studio-muted)]" />
          <Icon size={14} aria-hidden className="shrink-0 text-[var(--studio-accent)]" />
          <h3 className="truncate text-xs font-semibold">{title}</h3>
          {count !== undefined && <CountBadge>{count}</CountBadge>}
        </button>
        {typeof action === "function" ? action({ expand: () => setOpen(true) }) : action}
      </div>
      {open && (
        <div id={bodyId} className="grid min-w-0 gap-2.5 p-2.5">
          {children}
        </div>
      )}
    </section>
  );
}

/** A segmented control with tab semantics (arrow keys, Home/End); the caller renders the matching `role="tabpanel"`. */
export function SegmentedTabs<T extends string>({
  label,
  idPrefix,
  value,
  onChange,
  tabs,
}: {
  label: string;
  idPrefix: string;
  value: T;
  onChange: (next: T) => void;
  tabs: { id: T; label: string; count?: number }[];
}) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === value);
    const next = e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i - 1 + tabs.length) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(tabs[next].id);
    document.getElementById(`${idPrefix}-tab-${tabs[next].id}`)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="mx-3 mt-2 grid auto-cols-fr grid-flow-col gap-0.5 rounded-md border border-[var(--studio-border)] bg-[var(--studio-bg)] p-0.5">
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            id={`${idPrefix}-tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={active}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={active ? 0 : -1}
            className="flex h-6 min-w-0 items-center justify-center gap-1.5 rounded text-xs font-medium"
            style={active ? { background: "var(--studio-accent-soft)", color: "var(--studio-accent)" } : { color: "var(--studio-muted)" }}
            onClick={() => onChange(t.id)}
          >
            <span className="truncate">{t.label}</span>
            {t.count !== undefined && <span className="text-[10px] tabular-nums opacity-80">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Focuses an element once it is rendered (after a section was expanded). */
export function focusSoon(id: string): void {
  window.requestAnimationFrame(() => document.getElementById(id)?.focus());
}

/** Catches a render crash in the editor and offers a safe recovery without losing the last saved project. */
export class EditorErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="grid h-screen place-items-center p-6" role="alert">
        <div className="grid max-w-md gap-3 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-5 text-center">
          <h2 className="text-sm font-semibold">The editor hit an unexpected error</h2>
          <p className="text-xs text-[var(--studio-muted)]">
            Your last saved project is safe. Reload to reopen it. If this keeps happening, export your project from the Projects panel on a working screen first.
          </p>
          <pre className="max-h-32 overflow-auto rounded bg-[var(--studio-bg)] p-2 text-left font-mono text-[10px] text-[var(--studio-muted)]">{this.state.error.message}</pre>
          <button type="button" className="studio-btn studio-btn-primary justify-center" onClick={() => window.location.reload()}>Reload the editor</button>
        </div>
      </div>
    );
  }
}
