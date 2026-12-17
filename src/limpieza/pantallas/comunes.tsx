import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { onlineManager } from "@tanstack/react-query";
import { Car, ChevronLeft, CircleAlert, ImageOff, Loader2, WifiOff, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tx, useIdioma } from "@/lib/idioma";
import { DISTINTIVOS, mensaje, nombreDistintivo, type Distintivo } from "../modelo";
import { sePuedeReintentarOp, type Operacion } from "../useLimpieza";
import { useAltoCabecera } from "./useAltoCabecera";

// Piezas compartidas por las pantallas de Limpieza. Todas copian lo que ya hay
// en la app (DISENO §11.1): nada de estilos nuevos.

/** Distintivos de estado, con las clases de los de Usuarios (DISENO §11.2). */
export function Distintivos({ lista }: { lista: Distintivo[] }) {
  const idioma = useIdioma();
  return (
    <>
      {lista.map((d) => {
        const { clase, icono: Icono } = DISTINTIVOS[d];
        return (
          <span key={d} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", clase)}>
            <Icono className="h-3 w-3" aria-hidden="true" />
            {nombreDistintivo(d, idioma)}
          </span>
        );
      })}
    </>
  );
}

/** Cargando, como en Usuarios. */
export const Cargando = () => (
  <div className="flex justify-center py-10" role="status">
    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />
    <span className="sr-only">{tx(useIdioma(), "Cargando…", "Loading…")}</span>
  </div>
);

/** Aviso de error con su acción («Volver a probar»): el `Aviso` de Usuarios. */
export function AvisoError({ children, accion, onAccion }: { children: string; accion?: string; onAccion?: () => void }) {
  return (
    <div className="space-y-2">
      <p role="alert" className="rounded-lg border border-peligro-borde bg-peligro-suave px-3 py-2 text-sm text-peligro-texto">
        {children}
      </p>
      {accion && onAccion && (
        <Button variant="outline" onClick={onAccion}>
          {accion}
        </Button>
      )}
    </div>
  );
}

/**
 * Sin red y sin nada en memoria, la consulta espera en pausa: no se sabe si lo pedido existe,
 * así que no se dice que no existe (mejora 12). Al volver la red, TanStack Query la sigue
 * sola; «Volver a probar» es por si el navegador no avisó de que volvió.
 */
export function AvisoSinRed({ children, onReintentar }: { children: string; onReintentar: () => void }) {
  return (
    <AvisoError
      accion={tx(useIdioma(), "Volver a probar", "Try again")}
      onAccion={() => {
        onlineManager.setOnline(navigator.onLine);
        onReintentar();
      }}
    >
      {children}
    </AvisoError>
  );
}

/** Aviso amarillo (sin ser un error grave) con su acción. */
export function AvisoAtencion({ children, accion, onAccion }: { children: string; accion: string; onAccion: () => void }) {
  return (
    <div className="space-y-2">
      <p role="status" className="rounded-lg border border-aviso-borde bg-aviso-suave px-3 py-2 text-sm text-aviso-texto">
        {children}
      </p>
      <Button variant="outline" onClick={onAccion}>
        {accion}
      </Button>
    </div>
  );
}

/** Banda de estado de la ficha (DISENO §11.5). */
export function Banda({ tono, icono: Icono, children, nota }: { tono: "peligro" | "correcto" | "neutra"; icono: LucideIcon; children: ReactNode; nota?: boolean }) {
  return (
    <div
      role={nota ? "note" : undefined}
      className={cn(
        "flex items-start gap-3 rounded-xl border p-3 text-sm",
        tono === "peligro" && "border-peligro-borde bg-peligro-suave text-peligro-texto",
        tono === "correcto" && "border-correcto-borde bg-correcto-suave text-correcto-texto",
        tono === "neutra" && "bg-muted/40",
      )}
    >
      <Icono className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">{children}</div>
    </div>
  );
}

/**
 * Fallo de un guardado de un punto, con «Reintentar» si sirve de algo (la red o algo
 * pasajero); si no, el motivo traducido (también «desconocido» tras los intentos).
 */
