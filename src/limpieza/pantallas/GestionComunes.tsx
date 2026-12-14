import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, Loader2, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { mensajeGestion } from "../useGestion";
import { AvisoError } from "./comunes";

// Piezas de Gestión (coches y puntos). Copian lo que ya hay en la app
// (DISENO §7 y §11): filas de Usuarios, menú «...», AlertDialog de «Quitar acceso».

/** Clase de un control desactivado con `aria-disabled` (sigue recibiendo el foco: no se le quita a quien lo tiene). */
export const DESACTIVADO = "aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/** Enlace de segundo nivel (Coches, Puntos de limpieza): el `Enlace` de la barra en una fila (DISENO §11.5). */
export function SubEnlace({ to, activo, children }: { to: string; activo: boolean; children: string }) {
  return (
    <Link
      to={to}
      aria-current={activo ? "page" : undefined}
      className={cn(
        "relative flex min-h-11 items-center justify-center gap-2 px-2 text-center text-[11px] font-semibold tracking-[0.02em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:text-[13px] sm:tracking-[0.06em]",
        activo ? "text-foreground" : "text-marca-gris hover:text-foreground dark:text-muted-foreground dark:hover:text-foreground",
      )}
    >
      {children}
      {activo && <span aria-hidden="true" className="absolute inset-x-2.5 bottom-0 h-[3px] rounded-t-full bg-marca-lima-oscuro dark:bg-primary" />}
    </Link>
  );
}

/**
 * Subir y Bajar (DISENO §7.1): botones de 44 px, nada de arrastrar. En los
 * extremos, o mientras se guarda otro cambio de orden, quedan con `aria-disabled`
 * para que el foco no se pierda al llegar arriba del todo.
 */
export function BotonesOrden({
  id,
  nombre,
  primero,
  ultimo,
  bloqueado,
  onMover,
}: {
  id: string;
  nombre: string;
  primero: boolean;
  ultimo: boolean;
  bloqueado: boolean;
  onMover: (paso: -1 | 1) => void;
}) {
  const boton = (paso: -1 | 1) => {
    const no = bloqueado || (paso < 0 ? primero : ultimo);
    const texto = `${paso < 0 ? "Subir" : "Bajar"} ${nombre}`;
    const Icono = paso < 0 ? ArrowUp : ArrowDown;
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={texto}
        title={texto}
        data-mover={`${id}:${paso}`}
        aria-disabled={no || undefined}
        className={cn("shrink-0", DESACTIVADO)}
        onClick={() => !no && onMover(paso)}
      >
        <Icono className="h-4 w-4" aria-hidden="true" />
      </Button>
    );
  };
  return (
    <div className="flex shrink-0">
      {boton(-1)}
      {boton(1)}
    </div>
  );
}

/** Menú «...» de una fila, como el de Usuarios. `data-opciones` sirve para devolverle el foco. */
export function MenuFila({ id, nombre, children }: { id: string; nombre: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="shrink-0" aria-label={`Opciones de ${nombre}`} data-opciones={id}>
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Opción del menú a 44 px de alto (objetivo táctil). */
export const OPCION = "min-h-11 gap-2";
export const OPCION_PELIGRO = "min-h-11 gap-2 text-peligro-texto focus:text-peligro-texto";

/** Cabecera de grupo («De baja», «Estos puntos también le tocan:»), como «Sin acceso» de Usuarios. */
export function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{titulo}</h2>
      {children}
    </section>
  );
}

/**
 * Confirmar una baja: el AlertDialog de «Quitar acceso». Si falla, el diálogo
 * sigue abierto con el motivo. Al cerrarse, el foco vuelve al menú de la fila.
 */
export function DialogoBaja({
  abierto,
  titulo,
  texto,
  onConfirmar,
  onCerrar,
  alCerrarFoco,
}: {
  abierto: boolean;
  titulo: string;
  texto: string;
  onConfirmar: () => Promise<void>;
  onCerrar: () => void;
  alCerrarFoco: () => void;
}) {
  const [cambiando, setCambiando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (abierto) setError(null);
  }, [abierto]);

  const confirmar = async () => {
    if (cambiando) return;
    setCambiando(true);
    setError(null);
    try {
      await onConfirmar();
      onCerrar();
    } catch (e) {
      setError(mensajeGestion(e));
    } finally {
      setCambiando(false);
    }
  };

  return (
    <AlertDialog open={abierto} onOpenChange={(a) => !a && !cambiando && onCerrar()}>
      <AlertDialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          alCerrarFoco();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{texto}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <AvisoError>{error}</AvisoError>}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              void confirmar();
            }}
            aria-disabled={cambiando || undefined}
            className={cn("bg-destructive text-destructive-foreground hover:bg-destructive/90", DESACTIVADO)}
          >
            {cambiando && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            Dar de baja
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
