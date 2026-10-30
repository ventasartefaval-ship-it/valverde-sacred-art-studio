import {
  decideSync,
  fromNotionPage,
  plainText,
  syncHash,
  toNotionProperties,
  type SyncFields,
} from "./notion-sync-model";

export type SyncTask = SyncFields & {
  id: string;
  owner_user_id: string;
  updated_at: string;
  kind: "Pendiente" | "Lluvia de ideas";
  archived: boolean;
  deleted_at: string | null;
};
export type SyncLink = {
  page_id: string | null;
  state: string;
  synced_hash: string | null;
  remote_edited_at: string | null;
  synced_at: string | null;
  url: string | null;
};
export type SyncResult = {
  state: "synced" | "review" | "conflict" | "pending" | "error";
  message: string;
  remote?: SyncFields;
  remoteEdited?: string;
  url?: string;
  syncedAt?: string;
};
export type RemotePage = {
  id: string;
  parent?: { data_source_id?: string };
  properties?: Record<string, unknown>;
  url?: string;
  last_edited_time?: string;
  archived?: boolean;
  in_trash?: boolean;
};
export type SyncDependencies = {
  ownerId: string;
  sourceId: string;
  statusType: "select" | "status";
  loadTask: () => Promise<SyncTask>;
  claim: () => Promise<SyncLink | null>;
  markCreating: () => Promise<void>;
  find: () => Promise<RemotePage[]>;
  read: (id: string) => Promise<RemotePage>;
  create: (properties: ReturnType<typeof toNotionProperties>) => Promise<RemotePage>;
  update: (id: string, properties: ReturnType<typeof toNotionProperties>) => Promise<RemotePage>;
  finish: (page: RemotePage, fields: SyncFields, version: string, pull: boolean) => Promise<boolean>;
  release: (message: string) => Promise<void>;
};

function remoteFields(page: RemotePage, task: SyncTask, sourceId: string): SyncFields {
  const parsed = fromNotionPage(page);
  if (
    page.parent?.data_source_id?.replace(/-/g, "") !== sourceId.replace(/-/g, "") ||
    parsed.valverdeId !== task.id ||
    parsed.removed ||
    parsed.warnings.length ||
    !parsed.status ||
    !parsed.priority ||
    !parsed.title
  )
    throw new Error(
      "La tarea remota requiere revisión: destino, identidad, archivo o campos no válidos. No se sobrescribió.",
    );
  return {
    kind: parsed.kind,
    title: parsed.title,
    content: parsed.content,
    status: parsed.status,
    priority: parsed.priority,
    due_date: parsed.due_date,
    project_name: plainText((page.properties?.["Proyecto"] as { rich_text?: unknown })?.rich_text),
    client_name: plainText((page.properties?.["Cliente"] as { rich_text?: unknown })?.rich_text),
  };
}

/** Durable claim precedes every create. Unknown creates are recovery-only, forever:
 * a zero-result lookup is NOT proof that a lost POST never committed. */
