import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";

type Phase = "idle" | "starting" | "listening" | "stopping";
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionConstructor = new () => Recognition;
type Callbacks = {
  phase: (phase: Phase) => void;
  preview: (text: string) => void;
  text: (text: string) => void;
  error: (message: string) => void;
};
let microphoneOwner: object | null = null;
const errorMessage = (code: string) =>
  (
    ({
      "not-allowed": "El navegador bloqueó el micrófono. Permítelo para esta página y vuelve a pulsar Hablar.",
      "service-not-allowed": "El dictado no está disponible en este navegador. Usa el micrófono del teclado o escribe.",
      "audio-capture": "No se pudo acceder al micrófono. Revisa si otra llamada o aplicación lo está usando.",
      network: "Se interrumpió la conexión del dictado. Conservé el texto recibido; puedes volver a intentarlo.",
      "no-speech": "No se detectó voz. Acércate al micrófono y vuelve a pulsar Hablar.",
      "language-not-supported": "Este navegador no admite el dictado en español. Usa el micrófono del teclado.",
    }) as Record<string, string>
  )[code] || "Se interrumpió el dictado. Conservé el texto recibido; puedes volver a intentarlo.";

/** One user-initiated session; no automatic restarts, submission or saves.
 * Results are cumulative in the Web Speech API, so keep the latest full result
 * and commit once, rather than appending each interim/final event. */
export function createDictationController(
  Constructor: RecognitionConstructor,
  callbacks: Callbacks,
  timers: {
    set: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
    clear: (id: ReturnType<typeof setTimeout>) => void;
  } = {
    set: (callback, delay) => setTimeout(callback, delay),
    clear: (id) => clearTimeout(id),
  },
) {
  const owner = {};
  let disposed = false;
  let active: {
    recognition: Recognition;
    text: string;
    stopped: boolean;
    startTimer?: ReturnType<typeof setTimeout>;
    stopTimer?: ReturnType<typeof setTimeout>;
  } | null = null;
  function finish(session: NonNullable<typeof active>, commit: boolean, message = "") {
    if (active !== session) return;
    active = null;
    if (session.startTimer !== undefined) timers.clear(session.startTimer);
    if (session.stopTimer !== undefined) timers.clear(session.stopTimer);
    const r = session.recognition;
    r.onstart = r.onresult = r.onend = r.onerror = null;
    try {
      r.abort();
    } catch {
      /* already ended */
    }
    if (microphoneOwner === owner) microphoneOwner = null;
    if (disposed) return;
    if (commit && session.text.trim()) callbacks.text(session.text.trim());
    callbacks.preview("");
    callbacks.phase("idle");
    if (message) callbacks.error(message);
  }
  return {
    start() {
      if (disposed || active) return;
      if (microphoneOwner && microphoneOwner !== owner) {
        callbacks.error("Ya hay un dictado abierto en esta página. Detén el otro micrófono antes de continuar.");
        return;
      }
      let r: Recognition;
      try {
        r = new Constructor();
      } catch {
        callbacks.error("No se pudo iniciar el micrófono. Usa el dictado del teclado o vuelve a intentarlo.");
        return;
      }
      const session: NonNullable<typeof active> = { recognition: r, text: "", stopped: false };
      active = session;
      microphoneOwner = owner;
      r.lang = "es-EC";
      r.continuous = true;
      r.interimResults = true;
      r.maxAlternatives = 1;
      r.onstart = () => {
        if (active !== session || session.stopped) return;
        if (session.startTimer !== undefined) timers.clear(session.startTimer);
        callbacks.phase("listening");
      };
      r.onresult = (event) => {
        if (active !== session) return;
        session.text = Array.from(event.results)
          .map((result) => result[0]?.transcript ?? "")
          .join(" ")
          .trim();
        callbacks.preview(session.text);
      };
      r.onend = () => finish(session, true, !session.stopped && !session.text.trim() ? errorMessage("no-speech") : "");
      r.onerror = (event) =>
        finish(session, true, session.stopped && event.error === "aborted" ? "" : errorMessage(event.error));
      callbacks.error("");
      callbacks.preview("");
      callbacks.phase("starting");
      session.startTimer = timers.set(
        () =>
          finish(
            session,
            true,
            "El micrófono no llegó a activarse. Revisa el permiso o si otra llamada lo está usando y vuelve a pulsar Hablar.",
          ),
        12_000,
      );
      try {
        r.start();
      } catch {
        finish(session, true, "No se pudo iniciar el micrófono. Revisa si está ocupado y vuelve a pulsar Hablar.");
      }
    },
    stop() {
      const session = active;
      if (!session || session.stopped) return;
      session.stopped = true;
      if (session.startTimer !== undefined) timers.clear(session.startTimer);
      callbacks.phase("stopping");
      session.stopTimer = timers.set(() => finish(session, true), 1_500);
      try {
        session.recognition.stop();
      } catch {
        finish(session, true);
      }
    },
    dispose() {
      disposed = true;
      if (active) finish(active, false);
    },
  };
}

export function VoiceInput({
  onText,
  onListeningChange,
  disabled = false,
  label = "Hablar con Valverde IA",
}: {
  onText: (text: string) => void;
  onListeningChange?: (listening: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  const latest = useRef({ onText, onListeningChange });
  latest.current = { onText, onListeningChange };
  const controller = useRef<ReturnType<typeof createDictationController> | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      controller.current?.dispose();
      controller.current = null;
      latest.current.onListeningChange?.(false);
    },
    [],
  );
  function toggle() {
    if (phase !== "idle") {
      controller.current?.stop();
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: RecognitionConstructor;
      webkitSpeechRecognition?: RecognitionConstructor;
    };
    const Constructor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Constructor) {
      setError("Este navegador no ofrece dictado. Usa el micrófono del teclado de tu celular o escribe aquí.");
      return;
    }
    if (!controller.current)
      controller.current = createDictationController(Constructor, {
        phase: (next) => {
          setPhase(next);
          latest.current.onListeningChange?.(next !== "idle");
        },
        preview: setPreview,
        error: setError,
        text: (text) => latest.current.onText(text),
      });
    controller.current.start();
  }
  const active = phase !== "idle";
  return (
    <div className="space-y-2">
      <Button
        type="button"
        size="lg"
        disabled={disabled || phase === "stopping"}
        aria-label={active ? "Detener dictado" : label}
        aria-pressed={active}
        onClick={toggle}
      >
        {active ? <Square /> : <Mic />}
        {phase === "starting"
          ? "Activando micrófono…"
          : phase === "stopping"
            ? "Terminando…"
            : active
              ? "Detener dictado"
              : "Hablar"}
      </Button>
      {active && (
        <p role="status" className="text-xs text-muted-foreground">
          {phase === "listening"
            ? "Te escucho. Pulsa Detener cuando termines."
            : phase === "starting"
              ? "Esperando el micrófono…"
              : "Conservando el texto…"}
        </p>
      )}
      {preview && (
        <p
          aria-label="Vista previa del dictado"
          className="whitespace-pre-wrap break-words rounded-lg border p-3 text-sm"
        >
          {preview}
        </p>
      )}
      {error && (
        <p role="status" className="text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
