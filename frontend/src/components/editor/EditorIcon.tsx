export type IconName = "description" | "context" | "container" | "component" | "deployment" |
  "folder" | "save" | "export" | "restore" | "settings" | "about" | "legend" | "code" | "play" | "menu" | "chevron";

const paths: Record<IconName, string> = {
  description: "M21 11.5a8.4 8.4 0 0 1-8.8 8 10 10 0 0 1-3-.5L4 22l1.2-5A7.6 7.6 0 0 1 3 11.5a9 9 0 0 1 18 0Z",
  context: "M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4",
  container: "m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10",
  component: "m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5",
  deployment: "M3 4h18v6H3zM3 14h18v6H3zM7 7h1m-1 10h1",
  folder: "M3 7V5h7l2 3h9v12H3z",
  save: "M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-7h8v7",
  export: "M12 15V3m-4 4 4-4 4 4M4 13v8h16v-8",
  restore: "M3 11a9 9 0 1 1 2.8 6.5M3 5v6h6m3-4v5l3 2",
  settings: "m9 3-.8 2.4-2.5.8L3.5 6l-1.6 2.7 1.8 1.8v3l-1.8 1.8L3.5 18l2.2-.2 2.5.8L9 21h6l.8-2.4 2.5-.8 2.2.2 1.6-2.7-1.8-1.8v-3l1.8-1.8L20.5 6l-2.2.2-2.5-.8L15 3zM15.2 12a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0Z",
  about: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6m0-10h.01",
  legend: "M3 16h4v5H3zM10 10h4v11h-4zM17 3h4v18h-4z",
  code: "m7 6-5 6 5 6m10-12 5 6-5 6M14 4l-4 16",
  play: "M7 4v16l13-8z",
  menu: "M3 6h18M3 12h18M3 18h18",
  chevron: "m9 5 7 7-7 7",
};

export function EditorIcon({ name }: { name: IconName }) {
  return (
    <svg className="editor-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
}
