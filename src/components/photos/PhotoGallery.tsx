import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { PHOTO_ACCEPT, PHOTO_CATEGORIES, type Photo, type PhotoEntity } from "@/lib/photos/model";
import { loadPhotos, uploadPhoto, editPhoto, primaryPhoto, removePhoto } from "@/lib/photos/repo";
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export function PhotoGallery({
  kind,
  entityId,
  title,
  saved = true,
  initialCategory = "Referencia del cliente",
  selectedPhotoId,
}: {
  kind: PhotoEntity;
  entityId: string;
  title: string;
  saved?: boolean;
  initialCategory?: string;
  selectedPhotoId?: string | undefined;
}) {
  const [photos, setPhotos] = useState<Photo[]>([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState("");
  const [selected, setSelected] = useState<Photo | null>(null),
    [deleting, setDeleting] = useState<Photo | null>(null),
    [category, setCategory] = useState(initialCategory);
  const openedPhoto = useRef("");
  useEffect(() => {
    if (!selectedPhotoId || openedPhoto.current === selectedPhotoId) return;
    const photo = photos.find((p) => p.id === selectedPhotoId);
    if (photo) { setSelected(photo); openedPhoto.current = selectedPhotoId; }
  }, [photos, selectedPhotoId]);
  const gallery = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null),
    active = useRef(true),
    request = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++request.current;
    if (!saved) return;
    setLoading(true);
    setError("");
    try {
      const items = await loadPhotos(kind, entityId);
      if (active.current && version === request.current) setPhotos(items);
    } catch (e) {
      if (active.current && version === request.current) setError((e as Error).message);
    } finally {
      if (active.current && version === request.current) setLoading(false);
    }
  }, [kind, entityId, saved]);
  useEffect(() => {
    active.current = true;
    setPhotos([]);
    setSelected(null);
    void refresh();
    const update = () => void refresh();
    window.addEventListener("work-photos-changed", update);
    window.addEventListener("focus", update);
    const timer = window.setInterval(update, 50 * 60 * 1000);
    return () => {
      active.current = false;
      request.current++;
      window.removeEventListener("work-photos-changed", update);
      window.removeEventListener("focus", update);
      clearInterval(timer);
    };
  }, [refresh]);
  const changed = () => window.dispatchEvent(new Event("work-photos-changed"));
  async function upload(files: File[]) {
    if (busy || !files.length) return;
    setBusy(true);
    const failures: string[] = [];
    let success = 0;
    for (let i = 0; i < files.length; i++) {
      if (active.current) setProgress(`Subiendo ${i + 1} de ${files.length}…`);
      try {
        await uploadPhoto(kind, entityId, files[i]!, category, today());
        success++;
      } catch (e) {
        failures.push(`${files[i]!.name}: ${(e as Error).message}`);
      }
    }
    if (active.current) {
      setBusy(false);
      setProgress("");
      setError(failures.join("\n"));
    }
    if (success) {
      toast.success(`${success} fotografía(s) guardada(s)`);
      try {
        const items = await loadPhotos(kind, entityId);
        if (active.current) setPhotos(items);
      } catch {
        if (active.current) setError("Fotos guardadas. Pulse Actualizar para verlas.");
      }
    }
  }
  async function action(run: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await run();
      setSelected(null);
      setDeleting(null);
      changed();
      toast.success("Fotografías actualizadas");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="my-4 space-y-3 rounded border bg-background p-3 sm:p-4" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{title}</h3>
        {saved && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={loading || busy}
            onClick={() => void refresh()}
          >
            Actualizar fotos
          </Button>
        )}
      </div>
      {!saved ? (
        <p className="text-sm text-muted-foreground">
          Guarde primero esta ficha. Luego podrá agregar fotografías.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={busy} onClick={() => gallery.current?.click()}>
              <ImagePlus className="size-4" /> Agregar fotos
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => camera.current?.click()}
            >
              <Camera className="size-4" /> Tomar foto
            </Button>
            <label className="grid gap-1 text-xs">
              Categoría para nuevas fotos
              <select
                className="h-10 max-w-full rounded border bg-background px-2 text-sm"
                value={category}
                disabled={busy}
                onChange={(e) => setCategory(e.target.value)}
              >
                {PHOTO_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          <input
            ref={gallery}
            type="file"
            className="hidden"
            aria-label="Elegir fotos de galería o computadora"
            accept={PHOTO_ACCEPT}
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = "";
              void upload(files);
            }}
          />
          <input
            ref={camera}
            type="file"
            className="hidden"
            aria-label="Tomar fotografía con cámara"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = "";
              void upload(files);
            }}
          />
          <p className="text-xs text-muted-foreground">
            Solo fotografías, hasta 20 MB por foto. Se optimizan antes de guardarse. HEIC/HEIF
            requiere que el dispositivo pueda abrirlo; si no, use JPEG. Sin PDF ni documentos.
          </p>
          {progress && (
            <p role="status" aria-live="polite">
              {progress}
            </p>
          )}
          {error && (
            <p role="alert" className="whitespace-pre-wrap text-sm text-destructive">
              {error}
            </p>
          )}
          {loading && (
            <p role="status" className="text-sm">
              Cargando fotografías…
            </p>
          )}
          {!loading && !error && !photos.length && (
            <p className="text-sm text-muted-foreground">Aún no hay fotografías.</p>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {photos.map((photo) => (
              <div key={photo.id} className="min-w-0 rounded border p-2">
                <button
                  type="button"
                  className="block w-full"
                  onClick={() => setSelected(photo)}
                  aria-label={`Ampliar ${photo.original_name}`}
                >
                  {photo.url ? (
                    <img
                      src={photo.url}
                      alt={photo.description || photo.original_name}
                      loading="lazy"
                      className="h-32 w-full rounded object-cover"
                    />
                  ) : (
                    <span className="block p-4 text-sm">Foto no disponible. Actualice.</span>
                  )}
                </button>
                <p className="mt-2 break-words text-xs">
                  {photo.is_primary && (
                    <strong className="block text-gold">★ Imagen principal</strong>
                  )}
                  {photo.category} · {photo.photo_date}
                </p>
                {photo.description && (
                  <p className="line-clamp-2 break-words text-xs text-muted-foreground">
                    {photo.description}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy || photo.is_primary}
                    onClick={() => void action(() => primaryPhoto(photo))}
                  >
                    <Star className="size-3" /> Principal
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    aria-label={`Eliminar foto ${photo.original_name}`}
                    onClick={() => setDeleting(photo)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open && !busy) setSelected(null);
        }}
      >
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
          <DialogTitle>Fotografía</DialogTitle>
          <DialogDescription>
            Amplíe la foto y edite su categoría, fecha o descripción.
          </DialogDescription>
          {selected && (
            <>
              <img
                src={selected.url}
                alt={selected.description || selected.original_name}
                className="max-h-[50dvh] w-full object-contain"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm">
                  Categoría
                  <select
                    className="h-10 rounded border bg-background px-2"
                    value={selected.category}
                    onChange={(e) => setSelected({ ...selected, category: e.target.value })}
                  >
                    {PHOTO_CATEGORIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  Fecha
                  <Input
                    type="date"
                    value={selected.photo_date}
                    onChange={(e) => setSelected({ ...selected, photo_date: e.target.value })}
                  />
                </label>
              </div>
              <label className="grid gap-1 text-sm">
                Descripción (opcional)
                <textarea
                  className="min-h-20 rounded border bg-background p-2"
                  value={selected.description}
                  onChange={(e) => setSelected({ ...selected, description: e.target.value })}
                />
              </label>
              <Button
                type="button"
                disabled={busy || !selected.photo_date}
                onClick={() =>
                  void action(() =>
                    editPhoto(selected, {
                      category: selected.category,
                      photo_date: selected.photo_date,
                      description: selected.description,
                    }),
                  )
                }
              >
                Guardar descripción y fecha
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !busy) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>¿Eliminar esta fotografía?</AlertDialogTitle>
          <AlertDialogDescription>
            Se quitará de esta galería. Si también está vinculada a otro proyecto o cotización, allí
            se conservará. Esta acción no puede deshacerse desde la galería.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                if (deleting) void action(() => removePhoto(deleting));
              }}
            >
              {busy ? "Eliminando…" : "Eliminar fotografía"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
