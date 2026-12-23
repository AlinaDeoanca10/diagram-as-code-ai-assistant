import type { ElementType, ViewDescriptor, ViewType } from "../types/architecture";

type ViewLabel = Pick<ViewDescriptor, "title" | "view_type">;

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
  component: {
    title: "Component",
    subtitle: "The building blocks inside one container and their responsibilities",
  },
  deployment: {
    title: "Deployment",
    subtitle: "Where each container runs: clouds, clusters, servers and devices",
  },
};

/** Order in which known views are offered; unknown views returned by the backend follow. */
export const VIEW_ORDER: string[] = ["context", "container"];

/** context, container, every component view, deployment, then anything unknown. */
export function orderViewKeys(keys: string[]): string[] {
  const components = keys.filter((key) => key.startsWith("component:"));
  const known = [...VIEW_ORDER, ...components, "deployment"];
  return [...known.filter((key) => keys.includes(key)), ...keys.filter((key) => !known.includes(key))];
}

function viewType(viewKey: string, view?: ViewLabel): ViewType | undefined {
  if (view) return view.view_type;
  const base = viewKey.split(":")[0];
  return base in VIEW_LABELS ? (base as ViewType) : undefined;
}

/** Tab title, e.g. "System Context" or "Component: Library API". */
export function viewTitle(viewKey: string, view?: ViewLabel): string {
  if (view?.title) return view.title;
  const type = viewType(viewKey, view);
  return type ? VIEW_LABELS[type].title : viewKey;
}

/** Title and subtitle shown above the diagram. */
export function viewInfo(
  viewKey: string,
  view?: ViewLabel,
): { title: string; subtitle: string } | undefined {
  const type = viewType(viewKey, view);
  if (!type) return undefined;
  return { title: viewTitle(viewKey, view), subtitle: VIEW_LABELS[type].subtitle };
}
