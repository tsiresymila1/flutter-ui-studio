import type { ComponentType, ReactNode } from "react";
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
