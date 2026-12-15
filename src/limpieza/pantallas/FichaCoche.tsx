import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Camera, ChevronLeft, CircleAlert, CircleCheck, CircleX, ImageOff, Loader2, Lock, Send } from "lucide-react";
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
import { cn } from "@/lib/utils";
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
  MENSAJES,
  mensajeDeError,
  progreso,
  sePuedeEditar,
  type Punto,
  type Resultado,
} from "../modelo";
import { urlFotoLimpieza } from "../fotos";
import { avisoArriba } from "../avisos";
import {
  hayCambiosSinGuardar,
  hayGuardadosEnCurso,
  sePuedeReintentarOp,
  useEnLinea,
  useEnviar,
  useFicha,
  useOperaciones,
  useReasignable,
  type Operacion,
} from "../useLimpieza";
import { AvisoError, BandaSinConexion, Cargando, Distintivos, EnlaceVolver, FotoQueNoCarga } from "./comunes";
import { useEstadoFotos, useFocoEnFoto, type Fotos } from "./useEstadoFotos";
import { ESPACIO_DURO } from "./anuncios";
import type { VueltaASemana } from "./EstaSemana";
import type { IdaDesdeHistorial, VueltaAHistorial } from "./Historial";
import { AvisoReasignar } from "./Reasignar";

// Ficha del coche (/limpieza/ficha/:limpiezaId): completar los puntos y «Marcar como limpio».
// Diseño en docs/limpieza/DISENO.md §3 y §11; textos en TEXTOS.md §4, §8, §9 y §10.
// Cada toque se guarda al momento (no hay botón «Guardar»).

const ID_FALTA = "limpieza-falta";

/**
 * «‹ Esta semana»: lleva el id para que el foco vuelva a la fila de este coche. Si se
 * llegó desde el historial, «‹ Historial», con sus filtros (DISENO §6).
 */
function Volver({ limpiezaId, historial }: { limpiezaId: string; historial?: string }) {
  if (historial !== undefined) {
    return <EnlaceVolver a={`/limpieza/historial${historial}`} destino="Historial" state={{ desde: limpiezaId } satisfies VueltaAHistorial} />;
  }
  return (
    <Link
      to="/limpieza"
      state={{ desde: limpiezaId } satisfies VueltaASemana}
      aria-label="Volver a Esta semana"
      className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      Esta semana
    </Link>
  );
}

