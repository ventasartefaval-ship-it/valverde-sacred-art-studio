import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Plus, FileText, FolderOpen, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { useStore } from "@/lib/store";
import {
  loadArchive,
  saveDocument,
  createDossier,
  documentUrl,
  archiveDocument,
} from "@/lib/documents/repo";
import {
  isSensitive,
  DOCUMENT_CATEGORIES,
  DOCUMENT_TYPES,
  DETAIL_FIELDS,
  DOCUMENT_ACCEPT,
  blankDocument,
  blankMetadata,
  documentMime,
  matchesDocumentSearch,
  type DocumentDraft,
  type DocumentRecord,
  type Dossier,
} from "@/lib/documents/model";
import { analyzeDocumentText, type DocumentSuggestions } from "@/lib/documents/analyze";
import { extractDocument } from "@/lib/documents/extract";
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Choice({
  label,
  value,
  onChange,
  items,
  empty = "Todos",
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  items: { id: string; name: string }[];
  empty?: string;
  disabled?: boolean;
}) {
  return (
    <Field label={label}>
      <select
        aria-label={label}
        disabled={disabled}
        className="h-10 w-full min-w-0 rounded-md border bg-background px-2"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{empty}</option>
        {items.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
const options = (items: readonly string[]) => items.map((s) => ({ id: s, name: s }));
export function DocumentWorkspace() {
  const store = useStore();
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [dossiers, setDossiers] = useState<Dossier[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({
    category: "",
    client_id: "",
    project_id: "",
    supplier_id: "",
    person_name: "",
    document_type: "",
    dossier_id: "",
    from: "",
    to: "",
  });
  const [draft, setDraft] = useState<DocumentDraft | null>(null);
  const [permissionChoices, setPermissionChoices] = useState({ privacy: false, ai: false });
  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [existing, setExisting] = useState<DocumentRecord | undefined>();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState<DocumentSuggestions | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const permissionChoice = useRef<{ privacy: boolean; ai: boolean }>({ privacy: false, ai: false });
  function choosePermission(patch: Partial<DocumentDraft>) {
    if (patch.privacy !== undefined) permissionChoice.current.privacy = true;
    if (patch.use_in_ai !== undefined) permissionChoice.current.ai = true;
    change(patch);
  }
  function applyAnalysis(next: DocumentDraft) {
    setDraft((prev) => ({
      ...next,
      ...(permissionChoice.current.privacy && prev ? { privacy: prev.privacy } : {}),
      ...(permissionChoice.current.ai && prev ? { use_in_ai: prev.use_in_ai } : {}),
    }));
  }
  const abortRef = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [newDossier, setNewDossier] = useState(false);
  const [dossierTitle, setDossierTitle] = useState("");
  const [dossierCategory, setDossierCategory] = useState<(typeof DOCUMENT_CATEGORIES)[number]>(
    "Contratación pública / Estado",
  );
  const [dossierPerson, setDossierPerson] = useState("");
  const [dossierMetadata, setDossierMetadata] = useState(blankMetadata());
  const [dossierProject, setDossierProject] = useState("");
  const [dossierClient, setDossierClient] = useState("");
  const [dossierSupplier, setDossierSupplier] = useState("");
  async function refresh() {
    setLoading(true);
    try {
      const data = await loadArchive();
      setDocs(data.documents);
      setDossiers(data.dossiers);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (store.authed) void refresh();
    return () => abortRef.current?.abort();
  }, [store.authed]);
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const people = [
    ...new Set(
      [...store.laborEntries.map((l) => l.person), ...docs.map((d) => d.person_name)].filter(
        Boolean,
      ),
    ),
  ];
  const clientNames = store.clients.map((c) => ({ id: c.id, name: c.name }));
  const projectNames = store.projects.map((p) => ({ id: p.id, name: p.name }));
  const supplierNames = store.suppliers.map((s) => ({ id: s.id, name: s.company || s.name }));
  const related = (d: DocumentRecord) =>
    [
      store.clients.find((c) => c.id === d.client_id)?.name,
      store.projects.find((p) => p.id === d.project_id)?.name,
      store.suppliers.find((s) => s.id === d.supplier_id)?.name,
      dossiers.find((x) => x.id === d.dossier_id)?.title,
    ]
      .filter(Boolean)
      .join(" ");
  const shown = docs.filter(
    (d) =>
      matchesDocumentSearch(d, search, related(d)) &&
      Object.entries(filters).every(
        ([key, value]) =>
          !value ||
          (key === "from"
            ? d.document_date >= value
            : key === "to"
              ? !!d.document_date && d.document_date <= value
              : d[key as keyof DocumentRecord] === value),
      ),
  );
  function change(patch: Partial<DocumentDraft>) {
    setDraft((d) => (d ? { ...d, ...patch } : null));
  }
  function start(invoice = false) {
    permissionChoice.current = { privacy: false, ai: false };
    setExisting(undefined);
    setPermissionChoices({ privacy: false, ai: false });
    setFile(null);
    setText("");
    setSuggestions(null);
    setWarnings([]);
    setDraft({
      ...blankDocument(),
      ...(invoice
        ? {
            document_type: "Factura (referencia)" as const,
            category: "Documentos legales y tributarios" as const,
            privacy: "Privado" as const,
            use_in_ai: false,
          }
        : {}),
    });
  }
  async function choose(selected: File) {
    try {
      documentMime(selected);
    } catch (e) {
      toast.error(String(e));
      return;
    }
    setFile(selected);
    applyAnalysis(analyzeDocumentText("", selected.name, store).draft);
    setText("");
    setWarnings([]);
    setSuggestions(null);
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 120000);
    try {
      const extraction = await extractDocument(selected, setProgress, controller.signal);
      if (controller.signal.aborted) return;
      const result = analyzeDocumentText(extraction.text, selected.name, store);
      setText(extraction.text);
      setSuggestions(result);
      applyAnalysis(result.draft);
      setWarnings([...extraction.warnings, ...result.warnings]);
    } catch (e) {
      setText("");
      setSuggestions(null);
      applyAnalysis(analyzeDocumentText("", selected.name, store).draft);
      setWarnings([
        `No se pudo completar la lectura: ${e instanceof Error ? e.message : String(e)}. Puede revisar y completar los campos manualmente.`,
      ]);
    } finally {
      clearTimeout(timer);
      abortRef.current = null;
      setBusy(false);
      setProgress("");
    }
  }
  async function save() {
    if (
      !draft ||
      !draft.title.trim() ||
      (!existing && (!permissionChoices.privacy || !permissionChoices.ai))
    )
      return;
    setBusy(true);
    try {
      await saveDocument(draft, file, existing);
      toast.success("Documento guardado correctamente", {
        description: `Archivado en Documentos → ${draft.category}${draft.dossier_id ? " → " + (dossiers.find((d) => d.id === draft.dossier_id)?.title || "Expediente") : ""}`,
      });
      setDraft(null);
      setFile(null);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function saveDossier() {
    if (!dossierTitle.trim()) return;
    setBusy(true);
    try {
      const d = await createDossier({
        title: dossierTitle.trim(),
        category: dossierCategory,
        person_name: dossierPerson,
        client_id: dossierClient || null,
        project_id: dossierProject || null,
        supplier_id: dossierSupplier || null,
        metadata: dossierMetadata,
        privacy: dossierCategory === "Personal / Trabajadores" ? "Privado" : "Normal",
      });
      await refresh();
      if (draft) change({ dossier_id: d.id });
      setNewDossier(false);
      toast.success("Expediente creado");
    } catch (e) {
      toast.error(String(e));
    } finally {
      setBusy(false);
    }
  }
  function requestDelete(d: DocumentRecord) {
    setDeleteError("");
    setDeleteTarget(d);
  }
  async function removeDocument() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await archiveDocument(deleteTarget);
      setDocs((current) => current.filter((d) => d.id !== deleteTarget.id));
      if (existing?.id === deleteTarget.id) {
        setDraft(null);
        setExisting(undefined);
      }
      setDeleteTarget(null);
      toast.success("Documento eliminado del listado y excluido de IA");
      await refresh();
    } catch {
      setDeleteError(
        "No se pudo eliminar. Puede haber cambiado el documento o la conexión. Actualiza el listado y vuelve a intentarlo.",
      );
    } finally {
      setDeleting(false);
    }
  }
  function selectDossier(id: string) {
    change({ dossier_id: id });
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => start()}>
          <Plus className="size-4" />
          Subir documento
        </Button>
        <Button variant="outline" onClick={() => start(true)}>
          Referencia de factura
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setNewDossier(true);
            setDossierTitle("");
            setDossierMetadata(blankMetadata());
          }}
        >
          <FolderOpen className="size-4" />
          Nuevo expediente
        </Button>
        <Button variant="ghost" disabled={loading} onClick={() => void refresh()}>
          Actualizar
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Seleccione un archivo, revise las sugerencias y confirme para guardarlo. La lectura se
        realiza en este dispositivo. Elige la privacidad y el acceso de IA antes de guardar.
      </p>
      {error && (
        <p role="alert" className="rounded-md border p-3 text-sm">
          {error} Puede probar la lectura y revisión; el guardado necesita la configuración
          pendiente.
        </p>
      )}
      <div className="relative">
        <Search className="absolute left-3 top-3 size-4" />
        <Input
          aria-label="Buscar documentos"
          className="pl-9"
          placeholder="Cotización de Richard, documentos de Tulio, contratos con el Estado…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Choice
          label="Categoría"
          value={filters.category}
          onChange={(v) => setFilters({ ...filters, category: v })}
          items={options(DOCUMENT_CATEGORIES)}
        />
        <Choice
          label="Cliente"
          value={filters.client_id}
          onChange={(v) => setFilters({ ...filters, client_id: v })}
          items={clientNames}
        />
        <Choice
          label="Proyecto"
          value={filters.project_id}
          onChange={(v) => setFilters({ ...filters, project_id: v })}
          items={projectNames}
        />
        <Choice
          label="Persona"
          value={filters.person_name}
          onChange={(v) => setFilters({ ...filters, person_name: v })}
          items={options(people)}
        />
        <Choice
          label="Proveedor"
          value={filters.supplier_id}
          onChange={(v) => setFilters({ ...filters, supplier_id: v })}
          items={supplierNames}
        />
        <Choice
          label="Tipo de documento"
          value={filters.document_type}
          onChange={(v) => setFilters({ ...filters, document_type: v })}
          items={options(DOCUMENT_TYPES)}
        />
        <Field label="Desde">
          <Input
            type="date"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
        </Field>
        <Field label="Hasta">
          <Input
            type="date"
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </Field>
      </div>
      <Choice
        label="Expediente"
        value={filters.dossier_id}
        onChange={(v) => setFilters({ ...filters, dossier_id: v })}
        items={dossiers.map((d) => ({
          id: d.id,
          name: `${d.title} (${docs.filter((x) => x.dossier_id === d.id).length})`,
        }))}
      />
      {filters.dossier_id && (
        <div className="rounded-md border p-3 text-sm">
          <strong>{dossiers.find((d) => d.id === filters.dossier_id)?.title}</strong>
          <p>
            {Object.values(dossiers.find((d) => d.id === filters.dossier_id)?.metadata || {})
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      )}
      <aside
        className="space-y-2 rounded-md border p-3 text-sm"
        aria-label="Estado de la búsqueda documental"
      >
        <p className="font-medium">La indexación automática aún no está configurada</p>
        <p className="text-muted-foreground">
          Esto también se aplica a documentos nuevos: subir un archivo no crea un índice de IA. Con
          acceso IA Sí, puedes buscarlo por título o cliente en Valverde IA y consultar su ficha y
          la lectura puntual del original. No equivale a una búsqueda completa de todo el contenido.
          Con IA No, queda excluido de esas consultas.
        </p>
        <p className="text-muted-foreground">
          Para activar la búsqueda por contenido de toda la biblioteca, falta conectar un servicio
          de indexación. Volver a subir el archivo o cambiar su privacidad no lo activa.
        </p>
        <Link to="/valverde-ia" className="inline-block py-2 underline">
          Abrir Valverde IA
        </Link>
      </aside>
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              {[
                "Documento",
                "Categoría",
                "Fecha",
                "Vinculación",
                "Privacidad",
                "Acceso de IA",
                "Acciones",
              ].map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((d) => (
              <TableRow key={d.id}>
                <TableCell>
                  <strong>{d.title}</strong>
                  <p className="text-xs text-muted-foreground">
                    {d.original_name || "Sin adjunto"} · {d.document_type}
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="mt-2 text-destructive md:hidden"
                    onClick={() => requestDelete(d)}
                  >
                    Eliminar
                  </Button>
                </TableCell>
                <TableCell>{d.category}</TableCell>
                <TableCell>{d.document_date || "Sin fecha"}</TableCell>
                <TableCell>{related(d) || d.person_name || "Sin vincular"}</TableCell>
                <TableCell>{d.privacy}</TableCell>
                <TableCell>
                  {d.use_in_ai ? (
                    <div className="min-w-40 space-y-1 text-sm">
                      <p>IA autorizada</p>
                      <p className="text-xs text-muted-foreground">
                        Índice automático no configurado
                      </p>
                      <Link to="/valverde-ia" className="inline-block py-2 underline">
                        Consultar en Valverde IA
                      </Link>
                    </div>
                  ) : (
                    <span>IA no autorizada · excluido de consultas</span>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setExisting(d);
                        setDraft(d);
                        setFile(null);
                        setText("");
                        setSuggestions(null);
                        setWarnings([]);
                      }}
                    >
                      Editar
                    </Button>
                    {d.path && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          try {
                            const url = await documentUrl(d);
                            const link = document.createElement("a");
                            link.href = url;
                            link.target = "_blank";
                            link.rel = "noopener noreferrer";
                            link.click();
                          } catch (e) {
                            toast.error(String(e));
                          }
                        }}
                      >
                        Descargar
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="hidden text-destructive md:inline-flex"
                      onClick={() => requestDelete(d)}
                    >
                      Eliminar
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!shown.length && (
              <TableRow>
                <TableCell colSpan={7}>
                  {loading
                    ? "Cargando…"
                    : error
                      ? "Archivo aún no disponible."
                      : "No hay documentos con estos filtros."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle className="break-words">
              ¿Eliminar «{deleteTarget?.title}»?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Se retirará del listado y de las consultas de IA. No elimina clientes, proyectos ni
              expedientes relacionados. El archivo se conserva en almacenamiento privado y se
              bloquean nuevas descargas; los enlaces ya emitidos pueden durar hasta cinco minutos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" disabled={deleting} onClick={() => void removeDocument()}>
              {deleting ? "Eliminando…" : "Eliminar del listado"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={!!draft}
        onOpenChange={(v) => {
          if (!v && !busy) {
            setDraft(null);
            setFile(null);
          }
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Asistente Documental Valverde</DialogTitle>
            <DialogDescription>
              Leer → clasificar → vincular → revisar → guardar. Los datos sugeridos no se guardan
              hasta tu confirmación.
            </DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-4">
              <fieldset
                disabled={busy}
                className="grid min-w-0 gap-3 rounded-lg border p-3 sm:grid-cols-2"
              >
                <legend className="px-1 text-sm font-medium">Privacidad y acceso de IA</legend>
                <Choice
                  label="Privacidad del documento"
                  value={existing || permissionChoices.privacy ? draft.privacy : ""}
                  onChange={(v) => {
                    setPermissionChoices((c) => ({ ...c, privacy: !!v }));
                    if (v) change({ privacy: v as DocumentDraft["privacy"] });
                  }}
                  items={options(["Normal", "Privado"])}
                  empty="Elige la privacidad"
                />
                <Choice
                  label="¿Permitir acceso a Valverde IA?"
                  value={existing || permissionChoices.ai ? (draft.use_in_ai ? "Sí" : "No") : ""}
                  onChange={(v) => {
                    setPermissionChoices((c) => ({ ...c, ai: !!v }));
                    if (v) change({ use_in_ai: v === "Sí" });
                  }}
                  items={options(["No", "Sí"])}
                  empty="Elige el acceso de IA"
                />
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Normal y Privado conservan el archivo protegido dentro de tu cuenta. Privado lo
                  identifica como confidencial. Tú decides por separado si Valverde IA puede
                  consultarlo: “Sí” permite usar su contenido y metadatos, incluso si es privado; “No”
                  lo excluye. La indexación automática aún no está configurada. La categoría y el
                  expediente no cambian estas elecciones.
                </p>
              </fieldset>
              {!existing && (
                <>
                  <input
                    ref={fileInput}
                    className="hidden"
                    type="file"
                    accept={DOCUMENT_ACCEPT}
                    onChange={(e) => {
                      const selected = e.target.files?.[0];
                      if (selected) void choose(selected);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() => fileInput.current?.click()}
                  >
                    <FileText className="size-4" />
                    {file ? "Cambiar archivo" : "Seleccionar PDF, Word o imagen"}
                  </Button>
                  <p className="text-sm">
                    {file?.name ||
                      (draft.document_type === "Factura (referencia)"
                        ? "Adjunto opcional para facturas."
                        : "Archivo obligatorio para guardar.")}{" "}
                    · Máximo 20 MB
                  </p>
                </>
              )}
              {busy && (
                <p role="status">
                  {progress || "Guardando…"}{" "}
                  {abortRef.current && (
                    <Button variant="ghost" onClick={() => abortRef.current?.abort()}>
                      Cancelar análisis
                    </Button>
                  )}
                </p>
              )}
              {preview && file?.name.toLowerCase().endsWith(".pdf") && (
                <div className="space-y-2">
                  <object
                    data={preview}
                    type="application/pdf"
                    className="h-64 w-full rounded-md border"
                  >
                    <p>Vista previa disponible al abrir el archivo.</p>
                  </object>
                  <a
                    href={preview}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm underline"
                  >
                    Abrir vista previa del PDF
                  </a>
                </div>
              )}
              {preview && file && !/\.(pdf|png|jpe?g|webp)$/i.test(file.name) && (
                <div className="rounded-md border p-3 text-sm">
                  <FileText className="size-6" />
                  {file.name}
                  <p>
                    Vista previa visual no disponible para este formato. El original se conservará
                    completo.
                  </p>
                </div>
              )}
              {preview && file?.type.startsWith("image/") && (
                <img
                  src={preview}
                  alt="Documento seleccionado"
                  className="max-h-60 max-w-full object-contain"
                />
              )}
              <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
                <Field label="Título">
                  <Input value={draft.title} onChange={(e) => change({ title: e.target.value })} />
                </Field>
                <Choice
                  label="Tipo de documento"
                  value={draft.document_type}
                  onChange={(v) =>
                    change({
                      document_type: (v || "Sin clasificar") as DocumentDraft["document_type"],
                    })
                  }
                  items={options(DOCUMENT_TYPES)}
                  empty="Seleccione"
                />
                <Field label="Fecha del documento">
                  <Input
                    type="date"
                    value={draft.document_date}
                    onChange={(e) => change({ document_date: e.target.value })}
                  />
                </Field>
                <Choice
                  label="Cliente relacionado"
                  value={draft.client_id}
                  onChange={(v) => change({ client_id: v })}
                  items={clientNames}
                  empty="Sin vincular"
                />
              </fieldset>
              <fieldset disabled={busy} className="rounded-md border p-3 grid gap-3 sm:grid-cols-2">
                <legend className="px-1 text-sm font-medium">Privacidad y acceso de IA</legend>
                <Choice
                  label="Privacidad del documento"
                  value={draft.privacy}
                  onChange={(v) =>
                    choosePermission({ privacy: (v || draft.privacy) as DocumentDraft["privacy"] })
                  }
                  items={options(["Normal", "Privado"])}
                  empty="Selecciona privacidad"
                />
                <Choice
                  label="Permitir consulta en Valverde IA"
                  value={draft.use_in_ai ? "Sí" : "No"}
                  onChange={(v) => choosePermission({ use_in_ai: v === "Sí" })}
                  items={options(["Sí", "No"])}
                  empty="Selecciona acceso"
                />
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Son decisiones independientes. Todos los archivos siguen protegidos en tu cuenta.
                  “Sí” permite a tu asistente consultar este documento; “No” lo excluye. No se
                  comparte públicamente ni se incorpora automáticamente al Cerebro Valverde.
                </p>
                {isSensitive(draft) && (
                  <p className="text-xs sm:col-span-2">
                    Se detectó contenido sensible. Recomendamos Privado y No; puedes cambiar ambas
                    opciones.
                  </p>
                )}
              </fieldset>
              <details>
                <summary className="cursor-pointer text-sm font-medium">
                  Información adicional
                </summary>
                {warnings.map((w, i) => (
                  <p key={i} className="text-sm text-muted-foreground">
                    {w}
                  </p>
                ))}
                {suggestions && (
                  <div className="rounded-md border p-3">
                    <p className="text-sm font-medium">Vínculos sugeridos · opcionales</p>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {suggestions.clientIds.map((id) => (
                        <Button
                          key={id}
                          size="sm"
                          variant="outline"
                          onClick={() => change({ client_id: id })}
                        >
                          Cliente: {store.clients.find((c) => c.id === id)?.name}
                        </Button>
                      ))}
                      {suggestions.projectIds.map((id) => (
                        <Button
                          key={id}
                          size="sm"
                          variant="outline"
                          onClick={() => change({ project_id: id })}
                        >
                          Proyecto: {store.projects.find((p) => p.id === id)?.name}
                        </Button>
                      ))}
                      {suggestions.supplierIds.map((id) => (
                        <Button
                          key={id}
                          size="sm"
                          variant="outline"
                          onClick={() => change({ supplier_id: id })}
                        >
                          Proveedor: {store.suppliers.find((s) => s.id === id)?.name}
                        </Button>
                      ))}
                      {suggestions.people.map((name) => (
                        <Button
                          key={name}
                          size="sm"
                          variant="outline"
                          onClick={() => change({ person_name: name })}
                        >
                          Persona: {name}
                        </Button>
                      ))}
                    </div>
                    <p className="text-xs mt-2">
                      No se crean clientes, proyectos ni personas nuevos.
                    </p>
                  </div>
                )}
                <fieldset disabled={busy} className="grid gap-3 mt-3 sm:grid-cols-2">
                  <Choice
                    label="Carpeta / categoría"
                    value={draft.category}
                    onChange={(v) =>
                      change({ category: (v || "Otros") as DocumentDraft["category"] })
                    }
                    items={options(DOCUMENT_CATEGORIES)}
                    empty="Seleccione"
                  />
                  <Field label="Valor (USD, opcional)">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={draft.amount ?? ""}
                      onChange={(e) =>
                        change({ amount: e.target.value === "" ? null : Number(e.target.value) })
                      }
                    />
                  </Field>
                  <Choice
                    label="Proyecto relacionado"
                    value={draft.project_id}
                    onChange={(v) => change({ project_id: v })}
                    items={projectNames}
                    empty="Sin vincular"
                  />
                  <Choice
                    label="Proveedor relacionado"
                    value={draft.supplier_id}
                    onChange={(v) => change({ supplier_id: v })}
                    items={supplierNames}
                    empty="Sin vincular"
                  />
                  <Field label="Persona relacionada">
                    <Input
                      list="document-people"
                      value={draft.person_name}
                      onChange={(e) => change({ person_name: e.target.value })}
                    />
                    <datalist id="document-people">
                      {people.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  </Field>
                  <Choice
                    label="Expediente"
                    value={draft.dossier_id}
                    onChange={selectDossier}
                    items={dossiers.map((d) => ({ id: d.id, name: d.title }))}
                    empty="Sin expediente"
                  />
                  <Button type="button" variant="outline" onClick={() => setNewDossier(true)}>
                    Crear expediente
                  </Button>

                  {Object.entries(DETAIL_FIELDS).map(([key, label]) => (
                    <Field key={key} label={label}>
                      <Textarea
                        disabled={busy}
                        rows={2}
                        value={draft.metadata[key as keyof typeof DETAIL_FIELDS]}
                        onChange={(e) =>
                          change({ metadata: { ...draft.metadata, [key]: e.target.value } })
                        }
                      />
                    </Field>
                  ))}
                </fieldset>
                {text && (
                  <details>
                    <summary className="cursor-pointer text-sm">Revisar texto leído</summary>
                    <p className="text-xs text-muted-foreground">
                      Lectura auxiliar: puede contener errores, especialmente en firmas. No se
                      incorpora al Cerebro Valverde. Se conserva el archivo original.
                    </p>
                    <Textarea readOnly rows={8} value={text} />
                  </details>
                )}
                <p className="text-xs text-muted-foreground">
                  La lectura auxiliar no valida conocimientos ni envía el archivo a un servicio
                  externo.
                </p>
              </details>
            </div>
          )}
          <DialogFooter>
            {existing && (
              <Button
                variant="destructive"
                disabled={busy || deleting}
                onClick={() => requestDelete(existing)}
              >
                Eliminar
              </Button>
            )}
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setFile(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              disabled={
                busy ||
                !draft?.title.trim() ||
                (!existing && (!permissionChoices.privacy || !permissionChoices.ai)) ||
                (!existing && !file && draft?.document_type !== "Factura (referencia)")
              }
              onClick={() => void save()}
            >
              Guardar documento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={newDossier}
        onOpenChange={(v) => {
          if (!busy) setNewDossier(v);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Nuevo expediente</DialogTitle>
            <DialogDescription>
              Agrupa contratos, actas y otros documentos del mismo asunto o persona.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre del expediente">
              <Input value={dossierTitle} onChange={(e) => setDossierTitle(e.target.value)} />
            </Field>
            <Choice
              label="Categoría del expediente"
              value={dossierCategory}
              onChange={(v) => setDossierCategory(v as typeof dossierCategory)}
              items={options(DOCUMENT_CATEGORIES)}
            />
            <Choice
              label="Persona del expediente"
              value={dossierPerson}
              onChange={setDossierPerson}
              items={options(people)}
              empty="Sin persona"
            />
            <Choice
              label="Proyecto del expediente"
              value={dossierProject}
              onChange={setDossierProject}
              items={projectNames}
              empty="Sin proyecto"
            />
            <Choice
              label="Cliente del expediente"
              value={dossierClient}
              onChange={setDossierClient}
              items={clientNames}
              empty="Sin cliente"
            />
            <Choice
              label="Proveedor del expediente"
              value={dossierSupplier}
              onChange={setDossierSupplier}
              items={supplierNames}
              empty="Sin proveedor"
            />
            {(
              [
                "institution",
                "process_code",
                "contract_number",
                "contract_date",
                "contract_amount",
                "description",
                "delivery_term",
                "status",
                "responsible",
              ] as const
            ).map((key) => (
              <Field key={key} label={DETAIL_FIELDS[key]}>
                <Input
                  value={dossierMetadata[key]}
                  onChange={(e) =>
                    setDossierMetadata({ ...dossierMetadata, [key]: e.target.value })
                  }
                />
              </Field>
            ))}
          </div>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setNewDossier(false)}>
              Cancelar
            </Button>
            <Button
              disabled={busy || !dossierTitle.trim() || !!error || loading}
              onClick={() => void saveDossier()}
            >
              Guardar expediente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
