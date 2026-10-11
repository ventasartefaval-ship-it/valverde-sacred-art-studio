import { createFileRoute } from "@tanstack/react-router";
import { ProductionWorkspace } from "@/components/projects/ProductionWorkspace";

export const Route = createFileRoute("/produccion")({
  head: () => ({
    meta: [
      { title: "Órdenes de trabajo y producción · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Órdenes de trabajo del taller con etapas de producción, responsables, fechas previstas, estados, avance por obra y acta de entrega con garantía.",
      },
      { property: "og:title", content: "Órdenes de trabajo y producción · Valverde Sacrum" },
      {
        property: "og:description",
        content:
          "Etapas personalizables por tipo de obra, porcentaje de avance y registro de entrega con garantía.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProductionWorkspace,
});
