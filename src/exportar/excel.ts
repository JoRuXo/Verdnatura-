import ExcelJS from "exceljs";
import { ETIQUETA_ESTADO, SIN_CATEGORIA, categoriaZona, fechaLarga, tinte, type Informe } from "./informe";
import { argb, C, cabecera, estiloFila, F, filaCabecera, filaTarjetas, INICIO, linea, preparar, relleno, titulo } from "./estiloExcel";
import type { Estado } from "@/articulos/modelo";

// Excel del stock con la imagen de verdnatura.es: banda negra con el logo,
// Poppins y el verde lima de la marca. Una hoja de resumen con los números
// clave y los avisos, otra con cada artículo (foto, total, estado, dónde está)
// y otra por zonas, con cada zona en su color del mapa. Listo para imprimir en A4.
// El aspecto (colores, banda con el logo, tablas) está en estiloExcel.ts.

const COLOR_ESTADO: Record<Estado, { texto: string; fondo: string }> = {
  ok: { texto: "FF4D7C0F", fondo: "FFECF7DA" },
  "bajo-minimo": { texto: "FFB91C1C", fondo: "FFFEE2E2" },
  "sin-stock": { texto: "FF3D3D3D", fondo: "FFEEF0F2" },
};

/** Texto del pie de las hojas impresas. */
const PIE = "Stock del almacén";

/** «Nave Holland · lunes, 27 de octubre de 2026 a las 10:32 · por …», bajo el título de cada hoja. */
const subtitulo = (informe: Informe) => `Nave Holland  ·  ${fechaLarga(informe.fecha)}${informe.autor ? `  ·  por ${informe.autor}` : ""}`;

function celdaEstado(celda: ExcelJS.Cell, estado: Estado) {
  celda.value = ETIQUETA_ESTADO[estado];
  celda.font = { ...F, size: 10, bold: true, color: { argb: COLOR_ESTADO[estado].texto } };
  celda.fill = relleno(COLOR_ESTADO[estado].fondo);
  celda.alignment = { vertical: "middle", horizontal: "center" };
}