export function FalloPunto({ op, punto, reintentar }: { op: Operacion; punto: string; reintentar: () => void }) {
  const idioma = useIdioma();
  const boton = useRef<HTMLButtonElement>(null);
  const foto = op.tipo === "foto";
  const reintentable = sePuedeReintentarOp(op);
  // Si el botón pulsado desaparece al fallar el guardado, el foco se habría perdido (iría al
  // cuerpo de la página): se deja en «Reintentar». Si el foco está en otro sitio, no se toca.
  useEffect(() => {
    const activo = document.activeElement;
    if (!activo || activo === document.body) boton.current?.focus();
  }, []);
  let texto = mensaje(op.codigo ?? "desconocido", idioma);
  if (reintentable) {
    texto = foto
      ? tx(idioma, "No se ha subido la foto.", "The photo was not uploaded.")
      : tx(idioma, "No se ha guardado. Vuelve a probar.", "It was not saved. Try again.");
  }
  return (
    <div className="flex basis-full flex-wrap items-center gap-3">
      <p role="alert" className="flex flex-1 items-start gap-2 text-base text-peligro-texto">
        <CircleAlert className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
        {texto}
      </p>
      {reintentable && (
        <Button
          ref={boton}
          variant="outline"
          size="lg"
          onClick={reintentar}
          aria-label={foto ? tx(idioma, `Reintentar la foto de ${punto}`, `Try the photo of ${punto} again`) : tx(idioma, `Reintentar ${punto}`, `Try ${punto} again`)}
        >
          {tx(idioma, "Reintentar", "Try again")}
        </Button>
      )}
    </div>
  );
}

/** Estado vacío, como Artículos e Historial: recuadro discontinuo con el coche (o el icono de esa pantalla, DISENO §11.1). */
export function Vacio({ titulo, icono: Icono = Car, children }: { titulo: string; icono?: LucideIcon; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
      <Icono aria-hidden="true" className="mx-auto mb-2 h-8 w-8" />
      <p className="font-medium">{titulo}</p>
      {children}
    </div>
  );
}

/** Hueco de una foto grande que no carga (DISENO §11.6): el de las fichas de artículo, con «Reintentar». */
export function FotoQueNoCarga({ onReintentar, pidiendo, punto, className }: { onReintentar: () => void; pidiendo: boolean; punto: string; className?: string }) {
  const idioma = useIdioma();
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-4 text-center text-muted-foreground", className)}>
      {pidiendo ? (
        <>
          <Loader2 className="h-8 w-8 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <p className="text-sm">{tx(idioma, "Cargando…", "Loading…")}</p>
        </>
      ) : (
        <>
          <ImageOff className="h-8 w-8" aria-hidden="true" />
          <p role="alert" className="text-sm">
            {tx(idioma, "No se ha podido cargar la foto.", "The photo could not be loaded.")}
          </p>
        </>
      )}
      {/* Mientras pide el enlace sigue aquí (`aria-disabled`): no pierde el foco */}
      <Button
        variant="outline"
        size="lg"
        onClick={onReintentar}
        aria-disabled={pidiendo || undefined}
        aria-label={tx(idioma, `Reintentar la foto de ${punto}`, `Try the photo of ${punto} again`)}
        className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
      >
        {tx(idioma, "Reintentar", "Try again")}
      </Button>
    </div>
  );
}

/** Hueco de una foto grande borrada a los 90 días (DISENO §11.6): sin botón, no hay nada que reintentar. */
export const FotoBorrada = ({ className }: { className?: string }) => (
  <div className={cn("flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-4 text-center text-muted-foreground", className)}>
    <ImageOff className="h-8 w-8" aria-hidden="true" />
    <p className="text-sm">{tx(useIdioma(), "Foto borrada a los 90 días", "Photo deleted after 90 days")}</p>
  </div>
);

/** «‹ {destino}» de las pantallas de detalle (TEXTOS §10: nombre accesible «Volver a {destino}»). */
export function EnlaceVolver({ a, destino, state }: { a: string; destino: string; state?: unknown }) {
  const idioma = useIdioma();
  return (
    <Link
      to={a}
      state={state}
      aria-label={tx(idioma, `Volver a ${destino}`, `Back to ${destino}`)}
      className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      {destino}
    </Link>
  );
}

/** Banda de sin conexión a todo el ancho, pegada bajo la cabecera al hacer scroll (la fila «Sin ubicar» de Paneles). */
export function BandaSinConexion({ visible, children }: { visible: boolean; children: string }) {
  const alto = useAltoCabecera();
  // La región `status` está siempre en la página y solo cambia lo de dentro: así los
  // lectores de pantalla anuncian que se ha perdido la red (una región que nace ya
  // con el texto puede no anunciarse). Es ella la que se pega (`sticky`): vacía no ocupa nada.
  return (
    <div role="status" className="sticky z-20" style={{ top: alto }}>
      {visible && (
        <p className="flex items-center gap-2.5 border-b border-aviso-borde bg-aviso-suave px-4 py-2 text-sm text-aviso-texto">
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          {children}
        </p>
      )}
    </div>
  );
}
