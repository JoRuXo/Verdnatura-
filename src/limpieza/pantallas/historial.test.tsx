import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import type { Rol } from "@/auth/acceso";

// Historial de Limpieza y reasignar una rechazada (M5), con una base de datos
// simulada y datos inventados (Coche 1…, «Empleado de prueba», «Jefe de prueba»).

type Fila = Record<string, unknown>;
const bd = vi.hoisted(() => ({
  rol: "limpieza" as "admin" | "equipo" | "limpieza",
  yo: "p-empleado",
  tablas: {} as Record<string, Fila[]>,
  errorHistorial: null as unknown,
  errorReasignar: null as unknown,
  /** Filas que da la API como mucho en cada respuesta. */
  tope: 1000,
  lecturas: [] as string[],
  columnas: [] as string[],
  rpc: [] as { nombre: string; args: unknown }[],
}));

vi.mock("@/integrations/supabase/client", () => {
  type Filtro = (f: Fila) => boolean;
  type Consulta = { tabla: string; op: string; filtros: Filtro[]; orden: [string, boolean][]; desde: number; hasta: number; head: boolean; uno: boolean };

  const responder = (q: Consulta): unknown => {
    bd.lecturas.push(q.tabla);
    if (q.tabla === "limpiezas" && bd.errorHistorial && !q.uno && !q.head) return { data: null, error: bd.errorHistorial };
    let filas = (bd.tablas[q.tabla] ?? []).filter((f) => q.filtros.every((cumple) => cumple(f)));
    if (q.head) return { count: filas.length, data: null, error: null };
    for (const [campo, asc] of [...q.orden].reverse()) {
      filas = [...filas].sort((a, b) => String(a[campo]).localeCompare(String(b[campo])) * (asc ? 1 : -1));
    }
    const count = filas.length;
    filas = filas.slice(q.desde, Math.min(q.hasta + 1, q.desde + bd.tope));
    if (q.uno) return { data: structuredClone(filas[0] ?? null), error: null };
    return { data: structuredClone(filas), count, error: null };
  };

  const consulta = (tabla: string) => {
    const q: Consulta = { tabla, op: "select", filtros: [], orden: [], desde: 0, hasta: Infinity, head: false, uno: false };
    const b = {
      select: (c?: string, o?: { head?: boolean }) => (bd.columnas.push(`${tabla}: ${c}`), (q.head = !!o?.head), b),
      eq: (c: string, v: unknown) => (q.filtros.push((f) => !(c in f) || f[c] === v), b),
      neq: (c: string, v: unknown) => (q.filtros.push((f) => f[c] !== v), b),
      in: (c: string, v: unknown[]) => (q.filtros.push((f) => v.includes(f[c])), b),
      gte: (c: string, v: string) => (q.filtros.push((f) => String(f[c]) >= v), b),
      lt: (c: string, v: string) => (q.filtros.push((f) => String(f[c]) < v), b),
      or: () => b,
      order: (c: string, o?: { ascending?: boolean }) => (q.orden.push([c, o?.ascending !== false]), b),
      range: (desde: number, hasta: number) => ((q.desde = desde), (q.hasta = hasta), b),
      limit: (n: number) => ((q.hasta = n - 1), b),
      maybeSingle: () => ((q.uno = true), b),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(responder(q)).then(ok, ko),
    };
    return b;
  };

  // reasignar_limpieza(): solo lo que la pantalla necesita (las reglas de verdad están en la base de datos)
  const reasignar = (args: { p_limpieza: string; p_persona: string }) => {
    if (bd.errorReasignar) return { data: null, error: bd.errorReasignar };
    const fila = bd.tablas.limpiezas.find((l) => l.id === args.p_limpieza)!;
    const nombre = (id: unknown) => (bd.tablas.perfiles.find((p) => p.id === id)?.nombre as string) ?? "una cuenta que ya no existe";
    bd.tablas.limpieza_eventos.push({
      id: 900 + bd.tablas.limpieza_eventos.length,
      limpieza_id: fila.id,
      coche_nombre: "",
      semana: fila.semana,
      accion: "reasignada",
      autor: "Jefe de prueba",
      comentario: `Reasignada de ${nombre(fila.limpiado_por)} a ${nombre(args.p_persona)}`,
      fecha: new Date().toISOString(),
    });
    fila.limpiado_por = args.p_persona;
    return { data: null, error: null };
  };

  return {
    supabase: {
      from: consulta,
      rpc: async (nombre: string, args?: unknown) => {
        bd.rpc.push({ nombre, args });
        return nombre === "reasignar_limpieza" ? reasignar(args as { p_limpieza: string; p_persona: string }) : { data: 0, error: null };
      },
      auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
      storage: {
        from: () => ({
          createSignedUrls: async (rutas: string[]) => ({ data: rutas.map((r) => ({ path: r, signedUrl: `https://fotos.example.com/${r}` })), error: null }),
        }),
      },
    },
  };
});
vi.mock("@/auth/sesion", () => ({
  usePerfil: () => ({ id: bd.yo, nombre: "Persona de prueba", email: "prueba@example.com", rol: bd.rol as Rol, activo: true, propietario: false }),
}));
vi.mock("@/components/BarraSuperior", () => ({ BarraSuperior: () => <header>Barra</header> }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
// El Excel de verdad lo mira excel.test.ts; aquí, qué se le pide y qué se descarga
const excel = vi.hoisted(() => ({ crearExcelLimpieza: vi.fn(async (..._a: unknown[]) => new ArrayBuffer(8)), descargar: vi.fn() }));
vi.mock("../excel", () => ({ crearExcelLimpieza: excel.crearExcelLimpieza }));
vi.mock("@/exportar/miniaturas", () => ({ descargar: excel.descargar }));
vi.mock("@/exportar/marca", () => ({ cargarMarca: async () => ({ logo: "data:image/png;base64,AAAA" }) }));

import PaginaLimpieza from "../PaginaLimpieza";
import { mesActual, mesEnFrase, semanaActual, semanaDe } from "../modelo";
import type { InformeMes } from "../informe";
import { cambiarIdioma } from "@/lib/idioma";

beforeAll(() => {
  // Radix (Select, Dialog) necesita esto y jsdom no lo trae
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

// --- Datos inventados -------------------------------------------------------
const ESTA = semanaActual();
const semanaMenos = (semanas: number) => {
  const d = new Date(`${ESTA}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7 * semanas);
  return semanaDe(d.toISOString().slice(0, 10));
};
const MES = mesActual();
// Un martes de este mes que no es el de esta semana (si lo hay) y uno del mes anterior
const OTRA_DEL_MES = [1, 2, 3, 4].map(semanaMenos).find((s) => s.startsWith(MES)) ?? null;
const DEL_MES_ANTERIOR = [1, 2, 3, 4, 5, 6].map(semanaMenos).find((s) => !s.startsWith(MES))!;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Los filtros de la dirección solo aceptan uuid, como la base de datos. */
const idCoche = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const coche = (n: number, activo = true) => ({ id: idCoche(n), nombre: `Coche ${n}`, nombre_en: n === 2 ? "" : `Vehicle ${n}`, ilustracion: null, alias: "", orden: n, activo, created_at: "", updated_at: "" });
const limpieza = (n: number, o: Fila = {}): Fila => ({
  id: id(n),
  coche_id: idCoche(n),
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
let numEvento = 0;
const evento = (n: number, accion: string, fecha: string, o: Fila = {}): Fila => ({
  id: ++numEvento,
  limpieza_id: id(n),
  coche_nombre: `Coche ${n}`,
  semana: ESTA,
  accion,
  autor: accion === "enviada" ? "Empleado de prueba" : "Jefe de prueba",
  comentario: "",
  fecha,
  ...o,
});
const perfil = (pid: string, nombre: string, rol: string, activo = true) => ({ id: pid, nombre, rol, activo, email: `${pid}@example.com`, creado: "" });
const PERFILES = [
  perfil("p-jefe", "Jefe de prueba", "admin"),
  perfil("p-otro-jefe", "Otro jefe de prueba", "admin"),
  perfil("p-empleado", "Empleado de prueba", "limpieza"),
  perfil("p-antiguo", "Empleado antiguo", "limpieza", false),
  perfil("p-almacen", "Persona del almacén", "equipo"),
];
// En segundos y no en horas: de madrugada, hace 3 horas ya no es «hoy»
const hace = (segundos: number) => new Date(Date.now() - segundos * 1000).toISOString();

function Donde() {
  const l = useLocation();
  return <output data-testid="ruta">{l.pathname + l.search}</output>;
}
const ruta = () => screen.getByTestId("ruta").textContent;

const abrir = (inicio: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[inicio]}>
        <Routes>
          <Route path="/limpieza/*" element={<PaginaLimpieza />} />
        </Routes>
        <Donde />
      </MemoryRouter>
    </QueryClientProvider>,
  );

/** Elige una opción de un `Select` de Radix. */
const elegir = async (etiqueta: string, texto: string) => {
  fireEvent.keyDown(screen.getByRole("combobox", { name: etiqueta }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: texto }));
};

/** La fila de un coche en el historial (el `li` que tiene su nombre en negrita). */
const fila = (cocheNombre: string) =>
  screen.getAllByRole("listitem").find((li) => li.querySelector("p.font-medium span")?.textContent === cocheNombre)!;

beforeEach(() => {
  numEvento = 0;
  Object.assign(bd, {
    rol: "limpieza",
    yo: "p-empleado",
    tablas: {
      coches: [coche(1), coche(2), coche(3), coche(6, false)],
      limpiezas: [
        limpieza(1, { estado: "aprobada", limpiado_por: "p-empleado", limpiado_en: hace(3), revisado_por: "p-jefe", revisado_en: hace(2) }),
        limpieza(2, {
          estado: "rechazada",
          limpiado_por: "p-empleado",
          limpiado_en: hace(3),
          revisado_por: "p-jefe",
          revisado_en: hace(2),
          comentario: "Los cristales siguen sucios",
        }),
        limpieza(3, { estado: "enviada", limpiado_por: "p-empleado", limpiado_en: hace(1) }),
        limpieza(6, { coches: coche(6, false) }),
        limpieza(7, { coche_id: idCoche(1), coches: coche(1), semana: DEL_MES_ANTERIOR, estado: "aprobada", limpiado_por: "p-empleado", revisado_por: "p-jefe" }),
      ],
      limpieza_eventos: [
        evento(1, "enviada", hace(3)),
        evento(1, "aprobada", hace(2)),
        evento(2, "enviada", hace(3)),
        evento(2, "rechazada", hace(2), { comentario: "Los cristales siguen sucios" }),
        evento(3, "enviada", hace(1)),
        evento(7, "enviada", `${DEL_MES_ANTERIOR}T09:00:00Z`, { semana: DEL_MES_ANTERIOR }),
        evento(7, "aprobada", `${DEL_MES_ANTERIOR}T11:00:00Z`, { semana: DEL_MES_ANTERIOR }),
      ],
      limpieza_puntos: [{ id: "p-asientos", coche_id: null, nombre: "Asientos", pide_foto: false, orden: 1, activo: true, created_at: "", updated_at: "" }],
      perfiles: structuredClone(PERFILES),
    },
    errorHistorial: null,
    errorReasignar: null,
    tope: 1000,
    lecturas: [],
    columnas: [],
    rpc: [],
  });
  toast.success.mockClear();
  toast.error.mockClear();
  excel.crearExcelLimpieza.mockClear();
  excel.descargar.mockClear();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
  act(() => cambiarIdioma("es"));
});
// En cualquier prueba de este archivo: ni el historial ni el informe piden las notas de los coches
afterEach(() => {
  expect(bd.lecturas).not.toContain("coches_notas");
  expect(bd.columnas.filter((c) => c.includes("notas"))).toEqual([]);
});

// ---------------------------------------------------------------------------
describe("historial de Limpieza", () => {
  it("el empleado lo ve: por martes, con estado, quién limpió y revisó (de los eventos) y el comentario", async () => {
    abrir("/limpieza/historial");
    expect(await screen.findByRole("heading", { level: 1, name: "Historial de Limpieza" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 2, name: /^Martes / })).toBeInTheDocument();
    // La subnavegación marca Historial
    expect(screen.getByRole("link", { name: "Historial" })).toHaveAttribute("aria-current", "page");

    const aprobada = fila("Coche 1");
    expect(within(aprobada).getByText("Aprobada")).toBeInTheDocument();
    expect(aprobada).toHaveTextContent(/Limpió: Empleado de prueba · hoy, \d\d:\d\d/);
    expect(aprobada).toHaveTextContent(/Revisó: Jefe de prueba · hoy, \d\d:\d\d/);

    const rechazada = fila("Coche 2");
    expect(within(rechazada).getByText("Rechazada")).toBeInTheDocument();
    expect(rechazada).toHaveTextContent("«Los cristales siguen sucios»");

    expect(fila("Coche 3")).toHaveTextContent("Sin revisar");
    // Un coche dado de baja sigue en el historial (pendiente; desde el miércoles, «Retrasada»)
    expect(within(fila("Coche 6")).getByText(/^(Pendiente|Retrasada)$/)).toBeInTheDocument();
    // El empleado no lee perfiles: los nombres salen de limpieza_eventos.autor
    expect(bd.lecturas).not.toContain("perfiles");
    // Por defecto, solo el mes en curso
    expect(screen.getByRole("combobox", { name: "Mes" })).toHaveTextContent(/\d{4}$/);
    expect(screen.getAllByRole("link", { name: /^Ver la limpieza de Coche 1/ })).toHaveLength(1);
    // A todas las revisó otra persona
    expect(screen.queryByText("La limpió y la revisó la misma persona")).not.toBeInTheDocument();
  });

  it.each(["admin", "limpieza"] as const)("si la limpió y la revisó la misma persona, lo dice sin quitar nombres ni fechas (%s, en los dos idiomas)", async (rol) => {
    bd.rol = rol;
    bd.yo = rol === "admin" ? "p-jefe" : "p-empleado";
    const creador = { autor: "Creador de prueba" };
    bd.tablas.limpiezas = [
      limpieza(1, { estado: "aprobada", limpiado_por: "p-creador", limpiado_en: hace(3), revisado_por: "p-creador", revisado_en: hace(2) }),
      limpieza(2, { estado: "rechazada", limpiado_por: "p-creador", limpiado_en: hace(3), revisado_por: "p-creador", revisado_en: hace(2), comentario: "Repasar" }),
      // Rechazada por la misma persona y vuelta a enviar: la base de datos le quita el revisor
      limpieza(3, { estado: "enviada", limpiado_por: "p-creador", limpiado_en: hace(1) }),
      // Mismo nombre, pero otra persona: no lo dice
      limpieza(6, { coches: coche(6, false), estado: "aprobada", limpiado_por: "p-tocayo", limpiado_en: hace(3), revisado_por: "p-creador", revisado_en: hace(2) }),
    ];
    bd.tablas.limpieza_eventos = [
      ...[1, 6].flatMap((n) => [evento(n, "enviada", hace(3), creador), evento(n, "aprobada", hace(2), creador)]),
      evento(2, "enviada", hace(3), creador),
      evento(2, "rechazada", hace(2), { ...creador, comentario: "Repasar" }),
      evento(3, "enviada", hace(3), creador),
      evento(3, "rechazada", hace(2), { ...creador, comentario: "Repasar" }),
      evento(3, "enviada", hace(1), creador),
    ];
    abrir("/limpieza/historial");
    await screen.findByRole("link", { name: /^Ver la limpieza de Coche 1/ });
    const texto = "La limpió y la revisó la misma persona";
    for (const suya of ["Coche 1", "Coche 2"]) {
      expect(within(fila(suya)).getByText(texto)).toBeVisible();
      expect(fila(suya)).toHaveTextContent(/Limpió: Creador de prueba · hoy, \d\d:\d\d/);
      expect(fila(suya)).toHaveTextContent(/Revisó: Creador de prueba · hoy, \d\d:\d\d/);
    }
    for (const otra of ["Coche 3", "Coche 6"]) expect(fila(otra)).not.toHaveTextContent(texto);
    expect(fila("Coche 3")).toHaveTextContent("Sin revisar");

    act(() => cambiarIdioma("en"));
    expect(screen.getAllByText("Cleaned and reviewed by the same person")).toHaveLength(2);
    expect(screen.queryByText(texto)).not.toBeInTheDocument();
  });

  it("en inglés: textos, meses y estados; el coche sin nombre en inglés sale con el español", async () => {
    cambiarIdioma("en");
    abrir("/limpieza/historial");
    expect(await screen.findByRole("heading", { level: 1, name: "Cleaning history" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 2, name: /^Tuesday / })).toBeInTheDocument();
    expect(within(fila("Vehicle 1")).getByText("Approved")).toBeInTheDocument();
    expect(fila("Vehicle 1")).toHaveTextContent(/Cleaned by: Empleado de prueba · today, \d\d:\d\d/);
    expect(within(fila("Coche 2")).getByText("Sent back")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^See the cleaning of Vehicle 1, Tuesday/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("link", { name: "History" })).toHaveAttribute("aria-current", "page");
    expect(document.documentElement.lang).toBe("en");
  });

  it("«Ver eventos» despliega cada evento con su distintivo; la reasignación, con «Reasignada»", async () => {
    bd.tablas.limpiezas[1].limpiado_por = "p-nuevo";
    bd.tablas.limpieza_eventos.push(evento(2, "reasignada", hace(1), { comentario: "Reasignada de Empleado antiguo a Empleado nuevo" }));
    abrir("/limpieza/historial");
    const rechazada = await waitFor(() => fila("Coche 2"));
    // La fila ya lleva «Reasignada» junto a su estado
    expect(within(rechazada).getByText("Reasignada")).toBeInTheDocument();

    const boton = within(rechazada).getByRole("button", { name: "Ver eventos de Coche 2" });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(boton);
    expect(boton).toHaveAttribute("aria-expanded", "true");
    expect(boton).toHaveAccessibleName("Ocultar eventos de Coche 2");

    const eventos = within(within(rechazada).getByRole("list")).getAllByRole("listitem");
    expect(eventos.map((e) => e.querySelector("span")?.textContent)).toEqual(["Enviada", "Rechazada", "Reasignada"]);
    expect(eventos[1]).toHaveTextContent("Jefe de prueba");
    expect(eventos[1]).toHaveTextContent("«Los cristales siguen sucios»");
    expect(eventos[2]).toHaveTextContent("Reasignada de Empleado antiguo a Empleado nuevo");
  });

  it("no pide las notas de los coches: son solo del jefe, en Gestión", async () => {
    bd.columnas = [];
    abrir("/limpieza/historial");
    await waitFor(() => fila("Coche 2"));
    const deCoches = bd.columnas.filter((c) => c.startsWith("coches:") || c.includes("coches("));
    expect(deCoches.length).toBeGreaterThan(0);
    for (const c of deCoches) expect(c).not.toMatch(/notas|coches\(\*\)|^coches: \*/);
  });

  it("filtra por coche, por estado y por mes, y guarda los filtros en la dirección", async () => {
    abrir("/limpieza/historial");
    await waitFor(() => fila("Coche 2"));

    await elegir("Coche", "Coche 2");
    await waitFor(() => expect(ruta()).toBe(`/limpieza/historial?coche=${idCoche(2)}`));
    await waitFor(() => expect(screen.queryByRole("link", { name: /^Ver la limpieza de Coche 1/ })).not.toBeInTheDocument());
    expect(fila("Coche 2")).toBeTruthy();
    // El coche dado de baja sale en el filtro con su marca
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Coche" }), { key: "Enter" });
    expect(await screen.findByRole("option", { name: "Coche 6 (de baja)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "Todos los coches" }));
    await waitFor(() => expect(ruta()).toBe("/limpieza/historial"));

    const chip = screen.getByRole("button", { name: "Aprobadas" });
    fireEvent.click(chip);
    await waitFor(() => expect(ruta()).toBe("/limpieza/historial?estado=aprobada"));
    expect(chip).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(screen.queryByRole("link", { name: /^Ver la limpieza de Coche 2/ })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: /^Ver la limpieza de Coche 1/ })).toBeInTheDocument();
    // Se anuncia cuántas hay, sin mover el foco
    await waitFor(() => expect(screen.getByText(/^1 limpieza/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));

    // El mes anterior trae su limpieza (y no las de este mes)
    const [anio, mes] = DEL_MES_ANTERIOR.split("-").map(Number);
    const nombre = `${["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"][mes - 1]} ${anio}`;
    await elegir("Mes", nombre);
    await waitFor(() => expect(ruta()).toBe(`/limpieza/historial?mes=${DEL_MES_ANTERIOR.slice(0, 7)}`));
    await waitFor(() => expect(screen.queryByRole("link", { name: /^Ver la limpieza de Coche 2/ })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: /^Ver la limpieza de Coche 1/ })).toBeInTheDocument();
  });

  it("sin limpiezas: estado vacío; con filtros que no coinciden, «Quitar filtros»", async () => {
    bd.tablas.limpiezas = [];
    bd.tablas.limpieza_eventos = [];
    const { unmount } = abrir("/limpieza/historial");
    expect(await screen.findByText("Todavía no hay limpiezas en el historial.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar filtros" })).not.toBeInTheDocument();
    unmount();

    bd.tablas.limpiezas = [limpieza(1, { estado: "aprobada" })];
    abrir("/limpieza/historial?estado=rechazada");
    expect(await screen.findByText("No hay limpiezas que coincidan con los filtros.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    await waitFor(() => expect(ruta()).toBe("/limpieza/historial"));
    expect(await screen.findByRole("link", { name: /^Ver la limpieza de Coche 1/ })).toBeInTheDocument();
  });

  it("si no carga, lo dice y deja volver a probar", async () => {
    bd.errorHistorial = { code: "XX000", message: "fallo" };
    abrir("/limpieza/historial");
    expect(await screen.findByRole("alert")).toHaveTextContent("No se ha podido cargar el historial. Vuelve a probar.");
    bd.errorHistorial = null;
    fireEvent.click(screen.getByRole("button", { name: "Volver a probar" }));
    expect(await screen.findByRole("link", { name: /^Ver la limpieza de Coche 1/ })).toBeInTheDocument();
  });

  it("«Ver más» trae la página siguiente sin perder el foco", async () => {
    bd.tablas.limpiezas = Array.from({ length: 32 }, (_, i) => limpieza(100 + i, { coches: { ...coche(100 + i), orden: i } }));
    bd.tablas.limpieza_eventos = [];
    abrir("/limpieza/historial");
    const verMas = await screen.findByRole("button", { name: "Ver más" });
    expect(screen.getAllByRole("link", { name: /^Ver la limpieza/ })).toHaveLength(30);
    verMas.focus();
    fireEvent.click(verMas);
    await waitFor(() => expect(screen.getAllByRole("link", { name: /^Ver la limpieza/ })).toHaveLength(32));
    expect(screen.queryByRole("button", { name: "Ver más" })).not.toBeInTheDocument();
  });

  it("«Ver la limpieza» abre la ficha en solo lectura; «‹ Historial» vuelve con los filtros y el foco en esa fila", async () => {
    abrir("/limpieza/historial?estado=aprobada");
    const enlace = await screen.findByRole("link", { name: /^Ver la limpieza de Coche 1/ });
    fireEvent.click(enlace);
    expect(await screen.findByRole("heading", { level: 1, name: "Coche 1" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Asientos" })).toBeDisabled();

    fireEvent.click(screen.getByRole("link", { name: "Volver a Historial" }));
    await waitFor(() => expect(ruta()).toBe("/limpieza/historial?estado=aprobada"));
    await waitFor(() => expect(screen.getByRole("link", { name: /^Ver la limpieza de Coche 1/ })).toHaveFocus());
  });

  it("las limpiezas de otros martes del mes salen en su propio grupo", async () => {
    if (!OTRA_DEL_MES) return; // primera semana del mes: no hay otro martes antes en este mes
    bd.tablas.limpiezas.push(limpieza(8, { coche_id: "c-2", coches: coche(2), semana: OTRA_DEL_MES, estado: "aprobada" }));
    abrir("/limpieza/historial");
    await waitFor(() => expect(screen.getAllByRole("heading", { level: 2, name: /^Martes / })).toHaveLength(2));
    // El más reciente primero
    const [primero, segundo] = screen.getAllByRole("heading", { level: 2, name: /^Martes / }).map((h) => h.closest("section")!);
    expect(within(primero).getByRole("link", { name: /^Ver la limpieza de Coche 2/ })).toHaveAccessibleName(/Coche 2, martes/);
    expect(within(segundo).getByRole("link", { name: /^Ver la limpieza de Coche 2/ })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
describe("reasignar una rechazada (M5)", () => {
  /** Coche 2 rechazada por otro jefe; la hizo el empleado antiguo, que ya no tiene acceso. */
  const abrirFicha = () => {
    bd.rol = "admin";
    bd.yo = "p-jefe";
    Object.assign(bd.tablas.limpiezas[1], { limpiado_por: "p-antiguo", revisado_por: "p-otro-jefe" });
    abrir(`/limpieza/ficha/${id(2)}`);
  };

  it("el jefe ve el aviso, elige a otra persona y se reasigna; luego el foco va al título", async () => {
    abrirFicha();
    const aviso = await screen.findByText("Quien hizo esta limpieza ya no tiene acceso a Limpieza. Reasígnala para que otra persona la corrija y la vuelva a enviar.");
    expect(aviso).toBeInTheDocument();
    // Sustituye a la banda de «otra persona»
    expect(screen.queryByText("La limpió otra persona. No puedes cambiarla desde aquí.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reasignar la limpieza de Coche 2" }));
    const dialogo = await screen.findByRole("dialog", { name: "Reasignar la limpieza de Coche 2" });
    expect(dialogo).toHaveTextContent("Las fotos de los puntos revisados hace más de 90 días pueden haberse borrado. Si falta alguna, habrá que repetirla.");
    const enviar = within(dialogo).getByRole("button", { name: "Reasignar" });
    expect(enviar).toBeDisabled();
    // El foco empieza en el selector, no en un botón desactivado
    expect(screen.getByRole("combobox", { name: "Reasignar a" })).toHaveFocus();

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Reasignar a" }), { key: "Enter" });
    const opciones = (await screen.findAllByRole("option")).map((o) => o.textContent);
    // Sin quien la rechazó, sin la persona de baja y sin el rol equipo; quien mira, con «(tú)»
    expect(opciones).toEqual(["Empleado de prueba (Limpieza)", "Jefe de prueba (tú)"]);
    fireEvent.click(screen.getByRole("option", { name: "Empleado de prueba (Limpieza)" }));

    expect(enviar).toBeEnabled();
    fireEvent.click(enviar);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Coche 2 reasignado a Empleado de prueba", expect.anything()));
    expect(bd.rpc).toContainEqual({ nombre: "reasignar_limpieza", args: { p_limpieza: id(2), p_persona: "p-empleado" } });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Coche 2" })).toHaveFocus());
    // Ya es de alguien con acceso: el aviso se va y queda la banda de solo lectura
    expect(await screen.findByText("La limpió otra persona. No puedes cambiarla desde aquí.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Reasignar/ })).not.toBeInTheDocument();
  });

  it("Escape cierra el diálogo y devuelve el foco a «Reasignar»", async () => {
    abrirFicha();
    const boton = await screen.findByRole("button", { name: "Reasignar la limpieza de Coche 2" });
    boton.focus();
    fireEvent.click(boton);
    const dialogo = await screen.findByRole("dialog");
    fireEvent.keyDown(dialogo, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(boton).toHaveFocus());
  });

  it("si la base de datos lo rechaza por la persona, se queda abierto con el motivo traducido", async () => {
    bd.errorReasignar = { code: "P0001", hint: "es_revisor", message: "texto de la base de datos" };
    abrirFicha();
    fireEvent.click(await screen.findByRole("button", { name: "Reasignar la limpieza de Coche 2" }));
    await elegir("Reasignar a", "Jefe de prueba (tú)");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reasignar" }));
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent(
      "No se ha reasignado. Quien rechazó esta limpieza no puede quedársela. Elige a otra persona.",
    );
    expect(screen.queryByText("texto de la base de datos")).not.toBeInTheDocument();
  });

  it("si la limpieza ya no es la que se veía (ya no rechazada), se cierra, avisa y se relee", async () => {
    bd.errorReasignar = { code: "P0001", hint: "no_rechazada", message: "texto de la base de datos" };
    abrirFicha();
    fireEvent.click(await screen.findByRole("button", { name: "Reasignar la limpieza de Coche 2" }));
    await elegir("Reasignar a", "Empleado de prueba (Limpieza)");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reasignar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha reasignado. Solo se puede reasignar una limpieza rechazada. La lista se ha actualizado.", expect.anything()));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("sin nadie a quien dársela, lo explica y no hay botón para reasignar", async () => {
    // Solo queda el jefe que la rechazó, que no puede quedársela
    bd.tablas.perfiles = [perfil("p-otro-jefe", "Otro jefe de prueba", "admin"), perfil("p-antiguo", "Empleado antiguo", "limpieza", false)];
    bd.rol = "admin";
    bd.yo = "p-otro-jefe";
    Object.assign(bd.tablas.limpiezas[1], { limpiado_por: "p-antiguo", revisado_por: "p-otro-jefe" });
    abrir(`/limpieza/ficha/${id(2)}`);
    fireEvent.click(await screen.findByRole("button", { name: "Reasignar la limpieza de Coche 2" }));
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo).toHaveTextContent("No hay nadie a quien reasignarla.");
    expect(within(dialogo).queryByRole("button", { name: "Reasignar" })).not.toBeInTheDocument();
  });

  it("si quien la hizo sigue con acceso, no hay aviso: solo la banda de solo lectura", async () => {
    bd.rol = "admin";
    bd.yo = "p-jefe";
    abrir(`/limpieza/ficha/${id(2)}`);
    expect(await screen.findByText("La limpió otra persona. No puedes cambiarla desde aquí.")).toBeInTheDocument();
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /^Reasignar/ })).not.toBeInTheDocument();
  });

  it("el empleado no ve «Reasignar» ni pregunta por las personas", async () => {
    Object.assign(bd.tablas.limpiezas[1], { limpiado_por: "p-antiguo" });
    abrir(`/limpieza/ficha/${id(2)}`);
    expect(await screen.findByText("La limpió otra persona. No puedes cambiarla desde aquí.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Reasignar/ })).not.toBeInTheDocument();
    expect(bd.lecturas).not.toContain("perfiles");
  });
});

// ---------------------------------------------------------------------------
describe("informe mensual en Excel (DISENO §13)", () => {
  const descargar = () => screen.getByRole("button", { name: "Descargar Excel" });
  const informe = () => excel.crearExcelLimpieza.mock.calls[0][0] as InformeMes;

  beforeEach(() => {
    bd.rol = "admin";
    bd.yo = "p-jefe";
  });

  it("el empleado no lo ve", async () => {
    bd.rol = "limpieza";
    bd.yo = "p-empleado";
    abrir("/limpieza/historial");
    await waitFor(() => fila("Coche 2"));
    expect(screen.queryByRole("button", { name: "Descargar Excel" })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Informe de/)).not.toBeInTheDocument();
  });

  it("sin elegir mes, dice que es el mes en curso y descarga ese", async () => {
    abrir("/limpieza/historial");
    expect(await screen.findByRole("heading", { level: 2, name: `Informe de ${mesEnFrase(MES)}` })).toBeInTheDocument();
    fireEvent.click(descargar());
    // Mientras, lo dice, no se puede pulsar otra vez y no pierde el foco (no es `disabled`)
    const preparando = screen.getByRole("button", { name: "Preparando…" });
    expect(preparando).toHaveAttribute("aria-disabled", "true");
    expect(preparando).not.toBeDisabled();
    fireEvent.click(preparando);
    expect(screen.getByText(`Preparando el informe de ${mesEnFrase(MES)}…`).closest('[role="status"]')).not.toBeNull();

    await waitFor(() => expect(excel.descargar).toHaveBeenCalledWith(expect.any(Blob), `Limpieza Verdnatura ${MES}.xlsx`));
    expect(excel.crearExcelLimpieza).toHaveBeenCalledTimes(1);
    expect(informe()).toMatchObject({ mes: MES, autor: "Persona de prueba", total: { tocaban: 4, aprobadas: 1, enviadas: 1, pendientes: 1, rechazadas: 1 } });
    await waitFor(() => expect(descargar()).toBeEnabled());
    expect(toast.success).toHaveBeenCalledWith("Informe descargado", expect.objectContaining({ description: `Limpieza Verdnatura ${MES}.xlsx` }));
    // Sin las notas del coche
    for (const c of bd.columnas) expect(c).not.toMatch(/notas|coches\(\*\)/);
  });

  it("trae todo el mes: ni la página del historial, ni los filtros de coche y estado, ni el tope de la API lo recortan", async () => {
    bd.tope = 20;
    for (let n = 100; n < 150; n++) {
      bd.tablas.limpiezas.push(limpieza(n, { estado: "aprobada", limpiado_por: "p-empleado", revisado_por: "p-jefe" }));
      bd.tablas.limpieza_eventos.push(evento(n, "enviada", hace(3)), evento(n, "aprobada", hace(2)));
    }
    abrir(`/limpieza/historial?coche=${idCoche(2)}&estado=rechazada`);
    await waitFor(() => fila("Coche 2"));
    fireEvent.click(descargar());
    await waitFor(() => expect(excel.descargar).toHaveBeenCalled());
    expect(informe().total.tocaban).toBe(54);
    expect(informe().detalle.filter((f) => f.reviso?.autor === "Jefe de prueba")).toHaveLength(52);
  });

  it("con otro mes elegido, descarga ese", async () => {
    const mes = DEL_MES_ANTERIOR.slice(0, 7);
    abrir(`/limpieza/historial?mes=${mes}`);
    expect(await screen.findByRole("heading", { level: 2, name: `Informe de ${mesEnFrase(mes)}` })).toBeInTheDocument();
    fireEvent.click(descargar());
    await waitFor(() => expect(excel.descargar).toHaveBeenCalledWith(expect.any(Blob), `Limpieza Verdnatura ${mes}.xlsx`));
    expect(informe().total.tocaban).toBe(1);
  });

  it("un mes sin limpiezas lo dice y no descarga nada; al elegir otro mes, el aviso se va", async () => {
    abrir("/limpieza/historial?mes=2020-02");
    fireEvent.click(await screen.findByRole("button", { name: "Descargar Excel" }));
    expect(await screen.findByText("No hay limpiezas en febrero de 2020. No se ha descargado nada.")).toBeInTheDocument();
    expect(excel.descargar).not.toHaveBeenCalled();
    expect(excel.crearExcelLimpieza).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    await waitFor(() => expect(screen.queryByText(/No se ha descargado nada/)).not.toBeInTheDocument());
  });

  it("si falla, lo dice y se puede volver a probar", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    abrir("/limpieza/historial");
    await waitFor(() => fila("Coche 2"));
    bd.errorHistorial = { message: "fallo interno" };
    fireEvent.click(descargar());
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(`No se ha podido preparar el informe de ${mesEnFrase(MES)}. Vuelve a probar.`);
    expect(alerta).not.toHaveTextContent("fallo interno");
    expect(excel.descargar).not.toHaveBeenCalled();

    bd.errorHistorial = null;
    fireEvent.click(descargar());
    await waitFor(() => expect(excel.descargar).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    aviso.mockRestore();
  });

  it("sin conexión no se puede pulsar y explica por qué", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    abrir("/limpieza/historial");
    const boton = await screen.findByRole("button", { name: "Descargar Excel" });
    expect(boton).toBeDisabled();
    expect(boton).toHaveAccessibleDescription("Sin conexión. Podrás descargarlo cuando vuelva la red.");
  });
});
