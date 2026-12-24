import { evidence, safeLabel, type Evidence, type SourceFile } from "./evidence.ts";

const NON_PRODUCT = /\b(?:example|sample|demo(?:nstration)?|tutorial|histor(?:y|ical)|archive|roadmap|future|lab\s*\d*)\b/i;
const roles: Record<string, string> = {
  member: "Member", trainer: "Trainer", administrator: "Administrator",
  developer: "Software Developer", programmer: "Programmer",
  "software developer": "Software Developer", "programmer / software developer": "Programmer / Software Developer",
  customer: "Customer", guest: "Guest", operator: "Operator", student: "Student", teacher: "Teacher",
  patient: "Patient", clinician: "Clinician", employee: "Employee", manager: "Manager", staff: "Staff",
};

function identity(value: string) { return value.toLowerCase().replace(/[^a-z0-9]+/g, ""); }

function clean(value: string) {
  return value.replace(/[*_\x60]/g, "").trim();
}

function safePurpose(line: string) {
  return /^[\p{L}\d][\p{L}\d ,./()–—'’-]{9,269}$/u.test(line) &&
    !/https?:|\.\w{2,8}\/|\b[\da-z]{24,}\b|\b(?:secret|credential|password|token|key)\b/i.test(line);
}

export function interpretDocumentation(files: SourceFile[], identities: string[]) {
  const known = new Set(identities.flatMap((name) => {
    const key = identity(name);
    return key.length > 2 ? [key, key.replace(/(?:application|app|server|service|frontend|backend)$/, "")] : [];
  }));
  for (const file of [...files].sort((a, b) => Number(!/^readme/i.test(a.path)) - Number(!/^readme/i.test(b.path)))) {
    if (file.firstLine && file.firstLine > 1) continue;
    const title = /^#\s+([^\n\r]+)\s*$/m.exec(file.text.slice(0, 1000));
    if (!title || !/^[\s\uFEFF]*(?:<!--[\s\S]*?-->\s*)*$/.test(file.text.slice(0, title.index))) continue;
    const name = safeLabel(clean(title[1]).replace(/\s+architecture$/i, ""));
    if (!name || NON_PRODUCT.test(name) || !known.has(identity(name))) continue;
    const intro = file.text.slice(title.index + title[0].length, title.index + title[0].length + 3000)
      .replace(/^[\t ]{0,3}(?:`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[\t ]{0,3}(?:`{3,}|~{3,})[^\n]*$|(?![\s\S]))|<!--[\s\S]*?(?:-->|(?![\s\S]))/gm,
        (block) => block.replace(/[^\r\n]/g, " "))
      .split(/^\s*#{2,6}\s+/m)[0];
    const prose = [...intro.matchAll(/^[\t ]*([^\r\n]+)$/gm)].filter((line) => /^[\p{L}*]/u.test(line[1]))
      .filter((line) => !/^[\t ]{4}|\[[^\]]+\]\(|^\s*\*\*(?:Explore|See)\b|\b(?:example|tutorial|hypothetical|future|planned|roadmap|demo(?:nstration)?|historical)\b/i.test(line[0]));
    const actors = new Map<string, Evidence>();
    let purpose: string | undefined;
    for (const line of prose) {
      const text = clean(line[1]);
      const explicit = /^(?:The\s+)?(.{3,68}?)\s+is\s+the\s+primary actor\b/i.exec(text);
      const audience = /\b(?:app|application|platform|system|tool)\s+for\s+([^.]{3,110}?)(?:,\s*(?:built|using|providing|designed)|[.!?]|$)/i.exec(text);
      const labels = explicit ? [explicit[1]]
        : audience?.[1].split(/,|\band\b/i) ?? [];
      for (const label of labels) {
        const key = label.trim().toLowerCase().replace(/^and\s+/, "").replace(/s$/, "");
        const role = roles[key];
        if (role && !actors.has(role)) actors.set(role,
          evidence(file, "User role in the current product introduction", title.index + title[0].length + line.index, "documented"));
      }
      if (!purpose && !explicit) {
        const first = text.split(/(?<=[.!?])\s+/)[0].replace(/,\s*built with.*$/i, "").replace(/[.!?]$/, "");
        if (safePurpose(first)) purpose = first + ".";
      }
    }
    return { name, purpose, actors, fact: evidence(file, "Product name in the introduction, corroborated by the repository", title.index, "documented") };
  }
}
