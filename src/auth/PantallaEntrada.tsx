import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Eye, EyeOff, Loader2, LogOut, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectorIdioma } from "@/components/SelectorIdioma";
import { cn } from "@/lib/utils";
import { tx, useIdiomaDelDocumento, useIdiomaElegido } from "@/lib/idioma";
import { mensajeEntrada, useSesion } from "./sesion";

/**
 * Línea de flujo pintada en el suelo, como las del mapa de la nave: dos bordes
 * y flechas lima hacia los muelles. Es el sello de la pantalla de entrada.
 */
function LineaDeFlujo({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg aria-hidden className={cn("h-12 w-full", className)} preserveAspectRatio="none">
      <defs>
        <pattern id={id} width="34" height="48" patternUnits="userSpaceOnUse">
          <path d="M9 12 L21 24 L9 36" fill="none" stroke="hsl(var(--marca-lima))" strokeWidth="6" strokeLinecap="square" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="100%" height="2" fill="hsl(var(--marca-lima) / 0.45)" />
      <rect x="0" y="46" width="100%" height="2" fill="hsl(var(--marca-lima) / 0.45)" />
      <rect x="0" y="0" width="100%" height="48" fill={`url(#${id})`} />
    </svg>
  );
}

/** Marco común: banda oscura con la marca (arriba en el móvil, a la izquierda en el ordenador) y el contenido. */
function Marco({ children }: { children: ReactNode }) {
  const idioma = useIdiomaElegido();
  useIdiomaDelDocumento(idioma);
  return (
    <div className="flex min-h-dvh flex-col bg-background lg:flex-row">
      <aside className="relative flex shrink-0 flex-col justify-between overflow-hidden bg-marca-tinta px-6 pb-6 pt-8 text-white lg:w-[44%] lg:px-12 lg:py-12">
        <img src="/marca/logo-verdnatura-blanco.png" alt="Verdnatura" className="h-7 w-auto self-start lg:h-9" />
        <div className="mt-10 space-y-2 lg:mt-0">
          <p className="text-2xl font-semibold leading-tight lg:text-4xl">{tx(idioma, "Stock y almacén", "Stock and warehouse")}</p>
          <p className="text-sm text-white/60 lg:text-base">{tx(idioma, "Nave de Holanda", "Netherlands warehouse")}</p>
        </div>
        <LineaDeFlujo className="mt-6 animate-in slide-in-from-left-12 fade-in duration-700 motion-reduce:animate-none lg:mt-0" />
      </aside>
      <main className="flex flex-1 items-start justify-center px-6 py-10 lg:items-center lg:py-12">
        <div className="w-full max-w-sm space-y-8">
          <SelectorIdioma />
          {children}
        </div>
      </main>
    </div>
  );
}

function Formulario() {
  const { entrar } = useSesion();
  const idioma = useIdiomaElegido();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ver, setVer] = useState(false);
  const [entrando, setEntrando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enviar = async () => {
    if (!email.trim() || !password) {
      setError(tx(idioma, "Escribe tu correo y tu contraseña.", "Type your email and your password."));
      return;
    }
    setEntrando(true);
    setError(null);
    try {
      await entrar(email, password);
    } catch (e) {
      setError(mensajeEntrada(e, idioma));
      setEntrando(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void enviar();
      }}
      className="space-y-5"
      noValidate
    >
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold">{tx(idioma, "Entrar", "Sign in")}</h1>
        <p className="text-sm text-muted-foreground">
          {tx(idioma, "Con el correo y la contraseña que te ha dado un administrador.", "Use the email and password your boss gave you.")}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="entrada-correo">{tx(idioma, "Correo", "Email")}</Label>
        <Input
          id="entrada-correo"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-11"
          autoFocus
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="entrada-contrasena">{tx(idioma, "Contraseña", "Password")}</Label>
        <div className="relative">
          <Input
            id="entrada-contrasena"
            type={ver ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-11 pr-11"
          />
          <button
            type="button"
            onClick={() => setVer((v) => !v)}
            aria-label={ver ? tx(idioma, "Ocultar la contraseña", "Hide password") : tx(idioma, "Mostrar la contraseña", "Show password")}
            aria-pressed={ver}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {ver ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-peligro-borde bg-peligro-suave px-3 py-2 text-sm text-peligro-texto">
          {error}
        </p>
      )}

      <Button type="submit" className="h-11 w-full text-base" disabled={entrando}>
        {entrando ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> {tx(idioma, "Entrando…", "Signing in…")}
          </>
        ) : (
          tx(idioma, "Entrar", "Sign in")
        )}
      </Button>

      <p className="text-sm text-muted-foreground">
        {tx(idioma, "¿Has olvidado la contraseña? Pide a un administrador que te ponga una nueva.", "Forgot your password? Ask your boss for a new one.")}
      </p>
    </form>
  );
}

