import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Check, ChevronRight, CircleX, ClipboardCheck, ClockAlert, Plus, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectorIdioma } from "@/components/SelectorIdioma";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { nombreEn, tx, useIdioma } from "@/lib/idioma";
import { usePerfil } from "@/auth/sesion";
import {
  agruparSemana,
  lineasTarjeta,
  nombreDistintivo,
  nombreFila,
  progreso,
  puntosDe,
  sePuedeEditar,
  textoPorRevisar,
  textoQuedan,
  type Limpieza,
  type Punto,
} from "../modelo";
import { useEnLinea, usePrepararSemana, useSemana } from "../useLimpieza";
import { usePorRevisar } from "../contador";
import { DibujoCoche } from "../ilustraciones/DibujoCoche";
import { AvisoAtencion, AvisoError, BandaSinConexion, Cargando, Vacio } from "./comunes";
import { ESPACIO_DURO } from "./anuncios";
import { FINAL_SEGURO } from "./zonasSeguras";

// Esta semana (/limpieza): qué coche toca y entrar en él con un toque.
// Diseño en docs/limpieza/DISENO.md §14.1 (y §2 para estados y orden); textos en TEXTOS.md §16.

/** Estado que deja la navegación al volver aquí (DISENO §8: el foco vuelve a la fila de ese coche). */
export type VueltaASemana = { desde?: string; enviada?: string } | null;

/** Línea de estado de una tarjeta, con palabras de todos los días (los distintivos se quedan en la ficha y el historial). */
function Estado({ icono: Icono, clase, children }: { icono: LucideIcon; clase: string; children: React.ReactNode }) {
  return (
    <p className={cn("flex items-center gap-1.5 font-semibold", clase)}>
      <Icono className="h-4 w-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

/** Un coche: toda la tarjeta es un enlace a su ficha, con el dibujo para reconocerlo sin leer (DISENO §14.1). */
function TarjetaCoche({ l, puntos, ahora }: { l: Limpieza; puntos: Punto[]; ahora: Date }) {
  const idioma = useIdioma();
  const { hechos, total } = progreso(puntosDe(l.cocheId, puntos), l.resultados);
  const { corregir, retrasado, martes, seguir, limpio } = lineasTarjeta(l, hechos, total, ahora, idioma);
  const idComentario = `comentario-${l.id}`;
  const conComentario = l.estado === "rechazada" && !!l.comentario.trim();

  return (
    <li>
      <Link
        to={`/limpieza/ficha/${l.id}`}
        data-limpieza={l.id}
        aria-label={nombreFila(l, hechos, total, ahora, idioma)}
        aria-describedby={conComentario ? idComentario : undefined}
        className={cn(
          "flex min-h-[104px] items-center gap-3 rounded-[20px] border-2 p-1.5 pr-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          limpio ? "border-correcto-borde bg-correcto-suave" : "bg-card hover:bg-accent",
        )}
      >
        <DibujoCoche ilustracion={l.coche.ilustracion} className="h-[92px] w-[38%] max-w-32 shrink-0 rounded-[14px] p-1" />
        <div className="min-w-0 flex-1 space-y-0.5 text-[15px]">
          <p className="break-words text-lg font-semibold leading-tight">{nombreEn(l.coche, idioma)}</p>
          {corregir && (
            <Estado icono={CircleX} clase="text-peligro-texto">
              {corregir}
            </Estado>
          )}
          {conComentario && (
            <p id={idComentario} className="line-clamp-2 text-peligro-texto">
              «{l.comentario}»
            </p>
          )}
          {retrasado && (
            <Estado icono={ClockAlert} clase="text-aviso-texto">
              {retrasado}
            </Estado>
          )}
          {martes && <p className="text-muted-foreground">{martes}</p>}
          {seguir && <p className="text-muted-foreground">{seguir}</p>}
          {limpio && <p className="font-semibold text-correcto-texto">{limpio}</p>}
        </div>
        {limpio ? (
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#3e7a1d] text-white">
            <Check className="h-5 w-5" strokeWidth={3} />
          </span>
        ) : (
          <ChevronRight className="h-7 w-7 shrink-0" aria-hidden="true" />
        )}
      </Link>
    </li>
  );
}

const Tarjetas = ({ lista, puntos, ahora }: { lista: Limpieza[]; puntos: Punto[]; ahora: Date }) => (
  <ul className="space-y-2.5">
    {lista.map((l) => (
      <TarjetaCoche key={l.id} l={l} puntos={puntos} ahora={ahora} />
    ))}
  </ul>
);

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{titulo}</h2>
      {children}
    </section>
  );
}

