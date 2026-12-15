import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Car, ChevronLeft, ImageOff, Loader2, WifiOff, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DISTINTIVOS, type Distintivo } from "../modelo";

// Piezas compartidas por las pantallas de Limpieza. Todas copian lo que ya hay
// en la app (DISENO §11.1): nada de estilos nuevos.

/** Distintivos de estado, con las clases de los de Usuarios (DISENO §11.2). */
export function Distintivos({ lista }: { lista: Distintivo[] }) {
  return (
    <>
      {lista.map((d) => {
        const { nombre, clase, icono: Icono } = DISTINTIVOS[d];
        return (
          <span key={d} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", clase)}>
            <Icono className="h-3 w-3" aria-hidden="true" />
            {nombre}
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
    <span className="sr-only">Cargando…</span>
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
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-4 text-center text-muted-foreground", className)}>
      {pidiendo ? (
        <>
          <Loader2 className="h-8 w-8 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <p className="text-sm">Cargando…</p>
        </>
      ) : (
        <>
          <ImageOff className="h-8 w-8" aria-hidden="true" />
          <p role="alert" className="text-sm">
            No se ha podido cargar la foto.
          </p>
        </>
      )}
      {/* Mientras pide el enlace sigue aquí (`aria-disabled`): no pierde el foco */}
      <Button
        variant="outline"
        size="lg"
        onClick={onReintentar}
        aria-disabled={pidiendo || undefined}
        aria-label={`Reintentar la foto de ${punto}`}
        className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
      >
        Reintentar
      </Button>
    </div>
  );
}

/** Hueco de una foto grande borrada a los 90 días (DISENO §11.6): sin botón, no hay nada que reintentar. */
export const FotoBorrada = ({ className }: { className?: string }) => (
  <div className={cn("flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-4 text-center text-muted-foreground", className)}>
    <ImageOff className="h-8 w-8" aria-hidden="true" />
    <p className="text-sm">Foto borrada a los 90 días</p>
  </div>
);

/** «‹ {destino}» de las pantallas de detalle (TEXTOS §10: nombre accesible «Volver a {destino}»). */
export function EnlaceVolver({ a, destino, state }: { a: string; destino: string; state?: unknown }) {
  return (
    <Link
      to={a}
      state={state}
      aria-label={`Volver a ${destino}`}
      className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      {destino}
    </Link>
  );
}

/**
 * Alto de la cabecera de la app (`BarraSuperior`, fija arriba). Cambia según el rol
 * (el administrador lleva en el móvil la fila de pestañas) y el ancho, así que se mide.
 */
function useAltoCabecera() {
  const [alto, setAlto] = useState(0);
  useEffect(() => {
    const cabecera = document.querySelector("header");
    if (!cabecera) return;
    const medir = () => setAlto(Math.round(cabecera.getBoundingClientRect().height));
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(medir);
    observador.observe(cabecera);
    return () => observador.disconnect();
  }, []);
  return alto;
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
