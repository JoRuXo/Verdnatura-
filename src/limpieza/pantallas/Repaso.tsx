import { Check, ChevronRight, Circle, CircleCheck, CircleX, History, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { nombreEn, tx, useIdioma } from "@/lib/idioma";
import { fotoBorrada, mensaje, mismaPersona, textoFalta, type Punto, type Resultado } from "../modelo";
import { DibujoCoche } from "../ilustraciones/DibujoCoche";
import { Banda, FalloPunto } from "./comunes";
import { GRANDE, TITULO } from "./clasesPaso";
import type { PropsPasoAPaso } from "./PasoAPaso";
import { usePieFijo } from "./usePieFijo";

const ID_BLOQUEO = "limpieza-bloqueo";

type Props = PropsPasoAPaso & {
  hecho: (p: Punto) => boolean;
  /** Su foto es de antes de que el jefe la devolviera: vale para enviar, pero lo dice. */
  deAntes: (p: Punto) => boolean;
  porPunto: ReadonlyMap<string, Resultado>;
  barra: React.ReactNode;
  onAbrir: (puntoId: string) => void;
};

/**
 * Última pantalla del paso a paso (DISENO §14.3): todos los pasos con su estado, cada uno
 * pulsable, y «He terminado». Arriba, lo que dice el jefe si la ha devuelto.
 */
export function Repaso({ l, puntos, ops, envio, enviando, errorEnvio, propietario, h1, hecho, deAntes, porPunto, barra, onAbrir, onReintentar, onEnviar }: Props) {
  const idioma = useIdioma();
  const { pie, claseMain, estiloMain, clasePie } = usePieFijo(true);
  const faltan = puntos.filter((p) => !hecho(p));
  const devuelta = l.estado === "rechazada";

  let titulo = tx(idioma, "Ya está todo", "All finished");
  let texto = propietario
    ? tx(idioma, "Termina y ya la podrás revisar", "Finish, and then you can review it")
    : tx(idioma, "Avisa al jefe de que has terminado", "Tell the boss you have finished");
  if (!puntos.length) {
    titulo = propietario ? tx(idioma, "Faltan los puntos", "No cleaning steps") : tx(idioma, "Avisa al jefe", "Tell the boss");
    texto = propietario
      ? tx(idioma, "Este coche no tiene puntos de limpieza activos. Añádelos en Gestión.", "This vehicle has no active cleaning steps. Add them in Gestión.")
      : mensaje("sin_puntos", idioma);
  } else if (faltan.length) {
    titulo = tx(idioma, "Falta algo", "Something is missing");
    texto = textoFalta(faltan, idioma);
  } else if (devuelta) {
    titulo = tx(idioma, "Hay que corregir", "Needs fixing");
    texto = tx(idioma, "Toca lo que tengas que repetir", "Tap what you need to do again");
  }
  // Lo que falta ya está arriba; aquí, lo demás que no deja enviar (sin red, guardando…)
  const bloqueo = faltan.length || !puntos.length ? "" : envio.texto;

  return (
    <>
      <main className={cn("mx-auto max-w-xl space-y-4 px-4 pt-2", claseMain)} style={estiloMain}>
        {barra}
        {devuelta && (
          <Banda tono="peligro" icono={CircleX} nota>
            <p className="text-base">{mismaPersona(l) ? tx(idioma, "La devolviste tú", "You sent it back") : tx(idioma, "El jefe la ha devuelto", "The boss sent it back")}</p>
            {l.comentario.trim() && <p className="break-words text-lg font-semibold">«{l.comentario}»</p>}
          </Banda>
        )}
        <div className="space-y-1">
          <h1 ref={h1} tabIndex={-1} className={TITULO}>
            {titulo}
          </h1>
          <p className="text-[17px] leading-snug text-muted-foreground">{texto}</p>
        </div>
        {!faltan.length && !devuelta && <DibujoCoche ilustracion={l.coche.ilustracion} className="h-32 w-full rounded-[20px] p-2" />}
        {puntos.length > 0 && (
          <ul className="space-y-2.5">
            {puntos.map((p) => {
              const op = ops.get(p.id);
              const listo = hecho(p);
              const antigua = deAntes(p);
              let estado = listo ? tx(idioma, "Hecho", "Done") : tx(idioma, "Falta", "Missing");
              if (op?.estado === "subiendo") estado = tx(idioma, "Subiendo foto…", "Uploading photo…");
              else if (op?.estado === "guardando") estado = tx(idioma, "Guardando…", "Saving…");
              else if (antigua) estado = tx(idioma, "Foto de antes", "Old photo");
              else if (!listo && fotoBorrada(l, p, porPunto.get(p.id))) estado = tx(idioma, "Foto borrada a los 90 días. Hazla otra vez.", "Photo deleted after 90 days. Take it again.");
              return (
                <li key={p.id} className={cn("overflow-hidden rounded-2xl border-2", antigua ? "border-border" : listo ? "border-correcto-borde" : "border-aviso-borde")}>
                  <button
                    type="button"
                    onClick={() => onAbrir(p.id)}
                    className="flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    {antigua ? (
                      <History className="h-7 w-7 shrink-0 text-muted-foreground" aria-hidden="true" />
                    ) : listo ? (
                      <CircleCheck className="h-7 w-7 shrink-0 text-correcto-texto" aria-hidden="true" />
                    ) : (
                      <Circle className="h-7 w-7 shrink-0 text-aviso-texto" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-lg font-semibold leading-tight">{nombreEn(p, idioma)}</span>{" "}
                      <span className={cn("block text-[15px]", listo ? "text-muted-foreground" : "font-semibold text-aviso-texto")}>{estado}</span>
                    </span>
                    <ChevronRight className="h-6 w-6 shrink-0" aria-hidden="true" />
                  </button>
                  {op?.estado === "error" && (
                    <div className="px-3 pb-3">
                      <FalloPunto op={op} punto={nombreEn(p, idioma)} reintentar={() => onReintentar(p.id)} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>

      <div ref={pie} className={clasePie}>
        <div className="mx-auto w-full max-w-xl space-y-2 px-4 pt-3">
          {errorEnvio && (
            <p role="alert" className="rounded-lg border border-peligro-borde bg-peligro-suave px-3 py-2 text-base text-peligro-texto">
              {errorEnvio}
            </p>
          )}
          {bloqueo && (
            <p id={ID_BLOQUEO} className="text-base text-muted-foreground">
              {bloqueo}
            </p>
          )}
          {faltan.length > 0 ? (
            // En lugar de un botón apagado, uno que lleva a lo que falta
            <Button className={GRANDE} onClick={() => onAbrir(faltan[0].id)}>
              {tx(idioma, "Hacer lo que falta", "Do what is missing")}
              <ChevronRight aria-hidden="true" />
            </Button>
          ) : (
            // Al enviar, `aria-disabled` y no `disabled`: si el envío falla, el foco sigue en el botón
            <Button
              className={cn(GRANDE, "aria-disabled:pointer-events-none aria-disabled:opacity-50")}
              disabled={!envio.puede && !enviando}
              aria-disabled={enviando || undefined}
              aria-describedby={bloqueo ? ID_BLOQUEO : undefined}
              onClick={onEnviar}
            >
              {enviando ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Check aria-hidden="true" />}
              {enviando ? tx(idioma, "Enviando…", "Sending…") : tx(idioma, "He terminado", "I have finished")}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
