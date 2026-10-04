import { lazy, Suspense, useState } from "react";
import { Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
const Chat = lazy(() => import("./ValverdeChat").then((m) => ({ default: m.ValverdeChat })));
export function AssistantDock() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="fixed inset-x-3 bottom-[4.5rem] z-30 lg:left-auto lg:right-6 lg:bottom-6">
        <Button className="min-h-12 w-full shadow-lg lg:w-auto" onClick={() => setOpen(true)}>
          <Mic className="size-5" />
          Hablar con Valverde IA · ¿Qué necesitas?
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Valverde IA</DialogTitle>
            <DialogDescription>Pregunta sin salir de esta pantalla.</DialogDescription>
          </DialogHeader>
          <Suspense fallback={<p>Cargando asistente…</p>}>
            <Chat />
          </Suspense>
        </DialogContent>
      </Dialog>
    </>
  );
}
