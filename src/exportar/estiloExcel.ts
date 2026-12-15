import type ExcelJS from "exceljs";
import { PROPORCION_LOGO } from "./marca";

// Aspecto común de los Excel de la app, con la imagen de verdnatura.es: banda negra con
// el logo, Poppins y el verde lima de la marca. Lo usan el stock del almacén (excel.ts) y
// el informe de Limpieza (src/limpieza/excel.ts). Solo importa los tipos de ExcelJS: la
// librería la carga quien crea el libro.

export const argb = (hex: string) => `FF${hex.replace("#", "").toUpperCase()}`;

/** Colores de la marca (los de verdnatura.es) y de los avisos. */
export const C = {
  tinta: "FF1A1A1A",
  lima: "FF8CC63F",
  limaOscuro: "FF5A8A1F",
  gris: "FF747A87",
  grisOscuro: "FF3D3D3D",
  cebra: "FFF8F8F8",
  borde: "FFE0DEDE",
  fondoTarjeta: "FFF8F8F8",
  texto: "FF1A1A1A",
  rojo: "FFB91C1C",
  ambar: "FFB45309",
  ambarFondo: "FFFEF3C7",
};

/** Poppins, la letra de la web; si el ordenador no la tiene, Excel pone una sin remates parecida. */
export const F = { name: "Poppins", family: 2 } as const;
/** Filas que ocupa la banda negra de arriba, más una de aire: el contenido empieza en la siguiente. */
export const INICIO = 5;
export const relleno = (color: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb: color } });
export const linea = (color = C.borde, style: ExcelJS.BorderStyle = "thin"): Partial<ExcelJS.Border> => ({ style, color: { argb: color } });

/**
 * Banda negra de arriba en las `columnas` primeras columnas, como el pie de la
 * web: el logo (fila 1), el título (fila 2) y de qué y cuándo es (fila 3, en lima).
 */
export function cabecera(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, columnas: number, titulo: string, subtitulo: string, logo?: string) {
  for (let fila = 1; fila <= 3; fila++) {
    ws.mergeCells(fila, 1, fila, columnas);
    for (let c = 1; c <= columnas; c++) ws.getCell(fila, c).fill = relleno(C.tinta);
  }
  const t = ws.getCell(2, 1);
  t.value = titulo;
  t.font = { ...F, size: 18, bold: true, color: { argb: "FFFFFFFF" } };
  t.alignment = { vertical: "middle", indent: 1 };
  const s = ws.getCell(3, 1);
  s.value = subtitulo;
  s.font = { ...F, size: 9, color: { argb: C.lima } };
  s.alignment = { vertical: "top", indent: 1 };
  ws.getRow(1).height = 34;
  ws.getRow(2).height = 28;
  ws.getRow(3).height = 22;
  ws.getRow(4).height = 10;
  if (logo) {
    const imagen = wb.addImage({ base64: logo.replace(/^data:image\/\w+;base64,/, ""), extension: "png" });
    const alto = 24;
    ws.addImage(imagen, { tl: { col: 0.12, row: 0.22 }, ext: { width: Math.round(alto * PROPORCION_LOGO), height: alto }, editAs: "absolute" });
  } else {
    const l = ws.getCell(1, 1);
    l.value = "Verdnatura";
    l.font = { ...F, size: 14, bold: true, italic: true, color: { argb: C.lima } };
    l.alignment = { vertical: "bottom", indent: 1 };
  }
}

/** Hoja lista para imprimir en A4. `pie`: de qué es el informe, abajo a la izquierda en el papel. */
export function preparar(ws: ExcelJS.Worksheet, horizontal: boolean, pie: string) {
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: horizontal ? "landscape" : "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.25 },
  };
  ws.headerFooter.oddFooter = `&L&8Verdnatura · ${pie}&R&8Página &P de &N`;
  ws.properties.defaultRowHeight = 18;
}

/** Fila de cabecera de tabla: verde con letras blancas. Por defecto, la primera columna a la izquierda y el resto centradas. */
export function filaCabecera(ws: ExcelJS.Worksheet, fila: number, textos: string[], centrada: (i: number) => boolean = (i) => i > 0) {
  const r = ws.getRow(fila);
  textos.forEach((texto, i) => {
    const celda = r.getCell(i + 1);
    celda.value = texto;
    celda.font = { ...F, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    celda.fill = relleno(C.tinta);
    celda.alignment = { vertical: "middle", horizontal: centrada(i) ? "center" : "left", indent: centrada(i) ? 0 : 1, wrapText: true };
    celda.border = { bottom: linea(C.tinta) };
  });
  r.height = 24;
}

/** Fila de datos con cebra suave y raya fina debajo. */
export function estiloFila(r: ExcelJS.Row, columnas: number, par: boolean, primeraColumna = 1) {
  for (let c = primeraColumna; c < primeraColumna + columnas; c++) {
    const celda = r.getCell(c);
    celda.font = { ...F, size: 10, color: { argb: C.texto }, ...celda.font };
    celda.alignment = { vertical: "middle", wrapText: true, ...celda.alignment };
    celda.border = { bottom: linea() };
    if (par) celda.fill = relleno(C.cebra);
  }
}

/** Título de un apartado dentro de una hoja, con la raya lima debajo. */
export function titulo(ws: ExcelJS.Worksheet, fila: number, texto: string, columnas: number) {
  ws.mergeCells(fila, 1, fila, columnas);
  const celda = ws.getCell(fila, 1);
  celda.value = texto;
  celda.font = { ...F, size: 13, bold: true, color: { argb: C.tinta } };
  celda.alignment = { vertical: "bottom" };
  for (let c = 1; c <= columnas; c++) ws.getCell(fila, c).border = { bottom: linea(C.lima, "medium") };
  ws.getRow(fila).height = 26;
}

/** Tarjeta de la hoja de resumen: etiqueta, número grande y pie, con una barra de color arriba. */
export type Tarjeta = { etiqueta: string; valor: number; pie: string; color: string; barra: string };

/** Una fila de tarjetas (ocupa tres filas desde `fila`), una por columna. */
export function filaTarjetas(ws: ExcelJS.Worksheet, fila: number, tarjetas: Tarjeta[]) {
  tarjetas.forEach((t, i) => {
    const col = i + 1;
    const [a, b, c] = [ws.getCell(fila, col), ws.getCell(fila + 1, col), ws.getCell(fila + 2, col)];
    a.value = t.etiqueta;
    a.font = { ...F, size: 8, bold: true, color: { argb: C.gris } };
    b.value = t.valor;
    b.font = { ...F, size: 24, bold: true, color: { argb: t.color } };
    b.numFmt = "#,##0";
    c.value = t.pie;
    c.font = { ...F, size: 9, color: { argb: C.gris } };
    for (const celda of [a, b, c]) {
      celda.fill = relleno(C.fondoTarjeta);
      celda.alignment = { vertical: "middle", horizontal: "center" };
      celda.border = { left: linea("FFFFFFFF", "medium"), right: linea("FFFFFFFF", "medium") };
    }
    a.border = { ...a.border, top: linea(t.barra, "thick") };
  });
  ws.getRow(fila).height = 22;
  ws.getRow(fila + 1).height = 36;
  ws.getRow(fila + 2).height = 20;
}
