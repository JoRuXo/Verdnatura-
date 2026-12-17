import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CircleCheck, CircleX, ImageOff, Loader2, Lock, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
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
import { nombreEn, tx, useIdioma } from "@/lib/idioma";
import { usePerfil } from "@/auth/sesion";
import {
  conMayuscula,
  cuando,
  cuandoConDia,
  distintivosDe,
  esSuya,
  estadoEnvio,
  fechaLarga,
  fotoBorrada,
  mensaje,
  mensajeDeError,
  progreso,
  sePuedeEditar,
  textoHechos,
  type Punto,
  type Resultado,
} from "../modelo";
import { urlFotoLimpieza } from "../fotos";
import { avisoArriba, DURACION_FALLO_MS } from "../avisos";
import {
  hayCambiosSinGuardar,
  hayGuardadosEnCurso,
  useEnLinea,
  useEnviar,
  useFicha,
  useOperaciones,
  useReasignable,
  type Operacion,
} from "../useLimpieza";
import { DibujoCoche } from "../ilustraciones/DibujoCoche";
import { AvisoError, AvisoSinRed, Banda, BandaSinConexion, Cargando, Distintivos, EnlaceVolver, FalloPunto, FotoQueNoCarga } from "./comunes";
import { useEstadoFotos, useFocoEnFoto, type Fotos } from "./useEstadoFotos";
import { ESPACIO_DURO } from "./anuncios";
import type { VueltaASemana } from "./EstaSemana";
import type { IdaDesdeHistorial, VueltaAHistorial } from "./Historial";
import { Listo } from "./Listo";
import { PasoAPaso } from "./PasoAPaso";
import { AvisoReasignar } from "./Reasignar";
import { FINAL_SEGURO, TAMANO_VISOR } from "./zonasSeguras";

// Ficha del coche (/limpieza/ficha/:limpiezaId). Si se puede editar, el paso a paso
// (PasoAPaso.tsx) y, al terminar, la pantalla verde (Listo.tsx). Si no (enviada, aprobada
// o de otra persona), la lista de puntos en solo lectura, que está en este archivo.
// Diseño en docs/limpieza/DISENO.md §3 y §14; textos en TEXTOS.md §4, §8, §9, §10 y §16.
// Cada toque se guarda al momento (no hay botón «Guardar»).

type PropsPunto = {
  punto: Punto;
  resultado: Resultado | undefined;
  op: Operacion | undefined;
  onReintentar: () => void;
};

/** Punto sin foto, en solo lectura. */
function PuntoCasilla({ punto, resultado, op, onReintentar }: PropsPunto) {
  const nombre = nombreEn(punto, useIdioma());
  return (
    <li>
      <label className="flex min-h-14 w-full items-center gap-3 px-4 py-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center">
          {/* El borde en lima oscuro llega a 4,9:1 sobre el fondo (el lima de relleno, 2,1:1: WCAG 1.4.11) */}
          <Checkbox checked={!!resultado?.hecho} disabled className="border-marca-lima-oscuro" />
        </span>
        <span className="font-medium">{nombre}</span>
      </label>
      {op?.estado === "error" && (
        <div className="px-4 pb-3">
          <FalloPunto op={op} punto={nombre} reintentar={onReintentar} />
        </div>
      )}
    </li>
  );
}

