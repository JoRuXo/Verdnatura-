import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Car, ChevronDown, History, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { usePerfil } from "@/auth/sesion";
import {
  agruparPorMartes,
  aParams,
  CHIPS_ESTADO,
  conMayuscula,
  distintivosHistorial,
  fechaLarga,
  fechaYHora,
  hayFiltros,
  leerFiltros,
  lineaEvento,
  mesesHistorial,
  nombreAutorEvento,
  nombreMes,
  resumenHistorial,
  type Evento,
  type FiltrosHistorial,
  type Limpieza,
} from "../modelo";
import { useEnLinea } from "../useLimpieza";
import { useCochesHistorial, useHistorialLimpieza, usePrimeraSemana } from "../useHistorial";
import { AvisoError, BandaSinConexion, Cargando, Distintivos, Vacio } from "./comunes";
import { ESPACIO_DURO } from "./anuncios";
import { InformeMensual } from "./InformeMensual";

// Historial de Limpieza (/limpieza/historial): lo ven el jefe y el empleado. Diseño en
// docs/limpieza/DISENO.md §6, §12.3 y §13; textos en TEXTOS.md §6, §14 y §15. Filtros en la
// dirección (?coche=&mes=&estado=) para que el botón atrás desde una ficha los conserve.

/** Estado con el que se abre la ficha desde aquí: su «Volver» lleva al historial con estos filtros. */
export type IdaDesdeHistorial = { historial: string };
/** Estado al volver de la ficha: el foco vuelve a «Ver la limpieza» de esa fila (DISENO §8). */
export type VueltaAHistorial = { desde?: string } | null;

const TODOS = "__todos__";

const limpiezasEnTexto = (n: number) => `${n} ${n === 1 ? "limpieza" : "limpiezas"}`;