/** Banda de estado de la ficha (DISENO §11.5). */
function Banda({ tono, icono: Icono, children, nota }: { tono: "peligro" | "correcto" | "neutra"; icono: typeof Send; children: React.ReactNode; nota?: boolean }) {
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
 * Texto de un fallo de guardado: «vuelve a probar» si se puede reintentar (la red o
 * algo pasajero) y, si no, el motivo traducido (también «desconocido» tras los intentos).
 */
const textoFallo = (op: Operacion, foto: boolean) =>
  sePuedeReintentarOp(op) ? (foto ? "No se ha subido la foto." : "No se ha guardado. Vuelve a probar.") : MENSAJES[op.codigo ?? "desconocido"];

function Fallo({ texto, reintentar, nombreReintentar }: { texto: string; reintentar?: () => void; nombreReintentar: string }) {
  const boton = useRef<HTMLButtonElement>(null);
  // Si el botón de la foto desaparece al fallar la subida, el foco se habría perdido
  // (iría al cuerpo de la página): se deja en «Reintentar». Si el foco está en otro sitio, no se toca.
  useEffect(() => {
    const activo = document.activeElement;
    if (!activo || activo === document.body) boton.current?.focus();
  }, []);
  return (
    <div className="flex basis-full flex-wrap items-center gap-3">
      <p role="alert" className="flex flex-1 items-start gap-2 text-sm text-peligro-texto">
        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {texto}
      </p>
      {reintentar && (
        <Button ref={boton} variant="outline" size="lg" onClick={reintentar} aria-label={nombreReintentar}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

type PropsPunto = {
  punto: Punto;
  resultado: Resultado | undefined;
  op: Operacion | undefined;
  fotos: Fotos;
  /** Tuvo foto y se borró a los 90 días (solo si es seguro). */
  borrada: boolean;
  editable: boolean;
  onMarcar: (hecho: boolean) => void;
  onFoto: (archivo: File) => void;
  onReintentar: () => void;
  onAmpliar: (ruta: string, origen: HTMLElement) => void;
};

/** Punto sin foto: toda la fila es la casilla (mínimo 56 px). */
function PuntoCasilla({ punto, resultado, op, editable, onMarcar, onReintentar }: PropsPunto) {
  const guardando = op?.tipo === "casilla" && op.estado === "guardando";
  const fallo = op?.tipo === "casilla" && op.estado === "error" ? op : null;
  return (
    <li>
      <label className={cn("flex min-h-14 w-full items-center gap-3 px-4 py-3", editable && !guardando && "cursor-pointer")}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center">
          {/* Mientras guarda no se desactiva (`aria-busy` e ignora el toque): un botón que se desactiva pierde
              el foco y quien usa el teclado tendría que volver a buscar la casilla. El borde en lima oscuro
              llega a 4,9:1 sobre el fondo (el lima de relleno, 2,1:1: WCAG 1.4.11). */}
          <Checkbox
            checked={!!resultado?.hecho}
            disabled={!editable}
            aria-busy={guardando || undefined}
            onCheckedChange={(v) => !guardando && onMarcar(v === true)}
            className="border-marca-lima-oscuro"
          />
        </span>
        <span className="font-medium">{punto.nombre}</span>
      </label>
      {fallo && (
        <div className="px-4 pb-3">
          <Fallo
            texto={textoFallo(fallo, false)}
            reintentar={sePuedeReintentarOp(fallo) ? onReintentar : undefined}
            nombreReintentar={`Reintentar ${punto.nombre}`}
          />
        </div>
      )}
    </li>
  );
}

/** Punto que pide foto: la foto lo marca, no hay casilla aparte (DISENO §3.2). */
function PuntoFoto({ punto, resultado, op, fotos, borrada, editable, onFoto, onReintentar, onAmpliar }: PropsPunto) {
  const camara = useRef<HTMLInputElement>(null);
  const opFoto = op?.tipo === "foto" ? op : null;
  const ruta = resultado?.hecho ? resultado.rutaFoto : null;
  const url = ruta ? urlFotoLimpieza(ruta) : "";
  const hecho = !!ruta;
  // Con una foto nueva en curso se ve esa: la guardada no importa
  const carga = ruta && !opFoto ? fotos.estadoDe(ruta) : null;
  const sinCargar = carga === "error" || carga === "pidiendo";
  const botonFoto = useFocoEnFoto(carga);

  const botonCamara = editable && (
    <Button
      variant="outline"
      size="lg"
      className="basis-full gap-2 aria-disabled:pointer-events-none aria-disabled:opacity-50 sm:basis-auto"
      onClick={() => opFoto?.estado !== "subiendo" && camara.current?.click()}
      aria-disabled={opFoto?.estado === "subiendo" || undefined}
      aria-label={`${hecho ? "Repetir foto" : "Hacer foto"} de ${punto.nombre}`}
    >
      <Camera className="h-4 w-4" aria-hidden="true" />
      {hecho ? "Repetir foto" : "Hacer foto"}
    </Button>
  );

  let miniatura: React.ReactNode = null;
  if (opFoto) {
    miniatura = (
      <span className="h-16 w-16 shrink-0 overflow-hidden rounded-md border bg-white">
        <img src={opFoto.vista} alt="" width={64} height={64} className={cn("h-full w-full object-contain", opFoto.estado === "subiendo" && "opacity-60")} />
      </span>
    );
  } else if (ruta && !sinCargar) {
    miniatura = (
      <button
        ref={botonFoto}
        type="button"
        onClick={(e) => onAmpliar(ruta, e.currentTarget)}
        aria-label={`Ampliar la foto de ${punto.nombre}`}
        className="h-16 w-16 shrink-0 cursor-zoom-in overflow-hidden rounded-md border bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <img src={url} alt={`Foto de ${punto.nombre}`} width={64} height={64} onLoad={() => fotos.poner(ruta, "cargada")} onError={() => fotos.poner(ruta, "error")} className="h-full w-full object-contain" />
      </button>
    );
  } else if (hecho || borrada) {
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

  let linea: React.ReactNode = null;
  if (opFoto?.estado === "subiendo") {
    linea = (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Subiendo foto…
      </p>
    );
  } else if (sinCargar) {
    linea = <p className="text-sm text-muted-foreground">{carga === "pidiendo" ? "Cargando…" : "No se ha podido cargar la foto."}</p>;
  } else if (borrada) {
    // Si hay que corregirla (rechazada o pendiente antigua), el punto vuelve a faltar: se dice qué hacer
    linea = <p className="text-sm text-muted-foreground">{editable ? "Foto borrada a los 90 días. Hazla otra vez." : "Foto borrada a los 90 días"}</p>;
  } else if (!hecho && !editable && resultado?.hecho) {
    // No pedía foto cuando se hizo, o no se puede saber: no se dice que se borró
    linea = <p className="text-sm text-muted-foreground">Hecho, sin foto</p>;
  } else if (!hecho) {
    linea = <p className="text-sm text-muted-foreground">Pide foto</p>;
  }

  const fallo = opFoto?.estado === "error" ? opFoto : null;
  const reintentable = !!fallo && sePuedeReintentarOp(fallo);

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      {miniatura}
      <div className="min-w-0 flex-1">
        <p className="font-medium">{punto.nombre}</p>
        {linea}
      </div>
      {ruta && sinCargar && (
        <Button
          variant="outline"
          size="lg"
          className="basis-full aria-disabled:pointer-events-none aria-disabled:opacity-50 sm:basis-auto"
          onClick={() => void fotos.reintentar(ruta)}
          aria-disabled={carga === "pidiendo" || undefined}
          aria-label={`Reintentar la foto de ${punto.nombre}`}
        >
          Reintentar
        </Button>
      )}
      {/* «Hacer foto» o «Repetir foto» siempre a mano, también tras un fallo: se puede hacer otra */}
      {botonCamara}
      {fallo && (
        <Fallo texto={textoFallo(fallo, true)} reintentar={reintentable ? onReintentar : undefined} nombreReintentar={`Reintentar la foto de ${punto.nombre}`} />
      )}
      {editable && (
        <input
          ref={camara}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          data-punto={punto.id}
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            e.target.value = "";
            if (archivo) onFoto(archivo);
          }}
        />
      )}
    </li>
  );
}

const FichaCoche = () => {
  const { limpiezaId = "" } = useParams();
  const yo = usePerfil();
  const ficha = useFicha(limpiezaId);
  const { ops, marcar, foto, reintentar, olvidarFallosFinales } = useOperaciones(limpiezaId, yo.id);
  const enLinea = useEnLinea();
  const enviar = useEnviar(yo.id);
  const navigate = useNavigate();
  const location = useLocation();
  const historial = (location.state as IdaDesdeHistorial | null)?.historial;
  const h1 = useRef<HTMLHeadingElement>(null);
  const [enviando, setEnviando] = useState(false);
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

  const envio = estadoEnvio({ editable, enLinea, guardando: hayGuardadosEnCurso(ops), puntos, resultados });
  const { hechos, total } = progreso(puntos, resultados, l?.estado === "enviada" || l?.estado === "aprobada");
  const sinGuardar = hayCambiosSinGuardar(ops);

  // Foco en el título al llegar desde otra pantalla
  const enfocada = useRef(false);
  useEffect(() => {
    if (ficha.isLoading || enfocada.current) return;
    enfocada.current = true;
    if (location.key !== "default") h1.current?.focus();
  }, [ficha.isLoading, location.key]);

  // Si el jefe la devuelve con la ficha abierta, la banda aparece sola y se anuncia
  const estadoPrevio = useRef<string | null>(null);
  useEffect(() => {
    if (!l) return;
    const antes = estadoPrevio.current;
    estadoPrevio.current = l.estado;
    if (antes && antes !== l.estado && l.estado === "rechazada") {
      setAnuncio(`El jefe ha devuelto ${l.coche.nombre}. Mira el comentario.`);
    }
  }, [l]);

  // Los fallos que no se pueden reintentar no se guardan al salir: no hay nada que perder
  useEffect(() => () => olvidarFallosFinales(), [olvidarFallosFinales]);

  // La barra fija no tapa el elemento con foco al tabular (DISENO §8). `scroll-pb-36` es el
  // valor de partida; en cuanto se mide la barra (crece con el aviso de «Falta», el error de
  // envío y el texto grande) se usa su alto real.
  const pie = useRef<HTMLDivElement>(null);
  const [altoPie, setAltoPie] = useState(0);
  useEffect(() => {
    const el = pie.current;
    if (!el || typeof ResizeObserver === "undefined") {
      setAltoPie(0);
      return;
    }
    const medir = () => setAltoPie(Math.ceil(el.getBoundingClientRect().height));
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [editable]); // la barra solo existe si se puede editar
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("scroll-pb-36");
    if (altoPie > 0) html.style.scrollPaddingBottom = `${altoPie + 16}px`;
    return () => {
      html.classList.remove("scroll-pb-36");
      html.style.scrollPaddingBottom = "";
    };
  }, [altoPie]);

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
    void marcar(p.id, hecho, (ok) => ok && anunciar(`${p.nombre}, ${hecho ? "hecho" : "sin hacer"}`));
  };
  const alFoto = (p: Punto, archivo: File) => {
    void foto(p.id, archivo, (ok) => ok && anunciar(`Foto de ${p.nombre} guardada`));
  };

  const alEnviar = async () => {
    if (!l || !envio.puede || enviando) return;
    setEnviando(true);
    setErrorEnvio(null);
    try {
      await enviar(l.id);
      toast.success(`${l.coche.nombre} enviado al jefe`, avisoArriba());
      navigate("/limpieza", { state: { enviada: l.id } satisfies VueltaASemana });
    } catch (e) {
      // Lo hecho no se toca: solo se relee para enseñar lo que hay en la base de datos
      setErrorEnvio(mensajeDeError(e));
      void ficha.refetch();
    } finally {
      setEnviando(false);
    }
  };

  let contenido: React.ReactNode;
  if (ficha.isLoading) {
    contenido = (
      <>
        <h1 ref={h1} tabIndex={-1} className="sr-only">
          Ficha del coche
        </h1>
        <Cargando />
      </>
    );
  } else if (ficha.isError && ficha.data === undefined) {
    contenido = (
      <>
        <h1 ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
          Ficha del coche
        </h1>
        <AvisoError accion="Volver a probar" onAccion={() => void ficha.refetch()}>
          No se ha podido cargar el coche. Vuelve a probar.
        </AvisoError>
      </>
    );
  } else if (!l) {
    contenido = (
      <div className="space-y-3">
        <h1 ref={h1} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
          Esta limpieza no existe o no la puedes ver.
        </h1>
        <Button asChild variant="outline">
          <Link to="/limpieza">Volver a Esta semana</Link>
        </Button>
      </div>
    );
  } else {
    const suya = esSuya(l, yo.id);
    const abierta = l.estado === "pendiente" || l.estado === "rechazada";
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
          <p className="text-sm text-muted-foreground">{conMayuscula(fechaLarga(l.semana))}</p>
        </div>

        {l.estado === "rechazada" && (
          <Banda tono="peligro" icono={CircleX} nota>
            <p>El jefe la ha devuelto</p>
            {l.comentario.trim() && <p className="font-semibold">«{l.comentario}»</p>}
            {editable && <p>Corrige lo que indica y vuelve a enviarla.</p>}
          </Banda>
        )}
        {l.estado === "enviada" && (
          <Banda tono="neutra" icono={Send}>
            <p>{l.limpiadoEn ? `Enviada ${cuando(l.limpiadoEn)}. ` : ""}Esperando revisión del jefe.</p>
          </Banda>
        )}
        {l.estado === "aprobada" && (
          <Banda tono="correcto" icono={CircleCheck}>
            <p>Aprobada por el jefe{l.revisadoEn ? ` ${cuandoConDia(l.revisadoEn)}` : ""}.</p>
          </Banda>
        )}
        {abierta && !suya && reasignable && <AvisoReasignar limpieza={l} personas={personas} yo={yo.id} onTerminar={() => h1.current?.focus()} />}
        {abierta && !suya && !reasignable && (
          <Banda tono="neutra" icono={Lock}>
            <p>La limpió otra persona. No puedes cambiarla desde aquí.</p>
          </Banda>
        )}

        <div className="space-y-1.5">
          <p className="text-sm text-muted-foreground">
            {hechos} de {total} hechos
          </p>
          <Progress value={total ? (hechos / total) * 100 : 0} aria-label={`${hechos} de ${total} hechos`} />
        </div>

        {puntos.length > 0 ? (
          <ul className="divide-y overflow-hidden rounded-xl border">
            {puntos.map((p) => {
              const props: PropsPunto = {
                punto: p,
                resultado: porPunto.get(p.id),
                op: ops.get(p.id),
                fotos,
                borrada: fotoBorrada(l, p, porPunto.get(p.id)),
                editable,
                onMarcar: (hecho) => alMarcar(p, hecho),
                onFoto: (archivo) => alFoto(p, archivo),
                onReintentar: () => reintentar(p.id),
                onAmpliar: (ruta, origen) => {
                  origenFoto.current = origen;
                  setFotoGrande({ punto: p.nombre, ruta });
                },
              };
              return p.pideFoto ? <PuntoFoto key={p.id} {...props} /> : <PuntoCasilla key={p.id} {...props} />;
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{MENSAJES.sin_puntos}</p>
        )}
      </>
    );
  }

  const conPie = editable;

  return (
    <>
      <BandaSinConexion visible={!enLinea}>Sin conexión. Lo que marques se guarda cuando vuelva la red. No cierres la app.</BandaSinConexion>
      {/* El hueco de abajo es el alto real de la barra fija (8 rem hasta medirla). Se repite en `sm:` porque
          `sm:py-6` pisaría el `pb` en pantallas anchas (móvil en horizontal) y la última fila quedaría tapada. */}
      <main
        className={cn("mx-auto max-w-3xl space-y-5 px-4 py-5 sm:py-6", conPie && "pb-[var(--alto-pie,8rem)] sm:pb-[var(--alto-pie,8rem)]")}
        style={conPie && altoPie > 0 ? ({ "--alto-pie": `${altoPie + 24}px` } as React.CSSProperties) : undefined}
      >
        <Volver limpiezaId={limpiezaId} historial={historial} />
        {/* Detrás del primer bloque: delante, `space-y-5` le pondría 20 px de más por arriba */}
        <p aria-live="polite" className="sr-only">
          {anuncio}
        </p>
        {contenido}
      </main>

      {conPie && (
        <div
          ref={pie}
          className="fixed inset-x-0 bottom-0 z-20 border-t bg-card pb-[max(env(safe-area-inset-bottom),12px)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
        >
          <div className="mx-auto w-full max-w-3xl space-y-2 px-4 pt-3">
            {errorEnvio && (
              <p role="alert" className="rounded-lg border border-peligro-borde bg-peligro-suave px-3 py-2 text-sm text-peligro-texto">
                {errorEnvio}
              </p>
            )}
            {envio.texto && (
              <p id={ID_FALTA} className="text-sm text-muted-foreground">
                {envio.texto}
              </p>
            )}
            {/* Al enviar, `aria-disabled` y no `disabled`: si el envío falla, el foco sigue en el botón */}
            <Button
              size="lg"
              className="w-full aria-disabled:pointer-events-none aria-disabled:opacity-50"
              disabled={!envio.puede}
              aria-disabled={enviando || undefined}
              aria-describedby={envio.texto ? ID_FALTA : undefined}
              onClick={() => void alEnviar()}
            >
              {enviando ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Enviando…
                </>
              ) : envio.bloqueo === "sin-conexion" ? (
                "Sin conexión"
              ) : (
                "Marcar como limpio"
              )}
            </Button>
          </div>
        </div>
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
          className="flex max-h-[92dvh] w-[calc(100vw-1rem)] max-w-3xl flex-col gap-0 overflow-hidden overscroll-contain rounded-xl p-0 sm:max-h-[88dvh] [&>button:last-child]:right-3 [&>button:last-child]:top-3"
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
                alt={l ? `${fotoGrande.punto}, ${l.coche.nombre}, ${fechaLarga(l.semana)}` : fotoGrande.punto}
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
            <AlertDialogTitle>¿Salir sin guardar?</AlertDialogTitle>
            <AlertDialogDescription>Hay algo que todavía no se ha guardado. Si sales ahora, se puede perder.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir editando</AlertDialogCancel>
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
              Salir sin guardar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default FichaCoche;
