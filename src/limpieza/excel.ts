import ExcelJS from "exceljs";
import { C, cabecera, estiloFila, F, filaCabecera, filaTarjetas, INICIO, linea, preparar, relleno, titulo } from "@/exportar/estiloExcel";
import { conMayuscula, diaEnAmsterdam, DISTINTIVOS, fechaLarga, horaEnAmsterdam, mesEnFrase, type EstadoLimpieza } from "./modelo";
import type { Cuenta, Firma, InformeMes } from "./informe";

// Excel mensual de Limpieza (DISENO §13), con el mismo aspecto que el del almacén
// (src/exportar/estiloExcel.ts): «Resumen», por coche y en total, y «Detalle», con cada
// limpieza. Lleva datos, no fotos. Este archivo trae ExcelJS: se carga con import(),
// solo al pedir el informe.

/** Los colores de los distintivos de la app (DISENO §11.2), sobre papel blanco. */
const COLOR_ESTADO: Record<EstadoLimpieza | "retrasada", { texto: string; fondo: string }> = {
  pendiente: { texto: C.grisOscuro, fondo: "FFEEF0F2" },
  enviada: { texto: "FFFFFFFF", fondo: C.tinta },
  aprobada: { texto: "FF4D7C0F", fondo: "FFECF7DA" },
  rechazada: { texto: C.rojo, fondo: "FFFEE2E2" },
  retrasada: { texto: C.ambar, fondo: C.ambarFondo },
};

const PIE = "Limpieza de coches";
const VACIO = "—";
const CENTRO = { vertical: "middle", horizontal: "center" } as const;

// ---------------------------------------------------------------------------
// Celdas
// ---------------------------------------------------------------------------

/** Caracteres que un archivo de Excel (XML) no admite: de control y mitades sueltas de un emoji. */
// eslint-disable-next-line no-control-regex
const PROHIBIDOS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F￾￿]|\p{Cs}/gu;
/** Lo que cabe en una celda de Excel. */
const MAXIMO_CELDA = 32_767;

/** Excel lee «_x0041_» como «A»: el guion bajo se escapa para que se vea lo que se escribió. */
const ESCAPE_EXCEL = /_(?=x[0-9a-f]{4}_)/gi;

const limpiar = (texto: string) => texto.replace(/\r\n?/g, "\n").replace(PROHIBIDOS, "").slice(0, MAXIMO_CELDA).replace(ESCAPE_EXCEL, "_x005F_");

/**
 * Texto escrito por una persona (nombres y comentarios). Se guarda como cadena, nunca como
 * fórmula, aunque empiece por «=», «+», «-» o «@»; y con formato Texto, para que tampoco lo
 * sea si alguien entra en la celda y pulsa Intro.
 */
function ponerTexto(celda: ExcelJS.Cell, texto: string) {
  celda.value = limpiar(texto);
  celda.numFmt = "@";
}

/**
 * Fecha de Excel de un día de calendario y una hora de reloj. Excel no guarda zona horaria,
 * y ExcelJS escribe los números UTC de la fecha que recibe: se le da el reloj de Ámsterdam
 * como si fuera UTC y así no lo mueve la zona del ordenador.
 */
function fechaExcel(dia: string, hora = "00:00") {
  const [a, m, d] = dia.split("-").map(Number);
  const [h, min] = hora.split(":").map(Number);
  return new Date(Date.UTC(a, m - 1, d, h, min));
}

function ponerFirma(quien: ExcelJS.Cell, cuando: ExcelJS.Cell, firma: Firma | null) {
  ponerTexto(quien, firma ? firma.autor : VACIO);
  cuando.alignment = CENTRO;
  if (!firma) {
    cuando.value = VACIO;
    return;
  }
  const instante = new Date(firma.fecha);
  cuando.value = fechaExcel(diaEnAmsterdam(instante), horaEnAmsterdam(instante));
  cuando.numFmt = "dd/mm/yyyy hh:mm";
}

function celdaEstado(celda: ExcelJS.Cell, estado: keyof typeof COLOR_ESTADO, texto: string) {
  celda.value = texto;
  celda.font = { ...F, size: 10, bold: true, color: { argb: COLOR_ESTADO[estado].texto } };
  celda.fill = relleno(COLOR_ESTADO[estado].fondo);
  celda.alignment = CENTRO;
}

/** Alto de una fila con textos que se parten: `[texto, letras por línea]` de cada columna ancha. */
const alto = (minimo: number, textos: [string, number][]) =>
  Math.min(
    409, // el máximo de Excel
    Math.max(minimo, ...textos.map(([texto, ancho]) => texto.split("\n").reduce((s, l) => s + Math.max(1, Math.ceil(l.length / ancho)), 0) * 18 + 6)),
  );

