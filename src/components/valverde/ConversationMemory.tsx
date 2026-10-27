import { createContext, useContext, useState, type ReactNode } from "react";
import type { Answer } from "@/lib/valverde/assistant";
import type { DocumentContext } from "@/lib/valverde/document-conversation";
import type { DocumentRecord } from "@/lib/documents/model";
export interface Exchange {
  id: string;
  question: string;
  answer: Answer;
  scope: "taller" | "cerebro";
  at: string;
  documents?: DocumentRecord[];
  noteId?: string;
}
const Memory = createContext<{
  messages: Exchange[];
  setMessages: React.Dispatch<React.SetStateAction<Exchange[]>>;
  documentContext: DocumentContext;
  setDocumentContext: React.Dispatch<React.SetStateAction<DocumentContext>>;
} | null>(null);
export function ConversationMemory({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<Exchange[]>([]);
  const [documentContext, setDocumentContext] = useState<DocumentContext>({ ids: [] });
  return (
    <Memory.Provider value={{ messages, setMessages, documentContext, setDocumentContext }}>
      {children}
    </Memory.Provider>
  );
}
export function useConversationMemory() {
  const value = useContext(Memory);
  if (!value) throw new Error("Conversation provider missing");
  return value;
}
