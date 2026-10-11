/* eslint-disable @typescript-eslint/no-explicit-any -- additive tables are not in generated Supabase types yet */
import { supabase } from "@/integrations/supabase/client";
import type { SketchVersion, ArtworkStock } from "./model";
const db = supabase as any;
async function all(table: string) {
  const rows: any[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await db
      .from(table)
      .select("*")
      .order(table === "artwork_stock" ? "project_id" : "id")
      .range(page * 200, page * 200 + 199);
    if (error)
      throw new Error(
        "No se pudo consultar la gestión de proyectos. Compruebe la conexión o contacte al administrador.",
      );
    rows.push(...data);
    if (data.length < 200) return rows;
  }
}
export async function loadProjectManagement(): Promise<{
  sketches: SketchVersion[];
  stock: ArtworkStock[];
}> {
  const [sketches, stock] = await Promise.all([all("project_sketches"), all("artwork_stock")]);
  return {
    sketches,
    stock: stock.map((s) => ({
      ...s,
      cost_at_entry: Number(s.cost_at_entry),
      sale_price: s.sale_price == null ? null : Number(s.sale_price),
    })),
  };
}
export async function createSketch(projectId: string, photoId: string) {
  const { error } = await db.rpc("new_project_sketch", { p_project: projectId, p_photo: photoId });
  if (error) throw new Error(error.message);
}
export async function approveSketch(
  id: string,
  patch: Pick<
    SketchVersion,
    "client_id" | "approved_at" | "acceptance" | "evidence_document_id" | "evidence_photo_id"
  >,
) {
  if (
    !patch.client_id ||
    !patch.approved_at ||
    !patch.acceptance ||
    (!patch.evidence_document_id && !patch.evidence_photo_id)
  )
    throw new Error("Complete cliente, fecha, medio y evidencia de aceptación.");
  const { data, error } = await db
    .from("project_sketches")
    .update(patch)
    .eq("id", id)
    .is("approved_at", null)
    .select("id")
    .single();
  if (error || !data)
    throw new Error(error?.message || "La versión cambió. Actualice antes de guardar.");
}
export async function manageArtwork(
  projectId: string,
  state: ArtworkStock["state"],
  current?: ArtworkStock,
  sale?: { buyer: string; price: number; date: string },
) {
  const { error } = await db.rpc("manage_artwork", {
    p_project: projectId,
    p_state: state,
    p_expected: current?.updated_at ?? null,
    p_buyer: sale?.buyer ?? null,
    p_price: sale?.price ?? null,
    p_date: sale?.date ?? null,
  });
  if (error) throw new Error(error.message);
}
export async function linkOrderCost(kind: "expense" | "labor", id: string, stepId: string | null) {
  const { data, error } = await db
    .from(kind === "expense" ? "cost_entries" : "labor_entries")
    .update({ production_step_id: stepId })
    .eq("id", id)
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message || "No se pudo vincular el costo.");
}
export async function projectAudit(projectId: string) {
  const { data, error } = await db
    .from("project_audit")
    .select("id,action,created_at,before_data,after_data")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return data as {
    id: string;
    action: string;
    created_at: string;
    before_data: Record<string, unknown> | null;
    after_data: Record<string, unknown>;
  }[];
}
