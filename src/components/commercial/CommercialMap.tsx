import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/commercial/model";
// Leaflet se carga solo en el navegador desde la copia local con licencia incluida.
interface Layer {
  addTo(map: MapInstance): Layer;
  bindPopup(el: HTMLElement): Layer;
  on(event: string, callback: () => void): Layer;
}
interface MapInstance {
  setView(point: number[], zoom: number): MapInstance;
  remove(): void;
  fitBounds(points: number[][], options: object): void;
}
interface Leaflet {
  map(el: HTMLElement): MapInstance;
  tileLayer(url: string, options: object): Layer;
  circleMarker(point: number[], options: object): Layer;
}
declare global {
  interface Window {
    L?: Leaflet;
  }
}
let loading: Promise<Leaflet> | undefined;
function loadMap() {
  if (window.L) return Promise.resolve(window.L);
  return (loading ??= new Promise<Leaflet>((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/vendor/leaflet/leaflet.css";
    document.head.append(css);
    const script = document.createElement("script");
    script.src = "/vendor/leaflet/leaflet.js";
    script.onload = () => (window.L ? resolve(window.L) : reject(new Error("Mapa no disponible")));
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error("Mapa no disponible"));
    };
    document.head.append(script);
  }));
}
export function CommercialMap({
  places,
  onSelect,
}: {
  places: Place[];
  onSelect: (p: Place) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let disposed = false;
    let map: MapInstance | undefined;
    void loadMap()
      .then((L) => {
        if (disposed || !container.current) return;
        map = L.map(container.current).setView([-2.17, -79.92], 12);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        })
          .on("tileerror", () =>
            setError(
              "No se pudo cargar parte del mapa. Puede seguir usando el listado y Google Maps.",
            ),
          )
          .addTo(map);
        const points: number[][] = [];
        for (const p of places) {
          if (p.latitude === null || p.longitude === null) continue;
          const point = [p.latitude, p.longitude];
          points.push(point);
          const card = document.createElement("div");
          const title = document.createElement("strong");
          title.textContent = p.name;
          const details = document.createElement("p");
          details.textContent = `${p.vicariate} · ${p.status}`;
          const button = document.createElement("button");
          button.textContent = "Abrir ficha";
          button.onclick = () => onSelect(p);
          card.append(title, details, button);
          L.circleMarker(point, {
            radius: 9,
            color:
              p.status === "Pendiente"
                ? "#b7791f"
                : p.status === "Visitada"
                  ? "#15803d"
                  : "#2563eb",
            fillOpacity: 0.8,
          })
            .bindPopup(card)
            .addTo(map);
        }
        if (points.length) map.fitBounds(points, { padding: [30, 30], maxZoom: 15 });
      })
      .catch(() => setError("No se pudo cargar el mapa. Consulte el listado o abra Google Maps."));
    return () => {
      disposed = true;
      map?.remove();
    };
  }, [places, onSelect]);
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        ● Amarillo: pendiente · Verde: visitada · Azul: seguimiento. Solo ubicaciones confirmadas.
      </p>
      {error && <p role="alert">{error}</p>}
      <div
        ref={container}
        className="relative z-0 h-[480px] rounded border"
        aria-label="Mapa de iglesias y parroquias de Guayaquil"
      />
    </div>
  );
}
