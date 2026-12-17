import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Info, Loader2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Punto } from "../modelo";
import {
  cambiarActivoPunto,
  cambiarPideFoto,
  cambiosDeOrden,
  cocheSigueDeAlta,
  conCambios,
  conNuevo,
  conOrden,
  crearPunto,
  editarPunto,
  guardarOrden,
  mensajeGestion,
  mover,
  ordenActual,
  siguienteOrden,
  useAvisoAlSalir,
  useCacheGestion,
  useEnfocar,
  type CocheGestion,
  type DatosGestion,
  type DatosPunto,
} from "../useGestion";
import { aZona, NOMBRE_ZONA, ZONAS, type Zona } from "../ilustraciones/catalogo";
import { AvisoError, Vacio } from "./comunes";
import { BotonesOrden, DESACTIVADO, DialogoBaja, Grupo, MenuFila, OPCION, OPCION_PELIGRO } from "./GestionComunes";
import { ALTO_DIALOGO } from "./zonasSeguras";

// Gestión > Puntos de limpieza (DISENO §7.2, TEXTOS §7): la lista de cada coche.
// Un punto es común (coche_id vacío) o propio de un coche, y puede pedir foto.
// Dar de baja pone activo = false: los resultados ya guardados se conservan.

const ANADIR = "[data-anadir]";
const opciones = (id: string) => `[data-opciones="${id}"]`;
/** Valor del selector para los puntos comunes (los coches van por su id). */
const COMUNES = "comunes";
/** Valor del selector de zona cuando no hay ninguna (Radix no admite ""). */
const SIN_ZONA = "ninguna";
/** El interruptor se ve igual (24 px de alto); el `after` alarga su objetivo táctil a 44 × 44 px, contando el borde de 2 px. */
const OBJETIVO_44 = "relative after:absolute after:-inset-x-0.5 after:-inset-y-3";

/** Cambia en la caché solo esos campos de un punto. */
const conCambiosPunto = (id: string, cambios: Partial<Punto>) => (d: DatosGestion) => ({ ...d, puntos: conCambios(d.puntos, id, cambios) });

