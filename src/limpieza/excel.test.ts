import { readFileSync, writeFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { crearExcelLimpieza } from "./excel";
import { leerTodo, nombreFicheroMes, prepararInformeMes, type DatosMes } from "./informe";
import type { Evento, Limpieza } from "./modelo";

// Informe mensual de Limpieza, con datos inventados (Coche 1…, «Empleado de prueba»).

const LOGO = `data:image/png;base64,${readFileSync("public/marca/logo-verdnatura-blanco.png").toString("base64")}`;
const AHORA = new Date("2026-12-16T09:32:00Z"); // miércoles

let numero = 0;
const datos: DatosMes = { limpiezas: [], eventos: [] };
/** Da de alta una limpieza inventada con sus eventos: [acción, instante, comentario]. */
const alta = (d: DatosMes, coche: number, semana: string, estado: Limpieza["estado"], pasos: [Evento["accion"], string, string?][], o: Partial<Limpieza["coche"]> = {}) => {
  const id = `l-${++numero}`;
  d.limpiezas.push({
    id,
    cocheId: `c-${coche}`,
    semana,
    estado,
    limpiadoPor: null,
    limpiadoEn: null,
    revisadoPor: null,
    revisadoEn: null,
    comentario: estado === "rechazada" ? (pasos.at(-1)?.[2] ?? "") : "",
    coche: { id: `c-${coche}`, nombre: `Coche ${coche}`, nombreEn: "", ilustracion: null, alias: `C-0${coche}`, orden: coche, activo: true, ...o },
    resultados: [],
  });
  for (const [accion, fecha, comentario = ""] of pasos) {
    d.eventos.push({ id: ++numero, limpiezaId: id, accion, fecha, comentario, autor: accion === "enviada" ? "Empleado de prueba" : "Jefe de prueba" });
  }
};
alta(datos, 2, "2026-12-01", "aprobada", [
  ["enviada", "2026-12-01T15:10:00Z"],
  ["rechazada", "2026-12-01T16:00:00Z", "Repasar el suelo"],
  ["enviada", "2026-12-02T08:00:00Z"],
  ["aprobada", "2026-12-02T09:00:00Z"],
]);
alta(datos, 1, "2026-12-01", "aprobada", [["enviada", "2026-12-01T23:30:00Z"], ["aprobada", "2026-12-02T08:15:00Z"]]);
alta(datos, 3, "2026-12-01", "pendiente", [], { activo: false, orden: 0 });
alta(datos, 1, "2026-12-08", "rechazada", [["enviada", "2026-12-08T09:42:00Z"], ["rechazada", "2026-12-08T11:05:00Z", "Los cristales siguen sucios"]]);
alta(datos, 2, "2026-12-08", "enviada", [["enviada", "2026-12-08T10:00:00Z"]]);
alta(datos, 1, "2026-12-15", "pendiente", []);
alta(datos, 2, "2026-12-15", "enviada", [["enviada", "2026-12-15T10:00:00Z"]]);

const informe = prepararInformeMes("2026-12", datos, "Jefe de prueba", AHORA);

const abrir = async (libro: ArrayBuffer) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(libro);
  return { resumen: wb.getWorksheet("Resumen")!, detalle: wb.getWorksheet("Detalle")!, hojas: wb.worksheets.map((h) => h.name) };
};
/** Valores de una fila, de la primera columna a la última. */
const fila = (ws: ExcelJS.Worksheet, n: number) => (ws.getRow(n).values as unknown[]).slice(1);

const zona = process.env.TZ;
afterEach(() => {
  if (zona === undefined) delete process.env.TZ;
  else process.env.TZ = zona;
});

describe("los datos del mes", () => {
  it("cuenta por coche y en total; las retrasadas ya están en su estado; los de baja, al final", () => {
    expect(informe.coches).toEqual([
      { coche: "Coche 1", tocaban: 3, aprobadas: 1, enviadas: 0, pendientes: 1, rechazadas: 1, retrasadas: 2 },
      { coche: "Coche 2", tocaban: 3, aprobadas: 1, enviadas: 2, pendientes: 0, rechazadas: 0, retrasadas: 0 },
      { coche: "Coche 3 (de baja)", tocaban: 1, aprobadas: 0, enviadas: 0, pendientes: 1, rechazadas: 0, retrasadas: 1 },
    ]);
    const t = informe.total;
    expect(t).toEqual({ tocaban: 7, aprobadas: 2, enviadas: 2, pendientes: 2, rechazadas: 1, retrasadas: 3 });
    expect(t.aprobadas + t.enviadas + t.pendientes + t.rechazadas).toBe(t.tocaban);
  });

  it("un martes no está retrasado el mismo martes, aunque en UTC sea otro día", () => {
    // Martes 15 a las 23:30 en Ámsterdam
    const t = prepararInformeMes("2026-12", datos, "", new Date("2026-12-15T22:30:00Z")).total;
    expect(t.retrasadas).toBe(2);
  });

  it("dos coches con el mismo nombre no se suman", () => {
    const d: DatosMes = { limpiezas: [], eventos: [] };
    alta(d, 1, "2026-12-01", "pendiente", [], { nombre: "Coche" });
    alta(d, 2, "2026-12-01", "pendiente", [], { nombre: "Coche" });
    expect(prepararInformeMes("2026-12", d, "", AHORA).coches.map((c) => c.tocaban)).toEqual([1, 1]);
  });

  it("lee todas las filas aunque la API corte antes de lo pedido, y avisa si falta alguna", async () => {
    const filas = Array.from({ length: 2350 }, (_, id) => ({ id }));
    const pedidas: number[] = [];
    const todas = await leerTodo(async (desde, hasta) => {
      pedidas.push(desde);
      return { data: filas.slice(desde, Math.min(hasta + 1, desde + 100)), error: null, count: filas.length };
    });
    expect(todas).toEqual(filas);
    expect(pedidas).toHaveLength(24);
    await expect(leerTodo(async (desde) => ({ data: filas.slice(desde, 100), error: null, count: 2350 }))).rejects.toThrow("Faltan filas");
    await expect(leerTodo(async () => ({ data: null, error: new Error("sin red"), count: null }))).rejects.toThrow("sin red");
  });
});

