import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { notionErrorMessage, plainText, syncHash, validateSchema, type SyncFields } from "./notion-sync-model";
import { synchronizeTask, type RemotePage, type SyncLink, type SyncResult, type SyncTask } from "./notion-task-sync";

const connectionId = "std_01m653hngmfbpvmkj8kndtdcsz";
const targetPageId = "4095e52203e580d08d7ac4af9ded3cd4";
const cleanId = (id: string) => id.replace(/-/g, "");
type Binding = { owner_user_id: string; connection_id: string; target_page_id: string; database_id: string; data_source_id: string; enabled: boolean; writes_approved_at: string | null; verified_at: string };

/** Read-only authorization ALWAYS precedes privileged client or provider access. */
export async function authorizedBinding(db: { from: (table: string) => any }, userId: string, claims: Record<string, unknown>): Promise<Binding | null> {
  if (!userId || claims.sub !== userId || !claims.email || !claims.email_verified) return null;
  const { data, error } = await db.from("notion_connection_owners").select("*")
    .eq("connection_id", connectionId).eq("owner_user_id", userId).maybeSingle();
  if (error || !data || data.owner_user_id !== userId || data.connection_id !== connectionId ||
    cleanId(data.target_page_id) !== targetPageId || !data.verified_at || !data.enabled) return null;
  return data;
}

export const getNotionTaskStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ noteId: z.string().uuid().optional() }))
  .handler(async ({ context, data }) => {
    const binding = await authorizedBinding(context.supabase, context.userId, context.claims);
    if (!binding) return { ready: false, message: "Notion está autorizado en Lovable; falta aprobar el destino y la vinculación privada con la propietaria.", link: null as SyncLink | null };
    if (!binding.writes_approved_at) return { ready: false, message: "Falta aprobar la sincronización de tareas. No se envió contenido.", link: null as SyncLink | null };
    let link: SyncLink | null = null;
    if (data.noteId) {
      const result = await (context.supabase as any).from("notion_task_links").select("page_id,state,synced_hash,remote_edited_at,synced_at,url").eq("note_id", data.noteId).eq("owner_user_id", context.userId).maybeSingle();
      if (result.error) return { ready: false, message: "Falta activar el registro privado de sincronización.", link };
      link = result.data;
    }
    return { ready: true, message: "Destino privado autorizado. Sincroniza solamente las tareas que elijas.", link };
  });