function DialogoPunto({
  abierto,
  punto,
  lista,
  coches,
  orden,
  onCerrar,
  alCerrarFoco,
  onCreado,
  onEditado,
  onCocheDeBaja,
}: {
  abierto: boolean;
  // `punto` y `lista` son los de cuando se abrió: si llega un aviso de otro administrador, lo escrito no cambia
  punto: Punto | null;
  /** Lista que se estaba viendo: el alta se aplica a ella salvo que se cambie. */
  lista: string;
  /** Todos, al día. Solo se ofrecen los de alta. */
  coches: CocheGestion[];
  orden: number;
  onCerrar: () => void;
  alCerrarFoco: () => void;
  onCreado: (p: Punto) => Promise<void>;
  onEditado: (id: string, cambios: Partial<DatosPunto>) => Promise<void>;
  /** El coche elegido ya no está de alta: hay que releer la lista. */
  onCocheDeBaja: () => void;
}) {
  const [nombre, setNombre] = useState("");
  const [nombreEn, setNombreEn] = useState("");
  const [zona, setZona] = useState<Zona | null>(null);
  const [pideFoto, setPideFoto] = useState(false);
  const [aplica, setAplica] = useState(COMUNES);
  const [errorNombre, setErrorNombre] = useState<string | null>(null);
  const [errorAplica, setErrorAplica] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const campoNombre = useRef<HTMLInputElement>(null);
  const campoAplica = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    setNombre(punto?.nombre ?? "");
    setNombreEn(punto?.nombreEn ?? "");
    setZona(punto?.zona ?? null);
    setPideFoto(punto?.pideFoto ?? false);
    setAplica(punto ? (punto.cocheId ?? COMUNES) : lista);
    setErrorNombre(null);
    setErrorAplica(null);
    setError(null);
  }, [abierto, punto, lista]);

  const sucio =
    abierto &&
    (nombre !== (punto?.nombre ?? "") ||
      nombreEn !== (punto?.nombreEn ?? "") ||
      zona !== (punto?.zona ?? null) ||
      pideFoto !== (punto?.pideFoto ?? false));
  useAvisoAlSalir(sucio || guardando);

  const guardar = async () => {
    if (guardando) return;
    if (!nombre.trim()) {
      setErrorNombre("Escribe el nombre del punto.");
      campoNombre.current?.focus();
      return;
    }
    setErrorNombre(null);
    setErrorAplica(null);
    setError(null);
    setGuardando(true);
    try {
      const datos = { nombre, nombreEn, zona, pideFoto };
      if (punto) {
        await onEditado(punto.id, await editarPunto(punto, datos));
      } else if (aplica !== COMUNES && !(await cocheSigueDeAlta(aplica))) {
        // Otro administrador lo ha dado de baja mientras se escribía: se elige otro, sin perder nada
        setErrorAplica("Ese coche ya está de baja. Elige otro.");
        campoAplica.current?.focus();
        onCocheDeBaja();
        return;
      } else {
        await onCreado(await crearPunto(datos, aplica === COMUNES ? null : aplica, orden));
      }
      onCerrar();
    } catch (e) {
      setError(mensajeGestion(e));
    } finally {
      setGuardando(false);
    }
  };

  const noCerrar = (e: Event) => guardando && e.preventDefault();
  const deAlta = coches.filter((c) => c.activo);
  const nombreCoche = (id: string | null) => (id ? (coches.find((c) => c.id === id)?.nombre ?? "") : "Todos los coches");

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
          <DialogTitle>{punto ? "Editar punto" : "Añadir punto"}</DialogTitle>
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
            <Label htmlFor="punto-nombre">Nombre del punto</Label>
            <Input
              id="punto-nombre"
              ref={campoNombre}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={80}
              autoComplete="off"
              autoFocus
              aria-invalid={!!errorNombre || undefined}
              aria-describedby={errorNombre ? "punto-nombre-error" : undefined}
              className="h-11"
            />
            {errorNombre && (
              <p id="punto-nombre-error" role="alert" className="text-sm text-peligro-texto">
                {errorNombre}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="punto-nombre-en">Nombre en inglés (opcional)</Label>
            <Input
              id="punto-nombre-en"
              lang="en"
              value={nombreEn}
              onChange={(e) => setNombreEn(e.target.value)}
              maxLength={80}
              autoComplete="off"
              aria-describedby="punto-nombre-en-ayuda"
              className="h-11"
            />
            <p id="punto-nombre-en-ayuda" className="text-xs text-muted-foreground">
              Lo ve quien usa la app en inglés. Si lo dejas vacío, sale el nombre en español.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="punto-zona">Zona del dibujo (opcional)</Label>
            <Select value={zona ?? SIN_ZONA} onValueChange={(v) => setZona(aZona(v))}>
              <SelectTrigger id="punto-zona" className="h-11" aria-describedby="punto-zona-ayuda">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SIN_ZONA} className="min-h-11">
                  Sin zona
                </SelectItem>
                {ZONAS.map((z) => (
                  <SelectItem key={z} value={z} className="min-h-11">
                    {NOMBRE_ZONA[z]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p id="punto-zona-ayuda" className="text-xs text-muted-foreground">
              Parte del coche que se señala en este paso. Si su dibujo no la tiene, sale el coche entero.
            </p>
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <Label htmlFor="punto-foto">Pide foto</Label>
              <p id="punto-foto-ayuda" className="text-xs text-muted-foreground">
                El empleado tiene que hacer una foto para marcar este punto.
              </p>
            </div>
            <Switch id="punto-foto" checked={pideFoto} onCheckedChange={setPideFoto} aria-describedby="punto-foto-ayuda" className={cn("mt-1", OBJETIVO_44)} />
          </div>

          {punto ? (
            // A qué se aplica no se cambia al editar: lo ya hecho en este punto es de esos coches
            <div className="space-y-1">
              <p className="text-sm font-medium">Se aplica a</p>
              <p className="text-sm">{nombreCoche(punto.cocheId)}</p>
              <p className="text-xs text-muted-foreground">Para cambiarlo, da de baja este punto y añade otro.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="punto-aplica">Se aplica a</Label>
              {/* Si el coche elegido se da de baja, deja de estar en la lista: se pide elegir. Un
                  aviso con "" (Radix lo puede mandar al desaparecer su opción) no es una elección */}
              <Select
                value={aplica === COMUNES || deAlta.some((c) => c.id === aplica) ? aplica : ""}
                onValueChange={(v) => {
                  if (!v) return;
                  setAplica(v);
                  setErrorAplica(null);
                }}
              >
                <SelectTrigger
                  id="punto-aplica"
                  ref={campoAplica}
                  aria-invalid={!!errorAplica || undefined}
                  aria-describedby={errorAplica ? "punto-aplica-error" : undefined}
                  className="h-11"
                >
                  <SelectValue placeholder="Elige un coche" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={COMUNES} className="min-h-11">
                    Todos los coches
                  </SelectItem>
                  {deAlta.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="min-h-11">
                      {c.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errorAplica && (
                <p id="punto-aplica-error" role="alert" className="text-sm text-peligro-texto">
                  {errorAplica}
                </p>
              )}
            </div>
          )}

          {error && <AvisoError>{error}</AvisoError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => !guardando && onCerrar()}>
              Cancelar
            </Button>
            <Button type="submit" aria-disabled={guardando || undefined} className={DESACTIVADO}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {punto ? "Guardar cambios" : "Añadir punto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FilaPunto({
  p,
  primero,
  ultimo,
  bloqueado,
  enLinea,
  guardandoFoto,
  onFoto,
  onMover,
  onEditar,
  onBaja,
  onAlta,
}: {
  p: Punto;
  primero: boolean;
  ultimo: boolean;
  bloqueado: boolean;
  enLinea: boolean;
  guardandoFoto: boolean;
  onFoto: (pide: boolean) => void;
  onMover: (paso: -1 | 1) => void;
  onEditar: () => void;
  onBaja: () => void;
  onAlta: () => void;
}) {
  const noFoto = guardandoFoto || !enLinea;
  return (
    <li className={cn("flex items-center gap-3 px-4 py-3", !p.activo && "bg-muted/40")}>
      <div className="min-w-0 flex-1">
        <p id={`punto-${p.id}`} className={cn("break-words font-medium", !p.activo && "text-muted-foreground")}>
          {p.nombre}
        </p>
        {p.activo ? (
          // «Pide foto» se guarda al momento (DISENO §7.2); la etiqueta también lo cambia
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm text-muted-foreground">
            <span id={`pide-foto-${p.id}`}>Pide foto</span>
            <Switch
              checked={p.pideFoto}
              onCheckedChange={(v) => !noFoto && onFoto(v)}
              aria-labelledby={`punto-${p.id} pide-foto-${p.id}`}
              aria-disabled={noFoto || undefined}
              aria-busy={guardandoFoto || undefined}
              className={cn(DESACTIVADO, OBJETIVO_44)}
            />
          </label>
        ) : (
          p.pideFoto && <p className="text-sm text-muted-foreground">Pide foto</p>
        )}
      </div>
      {p.activo && <BotonesOrden id={p.id} nombre={p.nombre} primero={primero} ultimo={ultimo} bloqueado={bloqueado} onMover={onMover} />}
      <MenuFila id={p.id} nombre={p.nombre}>
        {p.activo ? (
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

export function GestionPuntos({ datos, enLinea, anunciar }: { datos: DatosGestion; enLinea: boolean; anunciar: (texto: string) => void }) {
  const cache = useCacheGestion();
  const enfocar = useEnfocar();
  const [lista, setLista] = useState(COMUNES);
  const [dialogo, setDialogo] = useState<{ abierto: boolean; punto: Punto | null; lista: string; volverA: string }>({
    abierto: false,
    punto: null,
    lista: COMUNES,
    volverA: ANADIR,
  });
  const [baja, setBaja] = useState<{ abierto: boolean; punto: Punto | null }>({ abierto: false, punto: null });
  const [moviendo, setMoviendo] = useState(false);
  const [guardandoFoto, setGuardandoFoto] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const cochesActivos = datos.coches.filter((c) => c.activo);
  // Si el coche elegido se da de baja (aquí o desde otro sitio), se vuelve a los comunes
  const actual = lista !== COMUNES && !cochesActivos.some((c) => c.id === lista) ? COMUNES : lista;
  const cocheId = actual === COMUNES ? null : actual;
  const deLista = datos.puntos.filter((p) => p.cocheId === cocheId);
  const activos = deLista.filter((p) => p.activo);
  const deBaja = deLista.filter((p) => !p.activo);
  const heredados = cocheId ? datos.puntos.filter((p) => p.cocheId === null && p.activo) : [];

  const abrirAlta = () => enLinea && setDialogo({ abierto: true, punto: null, lista: actual, volverA: ANADIR });

  const creado = async (p: Punto) => {
    await cache.poner((d) => ({ ...d, puntos: conNuevo(d.puntos, p) }));
    // Se enseña la lista donde ha quedado el punto
    setLista(p.cocheId ?? COMUNES);
    toast.success(`${p.nombre} añadido`);
    void cache.releer();
  };

  const editado = async (id: string, cambios: Partial<DatosPunto>) => {
    await cache.poner(conCambiosPunto(id, cambios));
    toast.success("Cambios guardados");
    void cache.releer();
  };

  const cambiarFoto = async (p: Punto, pide: boolean) => {
    if (guardandoFoto.has(p.id) || !enLinea) return;
    setGuardandoFoto((s) => new Set(s).add(p.id));
    setError(null);
    await cache.poner(conCambiosPunto(p.id, { pideFoto: pide }));
    try {
      await cambiarPideFoto(p.id, pide);
      // Otra vez: una relectura a mitad puede haber traído lo de antes
      await cache.poner(conCambiosPunto(p.id, { pideFoto: pide }));
      toast.success(pide ? `${p.nombre} pide foto` : `${p.nombre} ya no pide foto`);
    } catch (e) {
      await cache.poner(conCambiosPunto(p.id, { pideFoto: !pide }));
      setError(mensajeGestion(e));
    } finally {
      setGuardandoFoto((s) => {
        const n = new Set(s);
        n.delete(p.id);
        return n;
      });
      void cache.releer();
    }
  };

  const moverPunto = async (p: Punto, paso: -1 | 1) => {
    if (moviendo || !enLinea) return;
    const nueva = mover(activos, p.id, paso);
    if (nueva === activos) return;
    const cambios = cambiosDeOrden(nueva);
    const anteriores = ordenActual(activos, cambios);
    setMoviendo(true);
    setError(null);
    const ponerOrden = (ordenes: typeof cambios) => cache.poner((d) => ({ ...d, puntos: conOrden(d.puntos, ordenes) }));
    await ponerOrden(cambios);
    enfocar(`[data-mover="${p.id}:${paso}"]`);
    try {
      await guardarOrden(
        "limpieza_puntos",
        nueva.map((x) => x.id),
      );
      // Otra vez: una relectura a mitad puede haber traído el orden de antes
      await ponerOrden(cambios);
      anunciar(`${p.nombre}: puesto ${nueva.findIndex((x) => x.id === p.id) + 1} de ${nueva.length}`);
    } catch (e) {
      // No se ha guardado nada: se ve otra vez el orden de antes, también sin red
      await ponerOrden(anteriores);
      enfocar(`[data-mover="${p.id}:${paso}"]`);
      setError(mensajeGestion(e));
    } finally {
      setMoviendo(false);
      void cache.releer();
    }
  };

  const volverAlta = async (p: Punto) => {
    setError(null);
    try {
      await cache.poner(conCambiosPunto(p.id, await cambiarActivoPunto(p.id, true, siguienteOrden(datos.puntos))));
      enfocar(opciones(p.id));
      toast.success(`${p.nombre} vuelve a la lista`);
    } catch (e) {
      setError(mensajeGestion(e));
    } finally {
      void cache.releer();
    }
  };

  const confirmarBaja = async () => {
    const p = baja.punto;
    if (!p) return;
    await cache.poner(conCambiosPunto(p.id, await cambiarActivoPunto(p.id, false)));
    toast.success(`${p.nombre} dado de baja`);
    void cache.releer();
  };

  const botonAnadir = (clase?: string) => (
    <Button data-anadir className={cn("gap-2", DESACTIVADO, clase)} aria-disabled={!enLinea || undefined} onClick={abrirAlta}>
      <Plus className="h-4 w-4" aria-hidden="true" /> Añadir punto
    </Button>
  );

  const fila = (p: Punto, i: number, de: Punto[]) => (
    <FilaPunto
      key={p.id}
      p={p}
      primero={i === 0}
      ultimo={i === de.length - 1}
      bloqueado={moviendo || !enLinea}
      enLinea={enLinea}
      guardandoFoto={guardandoFoto.has(p.id)}
      onFoto={(pide) => void cambiarFoto(p, pide)}
      onMover={(paso) => void moverPunto(p, paso)}
      onEditar={() => setDialogo({ abierto: true, punto: p, lista: actual, volverA: opciones(p.id) })}
      onBaja={() => setBaja({ abierto: true, punto: p })}
      onAlta={() => void volverAlta(p)}
    />
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full space-y-1.5 sm:w-72">
          <Label htmlFor="puntos-lista">Qué puntos ver</Label>
          <Select value={actual} onValueChange={setLista}>
            <SelectTrigger id="puntos-lista" className="h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={COMUNES} className="min-h-11">
                Comunes a todos los coches
              </SelectItem>
              {cochesActivos.map((c) => (
                <SelectItem key={c.id} value={c.id} className="min-h-11">
                  Propios de {c.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {activos.length > 0 && botonAnadir()}
      </div>

      <p className="flex items-start gap-3 rounded-xl border bg-muted/40 p-3 text-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        Los cambios afectan a las limpiezas que aún no se han enviado. Las enviadas no cambian.
      </p>

      {error && <AvisoError>{error}</AvisoError>}

      {activos.length > 0 ? (
        <ul className="divide-y overflow-hidden rounded-xl border" aria-busy={moviendo || undefined}>
          {activos.map((p, i) => fila(p, i, activos))}
        </ul>
      ) : cocheId ? (
        <Vacio titulo="Este coche no tiene puntos propios. Le tocan los comunes.">{botonAnadir("mt-4")}</Vacio>
      ) : (
        <Vacio titulo="Todavía no hay puntos.">
          <p className="text-sm">Sin puntos, los coches no se pueden marcar como limpios.</p>
          {botonAnadir("mt-4")}
        </Vacio>
      )}

      {heredados.length > 0 && (
        <Grupo titulo="Estos puntos también le tocan:">
          <ul className="divide-y overflow-hidden rounded-xl border">
            {heredados.map((p) => (
              <li key={p.id} className="px-4 py-3 text-muted-foreground">
                <p className="break-words font-medium">{p.nombre}</p>
                {p.pideFoto && <p className="text-sm">Pide foto</p>}
              </li>
            ))}
          </ul>
        </Grupo>
      )}

      {deBaja.length > 0 && (
        <Grupo titulo="De baja">
          <ul className="divide-y overflow-hidden rounded-xl border">{deBaja.map((p, i) => fila(p, i, deBaja))}</ul>
        </Grupo>
      )}

      <DialogoPunto
        abierto={dialogo.abierto}
        punto={dialogo.punto}
        lista={dialogo.lista}
        coches={datos.coches}
        orden={siguienteOrden(datos.puntos)}
        onCerrar={() => setDialogo((d) => ({ ...d, abierto: false }))}
        alCerrarFoco={() => enfocar(dialogo.volverA, ANADIR)}
        onCreado={creado}
        onEditado={editado}
        onCocheDeBaja={() => void cache.releer()}
      />
      <DialogoBaja
        abierto={baja.abierto}
        titulo={`¿Dar de baja ${baja.punto?.nombre ?? ""}?`}
        texto="Deja de pedirse en las limpiezas que aún no se han enviado. Lo ya hecho se conserva."
        onConfirmar={confirmarBaja}
        onCerrar={() => setBaja((b) => ({ ...b, abierto: false }))}
        alCerrarFoco={() => enfocar(baja.punto ? opciones(baja.punto.id) : ANADIR, ANADIR)}
      />
    </div>
  );
}
