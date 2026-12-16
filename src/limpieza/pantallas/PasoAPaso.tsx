import { forwardRef, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Camera, Check, ChevronLeft, ChevronRight, CircleCheck, History, ImageOff, Loader2, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { IDIOMAS, nombreEn, tx, useIdioma, type Idioma } from "@/lib/idioma";
import { fotoBorrada, fotoDeAntes, pasoInicial, puntoCompleto, retrasadoDe, siguientePaso, type estadoEnvio, type Limpieza, type Punto, type Resultado } from "../modelo";
import { urlFotoLimpieza } from "../fotos";
import { GUARDA_PASO, sePuedeReintentarOp, type Operacion } from "../useLimpieza";
import { ayudaDe } from "../ilustraciones/catalogo";
import { DibujoCoche } from "../ilustraciones/DibujoCoche";
import { FalloPunto, FotoQueNoCarga } from "./comunes";
import { GRANDE, REDONDO, SEGUNDO, TITULO } from "./clasesPaso";
import { Repaso } from "./Repaso";
import { useAltoCabecera } from "./useAltoCabecera";
import { useFocoEnFoto, type Fotos } from "./useEstadoFotos";

// Ficha de un coche que se puede editar: un punto por pantalla, con su dibujo y un solo
// botón grande, y al final un repaso con «He terminado». Pensada para usarse sin experiencia
// previa. Diseño en docs/limpieza/DISENO.md §14; textos en TEXTOS.md §16.
// Cada paso se guarda al momento y sin esperar: los guardados viven en useLimpieza.ts.

/** `desdeRepaso`: se abrió tocándolo en el repaso, y «Atrás» vuelve allí. */
type Vista =
  | { tipo: "paso"; punto: string; desdeRepaso?: boolean }
  | { tipo: "foto"; punto: string; desdeRepaso?: boolean; url: string }
  | { tipo: "repaso" };

const ID_PASO = "limpieza-paso";
const ESPERA_VOZ_MS = 150;

export type PropsPasoAPaso = {
  l: Limpieza;
  puntos: Punto[];
  /** Lo guardado y, encima, las casillas que se están guardando. */
  resultados: Resultado[];
  ops: ReadonlyMap<string, Operacion>;
  envio: ReturnType<typeof estadoEnvio>;
  enviando: boolean;
  errorEnvio: string | null;
  fotos: Fotos;
  /** La cuenta del creador, que revisa también las suyas: no tiene que avisar a nadie. */
  propietario: boolean;
  h1: React.RefObject<HTMLHeadingElement>;
  /** A dónde lleva «Atrás» desde la primera pantalla. */
  salida: { a: string; destino: string; state: unknown };
  onMarcar: (p: Punto, hecho: boolean) => void;
  onFoto: (p: Punto, archivo: File) => void;
  onReintentar: (puntoId: string) => void;
  /** Olvida la foto que no se pudo subir: vale la que ya estaba guardada. */
  onDescartar: (puntoId: string) => void;
  onEnviar: () => void;
};

export function PasoAPaso(props: PropsPasoAPaso) {
  const { l, puntos, resultados, ops, h1 } = props;
  const porPunto = new Map(resultados.map((r) => [r.puntoId, r]));
  // Una foto que está subiendo cuenta como hecha (no se espera a la red). Una que ha fallado, no,
  // aunque quede guardada la de antes: si no, se enviaría la foto vieja sin darse cuenta.
  const hecho = (p: Punto) => {
    const op = ops.get(p.id);
    if (op?.estado === "error") return false;
    return op?.tipo === "foto" || puntoCompleto(p, porPunto.get(p.id));
  };
  // Vale para enviar, pero es la que vio el jefe: no se enseña como «Hecho»
  const deAntes = (p: Punto) => !ops.has(p.id) && fotoDeAntes(l, p, porPunto.get(p.id));

  const [vista, setVista] = useState<Vista>(() => {
    const punto = pasoInicial(l.estado, puntos, hecho);
    return punto ? { tipo: "paso", punto } : { tipo: "repaso" };
  });
  // Si se entró directamente en el repaso, «Atrás» sale: no obliga a deshacer el camino paso a paso
  const [entroEnRepaso] = useState(vista.tipo === "repaso");
  const camara = useRef<HTMLInputElement>(null);

  // Si el jefe quita el punto mientras se está en él, al repaso
  const i = vista.tipo === "repaso" ? -1 : puntos.findIndex((p) => p.id === vista.punto);
  const p = i < 0 ? null : puntos[i];
  const desdeRepaso = vista.tipo !== "repaso" && !!vista.desdeRepaso;
  const url = vista.tipo === "foto" ? vista.url : null;

  // La foto recién hecha se enseña desde el móvil: ni espera a que suba ni se vuelve a bajar
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL?.(url);
  }, [url]);

  // Al cambiar de pantalla, el foco (y el lector de pantalla) va al título nuevo
  const clave = p ? `${vista.tipo}/${p.id}/${url ?? ""}` : "repaso";
  const anterior = useRef(clave);
  const desde = useRef(Date.now());
  useEffect(() => {
    if (anterior.current === clave) return;
    anterior.current = clave;
    desde.current = Date.now();
    h1.current?.focus();
  }, [clave, h1]);
  /** El segundo toque de un doble toque caería en la pantalla siguiente: no hace nada. */
  const enGuarda = () => Date.now() - desde.current < GUARDA_PASO.ms;
  const conGuarda = (hacer: () => void) => () => {
    if (!enGuarda()) hacer();
  };
  // En la primera pantalla «Atrás» es un enlace: se para en `window`, antes de que la ficha
  // pregunte «¿Salir sin guardar?» (FichaCoche.tsx escucha en `document`)
  useEffect(() => {
    const alPulsar = (e: MouseEvent) => {
      if (Date.now() - desde.current >= GUARDA_PASO.ms || !(e.target as Element | null)?.closest?.("[data-salida]")) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("click", alPulsar, true);
    return () => window.removeEventListener("click", alPulsar, true);
  }, []);
  /** Los botones cambian sin cambiar de paso: el foco va al título y empieza otra guarda. */
  const otrosBotones = () => {
    desde.current = Date.now();
    h1.current?.focus();
  };

  let atras: (() => void) | null = null;
  if (p && url) atras = () => setVista({ tipo: "paso", punto: p.id, desdeRepaso });
  else if (p && desdeRepaso) atras = () => setVista({ tipo: "repaso" });
  else if (p && i > 0) atras = () => setVista({ tipo: "paso", punto: puntos[i - 1].id });
  else if (!p && !entroEnRepaso && puntos.length) atras = () => setVista({ tipo: "paso", punto: puntos[puntos.length - 1].id });
  const barra = { l, atras: atras && conGuarda(atras), salida: props.salida };

  if (!p) {
    return (
      <Repaso
        {...props}
        onEnviar={conGuarda(props.onEnviar)}
        hecho={hecho}
        deAntes={deAntes}
        porPunto={porPunto}
        barra={<Barra {...barra} />}
        onAbrir={(punto) => conGuarda(() => setVista({ tipo: "paso", punto, desdeRepaso: true }))()}
      />
    );
  }

  const seguir = () => {
    const punto = siguientePaso(puntos, p.id, hecho);
    setVista(punto ? { tipo: "paso", punto } : { tipo: "repaso" });
  };

  return (
    <Pantalla>
      <Paso
        {...props}
        // Cada paso es una pantalla nueva: nada de uno pasa al siguiente
        key={p.id}
        p={p}
        i={i}
        url={url}
        hecho={hecho}
        deAntes={deAntes(p)}
        resultado={porPunto.get(p.id)}
        barra={barra}
        onSeguir={conGuarda(seguir)}
        onHecho={conGuarda(() => {
          props.onMarcar(p, true);
          seguir();
        })}
        onQuitar={conGuarda(() => {
          props.onMarcar(p, false);
          otrosBotones();
        })}
        onQuedarse={conGuarda(() => {
          props.onDescartar(p.id);
          // Se enseña la de antes, para ver con cuál se queda
          setVista({ tipo: "paso", punto: p.id, desdeRepaso });
          otrosBotones();
        })}
        onCamara={conGuarda(() => camara.current?.click())}
      />
      <input
        ref={camara}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        data-punto={p.id}
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          e.target.value = "";
          if (!archivo) return;
          props.onFoto(p, archivo);
          setVista({ tipo: "foto", punto: p.id, desdeRepaso, url: URL.createObjectURL(archivo) });
        }}
      />
    </Pantalla>
  );
}