/** Punto que pide foto, en solo lectura: su miniatura abre la foto grande. `borrada`: se borró a los 90 días (solo si es seguro). */
function PuntoFoto({
  punto,
  resultado,
  op,
  onReintentar,
  fotos,
  borrada,
  onAmpliar,
}: PropsPunto & { fotos: Fotos; borrada: boolean; onAmpliar: (ruta: string, origen: HTMLElement) => void }) {
  const idioma = useIdioma();
  const nombre = nombreEn(punto, idioma);
  const ruta = resultado?.hecho ? resultado.rutaFoto : null;
  const carga = ruta ? fotos.estadoDe(ruta) : null;
  const sinCargar = carga === "error" || carga === "pidiendo";
  const botonFoto = useFocoEnFoto(carga);

  let miniatura: React.ReactNode = null;
  if (ruta && !sinCargar) {
    miniatura = (
      <button
        ref={botonFoto}
        type="button"
        onClick={(e) => onAmpliar(ruta, e.currentTarget)}
        aria-label={tx(idioma, `Ampliar la foto de ${nombre}`, `See the photo of ${nombre} bigger`)}
        className="h-16 w-16 shrink-0 cursor-zoom-in overflow-hidden rounded-md border bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <img
          src={urlFotoLimpieza(ruta)}
          alt={tx(idioma, `Foto de ${nombre}`, `Photo of ${nombre}`)}
          width={64}
          height={64}
          onLoad={() => fotos.poner(ruta, "cargada")}
          onError={() => fotos.poner(ruta, "error")}
          className="h-full w-full object-contain"
        />
      </button>
    );
  } else if (ruta || borrada) {
    // Foto que no carga (o sin enlace firmado) o foto borrada a los 90 días
    miniatura = (
      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border-2 border-dashed text-muted-foreground">
        {carga === "pidiendo" ? (
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <ImageOff className="h-4 w-4" aria-hidden="true" />
        )}
      </span>
    );
  }

  let linea = "";
  if (carga === "pidiendo") linea = tx(idioma, "Cargando…", "Loading…");
  else if (carga === "error") linea = tx(idioma, "No se ha podido cargar la foto.", "The photo could not be loaded.");
  else if (borrada) linea = tx(idioma, "Foto borrada a los 90 días", "Photo deleted after 90 days");
  // No pedía foto cuando se hizo, o no se puede saber: no se dice que se borró
  else if (!ruta && resultado?.hecho) linea = tx(idioma, "Hecho, sin foto", "Done, without a photo");
  else if (!ruta) linea = tx(idioma, "Pide foto", "Needs a photo");

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      {miniatura}
      <div className="min-w-0 flex-1">
        <p className="font-medium">{nombre}</p>
        {linea && <p className="text-sm text-muted-foreground">{linea}</p>}
      </div>
      {ruta && sinCargar && (
        <Button
          variant="outline"
          size="lg"
          className="basis-full aria-disabled:pointer-events-none aria-disabled:opacity-50 sm:basis-auto"
          onClick={() => void fotos.reintentar(ruta)}
          aria-disabled={carga === "pidiendo" || undefined}
          aria-label={tx(idioma, `Reintentar la foto de ${nombre}`, `Try the photo of ${nombre} again`)}
        >
          {tx(idioma, "Reintentar", "Try again")}
        </Button>
      )}
      {op?.estado === "error" && <FalloPunto op={op} punto={nombre} reintentar={onReintentar} />}
    </li>
  );
}

/** Al pasar de un coche al siguiente («Ir al siguiente») la ruta es la misma: con `key` empieza de cero. */
const FichaCoche = () => {
  const { limpiezaId = "" } = useParams();
  return <Ficha key={limpiezaId} limpiezaId={limpiezaId} />;
};