function hojaResumen(wb: ExcelJS.Workbook, informe: Informe, logo?: string) {
  const ws = wb.addWorksheet("Resumen", { properties: { tabColor: { argb: C.lima } }, views: [{ showGridLines: false }] });
  preparar(ws, false, PIE);
  ws.columns = [{ width: 30 }, { width: 17 }, { width: 17 }, { width: 17 }, { width: 17 }];
  cabecera(wb, ws, 5, "Stock del almacén", subtitulo(informe), logo);

  const { resumen: r } = informe;
  const tarjetas = [
    { etiqueta: "ARTÍCULOS", valor: r.articulos, pie: "en el catálogo", color: C.tinta, barra: C.lima },
    { etiqueta: "CON STOCK", valor: r.conStock, pie: `de ${r.articulos}`, color: C.limaOscuro, barra: C.lima },
    { etiqueta: "ZONAS OCUPADAS", valor: r.zonasOcupadas, pie: "con algo dentro", color: C.grisOscuro, barra: C.gris },
    {
      etiqueta: "BAJO MÍNIMO",
      valor: r.bajoMinimo,
      pie: r.bajoMinimo ? "hay que reponer" : "todo en orden",
      color: r.bajoMinimo ? C.rojo : C.limaOscuro,
      barra: r.bajoMinimo ? C.rojo : C.lima,
    },
    {
      etiqueta: "SIN UBICAR",
      valor: r.sinUbicar,
      pie: r.sinUbicar ? "colocar en el mapa" : "todo colocado",
      color: r.sinUbicar ? C.ambar : C.limaOscuro,
      barra: r.sinUbicar ? C.ambar : C.lima,
    },
  ];
  filaTarjetas(ws, INICIO + 1, tarjetas);

  let fila = INICIO + 5;
  titulo(ws, fila, "Por categoría", 5);
  fila += 1;
  filaCabecera(ws, fila, ["Categoría", "Artículos", "Con stock", "Bajo mínimo", "Sin ubicar"]);
  informe.categorias.forEach((c, i) => {
    const r = ws.getRow(++fila);
    r.values = [c.categoria, c.articulos, c.conStock, c.bajoMinimo, c.sinUbicar];
    estiloFila(r, 5, i % 2 === 1);
    r.getCell(1).font = { ...F, size: 10, bold: true, color: { argb: C.texto } };
    r.getCell(1).alignment = { vertical: "middle", indent: 1 };
    for (let col = 2; col <= 5; col++) r.getCell(col).alignment = { vertical: "middle", horizontal: "center" };
    if (c.bajoMinimo) r.getCell(4).font = { ...F, size: 10, bold: true, color: { argb: C.rojo } };
    if (c.sinUbicar) r.getCell(5).font = { ...F, size: 10, bold: true, color: { argb: C.ambar } };
    r.height = 20;
  });
  if (!informe.categorias.length) ws.getCell(++fila, 1).value = "No hay artículos en el catálogo.";

  fila += 2;
  titulo(ws, fila, "Avisos", 5);
  const bajos = informe.articulos.filter((f) => f.estado === "bajo-minimo");
  const sinUbicar = informe.articulos.filter((f) => f.sinUbicar > 0);
  if (!bajos.length && !sinUbicar.length) {
    const celda = ws.getCell(++fila, 1);
    ws.mergeCells(fila, 1, fila, 5);
    celda.value = "✓  Todo en orden: ningún artículo está por debajo de su mínimo y todo está colocado en el mapa.";
    celda.font = { ...F, size: 10, color: { argb: "FF15803D" } };
    celda.fill = relleno("FFF0FDF4");
    celda.alignment = { vertical: "middle", indent: 1 };
    ws.getRow(fila).height = 24;
  }
  if (bajos.length) {
    fila += 1;
    filaCabecera(ws, fila, ["Por debajo del mínimo", "Categoría", "Hay", "Mínimo", "Faltan"]);
    bajos.forEach((f, i) => {
      const r = ws.getRow(++fila);
      r.values = [f.articulo.nombre, f.articulo.categoria || SIN_CATEGORIA, f.total, f.articulo.stockMinimo, (f.articulo.stockMinimo ?? 0) - f.total];
      estiloFila(r, 5, i % 2 === 1);
      r.getCell(1).alignment = { vertical: "middle", indent: 1 };
      for (let col = 2; col <= 5; col++) r.getCell(col).alignment = { vertical: "middle", horizontal: "center" };
      r.getCell(5).font = { ...F, size: 10, bold: true, color: { argb: C.rojo } };
    });
  }
  if (sinUbicar.length) {
    fila += bajos.length ? 2 : 1;
    filaCabecera(ws, fila, ["Con cantidades sin ubicar", "Categoría", "Sin ubicar", "Unidad", ""]);
    sinUbicar.forEach((f, i) => {
      const r = ws.getRow(++fila);
      r.values = [f.articulo.nombre, f.articulo.categoria || SIN_CATEGORIA, f.sinUbicar, f.articulo.unidad, ""];
      estiloFila(r, 5, i % 2 === 1);
      r.getCell(1).alignment = { vertical: "middle", indent: 1 };
      for (let col = 2; col <= 4; col++) r.getCell(col).alignment = { vertical: "middle", horizontal: "center" };
      r.getCell(3).font = { ...F, size: 10, bold: true, color: { argb: C.ambar } };
    });
  }
}

