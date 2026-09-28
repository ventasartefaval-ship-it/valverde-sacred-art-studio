import { Input } from "@/components/ui/input";
import { SALES_ORIGINS, type SalesAttribution, type SalesOrigin } from "@/lib/sales-origin";
export function SalesOriginFields({
  value,
  onChange,
}: {
  value: SalesAttribution;
  onChange: (value: SalesAttribution) => void;
}) {
  return (
    <div className="col-span-full grid gap-3 rounded border p-3 sm:grid-cols-2">
      <label className="grid gap-2 text-sm">
        Origen de la venta
        <select
          className="h-10 w-full rounded border bg-background px-3"
          value={value.salesOrigin || "Sin especificar"}
          onChange={(e) => onChange({ ...value, salesOrigin: e.target.value as SalesOrigin })}
        >
          {SALES_ORIGINS.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-2 text-sm">
        Detalle del origen (opcional)
        <Input
          placeholder="Campaña, visita o nombre de quien refirió"
          value={value.salesOriginDetail || ""}
          onChange={(e) => onChange({ ...value, salesOriginDetail: e.target.value })}
        />
      </label>
    </div>
  );
}
