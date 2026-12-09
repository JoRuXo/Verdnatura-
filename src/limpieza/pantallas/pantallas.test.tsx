import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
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

  const responder = (q: Consulta): unknown => {
    if (q.tabla === "coches") return { count: bd.cochesActivos, data: null, error: null };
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
      const id = q.filtros.find((f) => f.startsWith("id="))?.slice(3);
      return { data: structuredClone(bd.limpiezas.find((l) => l.id === id) ?? null), error: null };
    }
    if (q.tabla === "limpiezas") return bd.errorSemana ? { data: null, error: bd.errorSemana } : { data: structuredClone(bd.limpiezas), error: null };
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
      select: (_c?: string, o?: { head?: boolean }) => ((q.head = !!o?.head), b),
      or: (f: string) => (q.filtros.push(f), b),
      eq: (c: string, v: unknown) => (q.filtros.push(`${c}=${String(v)}`), b),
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
          createSignedUrls: async (rutas: string[]) => ({
            data: rutas.map((r) => ({ path: r, signedUrl: `https://fotos.example.com/${r}` })),
            error: null,
          }),
        }),
      },
    },
  };
});
vi.mock("@/auth/sesion", () => ({
  usePerfil: () => ({ id: bd.yo, nombre: "Persona de prueba", email: "prueba@example.com", rol: bd.rol as Rol, activo: true }),
}));
vi.mock("@/components/BarraSuperior", () => ({ BarraSuperior: () => <header>Barra</header> }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import PaginaLimpieza from "../PaginaLimpieza";
import { semanaActual, semanaDe } from "../modelo";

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

function Donde() {
  return <output data-testid="ruta">{useLocation().pathname}</output>;
}

const abrir = (ruta: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/limpieza/*" element={<PaginaLimpieza />} />
        </Routes>
        <Donde />
      </MemoryRouter>
    </QueryClientProvider>,
  );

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
    alFallarSubida: null,
    pausarResultados: false,
    liberar: [],
    escrituras: [],
    subidas: [],
    rpc: [],
  });
  toast.success.mockClear();
});
afterEach(() => {
  bd.liberar.forEach((f) => f());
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
    expect(toast.success).toHaveBeenCalledWith("Coche 1 enviado al jefe");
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
