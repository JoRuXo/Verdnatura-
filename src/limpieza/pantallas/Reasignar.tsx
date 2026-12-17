import { useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, UserRoundX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { candidatosReasignar, codigoDeError, etiquetaPersona, MENSAJES, reasignarCambioLaLimpieza, type Limpieza, type Persona } from "../modelo";
import { useReasignar } from "../useLimpieza";
import { avisoArriba } from "../avisos";
import { ALTO_DIALOGO } from "./zonasSeguras";

// Reasignar una limpieza rechazada cuyo autor ya no tiene acceso (M5). Diseño en
// docs/limpieza/DISENO.md §12; textos en TEXTOS.md §14. Solo el jefe. La interfaz
// solo orienta: reasignar_limpieza() lo vuelve a comprobar todo en la base de datos.

const ID_AYUDA = "reasignar-ayuda";

function DialogoReasignar({
  abierto,
  limpieza,
  personas,
  yo,
  onCerrar,
  onTerminar,
  origen,
}: {
  abierto: boolean;
  limpieza: Limpieza;
  personas: Persona[];
  yo: string;
  onCerrar: () => void;
  /** Tras reasignar (o si la limpieza ya no es la que se veía): el aviso desaparece y el foco va al título. */
  onTerminar: () => void;
  origen: React.RefObject<HTMLElement | null>;
}) {
  const reasignar = useReasignar();
  const [elegida, setElegida] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const terminado = useRef(false);

  const candidatos = candidatosReasignar(limpieza, personas);
  // Si la persona elegida deja de valer (la lista se ha releído), no se manda
  const persona = candidatos.find((p) => p.id === elegida);

  const terminar = () => {
    terminado.current = true;
    onCerrar();
  };

  const alReasignar = async () => {
    if (!persona || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await reasignar(limpieza, persona);
      terminar();
    } catch (e) {
      const codigo = codigoDeError(e);
      if (reasignarCambioLaLimpieza(codigo)) {
        // La limpieza ya no es la que se veía (borrada, ya no rechazada o su autor ha vuelto): se cierra y se relee
        toast.error(`No se ha reasignado. ${MENSAJES[codigo]}`, avisoArriba());
        terminar();
      } else {
        setError(MENSAJES[codigo]);
      }
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(a) => {
        if (a) return;
        // Mientras se guarda no se cierra: el resultado tiene que verse
        if (!guardando) onCerrar();
      }}
    >
      <DialogContent
        className={`max-w-md overflow-y-auto ${ALTO_DIALOGO}`}
        onOpenAutoFocus={() => {
          terminado.current = false;
          setElegida("");
          setError(null);
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (terminado.current || !origen.current?.isConnected) onTerminar();
          else origen.current.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Reasignar la limpieza de {limpieza.coche.nombre}</DialogTitle>
          <DialogDescription>Quien la hizo ya no tiene acceso a Limpieza. La persona que elijas podrá corregirla y volver a enviarla.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void alReasignar();
          }}
        >
          {candidatos.length > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="reasignar-persona">Reasignar a</Label>
              <Select value={persona ? persona.id : ""} onValueChange={setElegida}>
                <SelectTrigger id="reasignar-persona" className="h-11" aria-describedby={ID_AYUDA}>
                  <SelectValue placeholder="Elige a una persona" />
                </SelectTrigger>
                <SelectContent>
                  {candidatos.map((p) => (
                    <SelectItem key={p.id} value={p.id} className="min-h-11">
                      {etiquetaPersona(p, yo)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p id={ID_AYUDA} className="text-xs text-muted-foreground">
                No sale quien la rechazó: no puede quedársela.
              </p>
            </div>
          ) : (
            <p className="rounded-lg border border-aviso-borde bg-aviso-suave px-3 py-2 text-sm text-aviso-texto">
              No hay nadie a quien reasignarla. Hace falta otra persona con la cuenta activa y el rol Limpieza o Administrador. Se da de alta en Usuarios.
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Las fotos de los puntos revisados hace más de 90 días pueden haberse borrado. Si falta alguna, habrá que repetirla.
          </p>
          {error && (
            <p role="alert" className="rounded-lg border border-peligro-borde bg-peligro-suave px-3 py-2 text-sm text-peligro-texto">
              No se ha reasignado. {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => !guardando && onCerrar()} aria-disabled={guardando || undefined} className="aria-disabled:pointer-events-none aria-disabled:opacity-50">
              Cancelar
            </Button>
            {candidatos.length > 0 && (
              // Sin persona: `disabled` (el foco está en el selector). Guardando: `aria-disabled`, así no pierde el foco
              <Button
                type="submit"
                disabled={!persona}
                aria-disabled={guardando || undefined}
                className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
              >
                {guardando && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                Reasignar
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Aviso de la ficha cuando el jefe puede reasignar (DISENO §12): sustituye a la banda
 * «La limpió otra persona», con el botón que abre el diálogo para elegir a la persona.
 */
export function AvisoReasignar({ limpieza, personas, yo, onTerminar }: { limpieza: Limpieza; personas: Persona[]; yo: string; onTerminar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-aviso-borde bg-aviso-suave p-3 text-sm text-aviso-texto">
        <UserRoundX className="mt-0.5 h-4 w-4 shrink-0 self-start" aria-hidden="true" />
        <p className="min-w-0 flex-1">Quien hizo esta limpieza ya no tiene acceso a Limpieza. Reasígnala para que otra persona la corrija y la vuelva a enviar.</p>
        <Button ref={boton} variant="outline" className="basis-full text-foreground sm:basis-auto" onClick={() => setAbierto(true)} aria-label={`Reasignar la limpieza de ${limpieza.coche.nombre}`}>
          Reasignar
        </Button>
      </div>
      <DialogoReasignar
        abierto={abierto}
        limpieza={limpieza}
        personas={personas}
        yo={yo}
        onCerrar={() => setAbierto(false)}
        onTerminar={onTerminar}
        origen={boton}
      />
    </>
  );
}
