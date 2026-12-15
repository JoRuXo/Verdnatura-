import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import type { Rol } from "@/auth/acceso";

// Esta semana y la ficha del coche con una base de datos simulada y datos
// inventados (Coche 1…, «Persona de prueba», @example.com).

type Fila = Record<string, unknown>;
const bd = vi.hoisted(() => ({
  rol: "limpieza" as "admin" | "equipo" | "limpieza",
  yo: "p-empleado",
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
    if (fila.limpiado_por === bd.yo) return { code: "P0001", hint: "propia", message: "No puedes revisar una limpieza que has hecho tú" };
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
      const datos = q.datos as { limpieza_id: string; punto_id: string; hecho: boolean; ruta_foto?: string };
      bd.escrituras.push({ tabla: q.tabla, op: q.op, datos });
      const fila = bd.limpiezas.find((l) => l.id === datos.limpieza_id);
      const resultados = (fila?.limpieza_resultados ?? []) as Fila[];
      const antes = resultados.find((r) => r.punto_id === datos.punto_id);
      const nuevo = { ...antes, ...datos, ruta_foto: datos.ruta_foto ?? antes?.ruta_foto ?? null, created_at: "", updated_at: "" };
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
  usePerfil: () => ({ id: bd.yo, nombre: "Persona de prueba", email: "prueba@example.com", rol: bd.rol as Rol, activo: true }),
}));
vi.mock("@/components/BarraSuperior", () => ({ BarraSuperior: () => <header>Barra</header> }));
// `toast(…)` también se llama como función (aviso de «Aprobación cancelada»)
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn((..._a: unknown[]) => "aviso"), error: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import PaginaLimpieza from "../PaginaLimpieza";
import { semanaActual, semanaDe } from "../modelo";
import { ESPERA_APROBAR, GUARDA_REVISION } from "../useLimpieza";
import { terminarAntesDeSalir } from "@/auth/antesDeSalir";

beforeAll(() => {
  // Radix mide la casilla; jsdom no trae ResizeObserver ni URL.createObjectURL
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  URL.createObjectURL = vi.fn(() => "blob:foto-local");
  URL.revokeObjectURL = vi.fn();
});

