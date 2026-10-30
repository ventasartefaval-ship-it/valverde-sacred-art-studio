import type { NoteKind } from "@/lib/notes";
/** Local, deterministic recognition of "save a note" orders. No AI, no network. */
export type NoteCommand =
  { kind: "missing"; noteKind: NoteKind } | { kind: "note"; noteKind: NoteKind; title: string; content: string };

const VERB = String.raw`(?:registra|registrar|registre|guarda|guardar|guarde|anota|anotar|anote|crea|crear|cree|agrega|agregar|agregue|añade|añadir)`;
const TARGET = String.raw`(en\s+(?:las\s+|mis\s+)?notas(?:\s+y\s+pendientes)?|en\s+(?:los\s+|mis\s+)?pendientes|en\s+(?:la\s+)?lluvia\s+de\s+ideas|(?:una\s+)?lluvia\s+de\s+ideas|(?:un\s+)?brainstorm|una\s+nota|(?:un|el)\s+pendiente|una\s+tarea\s+pendiente)`;
const COMMAND = new RegExp(
  String.raw`^\s*(?:por\s+favor[,\s]+)?(?:valverde(?:\s+ia)?\s*[,\s]+)?(?:por\s+favor[,\s]+)?${VERB}\s+${TARGET}(?=[\s:.,;\-–—]|$)`,
  "i",
);

/** Must run before payment, client, sale, project, cost and loan parsers. */
export function parseNoteCommand(text: string): NoteCommand | null {
  const match = text.match(COMMAND);
  if (!match) return null;
  const target = match[1]?.toLowerCase();
  if (!target) return null;
  const noteKind: NoteKind = /lluvia|brainstorm/.test(target)
    ? "Lluvia de ideas"
    : /pendiente/.test(target) && !/\bnotas\b/.test(target)
      ? "Pendiente"
      : "Nota";
  // Content is kept literally (names, phones, figures, line breaks and lists).
  // Only strip an inline separator and one line break. A following list bullet
  // belongs to the user's content, including when there is no colon.
  const content = text.slice(match[0].length).replace(/^[ \t]*[:.,;]?[ \t]*(?:\r?\n)?/, "");
  if (!content.trim()) return { kind: "missing", noteKind };
  return { kind: "note", noteKind, title: noteTitle(content), content };
}

export function noteTitle(content: string): string {
  const first =
    content
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
      .find(Boolean) || "Nota";
  if (first.length <= 60) return first;
  const cut = first.slice(0, 60);
  const space = cut.lastIndexOf(" ");
  return (space > 30 ? cut.slice(0, space) : cut) + "…";
}

export type NoteAction = "trash" | "restore" | "complete" | "reopen" | "progress";
export type NoteActionCommand = { action: NoteAction; target: string };
/** Explicit commands only; dictated text is reviewed and sent before parsing. */
export function parseNoteAction(input: string): NoteActionCommand | null {
  const text = input.trim().replace(/^(?:por favor[,\s]+|porfa[,\s]+)?(?:puedes?\s+)?/i, "");
  const subject = "(?:la |el |una |un )?(?:nota|tarea|pendiente|lluvia de ideas|brainstorm)\\b";
  const patterns: [NoteAction, string][] = [
    ["trash", `(?:elimina(?:r)?|borra(?:r)?)\\s+${subject}`],
    ["restore", `(?:restaura(?:r)?|recupera(?:r)?)\\s+${subject}`],
    ["complete", `(?:completa(?:r)?\\s+${subject}|marca(?:r)?\\s+(?:como\\s+)?completad[oa]\\s+${subject})`],
    ["reopen", `(?:reabre|reabrir)\\s+${subject}`],
    ["progress", `(?:pon|poner|marca|marcar)\\s+en proceso\\s+${subject}`],
  ];
  for (const [action, pattern] of patterns) {
    const match = text.match(new RegExp(`^(?:${pattern})(?:\\s+(?:llamad[oa]|titulad[oa]))?\\s*:?\\s*(.*)$`, "iu"));
    if (match) return { action, target: (match[1] ?? "").trim().replace(/^["“«](.*)["”»]$/s, "$1") };
  }
  return null;
}
export const normalizeNoteName = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("es");
export function matchNoteAction<T extends { title: string; deleted_at?: string | null; kind: string }>(
  notes: T[],
  command: NoteActionCommand,
): T[] {
  if (!command.target || /^(?:todo|todas?|todas? las notas|mis notas)$/i.test(command.target)) return [];
  return notes.filter(
    (note) =>
      normalizeNoteName(note.title) === normalizeNoteName(command.target) &&
      (command.action === "restore" ? !!note.deleted_at : !note.deleted_at) &&
      (["trash", "restore"].includes(command.action) || note.kind === "Pendiente"),
  );
}
