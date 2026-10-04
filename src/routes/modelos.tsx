import { PhotoGallery } from "@/components/photos/PhotoGallery";
import { RecordTable } from "@/components/RecordTable";
import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { currency } from "@/lib/format";
import { moldCostPerCopy, useStore } from "@/lib/store";

export const Route = createFileRoute("/modelos")({
  head: () => ({
    meta: [
      { title: "Modelos y Obras · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Catálogo histórico de modelos del taller: consumo promedio de materiales, jornadas, costo promedio y precios de venta históricos.",
      },
      { property: "og:title", content: "Modelos y Obras · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Virgen 160 cm, San Judas 150 cm, Sagrado Corazón y más fichas históricas.",
      },
    ],
  }),
  component: ModelosPage,
});

function ModelosPage() {
  const { artModels, molds } = useStore();

  const avg = (list: number[]) => (list.length ? list.reduce((s, x) => s + x, 0) / list.length : 0);

  return (
    <AppShell
      title="Modelos y Obras"
      subtitle={`${artModels.length} modelos con fichas históricas de producción`}
    >
      <RecordTable
        label="Modelos y obras"
        rows={artModels}
        rowKey={(m) => m.id}
        columns={[
          { title: "Modelo", value: (m) => m.name },
          { title: "Costo promedio", value: (m) => currency(m.averageCost) },
          { title: "Precio promedio", value: (m) => currency(avg(m.salePrices)) },
          { title: "Moldes", value: (m) => m.moldIds.length },
        ]}
        renderDetails={(m) => {
          const activeMolds = molds.filter((x) => m.moldIds.includes(x.id));
          const prices = m.salePrices;
          const averagePrice = avg(prices);
          const markup = m.averageCost > 0 ? (averagePrice / m.averageCost - 1) * 100 : 0;
          return (
            <Card key={m.id} className="overflow-hidden pt-0">
              {m.image && (
                <img
                  src={m.image}
                  alt={m.name}
                  loading="lazy"
                  width={1024}
                  height={768}
                  className="h-44 w-full object-cover"
                />
              )}
              <CardContent className="space-y-4 px-5">
                <PhotoGallery
                  kind="model"
                  entityId={m.id}
                  title="Galería del modelo"
                  initialCategory="Obra terminada"
                />
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="font-display truncate text-xl">
                      {m.name} <span className="text-muted-foreground">· {m.size}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {m.copiesMade} copias producidas · {m.productionDays} días calendario por
                      pieza
                    </p>
                  </div>
                  <Badge variant="outline" className="border-gold/60 shrink-0 text-xs text-gold">
                    {currency(m.averageCost)} costo promedio
                  </Badge>
                </div>

                <div className="gold-rule" />

                <div>
                  <p className="text-[0.68rem] tracking-wide text-muted-foreground uppercase">
                    Consumo promedio de materiales
                  </p>
                  <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
                    {m.items.map((i) => (
                      <li key={i.material} className="flex justify-between gap-3">
                        <span className="truncate text-muted-foreground">{i.material}</span>
                        <span className="shrink-0">
                          {i.quantity} {i.unit}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">Jornadas promedio</dt>
                    <dd>{m.avgWorkDays}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Precio promedio de venta</dt>
                    <dd className="text-gold">{currency(averagePrice)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Markup histórico</dt>
                    <dd>{markup.toFixed(0)}%</dd>
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <dt className="text-muted-foreground">Precios históricos de venta</dt>
                    <dd>{prices.map((p) => currency(p)).join(" · ") || "Sin registros"}</dd>
                  </div>
                </dl>

                <div>
                  <p className="text-[0.68rem] tracking-wide text-muted-foreground uppercase">
                    Moldes activos
                  </p>
                  {activeMolds.length === 0 ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Este modelo se trabaja por talla directa, sin molde activo.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1 text-xs">
                      {activeMolds.map((x) => (
                        <li key={x.id} className="flex justify-between gap-3">
                          <span className="truncate">
                            {x.name} · {x.status}
                          </span>
                          <span className="shrink-0 text-muted-foreground">
                            {currency(moldCostPerCopy(x))}/copia
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        }}
      />
    </AppShell>
  );
}
