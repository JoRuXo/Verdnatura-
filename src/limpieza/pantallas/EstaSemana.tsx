import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Car, ChevronRight, ClipboardCheck, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { usePerfil } from "@/auth/sesion";
import {
  agruparSemana,
  conMayuscula,
  cuando,
  distintivosDe,
  fechaLarga,
  nombreFila,
  progreso,
  puntosDe,
  semanaActual,
  textoPorRevisar,
  type Limpieza,
  type Punto,
} from "../modelo";
import { useEnLinea, usePrepararSemana, useSemana } from "../useLimpieza";
import { usePorRevisar } from "../contador";
import { AvisoAtencion, AvisoError, BandaSinConexion, Cargando, Distintivos, Vacio } from "./comunes";
import { ESPACIO_DURO } from "./anuncios";

// Esta semana (/limpieza): qué coche toca y entrar en él con un toque.
// Diseño en docs/limpieza/DISENO.md §2 y §11; textos en TEXTOS.md §3.

/** Estado que deja la navegación al volver aquí (DISENO §8: el foco vuelve a la fila de ese coche). */
export type VueltaASemana = { desde?: string; enviada?: string } | null;

const cochesLimpios = (n: number, m: number) => `${n} de ${m} ${m === 1 ? "coche limpio" : "coches limpios"}`;

/** Una fila de coche: toda la fila es un enlace a su ficha (DISENO §11.4). */
function FilaCoche({ l, puntos, ahora }: { l: Limpieza; puntos: Punto[]; ahora: Date }) {
  const delCoche = puntosDe(l.cocheId, puntos);
  const { hechos, total } = progreso(delCoche, l.resultados);
  const deOtraSemana = l.semana !== semanaActual(ahora);
  const idComentario = `comentario-${l.id}`;
  const conComentario = l.estado === "rechazada" && !!l.comentario.trim();

  const linea =
    l.estado === "enviada" && l.limpiadoEn
      ? `Enviada ${cuando(l.limpiadoEn, ahora)}`
      : l.estado === "aprobada" && l.revisadoEn
        ? `Aprobada ${cuando(l.revisadoEn, ahora)}`
        : `${hechos} de ${total} hechos${l.estado === "rechazada" ? " · Corregir" : ""}`;

  return (
    <li>
      <Link
        to={`/limpieza/ficha/${l.id}`}
        data-limpieza={l.id}
        aria-label={nombreFila(l, hechos, total, ahora)}
        aria-describedby={conComentario ? idComentario : undefined}
        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Car className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
            <span className="min-w-0 break-words">{l.coche.nombre}</span>
            <Distintivos lista={distintivosDe(l, ahora)} />
          </p>
          {conComentario && (
            <p id={idComentario} className="line-clamp-2 text-sm text-peligro-texto">
              «{l.comentario}»
            </p>
          )}
          {deOtraSemana && <p className="text-sm text-muted-foreground">{conMayuscula(fechaLarga(l.semana))}</p>}
          <p className="text-sm text-muted-foreground">{linea}</p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{titulo}</h2>
      {children}
    </section>
  );
}