function hojaArticulos(wb: ExcelJS.Workbook, informe: Informe, fotos: Map<string, string>, logo?: string) {
  const ws = wb.addWorksheet("Por artículo", { properties: { tabColor: { argb: C.tinta } } });
  preparar(ws, true, PIE);
  const conFotos = fotos.size > 0;
  const columnas = [
    ...(conFotos ? [{ titulo: "Foto", ancho: 10 }] : []),
    { titulo: "Artículo", ancho: 30 },
    { titulo: "Categoría", ancho: 16 },
    { titulo: "Total", ancho: 9 },
    { titulo: "Unidad", ancho: 11 },
    { titulo: "Mínimo", ancho: 9 },
    { titulo: "Estado", ancho: 13 },
    { titulo: "Dónde está", ancho: 30 },
    { titulo: "Características", ancho: 34 },
    { titulo: "Descripción", ancho: 40 },
  ];
  ws.columns = columnas.map((c) => ({ width: c.ancho }));
  const n = columnas.length;
  const col = (titulo: string) => columnas.findIndex((c) => c.titulo === titulo) + 1;
  cabecera(wb, ws, n, "Stock por artículo", subtitulo(informe), logo);
  const CENTRADAS = ["Foto", "Total", "Unidad", "Mínimo", "Estado"];
  filaCabecera(ws, INICIO, columnas.map((c) => c.titulo), (i) => CENTRADAS.includes(columnas[i].titulo));
  ws.views = [{ state: "frozen", ySplit: INICIO, xSplit: col("Artículo"), showGridLines: false }];
  ws.autoFilter = { from: { row: INICIO, column: col("Artículo") }, to: { row: INICIO, column: n } };
  ws.pageSetup.printTitlesRow = `${INICIO}:${INICIO}`;

  informe.articulos.forEach((f, i) => {
    const filaN = INICIO + 1 + i;
    const r = ws.getRow(filaN);
    const a = f.articulo;
    r.getCell(col("Artículo")).value = a.nombre;
    r.getCell(col("Categoría")).value = a.categoria || SIN_CATEGORIA;
    r.getCell(col("Total")).value = f.total;
    r.getCell(col("Unidad")).value = a.unidad;
    r.getCell(col("Mínimo")).value = a.stockMinimo ?? "—";

    const donde: ExcelJS.RichText[] = [];
    f.zonas.forEach((z, j) => {
      if (j) donde.push({ text: "\n" });
      donde.push({ text: `${z.zona.nombre}  `, font: { ...F, size: 10 } }, { text: String(z.cantidad), font: { ...F, size: 10, bold: true } });
    });
    if (f.sinUbicar) {
      if (donde.length) donde.push({ text: "\n" });
      donde.push({ text: `Sin ubicar  ${f.sinUbicar}`, font: { ...F, size: 10, bold: true, color: { argb: C.ambar } } });
    }
    r.getCell(col("Dónde está")).value = donde.length ? { richText: donde } : "—";

    const caracteristicas: ExcelJS.RichText[] = [];
    a.caracteristicas.forEach((c, j) => {
      if (j) caracteristicas.push({ text: "\n" });
      caracteristicas.push(
        { text: c.nombre ? `${c.nombre}: ` : "", font: { ...F, size: 10, color: { argb: C.gris } } },
        { text: c.valor, font: { ...F, size: 10 } },
      );
    });
    r.getCell(col("Características")).value = caracteristicas.length ? { richText: caracteristicas } : "";
    r.getCell(col("Descripción")).value = a.descripcion;

    estiloFila(r, n, i % 2 === 1);
    r.getCell(col("Artículo")).font = { ...F, size: 11, bold: true, color: { argb: C.texto } };
    r.getCell(col("Artículo")).alignment = { vertical: "middle", wrapText: true, indent: 1 };
    r.getCell(col("Categoría")).font = { ...F, size: 10, color: { argb: C.gris } };
    const totalCelda = r.getCell(col("Total"));
    totalCelda.font = { ...F, size: 12, bold: true, color: { argb: C.texto } };
    totalCelda.numFmt = "#,##0";
    for (const t of ["Total", "Unidad", "Mínimo"]) r.getCell(col(t)).alignment = { vertical: "middle", horizontal: "center" };
    celdaEstado(r.getCell(col("Estado")), f.estado);

    const lineas = Math.max(f.zonas.length + (f.sinUbicar ? 1 : 0), a.caracteristicas.length, Math.ceil(a.descripcion.length / 45), 1);
    r.height = Math.max(conFotos ? 54 : 22, lineas * 14 + 8);

    const foto = fotos.get(a.id);
    if (foto) {
      const imagen = wb.addImage({ base64: foto.replace(/^data:image\/\w+;base64,/, ""), extension: "jpeg" });
      ws.addImage(imagen, { tl: { col: 0.1, row: filaN - 1 + 0.06 }, ext: { width: 64, height: 64 }, editAs: "oneCell" });
    }
  });

  const pie = ws.getCell(INICIO + 1 + informe.articulos.length + 1, col("Artículo"));
  pie.value = `${informe.articulos.length} artículos`;
  pie.font = { ...F, size: 9, italic: true, color: { argb: C.gris } };
}

