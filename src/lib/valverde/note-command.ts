/** Local, deterministic recognition of "save a note" orders. No AI, no network. */
export type NoteCommand =
  | { kind: "missing"; noteKind: "Nota" | "Pendiente" }
  | { kind: "note"; noteKind: "Nota" | "Pendiente"; title: string; content: string };

const VERB = String.raw`(?:registra|registrar|registre|guarda|guardar|guarde|anota|anotar|anote|crea|crear|cree|agrega|agregar|agregue)`;
const TARGET = String.raw`(en\s+(?:las\s+|mis\s+)?notas\s+y\s+pendientes|una\s+nota|(?:un|el)\s+pendiente|una\s+tarea\s+pendiente)`;
const COMMAND = new RegExp(
  String.raw`^\s*(?:valverde\s*[,:]?\s*)?${VERB}\s+${TARGET}(?=[\s:.,;\-–—]|$)\s*[:.,;\-–—]?[ \t]*\r?\n?`,
  "i",
);

/** Must run before payment, client, sale, project, cost and loan parsers. */
export function parseNoteCommand(text: string): NoteCommand | null {
  const match = text.match(COMMAND);
  if (!match) return null;
  const target = match[1]!.toLowerCase();
  const noteKind = /pendiente/.test(target) && !/notas\s+y\s+pendientes/.test(target)
    ? "Pendiente"
    : "Nota";
  // Content is kept literally (names, phones, figures, line breaks and lists).
  const content = text.slice(match[0].length).replace(/\s+$/, "");
  if (!content.trim()) return { kind: "missing", noteKind };
  return { kind: "note", noteKind, title: noteTitle(content), content };
}

export function noteTitle(content: string): string {
  const first = content
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .find(Boolean) || "Nota";
  if (first.length <= 60) return first;
  const cut = first.slice(0, 60);
  const space = cut.lastIndexOf(" ");
  return (space > 30 ? cut.slice(0, space) : cut) + "…";
}
