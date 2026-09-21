import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStore } from "@/lib/store";
import cristo from "@/assets/obra-cristo.jpg";

export function LoginScreen() {
  const { login } = useStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = "Ingrese un correo válido.";
    if (password.length < 4) next.password = "La clave debe tener al menos 4 caracteres.";
    setErrors(next);
    if (Object.keys(next).length) return;
    login(email);
    toast.success("Bienvenido al taller", { description: "Sesión iniciada en Valverde Sacrum." });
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
              Acceso privado al taller. Gestión de obras, clientes y finanzas.
            </p>
          </div>

          <form onSubmit={submit} className="mt-10 space-y-5" noValidate>
            <div className="space-y-2">
              <Label htmlFor="email">Correo</Label>
              <Input
                id="email"
                type="email"
                placeholder="maestro@valverdesacrum.com"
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
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={!!errors.password}
              />
              {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
            </div>
            <Button type="submit" className="w-full">
              Ingresar al taller
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Demostración: use cualquier correo y una clave de 4 caracteres.
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