// ---------------------------------------------------------------------------
// Hojas
// ---------------------------------------------------------------------------

/** «Diciembre de 2026 · hecho el lunes 14 de diciembre de 2026 a las 10:32 · por …», bajo el título de cada hoja. */
const subtitulo = ({ mes, fecha, autor }: InformeMes) => {
  const dia = diaEnAmsterdam(fecha);
  const quien = limpiar(autor).trim();
  return `${conMayuscula(mesEnFrase(mes))}  ·  hecho el ${fechaLarga(dia)} de ${dia.slice(0, 4)} a las ${horaEnAmsterdam(fecha)}${quien ? `  ·  por ${quien}` : ""}`;
};

const COLUMNAS: { campo: keyof Cuenta; titulo: string }[] = [
  { campo: "tocaban", titulo: "Tocaban" },
  { campo: "aprobadas", titulo: "Aprobadas" },
  { campo: "enviadas", titulo: "Enviadas" },
  { campo: "pendientes", titulo: "Pendientes" },
  { campo: "rechazadas", titulo: "Rechazadas" },
  { campo: "retrasadas", titulo: "Retrasadas" },
];
const COLOR_CUENTA: Partial<Record<keyof Cuenta, string>> = { rechazadas: C.rojo, retrasadas: C.ambar };

const NOTAS = [
  "Tocaban: las limpiezas del mes, una por coche y martes. Son la suma de aprobadas, enviadas (por revisar), pendientes y rechazadas.",
  "Retrasadas: las pendientes o rechazadas cuyo martes ya ha pasado. Ya están contadas en su estado.",
];

function hojaResumen(wb: ExcelJS.Workbook, informe: InformeMes, logo?: string) {
  const ws = wb.addWorksheet("Resumen", { properties: { tabColor: { argb: C.lima } }, views: [{ showGridLines: false }] });
  preparar(ws, false, PIE);
  const n = COLUMNAS.length + 1;
  ws.columns = [{ width: 30 }, ...COLUMNAS.map(() => ({ width: 15 }))];
  cabecera(wb, ws, n, "Limpieza de coches", subtitulo(informe), logo);

  const { total: t } = informe;
  const segun = (cuantas: number, color: string) => (cuantas ? { color, barra: color } : { color: C.limaOscuro, barra: C.lima });
  filaTarjetas(ws, INICIO + 1, [
    { etiqueta: "COCHES", valor: informe.coches.length, pie: "con limpiezas", color: C.tinta, barra: C.lima },
    { etiqueta: "TOCABAN", valor: t.tocaban, pie: "en el mes", color: C.tinta, barra: C.lima },
    { etiqueta: "APROBADAS", valor: t.aprobadas, pie: `de ${t.tocaban}`, color: C.limaOscuro, barra: C.lima },
    { etiqueta: "ENVIADAS", valor: t.enviadas, pie: "por revisar", color: C.grisOscuro, barra: C.gris },
    { etiqueta: "PENDIENTES", valor: t.pendientes, pie: "sin enviar", color: C.grisOscuro, barra: C.gris },
    { etiqueta: "RECHAZADAS", valor: t.rechazadas, pie: "por corregir", ...segun(t.rechazadas, C.rojo) },
    { etiqueta: "RETRASADAS", valor: t.retrasadas, pie: "martes pasado", ...segun(t.retrasadas, C.ambar) },
  ]);

  let fila = INICIO + 5;
  titulo(ws, fila, "Por coche", n);
  filaCabecera(ws, ++fila, ["Coche", ...COLUMNAS.map((c) => c.titulo)]);
  const numeros = (r: ExcelJS.Row, cuenta: Cuenta, negrita: boolean) =>
    COLUMNAS.forEach(({ campo }, i) => {
      const celda = r.getCell(i + 2);
      const color = (cuenta[campo] && COLOR_CUENTA[campo]) || C.texto;
      celda.value = cuenta[campo];
      celda.numFmt = "#,##0";
      celda.alignment = CENTRO;
      celda.font = { ...F, size: 10, bold: negrita || color !== C.texto, color: { argb: color } };
    });
  informe.coches.forEach((c, i) => {
    const r = ws.getRow(++fila);
    ponerTexto(r.getCell(1), c.coche);
    r.getCell(1).font = { ...F, size: 10, bold: true, color: { argb: C.texto } };
    r.getCell(1).alignment = { vertical: "middle", wrapText: true, indent: 1 };
    numeros(r, c, false);
    estiloFila(r, n, i % 2 === 1);
    r.height = alto(22, [[c.coche, 26]]);
  });

  const r = ws.getRow(++fila);
  r.getCell(1).value = "Total";
  r.getCell(1).font = { ...F, size: 10, bold: true, color: { argb: C.texto } };
  r.getCell(1).alignment = { vertical: "middle", indent: 1 };
  numeros(r, informe.total, true);
  for (let c = 1; c <= n; c++) r.getCell(c).border = { top: linea(C.tinta, "medium") };
  r.height = 24;

  fila += 1;
  for (const nota of NOTAS) {
    ws.mergeCells(++fila, 1, fila, n);
    const celda = ws.getCell(fila, 1);
    celda.value = nota;
    celda.font = { ...F, size: 9, color: { argb: C.gris } };
    celda.alignment = { vertical: "middle", wrapText: true, indent: 1 };
    ws.getRow(fila).height = 30;
  }
}

