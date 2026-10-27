import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
// Browser speech recognition is optional; typed input always remains available.
export function VoiceInput({
  onText,
  disabled = false,
  label = "Hablar con Valverde IA",
}: {
  onText: (text: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  const recognition = useRef<any>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => recognition.current?.abort(), []);
  function toggle() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Constructor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Constructor) {
      setError(
        "Este navegador no ofrece dictado. Usa el micrófono del teclado de tu celular o escribe aquí.",
      );
      return;
    }
    const r = new Constructor();
    recognition.current = r;
    r.lang = "es-EC";
    r.continuous = false;
    r.interimResults = false;
    r.onresult = (event: any) => {
      const transcript = Array.from(event.results as any)
        .map((v: any) => v[0].transcript)
        .join(" ");
      onText(transcript);
    };
    r.onend = () => setListening(false);
    r.onerror = (event: any) => {
      setListening(false);
      setError(
        event.error === "not-allowed"
          ? "Permite el micrófono en el navegador o usa el teclado."
          : "No pude escuchar con claridad. Puedes volver a intentarlo o escribir.",
      );
    };
    setError("");
    try {
      r.start();
      setListening(true);
    } catch {
      setListening(false);
      setError("No se pudo iniciar el micrófono. Usa el dictado del teclado.");
    }
  }
  return (
    <div>
      <Button
        type="button"
        size="lg"
        disabled={disabled}
        aria-label={listening ? "Detener dictado" : label}
        aria-pressed={listening}
        onClick={toggle}
      >
        {listening ? <Square /> : <Mic />}
        {listening ? "Escuchando…" : "Hablar"}
      </Button>
      {error && (
        <p role="status" className="text-xs mt-2">
          {error}
        </p>
      )}
    </div>
  );
}
