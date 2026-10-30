import type { NoteDraft } from "@/lib/notes";

type Draft = Pick<NoteDraft, "title" | "content" | "kind">;
type SessionStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type PendingNote = { id: string; text: string; draft: Draft };

const key = (owner: string) => `valverde:pending-notes:${owner}`;
const same = (a: Draft, b: Draft) => a.title === b.title && a.content === b.content && a.kind === b.kind;

function read(store: SessionStore, owner: string): PendingNote[] {
  if (!owner) throw new Error("Inicia sesión para guardar la nota.");
  const raw = store.getItem(key(owner));
  if (!raw) return [];
  const entries: unknown = JSON.parse(raw);
  if (
    !Array.isArray(entries) ||
    entries.some(
      (n) =>
        !n ||
        typeof n.id !== "string" ||
        typeof n.text !== "string" ||
        typeof n.draft?.title !== "string" ||
        typeof n.draft?.content !== "string" ||
        !["Nota", "Pendiente", "Lluvia de ideas"].includes(n.draft?.kind),
    )
  ) {
    throw new Error("No se pudo recuperar el intento anterior. Revisa tus notas antes de reenviar.");
  }
  return entries;
}

/** An uncertain request survives navigation in this tab and stays scoped to its account. */
export function rememberPendingNote(
  store: SessionStore,
  owner: string,
  text: string,
  draft: Draft,
  makeId: () => string = () => crypto.randomUUID(),
): PendingNote {
  const entries = read(store, owner);
  const previous = entries.find((n) => same(n.draft, draft));
  if (previous) return previous;
  const next = { id: makeId(), text, draft };
  // Persist before sending: if storage is blocked, do not risk an untraceable write.
  store.setItem(key(owner), JSON.stringify([...entries, next]));
  return next;
}

export function pendingNoteText(store: SessionStore, owner: string): string {
  return read(store, owner).at(-1)?.text || "";
}

export function forgetPendingNote(store: SessionStore, owner: string, id: string): void {
  const remaining = read(store, owner).filter((n) => n.id !== id);
  if (remaining.length) store.setItem(key(owner), JSON.stringify(remaining));
  else store.removeItem(key(owner));
}
