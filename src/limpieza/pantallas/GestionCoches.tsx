import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Car, Loader2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  cambiarActivoCoche,
  cambiosDeOrden,
  conCambios,
  conNuevo,
  conOrden,
  crearCoche,
  editarCoche,
  guardarOrden,
  mensajeGestion,
  mover,
  ordenActual,
  prepararSemanaTrasAlta,
  siguienteOrden,
  useAvisoAlSalir,
  useCacheGestion,
  useEnfocar,
  type CocheGestion,
  type DatosCoche,
  type DatosGestion,
} from "../useGestion";
import { aIlustracion, ILUSTRACIONES, NOMBRE_ILUSTRACION, type Ilustracion } from "../ilustraciones/catalogo";
import { DibujoCoche } from "../ilustraciones/DibujoCoche";
import { AvisoError, Vacio } from "./comunes";
import { BotonesOrden, DESACTIVADO, DialogoBaja, Grupo, MenuFila, OPCION, OPCION_PELIGRO } from "./GestionComunes";
import { ALTO_DIALOGO } from "./zonasSeguras";

// Gestión > Coches (DISENO §7.1, TEXTOS §7): alta, edición, orden y baja.
// Dar de baja pone activo = false: no se borra nada y el historial se conserva.

/** Valor del selector de dibujo cuando no hay ninguno (Radix no admite ""). */
const SIN_DIBUJO = "ninguno";
const ANADIR = "[data-anadir]";
const opciones = (id: string) => `[data-opciones="${id}"]`;

/** Cambia en la caché solo esos campos de un coche. */
const conCambiosCoche = (id: string, cambios: Partial<CocheGestion>) => (d: DatosGestion) => ({ ...d, coches: conCambios(d.coches, id, cambios) });