function Ficha({ limpiezaId }: { limpiezaId: string }) {
  const idioma = useIdioma();
  const yo = usePerfil();
  const ficha = useFicha(limpiezaId);
  const { ops, marcar, foto, reintentar, descartarFallo, olvidarFallosFinales } = useOperaciones(limpiezaId, yo.id);
  const enLinea = useEnLinea();
  const enviar = useEnviar(yo.id);
  const navigate = useNavigate();
  const location = useLocation();
  const historial = (location.state as IdaDesdeHistorial | null)?.historial;
  const h1 = useRef<HTMLHeadingElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [terminada, setTerminada] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const fotos = useEstadoFotos();
  const [fotoGrande, setFotoGrande] = useState<{ punto: string; ruta: string } | null>(null);
  const origenFoto = useRef<HTMLElement | null>(null);
  const [salida, setSalida] = useState<string | null>(null);
  const origenSalida = useRef<HTMLElement | null>(null);

  const datos = ficha.data;
  const l = datos?.limpieza;
  const puntos = useMemo(() => datos?.puntos ?? [], [datos]);
  const editable = !!l && sePuedeEditar(l, yo.id);
  // M5: el jefe puede reasignar una rechazada cuyo autor ya no tiene acceso
  const { reasignable, personas } = useReasignable(l, yo);

  // Lo que se ve: lo guardado y, encima, las casillas que se están guardando.
  // Si un guardado falla, el punto vuelve a su estado anterior (DISENO §3.4).
  const resultados = useMemo(() => {
    const porPunto = new Map((l?.resultados ?? []).map((r) => [r.puntoId, r]));
    for (const [puntoId, op] of ops) {
      if (op.tipo === "casilla" && op.estado === "guardando") {
        porPunto.set(puntoId, { puntoId, hecho: op.hecho, rutaFoto: porPunto.get(puntoId)?.rutaFoto ?? null });
      }
    }
    return [...porPunto.values()];
  }, [l, ops]);
  const porPunto = new Map(resultados.map((r) => [r.puntoId, r]));

  const envio = estadoEnvio({ editable, enLinea, guardando: hayGuardadosEnCurso(ops), puntos, resultados }, idioma);
  const { hechos, total } = progreso(puntos, resultados, l?.estado === "enviada" || l?.estado === "aprobada");
  const sinGuardar = hayCambiosSinGuardar(ops);
  // Mientras se envía sigue el paso a paso, aunque la base de datos ya diga que está enviada
  const pasoAPaso = editable || enviando;

  // Foco en el título al llegar desde otra pantalla. Si primero salió «Sin conexión», también
  // cuando por fin carga: aquel título ya no está.
  const pantalla = ficha.isLoading ? null : ficha.isPending ? "sin-red" : "ficha";
  const enfocada = useRef<string | null>(null);
  useEffect(() => {
    const antes = enfocada.current;
    if (!pantalla || antes === pantalla || antes === "ficha") return;
    enfocada.current = pantalla;
    if (antes ? document.activeElement === document.body : location.key !== "default") h1.current?.focus();
  }, [pantalla, location.key]);

  // Si el jefe la devuelve con la ficha abierta, la banda aparece sola y se anuncia
  const estadoPrevio = useRef<string | null>(null);
  useEffect(() => {
    if (!l) return;
    const antes = estadoPrevio.current;
    estadoPrevio.current = l.estado;
    if (antes && antes !== l.estado && l.estado === "rechazada") {
      setTerminada(false);
      const coche = nombreEn(l.coche, idioma);
      setAnuncio(
        l.revisadoPor === yo.id
          ? tx(idioma, `Has devuelto ${coche}. Mira el comentario.`, `You sent back ${coche}. Read the comment.`)
          : tx(idioma, `El jefe ha devuelto ${coche}. Mira el comentario.`, `The boss sent back ${coche}. Read the comment.`),
      );
    }
  }, [l, idioma, yo.id]);

  // Si la ficha cambia de forma sola (la devuelven, o la envían desde otro móvil), lo que
  // tenía el foco desaparece: al título. Si el foco está en otro sitio, no se toca.
  const formaPrevia = useRef<boolean | null>(null);
  useEffect(() => {
    if (!l) return;
    const antes = formaPrevia.current;
    formaPrevia.current = pasoAPaso;
    if (antes !== null && antes !== pasoAPaso && document.activeElement === document.body) h1.current?.focus();
  }, [l, pasoAPaso]);

  // Los fallos que no se pueden reintentar no se guardan al salir (salvo una foto con otra debajo)
  useEffect(() => () => olvidarFallosFinales(), [olvidarFallosFinales]);

  // Aviso al salir con algo sin guardar (DISENO §3.5): al cerrar o recargar…
  useEffect(() => {
    if (!sinGuardar) return;
    const alSalir = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", alSalir);
    return () => window.removeEventListener("beforeunload", alSalir);
  }, [sinGuardar]);

  // …y con cualquier enlace de la app («‹ Esta semana», el logo, la barra). El
  // botón atrás del móvil no se bloquea (trampa T1): lo empezado termina igual.
  useEffect(() => {
    if (!sinGuardar) return;
    const alPulsar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const enlace = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!enlace || enlace.target === "_blank") return;
      const url = new URL(enlace.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      origenSalida.current = enlace;
      setSalida(url.pathname + url.search + url.hash);
    };
    document.addEventListener("click", alPulsar, true);
    return () => document.removeEventListener("click", alPulsar, true);
  }, [sinGuardar]);

  // Un espacio duro al final cuando el texto se repite: si no, el lector no lo anuncia otra vez
  const anunciar = (texto: string) => setAnuncio((previo) => (previo === texto ? texto + ESPACIO_DURO : texto));
  const alMarcar = (p: Punto, hecho: boolean) => {
    const nombre = nombreEn(p, idioma);
    void marcar(p.id, hecho, (ok) => ok && anunciar(`${nombre}, ${hecho ? tx(idioma, "hecho", "done") : tx(idioma, "sin hacer", "not done")}`));
  };
  const alFoto = (p: Punto, archivo: File) => {
    const nombre = nombreEn(p, idioma);
    void foto(p.id, archivo, (ok, _codigo, otraFoto) => {
      if (!ok) return;
      // Ya había una más nueva (mejora 11; de otro móvil o de este): se ve lo que ha quedado y se dice una vez.
      // En un aviso (Sonner lo anuncia en su región polite): puede llegar con el empleado en otro paso o en otra pantalla
      if (otraFoto)
        toast(tx(idioma, `Foto de ${nombre}: ya había una más nueva y se ha quedado esa.`, `Photo of ${nombre}: a newer one was already saved, so we kept it.`), {
          ...avisoArriba(),
          duration: DURACION_FALLO_MS,
        });
      else anunciar(tx(idioma, `Foto de ${nombre} guardada`, `Photo of ${nombre} saved`));
    });
  };

  const alEnviar = async () => {
    if (!l || !envio.puede || enviando) return;
    setEnviando(true);
    setErrorEnvio(null);
    try {
      await enviar(l.id);
      setTerminada(true);
    } catch (e) {
      // Lo hecho no se toca: solo se relee para enseñar lo que hay en la base de datos
      setErrorEnvio(mensajeDeError(e, idioma));
      void ficha.refetch();
    } finally {
      setEnviando(false);
    }
  };

  // Desde el historial se vuelve al historial, con sus filtros (DISENO §6)
  const estaSemana = tx(idioma, "Esta semana", "This week");
  const salidaA =
    historial !== undefined
      ? { a: `/limpieza/historial${historial}`, destino: tx(idioma, "Historial", "History"), state: { desde: limpiezaId } satisfies VueltaAHistorial }
      : { a: "/limpieza", destino: estaSemana, state: { desde: limpiezaId } satisfies VueltaASemana };
  const tituloFicha = tx(idioma, "Ficha del coche", "Vehicle");

  let contenido: React.ReactNode;
  if (ficha.isLoading) {
    contenido = (
      <>
        <h1 ref={h1} tabIndex={-1} className="sr-only">
          {tituloFicha}
        </h1>
        <Cargando />
      </>
    );
  } else if (ficha.isError && ficha.data === undefined) {
    contenido = (
      <>
        <h1 ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
          {tituloFicha}
        </h1>
        <AvisoError accion={tx(idioma, "Volver a probar", "Try again")} onAccion={() => void ficha.refetch()}>
          {tx(idioma, "No se ha podido cargar el coche. Vuelve a probar.", "The vehicle could not be loaded. Try again.")}
        </AvisoError>
      </>
    );
  } else if (datos === undefined) {
    // Sin red y sin nada en memoria, la consulta espera en pausa: no se sabe si existe
    contenido = (
      <>
        <h1 ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
          {tituloFicha}
        </h1>
        <AvisoSinRed onReintentar={() => void ficha.refetch()}>
          {tx(idioma, "No hay conexión y no se puede abrir el coche. Vuelve a probar cuando vuelva la red.", "No connection, so the vehicle cannot be opened. Try again when the network is back.")}
        </AvisoSinRed>
      </>
    );
  } else if (!l) {
    contenido = (
      <div className="space-y-3">
        <h1 ref={h1} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
          {tx(idioma, "Esta limpieza no existe o no la puedes ver.", "This cleaning does not exist or you cannot see it.")}
        </h1>
        <Button asChild variant="outline">
          <Link to="/limpieza">{tx(idioma, "Volver a Esta semana", "Back to This week")}</Link>
        </Button>
      </div>
    );
  } else if (!pasoAPaso) {
    const suya = esSuya(l, yo.id);
    const abierta = l.estado === "pendiente" || l.estado === "rechazada";
    contenido = (
      <>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
              {nombreEn(l.coche, idioma)}
            </h1>
            <span className="flex flex-wrap gap-1.5">
              <Distintivos lista={distintivosDe(l)} />
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{conMayuscula(fechaLarga(l.semana, idioma))}</p>
        </div>

        <DibujoCoche ilustracion={l.coche.ilustracion} className="h-44 w-full rounded-[20px] p-2" />

        {l.estado === "rechazada" && (
          <Banda tono="peligro" icono={CircleX} nota>
            <p>{l.revisadoPor === yo.id ? tx(idioma, "La devolviste tú", "You sent it back") : tx(idioma, "El jefe la ha devuelto", "The boss sent it back")}</p>
            {l.comentario.trim() && <p className="font-semibold">«{l.comentario}»</p>}
          </Banda>
        )}
        {l.estado === "enviada" && (
          <Banda tono="neutra" icono={Send}>
            <p>
              {l.limpiadoEn && `${tx(idioma, "Enviada", "Sent")} ${cuando(l.limpiadoEn, undefined, idioma)}. `}
              {yo.propietario
                ? tx(idioma, "Ya la puedes revisar.", "You can review it now.")
                : tx(idioma, "Esperando revisión del jefe.", "Waiting for the boss to check it.")}
            </p>
          </Banda>
        )}
        {l.estado === "aprobada" && (
          <Banda tono="correcto" icono={CircleCheck}>
            <p>
              {tx(idioma, "Aprobada por el jefe", "Approved by the boss")}
              {l.revisadoEn ? ` ${cuandoConDia(l.revisadoEn, undefined, idioma)}` : ""}.
            </p>
          </Banda>
        )}
        {/* Solo el jefe, y solo en español */}
        {abierta && !suya && reasignable && (
          <div lang="es">
            <AvisoReasignar limpieza={l} personas={personas} yo={yo.id} onTerminar={() => h1.current?.focus()} />
          </div>
        )}
        {abierta && !suya && !reasignable && (
          <Banda tono="neutra" icono={Lock}>
            <p>{tx(idioma, "La limpió otra persona. No puedes cambiarla desde aquí.", "Another person cleaned it. You cannot change it here.")}</p>
          </Banda>
        )}

        <div className="space-y-1.5">
          <p className="text-sm text-muted-foreground">{textoHechos(hechos, total, idioma)}</p>
          <Progress value={total ? (hechos / total) * 100 : 0} aria-label={textoHechos(hechos, total, idioma)} />
        </div>

        {puntos.length > 0 ? (
          <ul className="divide-y overflow-hidden rounded-xl border">
            {puntos.map((p) => {
              const resultado = porPunto.get(p.id);
              const props: PropsPunto = { punto: p, resultado, op: ops.get(p.id), onReintentar: () => reintentar(p.id) };
              if (!p.pideFoto) return <PuntoCasilla key={p.id} {...props} />;
              return (
                <PuntoFoto
                  key={p.id}
                  {...props}
                  fotos={fotos}
                  borrada={fotoBorrada(l, p, resultado)}
                  onAmpliar={(ruta, origen) => {
                    origenFoto.current = origen;
                    setFotoGrande({ punto: nombreEn(p, idioma), ruta });
                  }}
                />
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{mensaje("sin_puntos", idioma)}</p>
        )}
      </>
    );
  }

  return (
    <>
      <BandaSinConexion visible={!enLinea}>
        {tx(
          idioma,
          "Sin conexión. Lo que marques se guarda cuando vuelva la red. No cierres la app.",
          "No connection. What you do is saved when the network is back. Do not close the app.",
        )}
      </BandaSinConexion>
      {/* Fuera de cada pantalla: si naciera con ella, su primer anuncio se podría perder */}
      <p aria-live="polite" className="sr-only">
        {anuncio}
      </p>
      {l && terminada ? (
        <Listo l={l} yo={yo} />
      ) : l && pasoAPaso ? (
        <PasoAPaso
          l={l}
          puntos={puntos}
          resultados={resultados}
          ops={ops}
          envio={envio}
          enviando={enviando}
          errorEnvio={errorEnvio}
          fotos={fotos}
          propietario={yo.propietario}
          h1={h1}
          salida={salidaA}
          onMarcar={alMarcar}
          onFoto={alFoto}
          onReintentar={reintentar}
          onDescartar={descartarFallo}
          onEnviar={() => void alEnviar()}
        />
      ) : (
        <main className={`mx-auto max-w-3xl space-y-5 px-4 pt-5 sm:pt-6 ${FINAL_SEGURO}`}>
          <EnlaceVolver {...salidaA} />
          {contenido}
        </main>
      )}

      {/* Foto grande dentro de la app (DISENO §11.6), con una sola foto: sin «Foto n de m» ni flechas */}
      <Dialog open={!!fotoGrande} onOpenChange={(abierto) => !abierto && setFotoGrande(null)}>
        <DialogContent
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            // Si la miniatura ya no está (la foto no ha cargado), al título
            e.preventDefault();
            (origenFoto.current?.isConnected ? origenFoto.current : h1.current)?.focus();
          }}
          className={`flex max-w-3xl flex-col gap-0 overflow-hidden overscroll-contain rounded-xl p-0 [&>button:last-child]:right-3 [&>button:last-child]:top-3 ${TAMANO_VISOR}`}
        >
          <header className="border-b px-5 pb-3 pt-4">
            <DialogTitle className="pr-14 text-xl font-semibold">{fotoGrande?.punto}</DialogTitle>
          </header>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-white">
            {fotoGrande && ["error", "pidiendo"].includes(fotos.estadoDe(fotoGrande.ruta)) ? (
              <FotoQueNoCarga
                className="m-4 w-full"
                pidiendo={fotos.estadoDe(fotoGrande.ruta) === "pidiendo"}
                punto={fotoGrande.punto}
                onReintentar={() => void fotos.reintentar(fotoGrande.ruta)}
              />
            ) : fotoGrande ? (
              <img
                onError={() => fotos.poner(fotoGrande.ruta, "error")}
                src={urlFotoLimpieza(fotoGrande.ruta)}
                alt={l ? `${fotoGrande.punto}, ${nombreEn(l.coche, idioma)}, ${fechaLarga(l.semana, idioma)}` : fotoGrande.punto}
                // Reserva el hueco mientras carga (las fotos salen a 1600 px y 4:3 del móvil, DISENO §11.6);
                // con `h-auto`, al cargar manda la proporción real de la foto
                width={1600}
                height={1200}
                className="h-auto max-h-[70dvh] w-full object-contain"
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={salida !== null} onOpenChange={(abierto) => !abierto && setSalida(null)}>
        <AlertDialogContent
          onCloseAutoFocus={(e) => {
            if (origenSalida.current?.isConnected) {
              e.preventDefault();
              origenSalida.current.focus();
            }
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{tx(idioma, "¿Salir sin guardar?", "Leave without saving?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tx(idioma, "Hay algo que todavía no se ha guardado. Si sales ahora, se puede perder.", "Something is not saved yet. If you leave now, it may be lost.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tx(idioma, "Seguir editando", "Stay here")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const destino = salida;
                setSalida(null);
                if (!destino) return;
                // Al volver a Esta semana o al historial, el foco vuelve a la fila de este coche
                if (destino === "/limpieza") navigate(destino, { state: { desde: limpiezaId } satisfies VueltaASemana });
                else if (destino.startsWith("/limpieza/historial")) navigate(destino, { state: { desde: limpiezaId } satisfies VueltaAHistorial });
                else navigate(destino);
              }}
            >
              {tx(idioma, "Salir sin guardar", "Leave without saving")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default FichaCoche;