export const syncNotionTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ noteId: z.string().uuid(), selected: z.literal(true), resolution: z.object({ action: z.enum(["push", "pull"]), localVersion: z.string(), remoteEdited: z.string() }).optional() }))
  .handler(async ({ context, data }): Promise<SyncResult> => {
    const binding = await authorizedBinding(context.supabase, context.userId, context.claims);
    if (!binding?.writes_approved_at) return { state: "pending", message: "Falta aprobar la configuración privada de Notion. No se envió la tarea." };
    const db = context.supabase as any;
    const noteResult = await db.from("work_notes").select("*").eq("id", data.noteId).eq("owner_user_id", context.userId).single();
    if (noteResult.error || !noteResult.data || noteResult.data.kind !== "Pendiente" || noteResult.data.deleted_at || noteResult.data.archived)
      return { state: "error", message: "No se encuentra una tarea activa propia para sincronizar." };
    const key = process.env["NOTION_API_KEY"], gatewayKey = process.env["LOVABLE_API_KEY"];
    if (!key || !gatewayKey) return { state: "pending", message: "La conexión Notion aún no está disponible en esta aplicación." };
    // No API search, no other workspace pages: only the protected target/source.
    async function request(path: string, method = "GET", body?: unknown): Promise<any> {
      const response = await fetch(`https://connector-gateway.lovable.dev/notion/v1/${path}`, {
        method, headers: { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": String(key), "Notion-Version": "2025-09-03", "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        // Keep provider status/body in the returned error, never credentials.
        const detail = await response.text();
        throw new Error(`${notionErrorMessage(response.status, response.headers.get("retry-after"))} [${response.status}] ${detail}`);
      }
      return response.json();
    }
    try {
      const target = await request(`pages/${targetPageId}`);
      if (target.archived || target.in_trash || target.public_url) throw new Error("El destino privado no está disponible.");
      const database = await request(`databases/${binding.database_id}`);
      if (cleanId(database.parent?.page_id ?? "") !== targetPageId || !database.data_sources?.some((s: { id: string }) => cleanId(s.id) === cleanId(binding.data_source_id)))
        throw new Error("La base de tareas no pertenece a la página Valverde autorizada.");
      const source = await request(`data_sources/${binding.data_source_id}`);
      const schema = validateSchema(source.properties);
      if (!schema.ok) throw new Error(`Revisa las columnas de Tareas: ${schema.missing.join(", ")}.`);
      // Privileged work limited to durable lock/receipt, AFTER owner authorization.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const admin = supabaseAdmin as any;
      const lock = crypto.randomUUID();
      const ownLink = () => admin.from("notion_task_links").update({ locked_until: null, lock_id: null }).eq("note_id", data.noteId).eq("owner_user_id", context.userId).eq("lock_id", lock);
      return synchronizeTask({
        ownerId: context.userId, sourceId: binding.data_source_id, statusType: schema.statusType,
        loadTask: async () => {
          const r = await db.from("work_notes").select("*").eq("id", data.noteId).eq("owner_user_id", context.userId).single();
          if (r.error || !r.data) throw new Error("No se pudo consultar la tarea.");
          const n = r.data;
          async function ownName(table: string, id: string | null) {
            if (!id) return "";
            const related = await db.from(table).select("name").eq("id", id).eq("owner_user_id", context.userId).single();
            if (related.error || !related.data) throw new Error("No se pudo confirmar el proyecto o cliente propio.");
            return related.data.name;
          }
          return { ...n, status: n.status ?? (n.completed ? "Completado" : "Pendiente"), priority: n.priority ?? "Media", project_name: await ownName("projects", n.project_id), client_name: await ownName("clients", n.client_id) } as SyncTask;
        },
        claim: async () => {
          const r = await admin.rpc("claim_notion_task_server", { p_owner: context.userId, p_note: data.noteId, p_connection: connectionId, p_lock: lock });
          if (r.error) throw new Error("No se pudo obtener el turno privado para sincronizar.");
          return r.data?.[0] ?? null;
        },
        markCreating: async () => {
          const r = await admin.from("notion_task_links").update({ state: "creating" }).eq("note_id", data.noteId).eq("owner_user_id", context.userId).eq("lock_id", lock).select("note_id").single();
          if (r.error || !r.data) throw new Error("No se pudo asegurar la creación única; no se envió.");
        },
        find: async () => {
          const rows: RemotePage[] = []; let cursor: string | undefined;
          do {
            const r = await request(`data_sources/${binding.data_source_id}/query`, "POST", { filter: { property: "Valverde ID", rich_text: { equals: data.noteId } }, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
            rows.push(...r.results); cursor = r.has_more ? r.next_cursor : undefined;
          } while (cursor);
          return rows;
        },
        read: async (id) => {
          const p = await request(`pages/${id}`);
          if (cleanId(p.parent?.data_source_id ?? "") !== cleanId(binding.data_source_id)) throw new Error("Destino de tarea remoto no autorizado.");
          // Paginated property reads prevent silent truncation beyond 25 rich text items.
          for (const name of ["Nombre", "Contenido", "Proyecto", "Cliente", "Valverde ID"]) {
            const prop = p.properties?.[name]; if (!prop?.id) throw new Error("Falta una propiedad de la tarea.");
            const items: any[] = []; let cursor: string | undefined;
            do {
              const r = await request(`pages/${id}/properties/${prop.id}${cursor ? `?start_cursor=${encodeURIComponent(cursor)}` : ""}`);
              if (r.object !== "list") throw new Error("No se pudo verificar el texto completo.");
              items.push(...r.results.map((item: any) => item[prop.type])); cursor = r.has_more ? r.next_cursor : undefined;
            } while (cursor);
            prop[prop.type] = items;
          }
          return p;
        },
        create: props => request("pages", "POST", { parent: { type: "data_source_id", data_source_id: binding.data_source_id }, properties: props }),
        update: (id, props) => request(`pages/${id}`, "PATCH", { properties: props }),
        finish: async (p, fields, version, pull) => {
          if (pull && (fields.project_name !== await plainOwnName("projects", noteResult.data.project_id) || fields.client_name !== await plainOwnName("clients", noteResult.data.client_id)))
            throw new Error("Los nombres de proyecto o cliente cambiaron en Notion. Revísalos en Valverde; no se reasignarán automáticamente.");
          const r = await admin.rpc("finish_notion_task_server", { p_owner: context.userId, p_note: data.noteId, p_lock: lock, p_version: version, p_page: p.id, p_url: p.url, p_remote_edited: p.last_edited_time, p_hash: syncHash(fields), p_pull: pull ? fields : null });
          if (r.error) throw new Error("Notion respondió, pero no se pudo confirmar el recibo en Valverde. Vuelve a consultar; no se creará otra tarea.");
          return r.data === true;
        },
        release: async () => { await ownLink(); },
      }, data.resolution);
      async function plainOwnName(table: string, id: string | null) {
        if (!id) return "";
        const r = await db.from(table).select("name").eq("id", id).eq("owner_user_id", context.userId).single();
        if (r.error) throw new Error("No se pudo verificar el vínculo propio.");
        return String(r.data?.name ?? "");
      }
    } catch (e) {
      return { state: "error", message: e instanceof Error ? e.message : "No se pudo confirmar Notion." };
    }
  });