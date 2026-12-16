import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { nombreEn, tx, useIdioma } from "@/lib/idioma";
import { agruparSemana, otroMartes, retrasadoDe, sePuedeEditar, textoQuedan, type Limpieza } from "../modelo";
import type { Quien } from "../contador";
import { useSemana } from "../useLimpieza";
import { DibujoCoche } from "../ilustraciones/DibujoCoche";
import { useAltoCabecera } from "./useAltoCabecera";
import type { VueltaASemana } from "./EstaSemana";

/**
 * Pantalla verde al terminar un coche (DISENO §14.4): dice que ya está y lleva al
 * siguiente. Los colores son fijos, también en modo oscuro: es una señal, no un fondo.
 */
export function Listo({ l, yo }: { l: Limpieza; yo: Quien }) {
  const idioma = useIdioma();
  const alto = useAltoCabecera();
  const semana = useSemana();
  const h1 = useRef<HTMLHeadingElement>(null);
  useEffect(() => h1.current?.focus(), []);

  const porHacer = semana.data ? agruparSemana(semana.data.limpiezas).porHacer.filter((x) => x.id !== l.id) : null;
  const mias = porHacer?.filter((x) => sePuedeEditar(x, yo.id)) ?? [];
  const siguiente = mias.length ? mias[0] : null;
  // El mismo coche puede estar dos veces (dos martes): se dice de cuál es cada una
  const martes = otroMartes(l, undefined, idioma);
  const retrasado = siguiente && retrasadoDe(siguiente, undefined, idioma);
  let resumen = "";
  if (mias.length) resumen = textoQuedan(mias.length, idioma);
  else if (porHacer && !porHacer.length) resumen = tx(idioma, "¡Todo limpio!", "All clean!");

  return (
    <main className="flex flex-col" style={{ minHeight: `calc(100dvh - ${alto}px)` }}>
      <div className="flex flex-1 flex-col items-center justify-center gap-1.5 bg-[#cfe8ae] p-4 text-center text-[#1f4209]">
        <span aria-hidden="true" className="flex h-[104px] w-[104px] items-center justify-center rounded-full bg-[#3e7a1d] text-white">
          <Check className="h-16 w-16" strokeWidth={2.5} />
        </span>
        <h1 ref={h1} tabIndex={-1} className="text-[40px] font-bold leading-tight focus:outline-none">
          {tx(idioma, "¡Listo!", "Done!")}
        </h1>
        {l.coche.ilustracion && <DibujoCoche ilustracion={l.coche.ilustracion} className="h-[min(180px,24dvh)] w-[250px] max-w-full bg-transparent" />}
        <p className="break-words text-[19px] font-bold">{nombreEn(l.coche, idioma)}</p>
        {martes && <p className="text-[17px]">{martes}</p>}
        <p className="text-[19px]">{yo.propietario ? tx(idioma, "Ya lo puedes revisar", "You can review it now") : tx(idioma, "El jefe ya lo puede mirar", "The boss can check it now")}</p>
      </div>
      {/* Pegado abajo: en un móvil pequeño, el botón se ve sin tener que bajar */}
      <div className="sticky bottom-0 bg-background">
        <div className="mx-auto w-full max-w-xl space-y-3 px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-4">
          {resumen && (
            <div className="break-words text-center text-[19px] font-semibold leading-tight">
              <p>{resumen}</p>
              {siguiente && <p>{tx(idioma, `Después: ${nombreEn(siguiente.coche, idioma)}`, `Next: ${nombreEn(siguiente.coche, idioma)}`)}</p>}
              {retrasado && <p className="text-[17px] text-aviso-texto">{retrasado}</p>}
            </div>
          )}
          {/* `replace`: el botón atrás del móvil lleva a la lista, no a un coche que ya está enviado */}
          <Button asChild className="h-auto min-h-[72px] w-full whitespace-normal rounded-[36px] px-6 text-[23px] font-bold leading-tight">
            {siguiente ? (
              <Link to={`/limpieza/ficha/${siguiente.id}`} replace>
                {tx(idioma, "Ir al siguiente", "Go to the next one")}
              </Link>
            ) : (
              <Link to="/limpieza" replace state={{ enviada: l.id } satisfies VueltaASemana}>
                {tx(idioma, "Ver todos", "See all")}
              </Link>
            )}
          </Button>
        </div>
      </div>
    </main>
  );
}
