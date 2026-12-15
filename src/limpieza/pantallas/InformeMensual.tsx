import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mesEnFrase } from "../modelo";
import { descargarInformeMes } from "../informe";
import { avisoArriba, DURACION_FALLO_MS } from "../avisos";

// «Descargar Excel» del historial, solo para el jefe. Diseño en docs/limpieza/DISENO.md
// §13; textos en TEXTOS.md §15. Se descarga el mes elegido en el filtro (por defecto, el
// mes en curso), entero: los filtros de coche y de estado no lo recortan.

const ID_AYUDA = "informe-mensual-ayuda";

type Estado = { fase: "preparando" | "vacio" | "error"; mes: string } | null;

export function InformeMensual({ mes, autor, enLinea }: { mes: string; autor: string; enLinea: boolean }) {
  const [estado, setEstado] = useState<Estado>(null);
  const preparando = estado?.fase === "preparando";

  // Puede terminar cuando ya se está en otra pantalla: entonces el fallo se ve en un aviso
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const descargar = async () => {
    if (preparando) return;
    setEstado({ fase: "preparando", mes });
    try {
      const nombre = await descargarInformeMes(mes, autor);
      setEstado(nombre ? null : { fase: "vacio", mes });
      if (nombre) toast.success("Informe descargado", { ...avisoArriba(), description: nombre });
      else if (!montado.current) toast(textoVacio(mes), avisoArriba());
    } catch (e) {
      console.warn("No se ha podido preparar el informe de Limpieza", e);
      setEstado({ fase: "error", mes });
      if (!montado.current) toast.error(textoError(mes), { ...avisoArriba(), duration: DURACION_FALLO_MS });
    }
  };

  // Lo que se dice de un mes deja de verse al elegir otro; «Preparando…», no: sigue en marcha
  const visible = estado && (estado.fase === "preparando" || estado.mes === mes) ? estado : null;

  return (
    <section aria-labelledby="informe-mensual">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/40 p-3 text-sm">
        <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 self-start" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-0.5">
          <h2 id="informe-mensual" className="font-semibold">
            Informe de {mesEnFrase(mes)}
          </h2>
          <p id={ID_AYUDA} className="text-muted-foreground">
            {enLinea ? "Todos los coches y estados del mes, aunque filtres la lista." : "Sin conexión. Podrás descargarlo cuando vuelva la red."}
          </p>
        </div>
        {/* Preparando: `aria-disabled` y no `disabled`, así el botón no pierde el foco */}
        <Button
          variant="outline"
          className="basis-full gap-2 aria-disabled:pointer-events-none aria-disabled:opacity-50 sm:basis-auto"
          disabled={!enLinea && !preparando}
          aria-disabled={preparando || undefined}
          aria-describedby={ID_AYUDA}
          onClick={() => void descargar()}
        >
          {preparando ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Preparando…
            </>
          ) : (
            "Descargar Excel"
          )}
        </Button>
      </div>
      {/* La región está siempre en la página y solo cambia lo de dentro: así se anuncia */}
      <div role="status" className="text-sm text-muted-foreground">
        {visible?.fase === "preparando" && <p className={visible.mes === mes ? "sr-only" : "pt-2"}>Preparando el informe de {mesEnFrase(visible.mes)}…</p>}
        {visible?.fase === "vacio" && <p className="pt-2">{textoVacio(visible.mes)}</p>}
      </div>
      {visible?.fase === "error" && (
        <p role="alert" className="mt-2 rounded-lg border border-peligro-borde bg-peligro-suave px-3 py-2 text-sm text-peligro-texto">
          {textoError(visible.mes)}
        </p>
      )}
    </section>
  );
}

const textoVacio = (mes: string) => `No hay limpiezas en ${mesEnFrase(mes)}. No se ha descargado nada.`;
const textoError = (mes: string) => `No se ha podido preparar el informe de ${mesEnFrase(mes)}. Vuelve a probar.`;