const EstaSemana = () => {
  const perfil = usePerfil();
  const yo = perfil.id;
  const idioma = useIdioma();
  const admin = perfil.rol === "admin";
  const porRevisar = usePorRevisar(perfil, admin);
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
    const cambios = datos.limpiezas.filter((l) => antes.has(l.id) && antes.get(l.id) !== l.estado).map((l) => `${nombreEn(l.coche, idioma)}: ${nombreDistintivo(l.estado, idioma).toLowerCase()}`);
    // Si el texto se repite, se añade un espacio duro para que el lector lo anuncie otra vez
    const texto = cambios.join(". ");
    if (texto) setAnuncio((previo) => (previo === texto ? texto + ESPACIO_DURO : texto));
  }, [datos, idioma]);

  // Lo que le queda a quien mira: una devuelta a otra persona sale en la lista, pero no la puede hacer
  const quedan = grupos?.porHacer.filter((l) => sePuedeEditar(l, yo)).length ?? 0;
  let titulo = tx(idioma, "Esta semana", "This week");
  let resumen = "";
  if (quedan > 0) {
    titulo = tx(idioma, "¿Cuál vas a limpiar?", "Which one will you clean?");
    resumen = textoQuedan(quedan, idioma);
  } else if (grupos && grupos.porHacer.length > 0) {
    titulo = tx(idioma, "No te queda nada por hacer", "Nothing left for you to do");
  } else if (grupos && grupos.total > 0) {
    titulo = tx(idioma, "¡Todo limpio!", "All clean!");
    resumen = tx(idioma, "No queda nada por hacer", "Nothing left to do");
  }
  const hayFilas = !!grupos && grupos.porHacer.length + grupos.enviadas.length + grupos.aprobadas.length > 0;
  // TEXTOS §3 y DISENO §2.3: solo si preparar_semana() ha fallado, no hay filas de este martes y hay coches
  // También si preparar_semana() no falló pero no ha creado nada (p. ej. falló la llamada tras un alta)
  const sinPreparar = !preparar.isFetching && !!grupos && !!datos && grupos.total === 0 && datos.cochesActivos > 0;

  const volverAProbar = tx(idioma, "Volver a probar", "Try again");
  let contenido: React.ReactNode;
  if (semana.isLoading) {
    contenido = <Cargando />;
  } else if (!datos || !grupos) {
    contenido = (
      <AvisoError accion={volverAProbar} onAccion={() => void semana.refetch()}>
        {tx(idioma, "No se ha podido cargar la semana. Vuelve a probar.", "This week could not be loaded. Try again.")}
      </AvisoError>
    );
  } else if (!hayFilas && datos.cochesActivos === 0) {
    contenido = (
      <Vacio titulo={tx(idioma, "Todavía no hay coches", "There are no vehicles yet")}>
        <p className="text-sm">
          {admin
            ? tx(idioma, "Da de alta los coches para empezar a limpiar.", "Add the vehicles to start cleaning.")
            : tx(idioma, "Los da de alta el jefe.", "The boss adds them.")}
        </p>
        {/* Solo el jefe: lleva a Gestión con el alta de coche abierta (DISENO §2.2) */}
        {admin && (
          <Button asChild className="mt-4 gap-2">
            <Link to="/limpieza/gestion?alta=coche">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {tx(idioma, "Añadir coche", "Add vehicle")}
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
          <AvisoAtencion accion={volverAProbar} onAccion={() => void preparar.refetch()}>
            {tx(idioma, "No se han preparado los coches de esta semana. Vuelve a probar.", "This week's vehicles are not ready. Try again.")}
          </AvisoAtencion>
        )}

        {grupos.porHacer.length > 0 && (
          <Grupo titulo={tx(idioma, "Por hacer", "To do")}>
            <Tarjetas lista={grupos.porHacer} puntos={datos.puntos} ahora={ahora} />
          </Grupo>
        )}

        {grupos.enviadas.length > 0 && (
          <Grupo titulo={tx(idioma, "Enviadas", "Sent")}>
            <Tarjetas lista={grupos.enviadas} puntos={datos.puntos} ahora={ahora} />
          </Grupo>
        )}

        {grupos.aprobadas.length > 0 && (
          <Grupo titulo={tx(idioma, "Aprobadas", "Approved")}>
            {grupos.aprobadas.length > 3 ? (
              <Collapsible open={verAprobadas} onOpenChange={setVerAprobadas} className="space-y-2">
                <CollapsibleTrigger asChild>
                  <Button variant="outline">
                    {verAprobadas
                      ? tx(idioma, "Ocultar aprobadas", "Hide approved")
                      : tx(idioma, `Ver aprobadas (${grupos.aprobadas.length})`, `See approved (${grupos.aprobadas.length})`)}
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <Tarjetas lista={grupos.aprobadas} puntos={datos.puntos} ahora={ahora} />
                </CollapsibleContent>
              </Collapsible>
            ) : (
              <Tarjetas lista={grupos.aprobadas} puntos={datos.puntos} ahora={ahora} />
            )}
          </Grupo>
        )}
      </div>
    );
  }

  return (
    <>
      <BandaSinConexion visible={!enLinea}>{tx(idioma, "Sin conexión. Lo que ves puede no estar al día.", "No connection. This may not be up to date.")}</BandaSinConexion>
      <main className={`mx-auto max-w-3xl space-y-5 px-4 pt-5 sm:pt-6 ${FINAL_SEGURO}`}>
        <SelectorIdioma />
        <div className="space-y-1">
          <h1 ref={h1} tabIndex={-1} className="text-[26px] font-bold leading-tight focus:outline-none">
            {titulo}
          </h1>
          {resumen && <p className="text-[17px] text-muted-foreground">{resumen}</p>}
        </div>
        {/* Detrás del primer bloque: delante, `space-y-5` le pondría 20 px de más por arriba */}
        <p aria-live="polite" className="sr-only">
          {anuncio}
        </p>
        {/* Solo el jefe, si hay: «3 limpiezas por revisar → Ir a revisar» (DISENO §2.1 y §11.5; sin pastilla, el número va en el texto) */}
        {porRevisar > 0 && (
          <Link
            to="/limpieza/revisar"
            className="group flex min-h-11 w-full items-center gap-3 rounded-xl border bg-muted/40 p-3 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">{textoPorRevisar(porRevisar, idioma)}</span>{" "}
            <span className="font-semibold underline-offset-2 group-hover:underline">{tx(idioma, "Ir a revisar", "Go to review")}</span>
          </Link>
        )}
        {contenido}
      </main>
    </>
  );
};

export default EstaSemana;
