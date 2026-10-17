import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  children?: ReactNode;
}

export function EmptyState({ title, children }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <svg className="empty-state__icon" viewBox="0 0 64 48" aria-hidden="true">
        <rect x="2" y="4" width="20" height="14" rx="3" />
        <rect x="42" y="4" width="20" height="14" rx="3" />
        <rect x="22" y="30" width="20" height="14" rx="3" />
        <path d="M22 11h20M12 18v8l14 4M52 18v8l-14 4" fill="none" />
      </svg>
      <h3>{title}</h3>
      {children && <div className="empty-state__text">{children}</div>}
    </div>
  );
}