describe("el Excel", () => {
  it("Resumen: por coche y en total", async () => {
    const { resumen, hojas } = await abrir(await crearExcelLimpieza(informe, LOGO));
    expect(hojas).toEqual(["Resumen", "Detalle"]);
    expect(resumen.getCell("A2").value).toBe("Limpieza de coches");
    expect(resumen.getCell("A3").value).toBe("Diciembre de 2026  ·  hecho el miércoles 16 de diciembre de 2026 a las 10:32  ·  por Jefe de prueba");
    expect(resumen.getImages()).toHaveLength(1);
    expect(fila(resumen, 11)).toEqual(["Coche", "Tocaban", "Aprobadas", "Enviadas", "Pendientes", "Rechazadas", "Retrasadas"]);
    expect(fila(resumen, 12)).toEqual(["Coche 1", 3, 1, 0, 1, 1, 2]);
    expect(fila(resumen, 14)).toEqual(["Coche 3 (de baja)", 1, 0, 0, 1, 0, 1]);
    expect(fila(resumen, 15)).toEqual(["Total", 7, 2, 2, 2, 1, 3]);
    expect(resumen.getCell("A2").font.name).toBe("Poppins");
    expect(resumen.getCell("A1").fill).toMatchObject({ fgColor: { argb: "FF1A1A1A" } });
  });

  it("Detalle: cada limpieza por martes y coche, con quién y cuándo", async () => {
    const { detalle } = await abrir(await crearExcelLimpieza(informe));
    expect(fila(detalle, 5)).toEqual(["Coche", "Martes", "Estado", "Retrasada", "Limpió", "Enviada el", "Revisó", "Revisada el", "Comentario"]);
    expect([6, 7, 8, 9, 10, 11, 12].map((n) => fila(detalle, n).slice(0, 4).map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v)))).toEqual([
      ["Coche 1", "2026-12-01", "Aprobada", "No"],
      ["Coche 2", "2026-12-01", "Aprobada", "No"],
      ["Coche 3 (de baja)", "2026-12-01", "Pendiente", "Sí"],
      ["Coche 1", "2026-12-08", "Rechazada", "Sí"],
      ["Coche 2", "2026-12-08", "Enviada", "No"],
      ["Coche 1", "2026-12-15", "Pendiente", "Sí"],
      ["Coche 2", "2026-12-15", "Enviada", "No"],
    ]);
    expect(detalle.getCell("E9").value).toBe("Empleado de prueba");
    expect(detalle.getCell("G9").value).toBe("Jefe de prueba");
    expect(detalle.getCell("I9").value).toBe("Los cristales siguen sucios");
    // El comentario de un rechazo anterior no sale en una aprobada, como en el historial
    expect(detalle.getCell("I7").value).toBeFalsy();
    // Sin enviar o sin revisar, una raya
    expect([detalle.getCell("E8").value, detalle.getCell("F8").value, detalle.getCell("G10").value, detalle.getCell("H10").value]).toEqual(["—", "—", "—", "—"]);
  });

  it.each(["America/Los_Angeles", "UTC", "Europe/Amsterdam", "Pacific/Auckland"])("las fechas son fechas de Excel y no dependen de la zona del ordenador (%s)", async (tz) => {
    process.env.TZ = tz;
    expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(tz);
    const { detalle } = await abrir(await crearExcelLimpieza(prepararInformeMes("2026-12", datos, "", AHORA)));
    // ExcelJS lee el número de la celda como UTC: lo que sale es lo que enseña Excel
    const martes = detalle.getCell("B6");
    expect(martes.type).toBe(ExcelJS.ValueType.Date);
    expect((martes.value as Date).toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(martes.numFmt).toBe("dd/mm/yyyy");
    // 23:30 en UTC del martes 1 son las 00:30 del miércoles 2 en Ámsterdam
    expect((detalle.getCell("F6").value as Date).toISOString()).toBe("2026-12-02T00:30:00.000Z");
    expect(detalle.getCell("F6").numFmt).toBe("dd/mm/yyyy hh:mm");
  });

  it("en verano, la hora de Ámsterdam es la de verano", async () => {
    const d: DatosMes = { limpiezas: [], eventos: [] };
    alta(d, 1, "2026-07-07", "enviada", [["enviada", "2026-07-07T09:05:00Z"]]);
    const { detalle } = await abrir(await crearExcelLimpieza(prepararInformeMes("2026-07", d, "", AHORA)));
    expect((detalle.getCell("F6").value as Date).toISOString()).toBe("2026-07-07T11:05:00.000Z");
  });

  it("lo que escribe la gente no se ejecuta como fórmula ni rompe el archivo", async () => {
    const d: DatosMes = { limpiezas: [], eventos: [] };
    const comentarios = [
      '=HYPERLINK("https://example.com";"Pulsa")',
      "+1+1",
      "-2+3",
      "@SUM(A1)",
      "\t=1+1",
      "<b>&\"'</b> ]]> línea 1\r\nlínea 2",
      `control \u0000\u0007\u000B￿ fin \uD83D`,
      "x".repeat(40_000),
      "_x0041_ tal cual",
    ];
    comentarios.forEach((c, i) => alta(d, i + 1, "2026-12-01", "rechazada", [["enviada", "2026-12-01T09:00:00Z"], ["rechazada", "2026-12-01T10:00:00Z", c]], { nombre: `=COCHE(${i})` }));
    d.eventos.forEach((e) => (e.autor = "=1+1"));
    const { detalle, resumen } = await abrir(await crearExcelLimpieza(prepararInformeMes("2026-12", d, "=2+2", AHORA)));

    const leidos = comentarios.map((_, i) => detalle.getCell(`I${6 + i}`));
    expect(leidos.slice(0, 4).map((c) => c.value)).toEqual(comentarios.slice(0, 4));
    expect(leidos[4].value).toBe("=1+1"); // el historial ya quita los espacios de los lados
    expect(leidos[5].value).toBe("<b>&\"'</b> ]]> línea 1\nlínea 2");
    expect(leidos[6].value).toBe("control  fin ");
    expect(String(leidos[7].value)).toHaveLength(32_767);
    expect(leidos[8].value).toBe("_x0041_ tal cual");
    for (const celda of [...leidos, detalle.getCell("A6"), detalle.getCell("E6"), detalle.getCell("G6"), resumen.getCell("A12")]) {
      expect(celda.type).toBe(ExcelJS.ValueType.String);
      expect(celda.formula).toBeFalsy();
      // Formato Texto: tampoco se convierte en fórmula al entrar en la celda y pulsar Intro
      expect(celda.numFmt).toBe("@");
    }
    for (const ws of [detalle, resumen]) ws.eachRow((r) => r.eachCell((c) => expect(c.type).not.toBe(ExcelJS.ValueType.Formula)));
  });

  it("el archivo lleva el mes en el nombre", () => {
    expect(nombreFicheroMes("2026-12")).toBe("Limpieza Verdnatura 2026-12.xlsx");
  });

  // Con EJEMPLO_LIMPIEZA=<archivo.xlsx> guarda un informe inventado para mirarlo a ojo
  it.runIf(!!process.env.EJEMPLO_LIMPIEZA)("guarda un ejemplo para revisarlo", async () => {
    const d: DatosMes = { limpiezas: [], eventos: [] };
    const martes = ["2026-12-01", "2026-12-08", "2026-12-15"];
    const comentarios = ["Los cristales de la puerta siguen sucios.", "Falta repasar el suelo del maletero y la foto del volante sale movida: no se ve si está limpio. Hazla otra vez con más luz."];
    martes.forEach((semana, s) => {
      for (let c = 1; c <= 6; c++) {
        const hora = `${semana}T${String(8 + c).padStart(2, "0")}:${c % 6}5:00Z`;
        const revision = `${semana}T15:${c % 6}0:00Z`;
        const baja = c === 6 ? { activo: false } : {};
        if (c === 6 && s === 2) continue;
        if (s === 2 && c > 3) alta(d, c, semana, "pendiente", [], baja);
        else if (s === 2) alta(d, c, semana, "enviada", [["enviada", hora]], baja);
        else if (c === 6 && s === 1) alta(d, c, semana, "pendiente", [], baja);
        else if (s === 1 && c < 3) alta(d, c, semana, "rechazada", [["enviada", hora], ["rechazada", revision, comentarios[c - 1]]], baja);
        else alta(d, c, semana, "aprobada", [["enviada", hora], ["aprobada", revision]], baja);
      }
    });
    writeFileSync(process.env.EJEMPLO_LIMPIEZA!, Buffer.from(await crearExcelLimpieza(prepararInformeMes("2026-12", d, "Jefe de prueba", AHORA), LOGO)));
  });
});
