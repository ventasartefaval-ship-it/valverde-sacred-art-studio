import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Download, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { NOTE_FILE_ACCEPT, type NoteAttachment } from "@/lib/notes-attachments-model";
import {
  loadNoteAttachments,
  noteAttachmentUrl,
  uploadNoteAttachment,
} from "@/lib/notes-attachments";

export function NoteAttachments({
  noteId,
  readOnly = false,
}: {
  noteId: string;
  readOnly?: boolean;
}) {
  const [items, setItems] = useState<NoteAttachment[]>([]);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<NoteAttachment | null>(null);
  const picker = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null);
  const active = useRef(true),
    version = useRef(0),
    inFlight = useRef(false);
  const reload = useCallback(async () => {
    const request = ++version.current;
    setLoading(true);
    setError("");
    try {
      const files = await loadNoteAttachments(noteId);
      if (active.current && version.current === request) setItems(files);
    } catch (e) {
      if (active.current && version.current === request) setError((e as Error).message);
    } finally {
      if (active.current && version.current === request) setLoading(false);
    }
  }, [noteId]);
  useEffect(() => {
    active.current = true;
    setItems([]);
    void reload();
    return () => {
      active.current = false;
      version.current++;
    };
  }, [reload]);
  async function upload(files: File[]) {
    if (readOnly || inFlight.current || !files.length) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    const failures: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file) continue;
      if (active.current) setProgress(`Adjuntando ${i + 1} de ${files.length}…`);
      try {
        await uploadNoteAttachment(noteId, file);
      } catch (e) {
        failures.push(`${file.name}: ${(e as Error).message}`);
      }
    }
    if (active.current) {
      await reload();
      if (failures.length) setError(failures.join("\n"));
      setBusy(false);
      setProgress("");
    }
    inFlight.current = false;
  }
  async function download(file: NoteAttachment) {
    try {
      const href = await noteAttachmentUrl(file);
      const a = document.createElement("a");
      a.href = href;
      a.rel = "noopener noreferrer";
      a.target = "_blank";
      a.click();
    } catch (e) {
      if (active.current) setError((e as Error).message);
    }
  }
  return (
    <section
      className="space-y-3 rounded-lg border bg-background p-3 sm:p-4"
      aria-label="Fotos y archivos de la nota"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">Fotos y archivos</h3>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={loading || busy}
          onClick={() => void reload()}
        >
          Actualizar adjuntos
        </Button>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => picker.current?.click()}>
            <Paperclip size={16} /> Adjuntar fotos o archivos
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => camera.current?.click()}
          >
            <Camera size={16} /> Tomar foto
          </Button>
          <input
            ref={picker}
            type="file"
            className="hidden"
            aria-label="Seleccionar fotos o archivos para la nota"
            accept={NOTE_FILE_ACCEPT}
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
            aria-label="Tomar foto para la nota"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = "";
              void upload(files);
            }}
          />
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Adjuntos privados: fotos, PDF, Word, Excel, TXT y CSV. Hasta 20 MB por archivo. Se conservan
        al enviar la nota a la papelera.
      </p>
      {loading && (
        <p className="text-sm" role="status">
          Cargando adjuntos…
        </p>
      )}
      {progress && (
        <p className="text-sm" role="status">
          {progress}
        </p>
      )}
      {error && (
        <p className="whitespace-pre-wrap break-words text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {!loading && !error && !items.length && (
        <p className="text-sm text-muted-foreground">Esta nota aún no tiene adjuntos.</p>
      )}
      <ul className="space-y-3">
        {items.map((file) => (
          <li
            key={file.id}
            className="flex min-w-0 flex-wrap items-center gap-3 rounded border p-3"
          >
            {file.url && (
              <Button
                type="button"
                variant="ghost"
                className="h-auto p-0"
                aria-label={`Ampliar ${file.original_name}`}
                onClick={() => setPhoto(file)}
              >
                <img
                  className="h-20 w-20 rounded object-cover"
                  src={file.url}
                  alt={file.original_name}
                  loading="lazy"
                />
              </Button>
            )}
            <div className="min-w-0 flex-1 basis-36">
              <p className="break-all text-sm font-medium">{file.original_name}</p>
              <p className="text-xs text-muted-foreground">
                {(file.size_bytes / 1024 / 1024).toFixed(2)} MB
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={`Descargar ${file.original_name}`}
              onClick={() => void download(file)}
            >
              <Download size={16} /> Descargar
            </Button>
          </li>
        ))}
      </ul>
      <Dialog
        open={!!photo}
        onOpenChange={(open) => {
          if (!open) setPhoto(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-auto">
          <DialogTitle className="break-all">{photo?.original_name}</DialogTitle>
          {photo?.url && (
            <img
              className="max-h-[70dvh] w-full object-contain"
              src={photo.url}
              alt={photo.original_name}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
