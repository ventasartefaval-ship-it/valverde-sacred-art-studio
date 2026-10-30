import { createServerFn, createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";
import { notionErrorMessage, plainText, syncHash, validateSchema, type SyncFields } from "./notion-sync-model";
import { synchronizeTask, type RemotePage, type SyncLink, type SyncResult, type SyncTask } from "./notion-task-sync";

const connectionId = "std_01m653hngmfbpvmkj8kndtdcsz";
const targetPageId = "4095e52203e580d08d7ac4af9ded3cd4";
const cleanId = (id: string) => id.replace(/-/g, "");
// Scope credentials to Notion's same-origin Start calls; don't alter other modules.
const notionBearer = createMiddleware({ type: "function" }).client(async ({ next }) => {
  const { data } = await supabase.auth.getSession();
  return next({ headers: data.session?.access_token ? { Authorization: `Bearer ${data.session.access_token}` } : {} });
});
type Binding = {
  owner_user_id: string;
  connection_id: string;
  target_page_id: string;
  database_id: string;
  data_source_id: string;
  enabled: boolean;
  writes_approved_at: string | null;
  verified_at: string;
};

/** Read-only authorization ALWAYS precedes privileged client or provider access. */
export async function authorizedBinding(
  db: {
    from: (table: string) => any;
    auth: {
      getUser: () => Promise<{
        data: { user: { id: string; email?: string; email_confirmed_at?: string } | null };
        error: unknown;
      }>;
    };
  },
  userId: string,
  claims: Record<string, unknown>,
): Promise<Binding | null> {
  if (!userId || claims["sub"] !== userId) return null;
  const verified = await db.auth.getUser();
  // User metadata can be edited by the user; only Auth's canonical confirmation counts.
  if (
    verified.error ||
    verified.data.user?.id !== userId ||
    !verified.data.user.email ||
    !verified.data.user.email_confirmed_at
  )
    return null;
  const { data, error } = await db
    .from("notion_connection_owners")
    .select("*")
    .eq("connection_id", connectionId)
    .eq("owner_user_id", userId)
    .maybeSingle();
  if (
    error ||
    !data ||
    data.owner_user_id !== userId ||
    data.connection_id !== connectionId ||
    cleanId(data.target_page_id) !== targetPageId ||
    !data.verified_at ||
    !data.enabled
  )
    return null;
  return data;
}

export const getNotionTaskStatus = createServerFn({ method: "POST" })
  .middleware([notionBearer, requireSupabaseAuth])
  .inputValidator(z.object({ noteId: z.string().uuid().optional() }))
  .handler(async ({ context, data }) => {
    const binding = await authorizedBinding(context.supabase, context.userId, context.claims);
    if (!binding)
      return {
        ready: false,
        message:
          "Notion está autorizado en Lovable; falta aprobar el destino y la vinculación privada con la propietaria.",
        link: null as SyncLink | null,
      };
    if (!binding.writes_approved_at)
      return {
        ready: false,
        message: "Falta aprobar la sincronización de tareas. No se envió contenido.",
        link: null as SyncLink | null,
      };
    const key = process.env["NOTION_API_KEY"],
      gatewayKey = process.env["LOVABLE_API_KEY"];
    if (!key || !gatewayKey)
      return {
        ready: false,
        message: "La conexión Notion aún no está disponible en esta aplicación.",
        link: null as SyncLink | null,
      };
    try {
      const read = async (path: string) => {
        const response = await fetch(`https://connector-gateway.lovable.dev/notion/v1/${path}`, {
          method: "GET",
          redirect: "manual",
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
          headers: {
            Authorization: `Bearer ${gatewayKey}`,
            "X-Connection-Api-Key": key,
            "Notion-Version": "2025-09-03",
          },
        });
        if (!response.ok) throw new Error(notionErrorMessage(response.status));
        return response.json();
      };
      const [target, database, source] = await Promise.all([
        read(`pages/${targetPageId}`),
        read(`databases/${binding.database_id}`),
        read(`data_sources/${binding.data_source_id}`),
      ]);
      if (
        target.archived ||
        target.in_trash ||
        target.public_url ||
        cleanId(target.id ?? "") !== targetPageId ||
        cleanId(database.parent?.page_id ?? "") !== targetPageId ||
        !database.data_sources?.some((s: { id: string }) => cleanId(s.id) === cleanId(binding.data_source_id))
      )
        throw new Error("El destino privado de Valverde no coincide con la configuración aprobada.");
      const schema = validateSchema(source.properties);
      if (!schema.ok) throw new Error(`Revisa las columnas de Tareas: ${schema.missing.join(", ")}.`);
    } catch (e) {
      return {
        ready: false,
        message: e instanceof Error ? e.message : "No se pudo comprobar Notion. Tu nota sigue en Valverde.",
        link: null as SyncLink | null,
      };
    }
    let link: SyncLink | null = null;
    if (data.noteId) {
      const result = await (context.supabase as any)
        .from("notion_task_links")
        .select("page_id,state,synced_hash,remote_edited_at,synced_at,url")
        .eq("note_id", data.noteId)
        .eq("owner_user_id", context.userId)
        .maybeSingle();
      if (result.error) return { ready: false, message: "Falta activar el registro privado de sincronización.", link };
      link = result.data;
    }
    return { ready: true, message: "Destino privado autorizado. Sincroniza solamente las tareas que elijas.", link };
  });

export const syncNotionTask = createServerFn({ method: "POST" })
  .middleware([notionBearer, requireSupabaseAuth])
  .inputValidator(
    z.object({
      noteId: z.string().uuid(),
      selected: z.literal(true),
      resolution: z
        .object({ action: z.enum(["push", "pull"]), localVersion: z.string(), remoteEdited: z.string() })
        .optional(),
    }),
  )
  .handler(async ({ context, data }): Promise<SyncResult> => {
    const binding = await authorizedBinding(context.supabase, context.userId, context.claims);
    if (!binding?.writes_approved_at)
      return { state: "pending", message: "Falta aprobar la configuración privada de Notion. No se envió la tarea." };
    const db = context.supabase as any;
    const noteResult = await db
      .from("work_notes")
      .select("*")
      .eq("id", data.noteId)
      .eq("owner_user_id", context.userId)
      .single();
    if (
      noteResult.error ||
      !noteResult.data ||
      !["Pendiente", "Lluvia de ideas"].includes(noteResult.data.kind) ||
      noteResult.data.deleted_at ||
      noteResult.data.archived
    )
      return { state: "error", message: "No se encuentra una tarea activa propia para sincronizar." };
    const key = process.env["NOTION_API_KEY"],
      gatewayKey = process.env["LOVABLE_API_KEY"];
    if (!key || !gatewayKey)
      return { state: "pending", message: "La conexión Notion aún no está disponible en esta aplicación." };
    // No API search, no other workspace pages: only the protected target/source.
    const deadline = Date.now() + 150_000;
    async function request(path: string, method = "GET", body?: unknown): Promise<any> {
      const remaining = deadline - Date.now();
      if (remaining <= 0)
        throw new Error("La consulta tardó demasiado. Revisa el estado antes de volver a sincronizar.");
      const response = await fetch(`https://connector-gateway.lovable.dev/notion/v1/${path}`, {
        method,
        redirect: "manual",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${gatewayKey}`,
          "X-Connection-Api-Key": String(key),
          "Notion-Version": "2025-09-03",
          "Content-Type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(Math.min(15_000, remaining)),
      });
      if (!response.ok) {
        // Provider bodies can echo request data; return only a safe status description.
        const retry = response.headers.get("retry-after");
        throw new Error(notionErrorMessage(response.status, retry && /^\d{1,5}$/.test(retry) ? retry : null));
      }
      return response.json();
    }
    try {
      const target = await request(`pages/${targetPageId}`);
      if (target.archived || target.in_trash || target.public_url)
        throw new Error("El destino privado no está disponible.");
      const database = await request(`databases/${binding.database_id}`);
      if (
        cleanId(database.parent?.page_id ?? "") !== targetPageId ||
        !database.data_sources?.some((s: { id: string }) => cleanId(s.id) === cleanId(binding.data_source_id))
      )
        throw new Error("La base de tareas no pertenece a la página Valverde autorizada.");
      const source = await request(`data_sources/${binding.data_source_id}`);
      const schema = validateSchema(source.properties);
      if (!schema.ok) throw new Error(`Revisa las columnas de Tareas: ${schema.missing.join(", ")}.`);
      // Privileged work limited to durable lock/receipt, AFTER owner authorization.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const admin = supabaseAdmin as any;
      const lock = crypto.randomUUID();
      const ownLink = () =>
        admin
          .from("notion_task_links")
          .update({ locked_until: null, lock_id: null })
          .eq("note_id", data.noteId)
          .eq("owner_user_id", context.userId)
          .eq("lock_id", lock);
      return synchronizeTask(
        {
          ownerId: context.userId,
          sourceId: binding.data_source_id,
          statusType: schema.statusType,
          loadTask: async () => {
            const r = await db
              .from("work_notes")
              .select("*")
              .eq("id", data.noteId)
              .eq("owner_user_id", context.userId)
              .single();
            if (r.error || !r.data) throw new Error("No se pudo consultar la tarea.");
            const n = r.data;
            async function ownName(table: string, id: string | null) {
              if (!id) return "";
              const related = await db
                .from(table)
                .select("name")
                .eq("id", id)
                .eq("owner_user_id", context.userId)
                .single();
              if (related.error || !related.data) throw new Error("No se pudo confirmar el proyecto o cliente propio.");
              return related.data.name;
            }
            return {
              ...n,
              status:
                n.kind === "Lluvia de ideas" ? "Pendiente" : (n.status ?? (n.completed ? "Completado" : "Pendiente")),
              priority: n.kind === "Lluvia de ideas" ? "Media" : (n.priority ?? "Media"),
              due_date: n.kind === "Lluvia de ideas" ? null : n.due_date,
              project_name: await ownName("projects", n.project_id),
              client_name: await ownName("clients", n.client_id),
            } as SyncTask;
          },
          claim: async () => {
            const r = await admin.rpc("claim_notion_task_server", {
              p_owner: context.userId,
              p_note: data.noteId,
              p_connection: connectionId,
              p_lock: lock,
            });
            if (r.error) throw new Error("No se pudo obtener el turno privado para sincronizar.");
            return r.data?.[0] ?? null;
          },
          markCreating: async () => {
            const r = await admin
              .from("notion_task_links")
              .update({ state: "creating" })
              .eq("note_id", data.noteId)
              .eq("owner_user_id", context.userId)
              .eq("lock_id", lock)
              .select("note_id")
              .single();
            if (r.error || !r.data) throw new Error("No se pudo asegurar la creación única; no se envió.");
          },
          find: async () => {
            const rows: RemotePage[] = [];
            let cursor: string | undefined;
            do {
              const r = await request(`data_sources/${binding.data_source_id}/query`, "POST", {
                filter: { property: "Valverde ID", rich_text: { equals: data.noteId } },
                page_size: 100,
                ...(cursor ? { start_cursor: cursor } : {}),
              });
              rows.push(...r.results);
              cursor = r.has_more ? r.next_cursor : undefined;
            } while (cursor);
            return rows;
          },
          read: async (id) => {
            const p = await request(`pages/${id}`);
            if (cleanId(p.parent?.data_source_id ?? "") !== cleanId(binding.data_source_id))
              throw new Error("Destino de tarea remoto no autorizado.");
            // Paginated property reads prevent silent truncation beyond 25 rich text items.
            for (const name of ["Nombre", "Contenido", "Proyecto", "Cliente", "Valverde ID"]) {
              const prop = p.properties?.[name];
              if (!prop?.id) throw new Error("Falta una propiedad de la tarea.");
              const items: any[] = [];
              let cursor: string | undefined;
              do {
                const propertyId = encodeURIComponent(decodeURIComponent(prop.id));
                const r = await request(
                  `pages/${id}/properties/${propertyId}${cursor ? `?start_cursor=${encodeURIComponent(cursor)}` : ""}`,
                );
                if (r.object !== "list") throw new Error("No se pudo verificar el texto completo.");
                items.push(...r.results.map((item: any) => item[prop.type]));
                cursor = r.has_more ? r.next_cursor : undefined;
              } while (cursor);
              prop[prop.type] = items;
            }
            return p;
          },
          create: (props) =>
            request("pages", "POST", {
              parent: { type: "data_source_id", data_source_id: binding.data_source_id },
              properties: props,
            }),
          update: (id, props) => request(`pages/${id}`, "PATCH", { properties: props }),
          finish: async (p, fields, version, pull) => {
            if (
              pull &&
              (fields.project_name !== (await plainOwnName("projects", noteResult.data.project_id)) ||
                fields.client_name !== (await plainOwnName("clients", noteResult.data.client_id)))
            )
              throw new Error(
                "Los nombres de proyecto o cliente cambiaron en Notion. Revísalos en Valverde; no se reasignarán automáticamente.",
              );
            const r = await admin.rpc("finish_notion_task_server", {
              p_owner: context.userId,
              p_note: data.noteId,
              p_lock: lock,
              p_version: version,
              p_page: p.id,
              p_url: p.url,
              p_remote_edited: p.last_edited_time,
              p_hash: syncHash(fields),
              p_pull: pull ? fields : null,
            });
            if (r.error)
              throw new Error(
                "Notion respondió, pero no se pudo confirmar el recibo en Valverde. Vuelve a consultar; no se creará otra tarea.",
              );
            return r.data === true;
          },
          release: async () => {
            await ownLink();
          },
        },
        data.resolution,
      );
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
