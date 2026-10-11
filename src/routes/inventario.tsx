import { ArtworkInventory } from "@/components/projects/ArtworkInventory";
import { PhotoGallery } from "@/components/photos/PhotoGallery";
import { RecordTable } from "@/components/RecordTable";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { currency, longDate, todayISO } from "@/lib/format";
import { uid, useStore } from "@/lib/store";
import {
  UNITS,
  type InventoryItem,
  type InventoryMovement,
  type MovementType,
  type Unit,
} from "@/lib/types";

export const Route = createFileRoute("/inventario")({
  head: () => ({
    meta: [
      { title: "Inventario de materiales · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Inventario del taller con compras, consumos por obra, stock disponible, stock mínimo y alerta visual de stock bajo.",
      },
      { property: "og:title", content: "Inventario de materiales · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content:
          "Entradas y salidas de resina, fibra, silicona y acabados con consumo por proyecto.",
      },
    ],
  }),
  component: InventarioPage,
});

const emptyItem = (): InventoryItem => ({
  id: uid("i"),
  material: "",
  unit: "Unidad",
  purchasedQty: 0,
  availableQty: 0,
  unitCost: 0,
  supplier: "",
  date: todayISO(),
  minStock: 0,
});

function InventarioPage() {
  const {
    inventory,
    movements,
    projects,
    saveInventoryItem,
    deleteInventoryItem,
    addMovement,
    deleteMovement,
  } = useStore();

  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [movement, setMovement] = useState<InventoryMovement | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"material" | "unitCost", string>>>({});

  const projectName = (id: string) =>
    id ? (projects.find((p) => p.id === id)?.name ?? "Sin obra") : "Compra al inventario";
  const itemName = (id: string) => inventory.find((i) => i.id === id)?.material ?? "Material";

  const lowStock = inventory.filter((i) => i.availableQty <= i.minStock);
  const stockValue = inventory.reduce((s, i) => s + i.availableQty * i.unitCost, 0);

  const consumptionByProject = useMemo(() => {
    const map = new Map<string, number>();
    movements
      .filter((m) => m.type === "Salida" && m.projectId)
      .forEach((m) => {
        const item = inventory.find((i) => i.id === m.itemId);
        const value = (item?.unitCost ?? 0) * m.quantity;
        map.set(m.projectId, (map.get(m.projectId) ?? 0) + value);
      });
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [movements, inventory]);

  const submitItem = () => {
    if (!editing) return;
    const next: Partial<Record<"material" | "unitCost", string>> = {};
    if (!editing.material.trim()) next.material = "Indique el material.";
    if (editing.unitCost <= 0) next.unitCost = "El costo unitario debe ser mayor a cero.";
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    saveInventoryItem(editing);
    toast.success("Material guardado", { description: editing.material });
    setEditing(null);
  };

  const submitMovement = () => {
    if (!movement) return;
    if (movement.quantity <= 0) {
      toast.error("La cantidad debe ser mayor a cero");
      return;
    }
    if (!movement.itemId) {
      toast.error("Seleccione el material");
      return;
    }
    addMovement(movement);
    toast.success(
      movement.type === "Entrada"
        ? "Compra registrada en inventario"
        : "Consumo imputado a la obra",
      { description: `${itemName(movement.itemId)} · ${movement.quantity}` },
    );
    setMovement(null);
  };

  return (
    <AppShell
      title="Inventario"
      subtitle={`${inventory.length} materiales · valor en stock ${currency(stockValue)} · ${
        lowStock.length
      } con stock bajo`}
      actions={
        <>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setMovement({
                id: uid("mv"),
                itemId: inventory[0]?.id ?? "",
                date: todayISO(),
                type: "Entrada",
                quantity: 0,
                projectId: "",
                note: "",
              })
            }
          >
            <ArtworkInventory />
            <ArrowDownLeft className="size-4" />{" "}
            <span className="hidden sm:inline">Entrada / Salida</span>
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setErrors({});
              setEditing(emptyItem());
            }}
          >
            <Plus className="size-4" /> <span className="hidden sm:inline">Nuevo material</span>
          </Button>
        </>
      }
    >
      {lowStock.length > 0 && (
        <Card className="border-destructive/50">
          <CardContent className="grid gap-3 px-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
            <AlertTriangle className="size-6 text-destructive" />
            <div className="min-w-0">
              <p className="font-display text-lg">Stock bajo</p>
              <p className="text-sm text-muted-foreground">
                {lowStock.map((i) => `${i.material} (${i.availableQty} ${i.unit})`).join(" · ")}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <RecordTable
        label="Inventario"
        rows={inventory}
        rowKey={(i) => i.id}
        columns={[
          { title: "Material", value: (i) => i.material },
          { title: "Proveedor", value: (i) => i.supplier },
          { title: "Disponible", value: (i) => `${i.availableQty} ${i.unit}` },
          { title: "Mínimo", value: (i) => i.minStock },
          { title: "Costo unitario", value: (i) => currency(i.unitCost) },
          {
            title: "Estado",
            value: (i) => (i.availableQty <= i.minStock ? "Stock bajo" : "Disponible"),
          },
        ]}
        renderDetails={(i) => {
          const low = i.availableQty <= i.minStock;
          const pct = i.purchasedQty > 0 ? Math.round((i.availableQty / i.purchasedQty) * 100) : 0;
          return (
            <Card key={i.id} className="gap-0 py-5">
              <CardContent className="px-5">
                <PhotoGallery
                  kind="inventory"
                  entityId={i.id}
                  title="Fotos del artículo"
                  initialCategory="Identificación"
                />
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <p className="truncate text-sm font-medium">{i.material}</p>
                  {low && (
                    <Badge
                      variant="outline"
                      className="border-destructive/50 text-[0.6rem] text-destructive"
                    >
                      Stock bajo
                    </Badge>
                  )}
                </div>
                <p className="truncate text-xs text-muted-foreground">{i.supplier}</p>
                <div className="gold-rule my-3" />
                <p className="font-display text-2xl">
                  {i.availableQty} <span className="text-sm text-muted-foreground">{i.unit}</span>
                </p>
                <Progress value={pct} className="mt-3 h-1.5" />
                <dl className="mt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Comprado</dt>
                    <dd>
                      {i.purchasedQty} {i.unit}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Stock mínimo</dt>
                    <dd>{i.minStock}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Costo unitario</dt>
                    <dd>{currency(i.unitCost)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Valor disponible</dt>
                    <dd className="text-gold">{currency(i.availableQty * i.unitCost)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Última compra</dt>
                    <dd>{longDate(i.date)}</dd>
                  </div>
                </dl>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setErrors({});
                      setEditing(i);
                    }}
                  >
                    <Pencil className="size-4" /> Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setMovement({
                        id: uid("mv"),
                        itemId: i.id,
                        date: todayISO(),
                        type: "Salida",
                        quantity: 0,
                        projectId: projects[0]?.id ?? "",
                        note: "",
                      })
                    }
                  >
                    <ArrowUpRight className="size-4" /> Consumo
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => {
                      deleteInventoryItem(i.id);
                      toast.success("Material eliminado");
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        }}
      />

      <div className="mt-8 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2 overflow-hidden">
          <CardHeader>
            <CardTitle className="font-display text-lg">
              Entradas (compras) y salidas (consumo por obra)
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Material</TableHead>
                    <TableHead>Movimiento</TableHead>
                    <TableHead className="text-right">Cantidad</TableHead>
                    <TableHead>Obra</TableHead>
                    <TableHead>Observación</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {movements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap">{longDate(m.date)}</TableCell>
                      <TableCell className="max-w-48 truncate">{itemName(m.itemId)}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            m.type === "Entrada"
                              ? "border-gold/60 text-xs text-gold"
                              : "border-border text-xs text-muted-foreground"
                          }
                        >
                          {m.type}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">{m.quantity}</TableCell>
                      <TableCell className="max-w-48 truncate text-muted-foreground">
                        {projectName(m.projectId)}
                      </TableCell>
                      <TableCell className="max-w-48 truncate text-muted-foreground">
                        {m.note}
                      </TableCell>
                      <TableCell>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Eliminar movimiento"
                          className="text-destructive hover:text-destructive"
                          onClick={() => {
                            deleteMovement(m.id);
                            toast.success("Movimiento eliminado");
                          }}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-display text-lg">Consumo valorado por obra</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {consumptionByProject.length === 0 && (
              <p className="text-sm text-muted-foreground">Aún no hay consumos registrados.</p>
            )}
            {consumptionByProject.map(([pid, value]) => (
              <div
                key={pid}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
              >
                <p className="truncate text-sm">{projectName(pid)}</p>
                <p className="shrink-0 text-sm text-destructive">{currency(value)}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {editing && inventory.some((i) => i.id === editing.id)
                ? "Editar material"
                : "Nuevo material"}
            </DialogTitle>
            <DialogDescription>
              La compra del material es independiente de su consumo en una obra.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Material</Label>
                <Input
                  value={editing.material}
                  placeholder="Resina poliéster cristal"
                  onChange={(e) => setEditing({ ...editing, material: e.target.value })}
                  aria-invalid={!!errors.material}
                />
                {errors.material && <p className="text-xs text-destructive">{errors.material}</p>}
              </div>
              <div className="space-y-2">
                <Label>Unidad de medida</Label>
                <Select
                  value={editing.unit}
                  onValueChange={(v) => setEditing({ ...editing, unit: v as Unit })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNITS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Fecha de compra</Label>
                <Input
                  type="date"
                  value={editing.date}
                  onChange={(e) => setEditing({ ...editing, date: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Cantidad comprada</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.purchasedQty}
                  onChange={(e) => setEditing({ ...editing, purchasedQty: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-2">
                <Label>Cantidad disponible</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.availableQty}
                  onChange={(e) => setEditing({ ...editing, availableQty: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-2">
                <Label>Costo unitario (USD)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.unitCost}
                  onChange={(e) => setEditing({ ...editing, unitCost: Number(e.target.value) })}
                  aria-invalid={!!errors.unitCost}
                />
                {errors.unitCost && <p className="text-xs text-destructive">{errors.unitCost}</p>}
              </div>
              <div className="space-y-2">
                <Label>Stock mínimo</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.minStock}
                  onChange={(e) => setEditing({ ...editing, minStock: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Proveedor</Label>
                <Input
                  value={editing.supplier}
                  onChange={(e) => setEditing({ ...editing, supplier: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={submitItem}>Guardar material</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!movement} onOpenChange={(o) => !o && setMovement(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Movimiento de inventario</DialogTitle>
            <DialogDescription>
              Entrada = compra de material. Salida = consumo imputado a una obra.
            </DialogDescription>
          </DialogHeader>
          {movement && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Material</Label>
                <Select
                  value={movement.itemId}
                  onValueChange={(v) => setMovement({ ...movement, itemId: v })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Seleccione" />
                  </SelectTrigger>
                  <SelectContent>
                    {inventory.map((i) => (
                      <SelectItem key={i.id} value={i.id}>
                        {i.material} ({i.availableQty} {i.unit})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Tipo de movimiento</Label>
                <Select
                  value={movement.type}
                  onValueChange={(v) =>
                    setMovement({
                      ...movement,
                      type: v as MovementType,
                      projectId: v === "Entrada" ? "" : movement.projectId,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Entrada">Entrada (compra)</SelectItem>
                    <SelectItem value="Salida">Salida (consumo)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Fecha</Label>
                <Input
                  type="date"
                  value={movement.date}
                  onChange={(e) => setMovement({ ...movement, date: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Cantidad</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={movement.quantity}
                  onChange={(e) => setMovement({ ...movement, quantity: Number(e.target.value) })}
                />
              </div>
              {movement.type === "Salida" && (
                <div className="space-y-2">
                  <Label>Obra que consume</Label>
                  <Select
                    value={movement.projectId}
                    onValueChange={(v) => setMovement({ ...movement, projectId: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Seleccione la obra" />
                    </SelectTrigger>
                    <SelectContent>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-2 sm:col-span-2">
                <Label>Observación</Label>
                <Input
                  value={movement.note}
                  onChange={(e) => setMovement({ ...movement, note: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setMovement(null)}>
              Cancelar
            </Button>
            <Button onClick={submitMovement}>Registrar movimiento</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