function DialogoCoche({
  abierto,
  coche,
  orden,
  onCerrar,
  alCerrarFoco,
  onCreado,
  onEditado,
}: {
  abierto: boolean;
  /** Copia de cuando se abrió: si llega un aviso de otro administrador, lo escrito no cambia. */
  coche: CocheGestion | null;
  orden: number;
  onCerrar: () => void;
  alCerrarFoco: () => void;
  onCreado: (c: CocheGestion) => Promise<void>;
  onEditado: (id: string, cambios: Partial<DatosCoche>) => Promise<void>;
}) {
  const [nombre, setNombre] = useState("");
  const [nombreEn, setNombreEn] = useState("");
  const [ilustracion, setIlustracion] = useState<Ilustracion | null>(null);
  const [alias, setAlias] = useState("");
  const [notas, setNotas] = useState("");
  const [errorNombre, setErrorNombre] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const campoNombre = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!abierto) return;
    setNombre(coche?.nombre ?? "");
    setNombreEn(coche?.nombreEn ?? "");
    setIlustracion(coche?.ilustracion ?? null);
    setAlias(coche?.alias ?? "");
    setNotas(coche?.notas ?? "");
    setErrorNombre(null);
    setError(null);
  }, [abierto, coche]);

  const sucio =
    abierto &&
    (nombre !== (coche?.nombre ?? "") ||
      nombreEn !== (coche?.nombreEn ?? "") ||
      ilustracion !== (coche?.ilustracion ?? null) ||
      alias !== (coche?.alias ?? "") ||
      notas !== (coche?.notas ?? ""));
  useAvisoAlSalir(sucio || guardando);

  const guardar = async () => {
    if (guardando) return;
    if (!nombre.trim()) {
      setErrorNombre("Escribe el nombre del coche.");
      campoNombre.current?.focus();
      return;
    }
    setErrorNombre(null);
    setError(null);
    setGuardando(true);
    try {
      const datos = { nombre, nombreEn, ilustracion, alias, notas };
      if (coche) await onEditado(coche.id, await editarCoche(coche, datos));
      else await onCreado(await crearCoche(datos, orden));
      onCerrar();
    } catch (e) {
      setError(mensajeGestion(e));
    } finally {
      setGuardando(false);
    }
  };

  // Mientras se guarda no se cierra: el resultado tiene que verse
  const noCerrar = (e: Event) => guardando && e.preventDefault();

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && !guardando && onCerrar()}>
      <DialogContent
        className={`max-w-md overflow-y-auto ${ALTO_DIALOGO}`}
        aria-describedby={undefined}
        onEscapeKeyDown={noCerrar}
        onInteractOutside={noCerrar}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          alCerrarFoco();
        }}
      >
        <DialogHeader>
          <DialogTitle>{coche ? `Editar ${coche.nombre}` : "Añadir coche"}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="coche-nombre">Nombre</Label>
            <Input
              id="coche-nombre"
              ref={campoNombre}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={60}
              autoComplete="off"
              autoFocus
              aria-invalid={!!errorNombre || undefined}
              aria-describedby={cn("coche-nombre-ayuda", errorNombre && "coche-nombre-error")}
              className="h-11"
            />
            <p id="coche-nombre-ayuda" className="text-xs text-muted-foreground">
              Así aparece en las listas.
            </p>
            {errorNombre && (
              <p id="coche-nombre-error" role="alert" className="text-sm text-peligro-texto">
                {errorNombre}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="coche-nombre-en">Nombre en inglés (opcional)</Label>
            <Input
              id="coche-nombre-en"
              lang="en"
              value={nombreEn}
              onChange={(e) => setNombreEn(e.target.value)}
              maxLength={60}
              autoComplete="off"
              aria-describedby="coche-nombre-en-ayuda"
              className="h-11"
            />
            <p id="coche-nombre-en-ayuda" className="text-xs text-muted-foreground">
              Lo ve quien usa la app en inglés. Si lo dejas vacío, sale el nombre en español.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="coche-dibujo">Dibujo</Label>
            <Select value={ilustracion ?? SIN_DIBUJO} onValueChange={(v) => setIlustracion(aIlustracion(v))}>
              <SelectTrigger id="coche-dibujo" className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SIN_DIBUJO} className="min-h-11">
                  Sin dibujo
                </SelectItem>
                {ILUSTRACIONES.map((i) => (
                  <SelectItem key={i} value={i} className="min-h-11">
                    {NOMBRE_ILUSTRACION[i]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DibujoCoche ilustracion={ilustracion} className="h-36 w-full rounded-xl p-2" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="coche-alias">Alias (opcional)</Label>
            <Input
              id="coche-alias"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              maxLength={60}
              autoComplete="off"
              aria-describedby="coche-alias-ayuda"
              className="h-11"
            />
            <p id="coche-alias-ayuda" className="text-xs text-muted-foreground">
              Un nombre interno corto. No escribas matrículas reales.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="coche-notas">Notas (opcional)</Label>
            <Textarea id="coche-notas" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={1000} />
          </div>
          {error && <AvisoError>{error}</AvisoError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => !guardando && onCerrar()}>
              Cancelar
            </Button>
            {/* `aria-disabled` y no `disabled`: si falla, el foco sigue en el botón */}
            <Button type="submit" aria-disabled={guardando || undefined} className={DESACTIVADO}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {coche ? "Guardar cambios" : "Añadir coche"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FilaCoche({
  c,
  primero,
  ultimo,
  bloqueado,
  enLinea,
  onMover,
  onEditar,
  onBaja,
  onAlta,
}: {
  c: CocheGestion;
  primero: boolean;
  ultimo: boolean;
  bloqueado: boolean;
  enLinea: boolean;
  onMover: (paso: -1 | 1) => void;
  onEditar: () => void;
  onBaja: () => void;
  onAlta: () => void;
}) {
  return (
    <li className={cn("flex items-center gap-3 px-4 py-3", !c.activo && "bg-muted/40")}>
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Car className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("break-words font-medium", !c.activo && "text-muted-foreground")}>{c.nombre}</p>
        {c.alias && <p className="break-words text-sm text-muted-foreground">«{c.alias}»</p>}
      </div>
      {c.activo && <BotonesOrden id={c.id} nombre={c.nombre} primero={primero} ultimo={ultimo} bloqueado={bloqueado} onMover={onMover} />}
      <MenuFila id={c.id} nombre={c.nombre}>
        {c.activo ? (
          <>
            <DropdownMenuItem onSelect={onEditar} disabled={!enLinea} className={OPCION}>
              <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onBaja} disabled={!enLinea} className={OPCION_PELIGRO}>
              <Archive className="h-4 w-4" aria-hidden="true" /> Dar de baja
            </DropdownMenuItem>
          </>
        ) : (
          <DropdownMenuItem onSelect={onAlta} disabled={!enLinea} className={OPCION}>
            <ArchiveRestore className="h-4 w-4" aria-hidden="true" /> Volver a dar de alta
          </DropdownMenuItem>
        )}
      </MenuFila>
    </li>
  );
}

export function GestionCoches({ datos, enLinea, anunciar }: { datos: DatosGestion; enLinea: boolean; anunciar: (texto: string) => void }) {
  const cache = useCacheGestion();
  const enfocar = useEnfocar();
  const [params, setParams] = useSearchParams();
  const [dialogo, setDialogo] = useState<{ abierto: boolean; coche: CocheGestion | null; volverA: string }>({
    abierto: false,
    coche: null,
    volverA: ANADIR,
  });
  const [baja, setBaja] = useState<{ abierto: boolean; coche: CocheGestion | null }>({ abierto: false, coche: null });
  const [moviendo, setMoviendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activos = datos.coches.filter((c) => c.activo);
  const deBaja = datos.coches.filter((c) => !c.activo);

  // Con ?alta=coche (botón «Añadir coche» de Esta semana) se abre el alta. El
  // parámetro se quita para que volver atrás o recargar no lo abra otra vez.
  useEffect(() => {
    if (params.get("alta") !== "coche") return;
    setDialogo({ abierto: true, coche: null, volverA: ANADIR });
    const resto = new URLSearchParams(params);
    resto.delete("alta");
    setParams(resto, { replace: true });
  }, [params, setParams]);

  const abrirAlta = () => enLinea && setDialogo({ abierto: true, coche: null, volverA: ANADIR });

  const creado = async (c: CocheGestion) => {
    await cache.poner((d) => ({ ...d, coches: conNuevo(d.coches, c) }));
    toast.success(`${c.nombre} añadido`);
    await prepararSemanaTrasAlta();
    void cache.releer();
  };

  const editado = async (id: string, cambios: Partial<DatosCoche>) => {
    await cache.poner(conCambiosCoche(id, cambios));
    toast.success("Cambios guardados");
    void cache.releer();
  };

  const moverCoche = async (c: CocheGestion, paso: -1 | 1) => {
    if (moviendo || !enLinea) return;
    const nueva = mover(activos, c.id, paso);
    if (nueva === activos) return;
    const cambios = cambiosDeOrden(nueva);
    const anteriores = ordenActual(activos, cambios);
    setMoviendo(true);
    setError(null);
    const ponerOrden = (ordenes: typeof cambios) => cache.poner((d) => ({ ...d, coches: conOrden(d.coches, ordenes) }));
    await ponerOrden(cambios);
    // La fila cambia de sitio: el foco sigue en el mismo botón
    enfocar(`[data-mover="${c.id}:${paso}"]`);
    try {
      await guardarOrden(
        "coches",
        nueva.map((x) => x.id),
      );
      // Otra vez: una relectura a mitad puede haber traído el orden de antes
      await ponerOrden(cambios);
      anunciar(`${c.nombre}: puesto ${nueva.findIndex((x) => x.id === c.id) + 1} de ${nueva.length}`);
    } catch (e) {
      // No se ha guardado nada: se ve otra vez el orden de antes, también sin red
      await ponerOrden(anteriores);
      enfocar(`[data-mover="${c.id}:${paso}"]`);
      setError(mensajeGestion(e));
    } finally {
      setMoviendo(false);
      void cache.releer();
    }
  };

  const volverAlta = async (c: CocheGestion) => {
    setError(null);
    try {
      // Vuelve al final de la lista
      await cache.poner(conCambiosCoche(c.id, await cambiarActivoCoche(c.id, true, siguienteOrden(activos))));
      enfocar(opciones(c.id));
      toast.success(`${c.nombre} vuelve a salir en Esta semana`);
      await prepararSemanaTrasAlta();
    } catch (e) {
      setError(mensajeGestion(e));
    } finally {
      void cache.releer();
    }
  };

  const confirmarBaja = async () => {
    const c = baja.coche;
    if (!c) return;
    await cache.poner(conCambiosCoche(c.id, await cambiarActivoCoche(c.id, false)));
    toast.success(`${c.nombre} dado de baja`);
    void cache.releer();
  };

  const botonAnadir = (texto: string, clase?: string) => (
    <Button data-anadir className={cn("gap-2", DESACTIVADO, clase)} aria-disabled={!enLinea || undefined} onClick={abrirAlta}>
      <Plus className="h-4 w-4" aria-hidden="true" /> {texto}
    </Button>
  );

  const abiertas = baja.coche ? (datos.limpiezasAbiertas.get(baja.coche.id) ?? 0) : 0;
  const textoAbiertas =
    abiertas === 0
      ? ""
      : abiertas === 1
        ? " Tiene 1 limpieza sin enviar, que deja de salir en Esta semana."
        : ` Tiene ${abiertas} limpiezas sin enviar, que dejan de salir en Esta semana.`;
  const textoBaja = baja.coche ? `Deja de salir en las semanas siguientes. Su historial se conserva.${textoAbiertas}` : "";

  return (
    <div className="space-y-5">
      {datos.coches.length === 0 ? (
        <Vacio titulo="Todavía no hay coches.">{botonAnadir("Añadir el primer coche", "mt-4")}</Vacio>
      ) : (
        <div className="flex sm:justify-end">{botonAnadir("Añadir coche")}</div>
      )}

      {error && <AvisoError>{error}</AvisoError>}

      {activos.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-xl border" aria-busy={moviendo || undefined}>
          {activos.map((c, i) => (
            <FilaCoche
              key={c.id}
              c={c}
              primero={i === 0}
              ultimo={i === activos.length - 1}
              bloqueado={moviendo || !enLinea}
              enLinea={enLinea}
              onMover={(paso) => void moverCoche(c, paso)}
              onEditar={() => setDialogo({ abierto: true, coche: c, volverA: opciones(c.id) })}
              onBaja={() => setBaja({ abierto: true, coche: c })}
              onAlta={() => void volverAlta(c)}
            />
          ))}
        </ul>
      )}

      {deBaja.length > 0 && (
        <Grupo titulo="De baja">
          <ul className="divide-y overflow-hidden rounded-xl border">
            {deBaja.map((c) => (
              <FilaCoche
                key={c.id}
                c={c}
                primero
                ultimo
                bloqueado
                enLinea={enLinea}
                onMover={() => {}}
                onEditar={() => {}}
                onBaja={() => {}}
                onAlta={() => void volverAlta(c)}
              />
            ))}
          </ul>
        </Grupo>
      )}

      <DialogoCoche
        abierto={dialogo.abierto}
        coche={dialogo.coche}
        orden={siguienteOrden(activos)}
        onCerrar={() => setDialogo((d) => ({ ...d, abierto: false }))}
        alCerrarFoco={() => enfocar(dialogo.volverA, ANADIR)}
        onCreado={creado}
        onEditado={editado}
      />
      <DialogoBaja
        abierto={baja.abierto}
        titulo={`¿Dar de baja ${baja.coche?.nombre ?? ""}?`}
        texto={textoBaja}
        onConfirmar={confirmarBaja}
        onCerrar={() => setBaja((b) => ({ ...b, abierto: false }))}
        alCerrarFoco={() => enfocar(baja.coche ? opciones(baja.coche.id) : ANADIR, ANADIR)}
      />
    </div>
  );
}
