import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { validateKnowledge, type KnowledgeDraft, type KnowledgeEntry } from "./knowledge";

// Tabla independiente: no interviene en loadAll/syncData de los módulos operativos.
type KnowledgeDatabase = {
  public: {
    Tables: {
      valverde_knowledge: {
        Row: { [K in keyof KnowledgeEntry]: KnowledgeEntry[K] } & { owner_user_id: string };
        Insert: KnowledgeDraft;
        Update: Partial<KnowledgeDraft>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
const knowledgeClient = supabase as unknown as SupabaseClient<KnowledgeDatabase>;
const table = () => knowledgeClient.from("valverde_knowledge");
export async function loadKnowledge(validatedOnly = false): Promise<KnowledgeEntry[]> {
  let query = table()
    .select(
      "id,title,category,content,context,tags,source,author,knowledge_date,status,created_at,updated_at",
    )
    .order("updated_at", { ascending: false });
  if (validatedOnly) query = query.eq("status", "Validado");
  const { data, error } = await query;
  if (error)
    throw new Error(
      "No se pudo consultar Cerebro Valverde. Compruebe su conexión e intente actualizar la fuente.",
    );
  return data ?? [];
}
export async function saveKnowledge(
  draft: KnowledgeDraft,
  id?: string,
  expectedUpdatedAt?: string,
): Promise<KnowledgeEntry> {
  const validation = validateKnowledge(draft);
  if (validation) throw new Error(validation);
  const value = {
    title: draft.title.trim(),
    content: draft.content.trim(),
    category: draft.category,
    context: draft.context.trim(),
    tags: draft.tags.map((t) => t.trim()).filter(Boolean),
    source: draft.source.trim(),
    author: draft.author.trim(),
    knowledge_date: draft.knowledge_date,
    status: draft.status,
  };
  const query = id
    ? table()
        .update(value)
        .eq("id", id)
        .eq("updated_at", expectedUpdatedAt ?? "")
    : table().insert(value);
  const { data, error } = await query
    .select(
      "id,title,category,content,context,tags,source,author,knowledge_date,status,created_at,updated_at",
    )
    .single();
  if (error || !data)
    throw new Error(
      id
        ? "No se pudo guardar. La entrada puede haber cambiado; recargue y vuelva a intentarlo."
        : "No se pudo guardar el conocimiento. Verifique su sesión y conexión.",
    );
  return data;
}

export async function deleteKnowledge(
  entry: Pick<KnowledgeEntry, "id" | "updated_at">,
): Promise<void> {
  const { data, error } = await table()
    .delete()
    .eq("id", entry.id)
    .eq("updated_at", entry.updated_at)
    .select("id")
    .single();
  if (error || !data)
    throw new Error(
      "No se pudo eliminar. La entrada puede haber cambiado; actualice el panel y vuelva a intentarlo.",
    );
}
