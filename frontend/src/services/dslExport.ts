/** Helpers for exporting the backend-generated Structurizr DSL. */
import { editorHost } from "./editorHost";

/** Builds a safe file name such as "hotel-booking-system.dsl". */
export function dslFileName(projectName: string | undefined): string {
  const slug = (projectName ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "architecture"}.dsl`;
}

/** Downloads the DSL text exactly as returned by the backend. */
export function downloadDsl(dsl: string, fileName: string): Promise<void> {
  return downloadText(dsl, fileName, "text/plain;charset=utf-8");
}

export async function downloadText(text: string, fileName: string, mediaType: string): Promise<void> {
  if (editorHost) {
    await editorHost.request("export-file", { text, fileName });
    return;
  }
  const blob = new Blob([text], { type: mediaType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Copies text to the clipboard, with a fallback for non-secure contexts. */
export async function copyToClipboard(text: string): Promise<void> {
  if (editorHost) {
    await editorHost.request("copy", text);
    return;
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  textarea.remove();
  if (!ok) throw new Error("Clipboard is not available in this browser.");
}