/** Al menos todo el alto que deja libre la cabecera de la app: sin scroll en un móvil normal. */
function Pantalla({ children }: { children: React.ReactNode }) {
  const alto = useAltoCabecera();
  return (
    <main className="mx-auto flex max-w-xl flex-col px-4 pt-2" style={{ minHeight: `calc(100dvh - ${alto}px)` }}>
      {children}
    </main>
  );
}

type PropsBarra = { l: Limpieza; atras: (() => void) | null; salida: PropsPasoAPaso["salida"] };

/** Atrás, el nombre del coche (con su martes si es de otro) y, en un paso, «Escuchar». */
function Barra({ l, atras, salida, children }: PropsBarra & { children?: React.ReactNode }) {
  const idioma = useIdioma();
  const retrasado = retrasadoDe(l, undefined, idioma);
  const flecha = <ChevronLeft className="h-7 w-7" aria-hidden="true" />;
  return (
    <div className="mb-2 flex min-h-[52px] items-center gap-2.5">
      {atras ? (
        <button type="button" onClick={atras} aria-label={tx(idioma, "Atrás", "Back")} className={REDONDO}>
          {flecha}
        </button>
      ) : (
        <Link to={salida.a} state={salida.state} data-salida aria-label={tx(idioma, `Volver a ${salida.destino}`, `Back to ${salida.destino}`)} className={REDONDO}>
          {flecha}
        </Link>
      )}
      <div className="min-w-0 flex-1 break-words leading-tight">
        <p className="text-[17px] font-semibold">{nombreEn(l.coche, idioma)}</p>
        {retrasado && <p className="text-[15px] font-semibold text-aviso-texto">{retrasado}</p>}
      </div>
      {children}
    </div>
  );
}

