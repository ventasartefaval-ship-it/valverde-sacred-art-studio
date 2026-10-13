import type { MailContact } from "./model";
const key = (user: string) => `valverde:commercial-mail:local-v1:${user}`;
export function loadLocalMail(user: string): MailContact[] {
  const raw = localStorage.getItem(key(user));
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (
    !Array.isArray(parsed) ||
    parsed.some((c) => !c || typeof c.id !== "string" || typeof c.email !== "string")
  )
    throw new Error("Los datos locales de correo no son válidos.");
  return parsed as MailContact[];
}
export function saveLocalMail(user: string, contacts: MailContact[]) {
  localStorage.setItem(key(user), JSON.stringify(contacts));
}
