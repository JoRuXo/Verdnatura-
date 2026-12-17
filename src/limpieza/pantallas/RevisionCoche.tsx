import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { usePerfil } from "@/auth/sesion";
import {
  cabeceraRevision,
  codigoDeError,
  colaRevision,
  comentarioValido,
  contenidoRevision,
  distintivosDe,
  esPropia,
  estadoRevision,
  fechaLarga,
  MENSAJES,
  nombrePuntoRevision,
  posicionEnCola,
  siguienteEnCola,
  textoSinFoto,
  type FotoRevision,
  type Limpieza,
} from "../modelo";
import { urlFotoLimpieza } from "../fotos";
import { avisoArriba, DURACION_FALLO_MS } from "../avisos";
import { GUARDA_REVISION, useAprobacionesEnEspera, useCola, useEnLinea, useRevisar, useRevision } from "../useLimpieza";
import { AvisoError, AvisoSinRed, BandaSinConexion, Cargando, Distintivos, EnlaceVolver, FotoBorrada, FotoQueNoCarga } from "./comunes";
import { useEstadoFotos, useFocoEnFoto, type EstadoFoto, type Fotos } from "./useEstadoFotos";
import { usePieFijo } from "./usePieFijo";
import { ESPACIO_DURO } from "./anuncios";
import type { VueltaACola } from "./RevisionCola";
import { ALTO_DIALOGO, FINAL_SEGURO, TAMANO_VISOR } from "./zonasSeguras";

// Revisión de un coche (/limpieza/revisar/:limpiezaId): fotos grandes, Aprobar (con
// «Deshacer», D3) y Rechazar con comentario. Tras revisar se pasa sola a la siguiente.
// Diseño en docs/limpieza/DISENO.md §4.2, §4.3, §11.5 y §11.6; textos en TEXTOS.md §5.

const ID_MOTIVO = "revision-motivo";

// ---------------------------------------------------------------------------
// Fotos (carga, error y «Reintentar» en useEstadoFotos.ts)
// ---------------------------------------------------------------------------

const sinFoto = (e: EstadoFoto) => e === "error" || e === "pidiendo";

/** La imagen de una foto con su hueco de carga (`Skeleton`) para que la página no salte. */
function Imagen({ foto, alt, fotos, className, perezosa }: { foto: FotoRevision; alt: string; fotos: Fotos; className: string; perezosa?: boolean }) {
  const estado = fotos.estadoDe(foto.ruta);
  return (
    <>
      {estado === "cargando" && <Skeleton aria-hidden="true" className="absolute inset-0 rounded-none" />}
      <img
        key={urlFotoLimpieza(foto.ruta)}
        src={urlFotoLimpieza(foto.ruta)}
        alt={alt}
        width={1600}
        height={1200}
        decoding="async"
        loading={perezosa ? "lazy" : undefined}
        onLoad={() => fotos.poner(foto.ruta, "cargada")}
        onError={() => fotos.poner(foto.ruta, "error")}
        className={className}
      />
    </>
  );
}

const altDe = (foto: FotoRevision, l: Limpieza) => `${foto.punto.nombre}, ${l.coche.nombre}, ${fechaLarga(l.semana)}`;

/** Foto grande de la página: todo el hueco es un botón que la abre en el visor (DISENO §11.6). */
function FotoGrande({ foto, l, fotos, primera, onAmpliar }: { foto: FotoRevision; l: Limpieza; fotos: Fotos; primera: boolean; onAmpliar: (origen: HTMLElement) => void }) {
  const nombre = nombrePuntoRevision(foto.punto);
  const estado = fotos.estadoDe(foto.ruta);
  const boton = useFocoEnFoto(estado);
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{nombre}</h2>
      {sinFoto(estado) ? (
        <FotoQueNoCarga className="aspect-[4/3]" pidiendo={estado === "pidiendo"} punto={foto.punto.nombre} onReintentar={() => void fotos.reintentar(foto.ruta)} />
      ) : (
        <button
          ref={boton}
          type="button"
          onClick={(e) => onAmpliar(e.currentTarget)}
          aria-label={`Ampliar la foto de ${foto.punto.nombre}`}
          className="relative block w-full cursor-zoom-in overflow-hidden rounded-lg border bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Imagen foto={foto} alt={altDe(foto, l)} fotos={fotos} perezosa={!primera} className="aspect-[4/3] w-full object-contain" />
        </button>
      )}
    </section>
  );
}

