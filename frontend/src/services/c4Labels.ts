import type { ElementType, ViewType } from "../types/architecture";

/** Human-readable C4 role for each backend element type. */
export const ELEMENT_TYPE_LABELS: Record<ElementType, string> = {
  person: "Person",
  software_system: "Software System",
  external_system: "External System",
  container: "Container",
  component: "Component",
};

export const VIEW_LABELS: Record<ViewType, { title: string; subtitle: string }> = {
  context: {
    title: "System Context",
    subtitle: "The system, its users and the external systems it interacts with",
  },
  container: {
    title: "Container",
    subtitle: "Deployable units inside the system and how they communicate",
  },
};

/** Order in which known views are offered; unknown views returned by the backend follow. */
export const VIEW_ORDER: string[] = ["context", "container"];

export function viewTitle(viewKey: string): string {
  return (VIEW_LABELS as Record<string, { title: string }>)[viewKey]?.title ?? viewKey;
}