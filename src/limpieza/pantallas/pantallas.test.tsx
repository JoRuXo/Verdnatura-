import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import type { Rol } from "@/auth/acceso";

// Esta semana y la ficha del coche con una base de datos simulada y datos
// inventados (Coche 1…, «Persona de prueba», @example.com).

type Fila = Record<string, unknown>;
const bd = vi.hoisted(() => ({
  rol: "limpieza" as "admin" | "equipo" | "limpieza",
  yo: "p-empleado",
  /** Quien mira es la cuenta del creador: el trigger le deja revisar las suyas. */
  propietario: false,
  limpiezas: [] as Fila[],
  puntos: [] as Fila[],
  cochesActivos: 0,
  errorSemana: null as unknown,
  errorEnvio: null as unknown,
  errorSubida: null as unknown,
  /** Fallo forzado al aprobar o rechazar (además de las reglas del trigger que se simulan). */
  errorRevision: null as unknown,
  /** Fallo al leer una limpieza suelta (ficha o revisión). */
  errorUna: null as unknown,
  /** Aprobar o rechazar se queda esperando hasta `liberar`. */
  pausarRevision: false,
  /** Pedir enlaces de fotos se queda esperando hasta `liberar`. */
  pausarFirmas: false,
  firmas: 0,
  columnas: [] as string[],
  /** Lo que pasa en la base de datos justo cuando falla la subida (p. ej. la envían desde otro móvil). */
  alFallarSubida: null as null | (() => void),
  alCambiarSesion: null as null | ((evento: string) => void),
  pausarResultados: false,
  /** Fallo forzado al guardar un punto (limpieza_resultados). */
  errorResultados: null as unknown,
  /** La subida de una foto se queda esperando hasta `liberar`. */
  pausarSubida: false,
  liberar: [] as (() => void)[],
  escrituras: [] as { tabla: string; op: string; datos: unknown }[],
  subidas: [] as string[],
  rpc: [] as string[],
}));

vi.mock("@/integrations/supabase/client", () => {
  type Consulta = { tabla: string; op: string; datos: unknown; filtros: string[]; head: boolean; uno: boolean };

  // Filtros «campo=valor» y «campo!=valor» de .eq() y .neq() sobre las limpiezas
  const filtrar = (filas: Fila[], filtros: string[]) =>
    filas.filter((f) =>
      filtros.every((filtro) => {
        if (filtro.startsWith("not:")) return !filtro.includes(String(f.id));
        const [campo, valor] = filtro.split(/!?=/);
        if (!(campo in f)) return true;
        return filtro.includes("!=") ? String(f[campo]) !== valor : String(f[campo]) === valor;
      }),
    );

  // Las reglas del trigger limpieza_reglas al aprobar o rechazar (las que importan a la pantalla)
  const revisar = (fila: Fila | undefined, datos: { estado: string; comentario?: string }) => {
    if (bd.errorRevision) return bd.errorRevision;
    if (!fila) return null;
    if (fila.estado !== "enviada") return { code: "P0001", hint: "ya_revisada", message: "Solo se puede aprobar o rechazar una limpieza enviada" };
    if (fila.limpiado_por === bd.yo && !bd.propietario) return { code: "P0001", hint: "propia", message: "No puedes revisar una limpieza que has hecho tú" };
    if (datos.estado === "rechazada" && !datos.comentario?.trim()) return { code: "P0001", hint: "sin_comentario", message: "Hay que escribir un comentario" };
    return null;
  };

  const responder = (q: Consulta): unknown => {
    if (q.tabla === "coches") return { count: bd.cochesActivos, data: null, error: null };
    if (q.tabla === "limpieza_eventos") return { data: [{ autor: "Empleado de prueba" }], error: null };
    if (q.tabla === "limpiezas" && q.head) return { count: filtrar(bd.limpiezas, q.filtros).length, data: null, error: null };
    if (q.tabla === "limpiezas" && q.op === "update" && ["aprobada", "rechazada"].includes((q.datos as { estado: string }).estado)) {
      const datos = q.datos as { estado: string; comentario?: string };
      bd.escrituras.push({ tabla: q.tabla, op: q.op, datos });
      const guardar = () => {
        // Los filtros del UPDATE (id, estado y limpiado_en) deciden qué fila se toca: puede ser ninguna
        const [fila] = filtrar(bd.limpiezas, q.filtros);
        const error = revisar(fila, datos);
        if (error) return { data: null, error };
        if (fila) Object.assign(fila, datos, { revisado_por: bd.yo, revisado_en: new Date().toISOString() });
        return { data: fila ? [{ id: fila.id }] : [], error: null };
      };
      if (bd.pausarRevision) return new Promise((r) => bd.liberar.push(() => r(guardar())));
      return guardar();
    }
    if (q.tabla === "limpieza_puntos") return { data: bd.puntos, error: null };
    if (q.tabla === "limpiezas" && q.op === "update") {
      bd.escrituras.push({ tabla: q.tabla, op: q.op, datos: q.datos });
      if (bd.errorEnvio) return { data: null, error: bd.errorEnvio };
      const id = q.filtros.find((f) => f.startsWith("id="))?.slice(3);
      const fila = bd.limpiezas.find((l) => l.id === id);
      if (fila) Object.assign(fila, q.datos, { limpiado_por: bd.yo, limpiado_en: new Date().toISOString() });
      return { data: fila ? [{ id }] : [], error: null };
    }
    if (q.tabla === "limpiezas" && q.uno) {
      if (bd.errorUna) return { data: null, error: bd.errorUna };
      const id = q.filtros.find((f) => f.startsWith("id="))?.slice(3);
      return { data: structuredClone(bd.limpiezas.find((l) => l.id === id) ?? null), error: null };
    }
    if (q.tabla === "limpiezas") return bd.errorSemana ? { data: null, error: bd.errorSemana } : { data: structuredClone(filtrar(bd.limpiezas, q.filtros)), error: null };
    if (q.tabla === "limpieza_resultados") {
      const datos = q.datos as { limpieza_id: string; punto_id: string; hecho: boolean; ruta_foto?: string; foto_en?: string };
      bd.escrituras.push({ tabla: q.tabla, op: q.op, datos });
      if (bd.errorResultados) return { data: null, error: bd.errorResultados };
      const fila = bd.limpiezas.find((l) => l.id === datos.limpieza_id);
      const resultados = (fila?.limpieza_resultados ?? []) as Fila[];
      const antes = resultados.find((r) => r.punto_id === datos.punto_id);
      const nuevo = { ...antes, ...datos, ruta_foto: datos.ruta_foto ?? antes?.ruta_foto ?? null, created_at: "", updated_at: "" };
      // La foto más nueva gana (mejora 11, trigger de la base de datos): una foto con `foto_en`
      // anterior (o sin ella) a la guardada no cambia la fila, y no da error. Se conservan la ruta,
      // `foto_en` y también `hecho`: una foto vieja en cola no vuelve a marcar un punto desmarcado
      if (datos.ruta_foto && antes?.foto_en && (!datos.foto_en || datos.foto_en < String(antes.foto_en))) {
        Object.assign(nuevo, { ruta_foto: antes.ruta_foto, foto_en: antes.foto_en, hecho: antes.hecho });
      }
      if (fila) fila.limpieza_resultados = [...resultados.filter((r) => r !== antes), nuevo];
      const respuesta = { data: [{ punto_id: nuevo.punto_id, hecho: nuevo.hecho, ruta_foto: nuevo.ruta_foto }], error: null };
      if (bd.pausarResultados) return new Promise((r) => bd.liberar.push(() => r(respuesta)));
      return respuesta;
    }
    return { data: [], error: null };
  };

  const consulta = (tabla: string) => {
    const q: Consulta = { tabla, op: "select", datos: undefined, filtros: [], head: false, uno: false };
    const b = {
      select: (c?: string, o?: { head?: boolean }) => (bd.columnas.push(`${tabla}: ${c}`), (q.head = !!o?.head), b),
      or: (f: string) => (q.filtros.push(f), b),
      eq: (c: string, v: unknown) => (q.filtros.push(`${c}=${String(v)}`), b),
      neq: (c: string, v: unknown) => (q.filtros.push(`${c}!=${String(v)}`), b),
      not: (c: string, _op: string, v: unknown) => (q.filtros.push(`not:${c}=${String(v)}`), b),
      order: () => b,
      limit: () => b,
      maybeSingle: () => ((q.uno = true), b),
      update: (d: unknown) => ((q.op = "update"), (q.datos = d), b),
      upsert: (d: unknown) => ((q.op = "upsert"), (q.datos = d), b),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(responder(q)).then(ok, ko),
    };
    return b;
  };

  return {
    supabase: {
      from: consulta,
      auth: {
        onAuthStateChange: (f: (evento: string) => void) => {
          bd.alCambiarSesion = f;
          return { data: { subscription: { unsubscribe: () => {} } } };
        },
      },
      rpc: async (nombre: string) => (bd.rpc.push(nombre), { data: 0, error: null }),
      storage: {
        from: () => ({
          upload: async (ruta: string) => {
            if (bd.errorSubida) {
              bd.alFallarSubida?.();
              return { data: null, error: bd.errorSubida };
            }
            if (bd.pausarSubida) await new Promise<void>((r) => bd.liberar.push(r));
            bd.subidas.push(ruta);
            return { data: { path: ruta }, error: null };
          },
          createSignedUrls: async (rutas: string[]) => {
            bd.firmas += 1;
            if (bd.pausarFirmas) await new Promise<void>((r) => bd.liberar.push(r));
            return { data: rutas.map((r) => ({ path: r, signedUrl: `https://fotos.example.com/${r}` })), error: null };
          },
        }),
      },
    },
  };
});
vi.mock("@/auth/sesion", () => ({
  usePerfil: () => ({ id: bd.yo, nombre: "Persona de prueba", email: "prueba@example.com", rol: bd.rol as Rol, activo: true, propietario: bd.propietario }),
}));
vi.mock("@/components/BarraSuperior", () => ({ BarraSuperior: () => <header>Barra</header> }));
// `toast(…)` también se llama como función (aviso de «Aprobación cancelada»)
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn((..._a: unknown[]) => "aviso"), error: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import PaginaLimpieza from "../PaginaLimpieza";
import { semanaActual, semanaDe } from "../modelo";
import { ESPERA_APROBAR, GUARDA_PASO, GUARDA_REVISION } from "../useLimpieza";
import { cambiarIdioma } from "@/lib/idioma";
import { terminarAntesDeSalir } from "@/auth/antesDeSalir";

beforeAll(() => {
  // Radix mide la casilla; jsdom no trae ResizeObserver ni URL.createObjectURL
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:foto-local-${++n}`);
  URL.revokeObjectURL = vi.fn();
});

// --- Datos inventados -------------------------------------------------------
// Siempre martes a media mañana: de miércoles a domingo lo pendiente saldría «Retrasado».
// Es el reloj de verdad, desplazado: sigue corriendo igual y no toca los temporizadores.
const RelojReal = Date;
const desfase = RelojReal.parse("2026-12-15T09:00:00Z") - RelojReal.now();
class RelojEnMartes extends RelojReal {
  constructor(...args: unknown[]) {
    super(...((args.length ? args : [RelojReal.now() + desfase]) as [number]));
  }
  static now = () => RelojReal.now() + desfase;
}
globalThis.Date = RelojEnMartes as DateConstructor;
afterAll(() => void (globalThis.Date = RelojReal));
const ESTA = semanaActual();
const PASADA = (() => {
  const d = new Date(`${ESTA}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7);
  return semanaDe(d.toISOString().slice(0, 10));
})();
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const coche = (n: number, activo = true) => ({ id: `c-${n}`, nombre: `Coche ${n}`, nombre_en: "", ilustracion: null, alias: "", orden: n, activo, created_at: "", updated_at: "" });
const limpieza = (n: number, o: Fila = {}): Fila => ({
  id: id(n),
  coche_id: `c-${n}`,
  semana: ESTA,
  estado: "pendiente",
  limpiado_por: null,
  limpiado_en: null,
  revisado_por: null,
  revisado_en: null,
  comentario: "",
  created_at: "",
  updated_at: "",
  coches: coche(n),
  limpieza_resultados: [],
  ...o,
});
const punto = (pid: string, nombre: string, orden: number, o: Fila = {}): Fila => ({
  id: pid,
  coche_id: null,
  nombre,
  nombre_en: "",
  zona: null,
  pide_foto: false,
  orden,
  activo: true,
  created_at: "",
  updated_at: "",
  ...o,
});
const PUNTOS = [punto("p-volante", "Volante", 2), punto("p-asientos", "Asientos", 1), punto("p-cristales", "Cristales", 3, { pide_foto: true })];

/** Para cambiar de pantalla sin tocar nada de ella (como el botón atrás) y para releer como el tiempo real. */
let irA: (ruta: string, opciones?: { state?: unknown }) => void = () => {};
let cliente: QueryClient;

function Donde() {
  irA = useNavigate();
  return <output data-testid="ruta">{useLocation().pathname}</output>;
}

const abrir = (ruta: string, { navegador = false } = {}) => {
  cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const app = (
    <>
      <Routes>
        <Route path="/limpieza/*" element={<PaginaLimpieza />} />
        <Route path="/" element={<h1>Almacén</h1>} />
      </Routes>
      <Donde />
    </>
  );
  // `navegador`: con la dirección y el historial de verdad, como en la app
  if (navegador) window.history.pushState(null, "", ruta);
  return render(
    <QueryClientProvider client={cliente}>
      {navegador ? <BrowserRouter>{app}</BrowserRouter> : <MemoryRouter initialEntries={[ruta]}>{app}</MemoryRouter>}
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  Object.assign(bd, {
    rol: "limpieza",
    yo: "p-empleado",
    propietario: false,
    limpiezas: [],
    puntos: PUNTOS,
    cochesActivos: 0,
    errorSemana: null,
    errorEnvio: null,
    errorSubida: null,
    errorRevision: null,
    errorUna: null,
    pausarRevision: false,
    pausarFirmas: false,
    firmas: 0,
    columnas: [],
    alFallarSubida: null,
    pausarResultados: false,
    errorResultados: null,
    pausarSubida: false,
    liberar: [],
    escrituras: [],
    subidas: [],
    rpc: [],
  });
  // Sin el rato en que los botones de la revisión no hacen caso; lo miran sus propias pruebas
  GUARDA_REVISION.ms = 0;
  GUARDA_PASO.ms = 0;
  toast.mockClear();
  toast.success.mockClear();
  toast.error.mockClear();
  toast.dismiss.mockClear();
});
afterEach(() => {
  bd.liberar.forEach((f) => f());
  // Las aprobaciones en espera viven fuera de las pantallas: no pasan de una prueba a otra
  act(() => bd.alCambiarSesion?.("SIGNED_OUT"));
  act(() => cambiarIdioma("es"));
  ESPERA_APROBAR.ms = 5000;
});
// En cualquier prueba de este archivo: con el rol limpieza, ninguna pantalla pide las notas de los coches
afterEach(() => {
  if (bd.rol === "limpieza") expect(bd.columnas.filter((c) => c.includes("notas"))).toEqual([]);
});