function hojaZonas(wb: ExcelJS.Workbook, informe: Informe, logo?: string) {
  const ws = wb.addWorksheet("Por zona", { properties: { tabColor: { argb: C.gris } }, views: [{ showGridLines: false }] });
  preparar(ws, true, PIE);
  ws.columns = [{ width: 36 }, { width: 18 }, { width: 12 }, { width: 13 }, { width: 44 }];
  cabecera(wb, ws, 5, "Stock por zona", subtitulo(informe), logo);

  let fila = INICIO;
  if (!informe.zonas.length) ws.getCell(fila, 1).value = "No hay nada apuntado en ninguna zona.";
  for (const g of informe.zonas) {
    const color = g.zona ? argb(g.zona.color) : C.ambar;
    const fondo = g.zona ? argb(tinte(g.zona.color)) : C.ambarFondo;

    ws.mergeCells(fila, 1, fila, 5);
    const cab = ws.getCell(fila, 1);
    const articulos = g.filas.length === 1 ? "1 artículo" : `${g.filas.length} artículos`;
    const categoria = g.zona ? categoriaZona(g.zona) : "";
    cab.value = {
      richText: [
        { text: "●  ", font: { ...F, size: 13, color: { argb: color } } },
        { text: g.zona ? g.zona.nombre : "Sin ubicar", font: { ...F, size: 12, bold: true, color: { argb: C.texto } } },
        {
          text: g.zona ? `     ${categoria ? `${categoria}  ·  ` : ""}${articulos}` : `     zona borrada del mapa  ·  ${articulos}`,
          font: { ...F, size: 10, color: { argb: C.gris } },
        },
      ],
    };
    cab.alignment = { vertical: "middle", indent: 1 };
    for (let c = 1; c <= 5; c++) ws.getCell(fila, c).fill = relleno(fondo);
    cab.border = { left: linea(color, "thick") };
    ws.getRow(fila).height = 26;

    fila += 1;
    ["Artículo", "Categoría", "Cantidad", "Unidad", "Nota"].forEach((t, i) => {
      const celda = ws.getCell(fila, i + 1);
      celda.value = t;
      celda.font = { ...F, size: 9, bold: true, color: { argb: C.gris } };
      celda.alignment = { vertical: "middle", horizontal: i === 2 || i === 3 ? "center" : "left", indent: i === 0 ? 1 : 0 };
      celda.border = { bottom: linea(C.borde) };
    });
    ws.getRow(fila).height = 18;

    g.filas.forEach((x, i) => {
      const r = ws.getRow(++fila);
      r.values = [x.articulo.nombre, x.articulo.categoria || SIN_CATEGORIA, x.cantidad, x.articulo.unidad, x.nota];
      estiloFila(r, 5, i % 2 === 1);
      r.getCell(1).font = { ...F, size: 10, bold: true, color: { argb: C.texto } };
      r.getCell(1).alignment = { vertical: "middle", indent: 1, wrapText: true };
      r.getCell(2).font = { ...F, size: 10, color: { argb: C.gris } };
      r.getCell(3).font = { ...F, size: 11, bold: true, color: { argb: C.texto } };
      r.getCell(3).numFmt = "#,##0";
      r.getCell(3).alignment = { vertical: "middle", horizontal: "center" };
      r.getCell(4).alignment = { vertical: "middle", horizontal: "center" };
      r.height = 20;
    });
    fila += 2;
  }
}

/**
 * Genera el Excel. `fotos`: miniaturas por id de artículo (vacío = sin fotos);
 * `logo`: el logo de la marca en PNG (data URL) para la banda de arriba.
 */
export async function crearExcel(informe: Informe, fotos: Map<string, string> = new Map(), logo?: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Verdnatura · Stock";
  wb.created = informe.fecha;
  wb.title = "Stock del almacén";
  hojaResumen(wb, informe, logo);
  hojaArticulos(wb, informe, fotos, logo);
  hojaZonas(wb, informe, logo);
  return wb.xlsx.writeBuffer();
}