// --- Datos inventados -------------------------------------------------------
const ESTA = semanaActual();
const PASADA = (() => {
  const d = new Date(`${ESTA}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7);
  return semanaDe(d.toISOString().slice(0, 10));
})();
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const coche = (n: number, activo = true) => ({ id: `c-${n}`, nombre: `Coche ${n}`, alias: "", notas: "", orden: n, activo, created_at: "", updated_at: "" });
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
  pide_foto: false,
  orden,
  activo: true,
  created_at: "",
  updated_at: "",
  ...o,
});
const PUNTOS = [punto("p-volante", "Volante", 2), punto("p-asientos", "Asientos", 1), punto("p-cristales", "Cristales", 3, { pide_foto: true })];

/** Para cambiar de pantalla sin tocar nada de ella (como el botón atrás) y para releer como el tiempo real. */
let irA: (ruta: string) => void = () => {};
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
    liberar: [],
    escrituras: [],
    subidas: [],
    rpc: [],
  });
  // Sin el rato en que los botones de la revisión no hacen caso; lo miran sus propias pruebas
  GUARDA_REVISION.ms = 0;
  toast.mockClear();
  toast.success.mockClear();
  toast.error.mockClear();
  toast.dismiss.mockClear();
});
afterEach(() => {
  bd.liberar.forEach((f) => f());
  // Las aprobaciones en espera viven fuera de las pantallas: no pasan de una prueba a otra
  act(() => bd.alCambiarSesion?.("SIGNED_OUT"));
  ESPERA_APROBAR.ms = 5000;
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
    expect(filas[1]).toHaveAccessibleName(/^Coche 2, retrasada, martes \d+ de \w+, 0 de 3 hechos$/);
    expect(within(filas[1]).getByText("Retrasada")).toBeInTheDocument();
    expect(filas[0]).toHaveAttribute("href", `/limpieza/ficha/${id(3)}`);

    expect(screen.getByRole("heading", { name: "Enviadas" })).toBeInTheDocument();
    expect(screen.getByText(/^Enviada hoy a las \d\d:\d\d$/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Aprobadas" })).toBeInTheDocument();
    expect(screen.getByText("2 de 4 coches limpios")).toBeInTheDocument();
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

  it("todo enviado: «Todo limpio esta semana»", async () => {
    bd.cochesActivos = 1;
    bd.limpiezas = [limpieza(1, { estado: "enviada", limpiado_por: "p-empleado", limpiado_en: new Date().toISOString() })];
    abrir("/limpieza");
    expect(await screen.findByText("Todo limpio esta semana")).toBeInTheDocument();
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
describe("ficha del coche", () => {
  const fichaDe = (o: Fila = {}) => {
    bd.cochesActivos = 1;
    bd.limpiezas = [limpieza(1, o)];
    abrir(`/limpieza/ficha/${id(1)}`);
  };
  const boton = () => screen.getByRole("button", { name: /Marcar como limpio|Enviando/ });
  const camara = (pid: string) => document.querySelector<HTMLInputElement>(`input[type="file"][data-punto="${pid}"]`)!;

  it("enseña los puntos en orden; el de foto abre la cámara trasera", async () => {
    fichaDe();
    expect(await screen.findByRole("heading", { name: "Coche 1" })).toBeInTheDocument();
    const nombres = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(nombres[0]).toContain("Asientos");
    expect(nombres[1]).toContain("Volante");
    expect(nombres[2]).toContain("Cristales");
    expect(screen.getByRole("button", { name: "Hacer foto de Cristales" })).toBeInTheDocument();
    const input = camara("p-cristales");
    expect(input).toHaveAttribute("accept", "image/*");
    expect(input).toHaveAttribute("capture", "environment");
  });

  it("«Marcar como limpio» está desactivado y explica qué falta", async () => {
    fichaDe({ limpieza_resultados: [{ limpieza_id: id(1), punto_id: "p-asientos", hecho: true, ruta_foto: null }] });
    await screen.findByRole("heading", { name: "Coche 1" });
    expect(boton()).toBeDisabled();
    expect(screen.getByText("Faltan: Volante y la foto de Cristales.")).toBeInTheDocument();
    expect(boton()).toHaveAccessibleDescription("Faltan: Volante y la foto de Cristales.");
  });

  it("marca, hace la foto (comprimida, en la carpeta de su limpieza) y envía", async () => {
    fichaDe();
    await screen.findByRole("heading", { name: "Coche 1" });

    fireEvent.click(screen.getByRole("checkbox", { name: "Asientos" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Volante" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Volante" })).toBeChecked());
    expect(bd.escrituras).toContainEqual({
      tabla: "limpieza_resultados",
      op: "upsert",
      datos: { limpieza_id: id(1), punto_id: "p-volante", hecho: true },
    });

    fireEvent.change(camara("p-cristales"), { target: { files: [new File(["x"], "cristales.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByRole("button", { name: "Ampliar la foto de Cristales" })).toBeInTheDocument();
    expect(bd.subidas).toHaveLength(1);
    expect(bd.subidas[0]).toMatch(new RegExp(`^${id(1)}/.+\\.jpg$`));
    expect(screen.getByRole("button", { name: "Repetir foto de Cristales" })).toBeInTheDocument();

    await waitFor(() => expect(boton()).toBeEnabled());
    fireEvent.click(boton());
    await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/limpieza$/));
    expect(bd.escrituras).toContainEqual({ tabla: "limpiezas", op: "update", datos: { estado: "enviada" } });
    expect(toast.success).toHaveBeenCalledWith("Coche 1 enviado al jefe", expect.objectContaining({ position: "top-center" }));
  });

  it("la foto grande se abre en un diálogo, se cierra con Escape y devuelve el foco", async () => {
    fichaDe({ limpieza_resultados: [{ limpieza_id: id(1), punto_id: "p-cristales", hecho: true, ruta_foto: `${id(1)}/a.jpg` }] });
    const miniatura = await screen.findByRole("button", { name: "Ampliar la foto de Cristales" });
    miniatura.focus();
    fireEvent.click(miniatura);
    const dialogo = await screen.findByRole("dialog", { name: "Cristales" });
    expect(within(dialogo).getByRole("img")).toHaveAttribute("src", `https://fotos.example.com/${id(1)}/a.jpg`);
    fireEvent.keyDown(dialogo, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(miniatura).toHaveFocus();
  });

  it("si la base de datos rechaza el envío, enseña su motivo y no pierde lo hecho", async () => {
    fichaDe({
      limpieza_resultados: [
        { limpieza_id: id(1), punto_id: "p-asientos", hecho: true, ruta_foto: null },
        { limpieza_id: id(1), punto_id: "p-volante", hecho: true, ruta_foto: null },
        { limpieza_id: id(1), punto_id: "p-cristales", hecho: true, ruta_foto: `${id(1)}/a.jpg` },
      ],
    });
    bd.errorEnvio = { code: "P0001", hint: "incompleta", message: "No se puede enviar: faltan puntos (Cristales)" };
    await screen.findByRole("heading", { name: "Coche 1" });
    fireEvent.click(boton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Faltan puntos o fotos por completar. Revísalos y vuelve a intentarlo.");
    expect(screen.queryByText(/No se puede enviar: faltan puntos/)).not.toBeInTheDocument();
    expect(screen.getByTestId("ruta")).toHaveTextContent(`/limpieza/ficha/${id(1)}`);
    expect(screen.getByRole("checkbox", { name: "Asientos" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Volante" })).toBeChecked();
  });

  it("una foto que el bucket no admite (HEIC) da un error claro y no se sube", async () => {
    fichaDe();
    await screen.findByRole("heading", { name: "Coche 1" });
    fireEvent.change(camara("p-cristales"), { target: { files: [new File(["x"], "foto.heic", { type: "image/heic" })] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Este formato de foto no vale. Hazla con la cámara del móvil.");
    expect(bd.subidas).toHaveLength(0);
  });

  it("enviada: solo lectura, sin casillas activas, sin cámara y sin botón de envío", async () => {
    fichaDe({
      estado: "enviada",
      limpiado_por: "p-empleado",
      limpiado_en: new Date().toISOString(),
      limpieza_resultados: [{ limpieza_id: id(1), punto_id: "p-asientos", hecho: true, ruta_foto: null }],
    });
    expect(await screen.findByText(/^Enviada hoy a las \d\d:\d\d\. Esperando revisión del jefe\.$/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Asientos" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Hacer foto/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Marcar como limpio/ })).not.toBeInTheDocument();
  });

  it("aprobada: solo lectura con su banda", async () => {
    fichaDe({ estado: "aprobada", limpiado_por: "p-empleado", limpiado_en: new Date().toISOString(), revisado_por: "p-jefe", revisado_en: new Date().toISOString() });
    expect(await screen.findByText(/^Aprobada por el jefe hoy a las \d\d:\d\d\.$/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Marcar como limpio/ })).not.toBeInTheDocument();
  });

  // Foto borrada a los 90 días (fase 6): la ruta se vació mucho después de enviar la limpieza
  const haceDias = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
  const CRISTALES_ANTIGUO = punto("p-cristales", "Cristales", 3, { pide_foto: true, updated_at: haceDias(300) });
  const vaciada = { limpieza_id: id(1), punto_id: "p-cristales", hecho: true, ruta_foto: null, created_at: haceDias(120), updated_at: haceDias(2) };
  const cerradaAntigua = { estado: "aprobada", limpiado_por: "p-empleado", limpiado_en: haceDias(119), revisado_por: "p-jefe", revisado_en: haceDias(118) };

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

  it("rechazada antigua con la foto borrada: dice que falta y deja hacerla otra vez", async () => {
    bd.puntos = [CRISTALES_ANTIGUO];
    fichaDe({ ...cerradaAntigua, estado: "rechazada", comentario: "Repasar los cristales", limpieza_resultados: [vaciada] });
    expect(await screen.findByText("Foto borrada a los 90 días. Hazla otra vez.")).toBeInTheDocument();
    expect(screen.getByText("Falta: la foto de Cristales.")).toBeInTheDocument();
    expect(screen.getByText("0 de 1 hechos")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hacer foto de Cristales" })).toBeEnabled();

    fireEvent.change(camara("p-cristales"), { target: { files: [new File(["foto"], "foto.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByRole("button", { name: "Repetir foto de Cristales" })).toBeInTheDocument();
    expect(screen.queryByText(/Foto borrada/)).not.toBeInTheDocument();
    await waitFor(() => expect(boton()).toBeEnabled());
  });

  it("rechazada: banda con el comentario del jefe y se puede corregir", async () => {
    fichaDe({ estado: "rechazada", comentario: "Los cristales siguen sucios", limpiado_por: "p-empleado", revisado_por: "p-jefe", revisado_en: new Date().toISOString() });
    const banda = await screen.findByRole("note");
    expect(banda).toHaveTextContent("El jefe la ha devuelto");
    expect(banda).toHaveTextContent("«Los cristales siguen sucios»");
    expect(screen.getByRole("checkbox", { name: "Asientos" })).toBeEnabled();
  });

  it("de otra persona: solo lectura con su aviso", async () => {
    fichaDe({ estado: "rechazada", comentario: "Repasar", limpiado_por: "p-otra", revisado_por: "p-jefe", revisado_en: new Date().toISOString() });
    expect(await screen.findByText("La limpió otra persona. No puedes cambiarla desde aquí.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Asientos" })).toBeDisabled();
  });

  it("con un guardado en curso, salir avisa; Escape sigue editando y devuelve el foco", async () => {
    bd.pausarResultados = true;
    fichaDe();
    await screen.findByRole("heading", { name: "Coche 1" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Asientos" }));
    expect(await screen.findByText("Guardando…")).toBeInTheDocument();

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
    await act(async () => bd.liberar.splice(0).forEach((f) => f()));
    await waitFor(() => expect(screen.queryByText("Guardando…")).not.toBeInTheDocument());
    fireEvent.click(volver);
    await waitFor(() => expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/limpieza$/));
  });

  it("al guardar una casilla no se desactiva: conserva el foco y se marca como ocupada", async () => {
    bd.pausarResultados = true;
    fichaDe();
    await screen.findByRole("heading", { name: "Coche 1" });
    const casilla = screen.getByRole("checkbox", { name: "Asientos" });
    casilla.focus();
    fireEvent.click(casilla);
    expect(await screen.findByText("Guardando…")).toBeInTheDocument();
    expect(casilla).toBeEnabled();
    expect(casilla).toHaveAttribute("aria-busy", "true");
    expect(casilla).toHaveFocus();
  });

  it("anuncia lo guardado en una región polite y vuelve a anunciarlo si el texto se repite", async () => {
    fichaDe();
    await screen.findByRole("heading", { name: "Coche 1" });
    const region = document.querySelector<HTMLElement>('main [aria-live="polite"]')!;
    expect(region).toHaveClass("sr-only");
    const subir = () => fireEvent.change(camara("p-cristales"), { target: { files: [new File(["x"], "cristales.jpg", { type: "image/jpeg" })] } });
    subir();
    await waitFor(() => expect(region.textContent).toBe("Foto de Cristales guardada"));
    subir();
    await waitFor(() => expect(region.textContent).toBe(`Foto de Cristales guardada${String.fromCharCode(160)}`));
  });

  it("una miniatura que no carga lo dice y deja reintentar, sin quitar «Repetir foto»", async () => {
    fichaDe({ limpieza_resultados: [{ limpieza_id: id(1), punto_id: "p-cristales", hecho: true, ruta_foto: `${id(1)}/a.jpg` }] });
    fireEvent.error(await screen.findByRole("img", { name: "Foto de Cristales" }));
    expect(await screen.findByText("No se ha podido cargar la foto.")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Foto de Cristales" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Repetir foto de Cristales" })).toBeInTheDocument();

    bd.pausarFirmas = true;
    const reintentar = screen.getByRole("button", { name: "Reintentar la foto de Cristales" });
    reintentar.focus();
    fireEvent.click(reintentar);
    // Hasta que llega el enlace nuevo no se monta la imagen, y el botón conserva el foco
    expect(await screen.findByText("Cargando…")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Foto de Cristales" })).not.toBeInTheDocument();
    expect(reintentar).toHaveFocus();
    await act(async () => bd.liberar.splice(0).forEach((f) => f()));
    expect(await screen.findByRole("button", { name: "Ampliar la foto de Cristales" })).toHaveFocus();
  });

  it("no pide las notas del coche: no viajan al móvil del empleado", async () => {
    fichaDe();
    await screen.findByRole("heading", { name: "Coche 1" });
    const deCoches = bd.columnas.filter((c) => c.includes("coches("));
    expect(deCoches.length).toBeGreaterThan(0);
    for (const c of deCoches) expect(c).not.toMatch(/notas|coches\(\*\)/);
  });

  it("los botones de foto y la miniatura llevan el punto en su nombre", async () => {
    fichaDe({ limpieza_resultados: [{ limpieza_id: id(1), punto_id: "p-cristales", hecho: true, ruta_foto: `${id(1)}/a.jpg` }] });
    await screen.findByRole("heading", { name: "Coche 1" });
    expect(screen.getByRole("button", { name: "Repetir foto de Cristales" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ampliar la foto de Cristales" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Foto de Cristales" })).toBeInTheDocument();
  });

  it("Storage niega la foto (403): se relee la limpieza y se dice el motivo real, sin quedarse en «Reintentar»", async () => {
    fichaDe();
    await screen.findByRole("heading", { name: "Coche 1" });
    // Mientras tanto se envió desde otro móvil: la política de subida ya no la deja
    bd.errorSubida = { status: 400, statusCode: "403", message: "new row violates row-level security policy" };
    bd.alFallarSubida = () => Object.assign(bd.limpiezas[0], { estado: "enviada", limpiado_por: "p-empleado", limpiado_en: new Date().toISOString() });
    fireEvent.change(camara("p-cristales"), { target: { files: [new File(["x"], "cristales.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByText("Esta limpieza ya no se puede enviar. La lista se ha actualizado.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reintentar/ })).not.toBeInTheDocument();
    expect(await screen.findByText(/Esperando revisión del jefe\.$/)).toBeInTheDocument();
  });

  it("un fallo pasajero deja «Reintentar» y también «Hacer foto»; tras 3 intentos ya no insiste", async () => {
    fichaDe();
    await screen.findByRole("heading", { name: "Coche 1" });
    bd.errorSubida = { status: 500, message: "Internal" };
    fireEvent.change(camara("p-cristales"), { target: { files: [new File(["x"], "cristales.jpg", { type: "image/jpeg" })] } });
    const reintentar = await screen.findByRole("button", { name: "Reintentar la foto de Cristales" });
    expect(screen.getByRole("button", { name: "Hacer foto de Cristales" })).toBeInTheDocument();
    fireEvent.click(reintentar);
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar la foto de Cristales" }));
    expect(await screen.findByText("Algo no ha funcionado. Vuelve a probar en un momento. Si vuelve a pasar, avisa al jefe.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar la foto de Cristales" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hacer foto de Cristales" })).toBeInTheDocument();
  });

  it("al cerrar sesión se olvidan los guardados en curso", async () => {
    bd.pausarResultados = true;
    fichaDe();
    await screen.findByRole("heading", { name: "Coche 1" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Asientos" }));
    expect(await screen.findByText("Guardando…")).toBeInTheDocument();
    act(() => bd.alCambiarSesion?.("SIGNED_OUT"));
    await waitFor(() => expect(screen.queryByText("Guardando…")).not.toBeInTheDocument());
  });

  it("una dirección que no existe lo dice y deja volver", async () => {
    bd.cochesActivos = 1;
    abrir("/limpieza/ficha/no-existe");
    expect(await screen.findByRole("heading", { name: "Esta limpieza no existe o no la puedes ver." })).toBeInTheDocument();
    for (const enlace of screen.getAllByRole("link", { name: "Volver a Esta semana" })) expect(enlace).toHaveAttribute("href", "/limpieza");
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
    await screen.findByText("Todo limpio esta semana");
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
    await screen.findByRole("heading", { name: "Coche 1" });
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

  it("el aviso con «Deshacer» sale arriba, bajo la cabecera, y su botón mide 44 px", async () => {
    const medir = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ bottom: 110, height: 110 } as DOMRect);
    try {
      abrir(`/limpieza/revisar/${id(1)}`);
      await screen.findByRole("heading", { level: 1, name: "Coche 1" });
      fireEvent.click(aprobar());
      expect(toast.success).toHaveBeenCalledWith(
        "Coche 1 aprobado",
        // 110 px de cabecera + 8 de aire - 32 que ya separa Sonner a 1024 px
        expect.objectContaining({ position: "top-center", style: { marginTop: 86 }, actionButtonStyle: expect.objectContaining({ height: 44 }) }),
      );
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