/** Visor de fotos dentro de la app (DISENO §4.2 y §11.6): sin carrusel ni zoom propio; flechas y ← →. */
function Visor({ lista, indice, onIndice, onCerrar, origen, titulo, l, fotos }: {
  lista: FotoRevision[];
  indice: number | null;
  onIndice: (i: number) => void;
  onCerrar: () => void;
  origen: React.RefObject<HTMLElement | null>;
  /** Si la foto que lo abrió ya no está (no ha cargado), el foco va al título de la página. */
  titulo: React.RefObject<HTMLElement | null>;
  l: Limpieza;
  fotos: Fotos;
}) {
  const foto = indice === null ? null : lista[indice];
  const varias = lista.length > 1;
  const primera = indice === 0;
  const ultima = indice === lista.length - 1;
  const ir = (paso: number) => {
    if (indice === null) return;
    const i = indice + paso;
    if (i >= 0 && i < lista.length) onIndice(i);
  };
  // Las flechas de los extremos no se desactivan con `disabled`: tendrían el foco y se perdería
  const clase = "aria-disabled:pointer-events-none aria-disabled:opacity-50";
  return (
    <Dialog open={foto !== null} onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent
        // Con una sola foto no hay «Foto n de m»: sin descripción (si no, Radix avisa)
        {...(varias ? {} : { "aria-describedby": undefined })}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") ir(-1);
          else if (e.key === "ArrowRight") ir(1);
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          (origen.current?.isConnected ? origen.current : titulo.current)?.focus();
        }}
        className={`flex max-w-3xl flex-col gap-0 overflow-hidden overscroll-contain rounded-xl p-0 [&>button:last-child]:right-3 [&>button:last-child]:top-3 ${TAMANO_VISOR}`}
      >
        <header className="border-b px-5 pb-3 pt-4">
          <DialogTitle className="pr-14 text-xl font-semibold">{foto ? nombrePuntoRevision(foto.punto) : ""}</DialogTitle>
          {varias && indice !== null && (
            <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
              Foto {indice + 1} de {lista.length}
            </DialogDescription>
          )}
        </header>
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-white">
          {foto &&
            (sinFoto(fotos.estadoDe(foto.ruta)) ? (
              <FotoQueNoCarga className="m-4 w-full" pidiendo={fotos.estadoDe(foto.ruta) === "pidiendo"} punto={foto.punto.nombre} onReintentar={() => void fotos.reintentar(foto.ruta)} />
            ) : (
              <Imagen foto={foto} alt={altDe(foto, l)} fotos={fotos} className="h-auto max-h-[70dvh] w-full object-contain" />
            ))}
        </div>
        {varias && (
          <footer className="flex items-center justify-between gap-2 border-t px-5 py-3">
            <Button variant="outline" size="icon" aria-label="Foto anterior" aria-disabled={primera || undefined} className={clase} onClick={() => ir(-1)}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button variant="outline" size="icon" aria-label="Foto siguiente" aria-disabled={ultima || undefined} className={clase} onClick={() => ir(1)}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </footer>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Rechazo con comentario (TEXTOS §5.3)
// ---------------------------------------------------------------------------

function DialogoRechazo({ abierto, coche, propia, comentario, onComentario, error, guardando, onRechazar, onCerrar, origen }: {
  abierto: boolean;
  coche: string;
  /** La limpió quien la rechaza (solo la cuenta del creador): la corrige esa misma persona. */
  propia: boolean;
  comentario: string;
  onComentario: (texto: string) => void;
  error: string | null;
  guardando: boolean;
  onRechazar: () => void;
  onCerrar: () => void;
  origen: React.RefObject<HTMLElement | null>;
}) {
  const vacio = !comentarioValido(comentario);
  return (
    // Mientras se guarda no se cierra (ni con Escape): el resultado tiene que verse
    <Dialog open={abierto} onOpenChange={(a) => !a && !guardando && onCerrar()}>
      <DialogContent
        className={`max-w-md overflow-y-auto ${ALTO_DIALOGO}`}
        onCloseAutoFocus={(e) => {
          if (origen.current?.isConnected) {
            e.preventDefault();
            origen.current.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Rechazar la limpieza de {coche}</DialogTitle>
          <DialogDescription>
            {propia
              ? "Verás este comentario al abrir el coche, y podrás corregir la limpieza y volver a enviarla."
              : "El empleado verá este comentario y podrá corregir la limpieza y volver a enviarla."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!vacio && !guardando) onRechazar();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="rechazo-comentario">Qué hay que corregir</Label>
            <Textarea
              id="rechazo-comentario"
              value={comentario}
              onChange={(e) => onComentario(e.target.value)}
              maxLength={1000}
              placeholder="Por ejemplo: los cristales de la puerta siguen sucios."
              aria-describedby={vacio ? "rechazo-ayuda" : undefined}
              autoFocus
              // 16 px en el móvil: con menos, el iPhone amplía la página al escribir
              className="text-base md:text-sm"
            />
            {vacio && (
              <p id="rechazo-ayuda" className="text-xs text-muted-foreground">
                Escribe qué hay que corregir para poder rechazarla.
              </p>
            )}
          </div>
          {error && (
            <p role="alert" className="rounded-lg border border-peligro-borde bg-peligro-suave px-3 py-2 text-sm text-peligro-texto">
              No se ha rechazado. {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => !guardando && onCerrar()}
              aria-disabled={guardando || undefined}
              className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
            >
              Cancelar
            </Button>
            {/* Vacío: `disabled` (el foco está en el comentario). Guardando: `aria-disabled`, así no pierde el foco */}
            <Button
              type="submit"
              variant="destructive"
              disabled={vacio}
              aria-disabled={guardando || undefined}
              aria-describedby={vacio ? "rechazo-ayuda" : undefined}
              className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
            >
              {guardando && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Rechazar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------

function Revision({ limpiezaId }: { limpiezaId: string }) {
  const yo = usePerfil();
  const revision = useRevision(limpiezaId);
  const cola = useCola();
  const espera = useAprobacionesEnEspera();
  const enLinea = useEnLinea();
  const { aprobar, rechazar } = useRevisar(yo);
  const navigate = useNavigate();
  const location = useLocation();
  const h1 = useRef<HTMLHeadingElement>(null);
  const fotos = useEstadoFotos();
  const [anuncio, setAnuncio] = useState("");
  const [visor, setVisor] = useState<number | null>(null);
  const origenVisor = useRef<HTMLElement | null>(null);
  const [rechazando, setRechazando] = useState(false);
  // El comentario se conserva al cerrar el diálogo mientras siga abierta esta revisión (DISENO §4.2)
  const [comentario, setComentario] = useState("");
  const [errorRechazo, setErrorRechazo] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const botonRechazar = useRef<HTMLButtonElement>(null);
  const revisadaPorMi = useRef(false);

  // Un rechazo puede terminar cuando ya no se está aquí (atrás del navegador): entonces no se navega
  const montada = useRef(true);
  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
    };
  }, []);

  const datos = revision.data;
  const l = datos?.limpieza;
  const enviadasEnCola = cola.data ? colaRevision(cola.data, yo, espera).porRevisar : [];
  const posicion = posicionEnCola(enviadasEnCola, limpiezaId);
  const estado = l ? estadoRevision({ l, yo, enLinea, enEspera: espera.has(limpiezaId) }) : null;
  const conPie = !!estado && estado.bloqueo !== "revisada";
  const { pie, claseMain, estiloMain, clasePie } = usePieFijo(conPie);

  // Los botones aparecen en el mismo sitio que los del coche anterior: el segundo toque de un
  // doble clic (o una tecla repetida) no vale para este. No se desactivan: no parpadean ni pierden el foco.
  const botonesDesde = useRef<number | null>(null);
  useEffect(() => {
    if (conPie) botonesDesde.current ??= Date.now();
  }, [conPie]);
  const esIntencionado = (e: React.MouseEvent) =>
    e.detail <= 1 && botonesDesde.current !== null && Date.now() - botonesDesde.current >= GUARDA_REVISION.ms;

  // Foco en el título al llegar desde otra pantalla (también al pasar sola a la siguiente). Si
  // primero salió «No hay conexión», también cuando por fin carga: aquel título ya no está.
  const pantalla = revision.isLoading ? null : revision.isPending ? "sin-red" : "revision";
  const enfocada = useRef<string | null>(null);
  useEffect(() => {
    const antes = enfocada.current;
    if (!pantalla || antes === pantalla || antes === "revision") return;
    enfocada.current = pantalla;
    if (antes ? document.activeElement === document.body : location.key !== "default") h1.current?.focus();
  }, [pantalla, location.key]);

  // Si otro administrador la revisa mientras está abierta, se anuncia
  const estadoPrevio = useRef<string | null>(null);
  useEffect(() => {
    if (!l) return;
    const antes = estadoPrevio.current;
    estadoPrevio.current = l.estado;
    if (antes === "enviada" && l.estado !== "enviada" && !revisadaPorMi.current) {
      setAnuncio((previo) => {
        const texto = `${l.coche.nombre} ya revisado por otro administrador`;
        return previo === texto ? texto + ESPACIO_DURO : texto;
      });
    }
  }, [l]);

  /** Tras revisar, a la siguiente de la cola; si no queda ninguna, a la lista (con su estado vacío). */
  const irALaSiguiente = (siguiente: string | null) =>
    navigate(siguiente ? `/limpieza/revisar/${siguiente}` : "/limpieza/revisar", { replace: true, state: siguiente ? undefined : ({ desde: limpiezaId } satisfies VueltaACola) });

  /**
   * Al deshacer, de vuelta a este coche, esté donde esté el jefe (DISENO §4.3). Esta revisión ya
   * no está montada: `navigate` sigue valiendo (ruta absoluta), pero dónde está ahora solo lo
   * sabe la dirección. Desde otra revisión se sustituye, para no llenar el historial de coches.
   */
  const volverAlDeshecho = () => {
    const destino = `/limpieza/revisar/${limpiezaId}`;
    const ahora = window.location.pathname;
    if (ahora !== destino) navigate(destino, { replace: ahora.startsWith("/limpieza/revisar/") });
  };

  const alAprobar = (e: React.MouseEvent) => {
    if (!l || !estado?.puede || !esIntencionado(e)) return;
    const siguiente = siguienteEnCola(enviadasEnCola, l.id);
    revisadaPorMi.current = true;
    aprobar(l, volverAlDeshecho);
    irALaSiguiente(siguiente);
  };

  const alRechazar = async () => {
    if (!l || guardando || !comentarioValido(comentario)) return;
    const siguiente = siguienteEnCola(enviadasEnCola, l.id);
    setGuardando(true);
    setErrorRechazo(null);
    revisadaPorMi.current = true;
    try {
      await rechazar(l, comentario);
      if (!montada.current) return;
      setRechazando(false);
      irALaSiguiente(siguiente);
    } catch (e) {
      revisadaPorMi.current = false;
      const codigo = codigoDeError(e);
      const fallo = { ...avisoArriba(), duration: DURACION_FALLO_MS };
      if (!montada.current) {
        // El diálogo ya no está: el fallo se ve en un aviso, donde quiera que esté el jefe
        toast.error(`No se ha rechazado ${l.coche.nombre}. ${MENSAJES[codigo]}`, fallo);
      } else if (codigo === "reenviada") {
        // Es otro envío: se queda aquí para que mire las fotos nuevas (el comentario se conserva)
        setRechazando(false);
        toast.error(`No se ha rechazado ${l.coche.nombre}. ${MENSAJES[codigo]}`, fallo);
      } else if (codigo === "ya_revisada") {
        // Otro administrador se ha adelantado: la cola ya se está releyendo y se pasa a la siguiente
        setRechazando(false);
        toast.error(MENSAJES.ya_revisada, fallo);
        irALaSiguiente(siguiente);
      } else {
        setErrorRechazo(MENSAJES[codigo]);
      }
    } finally {
      setGuardando(false);
    }
  };

  const volver = <EnlaceVolver a="/limpieza/revisar" destino="Por revisar" state={{ desde: limpiezaId } satisfies VueltaACola} />;

  let contenido: React.ReactNode;
  if (revision.isLoading) {
    contenido = (
      <>
        <h1 ref={h1} tabIndex={-1} className="sr-only">
          Revisión del coche
        </h1>
        <Cargando />
      </>
    );
  } else if (revision.isError && revision.data === undefined) {
    // Si falla una relectura (tiempo real, volver a la app) pero ya hay datos, se siguen viendo
    contenido = (
      <>
        <h1 ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
          Revisión del coche
        </h1>
        <AvisoError accion="Volver a probar" onAccion={() => void revision.refetch()}>
          No se ha podido cargar la revisión. Vuelve a probar.
        </AvisoError>
      </>
    );
  } else if (datos === undefined) {
    // Sin red y sin nada en memoria: no se sabe si existe (mejora 12). Al volver la red carga sola
    contenido = (
      <>
        <h1 ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
          Revisión del coche
        </h1>
        <AvisoSinRed onReintentar={() => void revision.refetch()}>No hay conexión y no se puede abrir la revisión. Vuelve a probar cuando vuelva la red.</AvisoSinRed>
      </>
    );
  } else if (!l || !datos) {
    contenido = (
      <h1 ref={h1} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
        Esta limpieza no existe o no la puedes ver.
      </h1>
    );
  } else {
    const { fotos: lista, borradas, sinFoto: hechosSinFoto } = contenidoRevision(l, datos.puntos);
    const lineaSinFoto = textoSinFoto(hechosSinFoto);
    contenido = (
      <>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
              {l.coche.nombre}
            </h1>
            <span className="flex flex-wrap gap-1.5">
              <Distintivos lista={distintivosDe(l)} />
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{cabeceraRevision(l, datos.autor)}</p>
        </div>

        {estado?.bloqueo === "revisada" && (
          <div className="flex items-start gap-3 rounded-xl border bg-muted/40 p-3 text-sm">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{estado.texto}</p>
          </div>
        )}

        {lista.map((foto, i) => (
          <FotoGrande
            key={foto.punto.id}
            foto={foto}
            l={l}
            fotos={fotos}
            primera={i === 0}
            onAmpliar={(origen) => {
              origenVisor.current = origen;
              setVisor(i);
            }}
          />
        ))}
        {borradas.map((p) => (
          <section key={p.id} className="space-y-2">
            <h2 className="text-sm font-semibold text-muted-foreground">{nombrePuntoRevision(p)}</h2>
            <FotoBorrada className="aspect-[4/3]" />
          </section>
        ))}
        {lineaSinFoto && <p className="text-sm text-muted-foreground">{lineaSinFoto}</p>}

        <Visor lista={lista} indice={visor} onIndice={setVisor} onCerrar={() => setVisor(null)} origen={origenVisor} titulo={h1} l={l} fotos={fotos} />
        <DialogoRechazo
          abierto={rechazando}
          coche={l.coche.nombre}
          propia={esPropia(l, yo.id)}
          comentario={comentario}
          onComentario={setComentario}
          error={errorRechazo}
          guardando={guardando}
          onRechazar={() => void alRechazar()}
          onCerrar={() => {
            setRechazando(false);
            setErrorRechazo(null);
          }}
          origen={botonRechazar}
        />
      </>
    );
  }

  return (
    <>
      <BandaSinConexion visible={!enLinea}>Sin conexión. Lo que ves puede no estar al día.</BandaSinConexion>
      <main className={cn("mx-auto max-w-3xl space-y-5 px-4 pt-5 sm:pt-6", FINAL_SEGURO, claseMain)} style={estiloMain}>
        <div className="flex items-center justify-between gap-2">
          {volver}
          {posicion && (
            <p className="text-sm text-muted-foreground">
              {posicion.n} de {posicion.m}
            </p>
          )}
        </div>
        {/* Detrás del primer bloque: delante, `space-y-5` le pondría 20 px de más por arriba */}
        <p aria-live="polite" className="sr-only">
          {anuncio}
        </p>
        {contenido}
      </main>

      {conPie && estado && (
        <div ref={pie} className={clasePie}>
          <div className="mx-auto w-full max-w-3xl space-y-2 px-4 pt-3">
            {estado.texto && (
              <p id={ID_MOTIVO} className="text-sm text-muted-foreground">
                {estado.texto}
              </p>
            )}
            <div className="flex gap-2">
              <Button
                ref={botonRechazar}
                variant="outline"
                size="lg"
                className="flex-1 px-4"
                disabled={!estado.puede}
                aria-describedby={estado.texto ? ID_MOTIVO : undefined}
                onClick={(e) => {
                  if (!esIntencionado(e)) return;
                  setErrorRechazo(null);
                  setRechazando(true);
                }}
              >
                Rechazar
              </Button>
              <Button size="lg" className="flex-[2] px-4" disabled={!estado.puede} aria-describedby={estado.texto ? ID_MOTIVO : undefined} onClick={alAprobar}>
                {estado.bloqueo === "sin-conexion" ? "Sin conexión" : "Aprobar"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Una revisión por limpieza: al pasar a la siguiente se monta de nuevo (foco, comentario y fotos desde cero). */
const RevisionCoche = () => {
  const { limpiezaId = "" } = useParams();
  return <Revision key={limpiezaId} limpiezaId={limpiezaId} />;
};

export default RevisionCoche;
