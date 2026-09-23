import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import cristo from "@/assets/obra-cristo.jpg";

type Mode = "signin" | "signup";

export function LoginScreen() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = "Ingrese un correo válido.";
    if (password.length < 8) next.password = "La clave debe tener al menos 8 caracteres.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (data.session) {
          toast.success("Cuenta creada", { description: "Sesión iniciada en Valverde Sacrum." });
        } else {
          toast.success("Cuenta creada", {
            description: "Revise su correo y confirme el acceso para entrar al taller.",
          });
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Bienvenido al taller", {
          description: "Sesión iniciada en Valverde Sacrum.",
        });
      }
    } catch (err) {
      toast.error("No se pudo acceder", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden lg:block">
        <img
          src={cristo}
          alt="Obra de arte sacro contemporáneo del taller Valverde Sacrum"
          width={1024}
          height={768}
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-foreground/25" />
        <div className="absolute bottom-12 left-12 right-12 text-primary-foreground">
          <p className="tracking-brand text-xs text-gold">Taller de arte sacro</p>
          <p className="font-display mt-3 text-3xl leading-snug">
            «La belleza es el esplendor de la verdad hecho materia.»
          </p>
        </div>
      </div>

      <div className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <div className="text-center">
            <p className="tracking-brand text-[0.65rem] text-muted-foreground">Valverde</p>
            <h1 className="font-display mt-1 text-4xl">Sacrum Manager</h1>
            <div className="gold-rule mx-auto mt-5 w-24" />
            <p className="mt-5 text-sm text-muted-foreground">
              {mode === "signin"
                ? "Acceso privado al taller. Gestión de obras, clientes y finanzas."
                : "Cree la cuenta del propietario del taller con su propio correo y clave."}
            </p>
          </div>

          <form onSubmit={submit} className="mt-10 space-y-5" noValidate>
            <div className="space-y-2">
              <Label htmlFor="email">Correo</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={!!errors.email}
              />
              {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Clave</Label>
              <Input
                id="password"
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={!!errors.password}
              />
              {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy
                ? "Un momento…"
                : mode === "signin"
                  ? "Ingresar al taller"
                  : "Crear cuenta del taller"}
            </Button>
            <button
              type="button"
              className="w-full text-center text-xs text-muted-foreground underline-offset-4 hover:underline"
              onClick={() => {
                setErrors({});
                setMode(mode === "signin" ? "signup" : "signin");
              }}
            >
              {mode === "signin"
                ? "¿Primera vez? Crear la cuenta del propietario"
                : "Ya tengo cuenta, quiero ingresar"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