const callar = () => {
  const voz = window.speechSynthesis;
  if (!voz?.speaking && !voz?.pending) return false;
  voz.cancel();
  return true;
};

/** Lee el paso en voz alta. Si el navegador no sabe hablar, no sale. */
function BotonEscuchar({ frases }: { frases: { texto: string; idioma: Idioma }[] }) {
  const idioma = useIdioma();
  const hay = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  const clave = frases.map((f) => f.texto).join(" ");
  const espera = useRef<ReturnType<typeof setTimeout>>();
  // Al cambiar de paso o salir, se calla
  useEffect(
    () => () => {
      clearTimeout(espera.current);
      callar();
    },
    [clave],
  );
  if (!hay) return null;
  const pulsar = () => {
    clearTimeout(espera.current);
    // En algún Android, hablar justo después de callar lo deja mudo: se espera un instante.
    // Si no estaba hablando, sin espera: Safari solo deja hablar dentro del toque.
    if (callar()) espera.current = setTimeout(leer, ESPERA_VOZ_MS);
    else leer();
  };
  const leer = () => {
    for (const f of frases) {
      if (!f.texto) continue;
      const voz = new SpeechSynthesisUtterance(f.texto);
      voz.lang = IDIOMAS.find((x) => x.id === f.idioma)?.voz ?? "es-ES";
      voz.rate = 0.9;
      window.speechSynthesis.speak(voz);
    }
  };
  return (
    <button type="button" onClick={pulsar} aria-label={tx(idioma, "Escuchar", "Listen")} className={REDONDO}>
      <Volume2 className="h-7 w-7" aria-hidden="true" />
    </button>
  );
}

/**
 * Una raya por paso y «3 de 8» escrito al lado. La del paso que se ve es más alta y del color
 * del texto (17:1 sobre el fondo); los hechos, verde oscuro; los que faltan, gris.
 */
