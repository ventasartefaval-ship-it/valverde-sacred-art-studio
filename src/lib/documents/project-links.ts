import type { DocumentRecord, Dossier } from "./model";

/** Uses explicit identifiers; a client match never assigns a document to every project. */
export function projectDocumentGroups(
  documents: DocumentRecord[],
  dossiers: Dossier[],
  projectId: string,
  clientId: string,
) {
  const byId = new Map(dossiers.map((d) => [d.id, d]));
  const project: DocumentRecord[] = [];
  const client: DocumentRecord[] = [];
  for (const d of documents) {
    const dossier = byId.get(d.dossier_id);
    if (d.project_id === projectId || (!d.project_id && dossier?.project_id === projectId)) {
      project.push(d);
    } else if (
      clientId &&
      (d.client_id === clientId || (!d.client_id && dossier?.client_id === clientId))
    ) {
      client.push(d);
    }
  }
  return { project, client };
}
