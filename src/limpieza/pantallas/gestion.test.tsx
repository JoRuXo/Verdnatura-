import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import type { Rol } from "@/auth/acceso";

// Gestión de coches y puntos con una base de datos simulada y datos inventados
// (Coche 1…, «Cristales», «Persona de prueba», @example.com).

type Fila = Record<string, unknown>;
const bd = vi.hoisted(() => ({
  rol: "admin" as "admin" | "equipo" | "limpieza",
  tablas: { coches: [] as Fila[], limpieza_puntos: [] as Fila[], limpiezas: [] as Fila[] } as Record<string, Fila[]>,
  errorLectura: null as unknown,
  /** Falla solo la lectura de coches_notas. */
  errorNotas: null as unknown,
  errorEscritura: null as unknown,
  /** Las escrituras se quedan esperando hasta `liberar`, y hasta entonces no han cambiado nada. */
  pausar: false,
  liberar: [] as (() => void)[],
  escrituras: [] as { tabla: string; op: string; datos: unknown; filtros: string[] }[],
  rpc: [] as string[],
  lecturas: [] as string[],
}));

vi.mock("@/integrations/supabase/client", () => {
  type Consulta = { tabla: string; op: string; datos: Fila | undefined; filtros: [string, string, unknown][] };

  const cumple = (f: Fila, filtros: Consulta["filtros"]) =>
    filtros.every(([tipo, c, v]) => (tipo === "eq" ? f[c] === v : (v as unknown[]).includes(f[c])));

  /** Escribe ya o, con `pausar`, al liberar: mientras tanto una relectura trae lo de antes. */
  const escribir = (hacer: () => unknown): unknown => (bd.pausar ? new Promise((r) => bd.liberar.push(() => r(hacer()))) : hacer());
  const sinPermiso = { data: null, error: { code: "P0001", hint: "sin_permiso", message: "No existe o no lo puedes cambiar" } };

  const responder = (q: Consulta): unknown => {
    const tabla = bd.tablas[q.tabla] ?? [];
    if (q.op === "select") {
      bd.lecturas.push(q.tabla);
      if (bd.errorLectura) return { data: null, error: bd.errorLectura };
      if (bd.errorNotas && q.tabla === "coches_notas") return { data: null, error: bd.errorNotas };
      return { data: structuredClone(tabla.filter((f) => cumple(f, q.filtros))), error: null };
    }
    bd.escrituras.push({ tabla: q.tabla, op: q.op, datos: q.datos, filtros: q.filtros.map(([, c, v]) => `${c}=${String(v)}`) });
    if (bd.errorEscritura) return { data: null, error: bd.errorEscritura };
    if (q.op === "insert") {
      const fila = { id: `nuevo-${tabla.length + 1}`, alias: "", coche_id: null, pide_foto: false, activo: true, created_at: "", updated_at: "", ...q.datos };
      tabla.push(fila);
      return { data: [structuredClone(fila)], error: null };
    }
    return escribir(() => {
      const cambiadas = tabla.filter((f) => cumple(f, q.filtros));
      cambiadas.forEach((f) => Object.assign(f, q.datos));
      return { data: structuredClone(cambiadas), error: null };
    });
  };

  const consulta = (tabla: string) => {
    const q: Consulta = { tabla, op: "select", datos: undefined, filtros: [] };
    const b = {
      select: () => b,
      eq: (c: string, v: unknown) => (q.filtros.push(["eq", c, v]), b),
      in: (c: string, v: unknown[]) => (q.filtros.push(["in", c, v]), b),
      insert: (d: Fila) => ((q.op = "insert"), (q.datos = d), b),
      // Viaja en JSON: lo que va undefined no llega
      update: (d: Fila) => ((q.op = "update"), (q.datos = JSON.parse(JSON.stringify(d)) as Fila), b),
      delete: () => ((q.op = "delete"), b),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(responder(q)).then(ok, ko),
    };
    return b;
  };

  const ponerNotas = (cocheId: unknown, notas: unknown) => {
    const fila = bd.tablas.coches_notas.find((n) => n.coche_id === cocheId);
    if (fila) fila.notas = notas;
    else bd.tablas.coches_notas.push({ coche_id: cocheId, notas });
  };

  const funciones: Record<string, (args: Fila) => unknown> = {
    // Migración 20261218000000. La app solo la usa para el alta: con p_id, aquí falla
    guardar_coche: (args) => {
      if (args.p_id !== null) return sinPermiso;
      const { coches } = bd.tablas;
      const id = `nuevo-${coches.length + 1}`;
      coches.push({ id, nombre: args.p_nombre, nombre_en: args.p_nombre_en, ilustracion: args.p_ilustracion, alias: args.p_alias, orden: args.p_orden ?? 0, activo: true, created_at: "", updated_at: "" });
      if (args.p_notas !== null) ponerNotas(id, args.p_notas);
      return { data: id, error: null };
    },
    // Migración 20261220000000: solo los campos presentes
    editar_coche: ({ p_id, p_cambios }) => {
      const fila = bd.tablas.coches.find((c) => c.id === p_id);
      if (!fila) return sinPermiso;
      const { notas, ...resto } = p_cambios as Fila;
      Object.assign(fila, resto);
      if (notas !== undefined) ponerNotas(p_id, notas);
      return { data: null, error: null };
    },
    // Migración 20261220000000: reparte los valores que ya tenían esas filas, sin repetidos. Todo o nada
    guardar_orden: ({ p_tabla, p_ids }) => {
      const filas = (p_ids as string[]).map((id) => bd.tablas[p_tabla as string].find((f) => f.id === id));
      if (filas.some((f) => !f)) return sinPermiso;
      let anterior = -Infinity;
      const valores = filas.map((f) => f!.orden as number).sort((a, b) => a - b).map((v) => (anterior = Math.max(v, anterior + 1)));
      filas.forEach((f, i) => (f!.orden = valores[i]));
      return { data: null, error: null };
    },
  };
  // Se apuntan también en `escrituras`: «no ha escrito nada» las incluye
  const llamar = (nombre: string, enviado: Fila): unknown => {
    const args = JSON.parse(JSON.stringify(enviado)) as Fila;
    bd.escrituras.push({ tabla: nombre, op: "rpc", datos: args, filtros: [] });
    if (bd.errorEscritura) return { data: null, error: bd.errorEscritura };
    return escribir(() => funciones[nombre](args));
  };

  return {
    supabase: {
      from: consulta,
      rpc: async (nombre: string, args?: Record<string, unknown>) => {
        bd.rpc.push(nombre);
        return nombre in funciones ? llamar(nombre, args ?? {}) : { data: 1, error: null };
      },
      auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
    },
  };
});
vi.mock("@/auth/sesion", () => ({
  usePerfil: () => ({ id: "p-jefe", nombre: "Persona de prueba", email: "prueba@example.com", rol: bd.rol as Rol, activo: true, propietario: false }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import Gestion from "./Gestion";
import { cambiosDeOrden, conCambios, conNuevo, mover, siguienteOrden } from "../useGestion";
import { semanaActual } from "../modelo";

beforeAll(() => {
  // Radix (menús, Select, Switch) necesita esto y jsdom no lo trae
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
const coche = (n: number, o: Fila = {}): Fila => ({
  id: `c-${n}`,
  nombre: `Coche ${n}`,
  nombre_en: "",
  ilustracion: null,
  alias: "",
  orden: n,
  activo: true,
  created_at: "",
  updated_at: "",
  ...o,
});
const punto = (id: string, nombre: string, orden: number, o: Fila = {}): Fila => ({
  id,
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

function Donde() {
  const l = useLocation();
  return <output data-testid="ruta">{l.pathname + l.search}</output>;
}

let cliente: QueryClient;
const abrir = (ruta = "/limpieza/gestion") => {
  cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/limpieza/gestion/*" element={<Gestion />} />
          <Route path="/limpieza" element={<p>Esta semana</p>} />
        </Routes>
        <Donde />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

/** Lo que hace el tiempo real cuando otro administrador cambia algo: releer Limpieza. */
const avisoTiempoReal = () => act(() => cliente.invalidateQueries({ queryKey: ["limpieza"] }));
const fila = (tabla: string, id: string) => bd.tablas[tabla].find((f) => f.id === id)!;
const liberar = () => act(async () => bd.liberar.splice(0).forEach((f) => f()));

const filas = (nombreLista?: string) => {
  const listas = screen.getAllByRole("list");
  const lista = nombreLista ? listas.find((l) => l.closest("section")?.querySelector("h2")?.textContent === nombreLista)! : listas[0];
  return within(lista)
    .getAllByRole("listitem")
    .map((li) => li.querySelector("p")?.textContent);
};

/** Abre el menú «...» de una fila y elige una opción. */
const opcion = async (nombre: string, texto: string) => {
  const boton = screen.getByRole("button", { name: `Opciones de ${nombre}` });
  boton.focus();
  fireEvent.keyDown(boton, { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: texto }));
  return boton;
};

/** Elige una opción de un `Select` de Radix. */
const elegir = async (etiqueta: string, texto: string) => {
  fireEvent.keyDown(screen.getByRole("combobox", { name: etiqueta }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: texto }));
};

beforeEach(() => {
  Object.assign(bd, {
    rol: "admin",
    tablas: { coches: [coche(2), coche(1, { alias: "C-01" }), coche(3), coche(6, { activo: false })], coches_notas: [], limpieza_puntos: [], limpiezas: [] },
    errorLectura: null,
    errorNotas: null,
    errorEscritura: null,
    pausar: false,
    liberar: [],
    escrituras: [],
    rpc: [],
    lecturas: [],
  });
  toast.success.mockClear();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

// --- Lógica pura del orden ----------------------------------------------------
describe("orden de coches y puntos", () => {
  const a = { id: "a", orden: 0 };
  const b = { id: "b", orden: 1 };
  const c = { id: "c", orden: 2 };

  it("subir y bajar mueven un puesto; en los extremos no cambia nada", () => {
    expect(mover([a, b, c], "b", -1).map((x) => x.id)).toEqual(["b", "a", "c"]);
    expect(mover([a, b, c], "b", 1).map((x) => x.id)).toEqual(["a", "c", "b"]);
    const lista = [a, b, c];
    expect(mover(lista, "a", -1)).toBe(lista);
    expect(mover(lista, "c", 1)).toBe(lista);
  });

  it("al cambiar dos de sitio solo se guardan esas dos filas, con los valores que ya tenía la lista", () => {
    expect(cambiosDeOrden([a, c, b])).toEqual([
      { id: "c", orden: 1 },
      { id: "b", orden: 2 },
    ]);
    // Huecos de otra lista (puntos comunes entre medias): se reutilizan los valores 3 y 7
    expect(cambiosDeOrden([{ id: "y", orden: 7 }, { id: "x", orden: 3 }])).toEqual([
      { id: "y", orden: 3 },
      { id: "x", orden: 7 },
    ]);
  });

  it("si hay órdenes repetidos (todos a 0), los deja seguidos", () => {
    expect(cambiosDeOrden([{ id: "b", orden: 0 }, { id: "a", orden: 0 }, { id: "c", orden: 0 }])).toEqual([
      { id: "a", orden: 1 },
      { id: "c", orden: 2 },
    ]);
  });

  it("un cambio se pone solo en sus campos, y lo nuevo no sustituye a lo que ya ha traído una relectura", () => {
    const lista = [{ id: "a", nombre: "A", orden: 0 }, { id: "b", nombre: "B", orden: 1 }];
    expect(conCambios(lista, "a", { orden: 2 })).toEqual([{ id: "b", nombre: "B", orden: 1 }, { id: "a", nombre: "A", orden: 2 }]);
    expect(conNuevo(lista, { id: "c", nombre: "C", orden: 0 }).map((x) => x.id)).toEqual(["a", "c", "b"]);
    expect(conNuevo(lista, { id: "a", nombre: "Viejo", orden: 5 })).toBe(lista);
  });

  it("lo nuevo va al final", () => {
    expect(siguienteOrden([])).toBe(0);
    expect(siguienteOrden([a, c, b])).toBe(3);
  });
});

// --- Acceso -------------------------------------------------------------------
describe("acceso", () => {
  it.each(["limpieza", "equipo"] as const)("con el rol %s no se ve: vuelve a Esta semana sin leer nada", async (rol) => {
    bd.rol = rol;
    abrir("/limpieza/gestion?alta=coche");
    expect(await screen.findByText("Esta semana")).toBeInTheDocument();
    expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/limpieza$/);
    expect(screen.queryByRole("heading", { name: "Gestión de Limpieza" })).not.toBeInTheDocument();
    expect(bd.lecturas).toEqual([]);
  });
});

// --- Coches -------------------------------------------------------------------
describe("coches", () => {
  it("lista los activos en orden, con su alias, y los de baja aparte", async () => {
    abrir();
    expect(await screen.findByRole("heading", { level: 1, name: "Gestión de Limpieza" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Coches" })).toHaveAttribute("aria-current", "page");
    await screen.findByText("Coche 1");
    expect(filas()).toEqual(["Coche 1", "Coche 2", "Coche 3"]);
    expect(screen.getByText("«C-01»")).toBeInTheDocument();
    expect(filas("De baja")).toEqual(["Coche 6"]);
    // Los de baja no se ordenan
    expect(screen.queryByRole("button", { name: "Subir Coche 6" })).not.toBeInTheDocument();
  });

  it("con ?alta=coche se abre el alta; al guardar avisa, prepara la semana y el foco vuelve a «Añadir coche»", async () => {
    abrir("/limpieza/gestion?alta=coche");
    const dialogo = await screen.findByRole("dialog", { name: "Añadir coche" });
    expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/limpieza\/gestion$/);
    expect(within(dialogo).getByLabelText("Nombre")).toHaveFocus();
    expect(within(dialogo).getByLabelText("Alias (opcional)")).toHaveAccessibleDescription("Un nombre interno corto. No escribas matrículas reales.");

    fireEvent.change(within(dialogo).getByLabelText("Nombre"), { target: { value: "  Coche 4 " } });
    fireEvent.change(within(dialogo).getByLabelText("Alias (opcional)"), { target: { value: "C-04" } });
    fireEvent.change(within(dialogo).getByLabelText("Notas (opcional)"), { target: { value: " Se carga por la noche " } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Añadir coche" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // El coche y sus notas, en una sola escritura
    expect(bd.escrituras).toEqual([
      {
        tabla: "guardar_coche",
        op: "rpc",
        datos: { p_id: null, p_nombre: "Coche 4", p_nombre_en: "", p_ilustracion: null, p_alias: "C-04", p_notas: "Se carga por la noche", p_orden: 4 },
        filtros: [],
      },
    ]);
    expect(toast.success).toHaveBeenCalledWith("Coche 4 añadido");
    expect(bd.rpc).toEqual(["guardar_coche", "preparar_semana"]);
    expect(filas()).toEqual(["Coche 1", "Coche 2", "Coche 3", "Coche 4"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Añadir coche" })).toHaveFocus());
  });

  it("sin nombre no guarda: lo dice bajo el campo y le devuelve el foco", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Añadir coche" }));
    const dialogo = await screen.findByRole("dialog", { name: "Añadir coche" });
    fireEvent.change(within(dialogo).getByLabelText("Nombre"), { target: { value: "   " } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Añadir coche" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Escribe el nombre del coche.");
    expect(within(dialogo).getByLabelText("Nombre")).toHaveFocus();
    expect(within(dialogo).getByLabelText("Nombre")).toHaveAttribute("aria-invalid", "true");
    expect(bd.escrituras).toEqual([]);
  });

  it("si no se puede guardar, el diálogo sigue abierto con lo escrito y sin el texto de la base de datos", async () => {
    bd.errorEscritura = { code: "23514", message: 'new row violates check constraint "coches_nombre_check"' };
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Añadir coche" }));
    const dialogo = await screen.findByRole("dialog", { name: "Añadir coche" });
    fireEvent.change(within(dialogo).getByLabelText("Nombre"), { target: { value: "Coche 4" } });
    const guardar = within(dialogo).getByRole("button", { name: "Añadir coche" });
    guardar.focus();
    fireEvent.click(guardar);
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("No se ha podido guardar. Revisa los datos y vuelve a probar.");
    expect(within(dialogo).getByLabelText("Nombre")).toHaveValue("Coche 4");
    expect(guardar).toHaveFocus();
    expect(screen.queryByText(/check constraint/)).not.toBeInTheDocument();
  });

  it("mientras guarda, el botón no se desactiva con disabled: conserva el foco y no guarda dos veces", async () => {
    bd.pausar = true;
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 2", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar Coche 2" });
    fireEvent.change(within(dialogo).getByLabelText("Alias (opcional)"), { target: { value: "C-02" } });
    const guardar = within(dialogo).getByRole("button", { name: "Guardar cambios" });
    guardar.focus();
    fireEvent.click(guardar);
    fireEvent.click(guardar);
    await waitFor(() => expect(guardar).toHaveAttribute("aria-disabled", "true"));
    expect(guardar).toBeEnabled();
    expect(guardar).toHaveFocus();
    // Escape no cierra mientras se guarda
    fireEvent.keyDown(dialogo, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await liberar();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras.filter((e) => e.tabla === "editar_coche")).toHaveLength(1);
  });

  it("editar guarda solo lo que ha cambiado, en una escritura, y el foco vuelve al menú de la fila", async () => {
    abrir();
    await screen.findByText("Coche 1");
    const menu = await opcion("Coche 1", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar Coche 1" });
    expect(within(dialogo).getByLabelText("Alias (opcional)")).toHaveValue("C-01");
    fireEvent.change(within(dialogo).getByLabelText("Nombre"), { target: { value: "Coche uno" } });
    fireEvent.change(within(dialogo).getByLabelText("Notas (opcional)"), { target: { value: "Rueda trasera floja" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras).toEqual([
      { tabla: "editar_coche", op: "rpc", datos: { p_id: "c-1", p_cambios: { nombre: "Coche uno", notas: "Rueda trasera floja" } }, filtros: [] },
    ]);
    expect(toast.success).toHaveBeenCalledWith("Cambios guardados");
    expect(bd.rpc).toEqual(["editar_coche"]);
    expect(filas()).toEqual(["Coche uno", "Coche 2", "Coche 3"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Opciones de Coche uno" })).toHaveFocus());
    expect(menu.isConnected).toBe(true);
  });

  it("editar solo el alias no manda las notas ni pisa la que otro administrador ha cambiado entre medias", async () => {
    // Con espacios de sobra: no cuentan como un cambio
    bd.tablas.coches_notas = [{ coche_id: "c-1", notas: " Rueda trasera floja " }];
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 1", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar Coche 1" });
    // El otro administrador guarda con el diálogo ya abierto
    bd.tablas.coches_notas[0].notas = "Rueda cambiada";
    fireEvent.change(within(dialogo).getByLabelText("Alias (opcional)"), { target: { value: "C-01b" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras).toHaveLength(1);
    expect(bd.escrituras[0].datos).toEqual({ p_id: "c-1", p_cambios: { alias: "C-01b" } });
    expect(bd.tablas.coches_notas).toEqual([{ coche_id: "c-1", notas: "Rueda cambiada" }]);
  });

  it("editar el alias de un coche sin notas no le crea una fila en coches_notas", async () => {
    abrir();
    await screen.findByText("Coche 2");
    await opcion("Coche 2", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar Coche 2" });
    fireEvent.change(within(dialogo).getByLabelText("Alias (opcional)"), { target: { value: "C-02" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras[0].datos).toEqual({ p_id: "c-2", p_cambios: { alias: "C-02" } });
    expect(bd.tablas.coches_notas).toEqual([]);
  });

  it.each([
    ["cambiar la nota la manda, sin espacios de sobra", " Rueda cambiada ", "Rueda cambiada"],
    ["vaciar la nota manda \"\"", "", ""],
  ])("%s", async (_caso, escrito, guardado) => {
    bd.tablas.coches_notas = [{ coche_id: "c-1", notas: "Rueda trasera floja" }];
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 1", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar Coche 1" });
    fireEvent.change(within(dialogo).getByLabelText("Notas (opcional)"), { target: { value: escrito } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras).toHaveLength(1);
    expect(bd.escrituras[0].datos).toEqual({ p_id: "c-1", p_cambios: { notas: guardado } });
    expect(bd.tablas.coches_notas).toEqual([{ coche_id: "c-1", notas: guardado }]);
  });

  it("nombre en inglés y dibujo: se ve el dibujo elegido, se guardan y se pueden quitar (sin dibujo es null, no \"\")", async () => {
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 1", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar Coche 1" });
    expect(within(dialogo).getByRole("combobox", { name: "Dibujo" })).toHaveTextContent("Sin dibujo");
    expect(dialogo.querySelector("image")).toBeNull();
    fireEvent.change(within(dialogo).getByLabelText("Nombre en inglés (opcional)"), { target: { value: " Green tractor " } });
    await elegir("Dibujo", "Tractor verde (de pie)");
    await waitFor(() => expect(dialogo.querySelector("image")?.getAttribute("href")).toContain("tractor-verde"));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras.at(-1)?.datos).toEqual({ p_id: "c-1", p_cambios: { nombre_en: "Green tractor", ilustracion: "tractor-verde" } });

    await opcion("Coche 1", "Editar");
    const otra = await screen.findByRole("dialog", { name: "Editar Coche 1" });
    expect(within(otra).getByLabelText("Nombre en inglés (opcional)")).toHaveValue("Green tractor");
    await elegir("Dibujo", "Sin dibujo");
    fireEvent.click(within(otra).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(bd.escrituras.at(-1)?.datos).toEqual({ p_id: "c-1", p_cambios: { ilustracion: null } }));
  });

  it("las notas salen de coches_notas; un coche sin fila allí sale con las notas vacías", async () => {
    bd.tablas.coches_notas = [{ coche_id: "c-1", notas: "Rueda trasera floja" }];
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 1", "Editar");
    expect(within(await screen.findByRole("dialog", { name: "Editar Coche 1" })).getByLabelText("Notas (opcional)")).toHaveValue("Rueda trasera floja");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await opcion("Coche 2", "Editar");
    expect(within(await screen.findByRole("dialog", { name: "Editar Coche 2" })).getByLabelText("Notas (opcional)")).toHaveValue("");
  });

  it("si solo falla la lectura de las notas, falla la carga entera: no se enseñan coches con las notas vacías", async () => {
    bd.tablas.coches_notas = [{ coche_id: "c-1", notas: "Rueda trasera floja" }];
    bd.errorNotas = { code: "500", message: "fallo" };
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido cargar los coches. Vuelve a probar.");
    expect(screen.queryByText("Coche 1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Añadir coche" })).not.toBeInTheDocument();

    bd.errorNotas = null;
    fireEvent.click(screen.getByRole("button", { name: "Volver a probar" }));
    await screen.findByText("Coche 1");
    await opcion("Coche 1", "Editar");
    expect(within(await screen.findByRole("dialog")).getByLabelText("Notas (opcional)")).toHaveValue("Rueda trasera floja");
  });

  it("dar de baja y volver a dar de alta conserva las notas en pantalla, aunque después no se pueda releer", async () => {
    bd.tablas.coches_notas = [{ coche_id: "c-2", notas: "Rueda trasera floja" }];
    abrir();
    await screen.findByText("Coche 2");
    // Desde aquí, lo que se ve es lo que deja cada guardado, no una lectura nueva
    bd.errorLectura = { message: "fallo" };
    await opcion("Coche 2", "Dar de baja");
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Dar de baja" }));
    await waitFor(() => expect(filas("De baja")).toEqual(["Coche 2", "Coche 6"]));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

    await opcion("Coche 2", "Volver a dar de alta");
    await waitFor(() => expect(filas()).toEqual(["Coche 1", "Coche 3", "Coche 2"]));
    await opcion("Coche 2", "Editar");
    expect(within(await screen.findByRole("dialog", { name: "Editar Coche 2" })).getByLabelText("Notas (opcional)")).toHaveValue("Rueda trasera floja");
    expect(bd.tablas.coches_notas).toEqual([{ coche_id: "c-2", notas: "Rueda trasera floja" }]);
  });

  it.each([
    ["no es administrador o el coche ya no existe", { code: "P0001", hint: "sin_permiso", message: "Ese coche no existe o no lo puedes cambiar" }, "No tienes permiso para hacer esto."],
    ["la RLS no le deja", { code: "42501", message: 'new row violates row-level security policy for table "coches_notas"' }, "No tienes permiso para hacer esto."],
    ["las notas son demasiado largas", { code: "23514", message: 'violates check constraint "coches_notas_notas_check"' }, "No se ha podido guardar. Revisa los datos y vuelve a probar."],
    ["llega un valor vacío que no se admite", { code: "23502", message: 'null value in column "notas" violates not-null constraint' }, "No se ha podido guardar. Revisa los datos y vuelve a probar."],
  ])("al editar, si %s, lo dice en español y no pierde lo escrito", async (_caso, error, texto) => {
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 1", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar Coche 1" });
    fireEvent.change(within(dialogo).getByLabelText("Notas (opcional)"), { target: { value: "Rueda trasera floja" } });
    bd.errorEscritura = error;
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    const aviso = await within(dialogo).findByRole("alert");
    expect(aviso).toHaveTextContent(texto);
    expect(aviso).not.toHaveTextContent(error.message);
    expect(within(dialogo).getByLabelText("Notas (opcional)")).toHaveValue("Rueda trasera floja");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("Escape cierra el diálogo sin guardar y devuelve el foco a quien lo abrió", async () => {
    abrir();
    const anadir = await screen.findByRole("button", { name: "Añadir coche" });
    anadir.focus();
    fireEvent.click(anadir);
    const dialogo = await screen.findByRole("dialog", { name: "Añadir coche" });
    fireEvent.keyDown(dialogo, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(anadir).toHaveFocus());
    expect(bd.escrituras).toEqual([]);
  });

  it("subir y bajar: cambian el orden, mandan la lista entera de una vez, anuncian el puesto y el foco sigue en el botón", async () => {
    abrir();
    await screen.findByText("Coche 1");
    const subirPrimero = screen.getByRole("button", { name: "Subir Coche 1" });
    expect(subirPrimero).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Bajar Coche 3" })).toHaveAttribute("aria-disabled", "true");

    const bajar = screen.getByRole("button", { name: "Bajar Coche 1" });
    bajar.focus();
    fireEvent.click(bajar);
    await waitFor(() => expect(filas()).toEqual(["Coche 2", "Coche 1", "Coche 3"]));
    await waitFor(() => expect(document.querySelector("main [aria-live='polite']")).toHaveTextContent("Coche 1: puesto 2 de 3"));
    expect(screen.getByRole("button", { name: "Bajar Coche 1" })).toHaveFocus();
    expect(bd.escrituras).toEqual([{ tabla: "guardar_orden", op: "rpc", datos: { p_tabla: "coches", p_ids: ["c-2", "c-1", "c-3"] }, filtros: [] }]);
    expect(bd.tablas.coches.map((c) => [c.id, c.orden])).toEqual([["c-2", 1], ["c-1", 2], ["c-3", 3], ["c-6", 6]]);

    // Arriba del todo, «Subir» queda con aria-disabled y sin perder el foco
    const subir = screen.getByRole("button", { name: "Subir Coche 1" });
    subir.focus();
    fireEvent.click(subir);
    await waitFor(() => expect(filas()).toEqual(["Coche 1", "Coche 2", "Coche 3"]));
    await waitFor(() => expect(screen.getByRole("button", { name: "Subir Coche 1" })).toHaveFocus());
    expect(screen.getByRole("button", { name: "Subir Coche 1" })).toHaveAttribute("aria-disabled", "true");
  });

  it("dar de baja pide confirmación, avisa de la limpieza sin enviar y no borra: pone activo = false", async () => {
    bd.tablas.limpiezas = [{ id: "l-1", coche_id: "c-2", semana: semanaActual(), estado: "pendiente" }];
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 2", "Dar de baja");
    const aviso = await screen.findByRole("alertdialog", { name: "¿Dar de baja Coche 2?" });
    expect(aviso).toHaveTextContent("Deja de salir en las semanas siguientes. Su historial se conserva. Tiene 1 limpieza sin enviar, que deja de salir en Esta semana.");
    fireEvent.click(within(aviso).getByRole("button", { name: "Dar de baja" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(bd.escrituras).toEqual([{ tabla: "coches", op: "update", datos: { activo: false }, filtros: ["id=c-2"] }]);
    expect(bd.escrituras.some((e) => e.op === "delete")).toBe(false);
    expect(toast.success).toHaveBeenCalledWith("Coche 2 dado de baja");
    expect(filas()).toEqual(["Coche 1", "Coche 3"]);
    expect(filas("De baja")).toEqual(["Coche 2", "Coche 6"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Opciones de Coche 2" })).toHaveFocus());
  });

  it("la baja cuenta también las limpiezas sin enviar de otros martes, no las enviadas", async () => {
    bd.tablas.limpiezas = [
      { id: "l-1", coche_id: "c-2", semana: "2026-11-24", estado: "pendiente" },
      { id: "l-2", coche_id: "c-2", semana: "2026-12-01", estado: "rechazada" },
      { id: "l-3", coche_id: "c-2", semana: semanaActual(), estado: "enviada" },
    ];
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 2", "Dar de baja");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Tiene 2 limpiezas sin enviar, que dejan de salir en Esta semana.");
  });

  it("si falla el orden no cambia nada: lo dice, se ve el de antes y el foco sigue en el botón", async () => {
    abrir();
    await screen.findByText("Coche 1");
    const antes = structuredClone(bd.tablas.coches);
    bd.errorEscritura = { code: "500", message: "fallo" };
    const bajar = screen.getByRole("button", { name: "Bajar Coche 1" });
    bajar.focus();
    fireEvent.click(bajar);
    expect(await screen.findByRole("alert")).toHaveTextContent("No se ha podido guardar.");
    expect(bd.escrituras).toHaveLength(1);
    expect(bd.tablas.coches).toEqual(antes);
    await waitFor(() => expect(filas()).toEqual(["Coche 1", "Coche 2", "Coche 3"]));
    await waitFor(() => expect(screen.getByRole("button", { name: "Bajar Coche 1" })).toHaveFocus());
  });

  it("un aviso de otro administrador a mitad de bajar no deja el orden de antes al acabar, aunque ya no se pueda releer", async () => {
    bd.pausar = true;
    abrir();
    await screen.findByText("Coche 1");
    const bajar = screen.getByRole("button", { name: "Bajar Coche 1" });
    bajar.focus();
    fireEvent.click(bajar);
    await waitFor(() => expect(bd.liberar).toHaveLength(1));
    fila("coches", "c-3").nombre = "Coche tres";
    await avisoTiempoReal();
    await screen.findByText("Coche tres");
    // Desde aquí, lo que se ve es lo que deja el guardado, no una lectura nueva
    bd.errorLectura = { message: "Failed to fetch" };
    await liberar();
    await waitFor(() => expect(filas()).toEqual(["Coche 2", "Coche 1", "Coche tres"]));
    await waitFor(() => expect(screen.getByRole("button", { name: "Bajar Coche 1" })).toHaveFocus());
  });

  it("al terminar de ordenar siempre se relee: sale lo que otro administrador haya cambiado mientras", async () => {
    bd.pausar = true;
    abrir();
    await screen.findByText("Coche 1");
    fireEvent.click(screen.getByRole("button", { name: "Bajar Coche 1" }));
    await waitFor(() => expect(bd.liberar).toHaveLength(1));
    fila("coches", "c-3").nombre = "Coche tres";
    await liberar();
    await waitFor(() => expect(filas()).toEqual(["Coche 2", "Coche 1", "Coche tres"]));
  });

  it("con la ficha abierta, un aviso no cambia lo escrito; al guardar solo va lo cambiado y no vuelve a verse lo viejo", async () => {
    bd.tablas.coches_notas = [{ coche_id: "c-1", notas: "Rueda trasera floja" }];
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 1", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar Coche 1" });
    fireEvent.change(within(dialogo).getByLabelText("Alias (opcional)"), { target: { value: "C-01b" } });

    Object.assign(fila("coches", "c-1"), { nombre: "Coche uno", ilustracion: "tractor-verde" });
    bd.tablas.coches_notas[0].notas = "Rueda cambiada";
    await avisoTiempoReal();
    await waitFor(() => expect(screen.getByText("Coche uno")).toBeInTheDocument());
    expect(within(dialogo).getByLabelText("Alias (opcional)")).toHaveValue("C-01b");
    expect(within(dialogo).getByLabelText("Nombre")).toHaveValue("Coche 1");

    bd.errorLectura = { message: "Failed to fetch" };
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras.map((e) => e.datos)).toEqual([{ p_id: "c-1", p_cambios: { alias: "C-01b" } }]);
    expect(filas()).toEqual(["Coche uno", "Coche 2", "Coche 3"]);
    expect(screen.getByText("«C-01b»")).toBeInTheDocument();
    // Y al abrirlo otra vez, lo del otro administrador
    await opcion("Coche uno", "Editar");
    const otra = await screen.findByRole("dialog", { name: "Editar Coche uno" });
    expect(within(otra).getByLabelText("Notas (opcional)")).toHaveValue("Rueda cambiada");
    expect(within(otra).getByRole("combobox", { name: "Dibujo" })).toHaveTextContent("Tractor verde (de pie)");
  });

  it("sin cambiar nada (los espacios de sobra no cuentan) no se escribe y se cierra como siempre", async () => {
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 1", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar Coche 1" });
    fireEvent.change(within(dialogo).getByLabelText("Nombre"), { target: { value: " Coche 1 " } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Cambios guardados");
    expect(bd.escrituras).toEqual([]);
  });

  it("dar de baja no vuelve a enseñar el nombre ni las notas de antes", async () => {
    abrir();
    await screen.findByText("Coche 1");
    await opcion("Coche 2", "Dar de baja");
    const aviso = await screen.findByRole("alertdialog");
    fila("coches", "c-2").nombre = "Coche dos";
    bd.tablas.coches_notas = [{ coche_id: "c-2", notas: "Rueda cambiada" }];
    await avisoTiempoReal();
    await waitFor(() => expect(screen.getByText("Coche dos")).toBeInTheDocument());
    bd.errorLectura = { message: "Failed to fetch" };
    fireEvent.click(within(aviso).getByRole("button", { name: "Dar de baja" }));
    await waitFor(() => expect(filas("De baja")).toEqual(["Coche dos", "Coche 6"]));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await opcion("Coche dos", "Volver a dar de alta");
    await waitFor(() => expect(filas()).toEqual(["Coche 1", "Coche 3", "Coche dos"]));
    await opcion("Coche dos", "Editar");
    expect(within(await screen.findByRole("dialog")).getByLabelText("Notas (opcional)")).toHaveValue("Rueda cambiada");
  });

  it("si no se guarda el orden y tampoco se puede releer, vuelve a verse el de antes", async () => {
    abrir();
    await screen.findByText("Coche 1");
    bd.errorEscritura = { message: "Failed to fetch" };
    bd.errorLectura = { message: "Failed to fetch" };
    fireEvent.click(screen.getByRole("button", { name: "Bajar Coche 1" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await waitFor(() => expect(filas()).toEqual(["Coche 1", "Coche 2", "Coche 3"]));
  });

  it("sin limpieza abierta, la baja no habla de limpiezas sin enviar; Escape la cancela y devuelve el foco", async () => {
    abrir();
    await screen.findByText("Coche 1");
    const menu = await opcion("Coche 3", "Dar de baja");
    const aviso = await screen.findByRole("alertdialog", { name: "¿Dar de baja Coche 3?" });
    expect(aviso).not.toHaveTextContent("sin enviar");
    fireEvent.keyDown(aviso, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await waitFor(() => expect(menu).toHaveFocus());
    expect(bd.escrituras).toEqual([]);
  });

  it("volver a dar de alta lo pone al final y prepara la semana", async () => {
    abrir();
    await screen.findByText("Coche 6");
    await opcion("Coche 6", "Volver a dar de alta");
    await waitFor(() => expect(filas()).toEqual(["Coche 1", "Coche 2", "Coche 3", "Coche 6"]));
    expect(bd.escrituras).toEqual([{ tabla: "coches", op: "update", datos: { activo: true, orden: 4 }, filtros: ["id=c-6"] }]);
    expect(toast.success).toHaveBeenCalledWith("Coche 6 vuelve a salir en Esta semana");
    expect(bd.rpc).toEqual(["preparar_semana"]);
  });

  it("sin coches: estado vacío con «Añadir el primer coche»", async () => {
    bd.tablas.coches = [];
    abrir();
    expect(await screen.findByText("Todavía no hay coches.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Añadir el primer coche" }));
    expect(await screen.findByRole("dialog", { name: "Añadir coche" })).toBeInTheDocument();
  });

  it("si no carga, lo dice y deja volver a probar", async () => {
    bd.errorLectura = { message: "fallo" };
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido cargar los coches. Vuelve a probar.");
    bd.errorLectura = null;
    fireEvent.click(screen.getByRole("button", { name: "Volver a probar" }));
    expect(await screen.findByText("Coche 1")).toBeInTheDocument();
  });

  it("sin conexión: banda, y añadir y ordenar no hacen nada", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    abrir();
    await screen.findByText("Coche 1");
    expect(screen.getByText("Sin conexión. Lo que ves puede no estar al día.")).toBeInTheDocument();
    const anadir = screen.getByRole("button", { name: "Añadir coche" });
    expect(anadir).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(anadir);
    fireEvent.click(screen.getByRole("button", { name: "Bajar Coche 1" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(bd.escrituras).toEqual([]);
  });

  it("si la base de datos no deja (o falta alguna fila), dice que no hay permiso", async () => {
    abrir();
    await screen.findByText("Coche 1");
    bd.tablas.coches = [];
    fireEvent.click(screen.getByRole("button", { name: "Bajar Coche 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No tienes permiso para hacer esto.");
  });
});

// --- Puntos -------------------------------------------------------------------
describe("puntos de limpieza", () => {
  beforeEach(() => {
    bd.tablas.limpieza_puntos = [
      punto("p-asientos", "Asientos", 1),
      punto("p-cristales", "Cristales", 2, { pide_foto: true }),
      punto("p-volante", "Volante", 3, { activo: false }),
      punto("p-maletero", "Maletero", 4, { coche_id: "c-2" }),
    ];
  });

  it("enseña los comunes con «Pide foto» y el aviso fijo; los de baja aparte", async () => {
    abrir("/limpieza/gestion/puntos");
    await screen.findByText("Asientos");
    expect(screen.getByRole("link", { name: "Puntos de limpieza" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("combobox", { name: "Qué puntos ver" })).toHaveTextContent("Comunes a todos los coches");
    expect(screen.getByText("Los cambios afectan a las limpiezas que aún no se han enviado. Las enviadas no cambian.")).toBeInTheDocument();
    expect(filas()).toEqual(["Asientos", "Cristales"]);
    expect(screen.getByRole("switch", { name: "Cristales Pide foto" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Asientos Pide foto" })).not.toBeChecked();
    expect(filas("De baja")).toEqual(["Volante"]);
    expect(screen.queryByText("Maletero")).not.toBeInTheDocument();
  });

  it("«Pide foto» se guarda al momento, con aviso, y el interruptor no pierde el foco", async () => {
    bd.pausar = true;
    abrir("/limpieza/gestion/puntos");
    const interruptor = await screen.findByRole("switch", { name: "Asientos Pide foto" });
    interruptor.focus();
    fireEvent.click(interruptor);
    await waitFor(() => expect(interruptor).toBeChecked());
    expect(interruptor).toHaveAttribute("aria-disabled", "true");
    expect(interruptor).toBeEnabled();
    expect(interruptor).toHaveFocus();
    // Un segundo toque mientras se guarda no hace nada
    fireEvent.click(interruptor);
    await liberar();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Asientos pide foto"));
    expect(bd.escrituras).toEqual([{ tabla: "limpieza_puntos", op: "update", datos: { pide_foto: true }, filtros: ["id=p-asientos"] }]);
  });

  it("los interruptores «Pide foto» tienen 44 px de objetivo táctil, en la fila y en el diálogo", async () => {
    // Sin maquetación en jsdom: 20 px por dentro del borde + 12 arriba y 12 abajo = 44
    const objetivo = ["h-6", "relative", "after:absolute", "after:-inset-x-0.5", "after:-inset-y-3"];
    abrir("/limpieza/gestion/puntos");
    expect(await screen.findByRole("switch", { name: "Asientos Pide foto" })).toHaveClass(...objetivo);
    fireEvent.click(screen.getByRole("button", { name: "Añadir punto" }));
    const dialogo = await screen.findByRole("dialog", { name: "Añadir punto" });
    expect(within(dialogo).getByRole("switch", { name: "Pide foto" })).toHaveClass(...objetivo);
  });

  it("si «Pide foto» no se guarda ni se puede releer, el interruptor vuelve a como estaba", async () => {
    abrir("/limpieza/gestion/puntos");
    const interruptor = await screen.findByRole("switch", { name: "Asientos Pide foto" });
    bd.errorEscritura = { message: "Failed to fetch" };
    bd.errorLectura = { message: "Failed to fetch" };
    fireEvent.click(interruptor);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await waitFor(() => expect(interruptor).not.toBeChecked());
  });

  it("un aviso a mitad de «Pide foto» no deja el interruptor como antes al acabar, y el foco sigue en él", async () => {
    bd.pausar = true;
    abrir("/limpieza/gestion/puntos");
    const interruptor = await screen.findByRole("switch", { name: "Asientos Pide foto" });
    interruptor.focus();
    fireEvent.click(interruptor);
    await waitFor(() => expect(bd.liberar).toHaveLength(1));
    fila("limpieza_puntos", "p-cristales").nombre = "Lunas";
    await avisoTiempoReal();
    await screen.findByText("Lunas");
    bd.errorLectura = { message: "Failed to fetch" };
    await liberar();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Asientos pide foto"));
    await waitFor(() => expect(interruptor).toBeChecked());
    expect(filas()).toEqual(["Asientos", "Lunas"]);
    await waitFor(() => expect(interruptor).toHaveFocus());
  });

  it("si «Pide foto» falla, solo vuelve atrás el interruptor: no el nombre que ha puesto otro administrador", async () => {
    bd.pausar = true;
    abrir("/limpieza/gestion/puntos");
    fireEvent.click(await screen.findByRole("switch", { name: "Asientos Pide foto" }));
    await waitFor(() => expect(bd.liberar).toHaveLength(1));
    fila("limpieza_puntos", "p-asientos").nombre = "Asiento";
    await avisoTiempoReal();
    await screen.findByText("Asiento");
    // Al escribir ya no hay fila que cambiar (0 filas): es falta de permiso
    bd.errorLectura = { message: "Failed to fetch" };
    fila("limpieza_puntos", "p-asientos").id = "p-otro";
    await liberar();
    expect(await screen.findByRole("alert")).toHaveTextContent("No tienes permiso para hacer esto.");
    await waitFor(() => expect(screen.getByRole("switch", { name: "Asiento Pide foto" })).not.toBeChecked());
  });

  it("añadir un punto propio de un coche que pide foto: se ve en la lista de ese coche", async () => {
    abrir("/limpieza/gestion/puntos");
    fireEvent.click(await screen.findByRole("button", { name: "Añadir punto" }));
    const dialogo = await screen.findByRole("dialog", { name: "Añadir punto" });
    fireEvent.change(within(dialogo).getByLabelText("Nombre del punto"), { target: { value: "Cristales traseros" } });
    const foto = within(dialogo).getByRole("switch", { name: "Pide foto" });
    expect(foto).toHaveAccessibleDescription("El empleado tiene que hacer una foto para marcar este punto.");
    fireEvent.click(foto);
    await elegir("Se aplica a", "Coche 3");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Añadir punto" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras).toContainEqual({
      tabla: "limpieza_puntos",
      op: "insert",
      datos: { nombre: "Cristales traseros", nombre_en: "", zona: null, pide_foto: true, coche_id: "c-3", orden: 5 },
      filtros: [],
    });
    expect(toast.success).toHaveBeenCalledWith("Cristales traseros añadido");
    expect(screen.getByRole("combobox", { name: "Qué puntos ver" })).toHaveTextContent("Propios de Coche 3");
    expect(filas()).toEqual(["Cristales traseros"]);
  });

  it("propios de un coche: los suyos y, debajo, los comunes que también le tocan", async () => {
    abrir("/limpieza/gestion/puntos");
    await screen.findByText("Asientos");
    await elegir("Qué puntos ver", "Propios de Coche 2");
    await waitFor(() => expect(filas()).toEqual(["Maletero"]));
    expect(filas("Estos puntos también le tocan:")).toEqual(["Asientos", "Cristales"]);
    // Los heredados no se editan desde aquí
    expect(screen.queryByRole("switch", { name: "Asientos Pide foto" })).not.toBeInTheDocument();
  });

  it("un coche sin puntos propios lo dice", async () => {
    abrir("/limpieza/gestion/puntos");
    await screen.findByText("Asientos");
    await elegir("Qué puntos ver", "Propios de Coche 1");
    expect(await screen.findByText("Este coche no tiene puntos propios. Le tocan los comunes.")).toBeInTheDocument();
  });

  it("sin puntos comunes: estado vacío que explica por qué hacen falta", async () => {
    bd.tablas.limpieza_puntos = [];
    abrir("/limpieza/gestion/puntos");
    expect(await screen.findByText("Todavía no hay puntos.")).toBeInTheDocument();
    expect(screen.getByText("Sin puntos, los coches no se pueden marcar como limpios.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Añadir punto" })).toBeInTheDocument();
  });

  it("al editar, a qué se aplica no se cambia", async () => {
    abrir("/limpieza/gestion/puntos");
    await screen.findByText("Asientos");
    await opcion("Cristales", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar punto" });
    expect(within(dialogo).getByLabelText("Nombre del punto")).toHaveValue("Cristales");
    expect(within(dialogo).getByRole("switch", { name: "Pide foto" })).toBeChecked();
    expect(within(dialogo).queryByRole("combobox", { name: "Se aplica a" })).not.toBeInTheDocument();
    expect(within(dialogo).getByText("Todos los coches")).toBeInTheDocument();
    fireEvent.change(within(dialogo).getByLabelText("Nombre del punto"), { target: { value: "Cristales delanteros" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras).toContainEqual({
      tabla: "limpieza_puntos",
      op: "update",
      datos: { nombre: "Cristales delanteros" },
      filtros: ["id=p-cristales"],
    });
  });

  it("al editar un punto no se pisa lo que otro administrador ha cambiado con el diálogo abierto, ni se vuelve a ver lo viejo", async () => {
    abrir("/limpieza/gestion/puntos");
    await screen.findByText("Asientos");
    await opcion("Asientos", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar punto" });
    fireEvent.change(within(dialogo).getByLabelText("Nombre en inglés (opcional)"), { target: { value: "Seats" } });
    Object.assign(fila("limpieza_puntos", "p-asientos"), { nombre: "Asiento", pide_foto: true });
    await avisoTiempoReal();
    await waitFor(() => expect(screen.getByText("Asiento")).toBeInTheDocument());
    expect(within(dialogo).getByLabelText("Nombre en inglés (opcional)")).toHaveValue("Seats");
    expect(within(dialogo).getByLabelText("Nombre del punto")).toHaveValue("Asientos");

    bd.errorLectura = { message: "Failed to fetch" };
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras.map((e) => e.datos)).toEqual([{ nombre_en: "Seats" }]);
    expect(screen.getByRole("switch", { name: "Asiento Pide foto" })).toBeChecked();
  });

  it("editar un punto sin cambiar nada no escribe y se cierra como siempre", async () => {
    abrir("/limpieza/gestion/puntos");
    await screen.findByText("Asientos");
    await opcion("Asientos", "Editar");
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Cambios guardados");
    expect(bd.escrituras).toEqual([]);
  });

  it.each([
    ["y llega el aviso", true],
    ["y el aviso aún no ha llegado", false],
  ])("si dan de baja el coche elegido en un alta %s, no se guarda: lo dice, conserva lo escrito y deja elegir otro", async (_caso, llega) => {
    abrir("/limpieza/gestion/puntos");
    await screen.findByText("Asientos");
    await elegir("Qué puntos ver", "Propios de Coche 2");
    await screen.findByText("Maletero");
    fireEvent.click(screen.getByRole("button", { name: "Añadir punto" }));
    const dialogo = await screen.findByRole("dialog", { name: "Añadir punto" });
    fireEvent.change(within(dialogo).getByLabelText("Nombre del punto"), { target: { value: "Cristales traseros" } });
    fireEvent.click(within(dialogo).getByRole("switch", { name: "Pide foto" }));
    const aplica = within(dialogo).getByRole("combobox", { name: "Se aplica a" });
    expect(aplica).toHaveTextContent("Coche 2");

    fila("coches", "c-2").activo = false;
    if (llega) {
      await avisoTiempoReal();
      await waitFor(() => expect(aplica).toHaveTextContent("Elige un coche"));
      expect(within(dialogo).getByLabelText("Nombre del punto")).toHaveValue("Cristales traseros");
    }
    fireEvent.click(within(dialogo).getByRole("button", { name: "Añadir punto" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Ese coche ya está de baja. Elige otro.");
    await waitFor(() => expect(aplica).toHaveFocus());
    expect(aplica).toHaveAccessibleDescription("Ese coche ya está de baja. Elige otro.");
    await waitFor(() => expect(aplica).toHaveTextContent("Elige un coche"));
    expect(bd.escrituras).toEqual([]);
    expect(within(dialogo).getByLabelText("Nombre del punto")).toHaveValue("Cristales traseros");
    expect(within(dialogo).getByRole("switch", { name: "Pide foto" })).toBeChecked();

    await elegir("Se aplica a", "Coche 3");
    expect(within(dialogo).queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Añadir punto" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras.map((e) => e.datos)).toEqual([
      { nombre: "Cristales traseros", nombre_en: "", zona: null, pide_foto: true, coche_id: "c-3", orden: 5 },
    ]);
  });

  it("nombre en inglés y zona del dibujo de un punto: se guardan, y sin zona es null", async () => {
    abrir("/limpieza/gestion/puntos");
    await screen.findByText("Asientos");
    await opcion("Asientos", "Editar");
    const dialogo = await screen.findByRole("dialog", { name: "Editar punto" });
    expect(within(dialogo).getByRole("combobox", { name: "Zona del dibujo (opcional)" })).toHaveTextContent("Sin zona");
    fireEvent.change(within(dialogo).getByLabelText("Nombre en inglés (opcional)"), { target: { value: "Seats" } });
    await elegir("Zona del dibujo (opcional)", "Asiento y suelo");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bd.escrituras.at(-1)?.datos).toEqual({ nombre_en: "Seats", zona: "asiento" });

    await opcion("Asientos", "Editar");
    const otra = await screen.findByRole("dialog", { name: "Editar punto" });
    await elegir("Zona del dibujo (opcional)", "Sin zona");
    fireEvent.click(within(otra).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(bd.escrituras.at(-1)?.datos).toEqual({ zona: null }));
  });

  it("subir un punto manda la lista entera de los comunes activos", async () => {
    abrir("/limpieza/gestion/puntos");
    await screen.findByText("Asientos");
    fireEvent.click(screen.getByRole("button", { name: "Subir Cristales" }));
    await waitFor(() => expect(filas()).toEqual(["Cristales", "Asientos"]));
    expect(bd.escrituras.map((e) => [e.tabla, e.datos])).toEqual([["guardar_orden", { p_tabla: "limpieza_puntos", p_ids: ["p-cristales", "p-asientos"] }]]);
  });

  it("dar de baja un punto y volver a darlo de alta: nunca se borra", async () => {
    abrir("/limpieza/gestion/puntos");
    await screen.findByText("Asientos");
    await opcion("Asientos", "Dar de baja");
    const aviso = await screen.findByRole("alertdialog", { name: "¿Dar de baja Asientos?" });
    fireEvent.click(within(aviso).getByRole("button", { name: "Dar de baja" }));
    await waitFor(() => expect(filas("De baja")).toEqual(["Asientos", "Volante"]));
    expect(toast.success).toHaveBeenCalledWith("Asientos dado de baja");

    await opcion("Volante", "Volver a dar de alta");
    await waitFor(() => expect(filas()).toEqual(["Cristales", "Volante"]));
    expect(toast.success).toHaveBeenCalledWith("Volante vuelve a la lista");
    expect(bd.escrituras.map((e) => [e.op, e.filtros[0], e.datos])).toEqual([
      ["update", "id=p-asientos", { activo: false }],
      ["update", "id=p-volante", { activo: true, orden: 5 }],
    ]);
  });
});