export async function synchronizeTask(
  d: SyncDependencies,
  resolution?: {
    action: "push" | "pull";
    localVersion: string;
    remoteEdited: string;
  },
): Promise<SyncResult> {
  let claimed = false;
  try {
    const task = await d.loadTask();
    if (
      task.owner_user_id !== d.ownerId ||
      !["Pendiente", "Lluvia de ideas"].includes(task.kind) ||
      task.archived ||
      task.deleted_at
    )
      throw new Error("Solo puedes sincronizar tus pendientes o ideas activos seleccionados.");
    const properties = toNotionProperties(task, task.id, d.statusType); // reject overflow BEFORE network
    const link = await d.claim();
    if (!link) return { state: "pending", message: "Hay otra consulta en curso. No se creó otra tarea." };
    claimed = true;
    let page: RemotePage;
    if (link.page_id) page = await d.read(link.page_id);
    else {
      const matches = await d.find();
      if (matches.length > 1)
        throw new Error("Hay varios registros con el mismo Valverde ID. Requiere revisión; no se creó otro.");
      if (matches[0]) page = matches[0];
      else if (link.state !== "idle") {
        return {
          state: "pending",
          message: "La creación anterior sigue sin confirmar. Solo se consultó; no se enviará una segunda creación.",
        };
      } else {
        await d.markCreating();
        await d.create(properties);
        // Query back even after a successful POST; confirm actual persisted properties.
        const created = await d.find();
        if (created.length !== 1 || !created[0])
          return { state: "pending", message: "Notion no confirmó una única tarea. No se repetirá la creación." };
        page = await d.read(created[0].id);
      }
    }
    if (page.parent?.data_source_id?.replace(/-/g, "") !== d.sourceId.replace(/-/g, ""))
      throw new Error("La tarea remota no pertenece al destino autorizado.");
    let parsed = fromNotionPage(page);
    if (
      parsed.valverdeId !== task.id ||
      parsed.removed ||
      parsed.warnings.length ||
      !parsed.status ||
      !parsed.priority ||
      !parsed.title
    )
      throw new Error("La tarea remota requiere revisión: identidad, archivo o campos no válidos. No se sobrescribió.");
    let remote = remoteFields(page, task, d.sourceId);
    const localHash = syncHash(task),
      remoteHash = syncHash(remote);
    let decision = decideSync({
      localHash,
      syncedHash: link.synced_hash,
      remoteEdited: parsed.lastEdited,
      storedRemoteEdited: link.remote_edited_at,
    });
    if (!link.synced_hash && localHash !== remoteHash) decision = "conflict";
    if (localHash === remoteHash) decision = "none";
    if (resolution) {
      if (resolution.localVersion !== task.updated_at || resolution.remoteEdited !== parsed.lastEdited)
        throw new Error("La tarea cambió después de la revisión. Consulta de nuevo antes de decidir.");
      decision = resolution.action;
    } else if (decision === "pull" || decision === "conflict") {
      return {
        state: decision === "pull" ? "review" : "conflict",
        message:
          decision === "pull"
            ? "Hay cambios en Notion. Revísalos antes de aplicarlos."
            : "Cambió en Valverde y Notion. Elige qué versión conservar; no se sobrescribió.",
        remote,
        remoteEdited: parsed.lastEdited,
        url: parsed.url,
      };
    }
    if (decision === "push") {
      // Recheck immediately before update; Notion has no conditional PATCH guarantee.
      const latest = await d.read(page.id);
      if (latest.last_edited_time !== page.last_edited_time)
        throw new Error("Notion cambió durante la consulta. No se sobrescribió; vuelve a revisar.");
      await d.update(page.id, properties);
      page = await d.read(page.id);
      parsed = fromNotionPage(page);
      if (syncHash(remoteFields(page, task, d.sourceId)) !== localHash)
        throw new Error("No se pudo confirmar el contenido completo en Notion.");
      remote = task;
    }
    if (decision === "pull" && remote.kind !== task.kind)
      throw new Error(
        "El tipo cambió en Notion. Cambia la categoría en Valverde o conserva su versión; no se cambió automáticamente.",
      );
    const confirmed = await d.finish(page, decision === "pull" ? remote : task, task.updated_at, decision === "pull");
    if (!confirmed)
      return {
        state: "conflict",
        message: "Valverde cambió en otro dispositivo. Consulta de nuevo; no se marcó sincronizado.",
      };
    return {
      state: "synced",
      message: "Sincronización comprobada.",
      ...(page.url ? { url: page.url } : {}),
      syncedAt: new Date().toISOString(),
    };
  } catch (error) {
    return {
      state: "error",
      message: error instanceof Error ? error.message : "No se pudo confirmar la sincronización.",
    };
  } finally {
    if (claimed) await d.release("").catch(() => undefined);
  }
}