/** Una limpieza: coche, estado, quién limpió, quién revisó, comentario y sus eventos (DISENO §6). */
function FilaHistorial({ l, eventos, ahora, busqueda }: { l: Limpieza; eventos: Evento[]; ahora: Date; busqueda: string }) {
  const r = resumenHistorial(l, eventos);
  const [abierto, setAbierto] = useState(false);
  const coche = l.coche.nombre;
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 px-4 py-3">
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Car className="h-4 w-4" />
      </span>
      <div className="min-w-0 space-y-0.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
          <span className="min-w-0 break-words">{coche}</span>
          <Distintivos lista={distintivosHistorial(l, r.reasignada, ahora)} />
        </p>
        {r.limpio && (
          <p className="text-sm text-muted-foreground">
            Limpió: {nombreAutorEvento(r.limpio.autor)} · {fechaYHora(r.limpio.fecha, ahora)}
          </p>
        )}
        {r.reviso && (
          <p className="text-sm text-muted-foreground">
            Revisó: {nombreAutorEvento(r.reviso.autor)} · {fechaYHora(r.reviso.fecha, ahora)}
          </p>
        )}
        {r.sinRevisar && <p className="text-sm text-muted-foreground">Sin revisar</p>}
        {r.comentario && <p className="break-words text-sm text-peligro-texto">«{r.comentario}»</p>}
      </div>

      {/* En el móvil ocupa toda la fila, también bajo el círculo: así caben los dos botones en una línea, también al cambiar a «Ocultar eventos» */}
      <Collapsible open={abierto} onOpenChange={setAbierto} className="col-span-2 sm:col-span-1 sm:col-start-2">
        <div className="flex flex-wrap gap-2 pt-2">
          {r.eventos.length > 0 && (
            <CollapsibleTrigger asChild>
              <Button variant="outline" className="flex-auto gap-2 px-2 sm:flex-none sm:px-4" aria-label={`${abierto ? "Ocultar eventos" : "Ver eventos"} de ${coche}`}>
                <ChevronDown className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", abierto && "rotate-180")} aria-hidden="true" />
                {abierto ? "Ocultar eventos" : "Ver eventos"}
              </Button>
            </CollapsibleTrigger>
          )}
          <Button asChild variant="outline" className="flex-auto px-2 sm:flex-none sm:px-4">
            <Link
              to={`/limpieza/ficha/${l.id}`}
              state={{ historial: busqueda } satisfies IdaDesdeHistorial}
              data-limpieza={l.id}
              aria-label={`Ver la limpieza de ${coche}, ${fechaLarga(l.semana)}`}
            >
              Ver la limpieza
            </Link>
          </Button>
        </div>
        <CollapsibleContent>
          <ol className="mt-2 divide-y rounded-lg border bg-card">
            {r.eventos.map((e) => (
              <li key={e.id} className="space-y-1 px-3 py-2.5 text-sm">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <Distintivos lista={[e.accion]} />
                  <span className="text-muted-foreground">
                    <span className="sr-only">· </span>
                    {lineaEvento(e, ahora)}
                  </span>
                </p>
                {/* El comentario de un rechazo es del jefe (entre comillas); el de una reasignación lo escribe la base de datos */}
                {e.comentario.trim() && <p className="break-words">{e.accion === "rechazada" ? `«${e.comentario.trim()}»` : e.comentario.trim()}</p>}
              </li>
            ))}
          </ol>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

const Historial = () => {
  const yo = usePerfil();
  const [params, setParams] = useSearchParams();
  const busqueda = params.toString() ? `?${params.toString()}` : "";
  const filtros = useMemo(() => leerFiltros(params), [params]);
  const historial = useHistorialLimpieza(filtros);
  const primera = usePrimeraSemana();
  const coches = useCochesHistorial();
  const enLinea = useEnLinea();
  const location = useLocation();
  const h1 = useRef<HTMLHeadingElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [anuncio, setAnuncio] = useState("");

  const ahora = new Date();
  const paginas = historial.data?.pages;
  const limpiezas = useMemo(() => paginas?.flatMap((p) => p.limpiezas) ?? [], [paginas]);
  const eventosDe = useMemo(() => {
    const porLimpieza = new Map<string, Evento[]>();
    for (const e of paginas?.flatMap((p) => p.eventos) ?? []) porLimpieza.set(e.limpiezaId, [...(porLimpieza.get(e.limpiezaId) ?? []), e]);
    return porLimpieza;
  }, [paginas]);
  const meses = mesesHistorial(primera.data ?? null, ahora, filtros.mes);
  const conFiltros = hayFiltros(filtros, ahora);

  const cambiar = (cambios: Partial<FiltrosHistorial>) => setParams(aParams({ ...filtros, ...cambios }), { replace: true });

  // Al llegar: al volver de una ficha, a «Ver la limpieza» de esa fila; si no, al título
  const enfocada = useRef(false);
  const cargada = !!paginas;
  useEffect(() => {
    if (!cargada || enfocada.current) return;
    enfocada.current = true;
    const desde = (location.state as VueltaAHistorial)?.desde;
    const fila = desde ? lista.current?.querySelector<HTMLElement>(`[data-limpieza="${desde}"]`) : null;
    if (fila) fila.focus();
    else if (location.key !== "default") h1.current?.focus();
  }, [cargada, location.key, location.state]);

  // Al cambiar un filtro, se anuncia cuántas hay (el foco se queda en el filtro)
  const clave = JSON.stringify(filtros);
  const anunciada = useRef(clave);
  const total = limpiezas.length;
  const hayMas = !!historial.hasNextPage;
  useEffect(() => {
    if (!cargada || historial.isFetching || anunciada.current === clave) return;
    anunciada.current = clave;
    const texto = total ? `${limpiezasEnTexto(total)}${hayMas ? " o más" : ""}` : "No hay limpiezas que coincidan con los filtros.";
    setAnuncio((previo) => (previo === texto ? texto + ESPACIO_DURO : texto));
  }, [cargada, historial.isFetching, clave, total, hayMas]);

  let contenido: React.ReactNode;
  if (historial.isLoading) {
    contenido = <Cargando />;
  } else if (!paginas) {
    contenido = (
      <AvisoError accion="Volver a probar" onAccion={() => void historial.refetch()}>
        No se ha podido cargar el historial. Vuelve a probar.
      </AvisoError>
    );
  } else if (!limpiezas.length) {
    contenido =
      primera.data === null ? (
        <Vacio titulo="Todavía no hay limpiezas en el historial." icono={History} />
      ) : (
        <Vacio titulo="No hay limpiezas que coincidan con los filtros." icono={History}>
          {conFiltros && (
            <Button variant="outline" className="mt-4" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              Quitar filtros
            </Button>
          )}
        </Vacio>
      );
  } else {
    contenido = (
      <div ref={lista} className="space-y-5">
        {agruparPorMartes(limpiezas).map((g) => (
          <section key={g.semana} className="space-y-2" aria-labelledby={`historial-${g.semana}`}>
            <h2 id={`historial-${g.semana}`} className="text-sm font-semibold text-muted-foreground">
              {conMayuscula(fechaLarga(g.semana))}
            </h2>
            <ul className="divide-y overflow-hidden rounded-xl border">
              {g.limpiezas.map((l) => (
                <FilaHistorial key={l.id} l={l} eventos={eventosDe.get(l.id) ?? []} ahora={ahora} busqueda={busqueda} />
              ))}
            </ul>
          </section>
        ))}
        {historial.isFetchNextPageError && (
          <AvisoError accion="Volver a probar" onAccion={() => void historial.fetchNextPage()}>
            No se ha podido cargar el historial. Vuelve a probar.
          </AvisoError>
        )}
        {historial.hasNextPage && !historial.isFetchNextPageError && (
          <div className="flex justify-center">
            {/* Cargando: `aria-disabled` y no `disabled`, así el botón no pierde el foco */}
            <Button
              variant="outline"
              className="gap-2 aria-disabled:pointer-events-none aria-disabled:opacity-50"
              aria-disabled={historial.isFetchingNextPage || undefined}
              onClick={() => !historial.isFetchingNextPage && void historial.fetchNextPage()}
            >
              {historial.isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Ver más
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <BandaSinConexion visible={!enLinea}>Sin conexión. Lo que ves puede no estar al día.</BandaSinConexion>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5 sm:py-6">
        <h1 ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
          Historial de Limpieza
        </h1>
        {/* Detrás del primer bloque: delante, `space-y-5` le pondría 20 px de más por arriba */}
        <p aria-live="polite" className="sr-only">
          {anuncio}
        </p>

        {/* Como los filtros del historial del almacén: los nombres (Coche, Mes, Estado) van ocultos porque el valor ya lo dice */}
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Label htmlFor="historial-coche" className="sr-only">
                Coche
              </Label>
              <Select value={filtros.coche ?? TODOS} onValueChange={(v) => cambiar({ coche: v === TODOS ? null : v })}>
                <SelectTrigger id="historial-coche" className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS} className="min-h-11">
                    Todos los coches
                  </SelectItem>
                  {(coches.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id} className="min-h-11">
                      {c.activo ? c.nombre : `${c.nombre} (de baja)`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="relative sm:w-48">
              <Label htmlFor="historial-mes" className="sr-only">
                Mes
              </Label>
              <Select value={filtros.mes} onValueChange={(v) => cambiar({ mes: v })}>
                <SelectTrigger id="historial-mes" className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {meses.map((m) => (
                    <SelectItem key={m} value={m} className="min-h-11">
                      {nombreMes(m)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div role="group" aria-labelledby="historial-estado" className="relative">
            <p id="historial-estado" className="sr-only">
              Estado
            </p>
            {/* El chip se ve como los del almacén (30 px); el `after` alarga el objetivo táctil a 44 px y `gap-y-4` evita que se pisen */}
            <div className="flex flex-wrap gap-x-2 gap-y-4">
              {CHIPS_ESTADO.map((c) => {
                const activo = filtros.estado === c.estado;
                return (
                  <button
                    key={c.estado ?? "todos"}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => cambiar({ estado: c.estado })}
                    className={cn(
                      "relative rounded-full border px-3 py-1 text-sm transition-colors after:absolute after:inset-x-0 after:-inset-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                      activo ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
                    )}
                  >
                    {c.nombre}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Solo el jefe. Va detrás del mes, que es el que se descarga */}
        {yo.rol === "admin" && <InformeMensual mes={filtros.mes} autor={yo.nombre} enLinea={enLinea} />}

        {contenido}
      </main>
    </>
  );
};

export default Historial;