// ---------------------------------------------------------------------------
describe("Esta semana", () => {
  it("al abrir la sección llama a preparar_semana() y ordena por urgencia", async () => {
    bd.cochesActivos = 4;
    bd.limpiezas = [
      limpieza(4),
      limpieza(1, { estado: "enviada", limpiado_por: "p-empleado", limpiado_en: new Date().toISOString() }),
      limpieza(2, { semana: PASADA }),
      limpieza(3, { estado: "rechazada", comentario: "Los cristales siguen sucios", limpiado_por: "p-empleado" }),
      limpieza(5, { estado: "aprobada", revisado_en: new Date().toISOString() }),
    ];
    abrir("/limpieza");

    const porHacer = await screen.findByRole("heading", { name: "Por hacer" });
    expect(bd.rpc).toContain("preparar_semana");

    const filas = within(porHacer.parentElement!).getAllByRole("link");
    expect(filas.map((f) => f.getAttribute("aria-label")?.split(",")[0])).toEqual(["Coche 3", "Coche 2", "Coche 4"]);
    // La rechazada enseña el comentario; la de la semana pasada, «Retrasada» y su martes
    expect(screen.getByText("«Los cristales siguen sucios»")).toBeInTheDocument();
    expect(filas[1]).toHaveAccessibleName(/^Coche 2, Retrasado, Martes \d+ de \w+$/);
    expect(filas[0]).toHaveAccessibleName("Coche 3, Hay que corregir");
    expect(screen.getByRole("link", { name: "Coche 1, Limpio" })).toBeInTheDocument();
    expect(within(filas[0]).getByText("Hay que corregir")).toBeInTheDocument();
    expect(within(filas[1]).getByText("Retrasado")).toBeInTheDocument();
    expect(within(filas[1]).getByText(/^Martes \d+ de \w+$/)).toBeInTheDocument();
    expect(filas[0]).toHaveAttribute("href", `/limpieza/ficha/${id(3)}`);

    expect(screen.getByRole("heading", { name: "Enviadas" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Aprobadas" })).toBeInTheDocument();
    expect(screen.getAllByText("Limpio")).toHaveLength(2);
    expect(screen.getByRole("heading", { level: 1, name: "¿Cuál vas a limpiar?" })).toBeInTheDocument();
    expect(screen.getByText("Te quedan 3")).toBeInTheDocument();
  });

  it("cada tarjeta lleva su dibujo y, si está empezado, «Seguir: n de m»; con uno solo, «Te queda 1»", async () => {
    bd.cochesActivos = 1;
    bd.limpiezas = [limpieza(1, { coches: { ...coche(1), ilustracion: "carretilla" }, limpieza_resultados: [{ limpieza_id: id(1), punto_id: "p-asientos", hecho: true, ruta_foto: null }] })];
    abrir("/limpieza");
    const tarjeta = await screen.findByRole("link", { name: "Coche 1, Seguir: 1 de 3" });
    expect(within(tarjeta).getByText("Seguir: 1 de 3")).toBeInTheDocument();
    expect(tarjeta.querySelector("image")?.getAttribute("href")).toContain("carretilla");
    expect(screen.getByText("Te queda 1")).toBeInTheDocument();
  });

  it("una devuelta a otra persona sale en la lista, pero no cuenta como suya", async () => {
    bd.cochesActivos = 1;
    bd.limpiezas = [limpieza(1, { estado: "rechazada", comentario: "Repasar", limpiado_por: "p-otra" })];
    abrir("/limpieza");
    expect(await screen.findByRole("heading", { level: 1, name: "No te queda nada por hacer" })).toBeInTheDocument();
    expect(screen.getByText("Hay que corregir")).toBeInTheDocument();
    expect(screen.queryByText(/^Te queda/)).not.toBeInTheDocument();
  });

  it("«English» cambia la pantalla al momento, también el idioma del documento; el coche sin nombre en inglés sale en español", async () => {
    bd.cochesActivos = 2;
    bd.limpiezas = [limpieza(1, { coches: { ...coche(1), nombre_en: "Green tractor" } }), limpieza(2)];
    abrir("/limpieza");
    await screen.findByRole("heading", { level: 1, name: "¿Cuál vas a limpiar?" });
    const ingles = screen.getByRole("button", { name: "English" });
    expect(ingles).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(ingles);
    expect(screen.getByRole("heading", { level: 1, name: "Which one will you clean?" })).toBeInTheDocument();
    expect(ingles).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("2 left")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Green tractor" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Coche 2" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation")).getAllByRole("link").map((a) => a.textContent)).toEqual(["This week", "History"]);
    expect(document.documentElement.lang).toBe("en");
    fireEvent.click(screen.getByRole("button", { name: "Español" }));
    expect(screen.getByRole("heading", { level: 1, name: "¿Cuál vas a limpiar?" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("es");
  });

  it("Revisar y Gestión siguen en español aunque se haya elegido inglés", async () => {
    cambiarIdioma("en");
    bd.rol = "admin";
    bd.yo = "p-jefe";
    abrir("/limpieza/revisar");
    expect(await screen.findByText("No hay nada por revisar")).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("es");
  });

  it("sin coches: estado vacío con el texto del empleado", async () => {
    abrir("/limpieza");
    expect(await screen.findByText("Todavía no hay coches")).toBeInTheDocument();
    expect(screen.getByText("Los da de alta el jefe.")).toBeInTheDocument();
  });

  it("sin coches, el administrador ve su propio texto", async () => {
    bd.rol = "admin";
    abrir("/limpieza");
    expect(await screen.findByText("Da de alta los coches para empezar a limpiar.")).toBeInTheDocument();
  });

  it("todo enviado: «¡Todo limpio!»", async () => {
    bd.cochesActivos = 1;
    bd.limpiezas = [limpieza(1, { estado: "enviada", limpiado_por: "p-empleado", limpiado_en: new Date().toISOString() })];
    abrir("/limpieza");
    expect(await screen.findByRole("heading", { level: 1, name: "¡Todo limpio!" })).toBeInTheDocument();
    expect(screen.getByText("No queda nada por hacer")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Por hacer" })).not.toBeInTheDocument();
  });

  it("la región de sin conexión ya está en la página y anuncia cuando se pierde la red", async () => {
    bd.cochesActivos = 1;
    bd.limpiezas = [limpieza(1)];
    abrir("/limpieza");
    await screen.findByRole("heading", { name: "Por hacer" });
    const region = document.querySelector<HTMLElement>("div[role=status]")!;
    expect(region).toBeEmptyDOMElement();
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      act(() => {
        window.dispatchEvent(new Event("offline"));
      });
      await waitFor(() => expect(region).toHaveTextContent("Sin conexión. Lo que ves puede no estar al día."));
    } finally {
      // TanStack Query también escucha estos eventos: hay que devolver la red a todos
      red.mockRestore();
      act(() => {
        window.dispatchEvent(new Event("online"));
      });
    }
  });

  it("si no carga, lo dice y deja volver a probar", async () => {
    bd.errorSemana = { message: "fallo", code: "500" };
    abrir("/limpieza");
    expect(await screen.findByRole("alert")).toHaveTextContent("No se ha podido cargar la semana. Vuelve a probar.");
    bd.errorSemana = null;
    bd.cochesActivos = 1;
    bd.limpiezas = [limpieza(1)];
    fireEvent.click(screen.getByRole("button", { name: "Volver a probar" }));
    expect(await screen.findByRole("heading", { name: "Por hacer" })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
describe("ficha del coche, paso a paso", () => {
  const fichaDe = (o: Fila = {}) => {
    bd.cochesActivos = 1;
    bd.limpiezas = [limpieza(1, o)];
    abrir(`/limpieza/ficha/${id(1)}`);
  };
  const r = (pid: string, ruta: string | null = null): Fila => ({ limpieza_id: id(1), punto_id: pid, hecho: true, ruta_foto: ruta });
  const TODO = [r("p-asientos"), r("p-volante"), r("p-cristales", `${id(1)}/a.jpg`)];
  const DEVUELTA = { estado: "rechazada", comentario: "Los cristales siguen sucios", limpiado_por: "p-empleado", revisado_por: "p-jefe", revisado_en: new Date().toISOString() };
  const titulo = (name: string) => screen.findByRole("heading", { level: 1, name });
  const pulsar = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  const camara = (pid: string) => document.querySelector<HTMLInputElement>(`input[type="file"][data-punto="${pid}"]`)!;
  const hacerFoto = (nombre = "cristales.jpg", type = "image/jpeg") =>
    fireEvent.change(camara("p-cristales"), { target: { files: [new File(["x"], nombre, { type })] } });
  const enviadas = () => bd.escrituras.filter((e) => e.tabla === "limpiezas");
  const liberar = () => act(async () => bd.liberar.splice(0).forEach((f) => f()));

  it("un punto por pantalla, en orden: «Hecho» lo guarda y pasa al siguiente, con el foco en su título", async () => {
    fichaDe();
    expect(await titulo("Asientos")).toBeInTheDocument();
    expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument();
    // También a la vista, junto a las rayas: no depende de distinguir un color
    expect(screen.getByText("1 de 3")).not.toHaveClass("sr-only");
    expect(screen.getByText("Coche 1")).toBeInTheDocument();
    // Es de este martes: no se dice la fecha
    expect(screen.queryByText(/Retrasado/)).not.toBeInTheDocument();
    // Un solo botón grande, y nada de los otros puntos
    expect(screen.queryByText("Volante")).not.toBeInTheDocument();

    pulsar("Hecho");
    expect(await titulo("Volante")).toHaveFocus();
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleDescription("Paso 2 de 3");
    await waitFor(() =>
      expect(bd.escrituras).toEqual([{ tabla: "limpieza_resultados", op: "upsert", datos: { limpieza_id: id(1), punto_id: "p-asientos", hecho: true } }]),
    );
  });

  it("se entra en el primer paso sin completar; si no falta ninguno, en el repaso, y «Atrás» sale", async () => {
    fichaDe({ limpieza_resultados: [r("p-asientos")] });
    expect(await titulo("Volante")).toBeInTheDocument();
    cleanup();
    fichaDe({ limpieza_resultados: TODO });
    expect(await titulo("Ya está todo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a Esta semana" })).toHaveAttribute("href", "/limpieza");
  });

  it("enseña el dibujo señalando la zona del punto y su línea de ayuda; sin dibujo ni zona, funciona igual", async () => {
    bd.puntos = [punto("p-ruedas", "Ruedas", 1, { zona: "ruedas" }), punto("p-otro", "Otra cosa", 2)];
    fichaDe({ coches: { ...coche(1), ilustracion: "tractor-verde" } });
    expect(await titulo("Ruedas")).toBeInTheDocument();
    expect(screen.getByText("Quita cuerdas, plásticos y hojas")).toBeInTheDocument();
    expect(document.querySelector("main image")?.getAttribute("href")).toContain("tractor-verde");
    expect(document.querySelectorAll("main svg > circle")).not.toHaveLength(0);
    pulsar("Hecho");
    await titulo("Otra cosa");
    expect(screen.queryByText("Quita cuerdas, plásticos y hojas")).not.toBeInTheDocument();
  });

  it("todo el camino: dos pasos, la foto (cámara trasera, comprimida, en su carpeta), «Sí, vale», repaso, «He terminado» y «¡Listo!»", async () => {
    fichaDe();
    await titulo("Asientos");
    pulsar("Hecho");
    await titulo("Volante");
    pulsar("Hecho");
    await titulo("Cristales");
    const input = camara("p-cristales");
    expect(input).toHaveAttribute("accept", "image/*");
    expect(input).toHaveAttribute("capture", "environment");
    const abrirCamara = vi.spyOn(input, "click");
    pulsar("Hacer foto");
    expect(abrirCamara).toHaveBeenCalledTimes(1);

    hacerFoto();
    expect(await titulo("¿Se ve bien?")).toHaveFocus();
    expect(screen.getByText("Que salga entero y no esté borroso")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Foto de Cristales" })).toHaveAttribute("src", expect.stringMatching(/^blob:/));
    await waitFor(() => expect(bd.subidas).toHaveLength(1));
    expect(bd.subidas[0]).toMatch(new RegExp(`^${id(1)}/.+\\.jpg$`));

    pulsar("Sí, vale");
    expect(await titulo("Ya está todo")).toHaveFocus();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Asientos Hecho", "Volante Hecho", "Cristales Hecho"]);
    expect(enviadas()).toEqual([]);
    await waitFor(() => expect(screen.getByRole("button", { name: "He terminado" })).toBeEnabled());
    pulsar("He terminado");

    expect(await titulo("¡Listo!")).toHaveFocus();
    expect(enviadas()).toEqual([{ tabla: "limpiezas", op: "update", datos: { estado: "enviada" } }]);
    expect(screen.getByText("El jefe ya lo puede mirar")).toBeInTheDocument();
    expect(await screen.findByText("¡Todo limpio!")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Ver todos" }));
    await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/limpieza$/));
  });

  it.each([
    ["es", "Ya está todo", "Termina y ya la podrás revisar", "He terminado", "Ya lo puedes revisar"],
    ["en", "All finished", "Finish, and then you can review it", "I have finished", "You can review it now"],
  ] as const)("la cuenta del creador no tiene que avisar al jefe: la revisa ella (%s)", async (idioma, repaso, ayuda, boton, listo) => {
    Object.assign(bd, { rol: "admin", yo: "p-creador", propietario: true });
    act(() => cambiarIdioma(idioma));
    fichaDe({ limpieza_resultados: TODO });
    await titulo(repaso);
    expect(screen.getByText(ayuda)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: boton }));
    expect(await screen.findByText(listo)).toBeInTheDocument();
    expect(screen.queryByText(/jefe|boss/i)).not.toBeInTheDocument();
  });

  it("la cuenta del creador: una suya devuelta dice que la devolvió ella, y un coche sin puntos no manda avisar al jefe", async () => {
    Object.assign(bd, { rol: "admin", yo: "p-creador", propietario: true });
    fichaDe({ ...DEVUELTA, limpiado_por: "p-creador", revisado_por: "p-creador" });
    expect(await screen.findByText("La devolviste tú")).toBeInTheDocument();
    expect(screen.queryByText(/jefe/i)).not.toBeInTheDocument();
    cleanup();
    bd.puntos = [];
    fichaDe();
    await titulo("Faltan los puntos");
    expect(screen.getByText("Este coche no tiene puntos de limpieza activos. Añádelos en Gestión.")).toBeInTheDocument();
  });

  it("al terminar, «Ir al siguiente» abre el siguiente por hacer desde su primer paso", async () => {
    bd.cochesActivos = 3;
    bd.limpiezas = [limpieza(1, { limpieza_resultados: TODO }), limpieza(2), limpieza(3)];
    abrir(`/limpieza/ficha/${id(1)}`);
    await titulo("Ya está todo");
    pulsar("He terminado");
    await titulo("¡Listo!");
    expect(await screen.findByText("Te quedan 2")).toBeInTheDocument();
    // Son de este martes: el nombre basta, sin fecha
    expect(screen.getByText("Después: Coche 2")).toBeInTheDocument();
    expect(screen.queryByText(/Martes \d/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Ir al siguiente" }));
    expect(await titulo("Asientos")).toBeInTheDocument();
    expect(screen.getByText("Coche 2")).toBeInTheDocument();
    expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/ficha/${id(2)}`);
  });

  it("«Sí, vale» no espera a que suba la foto; hasta que termina no se puede enviar", async () => {
    bd.pausarSubida = true;
    fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
    await titulo("Cristales");
    hacerFoto();
    await titulo("¿Se ve bien?");
    pulsar("Sí, vale");
    await titulo("Ya está todo");
    const boton = screen.getByRole("button", { name: "He terminado" });
    expect(boton).toBeDisabled();
    expect(boton).toHaveAccessibleDescription("Guardando…");
    expect(screen.getByRole("button", { name: "Cristales Subiendo foto…" })).toBeInTheDocument();
    await waitFor(() => expect(bd.liberar).toHaveLength(1));
    await liberar();
    await waitFor(() => expect(boton).toBeEnabled());
  });

  it("«Hacer otra foto» mientras sube la primera: se guarda la última, aunque la primera llegue más tarde", async () => {
    bd.pausarSubida = true;
    fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
    await titulo("Cristales");
    hacerFoto("primera.jpg");
    await titulo("¿Se ve bien?");
    await waitFor(() => expect(bd.liberar).toHaveLength(1));
    hacerFoto("segunda.jpg");
    await waitFor(() => expect(bd.liberar).toHaveLength(2));
    const [primera, segunda] = bd.liberar.splice(0);
    await act(async () => segunda());
    await waitFor(() => expect(bd.escrituras).toHaveLength(1));
    await act(async () => primera());
    await act(async () => {});
    expect(bd.subidas).toHaveLength(2);
    expect(bd.escrituras.map((e) => (e.datos as Fila).ruta_foto)).toEqual([bd.subidas[0]]);
    pulsar("Sí, vale");
    await waitFor(() => expect(screen.getByRole("button", { name: "He terminado" })).toBeEnabled());
  });

  describe("la foto más nueva gana (mejora 11)", () => {
    const OTRA = `${id(1)}/otro-movil.jpg`;
    it.each([
      ["es", "Foto de Cristales: ya había una más nueva y se ha quedado esa.", "¿Se ve bien?", "Sí, vale", "Ya está todo", "He terminado", "Cristales Hecho", "Foto de Cristales"],
      ["en", "Photo of Cristales: a newer one was already saved, so we kept it.", "Does it look good?", "Yes, good", "All finished", "I have finished", "Cristales Done", "Photo of Cristales"],
    ] as const)(
      "una foto más vieja que llega tarde no se guarda: termina bien, avisa una vez y enseña la que ha quedado (%s)",
      async (idioma, aviso, bien, vale, repaso, terminar, fila, alt) => {
        act(() => cambiarIdioma(idioma));
        bd.pausarSubida = true;
        fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
        await titulo("Cristales");
        hacerFoto();
        await titulo(bien);
        await waitFor(() => expect(bd.liberar).toHaveLength(1));
        // Mientras esta sube (por ejemplo, sin red), desde otro móvil se guarda una foto hecha después
        const guardada = bd.limpiezas[0];
        guardada.limpieza_resultados = [...(guardada.limpieza_resultados as Fila[]), { ...r("p-cristales", OTRA), foto_en: new Date(Date.now() + 60_000).toISOString() }];
        await liberar();
        await waitFor(() => expect(toast).toHaveBeenCalledWith(aviso, expect.objectContaining({ position: "top-center" })));
        // La escritura llevaba la ruta y su momento; la base de datos se ha quedado con la otra, sin error
        const datos = bd.escrituras[0].datos as Fila;
        expect(datos).toMatchObject({ hecho: true, ruta_foto: bd.subidas[0], foto_en: expect.any(String) });
        expect((guardada.limpieza_resultados as Fila[]).find((x) => x.punto_id === "p-cristales")?.ruta_foto).toBe(OTRA);
        // Ni «guardada» ni un fallo que reintentar
        expect(document.querySelector('p[aria-live="polite"]')?.textContent).toBe("");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        pulsar(vale);
        await titulo(repaso);
        await waitFor(() => expect(screen.getByRole("button", { name: terminar })).toBeEnabled());
        pulsar(fila);
        await titulo("Cristales");
        expect(await screen.findByRole("img", { name: alt })).toHaveAttribute("src", `https://fotos.example.com/${OTRA}`);
        // Una sola vez
        expect(toast).toHaveBeenCalledTimes(1);
      },
    );

    it("si la más nueva está desmarcada, la vieja no vuelve a marcar el punto: sale que falta, sin foto, y avisa igual", async () => {
      bd.pausarSubida = true;
      fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
      await titulo("Cristales");
      hacerFoto();
      await titulo("¿Se ve bien?");
      await waitFor(() => expect(bd.liberar).toHaveLength(1));
      // Después de esta foto, alguien guardó otra y luego desmarcó el punto
      const guardada = bd.limpiezas[0];
      guardada.limpieza_resultados = [...(guardada.limpieza_resultados as Fila[]), { ...r("p-cristales", OTRA), hecho: false, foto_en: new Date(Date.now() + 60_000).toISOString() }];
      await liberar();
      await waitFor(() => expect(toast).toHaveBeenCalledWith("Foto de Cristales: ya había una más nueva y se ha quedado esa.", expect.anything()));
      expect(bd.escrituras[0].datos).toMatchObject({ hecho: true, ruta_foto: bd.subidas[0] });
      expect((guardada.limpieza_resultados as Fila[]).find((x) => x.punto_id === "p-cristales")).toMatchObject({ hecho: false, ruta_foto: OTRA });
      expect(document.querySelector('p[aria-live="polite"]')?.textContent).toBe("");
      pulsar("Sí, vale");
      // Lo que ha quedado es «sin hacer»: falta, no deja enviar y se puede hacer otra
      expect(await titulo("Falta algo")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "He terminado" })).not.toBeInTheDocument();
      pulsar("Cristales Falta");
      await titulo("Cristales");
      expect(screen.getByRole("button", { name: "Hacer foto" })).toBeInTheDocument();
      expect(screen.queryByRole("img", { name: "Foto de Cristales" })).not.toBeInTheDocument();
      expect(screen.queryByText("Ya está hecho")).not.toBeInTheDocument();
      expect(toast).toHaveBeenCalledTimes(1);
    });

    it("si la suya es la más nueva, se guarda como siempre y no avisa", async () => {
      fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante"), { ...r("p-cristales", OTRA), foto_en: new Date(Date.now() - 60_000).toISOString() }] });
      await titulo("Ya está todo");
      pulsar("Cristales Hecho");
      await titulo("Cristales");
      const region = document.querySelector<HTMLElement>('p[aria-live="polite"]')!;
      hacerFoto();
      await waitFor(() => expect(region.textContent).toBe("Foto de Cristales guardada"));
      expect((bd.limpiezas[0].limpieza_resultados as Fila[]).find((x) => x.punto_id === "p-cristales")?.ruta_foto).toBe(bd.subidas[0]);
      expect(toast).not.toHaveBeenCalled();
    });

    it("foto_en es el momento de la foto: se manda con la ruta y no cambia al reintentar", async () => {
      fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
      await titulo("Cristales");
      bd.errorResultados = { message: "TypeError: Failed to fetch" };
      const antes = new Date().toISOString();
      hacerFoto();
      const despues = new Date().toISOString();
      await screen.findByRole("button", { name: "Reintentar la foto de Cristales" });
      // Pasa el tiempo antes de reintentar: el momento sigue siendo el de la foto
      await act(() => new Promise((ok) => setTimeout(ok, 30)));
      bd.errorResultados = null;
      pulsar("Reintentar la foto de Cristales");
      await waitFor(() => expect(bd.escrituras).toHaveLength(2));
      const [primera, segunda] = bd.escrituras.map((e) => e.datos as Fila);
      expect(String(primera.foto_en) >= antes && String(primera.foto_en) <= despues).toBe(true);
      expect(segunda).toMatchObject({ ruta_foto: primera.ruta_foto, foto_en: primera.foto_en });
      // Ya subida: al reintentar no se vuelve a subir
      expect(bd.subidas).toHaveLength(1);
      await waitFor(() => expect(document.querySelector('p[aria-live="polite"]')).toHaveTextContent("Foto de Cristales guardada"));
    });
  });

  it("un doble toque en «Hecho» no marca también el paso siguiente", async () => {
    GUARDA_PASO.ms = 500;
    const ahora = vi.spyOn(Date, "now");
    const t = ahora.getMockImplementation() ? 0 : Date.now();
    try {
      fichaDe();
      await titulo("Asientos");
      ahora.mockReturnValue(t + 10_000);
      pulsar("Hecho");
      await titulo("Volante");
      ahora.mockReturnValue(t + 10_200);
      pulsar("Hecho");
      expect(await titulo("Volante")).toBeInTheDocument();
      ahora.mockReturnValue(t + 10_600);
      pulsar("Hecho");
      await titulo("Cristales");
    } finally {
      ahora.mockRestore();
    }
  });

  it("un doble toque en «Atrás» no salta dos pasos ni sale de la ficha", async () => {
    GUARDA_PASO.ms = 500;
    const ahora = vi.spyOn(Date, "now");
    const t = Date.now();
    try {
      fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
      await titulo("Cristales");
      ahora.mockReturnValue(t + 10_000);
      pulsar("Atrás");
      await titulo("Volante");
      ahora.mockReturnValue(t + 10_200);
      pulsar("Atrás");
      expect(await titulo("Volante")).toBeInTheDocument();
      ahora.mockReturnValue(t + 11_000);
      pulsar("Atrás");
      await titulo("Asientos");
      // En el primer paso es un enlace a la lista: el segundo toque tampoco sale
      ahora.mockReturnValue(t + 11_200);
      fireEvent.click(screen.getByRole("link", { name: "Volver a Esta semana" }));
      expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/ficha/${id(1)}`);
      ahora.mockReturnValue(t + 12_000);
      fireEvent.click(screen.getByRole("link", { name: "Volver a Esta semana" }));
      expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/limpieza$/);
    } finally {
      ahora.mockRestore();
    }
  });

  it("con algo sin guardar, el segundo toque de «Atrás» tampoco pregunta «¿Salir sin guardar?»", async () => {
    GUARDA_PASO.ms = 500;
    bd.pausarResultados = true;
    const ahora = vi.spyOn(Date, "now");
    const t = Date.now();
    try {
      fichaDe();
      await titulo("Asientos");
      ahora.mockReturnValue(t + 10_000);
      pulsar("Hecho");
      await titulo("Volante");
      ahora.mockReturnValue(t + 11_000);
      pulsar("Atrás");
      await titulo("Asientos");
      ahora.mockReturnValue(t + 11_200);
      fireEvent.click(screen.getByRole("link", { name: "Volver a Esta semana" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/ficha/${id(1)}`);
    } finally {
      ahora.mockRestore();
    }
  });

  it("«Atrás» vuelve al paso anterior, que dice que está hecho y deja seguir o quitar la marca", async () => {
    fichaDe();
    await titulo("Asientos");
    expect(screen.getByRole("link", { name: "Volver a Esta semana" })).toBeInTheDocument();
    pulsar("Hecho");
    await titulo("Volante");
    pulsar("Atrás");
    expect(await titulo("Asientos")).toHaveFocus();
    expect(await screen.findByText("Ya está hecho")).toBeInTheDocument();
    pulsar("Quitar la marca");
    await waitFor(() => expect(screen.getByRole("button", { name: "Hecho" })).toBeInTheDocument());
    expect(screen.queryByText("Ya está hecho")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    await waitFor(() => expect(bd.escrituras.map((e) => (e.datos as Fila).hecho)).toEqual([true, false]));
  });

  it("un paso con foto ya hecho enseña la foto y deja seguir o repetirla", async () => {
    fichaDe({ limpieza_resultados: TODO });
    await titulo("Ya está todo");
    pulsar("Cristales Hecho");
    expect(await titulo("Cristales")).toHaveFocus();
    expect(screen.getByRole("img", { name: "Foto de Cristales" })).toHaveAttribute("src", `https://fotos.example.com/${id(1)}/a.jpg`);
    expect(screen.getByRole("button", { name: "Hacer otra foto" })).toBeInTheDocument();
    // Abierto desde el repaso, «Atrás» vuelve al repaso, no al paso anterior
    pulsar("Atrás");
    await titulo("Ya está todo");
    pulsar("Cristales Hecho");
    await titulo("Cristales");
    pulsar("Seguir");
    await titulo("Ya está todo");
  });

  it("si falta algo, el repaso dice qué, no deja enviar y lleva a ese paso", async () => {
    fichaDe({ ...DEVUELTA, limpieza_resultados: [r("p-asientos")] });
    expect(await titulo("Falta algo")).toBeInTheDocument();
    expect(screen.getByText("Faltan: Volante y la foto de Cristales.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "He terminado" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Asientos Hecho" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cristales Falta" })).toBeInTheDocument();
    pulsar("Hacer lo que falta");
    expect(await titulo("Volante")).toBeInTheDocument();
  });

  it("devuelta por el jefe: se entra en el repaso con su comentario arriba, se corrige y se vuelve a enviar", async () => {
    fichaDe({ ...DEVUELTA, limpieza_resultados: TODO });
    expect(await titulo("Hay que corregir")).toBeInTheDocument();
    const banda = screen.getByRole("note");
    expect(banda).toHaveTextContent("El jefe la ha devuelto");
    expect(banda).toHaveTextContent("«Los cristales siguen sucios»");
    pulsar("Cristales Hecho");
    await titulo("Cristales");
    hacerFoto();
    await titulo("¿Se ve bien?");
    pulsar("Sí, vale");
    await titulo("Hay que corregir");
    await waitFor(() => expect(screen.getByRole("button", { name: "He terminado" })).toBeEnabled());
    expect((bd.escrituras[0].datos as Fila).ruta_foto).toBe(bd.subidas[0]);
    pulsar("He terminado");
    await titulo("¡Listo!");
  });

  // Una devuelta tal como llega de la base de datos: cada foto con su fecha
  const hace = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString();
  const conFecha = (minutos: number) => ({ ...r("p-cristales", `${id(1)}/a.jpg`), created_at: hace(180), updated_at: hace(minutos) });
  const devueltaCon = (minutos: number) => ({ ...DEVUELTA, revisado_en: hace(60), limpieza_resultados: [r("p-asientos"), r("p-volante"), conFecha(minutos)] });
  const salirYVolver = async () => {
    act(() => irA("/"));
    await screen.findByRole("heading", { name: "Almacén" });
    act(() => irA(`/limpieza/ficha/${id(1)}`));
  };

  it("devuelta: la foto de antes de devolverla sale como «Foto de antes», no como «Hecho», y deja enviar", async () => {
    fichaDe(devueltaCon(120));
    await titulo("Hay que corregir");
    expect(screen.queryByRole("button", { name: "Cristales Hecho" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Asientos Hecho" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "He terminado" })).toBeEnabled();
    pulsar("Cristales Foto de antes");
    await titulo("Cristales");
    expect(screen.getByText("Foto de antes")).toBeInTheDocument();
    expect(screen.queryByText("Ya está hecho")).not.toBeInTheDocument();
    // Al repetirla ya es «Hecho»
    hacerFoto();
    await titulo("¿Se ve bien?");
    pulsar("Sí, vale");
    await titulo("Hay que corregir");
    expect(await screen.findByRole("button", { name: "Cristales Hecho" })).toBeInTheDocument();
  });

  it("devuelta: la foto repetida después de devolverla sale «Hecho» al volver a entrar; en inglés, la de antes es «Old photo»", async () => {
    fichaDe(devueltaCon(10));
    await titulo("Hay que corregir");
    expect(screen.getByRole("button", { name: "Cristales Hecho" })).toBeInTheDocument();
    cleanup();
    cambiarIdioma("en");
    fichaDe(devueltaCon(120));
    await titulo("Needs fixing");
    expect(screen.getByRole("button", { name: "Cristales Old photo" })).toBeInTheDocument();
  });

  it("devuelta: si la foto nueva no vale, al salir y volver el paso sigue faltando; «Quedarme con la foto de antes» lo resuelve", async () => {
    fichaDe(devueltaCon(120));
    await titulo("Hay que corregir");
    pulsar("Cristales Foto de antes");
    await titulo("Cristales");
    hacerFoto("foto.heic", "image/heic");
    expect(await screen.findByRole("button", { name: "Quedarme con la foto de antes" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sí, vale" })).not.toBeInTheDocument();

    await salirYVolver();
    expect(await titulo("Falta algo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cristales Falta" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Este formato de foto no vale.");
    expect(screen.queryByRole("button", { name: "He terminado" })).not.toBeInTheDocument();

    pulsar("Hacer lo que falta");
    await titulo("Cristales");
    // Los botones cambian sin cambiar de paso: el segundo toque caería en «Hacer otra foto»
    const abrirCamara = vi.spyOn(camara("p-cristales"), "click");
    await act(() => new Promise((ok) => setTimeout(ok, 350)));
    pulsar("Quedarme con la foto de antes");
    GUARDA_PASO.ms = 300;
    pulsar("Hacer otra foto");
    expect(abrirCamara).not.toHaveBeenCalled();
    GUARDA_PASO.ms = 0;
    // Enseña con cuál se queda, con el foco en el título, y ya se puede enviar
    expect(screen.getByRole("img", { name: "Foto de Cristales" })).toHaveAttribute("src", `https://fotos.example.com/${id(1)}/a.jpg`);
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    pulsar("Seguir");
    await titulo("Hay que corregir");
    expect(screen.getByRole("button", { name: "Cristales Foto de antes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "He terminado" })).toBeEnabled();
    expect(bd.escrituras).toEqual([]);
  });

  it("también se puede elegir la de antes nada más fallar, sin salir; el segundo toque no abre la cámara", async () => {
    fichaDe(devueltaCon(120));
    await titulo("Hay que corregir");
    pulsar("Cristales Foto de antes");
    await titulo("Cristales");
    hacerFoto("foto.heic", "image/heic");
    const quedarse = await screen.findByRole("button", { name: "Quedarme con la foto de antes" });
    const abrirCamara = vi.spyOn(camara("p-cristales"), "click");
    fireEvent.click(quedarse);
    GUARDA_PASO.ms = 5000;
    await titulo("Cristales");
    pulsar("Hacer otra foto");
    expect(abrirCamara).not.toHaveBeenCalled();
    expect(screen.getByText("Foto de antes")).toBeInTheDocument();
  });

  it("tras 3 intentos fallidos con otra guardada, tampoco se olvida al salir; sin otra guardada no se ofrece quedarse con ninguna", async () => {
    fichaDe({ limpieza_resultados: TODO });
    await titulo("Ya está todo");
    pulsar("Cristales Hecho");
    await titulo("Cristales");
    bd.errorSubida = { status: 500, message: "Internal" };
    hacerFoto();
    const reintentar = () => screen.findByRole("button", { name: "Reintentar la foto de Cristales" });
    fireEvent.click(await reintentar());
    fireEvent.click(await reintentar());
    await screen.findByRole("button", { name: "Quedarme con la foto de antes" });
    await salirYVolver();
    await titulo("Cristales");
    expect(screen.getByRole("button", { name: "Quedarme con la foto de antes" })).toBeInTheDocument();
    expect(screen.queryByText("Ya está hecho")).not.toBeInTheDocument();
    cleanup();

    act(() => bd.alCambiarSesion?.("SIGNED_OUT"));
    fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
    await titulo("Cristales");
    hacerFoto("foto.heic", "image/heic");
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Quedarme con la foto de antes" })).not.toBeInTheDocument();
    // Y ese fallo, sin nada debajo, sí se olvida al salir
    await salirYVolver();
    await titulo("Cristales");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hacer foto" })).toBeInTheDocument();
  });

  describe("el jefe cambia los puntos mientras el empleado está en un paso", () => {
    const releer = () => act(() => cliente.invalidateQueries({ queryKey: ["limpieza"] }));
    /** En «Volante» (paso 2 de 3), con «Asientos» recién marcado. */
    const enVolante = async () => {
      fichaDe();
      await titulo("Asientos");
      pulsar("Hecho");
      await titulo("Volante");
      await waitFor(() => expect(bd.escrituras).toHaveLength(1));
    };

    it("añade uno y cambia el orden: se sigue en el mismo paso, con el foco donde estaba y lo marcado sin perder", async () => {
      await enVolante();
      const boton = screen.getByRole("button", { name: "Hecho" });
      boton.focus();
      bd.puntos = [punto("p-cristales", "Cristales", 1, { pide_foto: true }), punto("p-volante", "Volante", 2), punto("p-asientos", "Asientos", 3), punto("p-maletero", "Maletero", 4)];
      await releer();
      expect(await screen.findByText("Paso 2 de 4")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Volante" })).toBeInTheDocument();
      await waitFor(() => expect(boton).toHaveFocus());

      // «Asientos» ya está hecho: se pasa al nuevo, y el repaso dice lo que ha quedado atrás
      pulsar("Hecho");
      await titulo("Maletero");
      pulsar("Hecho");
      await titulo("Falta algo");
      expect(screen.getByRole("button", { name: "Asientos Hecho" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Cristales Falta" })).toBeInTheDocument();
      pulsar("Hacer lo que falta");
      expect(await titulo("Cristales")).toBeInTheDocument();
    });

    it("da de baja otro punto: se sigue en el mismo paso", async () => {
      await enVolante();
      bd.puntos = PUNTOS.filter((p) => p.id !== "p-asientos");
      await releer();
      expect(await screen.findByText("Paso 1 de 2")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Volante" })).toBeInTheDocument();
    });

    it("da de baja el punto en el que está: va al repaso, con el foco en su título y lo marcado sin perder", async () => {
      await enVolante();
      screen.getByRole("button", { name: "Hecho" }).focus();
      bd.puntos = PUNTOS.filter((p) => p.id !== "p-volante");
      await releer();
      const h1 = await titulo("Falta algo");
      await waitFor(() => expect(h1).toHaveFocus());
      expect(screen.getByRole("button", { name: "Asientos Hecho" })).toBeInTheDocument();
      expect(screen.queryByText("Volante")).not.toBeInTheDocument();
      pulsar("Hacer lo que falta");
      expect(await titulo("Cristales")).toBeInTheDocument();
      expect(bd.escrituras).toHaveLength(1);
    });

    it("con la foto recién hecha y aún subiendo, cambiar los puntos no la pierde", async () => {
      bd.pausarSubida = true;
      fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
      await titulo("Cristales");
      hacerFoto();
      await titulo("¿Se ve bien?");
      await waitFor(() => expect(bd.liberar).toHaveLength(1));
      bd.puntos = [punto("p-cristales", "Cristales", 0, { pide_foto: true }), ...PUNTOS.filter((p) => p.id === "p-volante")];
      await releer();
      expect(await screen.findByText("Paso 1 de 2")).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "Foto de Cristales" })).toHaveAttribute("src", expect.stringContaining("blob:"));
      await liberar();
      pulsar("Sí, vale");
      await titulo("Ya está todo");
      await waitFor(() => expect(screen.getByRole("button", { name: "He terminado" })).toBeEnabled());
      expect(bd.subidas).toHaveLength(1);
    });
  });

  it("una limpieza de otro martes lo dice en los pasos, en el repaso y en «¡Listo!», que también dice qué coche va después", async () => {
    bd.cochesActivos = 1;
    // El mismo coche dos veces: el martes pasado y este
    bd.limpiezas = [limpieza(1, { semana: PASADA, limpieza_resultados: [r("p-asientos"), r("p-volante")] }), limpieza(2, { coche_id: "c-1", coches: coche(1), semana: PASADA }), limpieza(3)];
    abrir(`/limpieza/ficha/${id(1)}`);
    await titulo("Cristales");
    expect(screen.getByText(/^Retrasado · Martes \d+ de \w+$/)).toBeInTheDocument();
    hacerFoto();
    await titulo("¿Se ve bien?");
    pulsar("Sí, vale");
    await titulo("Ya está todo");
    expect(screen.getByText(/^Retrasado · Martes \d+ de \w+$/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "He terminado" })).toBeEnabled());
    pulsar("He terminado");
    await titulo("¡Listo!");
    expect(screen.getByText(/^Martes \d+ de \w+$/)).toBeInTheDocument();
    expect(await screen.findByText("Después: Coche 1")).toBeInTheDocument();
    expect(screen.getByText(/^Retrasado · Martes \d+ de \w+$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir al siguiente" })).toHaveAttribute("href", `/limpieza/ficha/${id(2)}`);
  });

  it("si el jefe la devuelve con la ficha abierta, aparece el comentario, se anuncia y se puede corregir", async () => {
    fichaDe({ estado: "enviada", limpiado_por: "p-empleado", limpiado_en: new Date().toISOString(), limpieza_resultados: TODO });
    await titulo("Coche 1");
    Object.assign(bd.limpiezas[0], DEVUELTA);
    await act(async () => void cliente.invalidateQueries({ queryKey: ["limpieza"] }));
    expect(await titulo("Hay que corregir")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("«Los cristales siguen sucios»");
    expect(document.querySelector('p[aria-live="polite"]')).toHaveTextContent("El jefe ha devuelto Coche 1. Mira el comentario.");
  });

  it("si la base de datos rechaza el envío, enseña su motivo y no pierde lo hecho", async () => {
    fichaDe({ limpieza_resultados: TODO });
    bd.errorEnvio = { code: "P0001", hint: "incompleta", message: "No se puede enviar: faltan puntos (Cristales)" };
    await titulo("Ya está todo");
    pulsar("He terminado");
    expect(await screen.findByRole("alert")).toHaveTextContent("Faltan puntos o fotos por completar. Revísalos y vuelve a intentarlo.");
    expect(screen.queryByText(/No se puede enviar: faltan puntos/)).not.toBeInTheDocument();
    expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/ficha/${id(1)}`);
    expect(screen.getAllByRole("button", { name: / Hecho$/ })).toHaveLength(3);
    expect(screen.queryByText("¡Listo!")).not.toBeInTheDocument();
  });

  it("un coche sin puntos no se puede enviar y lo dice", async () => {
    bd.puntos = [];
    fichaDe();
    await titulo("Avisa al jefe");
    expect(screen.getByText("Este coche no tiene puntos de limpieza activos y no se puede enviar. Avisa al jefe.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "He terminado" })).toBeDisabled();
  });

  it("una foto que el bucket no admite (HEIC) da un error claro, no se sube y solo deja hacer otra", async () => {
    fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
    await titulo("Cristales");
    hacerFoto("foto.heic", "image/heic");
    expect(await screen.findByRole("alert")).toHaveTextContent("Este formato de foto no vale. Hazla con la cámara del móvil.");
    expect(bd.subidas).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Sí, vale" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hacer otra foto" })).toBeInTheDocument();
  });

  it("una foto que no se sube sale en el repaso con «Reintentar», aunque hubiera otra guardada; tras 3 intentos ya no insiste", async () => {
    fichaDe({ limpieza_resultados: TODO });
    await titulo("Ya está todo");
    pulsar("Cristales Hecho");
    await titulo("Cristales");
    bd.errorSubida = { status: 500, message: "Internal" };
    hacerFoto();
    await screen.findByRole("button", { name: "Reintentar la foto de Cristales" });
    pulsar("Sí, vale");
    // No se envía con la foto vieja sin darse cuenta
    expect(await titulo("Falta algo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "He terminado" })).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("No se ha subido la foto.");
    pulsar("Reintentar la foto de Cristales");
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar la foto de Cristales" }));
    expect(await screen.findByText("Algo no ha funcionado. Vuelve a probar en un momento. Si vuelve a pasar, avisa al jefe.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar la foto de Cristales" })).not.toBeInTheDocument();
    // Y siempre se puede hacer otra
    pulsar("Cristales Falta");
    await titulo("Cristales");
    expect(screen.getByRole("button", { name: "Hacer otra foto" })).toBeInTheDocument();
  });

  it("si al reintentar funciona, el paso queda hecho y se puede enviar", async () => {
    fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
    await titulo("Cristales");
    bd.errorSubida = { status: 500, message: "Internal" };
    hacerFoto();
    await screen.findByRole("button", { name: "Reintentar la foto de Cristales" });
    bd.errorSubida = null;
    pulsar("Reintentar la foto de Cristales");
    pulsar("Sí, vale");
    await titulo("Ya está todo");
    await waitFor(() => expect(screen.getByRole("button", { name: "He terminado" })).toBeEnabled());
  });

  it("Storage niega la foto (403): se relee la limpieza y se dice el motivo real, sin quedarse en «Reintentar»", async () => {
    fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
    await titulo("Cristales");
    // Mientras tanto se envió desde otro móvil: la política de subida ya no la deja
    bd.errorSubida = { status: 400, statusCode: "403", message: "new row violates row-level security policy" };
    bd.alFallarSubida = () => Object.assign(bd.limpiezas[0], { estado: "enviada", limpiado_por: "p-empleado", limpiado_en: new Date().toISOString() });
    hacerFoto();
    expect(await screen.findByText(/Esperando revisión del jefe\.$/)).toBeInTheDocument();
    expect(screen.getByText("Esta limpieza ya no se puede enviar. La lista se ha actualizado.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reintentar|Hacer/ })).not.toBeInTheDocument();
  });

  it("con un guardado en curso, salir avisa; Escape sigue editando y devuelve el foco", async () => {
    bd.pausarResultados = true;
    fichaDe();
    await titulo("Asientos");
    pulsar("Hecho");
    await titulo("Volante");
    pulsar("Atrás");
    await titulo("Asientos");

    const volver = screen.getByRole("link", { name: "Volver a Esta semana" });
    volver.focus();
    fireEvent.click(volver);
    const aviso = await screen.findByRole("alertdialog", { name: "¿Salir sin guardar?" });
    expect(within(aviso).getByRole("button", { name: "Seguir editando" })).toHaveFocus();
    expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/ficha/${id(1)}`);

    fireEvent.keyDown(aviso, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(volver).toHaveFocus();

    // Termina el guardado: ya se puede salir sin aviso
    await liberar();
    await waitFor(() => expect(document.querySelector('p[aria-live="polite"]')).toHaveTextContent("Asientos, hecho"));
    fireEvent.click(volver);
    await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/limpieza$/));
  });

  it("sin conexión: lo dice, deja seguir con los pasos y no deja enviar", async () => {
    fichaDe({ limpieza_resultados: TODO });
    await titulo("Ya está todo");
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      act(() => void window.dispatchEvent(new Event("offline")));
      expect(await screen.findByText("Sin conexión. Lo que marques se guarda cuando vuelva la red. No cierres la app.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "He terminado" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "He terminado" })).toHaveAccessibleDescription("Sin conexión. Podrás enviarlo cuando vuelva la red.");
      pulsar("Volante Hecho");
      await titulo("Volante");
    } finally {
      red.mockRestore();
      act(() => void window.dispatchEvent(new Event("online")));
    }
  });

  it("anuncia lo guardado en una región polite y vuelve a anunciarlo si el texto se repite", async () => {
    fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
    await titulo("Cristales");
    const region = document.querySelector<HTMLElement>('p[aria-live="polite"]')!;
    expect(region).toHaveClass("sr-only");
    hacerFoto();
    await waitFor(() => expect(region.textContent).toBe("Foto de Cristales guardada"));
    hacerFoto();
    await waitFor(() => expect(region.textContent).toBe(`Foto de Cristales guardada${String.fromCharCode(160)}`));
  });

  it("una foto que no carga lo dice y deja reintentar, sin quitar «Hacer otra foto»", async () => {
    fichaDe({ limpieza_resultados: TODO });
    await titulo("Ya está todo");
    pulsar("Cristales Hecho");
    fireEvent.error(await screen.findByRole("img", { name: "Foto de Cristales" }));
    expect(await screen.findByText("No se ha podido cargar la foto.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hacer otra foto" })).toBeInTheDocument();
    bd.pausarFirmas = true;
    const reintentar = screen.getByRole("button", { name: "Reintentar la foto de Cristales" });
    reintentar.focus();
    fireEvent.click(reintentar);
    expect(await screen.findByText("Cargando…")).toBeInTheDocument();
    expect(reintentar).toHaveFocus();
    await liberar();
    expect((await screen.findByRole("img", { name: "Foto de Cristales" })).parentElement).toHaveFocus();
  });

  it("al cerrar sesión se olvidan los guardados en curso, y lo que estaba subiendo ya no se guarda", async () => {
    bd.pausarSubida = true;
    fichaDe({ limpieza_resultados: [r("p-asientos"), r("p-volante")] });
    await titulo("Cristales");
    hacerFoto();
    await titulo("¿Se ve bien?");
    await waitFor(() => expect(bd.liberar).toHaveLength(1));
    act(() => bd.alCambiarSesion?.("SIGNED_OUT"));
    await liberar();
    expect(bd.escrituras).toEqual([]);
  });

  it("no pide las notas del coche: no viajan al móvil del empleado", async () => {
    fichaDe();
    await titulo("Asientos");
    const deCoches = bd.columnas.filter((c) => c.includes("coches("));
    expect(deCoches.length).toBeGreaterThan(0);
    for (const c of deCoches) expect(c).not.toMatch(/notas|coches\(\*\)/);
    // Tampoco la tabla donde están, coches_notas
    for (const c of bd.columnas) expect(c).not.toContain("notas");
  });

  it("«Escuchar» lee el paso con la voz de cada idioma; si el navegador no sabe hablar, no sale", async () => {
    fichaDe();
    await titulo("Asientos");
    expect(screen.queryByRole("button", { name: "Escuchar" })).not.toBeInTheDocument();
    cleanup();

    const dicho: [string, string][] = [];
    vi.stubGlobal("speechSynthesis", { cancel: vi.fn(), speak: (v: { text: string; lang: string }) => dicho.push([v.text, v.lang]) });
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        lang = "";
        rate = 1;
        constructor(public text: string) {}
      },
    );
    try {
      cambiarIdioma("en");
      // Sin nombre en inglés, el nombre se lee en español y la ayuda en inglés
      bd.puntos = [punto("p-ruedas", "Ruedas", 1, { zona: "ruedas" })];
      fichaDe();
      await titulo("Ruedas");
      pulsar("Listen");
      expect(dicho).toEqual([
        ["Ruedas", "es-ES"],
        ["Remove string, plastic and leaves", "en-GB"],
      ]);
      cleanup();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("«Escuchar» otra vez mientras habla: calla y espera un instante antes de hablar; en silencio, habla sin esperar", async () => {
    const pasos: string[] = [];
    const voz = { speaking: false, pending: false, cancel: () => (pasos.push("calla"), (voz.speaking = false)), speak: () => (pasos.push("habla"), (voz.speaking = true)) };
    vi.stubGlobal("speechSynthesis", voz);
    vi.stubGlobal("SpeechSynthesisUtterance", class {});
    try {
      bd.puntos = [punto("p-otro", "Otra cosa", 1)];
      fichaDe();
      await titulo("Otra cosa");
      pulsar("Escuchar");
      expect(pasos).toEqual(["habla"]);
      pulsar("Escuchar");
      expect(pasos).toEqual(["habla", "calla"]);
      await waitFor(() => expect(pasos).toEqual(["habla", "calla", "habla"]));
      // Si se sale antes de que vuelva a hablar, no habla
      pulsar("Escuchar");
      cleanup();
      await new Promise((ok) => setTimeout(ok, 250));
      expect(pasos).toEqual(["habla", "calla", "habla", "calla"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("en inglés: nombres y botones en inglés; el punto sin traducir sale en español", async () => {
    cambiarIdioma("en");
    bd.puntos = [punto("p-asientos", "Asientos", 1, { nombre_en: "Seats" }), punto("p-volante", "Volante", 2), punto("p-cristales", "Cristales", 3, { pide_foto: true, nombre_en: "Windows" })];
    fichaDe({ coches: { ...coche(1), nombre_en: "Vehicle 1" } });
    expect(await titulo("Seats")).toHaveAttribute("lang", "en");
    expect(screen.getByText("Vehicle 1")).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
    pulsar("Done");
    expect(await titulo("Volante")).toHaveAttribute("lang", "es");
    pulsar("Done");
    await titulo("Windows");
    expect(screen.getByRole("button", { name: "Take photo" })).toBeInTheDocument();
    hacerFoto();
    await titulo("Does it look good?");
    pulsar("Yes, good");
    await titulo("All finished");
    await waitFor(() => expect(screen.getByRole("button", { name: "I have finished" })).toBeEnabled());
    pulsar("I have finished");
    await titulo("Done!");
    expect(screen.getByText("The boss can check it now")).toBeInTheDocument();
  });

  it("una dirección que no existe lo dice y deja volver", async () => {
    bd.cochesActivos = 1;
    abrir("/limpieza/ficha/no-existe");
    expect(await screen.findByRole("heading", { name: "Esta limpieza no existe o no la puedes ver." })).toBeInTheDocument();
    for (const enlace of screen.getAllByRole("link", { name: "Volver a Esta semana" })) expect(enlace).toHaveAttribute("href", "/limpieza");
  });

  it("sin red y sin nada en memoria no dice que no existe: dice que no hay conexión y deja volver a probar", async () => {
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => onlineManager.setOnline(false));
    try {
      bd.cochesActivos = 1;
      bd.limpiezas = [limpieza(1)];
      abrir("/");
      act(() => irA(`/limpieza/ficha/${id(1)}`));
      expect(await screen.findByText("No hay conexión y no se puede abrir el coche. Vuelve a probar cuando vuelva la red.")).toBeInTheDocument();
      expect(screen.queryByText(/no existe/)).not.toBeInTheDocument();
      expect(await titulo("Ficha del coche")).toHaveFocus();
      // Vuelve la red sin que el navegador avise: basta con el botón
      red.mockReturnValue(true);
      pulsar("Volver a probar");
      await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Asientos" })).toHaveFocus());
    } finally {
      red.mockRestore();
      act(() => onlineManager.setOnline(true));
    }
  });

  // Foto borrada a los 90 días (fase 6): la ruta se vació mucho después de enviar la limpieza
  const haceDias = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
  const CRISTALES_ANTIGUO = punto("p-cristales", "Cristales", 3, { pide_foto: true, updated_at: haceDias(300) });
  const vaciada = { limpieza_id: id(1), punto_id: "p-cristales", hecho: true, ruta_foto: null, created_at: haceDias(120), updated_at: haceDias(2) };
  const cerradaAntigua = { estado: "aprobada", limpiado_por: "p-empleado", limpiado_en: haceDias(119), revisado_por: "p-jefe", revisado_en: haceDias(118) };

  it("rechazada antigua con la foto borrada: dice que falta y deja hacerla otra vez", async () => {
    bd.puntos = [CRISTALES_ANTIGUO];
    fichaDe({ ...cerradaAntigua, estado: "rechazada", comentario: "Repasar los cristales", limpieza_resultados: [vaciada] });
    await titulo("Falta algo");
    expect(screen.getByText("Falta: la foto de Cristales.")).toBeInTheDocument();
    pulsar("Cristales Foto borrada a los 90 días. Hazla otra vez.");
    await titulo("Cristales");
    expect(screen.getByText("Foto borrada a los 90 días. Hazla otra vez.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hacer foto" })).toBeEnabled();
    hacerFoto();
    await titulo("¿Se ve bien?");
    pulsar("Sí, vale");
    await waitFor(() => expect(screen.getByRole("button", { name: "He terminado" })).toBeEnabled());
    expect(screen.queryByText(/Foto borrada/)).not.toBeInTheDocument();
  });

  describe("en solo lectura: la lista de puntos", () => {
    const ENVIADA = { estado: "enviada", limpiado_por: "p-empleado", limpiado_en: new Date().toISOString() };
    const sinAcciones = () => {
      expect(screen.queryByRole("button", { name: /Hacer|Hecho|He terminado/ })).not.toBeInTheDocument();
      expect(document.querySelector('input[type="file"]')).toBeNull();
    };

    it("enviada: los puntos en orden, sin casillas activas, sin cámara y sin envío", async () => {
      fichaDe({ ...ENVIADA, limpieza_resultados: TODO });
      expect(await screen.findByText(/^Enviada hoy a las \d\d:\d\d\. Esperando revisión del jefe\.$/)).toBeInTheDocument();
      cleanup();
      Object.assign(bd, { rol: "admin", yo: "p-creador", propietario: true });
      abrir(`/limpieza/ficha/${id(1)}`);
      expect(await screen.findByText(/^Enviada hoy a las \d\d:\d\d\. Ya la puedes revisar\.$/)).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Coche 1" })).toBeInTheDocument();
      const nombres = screen.getAllByRole("listitem").map((li) => li.textContent);
      expect(nombres).toEqual(["Asientos", "Volante", "Cristales"]);
      expect(screen.getByRole("checkbox", { name: "Asientos" })).toBeDisabled();
      sinAcciones();
    });

    it("aprobada: solo lectura con su banda", async () => {
      fichaDe({ ...ENVIADA, estado: "aprobada", revisado_por: "p-jefe", revisado_en: new Date().toISOString() });
      expect(await screen.findByText(/^Aprobada por el jefe hoy a las \d\d:\d\d\.$/)).toBeInTheDocument();
      sinAcciones();
    });

    it("de otra persona: solo lectura con su aviso", async () => {
      fichaDe({ ...DEVUELTA, limpiado_por: "p-otra" });
      expect(await screen.findByText("La limpió otra persona. No puedes cambiarla desde aquí.")).toBeInTheDocument();
      expect(screen.getByRole("checkbox", { name: "Asientos" })).toBeDisabled();
      sinAcciones();
    });

    it("la foto grande se abre en un diálogo, se cierra con Escape y devuelve el foco", async () => {
      fichaDe({ ...ENVIADA, limpieza_resultados: TODO });
      const miniatura = await screen.findByRole("button", { name: "Ampliar la foto de Cristales" });
      miniatura.focus();
      fireEvent.click(miniatura);
      const dialogo = await screen.findByRole("dialog", { name: "Cristales" });
      expect(within(dialogo).getByRole("img")).toHaveAttribute("src", `https://fotos.example.com/${id(1)}/a.jpg`);
      fireEvent.keyDown(dialogo, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(miniatura).toHaveFocus();
    });

    it("una miniatura que no carga lo dice y deja reintentar", async () => {
      fichaDe({ ...ENVIADA, limpieza_resultados: TODO });
      fireEvent.error(await screen.findByRole("img", { name: "Foto de Cristales" }));
      expect(await screen.findByText("No se ha podido cargar la foto.")).toBeInTheDocument();
      expect(screen.queryByRole("img", { name: "Foto de Cristales" })).not.toBeInTheDocument();
      bd.pausarFirmas = true;
      const reintentar = screen.getByRole("button", { name: "Reintentar la foto de Cristales" });
      reintentar.focus();
      fireEvent.click(reintentar);
      // Hasta que llega el enlace nuevo no se monta la imagen, y el botón conserva el foco
      expect(await screen.findByText("Cargando…")).toBeInTheDocument();
      expect(reintentar).toHaveFocus();
      await liberar();
      expect(await screen.findByRole("button", { name: "Ampliar la foto de Cristales" })).toHaveFocus();
    });

    it("aprobada con la foto ya borrada: lo dice, sin «Reintentar», y el progreso sigue completo", async () => {
      bd.puntos = [CRISTALES_ANTIGUO];
      fichaDe({ ...cerradaAntigua, limpieza_resultados: [vaciada] });
      expect(await screen.findByText("Foto borrada a los 90 días")).toBeInTheDocument();
      expect(screen.queryByText("No se ha podido cargar la foto.")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Reintentar|Hacer foto/ })).not.toBeInTheDocument();
      expect(screen.getByText("1 de 1 hechos")).toBeInTheDocument();
    });

    it("aprobada con un punto que no pedía foto cuando se hizo: no dice que se borró", async () => {
      bd.puntos = [{ ...CRISTALES_ANTIGUO, updated_at: haceDias(1) }];
      fichaDe({ ...cerradaAntigua, limpieza_resultados: [{ ...vaciada, updated_at: haceDias(120) }] });
      expect(await screen.findByText("Hecho, sin foto")).toBeInTheDocument();
      expect(screen.queryByText(/Foto borrada/)).not.toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
describe("Esta semana del jefe (pendiente de la fase 4)", () => {
  it("ve «N limpiezas por revisar → Ir a revisar» con las que puede revisar (D4); el empleado, no", async () => {
    bd.rol = "admin";
    bd.yo = "p-jefe";
    bd.cochesActivos = 3;
    const enviada = (n: number, por: string) => limpieza(n, { estado: "enviada", limpiado_por: por, limpiado_en: new Date().toISOString() });
    bd.limpiezas = [enviada(1, "p-empleado"), enviada(2, "p-empleado"), enviada(3, "p-jefe")];
    const { unmount } = abrir("/limpieza");
    const aviso = await screen.findByRole("link", { name: "2 limpiezas por revisar Ir a revisar" });
    expect(aviso).toHaveAttribute("href", "/limpieza/revisar");
    unmount();

    bd.rol = "limpieza";
    bd.yo = "p-empleado";
    abrir("/limpieza");
    await screen.findByText("¡Todo limpio!");
    expect(screen.queryByText(/por revisar/)).not.toBeInTheDocument();
  });

  it("sin coches, el jefe tiene «Añadir coche», que lleva a Gestión con el alta abierta; el empleado, no", async () => {
    bd.rol = "admin";
    const { unmount } = abrir("/limpieza");
    expect(await screen.findByRole("link", { name: "Añadir coche" })).toHaveAttribute("href", "/limpieza/gestion?alta=coche");
    unmount();
    bd.rol = "limpieza";
    abrir("/limpieza");
    await screen.findByText("Los da de alta el jefe.");
    expect(screen.queryByRole("link", { name: "Añadir coche" })).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
describe("subnavegación de Limpieza (DISENO §1.6)", () => {
  const subnav = () => screen.getByRole("navigation", { name: "Secciones de Limpieza" });

  it("el jefe ve Esta semana, Revisar (con su contador), Historial y Gestión", async () => {
    bd.rol = "admin";
    bd.yo = "p-jefe";
    bd.cochesActivos = 1;
    bd.limpiezas = [limpieza(1, { estado: "enviada", limpiado_por: "p-empleado", limpiado_en: new Date().toISOString() })];
    abrir("/limpieza");
    const revisar = await within(subnav()).findByRole("link", { name: "Revisar, 1 por revisar" });
    expect(revisar).toHaveAttribute("href", "/limpieza/revisar");
    expect(within(subnav()).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Esta semana", "/limpieza"],
      ["Revisar1", "/limpieza/revisar"],
      ["Historial", "/limpieza/historial"],
      ["Gestión", "/limpieza/gestion"],
    ]);
    expect(within(subnav()).getByRole("link", { name: "Esta semana" })).toHaveAttribute("aria-current", "page");
  });

  it("el empleado solo ve Esta semana e Historial", async () => {
    abrir("/limpieza");
    await screen.findByText("Todavía no hay coches");
    expect(within(subnav()).getAllByRole("link").map((a) => a.textContent)).toEqual(["Esta semana", "Historial"]);
  });

  it("no sale en las pantallas de detalle: llevan «Volver»", async () => {
    bd.cochesActivos = 1;
    bd.limpiezas = [limpieza(1)];
    abrir(`/limpieza/ficha/${id(1)}`);
    await screen.findByRole("heading", { name: "Asientos" });
    expect(screen.queryByRole("navigation", { name: "Secciones de Limpieza" })).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
describe("cola de revisión del jefe", () => {
  const HACE_UNA_HORA = new Date(Date.now() - 3600_000).toISOString();
  const enviada = (n: number, o: Fila = {}) =>
    limpieza(n, {
      estado: "enviada",
      limpiado_por: "p-empleado",
      limpiado_en: new Date().toISOString(),
      limpieza_resultados: [
        { limpieza_id: id(n), punto_id: "p-asientos", hecho: true, ruta_foto: null },
        { limpieza_id: id(n), punto_id: "p-volante", hecho: true, ruta_foto: null },
        { limpieza_id: id(n), punto_id: "p-cristales", hecho: true, ruta_foto: `${id(n)}/cristales.jpg` },
      ],
      ...o,
    });
  beforeEach(() => {
    bd.rol = "admin";
    bd.yo = "p-jefe";
    bd.cochesActivos = 4;
  });

  it("las enviadas, de la más antigua a la más reciente; las del propio jefe, aparte con «Tuya»", async () => {
    bd.limpiezas = [enviada(1), enviada(2, { semana: PASADA, limpiado_en: HACE_UNA_HORA }), enviada(3, { limpiado_por: "p-jefe" }), limpieza(4)];
    abrir("/limpieza/revisar");
    expect(await screen.findByRole("heading", { level: 1, name: "Por revisar (2)" })).toBeInTheDocument();
    const [cola, tuyas] = screen.getAllByRole("list");
    const filas = within(cola).getAllByRole("link");
    expect(filas.map((f) => f.getAttribute("href"))).toEqual([`/limpieza/revisar/${id(2)}`, `/limpieza/revisar/${id(1)}`]);
    expect(filas[1]).toHaveAccessibleName(/^Coche 1, martes \d+ de \w+, enviada hoy a las \d\d:\d\d, 1 foto$/);
    expect(within(filas[1]).getByText(/^Enviada hoy a las \d\d:\d\d · 1 foto$/)).toBeInTheDocument();
    // En la cola todas son enviadas: sin distintivo de estado ni «Retrasada»
    expect(within(cola).queryByText("Enviada")).not.toBeInTheDocument();
    expect(within(cola).queryByText("Retrasada")).not.toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "Las tuyas" })).toBeInTheDocument();
    expect(screen.getByText("Las revisa otro administrador.")).toBeInTheDocument();
    expect(within(tuyas).getByText("Tuya")).toBeInTheDocument();
  });

  it("vacía: «No hay nada por revisar» con «Ver Esta semana»; si solo quedan las suyas, lo dice", async () => {
    const { unmount } = abrir("/limpieza/revisar");
    expect(await screen.findByText("No hay nada por revisar")).toBeInTheDocument();
    expect(screen.getByText("Cuando alguien envíe una limpieza, aparecerá aquí.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver Esta semana" })).toHaveAttribute("href", "/limpieza");
    unmount();

    bd.limpiezas = [enviada(3, { limpiado_por: "p-jefe" })];
    abrir("/limpieza/revisar");
    expect(await screen.findByText("Solo quedan limpiezas tuyas. Las revisa otro administrador.")).toBeInTheDocument();
  });

  it("la cuenta del creador: las suyas van en su sitio, con «Tuya», y cuentan igual en la cola, la subnavegación y el aviso", async () => {
    Object.assign(bd, { yo: "p-creador", propietario: true });
    bd.limpiezas = [enviada(1), enviada(2, { semana: PASADA, limpiado_en: HACE_UNA_HORA, limpiado_por: "p-creador" })];
    const { unmount } = abrir("/limpieza/revisar");
    expect(await screen.findByRole("heading", { level: 1, name: "Por revisar (2)" })).toBeInTheDocument();
    const [cola, ...mas] = screen.getAllByRole("list");
    expect(mas).toEqual([]);
    const filas = within(cola).getAllByRole("link");
    expect(filas.map((f) => f.getAttribute("href"))).toEqual([`/limpieza/revisar/${id(2)}`, `/limpieza/revisar/${id(1)}`]);
    expect(within(filas[0]).getByText("Tuya")).toBeInTheDocument();
    expect(filas[0]).toHaveAccessibleName(/, 1 foto, tuya$/);
    expect(within(filas[1]).queryByText("Tuya")).not.toBeInTheDocument();
    expect(filas[1]).toHaveAccessibleName(/, 1 foto$/);
    expect(screen.queryByText("Las tuyas")).not.toBeInTheDocument();
    expect(screen.queryByText(/Las revisa otro administrador/)).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Revisar, 2 por revisar" })).toBeInTheDocument();
    unmount();

    abrir("/limpieza");
    expect(await screen.findByText("2 limpiezas por revisar")).toBeInTheDocument();
  });

  it("sin red y sin nada en memoria: «No hay conexión», ni lista vacía ni error; al volver la red carga sola (mejora 12)", async () => {
    bd.limpiezas = [enviada(1)];
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => onlineManager.setOnline(false));
    try {
      abrir("/");
      act(() => irA("/limpieza/revisar"));
      expect(await screen.findByText("No hay conexión y no se puede abrir la lista. Vuelve a probar cuando vuelva la red.")).toBeInTheDocument();
      expect(screen.queryByText("No hay nada por revisar")).not.toBeInTheDocument();
      expect(screen.queryByText(/No se ha podido cargar/)).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Por revisar" })).toHaveFocus();
      red.mockReturnValue(true);
      act(() => void window.dispatchEvent(new Event("online")));
      expect(await screen.findByRole("heading", { level: 1, name: "Por revisar (1)" })).toBeInTheDocument();
      expect(screen.queryByText(/No hay conexión/)).not.toBeInTheDocument();
    } finally {
      red.mockRestore();
      act(() => onlineManager.setOnline(true));
    }
  });

  it("al volver de una revisión sin red: tras «Volver a probar», el foco va a la fila de ese coche, no se pierde", async () => {
    bd.limpiezas = [enviada(1), enviada(2, { limpiado_en: HACE_UNA_HORA })];
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => onlineManager.setOnline(false));
    try {
      abrir("/");
      act(() => irA("/limpieza/revisar", { state: { desde: id(1) } }));
      await screen.findByText(/^No hay conexión y no se puede abrir la lista/);
      expect(screen.getByRole("heading", { level: 1, name: "Por revisar" })).toHaveFocus();
      red.mockReturnValue(true);
      const boton = screen.getByRole("button", { name: "Volver a probar" });
      // Como al tocarlo: el foco está en el botón, que desaparece al cargar
      boton.focus();
      fireEvent.click(boton);
      await waitFor(() => expect(document.querySelector(`[data-limpieza="${id(1)}"]`)).toHaveFocus());
    } finally {
      red.mockRestore();
      act(() => onlineManager.setOnline(true));
    }
  });

  it("el empleado de limpieza no entra: vuelve a Esta semana", async () => {
    bd.rol = "limpieza";
    bd.yo = "p-empleado";
    abrir("/limpieza/revisar");
    await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/limpieza$/));
  });
});

// ---------------------------------------------------------------------------
describe("revisión de un coche", () => {
  const enviada = (n: number, o: Fila = {}) =>
    limpieza(n, {
      estado: "enviada",
      limpiado_por: "p-empleado",
      limpiado_en: new Date(Date.now() - (10 - n) * 1000).toISOString(),
      limpieza_resultados: [
        { limpieza_id: id(n), punto_id: "p-asientos", hecho: true, ruta_foto: null },
        { limpieza_id: id(n), punto_id: "p-volante", hecho: true, ruta_foto: null },
        { limpieza_id: id(n), punto_id: "p-cristales", hecho: true, ruta_foto: `${id(n)}/cristales.jpg` },
        { limpieza_id: id(n), punto_id: "p-suelo", hecho: true, ruta_foto: `${id(n)}/suelo.jpg` },
      ],
      ...o,
    });
  const SUELO = punto("p-suelo", "Suelo", 4, { pide_foto: true });
  const aprobar = () => screen.getByRole("button", { name: /^(Aprobar|Sin conexión)$/ });
  const rechazar = () => screen.getByRole("button", { name: "Rechazar" });

  beforeEach(() => {
    bd.rol = "admin";
    bd.yo = "p-jefe";
    bd.cochesActivos = 3;
    bd.puntos = [...PUNTOS, SUELO];
    bd.limpiezas = [enviada(1), enviada(2), enviada(3)];
  });

  it("enseña quién la limpió, su posición, las fotos grandes y los puntos sin foto", async () => {
    abrir(`/limpieza/revisar/${id(1)}`);
    expect(await screen.findByRole("heading", { level: 1, name: "Coche 1" })).toBeInTheDocument();
    expect(screen.getByText("1 de 3")).toBeInTheDocument();
    expect(screen.getByText(/^Martes \d+ de \w+ · Limpió: Empleado de prueba · Enviada hoy a las \d\d:\d\d$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a Por revisar" })).toHaveAttribute("href", "/limpieza/revisar");
    // Una foto grande por punto con foto, en el orden de los puntos, con su punto como título
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Cristales", "Suelo"]);
    const foto = screen.getByRole("button", { name: "Ampliar la foto de Cristales" });
    expect(within(foto).getByRole("img")).toHaveAttribute("src", `https://fotos.example.com/${id(1)}/cristales.jpg`);
    expect(within(foto).getByRole("img")).toHaveAccessibleName(/^Cristales, Coche 1, martes \d+ de \w+$/);
    expect(screen.getByText("Puntos sin foto, hechos: Asientos y Volante.")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Secciones de Limpieza" })).not.toBeInTheDocument();
  });

  it("sin red y sin nada en memoria no dice que no existe: dice «No hay conexión» y carga sola al volver la red (mejora 12)", async () => {
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => onlineManager.setOnline(false));
    try {
      abrir("/");
      act(() => irA(`/limpieza/revisar/${id(1)}`));
      expect(await screen.findByText("No hay conexión y no se puede abrir la revisión. Vuelve a probar cuando vuelva la red.")).toBeInTheDocument();
      expect(screen.queryByText(/no existe/)).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Revisión del coche" })).toHaveFocus();
      expect(screen.getByRole("button", { name: "Volver a probar" })).toBeInTheDocument();
      // Sin datos no hay botones de revisar
      expect(screen.queryByRole("button", { name: "Rechazar" })).not.toBeInTheDocument();
      // Vuelve la red: el navegador avisa y carga sola, sin tocar nada
      red.mockReturnValue(true);
      act(() => void window.dispatchEvent(new Event("online")));
      await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Coche 1" })).toHaveFocus());
      expect(aprobar()).toHaveTextContent("Aprobar");
    } finally {
      red.mockRestore();
      act(() => onlineManager.setOnline(true));
    }
  });

  it("sin red y sin datos, «Volver a probar» carga aunque el navegador no avise de que volvió la red", async () => {
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => onlineManager.setOnline(false));
    try {
      abrir("/");
      act(() => irA(`/limpieza/revisar/${id(2)}`));
      await screen.findByText(/^No hay conexión/);
      red.mockReturnValue(true);
      fireEvent.click(screen.getByRole("button", { name: "Volver a probar" }));
      await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Coche 2" })).toHaveFocus());
    } finally {
      red.mockRestore();
      act(() => onlineManager.setOnline(true));
    }
  });

  it("una que de verdad no existe lo sigue diciendo", async () => {
    abrir(`/limpieza/revisar/${id(9)}`);
    expect(await screen.findByRole("heading", { level: 1, name: "Esta limpieza no existe o no la puedes ver." })).toBeInTheDocument();
    expect(screen.queryByText(/No hay conexión/)).not.toBeInTheDocument();
  });

  it("una ya aprobada con las fotos borradas a los 90 días se sigue viendo y lo dice", async () => {
    const haceDias = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
    const vaciada = { limpieza_id: id(1), hecho: true, ruta_foto: null, created_at: haceDias(120), updated_at: haceDias(2) };
    bd.limpiezas = [
      enviada(1, {
        estado: "aprobada",
        limpiado_en: haceDias(119),
        revisado_por: "p-jefe",
        revisado_en: haceDias(118),
        limpieza_resultados: [
          { ...vaciada, punto_id: "p-asientos", updated_at: haceDias(120) },
          { ...vaciada, punto_id: "p-cristales" },
          { ...vaciada, punto_id: "p-suelo" },
        ],
      }),
    ];
    abrir(`/limpieza/revisar/${id(1)}`);
    expect(await screen.findAllByText("Foto borrada a los 90 días")).toHaveLength(2);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Cristales", "Suelo"]);
    expect(screen.getByText("Puntos sin foto, hechos: Asientos.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reintentar|Ampliar/ })).not.toBeInTheDocument();
  });

  it("Aprobar no pregunta: pasa a la siguiente y escribe al acabar el «Deshacer» (D3)", async () => {
    ESPERA_APROBAR.ms = 600;
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    fireEvent.click(aprobar());

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Coche 1 aprobado", expect.objectContaining({ duration: 600, action: expect.objectContaining({ label: "Deshacer" }) }));
    await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(2)}`));
    expect(await screen.findByRole("heading", { level: 1, name: "Coche 2" })).toHaveFocus();
    // Durante la espera aún no se ha escrito nada, y ya no cuenta en la cola
    expect(await screen.findByText("1 de 2")).toBeInTheDocument();
    expect(bd.escrituras.filter((e) => e.tabla === "limpiezas")).toEqual([]);

    await waitFor(() => expect(bd.escrituras).toContainEqual({ tabla: "limpiezas", op: "update", datos: { estado: "aprobada" } }), { timeout: 3000 });
    expect(bd.limpiezas[0]).toMatchObject({ estado: "aprobada", revisado_por: "p-jefe" });
    // Al escribir se quita el aviso: ya no se puede deshacer
    await waitFor(() => expect(toast.dismiss).toHaveBeenCalledWith("aviso"));
  });

  it("«Deshacer» cancela la aprobación: no se escribe nada y se vuelve a ese coche, con el foco en su título", async () => {
    ESPERA_APROBAR.ms = 300;
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    fireEvent.click(aprobar());
    const { action } = toast.success.mock.calls[0][1] as { action: { onClick: () => void } };
    act(() => action.onClick());
    expect(toast).toHaveBeenCalledWith("Aprobación cancelada. Coche 1 sigue por revisar.", expect.anything());
    expect(await screen.findByRole("heading", { level: 1, name: "Coche 1" })).toHaveFocus();
    expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(1)}`);
    expect(await screen.findByText("1 de 3")).toBeInTheDocument();
    expect(aprobar()).toBeEnabled();
    expect(rechazar()).toBeEnabled();
    await act(() => new Promise((r) => setTimeout(r, 500)));
    expect(bd.escrituras.filter((e) => e.tabla === "limpiezas")).toEqual([]);
  });

  it("Rechazar pide el comentario; Escape lo conserva y devuelve el foco; al rechazar pasa a la siguiente", async () => {
    abrir(`/limpieza/revisar/${id(3)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 3" });
    const boton = rechazar();
    boton.focus();
    fireEvent.click(boton);

    let dialogo = await screen.findByRole("dialog", { name: "Rechazar la limpieza de Coche 3" });
    const campo = within(dialogo).getByLabelText("Qué hay que corregir");
    expect(campo).toHaveFocus();
    const confirmar = within(dialogo).getByRole("button", { name: "Rechazar" });
    // Vacío o solo espacios: no se puede confirmar, y se dice por qué
    fireEvent.change(campo, { target: { value: "   " } });
    expect(confirmar).toBeDisabled();
    expect(within(dialogo).getByText("Escribe qué hay que corregir para poder rechazarla.")).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: "Los cristales siguen sucios" } });
    expect(confirmar).toBeEnabled();

    fireEvent.keyDown(dialogo, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(boton).toHaveFocus();
    fireEvent.click(boton);
    dialogo = await screen.findByRole("dialog", { name: "Rechazar la limpieza de Coche 3" });
    expect(within(dialogo).getByLabelText("Qué hay que corregir")).toHaveValue("Los cristales siguen sucios");

    fireEvent.click(within(dialogo).getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(1)}`));
    expect(bd.escrituras).toContainEqual({ tabla: "limpiezas", op: "update", datos: { estado: "rechazada", comentario: "Los cristales siguen sucios" } });
    expect(toast.success).toHaveBeenCalledWith("Coche 3 devuelto al empleado de limpieza", expect.anything());
  });

  it("si la base de datos rechaza el rechazo, enseña su motivo traducido y no pierde el comentario", async () => {
    bd.errorRevision = { code: "P0001", hint: "sin_permiso", message: "Solo el jefe (administrador) puede aprobar o rechazar" };
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    fireEvent.click(rechazar());
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Qué hay que corregir"), { target: { value: "Repasar el volante" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Rechazar" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent(
      "No se ha rechazado. No tienes permiso para hacer esto. Si crees que es un error, habla con el jefe.",
    );
    expect(screen.queryByText(/Solo el jefe \(administrador\)/)).not.toBeInTheDocument();
    expect(within(dialogo).getByLabelText("Qué hay que corregir")).toHaveValue("Repasar el volante");
    expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(1)}`);
  });

  it("si otro administrador se ha adelantado, lo dice y pasa a la siguiente", async () => {
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    bd.limpiezas[0].estado = "aprobada";
    fireEvent.click(rechazar());
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Qué hay que corregir"), { target: { value: "Repasar" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Otro administrador ya la ha revisado. La lista se ha actualizado.", expect.anything()));
    await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(2)}`));
  });

  it("si la limpió el propio jefe, los botones salen desactivados y se explica por qué", async () => {
    bd.limpiezas = [enviada(1, { limpiado_por: "p-jefe" })];
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    const motivo = "La limpiaste tú. La tiene que revisar otro administrador.";
    expect(screen.getByText(motivo)).toBeVisible();
    for (const boton of [aprobar(), rechazar()]) {
      expect(boton).toBeDisabled();
      expect(boton).toHaveAccessibleDescription(motivo);
    }
    // Y sin posición «n de m»: no está en la cola de las que puede revisar
    expect(screen.queryByText(/^\d+ de \d+$/)).not.toBeInTheDocument();
  });

  describe("la cuenta del creador, con una que limpió ella", () => {
    const AVISO = "La limpiaste tú. Al revisarla, el historial dirá que la limpió y la revisó la misma persona.";
    const abrirSuya = async () => {
      abrir(`/limpieza/revisar/${id(2)}`);
      await screen.findByRole("heading", { level: 1, name: "Coche 2" });
    };
    beforeEach(() => {
      Object.assign(bd, { yo: "p-creador", propietario: true });
      bd.limpiezas = [enviada(1), enviada(2, { limpiado_por: "p-creador" }), enviada(3)];
    });

    it("se avisa a la vista y en los botones, que siguen activos, y tiene su posición", async () => {
      await abrirSuya();
      expect(screen.getByText(AVISO)).toBeVisible();
      for (const boton of [aprobar(), rechazar()]) {
        expect(boton).toBeEnabled();
        expect(boton).toHaveAccessibleDescription(AVISO);
      }
      expect(await screen.findByText("2 de 3")).toBeInTheDocument();
    });

    it("en una de otra persona no sale el aviso", async () => {
      abrir(`/limpieza/revisar/${id(1)}`);
      await screen.findByRole("heading", { level: 1, name: "Coche 1" });
      expect(aprobar()).toBeEnabled();
      expect(aprobar()).not.toHaveAccessibleDescription();
      expect(screen.queryByText(/La limpiaste tú/)).not.toBeInTheDocument();
    });

    it("sin conexión: manda el motivo de la red, y el aviso vuelve con ella", async () => {
      await abrirSuya();
      const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      try {
        act(() => void window.dispatchEvent(new Event("offline")));
        expect(aprobar()).toBeDisabled();
        expect(aprobar()).toHaveAccessibleDescription("Sin conexión. Podrás revisarla cuando vuelva la red.");
        expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
      } finally {
        red.mockRestore();
        act(() => void window.dispatchEvent(new Event("online")));
      }
      expect(await screen.findByText(AVISO)).toBeVisible();
      expect(aprobar()).toBeEnabled();
    });

    it("aprobar: se escribe con su cuenta y pasa a la siguiente", async () => {
      ESPERA_APROBAR.ms = 200;
      await abrirSuya();
      await screen.findByText("2 de 3");
      fireEvent.click(aprobar());
      await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(3)}`));
      await waitFor(() => expect(bd.limpiezas[1]).toMatchObject({ estado: "aprobada", limpiado_por: "p-creador", revisado_por: "p-creador" }), { timeout: 3000 });
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("«Deshacer»: no se escribe nada y vuelve a ese coche, con los botones activos", async () => {
      await abrirSuya();
      await screen.findByText("2 de 3");
      fireEvent.click(aprobar());
      await waitFor(() => expect(screen.getByTestId("ruta")).not.toHaveTextContent(id(2)));
      const { action } = toast.success.mock.calls[0][1] as { action: { onClick: () => void } };
      act(() => action.onClick());
      expect(await screen.findByRole("heading", { level: 1, name: "Coche 2" })).toBeInTheDocument();
      expect(await screen.findByText(AVISO)).toBeVisible();
      expect(aprobar()).toBeEnabled();
      expect(bd.limpiezas[1].estado).toBe("enviada");
      expect(bd.escrituras).toEqual([]);
    });

    it("rechazar: pide el comentario y no habla del empleado: la corrige la misma persona", async () => {
      await abrirSuya();
      await screen.findByText("2 de 3");
      fireEvent.click(rechazar());
      const dialogo = await screen.findByRole("dialog", { name: "Rechazar la limpieza de Coche 2" });
      expect(dialogo).toHaveAccessibleDescription("Verás este comentario al abrir el coche, y podrás corregir la limpieza y volver a enviarla.");
      const confirmar = within(dialogo).getByRole("button", { name: "Rechazar" });
      expect(confirmar).toBeDisabled();
      fireEvent.change(within(dialogo).getByLabelText("Qué hay que corregir"), { target: { value: "Repasar el volante" } });
      fireEvent.click(confirmar);
      await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(3)}`));
      expect(bd.limpiezas[1]).toMatchObject({ estado: "rechazada", revisado_por: "p-creador", comentario: "Repasar el volante" });
      expect(toast.success).toHaveBeenCalledWith("Coche 2 devuelto. Lo puedes corregir en Esta semana.", expect.anything());
    });
  });

  it("la foto grande se abre en el visor: «Foto 1 de 2», flechas del teclado y foco de vuelta al cerrar", async () => {
    abrir(`/limpieza/revisar/${id(1)}`);
    const foto = await screen.findByRole("button", { name: "Ampliar la foto de Cristales" });
    foto.focus();
    fireEvent.click(foto);
    let visor = await screen.findByRole("dialog", { name: "Cristales" });
    expect(visor).toHaveAccessibleDescription("Foto 1 de 2");
    expect(within(visor).getByRole("button", { name: "Foto anterior" })).toHaveAttribute("aria-disabled", "true");

    fireEvent.keyDown(visor, { key: "ArrowRight" });
    visor = await screen.findByRole("dialog", { name: "Suelo" });
    expect(visor).toHaveAccessibleDescription("Foto 2 de 2");
    expect(within(visor).getByRole("img")).toHaveAttribute("src", `https://fotos.example.com/${id(1)}/suelo.jpg`);
    const siguiente = within(visor).getByRole("button", { name: "Foto siguiente" });
    expect(siguiente).toHaveAttribute("aria-disabled", "true");
    // En la última no da la vuelta
    fireEvent.click(siguiente);
    expect(screen.getByRole("dialog", { name: "Suelo" })).toBeInTheDocument();

    fireEvent.keyDown(visor, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(foto).toHaveFocus();
  });

  it("una foto que no carga lo dice y deja reintentar (se vuelve a pedir el enlace)", async () => {
    abrir(`/limpieza/revisar/${id(1)}`);
    const foto = await screen.findByRole("button", { name: "Ampliar la foto de Cristales" });
    fireEvent.error(within(foto).getByRole("img"));
    expect(await screen.findByText("No se ha podido cargar la foto.")).toBeInTheDocument();
    bd.pausarFirmas = true;
    const reintentar = screen.getByRole("button", { name: "Reintentar la foto de Cristales" });
    reintentar.focus();
    fireEvent.click(reintentar);
    // La imagen no se monta hasta tener el enlace nuevo
    expect(await screen.findByText("Cargando…")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /^Cristales/ })).not.toBeInTheDocument();
    await act(async () => bd.liberar.splice(0).forEach((f) => f()));
    expect(await screen.findByRole("button", { name: "Ampliar la foto de Cristales" })).toHaveFocus();
  });

  it("sin conexión no deja aprobar ni rechazar", async () => {
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      abrir(`/limpieza/revisar/${id(1)}`);
      await screen.findByRole("heading", { level: 1, name: "Coche 1" });
      expect(aprobar()).toHaveTextContent("Sin conexión");
      expect(aprobar()).toBeDisabled();
      expect(rechazar()).toBeDisabled();
    } finally {
      red.mockRestore();
    }
  });

  const deLimpiezas = () => bd.escrituras.filter((e) => e.tabla === "limpiezas");
  const botonDeshacer = () => (toast.success.mock.calls[0][1] as { action: { onClick: () => void } }).action;
  /** Aprueba el coche que se ve y espera a que salga el siguiente; devuelve su «Deshacer». */
  const aprobarYSeguir = async (n: number, siguiente: string) => {
    await screen.findByRole("heading", { level: 1, name: `Coche ${n}` });
    await waitFor(() => expect(screen.getByText(/^\d+ de \d+$/)).toBeInTheDocument());
    fireEvent.click(aprobar());
    await screen.findByRole("heading", { level: 1, name: siguiente });
    const { action } = toast.success.mock.lastCall![1] as { action: { onClick: () => void } };
    return () => act(() => action.onClick());
  };
  const enCoche = async (n: number) => {
    expect(await screen.findByRole("heading", { level: 1, name: `Coche ${n}` })).toHaveFocus();
    expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(n)}`);
    expect(aprobar()).toBeEnabled();
  };

  it("«Deshacer» desde el coche siguiente lo sustituye en el historial del navegador: atrás no vuelve a él", async () => {
    abrir("/limpieza/revisar", { navegador: true });
    fireEvent.click(await screen.findByRole("link", { name: /^Coche 1,/ }));
    const deshacer = await aprobarYSeguir(1, "Coche 2");
    const entradas = window.history.length;
    deshacer();
    await enCoche(1);
    expect(window.history.length).toBe(entradas);
    act(() => window.history.back());
    expect(await screen.findByRole("heading", { level: 1, name: "Por revisar (3)" })).toBeInTheDocument();
  });

  it.each([
    ["la cola", "/limpieza/revisar", "Por revisar (2)"],
    ["el almacén", "/", "Almacén"],
  ])("«Deshacer» desde %s también vuelve al coche, y atrás lleva a donde se estaba", async (_, ruta, titulo) => {
    abrir(`/limpieza/revisar/${id(1)}`, { navegador: true });
    const deshacer = await aprobarYSeguir(1, "Coche 2");
    act(() => irA(ruta));
    await screen.findByRole("heading", { level: 1, name: titulo });
    deshacer();
    await enCoche(1);
    act(() => window.history.back());
    await waitFor(() => expect(window.location.pathname).toBe(ruta));
  });

  it("«Deshacer» cuando ya se está en ese coche no repite la dirección en el historial", async () => {
    abrir(`/limpieza/revisar/${id(1)}`, { navegador: true });
    const deshacer = await aprobarYSeguir(1, "Coche 2");
    act(() => irA(`/limpieza/revisar/${id(1)}`));
    expect(await screen.findByText("Aprobada. Se guarda en unos segundos.")).toBeInTheDocument();
    const entradas = window.history.length;
    deshacer();
    await enCoche(1);
    expect(window.history.length).toBe(entradas);
  });

  it("con varias aprobaciones en espera, cada «Deshacer» lleva a su coche", async () => {
    abrir(`/limpieza/revisar/${id(1)}`, { navegador: true });
    const deshacer1 = await aprobarYSeguir(1, "Coche 2");
    const deshacer2 = await aprobarYSeguir(2, "Coche 3");
    deshacer1();
    await enCoche(1);
    deshacer2();
    await enCoche(2);
    expect(await screen.findByText("2 de 3")).toBeInTheDocument();
  });

  const ocultar = (estado: "hidden" | "visible") => {
    const visto = vi.spyOn(document, "visibilityState", "get").mockReturnValue(estado);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    visto.mockRestore();
  };

  it("«Deshacer» con la escritura ya en marcha no dice que se ha cancelado", async () => {
    ESPERA_APROBAR.ms = 20;
    bd.pausarRevision = true;
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    fireEvent.click(aprobar());
    await waitFor(() => expect(deLimpiezas()).toHaveLength(1));
    act(() => botonDeshacer().onClick());
    expect(toast).not.toHaveBeenCalled();
    // Ni se vuelve al coche: no se ha cancelado nada
    expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(2)}`);
    expect(await screen.findByText("1 de 2")).toBeInTheDocument();
    await act(async () => bd.liberar.splice(0).forEach((f) => f()));
    await waitFor(() => expect(bd.limpiezas[0].estado).toBe("aprobada"));
    expect(deLimpiezas()).toHaveLength(1);
  });

  it("un doble clic en «Aprobar» no aprueba el coche siguiente, tampoco con el teclado", async () => {
    GUARDA_REVISION.ms = 300;
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    await act(() => new Promise((r) => setTimeout(r, 350)));
    fireEvent.click(aprobar(), { detail: 1 });
    await screen.findByRole("heading", { level: 1, name: "Coche 2" });
    const boton = aprobar();
    boton.focus();
    fireEvent.click(boton, { detail: 2 }); // segundo toque del ratón
    fireEvent.click(boton, { detail: 1 }); // en el móvil llega como otro toque suelto
    fireEvent.click(boton, { detail: 0 }); // Intro o espacio
    fireEvent.click(rechazar(), { detail: 0 });
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Ni se desactiva ni pierde el foco
    expect(boton).toBeEnabled();
    expect(boton).not.toHaveAttribute("aria-disabled");
    expect(boton).toHaveFocus();
    expect(screen.getByRole("heading", { level: 1, name: "Coche 2" })).toBeInTheDocument();
    // Pasado ese rato, sí; y un segundo clic seguido (detail 2) nunca
    await act(() => new Promise((r) => setTimeout(r, 350)));
    fireEvent.click(boton, { detail: 2 });
    expect(toast.success).toHaveBeenCalledTimes(1);
    fireEvent.click(boton, { detail: 1 });
    expect(await screen.findByRole("heading", { level: 1, name: "Coche 3" })).toBeInTheDocument();
  });

  it.each([
    // 110 px de cabecera + 8 de aire - 32 que ya separa Sonner a 1024 px
    ["sin zona segura", 0, 86],
    // En el iPhone (viewport-fit=cover) Sonner separa la zona segura de arriba si es mayor: 110 + 8 - 47
    ["con la zona segura de un iPhone", 47, 71],
  ])("el aviso con «Deshacer» sale arriba, bajo la cabecera, y su botón mide 44 px (%s)", async (_caso, zona, margen) => {
    const medir = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return (this.dataset.zonaSegura ? { bottom: zona, height: zona } : { bottom: 110, height: 110 }) as DOMRect;
      });
    try {
      abrir(`/limpieza/revisar/${id(1)}`);
      await screen.findByRole("heading", { level: 1, name: "Coche 1" });
      fireEvent.click(aprobar());
      expect(toast.success).toHaveBeenCalledWith(
        "Coche 1 aprobado",
        expect.objectContaining({ position: "top-center", style: { marginTop: margen }, actionButtonStyle: expect.objectContaining({ height: 44 }) }),
      );
      // La sonda que mide la zona segura no se queda en la página
      expect(document.querySelector("[data-zona-segura]")).toBeNull();
    } finally {
      medir.mockRestore();
    }
  });

  it("al ocultarse la página (bloquear el móvil) escribe ya la aprobación en espera", async () => {
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    fireEvent.click(aprobar());
    ocultar("visible");
    expect(deLimpiezas()).toEqual([]);
    ocultar("hidden");
    await waitFor(() => expect(bd.limpiezas[0].estado).toBe("aprobada"));
    expect(toast.dismiss).toHaveBeenCalledWith("aviso");
  });

  it("antes de cerrar la sesión espera a que la aprobación esté escrita", async () => {
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    fireEvent.click(aprobar());
    expect(deLimpiezas()).toEqual([]);
    await act(() => terminarAntesDeSalir());
    expect(bd.limpiezas[0].estado).toBe("aprobada");
  });

  it("aprueba solo el envío que se estaba mirando, con su limpiado_en tal como llegó; si se ha vuelto a enviar, avisa", async () => {
    ESPERA_APROBAR.ms = 20;
    bd.limpiezas = [enviada(1, { limpiado_en: "2026-12-08T09:42:00.123456+00:00" })];
    const { unmount } = abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    // Mientras tanto otro administrador la rechaza y el empleado la vuelve a enviar
    bd.limpiezas[0].limpiado_en = "2026-12-08T10:15:00.654321+00:00";
    fireEvent.click(aprobar());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "No se ha aprobado Coche 1. La limpieza se ha vuelto a enviar. Revísala otra vez.",
        expect.objectContaining({ duration: 10_000 }),
      ),
    );
    expect(bd.limpiezas[0].estado).toBe("enviada");
    expect(await screen.findByText("Por revisar (1)")).toBeInTheDocument();
    unmount();

    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    fireEvent.click(aprobar());
    await waitFor(() => expect(bd.limpiezas[0].estado).toBe("aprobada"));
  });

  it("al rechazar una que se ha vuelto a enviar, se queda en ella y conserva el comentario", async () => {
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    bd.limpiezas[0].limpiado_en = new Date().toISOString();
    fireEvent.click(rechazar());
    fireEvent.change(await screen.findByLabelText("Qué hay que corregir"), { target: { value: "Repasar" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha rechazado Coche 1. La limpieza se ha vuelto a enviar. Revísala otra vez.", expect.anything()));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(1)}`);
    fireEvent.click(rechazar());
    expect(await screen.findByLabelText("Qué hay que corregir")).toHaveValue("Repasar");
  });

  const rechazoEnPausa = async () => {
    bd.pausarRevision = true;
    const vista = abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    fireEvent.click(rechazar());
    fireEvent.change(await screen.findByLabelText("Qué hay que corregir"), { target: { value: "Repasar" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(deLimpiezas()).toHaveLength(1));
    return vista;
  };

  it("mientras se guarda un rechazo, el diálogo no se cierra", async () => {
    await rechazoEnPausa();
    const dialogo = screen.getByRole("dialog");
    fireEvent.keyDown(dialogo, { key: "Escape" });
    const cancelar = within(dialogo).getByRole("button", { name: "Cancelar" });
    expect(cancelar).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(cancelar);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await act(async () => bd.liberar.splice(0).forEach((f) => f()));
    await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/revisar/${id(2)}`));
  });

  it("si el rechazo falla cuando ya se ha salido de la revisión, no navega y el fallo se ve", async () => {
    await rechazoEnPausa();
    act(() => irA("/limpieza/historial"));
    await screen.findByRole("heading", { name: "Historial de Limpieza" });
    bd.errorRevision = { code: "500", message: "fallo" };
    await act(async () => bd.liberar.splice(0).forEach((f) => f()));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^No se ha rechazado Coche 1\. Algo no ha funcionado\./), expect.anything()));
    expect(screen.getByTestId("ruta")).toHaveTextContent("/limpieza/historial");
  });

  it("el contador no vuelve a contar la que está en espera aunque se relea", async () => {
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    fireEvent.click(aprobar());
    await screen.findByRole("heading", { level: 1, name: "Coche 2" });
    fireEvent.click(screen.getByRole("link", { name: "Volver a Por revisar" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Revisar, 2 por revisar" })).toBeInTheDocument());
    // Como si llegara un aviso de tiempo real
    await act(() => cliente.invalidateQueries({ queryKey: ["limpieza"] }));
    expect(screen.getByRole("link", { name: "Revisar, 2 por revisar" })).toBeInTheDocument();
  });

  it("si falla una relectura, se sigue viendo lo que había", async () => {
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    bd.errorUna = { message: "fallo", code: "500" };
    await act(() => cliente.invalidateQueries({ queryKey: ["limpieza", "revision"] }));
    expect(screen.getByRole("heading", { level: 1, name: "Coche 1" })).toBeInTheDocument();
    expect(screen.queryByText("No se ha podido cargar la revisión. Vuelve a probar.")).not.toBeInTheDocument();
  });

  it("el comentario va a 16 px en el móvil: el iPhone no amplía la página", async () => {
    abrir(`/limpieza/revisar/${id(1)}`);
    await screen.findByRole("heading", { level: 1, name: "Coche 1" });
    fireEvent.click(rechazar());
    const campo = await screen.findByLabelText("Qué hay que corregir");
    expect(campo).toHaveClass("text-base", "md:text-sm");
    expect(campo).not.toHaveClass("text-sm");
  });
});
