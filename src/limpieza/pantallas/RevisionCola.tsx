import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Car, ChevronRight, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePerfil } from "@/auth/sesion";
import { colaRevision, esPropia, fechaLarga, lineaCola, nombreFilaCola, type Limpieza } from "../modelo";
import { useAprobacionesEnEspera, useCola, useEnLinea } from "../useLimpieza";
import { AvisoError, BandaSinConexion, Cargando, Distintivos, Vacio } from "./comunes";
import { ESPACIO_DURO } from "./anuncios";

// Cola de revisión del jefe (/limpieza/revisar): las enviadas, de la más antigua a la
// más reciente; las que limpió él, aparte y al final (la cuenta del creador, que también las
// revisa, las ve en su sitio). Diseño en docs/limpieza/DISENO.md
// §4.1 y §11.4; textos en TEXTOS.md §5.1.

/** Estado que deja la revisión al volver aquí: el foco vuelve a la fila de ese coche (DISENO §8). */
export type VueltaACola = { desde?: string } | null;

/** Una fila de la cola: toda la fila es un enlace a su revisión (DISENO §11.4). Sin distintivo de estado: todas son enviadas. */
function FilaCola({ l, yo, ahora }: { l: Limpieza; yo: string; ahora: Date }) {
  return (
    <li>
      <Link
        to={`/limpieza/revisar/${l.id}`}
        data-limpieza={l.id}
        aria-label={nombreFilaCola(l, yo, ahora)}
        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Car className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
            <span className="min-w-0 break-words">
              {l.coche.nombre} · {fechaLarga(l.semana)}
            </span>
            {esPropia(l, yo) && <Distintivos lista={["tuya"]} />}
          </p>
          <p className="text-sm text-muted-foreground">{lineaCola(l, ahora)}</p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

const RevisionCola = () => {
  const yo = usePerfil();
  const cola = useCola();
  const espera = useAprobacionesEnEspera();
  const enLinea = useEnLinea();
  const location = useLocation();
  const h1 = useRef<HTMLHeadingElement>(null);
  const listas = useRef<HTMLDivElement>(null);
  const [anuncio, setAnuncio] = useState("");

  const ahora = new Date();
  const grupos = cola.data ? colaRevision(cola.data, yo, espera) : null;

  // Al llegar: al volver de una revisión, a la fila de ese coche; si no, al título
  const enfocada = useRef(false);
  useEffect(() => {
    if (!grupos || enfocada.current) return;
    enfocada.current = true;
    const desde = (location.state as VueltaACola)?.desde;
    const fila = desde ? listas.current?.querySelector<HTMLElement>(`[data-limpieza="${desde}"]`) : null;
    if (fila) fila.focus();
    else if (location.key !== "default") h1.current?.focus();
  }, [grupos, location.key, location.state]);

  // Una limpieza que llega en tiempo real se anuncia: «Coche 1 enviado. Ya está en la lista.»
  const previas = useRef<Set<string> | null>(null);
  const porRevisar = grupos?.porRevisar;
  useEffect(() => {
    if (!porRevisar) return;
    const antes = previas.current;
    // Las aprobadas en espera cuentan como vistas: si se deshace una, vuelve sin anunciarse como nueva
    previas.current = new Set([...porRevisar.map((l) => l.id), ...espera]);
    if (!antes) return;
    const nuevas = porRevisar.filter((l) => !antes.has(l.id)).map((l) => `${l.coche.nombre} enviado. Ya está en la lista.`);
    const texto = nuevas.join(" ");
    if (texto) setAnuncio((previo) => (previo === texto ? texto + ESPACIO_DURO : texto));
  }, [porRevisar, espera]);

  const n = grupos?.porRevisar.length ?? 0;
  const titulo = n > 0 ? `Por revisar (${n})` : "Por revisar";

  let contenido: React.ReactNode;
  if (cola.isLoading) {
    contenido = <Cargando />;
  } else if (!grupos) {
    contenido = (
      <AvisoError accion="Volver a probar" onAccion={() => void cola.refetch()}>
        No se ha podido cargar la revisión. Vuelve a probar.
      </AvisoError>
    );
  } else {
    contenido = (
      <div ref={listas} className="space-y-5">
        {n > 0 ? (
          <ul className="divide-y overflow-hidden rounded-xl border">
            {grupos.porRevisar.map((l) => (
              <FilaCola key={l.id} l={l} yo={yo.id} ahora={ahora} />
            ))}
          </ul>
        ) : (
          <Vacio titulo="No hay nada por revisar" icono={ClipboardCheck}>
            <p className="text-sm">
              {grupos.tuyas.length > 0
                ? "Solo quedan limpiezas tuyas. Las revisa otro administrador."
                : "Cuando alguien envíe una limpieza, aparecerá aquí."}
            </p>
            <Button asChild variant="outline" className="mt-4">
              <Link to="/limpieza">Ver Esta semana</Link>
            </Button>
          </Vacio>
        )}

        {grupos.tuyas.length > 0 && (
          <section className="space-y-2" aria-labelledby="cola-tuyas">
            <div>
              <h2 id="cola-tuyas" className="text-sm font-semibold text-muted-foreground">
                Las tuyas
              </h2>
              <p className="text-sm text-muted-foreground">Las revisa otro administrador.</p>
            </div>
            <ul className="divide-y overflow-hidden rounded-xl border">
              {grupos.tuyas.map((l) => (
                <FilaCola key={l.id} l={l} yo={yo.id} ahora={ahora} />
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  return (
    <>
      <BandaSinConexion visible={!enLinea}>Sin conexión. Lo que ves puede no estar al día.</BandaSinConexion>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5 sm:py-6">
        <h1 ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
          {titulo}
        </h1>
        {/* Detrás del primer bloque: delante, `space-y-5` le pondría 20 px de más por arriba */}
        <p aria-live="polite" className="sr-only">
          {anuncio}
        </p>
        {contenido}
      </main>
    </>
  );
};

export default RevisionCola;