const DETALLE = [
  { titulo: "Coche", ancho: 26 },
  { titulo: "Martes", ancho: 14 },
  { titulo: "Estado", ancho: 14 },
  { titulo: "Retrasada", ancho: 13 },
  { titulo: "Limpió", ancho: 26 },
  { titulo: "Enviada el", ancho: 19 },
  { titulo: "Revisó", ancho: 26 },
  { titulo: "Revisada el", ancho: 19 },
  { titulo: "Comentario", ancho: 50 },
] as const;
const CENTRADAS: readonly string[] = ["Martes", "Estado", "Retrasada", "Enviada el", "Revisada el"];

function hojaDetalle(wb: ExcelJS.Workbook, informe: InformeMes, logo?: string) {
  const ws = wb.addWorksheet("Detalle", { properties: { tabColor: { argb: C.tinta } } });
  preparar(ws, true, PIE);
  const n = DETALLE.length;
  ws.columns = DETALLE.map((c) => ({ width: c.ancho }));
  cabecera(wb, ws, n, "Cada limpieza", subtitulo(informe), logo);
  filaCabecera(
    ws,
    INICIO,
    DETALLE.map((c) => c.titulo),
    (i) => CENTRADAS.includes(DETALLE[i].titulo),
  );
  ws.views = [{ state: "frozen", ySplit: INICIO, xSplit: 1, showGridLines: false }];
  ws.autoFilter = { from: { row: INICIO, column: 1 }, to: { row: INICIO + Math.max(1, informe.detalle.length), column: n } };
  ws.pageSetup.printTitlesRow = `${INICIO}:${INICIO}`;

  informe.detalle.forEach((f, i) => {
    const r = ws.getRow(INICIO + 1 + i);
    const [coche, martes, estado, retrasada, limpio, enviadaEl, reviso, revisadaEl, comentario] = DETALLE.map((_, c) => r.getCell(c + 1));
    ponerTexto(coche, f.coche);
    coche.font = { ...F, size: 10, bold: true, color: { argb: C.texto } };
    coche.alignment = { vertical: "middle", wrapText: true, indent: 1 };
    martes.value = fechaExcel(f.semana);
    martes.numFmt = "dd/mm/yyyy";
    martes.alignment = CENTRO;
    ponerFirma(limpio, enviadaEl, f.limpio);
    ponerFirma(reviso, revisadaEl, f.reviso);
    ponerTexto(comentario, f.comentario);
    for (const celda of [limpio, reviso, comentario]) celda.alignment = { vertical: "middle", wrapText: true, indent: 1 };
    retrasada.value = "No";
    retrasada.alignment = CENTRO;
    estiloFila(r, n, i % 2 === 1);
    // Después de la cebra: llevan su propio fondo
    celdaEstado(estado, f.estado, DISTINTIVOS[f.estado].nombre);
    if (f.retrasada) celdaEstado(retrasada, "retrasada", "Sí");
    r.height = alto(22, [
      [f.coche, 22],
      [f.limpio?.autor ?? "", 22],
      [f.reviso?.autor ?? "", 22],
      [f.comentario, 44],
    ]);
  });
}

/** Genera el Excel de un mes. `logo`: el de la marca en PNG (data URL) para la banda de arriba. */
export async function crearExcelLimpieza(informe: InformeMes, logo?: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Verdnatura · Limpieza";
  wb.created = informe.fecha;
  wb.title = `Limpieza de coches, ${mesEnFrase(informe.mes)}`;
  hojaResumen(wb, informe, logo);
  hojaDetalle(wb, informe, logo);
  return wb.xlsx.writeBuffer();
}