function Progreso({ puntos, hecho, actual }: { puntos: Punto[]; hecho: (p: Punto) => boolean; actual: number }) {
  const idioma = useIdioma();
  return (
    <div className="flex items-center gap-1">
      <p id={ID_PASO} className="sr-only">
        {tx(idioma, `Paso ${actual + 1} de ${puntos.length}`, `Step ${actual + 1} of ${puntos.length}`)}
      </p>
      {puntos.map((p, i) => (
        <span
          key={p.id}
          aria-hidden="true"
          className={cn("flex-1 rounded-full", i === actual ? "h-4 bg-foreground" : "h-2.5", i !== actual && (hecho(p) ? "bg-marca-lima-oscuro" : "bg-foreground/15"))}
        />
      ))}
      <span aria-hidden="true" className="ml-2 shrink-0 text-[17px] font-semibold tabular-nums">
        {tx(idioma, `${actual + 1} de ${puntos.length}`, `${actual + 1} of ${puntos.length}`)}
      </span>
    </div>
  );
}

/** Hueco de la imagen: ocupa lo que sobra de la pantalla. Fondo claro fijo, como los dibujos. */
const Hueco = forwardRef<HTMLDivElement, { foto?: boolean } & React.HTMLAttributes<HTMLDivElement>>(({ foto, ...resto }, ref) => (
  <div
    ref={ref}
    className={cn(
      "relative min-h-44 flex-1 overflow-hidden rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      foto ? "border-[5px] border-primary bg-white" : "bg-[#eef1ea]",
    )}
    {...resto}
  />
));
Hueco.displayName = "Hueco";

type PropsPaso = PropsPasoAPaso & {
  p: Punto;
  i: number;
  /** La foto recién hecha, mientras se pregunta si se ve bien. */
  url: string | null;
  hecho: (p: Punto) => boolean;
  /** La foto guardada es de antes de que el jefe la devolviera. */
  deAntes: boolean;
  resultado: Resultado | undefined;
  barra: PropsBarra;
  onSeguir: () => void;
  onHecho: () => void;
  onQuitar: () => void;
  onQuedarse: () => void;
  onCamara: () => void;
};

function Paso({ l, puntos, p, i, url, hecho, deAntes, resultado, ops, fotos, h1, barra, onSeguir, onHecho, onQuitar, onQuedarse, onCamara, onReintentar }: PropsPaso) {
  const idioma = useIdioma();
  const [noSeVe, setNoSeVe] = useState<string | null>(null);
  const op = ops.get(p.id);
  const nombre = nombreEn(p, idioma);
  // Sin nombre en inglés sale el español, y así se tiene que leer en voz alta
  const idiomaNombre: Idioma = idioma === "en" && p.nombreEn.trim() ? "en" : "es";
  const listo = hecho(p);
  const fallo = op?.estado === "error" ? op : null;
  const subiendo = op?.estado === "subiendo";
  const borrada = !op && fotoBorrada(l, p, resultado);
  const ruta = (p.pideFoto && !op && resultado?.hecho && resultado.rutaFoto?.trim()) || null;
  const carga = ruta ? fotos.estadoDe(ruta) : null;
  const marco = useFocoEnFoto<HTMLDivElement>(carga);

  const bien = tx(idioma, "¿Se ve bien?", "Does it look good?");
  const ayuda = url ? tx(idioma, "Que salga entero y no esté borroso", "All of it, and not blurry") : ayudaDe(p.zona, l.coche.ilustracion, idioma);
  const frases = [url ? { texto: bien, idioma } : { texto: nombre, idioma: idiomaNombre }, { texto: ayuda, idioma }];

  const alt = tx(idioma, `Foto de ${nombre}`, `Photo of ${nombre}`);
  const local = url ?? (op?.tipo === "foto" ? op.vista : null);
  let imagen: React.ReactNode;
  if (local) {
    imagen = (
      <Hueco foto>
        {noSeVe === local ? (
          <ImageOff className="absolute inset-0 m-auto h-12 w-12 text-[#454a52]" aria-hidden="true" />
        ) : (
          <img src={local} alt={alt} onError={() => setNoSeVe(local)} className="absolute inset-0 h-full w-full object-contain" />
        )}
      </Hueco>
    );
  } else if (ruta && (carga === "error" || carga === "pidiendo")) {
    imagen = <FotoQueNoCarga className="min-h-44 flex-1" pidiendo={carga === "pidiendo"} punto={nombre} onReintentar={() => void fotos.reintentar(ruta)} />;
  } else if (ruta) {
    imagen = (
      <Hueco foto ref={marco} tabIndex={-1}>
        <img
          src={urlFotoLimpieza(ruta)}
          alt={alt}
          onLoad={() => fotos.poner(ruta, "cargada")}
          onError={() => fotos.poner(ruta, "error")}
          className="absolute inset-0 h-full w-full object-contain"
        />
      </Hueco>
    );
  } else {
    imagen = (
      <Hueco>
        <DibujoCoche ilustracion={l.coche.ilustracion} zona={p.zona} className="absolute inset-0 h-full w-full" />
      </Hueco>
    );
  }

  const otraFoto = tx(idioma, "Hacer otra foto", "Take another photo");
  const grande = (texto: string, Icono: typeof Check, alPulsar: () => void) => (
    <Button className={GRANDE} onClick={alPulsar}>
      <Icono aria-hidden="true" />
      {texto}
    </Button>
  );
  const segundo = (texto: string, alPulsar: () => void) => (
    <Button variant="outline" className={SEGUNDO} onClick={alPulsar}>
      {texto}
    </Button>
  );

  let botones: React.ReactNode;
  if (fallo?.tipo === "foto" && !sePuedeReintentarOp(fallo)) {
    // Una foto que no se puede guardar (formato, tamaño…) no se da por buena: se repite o, si
    // había otra guardada, se elige esa. Nunca se queda la vieja sin decirlo.
    botones = (
      <>
        {grande(otraFoto, Camera, onCamara)}
        {puntoCompleto(p, resultado) && segundo(tx(idioma, "Quedarme con la foto de antes", "Keep the old photo"), onQuedarse)}
      </>
    );
  } else if (url) {
    botones = (
      <>
        {grande(tx(idioma, "Sí, vale", "Yes, good"), Check, onSeguir)}
        {segundo(otraFoto, onCamara)}
      </>
    );
  } else if (listo) {
    botones = (
      <>
        {grande(tx(idioma, "Seguir", "Continue"), ChevronRight, onSeguir)}
        {p.pideFoto ? segundo(otraFoto, onCamara) : segundo(tx(idioma, "Quitar la marca", "Remove the tick"), onQuitar)}
      </>
    );
  } else if (p.pideFoto) {
    botones = grande(fallo ? otraFoto : tx(idioma, "Hacer foto", "Take photo"), Camera, onCamara);
  } else {
    botones = grande(tx(idioma, "Hecho", "Done"), Check, onHecho);
  }

  return (
    <>
      <Barra {...barra}>
        <BotonEscuchar frases={frases} />
      </Barra>
      <Progreso puntos={puntos} hecho={hecho} actual={i} />
      <div className="my-3.5 space-y-1">
        <h1 ref={h1} tabIndex={-1} lang={url ? undefined : idiomaNombre} aria-describedby={ID_PASO} className={TITULO}>
          {url ? bien : nombre}
        </h1>
        {ayuda && <p className="text-[17px] leading-snug text-muted-foreground">{ayuda}</p>}
        {borrada && (
          <p className="text-[17px] leading-snug text-aviso-texto">
            {tx(idioma, "Foto borrada a los 90 días. Hazla otra vez.", "Photo deleted after 90 days. Take it again.")}
          </p>
        )}
        {!url && deAntes && (
          <p className="flex items-center gap-2 text-[17px] font-semibold text-muted-foreground">
            <History className="h-5 w-5" aria-hidden="true" />
            {tx(idioma, "Foto de antes", "Old photo")}
          </p>
        )}
        {!url && listo && !deAntes && (
          <p className="flex items-center gap-2 text-[17px] font-semibold text-correcto-texto">
            {subiendo ? (
              <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <CircleCheck className="h-5 w-5" aria-hidden="true" />
            )}
            {subiendo ? tx(idioma, "Subiendo foto…", "Uploading photo…") : tx(idioma, "Ya está hecho", "Already done")}
          </p>
        )}
      </div>
      {imagen}
      {/* Pegados abajo: si la letra es grande o la pantalla baja, el botón sigue a la vista */}
      <div className="sticky bottom-0 space-y-2.5 bg-background pb-[max(env(safe-area-inset-bottom),16px)] pt-3.5">
        {fallo && <FalloPunto op={fallo} punto={nombre} reintentar={() => onReintentar(p.id)} />}
        {botones}
      </div>
    </>
  );
}
