import type { StoreData } from "../supabase-repo";
import type { Answer, Evidence } from "../valverde/assistant";
import type { Photo } from "../photos/model";
import { needsSketchApproval, orderCost, projectHref, type SketchVersion } from "./model";
import { currency } from "../format";
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export function isProjectManagementQuestion(q: string) {
  return /foto|fotografia|imagen|boceto.*(aproba|pendiente)|produccion propia|proyectos?.*(retrasad|atrasad)|trabajos?.*(asignad|pendiente|terminad)|ordenes?.*(trabajo|retrasad|atrasad|pendiente)|trabajos? tiene|cuanto.*(etapa|orden)/.test(
    norm(q),
  );
}
export function matchingPhotoProjects(question: string, data: StoreData) {
  const stop = new Set(
    "valverde muestrame muestra mostrar busca buscar la las los el de del que estamos estoy fabricando haciendo fotografia fotografias foto fotos imagen imagenes obra proyecto por favor una un en me quiero ver nuestra nuestro".split(
      " ",
    ),
  );
  const tokens = norm(question)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !stop.has(t));
  if (!tokens.length) return [];
  return data.projects.filter((p) =>
    tokens.every((t) => norm(`${p.name} ${p.code ?? ""}`).includes(t)),
  );
}
export function projectManagementAnswer(
  question: string,
  data: StoreData,
  sketches: SketchVersion[],
  today: string,
  photos?: Photo[],
): Answer {
  const q = norm(question);
  const make = (id: string, title: string, text: string, tab = "general"): Evidence => ({
    id,
    title,
    text,
    module: "Proyectos",
    href: projectHref(id, tab),
    searchText: `${title} ${text}`,
  });
  let sources: Evidence[] = [];
  if (/foto|fotografia|imagen/.test(q)) {
    const matches = matchingPhotoProjects(question, data);
    if (matches.length !== 1)
      return {
        kind: matches.length ? "records" : "missing",
        text: matches.length
          ? "Hay varias obras similares. Indique el nombre o código del proyecto para consultar sus fotografías."
          : "No identifiqué una obra única. Indique su nombre o código; todavía no he encontrado una fotografía.",
        sources: matches.map((p) => make(p.id, p.name, p.code || "Proyecto sin código", "gallery")),
      };
    const p = matches[0]!;
    sources = (photos ?? [])
      .filter((photo) => photo.entity_kind === "project" && photo.entity_id === p.id)
      .map((photo) => ({
        ...make(
          p.id,
          photo.original_name,
          `Proyecto: ${p.name}\nCategoría: ${photo.category}\nFecha: ${photo.photo_date}`,
          "gallery",
        ),
        id: photo.id,
        href: `${projectHref(p.id, "gallery")}&foto=${encodeURIComponent(photo.id)}`,
      }));
    return {
      kind: sources.length ? "records" : "missing",
      text: sources.length
        ? "Estas fotografías existen en la galería. Abra el enlace para ver o ampliar la imagen."
        : "La galería consultada no contiene fotografías para esta obra.",
      sources,
    };
  }
  if (/boceto/.test(q)) {
    sources = data.projects
      .filter((p) => p.status !== "Entregado" && needsSketchApproval(p, sketches))
      .map((p) => make(p.id, p.name, "ATENCIÓN: BOCETO SIN APROBAR", "approvals"));
  } else if (/produccion propia/.test(q)) {
    sources = data.projects
      .filter((p) => p.projectKind === "own")
      .map((p) => make(p.id, p.name, `Tipo: Producción propia\nEstado: ${p.status}`));
  } else if (/proyectos?.*(retrasad|atrasad)/.test(q)) {
    sources = data.projects
      .filter((p) => p.status !== "Entregado" && p.dueDate && p.dueDate < today)
      .map((p) => make(p.id, p.name, `Entrega prevista: ${p.dueDate}`, "production"));
  } else {
    const person = q
      .match(/(?:asignados?\s+a|tiene(?:\s+asignados?)?)\s+(.+?)[?.!]*$/)?.[1]
      ?.trim();
    let steps = data.productionSteps;
    if (person) {
      const exact = steps.filter((s) => norm(s.responsible) === person);
      steps = exact.length ? exact : steps.filter((s) => norm(s.responsible).includes(person));
      if (new Set(steps.map((s) => s.responsible)).size > 1)
        return {
          kind: "records",
          text: "Hay varios responsables con nombres similares. Indique el nombre completo.",
          sources: steps.map((s) => make(s.projectId, s.responsible, s.name, "production")),
        };
    }
    if (/atrasad|retrasad/.test(q))
      steps = steps.filter(
        (s) => s.status !== "Terminada" && s.plannedDate && s.plannedDate < today,
      );
    else if (/terminad/.test(q)) steps = steps.filter((s) => s.status === "Terminada");
    else if (/pendiente/.test(q)) steps = steps.filter((s) => s.status !== "Terminada");
    if (/cuanto/.test(q)) {
      const needle = q
        .split(/(?:etapa|orden)\s+/)
        .at(-1)
        ?.replace(/[?.!]/g, "")
        .trim();
      steps = needle ? steps.filter((s) => norm(s.name).includes(needle)) : [];
      if (steps.length > 1)
        return {
          kind: "records",
          text: "Hay varias órdenes coincidentes. Indique también el proyecto.",
          sources: steps.map((s) =>
            make(
              s.projectId,
              s.name,
              `Proyecto: ${data.projects.find((p) => p.id === s.projectId)?.name ?? s.projectId}`,
              "production",
            ),
          ),
        };
    }
    sources = steps.map((s) => ({
      ...make(
        s.projectId,
        s.name,
        `Proyecto: ${data.projects.find((p) => p.id === s.projectId)?.name ?? s.projectId}\nResponsable: ${s.responsible || "Sin asignar"}\nEstado: ${s.status}\nFecha prevista: ${s.plannedDate || "Sin fecha"}\nCosto vinculado: ${currency(orderCost(s.id, data.expenses, data.laborEntries))}\nPresupuesto: ${currency(s.estimatedCost ?? 0)}`,
        "production",
      ),
      id: s.id,
    }));
  }
  return {
    kind: sources.length ? "records" : "missing",
    text: sources.length
      ? "Estos son los registros actuales. Los costos por orden incluyen únicamente costos vinculados por identificador; no equivalen a pagos realizados."
      : "No encontré registros que cumplan esta consulta en los datos disponibles.",
    sources,
  };
}