const EstaSemana = () => {
  const { id: yo, rol } = usePerfil();
  const admin = rol === "admin";
  const porRevisar = usePorRevisar(yo, admin);
  const semana = useSemana();
  const preparar = usePrepararSemana();
  const enLinea = useEnLinea();
  const location = useLocation();
  const h1 = useRef<HTMLHeadingElement>(null);
  const listas = useRef<HTMLDivElement>(null);
  const [anuncio, setAnuncio] = useState("");
  const [verAprobadas, setVerAprobadas] = useState(false);

  const ahora = new Date();
  const datos = semana.data;
  const grupos = datos ? agruparSemana(datos.limpiezas, ahora) : null;

  // Al llegar: tras enviar, a la siguiente fila por hacer; al volver de una ficha,
  // a la fila de ese coche; si no, al título (si se viene de otra pantalla).
  const enfocado = useRef(false);
  useEffect(() => {
    if (!datos || enfocado.current) return;
    enfocado.current = true;
    const vuelta = location.state as VueltaASemana;
    const fila = (id?: string) => (id ? listas.current?.querySelector<HTMLElement>(`[data-limpieza="${id}"]`) : null);
    if (vuelta?.enviada) {
      const siguiente = agruparSemana(datos.limpiezas).porHacer.find((l) => l.id !== vuelta.enviada);
      (fila(siguiente?.id) ?? h1.current)?.focus();
    } else if (vuelta?.desde) {
      (fila(vuelta.desde) ?? h1.current)?.focus();
    } else if (location.key !== "default") {
      h1.current?.focus();
    }
  }, [datos, location.key, location.state]);

  // Si el jefe aprueba o rechaza mientras se mira la lista, se anuncia («Coche 3: rechazada»)
  const previos = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    if (!datos) return;
    const actuales = new Map(datos.limpiezas.map((l) => [l.id, l.estado]));
    const antes = previos.current;
    previos.current = actuales;
    if (!antes) return;
    const cambios = datos.limpiezas.filter((l) => antes.has(l.id) && antes.get(l.id) !== l.estado).map((l) => `${l.coche.nombre}: ${l.estado}`);
    // Si el texto se repite, se añade un espacio duro para que el lector lo anuncie otra vez
    const texto = cambios.join(". ");
    if (texto) setAnuncio((previo) => (previo === texto ? texto + ESPACIO_DURO : texto));
  }, [datos]);

  const titulo = conMayuscula(fechaLarga(semanaActual(ahora)));
  const resumen = grupos && grupos.total > 0 ? cochesLimpios(grupos.limpios, grupos.total) : "";
  const hayFilas = !!grupos && grupos.porHacer.length + grupos.enviadas.length + grupos.aprobadas.length > 0;
  // TEXTOS §3 y DISENO §2.3: solo si preparar_semana() ha fallado, no hay filas de este martes y hay coches
  // También si preparar_semana() no falló pero no ha creado nada (p. ej. falló la llamada tras un alta)
  const sinPreparar = !preparar.isFetching && !!grupos && !!datos && grupos.total === 0 && datos.cochesActivos > 0;

  let contenido: React.ReactNode;
  if (semana.isLoading) {
    contenido = <Cargando />;
  } else if (!datos || !grupos) {
    contenido = (
      <AvisoError accion="Volver a probar" onAccion={() => void semana.refetch()}>
        No se ha podido cargar la semana. Vuelve a probar.
      </AvisoError>
    );
  } else if (!hayFilas && datos.cochesActivos === 0) {
    contenido = (
      <Vacio titulo="Todavía no hay coches">
        <p className="text-sm">{admin ? "Da de alta los coches para empezar a limpiar." : "Los da de alta el jefe."}</p>
        {/* Solo el jefe: lleva a Gestión con el alta de coche abierta (DISENO §2.2) */}
        {admin && (
          <Button asChild className="mt-4 gap-2">
            <Link to="/limpieza/gestion?alta=coche">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Añadir coche
            </Link>
          </Button>
        )}
      </Vacio>
    );
  } else if (!hayFilas && (preparar.isPending || preparar.isFetching)) {
    contenido = <Cargando />;
  } else {
    contenido = (
      <div ref={listas} className="space-y-5">
        {sinPreparar && (
          <AvisoAtencion accion="Volver a probar" onAccion={() => void preparar.refetch()}>
            No se han preparado los coches de esta semana. Vuelve a probar.
          </AvisoAtencion>
        )}

        {grupos.porHacer.length > 0 ? (
          <Grupo titulo="Por hacer">
            <ul className="divide-y overflow-hidden rounded-xl border">
              {grupos.porHacer.map((l) => (
                <FilaCoche key={l.id} l={l} puntos={datos.puntos} ahora={ahora} />
              ))}
            </ul>
          </Grupo>
        ) : (
          grupos.total > 0 && (
            <Vacio titulo="Todo limpio esta semana">
              <p className="text-sm">No queda nada por hacer. Lo enviado se revisa cuando el jefe pueda.</p>
            </Vacio>
          )
        )}

        {grupos.enviadas.length > 0 && (
          <Grupo titulo="Enviadas">
            <ul className="divide-y overflow-hidden rounded-xl border">
              {grupos.enviadas.map((l) => (
                <FilaCoche key={l.id} l={l} puntos={datos.puntos} ahora={ahora} />
              ))}
            </ul>
          </Grupo>
        )}

        {grupos.aprobadas.length > 0 && (
          <Grupo titulo="Aprobadas">
            {grupos.aprobadas.length > 3 ? (
              <Collapsible open={verAprobadas} onOpenChange={setVerAprobadas} className="space-y-2">
                <CollapsibleTrigger asChild>
                  <Button variant="outline">{verAprobadas ? "Ocultar aprobadas" : `Ver aprobadas (${grupos.aprobadas.length})`}</Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="divide-y overflow-hidden rounded-xl border">
                    {grupos.aprobadas.map((l) => (
                      <FilaCoche key={l.id} l={l} puntos={datos.puntos} ahora={ahora} />
                    ))}
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            ) : (
              <ul className="divide-y overflow-hidden rounded-xl border">
                {grupos.aprobadas.map((l) => (
                  <FilaCoche key={l.id} l={l} puntos={datos.puntos} ahora={ahora} />
                ))}
              </ul>
            )}
          </Grupo>
        )}
      </div>
    );
  }

  return (
    <>
      <BandaSinConexion visible={!enLinea}>Sin conexión. Lo que ves puede no estar al día.</BandaSinConexion>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5 sm:py-6">
        <div className="space-y-1">
          <h1 ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
            {titulo}
          </h1>
          {resumen && <p className="text-sm text-muted-foreground">{resumen}</p>}
        </div>
        {/* Detrás del primer bloque: delante, `space-y-5` le pondría 20 px de más por arriba */}
        <p aria-live="polite" className="sr-only">
          {anuncio}
        </p>
        {grupos && grupos.total > 0 && <Progress value={(grupos.limpios / grupos.total) * 100} aria-label={resumen} />}
        {/* Solo el jefe, si hay: «3 limpiezas por revisar → Ir a revisar» (DISENO §2.1 y §11.5; sin pastilla, el número va en el texto) */}
        {porRevisar > 0 && (
          <Link
            to="/limpieza/revisar"
            className="group flex w-full items-center gap-3 rounded-xl border bg-muted/40 p-3 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">{textoPorRevisar(porRevisar)}</span>{" "}
            <span className="font-semibold underline-offset-2 group-hover:underline">Ir a revisar</span>
          </Link>
        )}
        {contenido}
      </main>
    </>
  );
};

export default EstaSemana;