function SinAcceso({ email }: { email: string }) {
  const { salir } = useSesion();
  const idioma = useIdiomaElegido();
  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold">{tx(idioma, "Tu usuario no tiene acceso", "Your user has no access")}</h1>
        <p className="text-sm text-muted-foreground">
          {tx(idioma, "Has entrado como", "You signed in as")}{" "}
          <span className="font-medium text-foreground">{email || tx(idioma, "un usuario sin correo", "a user without email")}</span>
          {tx(
            idioma,
            ", pero ese usuario no está dado de alta en la app o se le ha quitado el acceso. Habla con un administrador.",
            ", but this user is not set up in the app or has lost access. Talk to your boss.",
          )}
        </p>
      </div>
      <Button variant="outline" className="h-11 w-full gap-2" onClick={() => void salir()}>
        <LogOut className="h-4 w-4" /> {tx(idioma, "Salir", "Sign out")}
      </Button>
    </div>
  );
}

/** Hay una sesión guardada, pero no se ha podido comprobar (casi siempre, por falta de cobertura). */
function SinComprobar({ red }: { red: boolean }) {
  const { reintentar, salir } = useSesion();
  const idioma = useIdiomaElegido();
  const [probando, setProbando] = useState(false);
  const [fallos, setFallos] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);
  const montada = useRef(true);
  useEffect(() => {
    montada.current = true;
    titulo.current?.focus();
    return () => {
      montada.current = false;
    };
  }, []);

  const probar = async () => {
    if (probando) return;
    setProbando(true);
    await reintentar();
    // Si ha ido bien, esta pantalla ya no está
    if (!montada.current) return;
    setProbando(false);
    setFallos((n) => n + 1);
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <h1 ref={titulo} tabIndex={-1} className="text-2xl font-semibold focus:outline-none">
          {red ? tx(idioma, "No hay conexión", "No connection") : tx(idioma, "No se ha podido abrir la app", "The app could not open")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {red
            ? tx(idioma, "Comprueba que tienes internet y vuelve a probar. No hace falta que entres otra vez.", "Check your internet and try again. You do not need to sign in again.")
            : tx(idioma, "Ha fallado la comprobación de tu usuario. Vuelve a probar en un momento.", "We could not check your user. Try again in a moment.")}
        </p>
      </div>
      <div role="status">
        {!probando && fallos > 0 && (
          <p className="rounded-lg border border-peligro-borde bg-peligro-suave px-3 py-2 text-sm text-peligro-texto">
            {red ? tx(idioma, "Sigue sin haber conexión.", "Still no connection.") : tx(idioma, "Sigue sin funcionar.", "Still not working.")}
          </p>
        )}
      </div>
      {/* `aria-disabled` y no `disabled`: así el botón no pierde el foco mientras prueba */}
      <Button
        className="h-11 w-full gap-2 text-base aria-disabled:pointer-events-none aria-disabled:opacity-50"
        aria-disabled={probando || undefined}
        onClick={() => void probar()}
      >
        {probando ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RotateCw className="h-4 w-4" aria-hidden="true" />}
        {probando ? tx(idioma, "Probando…", "Trying…") : tx(idioma, "Volver a probar", "Try again")}
      </Button>
      {/* Si no se arregla (o la sesión guardada es de otra persona), hay salida. Al principio no: sin red no se puede volver a entrar */}
      {(!red || fallos > 0) && (
        <Button variant="outline" className="h-11 w-full gap-2" onClick={() => void salir()}>
          <LogOut className="h-4 w-4" aria-hidden="true" /> {tx(idioma, "Salir", "Sign out")}
        </Button>
      )}
    </div>
  );
}

/**
 * Empleado de limpieza con el apartado apagado (FUNCIONES.limpieza). Se pinta en
 * lugar de las rutas, sin redirigir, así que no puede haber bucle. Salir es el único control.
 */
export function LimpiezaNoDisponible() {
  const { salir } = useSesion();
  const idioma = useIdiomaElegido();
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);
  return (
    <Marco>
      <div className="space-y-5">
        <div className="space-y-1.5">
          <h1 ref={titulo} tabIndex={-1} className="text-2xl font-semibold focus:outline-none">
            {tx(idioma, "Limpieza no está disponible", "Cleaning is not available")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {tx(idioma, "Este apartado está apagado ahora mismo. Si crees que es un error, habla con el jefe.", "This section is turned off right now. If you think this is a mistake, talk to your boss.")}
          </p>
        </div>
        <Button variant="outline" className="h-11 w-full gap-2" onClick={() => void salir()}>
          <LogOut className="h-4 w-4" /> {tx(idioma, "Salir", "Sign out")}
        </Button>
      </div>
    </Marco>
  );
}

/** Lo que se ve antes de estar dentro: comprobando, sin conexión, pantalla de entrada o usuario sin acceso. */
export function PantallaEntrada() {
  const sesion = useSesion();
  if (sesion.estado === "cargando") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background" role="status" aria-label="Cargando">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return (
    <Marco>
      {sesion.estado === "sin-acceso" ? (
        <SinAcceso email={sesion.email} />
      ) : sesion.estado === "sin-comprobar" ? (
        <SinComprobar red={sesion.red} />
      ) : (
        <Formulario />
      )}
    </Marco>
  );
}
