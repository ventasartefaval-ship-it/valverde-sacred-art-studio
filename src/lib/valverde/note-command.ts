/** Local, deterministic recognition of "save a note" orders. No AI, no network. */
export type NoteCommand =
  | { kind: "missing"; noteKind: "Nota" | "Pendiente" }
  | { kind: "note"; noteKind: "Nota" | "Pendiente"; title: string; content: string };

const VERB = String.raw`(?:registra|registrar|registre|guarda|guardar|guarde|anota|anotar|anote|crea|crear|cree|agrega|agregar|agregue|añade|añadir)`;
const TARGET = String.raw`(en\s+(?:las\s+|mis\s+)?notas(?:\s+y\s+pendientes)?|en\s+(?:los\s+|mis\s+)?pendientes|una\s+nota|(?:un|el)\s+pendiente|una\s+tarea\s+pendiente)`;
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
  const noteKind = /pendiente/.test(target) && !/\bnotas\b/.test(target) ? "Pendiente" : "Nota";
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
