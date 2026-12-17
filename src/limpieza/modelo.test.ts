import { describe, expect, it } from "vitest";
import {
  agruparPorMartes,
  DISTINTIVOS,
  aParams,
  cocheDeFila,
  mensaje,
  mensajeDeError,
  nombreDistintivo,
  pasoInicial,
  puntoDeFila,
  siguientePaso,
  textoQuedan,
  candidatosReasignar,
  distintivosHistorial,
  etiquetaPersona,
  eventoDeFila,
  fechaYHora,
  hayFiltros,
  leerFiltros,
  mesesHistorial,
  nombreMes,
  rangoMes,
  reasignarCambioLaLimpieza,
  resumenHistorial,
  sePuedeReasignar,
  textoEvento,
  tieneAccesoLimpieza,
  type Evento,
  type Persona,
  agruparSemana,
  cabeceraRevision,
  codigoDeError,
  colaRevision,
  comentarioValido,
  contenidoRevision,
  estadoRevision,
  esPropia,
  laRevisaOtro,
  mismaPersona,
  fotosDe,
  lineaCola,
  nombreFilaCola,
  posicionEnCola,
  siguienteEnCola,
  textoPorRevisar,
  textoSinFoto,
  cuando,
  cuandoConDia,
  deFila,
  diaEnAmsterdam,
  distintivosDe,
  enLista,
  ErrorLimpieza,
  esRetrasada,
  esSuya,
  estadoEnvio,
  esUuid,
  fechaLarga,
  fotoBorrada,
  fotoDeAntes,
  MAXIMO_INTENTOS,
  motivoSinPermiso,
  quedaPorReintentar,
  horaEnAmsterdam,
  MENSAJES,
  nombreFila,
  otroMartes,
  retrasadoDe,
  progreso,
  puntosDe,
  puntosQueFaltan,
  semanaActual,
  semanaDe,
  sePuedeEditar,
  textoFalta,
  type Limpieza,
  type Punto,
  type Resultado,
} from "./modelo";

// Datos inventados: Coche 1 a Coche 5; martes 8 de diciembre de 2026 (semana en curso).
const a = (iso: string) => new Date(iso);
const MIERCOLES_9 = a("2026-12-09T10:00:00Z");
const MARTES_8 = a("2026-12-08T10:00:00Z");
const JEFE = { id: "p-jefe", propietario: false };
const CREADOR = { id: "p-creador", propietario: true };

const punto = (id: string, nombre: string, o: Partial<Punto> = {}): Punto => ({
  id,
  nombre,
  nombreEn: "",
  zona: null,
  cocheId: null,
  pideFoto: false,
  orden: 0,
  activo: true,
  ...o,
});

const limpieza = (o: Partial<Limpieza> & { id: string }): Limpieza => ({
  cocheId: `c-${o.id}`,
  semana: "2026-12-08",
  estado: "pendiente",
  limpiadoPor: null,
  limpiadoEn: null,
  revisadoPor: null,
  revisadoEn: null,
  comentario: "",
  resultados: [],
  ...o,
  coche: { id: `c-${o.id}`, nombre: `Coche ${o.id}`, nombreEn: "", ilustracion: null, alias: "", orden: Number(o.id), activo: true, ...o.coche },
});

describe("el martes de la semana", () => {
  it.each([
    ["2026-12-07", "2026-12-08", "lunes"],
    ["2026-12-08", "2026-12-08", "martes"],
    ["2026-12-09", "2026-12-08", "miércoles"],
    ["2026-12-13", "2026-12-08", "domingo"],
    ["2026-12-14", "2026-12-15", "lunes siguiente"],
    ["2026-12-28", "2026-12-29", "lunes, a fin de año"],
    ["2027-01-03", "2026-12-29", "domingo, ya en el año nuevo"],
    ["2027-03-01", "2027-03-02", "lunes, a principio de mes"],
  ])("%s → %s (%s)", (dia, martes) => {
    expect(semanaDe(dia)).toBe(martes);
  });

  it("se calcula en hora de Ámsterdam, no en UTC: cerca de medianoche", () => {
    // Lunes 23:30 en UTC es ya martes 00:30 en Ámsterdam
    expect(semanaActual(a("2026-12-07T23:30:00Z"))).toBe("2026-12-08");
    // Domingo 23:30 en UTC es ya lunes en Ámsterdam: semana siguiente
    expect(semanaActual(a("2026-12-13T23:30:00Z"))).toBe("2026-12-15");
    // Domingo 22:30 en UTC sigue siendo domingo en Ámsterdam
    expect(semanaActual(a("2026-12-13T22:30:00Z"))).toBe("2026-12-08");
  });

  it("respeta el cambio de hora de primavera y de otoño", () => {
    // 29-03-2026: Ámsterdam pasa a UTC+2. 22:30 UTC del domingo ya es lunes 00:30
    expect(diaEnAmsterdam(a("2026-03-29T22:30:00Z"))).toBe("2026-03-30");
    expect(semanaActual(a("2026-03-29T22:30:00Z"))).toBe("2026-03-31");
    // 25-10-2026: vuelve a UTC+1. 22:30 UTC del domingo sigue siendo domingo
    expect(semanaActual(a("2026-10-25T22:30:00Z"))).toBe("2026-10-20");
    expect(semanaActual(a("2026-10-25T23:30:00Z"))).toBe("2026-10-27");
  });

  it("la hora sale en Ámsterdam y en 24 h", () => {
    expect(horaEnAmsterdam(a("2026-12-08T09:42:00Z"))).toBe("10:42");
    expect(horaEnAmsterdam(a("2026-07-07T08:42:00Z"))).toBe("10:42");
    expect(horaEnAmsterdam(a("2026-12-08T23:05:00Z"))).toBe("00:05");
  });
});

describe("«retrasada»", () => {
  const pendiente = { estado: "pendiente" as const, semana: "2026-12-08" };

  it("no lo es el lunes anterior ni el propio martes, hasta las 23:59 de Ámsterdam", () => {
    expect(esRetrasada(pendiente, a("2026-12-07T12:00:00Z"))).toBe(false);
    expect(esRetrasada(pendiente, MARTES_8)).toBe(false);
    expect(esRetrasada(pendiente, a("2026-12-08T22:59:00Z"))).toBe(false);
  });

  it("lo es en cuanto hoy, en Ámsterdam, es posterior a su martes", () => {
    expect(esRetrasada(pendiente, a("2026-12-08T23:00:00Z"))).toBe(true);
    expect(esRetrasada({ estado: "pendiente", semana: "2026-12-01" }, MARTES_8)).toBe(true);
    expect(esRetrasada({ estado: "rechazada", semana: "2026-12-01" }, MARTES_8)).toBe(true);
  });

  it("una enviada o una aprobada nunca está retrasada", () => {
    expect(esRetrasada({ estado: "enviada", semana: "2026-12-01" }, MARTES_8)).toBe(false);
    expect(esRetrasada({ estado: "aprobada", semana: "2026-12-01" }, MARTES_8)).toBe(false);
  });

  it("distintivos: la pendiente retrasada cambia «Pendiente» por «Retrasada»; la rechazada lleva los dos", () => {
    expect(distintivosDe(pendiente, MARTES_8)).toEqual(["pendiente"]);
    expect(distintivosDe({ estado: "pendiente", semana: "2026-12-01" }, MARTES_8)).toEqual(["retrasada"]);
    expect(distintivosDe({ estado: "rechazada", semana: "2026-12-08" }, MARTES_8)).toEqual(["rechazada"]);
    expect(distintivosDe({ estado: "rechazada", semana: "2026-12-01" }, MARTES_8)).toEqual(["rechazada", "retrasada"]);
    expect(distintivosDe({ estado: "enviada", semana: "2026-12-01" }, MARTES_8)).toEqual(["enviada"]);
  });
});

describe("fechas para leer", () => {
  it("el martes con su fecha", () => {
    expect(fechaLarga("2026-12-08")).toBe("martes 8 de diciembre");
    expect(fechaLarga("2026-12-01")).toBe("martes 1 de diciembre");
  });

  it("«hoy a las…» o la fecha, nunca «ayer»", () => {
    expect(cuando("2026-12-08T09:42:00Z", MARTES_8)).toBe("hoy a las 10:42");
    expect(cuando("2026-12-01T16:10:00Z", MARTES_8)).toBe("el 1 de diciembre a las 17:10");
    expect(cuando("2026-12-08T09:42:00Z", MIERCOLES_9)).toBe("el 8 de diciembre a las 10:42");
    expect(cuandoConDia("2026-12-08T11:05:00Z", MIERCOLES_9)).toBe("el martes 8 a las 12:05");
    expect(cuandoConDia("2026-12-08T11:05:00Z", MARTES_8)).toBe("hoy a las 12:05");
  });
});

describe("puntos de un coche", () => {
  const puntos = [
    punto("p-suelo", "Suelo", { orden: 3, pideFoto: true }),
    punto("p-asientos", "Asientos", { orden: 1 }),
    punto("p-propio", "Ruedas", { orden: 2, cocheId: "c-1" }),
    punto("p-otro", "Techo", { orden: 0, cocheId: "c-2" }),
    punto("p-baja", "Volante", { orden: 0, activo: false }),
  ];

  it("comunes y propios, en orden, sin los de otro coche ni los dados de baja", () => {
    expect(puntosDe("c-1", puntos).map((p) => p.nombre)).toEqual(["Asientos", "Ruedas", "Suelo"]);
    expect(puntosDe("c-3", puntos).map((p) => p.nombre)).toEqual(["Asientos", "Suelo"]);
  });

  it("un punto que pide foto no está hecho sin su foto", () => {
    const delCoche = puntosDe("c-1", puntos);
    const resultados: Resultado[] = [
      { puntoId: "p-asientos", hecho: true, rutaFoto: null },
      { puntoId: "p-suelo", hecho: true, rutaFoto: null },
    ];
    expect(progreso(delCoche, resultados)).toEqual({ hechos: 1, total: 3 });
    expect(puntosQueFaltan(delCoche, resultados).map((p) => p.nombre)).toEqual(["Ruedas", "Suelo"]);
    // Con la foto, sí
    const conFoto = [resultados[0], { puntoId: "p-suelo", hecho: true, rutaFoto: "x/1.jpg" }];
    expect(progreso(delCoche, conFoto)).toEqual({ hechos: 2, total: 3 });
    // Enviada o aprobada: se envió completa, aunque la foto ya se haya borrado
    expect(progreso(delCoche, resultados, true)).toEqual({ hechos: 2, total: 3 });
  });
});

describe("foto borrada a los 90 días", () => {
  const CRISTALES = punto("cristales", "Cristales", { pideFoto: true, actualizadoEn: "2026-07-01T10:00:00Z" });
  const VACIADA: Resultado = { puntoId: "cristales", hecho: true, rutaFoto: null, creadoEn: "2026-08-04T08:30:00Z", actualizadoEn: "2026-11-10T10:00:00Z" };
  const aprobada = { estado: "aprobada" as const, limpiadoEn: "2026-08-04T09:00:00Z" };
  const rechazada = { estado: "rechazada" as const, limpiadoEn: "2026-08-04T09:00:00Z" };

  it("aprobada: si el resultado cambió 90 días después de enviarla, solo pudo ser el borrado", () => {
    expect(fotoBorrada(aprobada, CRISTALES, VACIADA)).toBe(true);
    // También si el punto ya no pide foto o está dado de baja
    expect(fotoBorrada(aprobada, { ...CRISTALES, pideFoto: false, activo: false }, VACIADA)).toBe(true);
  });

  it("aprobada: un punto que no pedía foto cuando se hizo no dice que se borró", () => {
    const sinPedirla = { ...VACIADA, actualizadoEn: "2026-08-04T08:30:00Z" };
    expect(fotoBorrada(aprobada, { ...CRISTALES, actualizadoEn: "2026-12-01T10:00:00Z" }, sinPedirla)).toBe(false);
  });

  it("con su foto o sin hacer, no", () => {
    expect(fotoBorrada(aprobada, CRISTALES, { ...VACIADA, rutaFoto: "l/1.jpg" })).toBe(false);
    expect(fotoBorrada(aprobada, CRISTALES, { ...VACIADA, hecho: false })).toBe(false);
    expect(fotoBorrada(aprobada, CRISTALES, undefined)).toBe(false);
  });

  it("rechazada o pendiente antigua: sí, si el punto ya pedía foto cuando cambió el resultado", () => {
    expect(fotoBorrada(rechazada, CRISTALES, VACIADA)).toBe(true);
    expect(fotoBorrada({ estado: "pendiente", limpiadoEn: null }, CRISTALES, VACIADA)).toBe(true);
    // El punto se cambió después (quizá entonces empezó a pedir foto): no se puede saber
    expect(fotoBorrada(rechazada, { ...CRISTALES, actualizadoEn: "2026-11-20T10:00:00Z" }, VACIADA)).toBe(false);
    expect(fotoBorrada(rechazada, { ...CRISTALES, pideFoto: false }, VACIADA)).toBe(false);
    // Cambió a los pocos días: no pudo ser el borrado
    expect(fotoBorrada(rechazada, CRISTALES, { ...VACIADA, actualizadoEn: "2026-08-06T10:00:00Z" })).toBe(false);
  });

  it("si faltan las fechas (recién guardado), no se afirma nada", () => {
    for (const l of [aprobada, rechazada]) expect(fotoBorrada(l, CRISTALES, { puntoId: "cristales", hecho: true, rutaFoto: null })).toBe(false);
  });
});

describe("qué falta", () => {
  it("con uno, con dos y con más, en el orden de la lista", () => {
    expect(textoFalta([])).toBe("");
    expect(textoFalta([punto("1", "Cristales", { pideFoto: true })])).toBe("Falta: la foto de Cristales.");
    expect(textoFalta([punto("1", "Volante"), punto("2", "Cristales", { pideFoto: true })])).toBe(
      "Faltan: Volante y la foto de Cristales.",
    );
    expect(enLista(["Asientos", "Volante", "Suelo"])).toBe("Asientos, Volante y Suelo");
  });
});

describe("paso a paso: por dónde se empieza y qué toca después", () => {
  const puntos = [punto("a", "Asientos"), punto("b", "Ruedas"), punto("c", "Cristales"), punto("d", "Suelo")];
  const hechos =
    (...ids: string[]) =>
    (p: Punto) =>
      ids.includes(p.id);

  it("se empieza en el primero sin hacer; sin nada por hacer o devuelta por el jefe, en el repaso", () => {
    expect(pasoInicial("pendiente", puntos, hechos())).toBe("a");
    expect(pasoInicial("pendiente", puntos, hechos("a", "c"))).toBe("b");
    expect(pasoInicial("pendiente", puntos, hechos("a", "b", "c", "d"))).toBeNull();
    expect(pasoInicial("pendiente", [], hechos())).toBeNull();
    expect(pasoInicial("rechazada", puntos, hechos("a"))).toBeNull();
  });

  it("después toca el siguiente sin hacer; si detrás no queda ninguno, el repaso (aunque falte uno de antes)", () => {
    expect(siguientePaso(puntos, "a", hechos("a"))).toBe("b");
    expect(siguientePaso(puntos, "a", hechos("a", "b"))).toBe("c");
    expect(siguientePaso(puntos, "d", hechos("a", "d"))).toBeNull();
  });
});

describe("textos en inglés (por defecto, español)", () => {
  const cristales = punto("2", "Cristales", { pideFoto: true, nombreEn: "Windows" });

  it("fechas, meses y horas", () => {
    expect(fechaLarga("2026-12-08", "en")).toBe("Tuesday 8 December");
    expect(cuando("2026-12-08T09:42:00Z", MARTES_8, "en")).toBe("today at 10:42");
    expect(cuando("2026-12-01T16:10:00Z", MARTES_8, "en")).toBe("on 1 December at 17:10");
    expect(cuandoConDia("2026-12-08T11:05:00Z", MIERCOLES_9, "en")).toBe("on Tuesday 8 at 12:05");
    expect(fechaYHora("2026-12-08T09:42:00Z", MIERCOLES_9, "en")).toBe("8 December, 10:42");
    expect(nombreMes("2026-12", "en")).toBe("December 2026");
  });

  it("qué falta, con el nombre en inglés; si no lo tiene, sale el español", () => {
    expect(textoFalta([cristales], "en")).toBe("Missing: the photo of Windows.");
    expect(textoFalta([punto("1", "Volante"), cristales], "en")).toBe("Missing: Volante and the photo of Windows.");
    expect(textoFalta([cristales])).toBe("Falta: la foto de Cristales.");
  });

  it("estado, fila, cuántos quedan y errores", () => {
    const l = limpieza({ id: "2", semana: "2026-12-01", estado: "rechazada", coche: { id: "c-2", nombre: "Coche 2", nombreEn: "Vehicle 2", ilustracion: null, alias: "", orden: 2, activo: true } });
    expect(nombreFila(l, 1, 5, MARTES_8, "en")).toBe("Vehicle 2, Needs fixing, Late, Tuesday 1 December");
    expect(nombreDistintivo("enviada")).toBe("Enviada");
    expect(nombreDistintivo("enviada", "en")).toBe("Sent");
    expect([textoQuedan(1), textoQuedan(3), textoQuedan(1, "en")]).toEqual(["Te queda 1", "Te quedan 3", "1 left"]);
    expect(mensajeDeError({ hint: "incompleta" }, "en")).toBe("Some steps or photos are missing. Check them and try again.");
    expect(mensaje("sin_puntos")).toBe(MENSAJES.sin_puntos);
    const sinRed = { editable: true, enLinea: false, guardando: false, puntos: [cristales], resultados: [] };
    expect(estadoEnvio(sinRed, "en").texto).toBe("No connection. You can send it when the network is back.");
  });

  it("ningún error se queda sin traducir", () => {
    for (const codigo of Object.keys(MENSAJES) as (keyof typeof MENSAJES)[]) expect(mensaje(codigo, "en")).not.toBe(MENSAJES[codigo]);
  });
});

describe("foto de antes de la devolución", () => {
  const cristales = punto("p-2", "Cristales", { pideFoto: true });
  const devuelta = { estado: "rechazada", revisadoEn: "2026-12-08T11:05:00Z" } as const;
  const foto = (actualizadoEn?: string): Resultado => ({ puntoId: "p-2", hecho: true, rutaFoto: "l-1/a.jpg", actualizadoEn });

  it("lo es si se guardó antes de que el jefe la devolviera; la repetida después, no", () => {
    expect(fotoDeAntes(devuelta, cristales, foto("2026-12-08T09:42:00Z"))).toBe(true);
    expect(fotoDeAntes(devuelta, cristales, foto("2026-12-08T11:20:00Z"))).toBe(false);
  });

  it("no lo es la recién guardada (sin fecha), un punto sin foto ni una limpieza que no está devuelta", () => {
    expect(fotoDeAntes(devuelta, cristales, foto())).toBe(false);
    expect(fotoDeAntes(devuelta, punto("p-1", "Asientos"), { ...foto("2026-12-08T09:42:00Z"), rutaFoto: null })).toBe(false);
    expect(fotoDeAntes(devuelta, cristales, { ...foto("2026-12-08T09:42:00Z"), rutaFoto: null })).toBe(false);
    expect(fotoDeAntes({ estado: "pendiente", revisadoEn: null }, cristales, foto("2026-12-08T09:42:00Z"))).toBe(false);
  });

  it("sigue valiendo para enviar", () => {
    const o = { editable: true, enLinea: true, guardando: false, puntos: [cristales], resultados: [foto("2026-12-08T09:42:00Z")] };
    expect(estadoEnvio(o).puede).toBe(true);
  });
});

describe("el mismo coche de dos martes", () => {
  it("la de otro martes dice cuál; la de este, nada", () => {
    expect(otroMartes({ semana: "2026-12-01" }, MARTES_8)).toBe("Martes 1 de diciembre");
    expect(retrasadoDe({ semana: "2026-12-01" }, MARTES_8)).toBe("Retrasado · Martes 1 de diciembre");
    expect(retrasadoDe({ semana: "2026-12-01" }, MARTES_8, "en")).toBe("Late · Tuesday 1 December");
    expect([otroMartes({ semana: "2026-12-08" }, MARTES_8), retrasadoDe({ semana: "2026-12-08" }, MARTES_8)]).toEqual(["", ""]);
  });
});

describe("cuándo se puede enviar", () => {
  const puntos = [punto("p-1", "Asientos"), punto("p-2", "Cristales", { pideFoto: true })];
  const completo: Resultado[] = [
    { puntoId: "p-1", hecho: true, rutaFoto: null },
    { puntoId: "p-2", hecho: true, rutaFoto: "l-1/foto.jpg" },
  ];
  const base = { editable: true, enLinea: true, guardando: false, puntos, resultados: completo };

  it("con todo hecho, sí", () => {
    expect(estadoEnvio(base)).toEqual({ puede: true, bloqueo: null, texto: "" });
  });

  it("si falta algo, no, y dice qué", () => {
    const r = estadoEnvio({ ...base, resultados: [completo[0]] });
    expect(r.puede).toBe(false);
    expect(r.texto).toBe("Falta: la foto de Cristales.");
    expect(estadoEnvio({ ...base, resultados: [] }).texto).toBe("Faltan: Asientos y la foto de Cristales.");
  });

  it("marcado pero sin la foto que pide, no", () => {
    expect(estadoEnvio({ ...base, resultados: [completo[0], { puntoId: "p-2", hecho: true, rutaFoto: "  " }] }).puede).toBe(false);
  });

  it("mientras se guarda algo, sin conexión o sin puntos, no", () => {
    expect(estadoEnvio({ ...base, guardando: true })).toMatchObject({ puede: false, texto: "Guardando…" });
    expect(estadoEnvio({ ...base, enLinea: false })).toMatchObject({ puede: false, bloqueo: "sin-conexion" });
    expect(estadoEnvio({ ...base, puntos: [], resultados: [] })).toMatchObject({ puede: false, texto: MENSAJES.sin_puntos });
  });

  it("enviada, aprobada o de otra persona: solo lectura", () => {
    expect(estadoEnvio({ ...base, editable: false })).toMatchObject({ puede: false, bloqueo: "solo-lectura" });
  });

  it("«suya» es sin enviar todavía o enviada por quien mira; solo se edita pendiente o rechazada", () => {
    expect(esSuya({ limpiadoPor: null }, "yo")).toBe(true);
    expect(esSuya({ limpiadoPor: "yo" }, "yo")).toBe(true);
    expect(esSuya({ limpiadoPor: "otra" }, "yo")).toBe(false);
    expect(sePuedeEditar({ estado: "rechazada", limpiadoPor: "yo" }, "yo")).toBe(true);
    expect(sePuedeEditar({ estado: "rechazada", limpiadoPor: "otra" }, "yo")).toBe(false);
    expect(sePuedeEditar({ estado: "enviada", limpiadoPor: "yo" }, "yo")).toBe(false);
    expect(sePuedeEditar({ estado: "aprobada", limpiadoPor: "yo" }, "yo")).toBe(false);
  });
});

describe("Esta semana", () => {
  const lista = [
    limpieza({ id: "4" }),
    limpieza({ id: "1", estado: "enviada", limpiadoEn: "2026-12-08T09:42:00Z" }),
    limpieza({ id: "2", semana: "2026-12-01" }),
    limpieza({ id: "3", estado: "rechazada", comentario: "Los cristales siguen sucios" }),
    limpieza({ id: "5", estado: "aprobada" }),
    limpieza({ id: "6", estado: "rechazada", semana: "2026-11-24" }),
    limpieza({ id: "7", estado: "aprobada", semana: "2026-12-01" }),
    limpieza({ id: "8", coche: { id: "c-8", nombre: "Coche 8", nombreEn: "", ilustracion: null, alias: "", orden: 8, activo: false } }),
    limpieza({ id: "9", estado: "enviada", semana: "2026-12-01" }),
  ];

  it("por hacer: rechazadas, luego pendientes, las más antiguas primero", () => {
    const g = agruparSemana(lista, MARTES_8);
    expect(g.porHacer.map((l) => l.coche.nombre)).toEqual(["Coche 6", "Coche 3", "Coche 2", "Coche 4"]);
    expect(g.enviadas.map((l) => l.coche.nombre)).toEqual(["Coche 1"]);
    expect(g.aprobadas.map((l) => l.coche.nombre)).toEqual(["Coche 5"]);
  });

  it("las enviadas y aprobadas de otras semanas no salen; las de coches de baja sin enviar, tampoco (D6)", () => {
    const g = agruparSemana(lista, MARTES_8);
    const nombres = [...g.porHacer, ...g.enviadas, ...g.aprobadas].map((l) => l.coche.nombre);
    expect(nombres).not.toContain("Coche 7");
    expect(nombres).not.toContain("Coche 8");
    expect(nombres).not.toContain("Coche 9");
  });

  it("resumen de este martes: enviadas y aprobadas cuentan como limpias", () => {
    const g = agruparSemana(lista, MARTES_8);
    expect(g.semana).toBe("2026-12-08");
    expect({ limpios: g.limpios, total: g.total }).toEqual({ limpios: 2, total: 4 });
  });

  it("nombre accesible de la fila: estado, fecha si no es de esta semana y progreso", () => {
    expect(nombreFila(lista[2], 1, 5, MARTES_8)).toBe("Coche 2, Retrasado, Martes 1 de diciembre, Seguir: 1 de 5");
    expect(nombreFila(lista[0], 0, 5, MARTES_8)).toBe("Coche 4");
    expect(nombreFila(lista[5], 5, 5, MARTES_8)).toBe("Coche 6, Hay que corregir, Retrasado, Martes 24 de noviembre");
  });
});

describe("filas de la base de datos", () => {
  it("una limpieza con su coche y sus resultados", () => {
    const l = deFila({
      id: "l-1",
      coche_id: "c-1",
      semana: "2026-12-08",
      estado: "rechazada",
      limpiado_por: "p-1",
      limpiado_en: "2026-12-08T09:42:00Z",
      revisado_por: "p-2",
      revisado_en: "2026-12-08T11:05:00Z",
      comentario: "Los cristales siguen sucios",
      created_at: "",
      updated_at: "",
      coches: { id: "c-1", nombre: "Coche 1", nombre_en: "Vehicle 1", ilustracion: "carretilla", alias: "C-01", orden: 1, activo: true },
      limpieza_resultados: [{ limpieza_id: "l-1", punto_id: "p-1", hecho: true, ruta_foto: "l-1/a.jpg", foto_en: "2026-12-08T09:29:00Z", created_at: "2026-12-08T09:30:00Z", updated_at: "2026-12-08T09:31:00Z" }],
    });
    expect(l.estado).toBe("rechazada");
    expect(l.coche).toEqual({ id: "c-1", nombre: "Coche 1", nombreEn: "Vehicle 1", ilustracion: "carretilla", alias: "C-01", orden: 1, activo: true });
    expect(l.resultados).toEqual([{ puntoId: "p-1", hecho: true, rutaFoto: "l-1/a.jpg", creadoEn: "2026-12-08T09:30:00Z", actualizadoEn: "2026-12-08T09:31:00Z" }]);
  });

  it("un punto con su nombre en inglés y su zona; una zona o un dibujo que la app no conoce se quedan en nada", () => {
    const fila = { id: "p-1", coche_id: null, nombre: "Ruedas", nombre_en: "Wheels", zona: "ruedas", pide_foto: false, orden: 1, activo: true, created_at: "", updated_at: "" };
    expect(puntoDeFila(fila)).toMatchObject({ nombre: "Ruedas", nombreEn: "Wheels", zona: "ruedas" });
    expect(puntoDeFila({ ...fila, zona: "alas" }).zona).toBeNull();
    expect(cocheDeFila({ id: "c-1", nombre: "Coche 1", nombre_en: "", ilustracion: "avion", alias: "", orden: 1, activo: true }).ilustracion).toBeNull();
  });

  it("un id mal escrito en la dirección no es un uuid", () => {
    expect(esUuid("abc")).toBe(false);
    expect(esUuid("2b6e5c1a-1111-4a4a-9b9b-0123456789ab")).toBe(true);
  });
});

describe("errores traducidos (TEXTOS §8)", () => {
  it("manda el HINT de la base de datos", () => {
    expect(codigoDeError({ hint: "incompleta", code: "P0001", message: "No se puede enviar: …" })).toBe("incompleta");
    expect(codigoDeError({ hint: "no_suya", code: "P0001" })).toBe("no_suya");
    expect(codigoDeError({ hint: "cerrada" })).toBe("cerrada");
  });

  it("sin HINT, el SQLSTATE: 42501 es falta de permiso y 23514 depende de la restricción", () => {
    expect(codigoDeError({ code: "42501", message: "new row violates row-level security policy" })).toBe("sin_permiso");
    expect(codigoDeError({ code: "23514", message: 'violates check constraint "limpiezas_rechazo_con_comentario"' })).toBe("sin_comentario");
    expect(codigoDeError({ code: "23514", message: 'violates check constraint "limpiezas_nadie_se_revisa"' })).toBe("propia");
    expect(codigoDeError({ code: "23514", message: "otra" })).toBe("desconocido");
  });

  it("Storage: 415 es el formato y 413 el tamaño", () => {
    expect(codigoDeError({ status: 415, message: "invalid" })).toBe("formato_foto");
    expect(codigoDeError({ statusCode: "413", message: "too big" })).toBe("tamano_foto");
  });

  it("Storage: status y statusCode se miran por separado", () => {
    expect(codigoDeError({ status: 400, statusCode: "413", message: "Payload" })).toBe("tamano_foto");
    expect(codigoDeError({ status: 400, statusCode: "415", message: "invalid" })).toBe("formato_foto");
  });

  it("Storage o RLS que niegan (403 o «row-level security») son falta de permiso, no algo que reintentar", () => {
    expect(codigoDeError({ status: 403, message: "Unauthorized" })).toBe("sin_permiso");
    expect(codigoDeError({ status: 400, statusCode: "403", message: "Unauthorized" })).toBe("sin_permiso");
    expect(codigoDeError({ statusCode: "400", message: "new row violates row-level security policy" })).toBe("sin_permiso");
  });

  it("sin red, «sin conexión»; lo demás, «desconocido»; los de la app, su código", () => {
    expect(codigoDeError(new TypeError("Failed to fetch"))).toBe("sin_conexion");
    expect(codigoDeError({ message: "TypeError: Load failed" })).toBe("sin_conexion");
    expect(codigoDeError(new Error("cualquier cosa"))).toBe("desconocido");
    expect(codigoDeError(null)).toBe("desconocido");
    expect(codigoDeError(new ErrorLimpieza("formato_foto"))).toBe("formato_foto");
  });

  it("nunca se enseña el texto de la base de datos", () => {
    const e = { hint: "incompleta", message: "No se puede enviar: faltan puntos por marcar o fotos por hacer (Volante)" };
    expect(MENSAJES[codigoDeError(e)]).toBe("Faltan puntos o fotos por completar. Revísalos y vuelve a intentarlo.");
  });
});

describe("reintentos y motivo de una negativa", () => {
  it("sin red se reintenta siempre; un fallo desconocido, solo hasta el máximo; lo demás, nunca", () => {
    expect(quedaPorReintentar("sin_conexion", 10)).toBe(true);
    expect(quedaPorReintentar("desconocido", 1)).toBe(true);
    expect(quedaPorReintentar("desconocido", MAXIMO_INTENTOS)).toBe(false);
    expect(quedaPorReintentar("sin_permiso", 1)).toBe(false);
    expect(quedaPorReintentar("cerrada", 1)).toBe(false);
  });

  it("en la ficha: de otra persona, ya enviada o, si no, falta de permiso (TEXTOS §8, nota 1)", () => {
    expect(motivoSinPermiso({ estado: "pendiente", limpiadoPor: "otra" }, "yo", "ficha")).toBe("no_suya");
    expect(motivoSinPermiso({ estado: "enviada", limpiadoPor: "yo" }, "yo", "ficha")).toBe("no_pendiente");
    expect(motivoSinPermiso({ estado: "aprobada", limpiadoPor: "yo" }, "yo", "ficha")).toBe("no_pendiente");
    expect(motivoSinPermiso({ estado: "pendiente", limpiadoPor: null }, "yo", "ficha")).toBe("sin_permiso");
    expect(motivoSinPermiso(null, "yo", "ficha")).toBe("sin_permiso");
  });

  it("en la revisión: si ya no está enviada, otro la ha revisado", () => {
    expect(motivoSinPermiso({ estado: "aprobada", limpiadoPor: "otra" }, "yo", "revision")).toBe("ya_revisada");
    expect(motivoSinPermiso({ estado: "enviada", limpiadoPor: "otra" }, "yo", "revision")).toBe("sin_permiso");
  });

  it("en la revisión: si sigue enviada pero es otro envío, se ha vuelto a enviar", () => {
    const l = { estado: "enviada" as const, limpiadoPor: "otra", limpiadoEn: "2026-12-08T09:42:00.123456+00:00" };
    expect(motivoSinPermiso(l, "yo", "revision", { limpiadoEn: "2026-12-08T09:42:00.123456+00:00" })).toBe("sin_permiso");
    expect(motivoSinPermiso(l, "yo", "revision", { limpiadoEn: "2026-12-08T08:00:00.5+00:00" })).toBe("reenviada");
  });
});

describe("cola de revisión (DISENO §4.1)", () => {
  const enviada = (id: string, semana: string, limpiadoEn: string, limpiadoPor = "p-empleado", o: Partial<Limpieza> = {}) =>
    limpieza({ id, semana, estado: "enviada", limpiadoPor, limpiadoEn, ...o });

  it("solo las enviadas, de la más antigua a la más reciente; las del propio jefe, aparte", () => {
    const lista = [
      enviada("1", "2026-12-08", "2026-12-08T09:42:00Z"),
      enviada("4", "2026-12-08", "2026-12-08T08:00:00Z", "p-jefe"),
      enviada("2", "2026-12-01", "2026-12-01T16:10:00Z"),
      enviada("3", "2026-12-08", "2026-12-08T07:30:00Z"),
      limpieza({ id: "5", estado: "pendiente" }),
      limpieza({ id: "6", estado: "aprobada", limpiadoPor: "p-empleado", limpiadoEn: "2026-12-08T07:00:00Z" }),
    ];
    const { porRevisar, tuyas } = colaRevision(lista, JEFE);
    expect(porRevisar.map((l) => l.id)).toEqual(["2", "3", "1"]);
    expect(tuyas.map((l) => l.id)).toEqual(["4"]);
  });

  it("la cuenta del creador: las suyas, en su orden normal, con posición y siguiente; sin grupo aparte", () => {
    const lista = [
      enviada("1", "2026-12-08", "2026-12-08T09:42:00Z"),
      enviada("4", "2026-12-08", "2026-12-08T08:00:00Z", "p-creador"),
      enviada("2", "2026-12-01", "2026-12-01T16:10:00Z", "p-jefe"),
    ];
    const { porRevisar, tuyas } = colaRevision(lista, CREADOR);
    expect(porRevisar.map((l) => l.id)).toEqual(["2", "4", "1"]);
    expect(tuyas).toEqual([]);
    expect(posicionEnCola(porRevisar, "4")).toEqual({ n: 2, m: 3 });
    expect(siguienteEnCola(porRevisar, "2")).toBe("4");
    // En la fila se sabe que la limpió él
    expect(nombreFilaCola(porRevisar[1], CREADOR.id, MIERCOLES_9)).toMatch(/, tuya$/);
    // Recién aprobada (D3), la suya también sale de la cola
    expect(colaRevision(lista, CREADOR, new Set(["4"])).porRevisar.map((l) => l.id)).toEqual(["2", "1"]);
    // Para otro administrador, la del creador es una más y la suya sigue aparte
    const deOtro = colaRevision(lista, JEFE);
    expect(deOtro.porRevisar.map((l) => l.id)).toEqual(["4", "1"]);
    expect(deOtro.tuyas.map((l) => l.id)).toEqual(["2"]);
  });

  it("la revisa otro: solo si la limpió quien mira y no es la cuenta del creador", () => {
    expect(laRevisaOtro({ limpiadoPor: "p-jefe" }, JEFE)).toBe(true);
    expect(laRevisaOtro({ limpiadoPor: "p-empleado" }, JEFE)).toBe(false);
    expect(laRevisaOtro({ limpiadoPor: "p-creador" }, CREADOR)).toBe(false);
  });

  it("las aprobadas que aún se pueden deshacer (D3) ya no salen", () => {
    const lista = [enviada("1", "2026-12-08", "2026-12-08T09:00:00Z"), enviada("2", "2026-12-08", "2026-12-08T10:00:00Z")];
    expect(colaRevision(lista, JEFE, new Set(["1"])).porRevisar.map((l) => l.id)).toEqual(["2"]);
  });

  it("propia: la limpió quien mira (sin nadie que la enviara, no es de nadie)", () => {
    expect(esPropia({ limpiadoPor: "p-jefe" }, "p-jefe")).toBe(true);
    expect(esPropia({ limpiadoPor: "p-empleado" }, "p-jefe")).toBe(false);
    expect(esPropia({ limpiadoPor: null }, "p-jefe")).toBe(false);
  });

  it("posición «1 de 3» y la siguiente tras revisar: la de detrás o, si era la última, la primera que quede", () => {
    const cola = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(posicionEnCola(cola, "b")).toEqual({ n: 2, m: 3 });
    expect(posicionEnCola(cola, "x")).toBeNull();
    expect(siguienteEnCola(cola, "a")).toBe("b");
    expect(siguienteEnCola(cola, "c")).toBe("a");
    expect(siguienteEnCola([{ id: "a" }], "a")).toBeNull();
    expect(siguienteEnCola(cola, "x")).toBe("a");
  });

  it("textos de la fila: fotos en singular o plural, «hoy» y la fecha del martes", () => {
    const l = enviada("2", "2026-12-01", "2026-12-01T16:10:00Z", "p-empleado", {
      resultados: [
        { puntoId: "p1", hecho: true, rutaFoto: "x/1.jpg" },
        { puntoId: "p2", hecho: true, rutaFoto: null },
      ],
    });
    expect(fotosDe(l)).toBe(1);
    expect(lineaCola(l, MIERCOLES_9)).toBe("Enviada el 1 de diciembre a las 17:10 · 1 foto");
    expect(nombreFilaCola(l, "p-jefe", MIERCOLES_9)).toBe("Coche 2, martes 1 de diciembre, enviada el 1 de diciembre a las 17:10, 1 foto");
    const hoy = enviada("1", "2026-12-08", "2026-12-09T09:42:00Z", "p-jefe");
    expect(lineaCola(hoy, MIERCOLES_9)).toBe("Enviada hoy a las 10:42 · 0 fotos");
    expect(nombreFilaCola(hoy, "p-jefe", MIERCOLES_9)).toMatch(/, tuya$/);
  });

  it("aviso de Esta semana: «1 limpieza por revisar» y «3 limpiezas por revisar»", () => {
    expect(textoPorRevisar(1)).toBe("1 limpieza por revisar");
    expect(textoPorRevisar(3)).toBe("3 limpiezas por revisar");
  });
});

describe("revisión de un coche (DISENO §4.2)", () => {
  const PUNTOS = [
    punto("asientos", "Asientos", { orden: 1 }),
    punto("cristales", "Cristales", { orden: 3, pideFoto: true }),
    punto("suelo", "Suelo", { orden: 2, pideFoto: true, cocheId: "c-1" }),
    punto("volante", "Volante", { orden: 4 }),
    punto("ruedas", "Ruedas", { orden: 5, pideFoto: true, activo: false }),
    punto("maletero", "Maletero", { orden: 6, cocheId: "c-2" }),
  ];
  const resultados: Resultado[] = [
    { puntoId: "asientos", hecho: true, rutaFoto: null },
    { puntoId: "cristales", hecho: true, rutaFoto: "id/cristales.jpg" },
    { puntoId: "suelo", hecho: true, rutaFoto: "id/suelo.jpg" },
    { puntoId: "volante", hecho: true, rutaFoto: null },
    { puntoId: "ruedas", hecho: true, rutaFoto: "id/ruedas.jpg" },
  ];

  const deCoche1 = (rs: Resultado[], o: Partial<Limpieza> = {}) => limpieza({ id: "1", cocheId: "c-1", estado: "enviada", limpiadoEn: "2026-08-04T09:00:00Z", resultados: rs, ...o });

  it("una foto borrada a los 90 días va aparte: ni con las fotos ni con los puntos sin foto", () => {
    const fechas = { creadoEn: "2026-08-04T08:30:00Z", actualizadoEn: "2026-11-10T10:00:00Z" };
    const l = deCoche1(
      [
        { puntoId: "asientos", hecho: true, rutaFoto: null, creadoEn: "2026-08-04T08:20:00Z", actualizadoEn: "2026-08-04T08:20:00Z" },
        { puntoId: "cristales", hecho: true, rutaFoto: null, ...fechas },
        { puntoId: "ruedas", hecho: true, rutaFoto: null, ...fechas },
      ],
      { estado: "aprobada" },
    );
    const { fotos, borradas, sinFoto } = contenidoRevision(l, PUNTOS);
    expect(fotos).toEqual([]);
    expect(borradas.map((p) => p.nombre)).toEqual(["Cristales", "Ruedas"]);
    expect(textoSinFoto(sinFoto)).toBe("Puntos sin foto, hechos: Asientos.");
  });

  it("una foto por punto hecho con foto, en orden; uno dado de baja con resultado se sigue viendo (T4)", () => {
    const { fotos, sinFoto } = contenidoRevision(deCoche1(resultados), PUNTOS);
    expect(fotos.map((f) => [f.punto.nombre, f.ruta])).toEqual([
      ["Suelo", "id/suelo.jpg"],
      ["Cristales", "id/cristales.jpg"],
      ["Ruedas", "id/ruedas.jpg"],
    ]);
    expect(textoSinFoto(sinFoto)).toBe("Puntos sin foto, hechos: Asientos y Volante.");
    expect(textoSinFoto([PUNTOS[4]])).toBe("Puntos sin foto, hechos: Ruedas (punto ya no activo).");
    expect(textoSinFoto([])).toBe("");
  });

  it("no enseña puntos de otro coche ni puntos sin hacer", () => {
    const { fotos, sinFoto } = contenidoRevision(deCoche1([{ puntoId: "volante", hecho: false, rutaFoto: null }]), PUNTOS);
    expect(fotos).toEqual([]);
    expect(sinFoto).toEqual([]);
  });

  it("cabecera: martes, quién la limpió (si se sabe) y cuándo se envió", () => {
    const l = limpieza({ id: "2", semana: "2026-12-01", estado: "enviada", limpiadoPor: "p-empleado", limpiadoEn: "2026-12-01T16:10:00Z" });
    expect(cabeceraRevision(l, "Empleado de prueba", MIERCOLES_9)).toBe("Martes 1 de diciembre · Limpió: Empleado de prueba · Enviada el 1 de diciembre a las 17:10");
    expect(cabeceraRevision(l, "", MIERCOLES_9)).toBe("Martes 1 de diciembre · Enviada el 1 de diciembre a las 17:10");
  });

  it("aprobar y rechazar: nunca la propia, solo si está enviada y con red; en espera, tampoco", () => {
    const enviada = { estado: "enviada" as const, limpiadoPor: "p-empleado" };
    expect(estadoRevision({ l: enviada, yo: JEFE, enLinea: true, enEspera: false })).toEqual({ puede: true, bloqueo: null, texto: "" });
    expect(estadoRevision({ l: { ...enviada, limpiadoPor: "p-jefe" }, yo: JEFE, enLinea: true, enEspera: false })).toMatchObject({
      puede: false,
      bloqueo: "propia",
      texto: "La limpiaste tú. La tiene que revisar otro administrador.",
    });
    expect(estadoRevision({ l: enviada, yo: JEFE, enLinea: false, enEspera: false })).toMatchObject({ puede: false, bloqueo: "sin-conexion" });
    expect(estadoRevision({ l: { ...enviada, estado: "aprobada" }, yo: JEFE, enLinea: true, enEspera: false })).toMatchObject({
      puede: false,
      bloqueo: "revisada",
    });
    expect(estadoRevision({ l: enviada, yo: JEFE, enLinea: true, enEspera: true })).toMatchObject({ puede: false, bloqueo: "en-espera" });
  });

  it("la cuenta del creador revisa las suyas: se avisa sin bloquear; sin red, en espera o ya revisada manda su motivo", () => {
    const suya = { estado: "enviada" as const, limpiadoPor: "p-creador" };
    const con = (o: object) => estadoRevision({ l: suya, yo: CREADOR, enLinea: true, enEspera: false, ...o });
    expect(con({})).toEqual({
      puede: true,
      bloqueo: null,
      texto: "La limpiaste tú. Al revisarla, el historial dirá que la limpió y la revisó la misma persona.",
    });
    expect(con({ enLinea: false })).toEqual({ puede: false, bloqueo: "sin-conexion", texto: "Sin conexión. Podrás revisarla cuando vuelva la red." });
    expect(con({ enEspera: true })).toEqual({ puede: false, bloqueo: "en-espera", texto: "Aprobada. Se guarda en unos segundos." });
    expect(con({ l: { ...suya, estado: "aprobada" } })).toMatchObject({ puede: false, bloqueo: "revisada" });
    // Las de otra persona, sin aviso
    expect(con({ l: { ...suya, limpiadoPor: "p-empleado" } })).toEqual({ puede: true, bloqueo: null, texto: "" });
  });

  it("el comentario de un rechazo no puede ser solo espacios", () => {
    expect(comentarioValido("   \n ")).toBe(false);
    expect(comentarioValido(" Repasar el volante ")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("historial de Limpieza (DISENO §6)", () => {
  const evento = (id: number, accion: Evento["accion"], fecha: string, o: Partial<Evento> = {}): Evento => ({
    id,
    limpiezaId: "l-1",
    accion,
    autor: accion === "enviada" ? "Empleado de prueba" : "Jefe de prueba",
    comentario: "",
    fecha,
    ...o,
  });

  it("la limpió y la revisó la misma persona: por id y solo mientras está aprobada o rechazada", () => {
    const suya = { limpiadoPor: "p-creador", revisadoPor: "p-creador" };
    expect(mismaPersona({ ...suya, estado: "aprobada" })).toBe(true);
    expect(mismaPersona({ ...suya, estado: "rechazada" })).toBe(true);
    expect(mismaPersona({ ...suya, estado: "aprobada", revisadoPor: "p-jefe" })).toBe(false);
    // Rechazada y vuelta a enviar: ya no tiene revisor
    expect(mismaPersona({ ...suya, estado: "enviada", revisadoPor: null })).toBe(false);
    expect(mismaPersona({ ...suya, estado: "enviada" })).toBe(false);
    expect(mismaPersona({ estado: "aprobada", limpiadoPor: null, revisadoPor: null })).toBe(false);
  });

  it("lee los eventos de la base de datos y descarta una acción que no conoce", () => {
    const fila = { id: 7, limpieza_id: "l-1", coche_nombre: "Coche 1", semana: "2026-12-08", accion: "reasignada", autor: "Jefe de prueba", comentario: "Reasignada de A a B", fecha: "2026-12-08T10:00:00Z" };
    expect(eventoDeFila(fila)).toEqual({ id: 7, limpiezaId: "l-1", accion: "reasignada", autor: "Jefe de prueba", comentario: "Reasignada de A a B", fecha: "2026-12-08T10:00:00Z" });
    expect(eventoDeFila({ ...fila, accion: "otra" })).toBeNull();
  });

  it("fechas del historial: «hoy, 10:42» o «8 de diciembre, 10:42», en hora de Ámsterdam", () => {
    expect(fechaYHora("2026-12-08T09:42:00Z", MARTES_8)).toBe("hoy, 10:42");
    expect(fechaYHora("2026-12-08T09:42:00Z", MIERCOLES_9)).toBe("8 de diciembre, 10:42");
    // 23:30 UTC del día 8 ya es día 9 en Ámsterdam
    expect(fechaYHora("2026-12-08T23:30:00Z", a("2026-12-20T10:00:00Z"))).toBe("9 de diciembre, 00:30");
    expect(textoEvento(evento(1, "enviada", "2026-12-08T09:42:00Z"), MIERCOLES_9)).toBe("Enviada · Empleado de prueba · 8 de diciembre, 10:42");
    expect(textoEvento(evento(2, "aprobada", "2026-12-08T11:05:00Z", { autor: " " }), MIERCOLES_9)).toBe("Aprobada · Sin nombre · 8 de diciembre, 12:05");
  });

  it("aprobada: quién la limpió y quién la revisó, sin comentario", () => {
    const r = resumenHistorial({ estado: "aprobada", comentario: "" }, [
      evento(2, "aprobada", "2026-12-08T11:05:00Z"),
      evento(1, "enviada", "2026-12-08T09:42:00Z"),
    ]);
    expect(r.limpio?.id).toBe(1);
    expect(r.reviso?.id).toBe(2);
    expect(r).toMatchObject({ sinRevisar: false, comentario: "", reasignada: false });
    expect(r.eventos.map((e) => e.id)).toEqual([1, 2]);
  });

  it("rechazada: el comentario del rechazo; reenviada, queda «sin revisar» y el rechazo, en los eventos", () => {
    const enviada = evento(1, "enviada", "2026-12-08T09:42:00Z");
    const rechazo = evento(2, "rechazada", "2026-12-08T11:05:00Z", { comentario: "Los cristales siguen sucios" });
    const rechazada = resumenHistorial({ estado: "rechazada", comentario: "Los cristales siguen sucios" }, [enviada, rechazo]);
    expect(rechazada).toMatchObject({ comentario: "Los cristales siguen sucios", sinRevisar: false });
    expect(rechazada.reviso?.id).toBe(2);
    // Si la fila ya no trae el comentario, se toma el del evento
    expect(resumenHistorial({ estado: "rechazada", comentario: "" }, [enviada, rechazo]).comentario).toBe("Los cristales siguen sucios");

    const reenvio = evento(3, "enviada", "2026-12-09T08:00:00Z");
    const reenviada = resumenHistorial({ estado: "enviada", comentario: "" }, [enviada, rechazo, reenvio]);
    expect(reenviada.limpio?.id).toBe(3);
    expect(reenviada).toMatchObject({ reviso: null, sinRevisar: true, comentario: "" });
  });

  it("pendiente sin eventos: ni «Limpió» ni «Revisó»", () => {
    expect(resumenHistorial({ estado: "pendiente", comentario: "" }, [])).toMatchObject({ limpio: null, reviso: null, sinRevisar: false, comentario: "", reasignada: false });
  });

  it("reasignada (M5): lleva su distintivo detrás de los de su estado", () => {
    const r = resumenHistorial({ estado: "rechazada", comentario: "Repasar" }, [
      evento(1, "enviada", "2026-12-01T09:00:00Z"),
      evento(2, "rechazada", "2026-12-01T12:00:00Z", { comentario: "Repasar" }),
      evento(3, "reasignada", "2026-12-08T09:00:00Z", { comentario: "Reasignada de Empleado A a Empleado B" }),
    ]);
    expect(r.reasignada).toBe(true);
    // La reasignación no es una revisión: «Revisó» sigue siendo el rechazo
    expect(r.reviso?.id).toBe(2);
    expect(distintivosHistorial({ estado: "rechazada", semana: "2026-12-01" }, r.reasignada, MARTES_8)).toEqual(["rechazada", "retrasada", "reasignada"]);
    expect(distintivosHistorial({ estado: "aprobada", semana: "2026-12-08" }, false, MARTES_8)).toEqual(["aprobada"]);
    expect(DISTINTIVOS.reasignada.nombre).toBe("Reasignada");
  });

  it("agrupa por martes, del más reciente al más antiguo, y dentro por el orden de los coches", () => {
    const grupos = agruparPorMartes([
      limpieza({ id: "2", semana: "2026-12-01" }),
      limpieza({ id: "3", semana: "2026-12-08" }),
      limpieza({ id: "1", semana: "2026-12-08" }),
    ]);
    expect(grupos.map((g) => [g.semana, g.limpiezas.map((l) => l.id)])).toEqual([
      ["2026-12-08", ["1", "3"]],
      ["2026-12-01", ["2"]],
    ]);
  });

  it("meses: el de cada limpieza es el de su martes; del actual hacia atrás hasta la primera", () => {
    expect(rangoMes("2026-12")).toEqual({ desde: "2026-12-01", hasta: "2027-01-01" });
    expect(rangoMes("2026-02")).toEqual({ desde: "2026-02-01", hasta: "2026-03-01" });
    expect(nombreMes("2026-12")).toBe("Diciembre 2026");
    expect(mesesHistorial("2026-10-27", MARTES_8)).toEqual(["2026-12", "2026-11", "2026-10"]);
    expect(mesesHistorial(null, MARTES_8)).toEqual(["2026-12"]);
    expect(mesesHistorial("2026-12-08", MARTES_8)).toEqual(["2026-12"]);
    // Un mes de la dirección que no está en la lista se añade en su sitio; uno mal escrito, no
    expect(mesesHistorial("2026-11-03", MARTES_8, "2025-06")).toEqual(["2026-12", "2026-11", "2025-06"]);
    expect(mesesHistorial("2026-11-03", MARTES_8, "2025-13")).toEqual(["2026-12", "2026-11"]);
    // Cambio de año
    expect(mesesHistorial("2026-11-24", a("2027-01-05T10:00:00Z"))).toEqual(["2027-01", "2026-12", "2026-11"]);
  });

  it("filtros en la dirección: lo que no vale se ignora; los de por defecto no se escriben", () => {
    expect(leerFiltros(new URLSearchParams(""), MARTES_8)).toEqual({ coche: null, mes: "2026-12", estado: null });
    expect(leerFiltros(new URLSearchParams("coche=2b6e5c1a-1111-4a4a-9b9b-000000000002&mes=2026-11&estado=rechazada"), MARTES_8)).toEqual({ coche: "2b6e5c1a-1111-4a4a-9b9b-000000000002", mes: "2026-11", estado: "rechazada" });
    expect(leerFiltros(new URLSearchParams("mes=noviembre&estado=retrasada"), MARTES_8)).toEqual({ coche: null, mes: "2026-12", estado: null });
    // Un coche que no es un uuid daría error en la base de datos: se ignora
    expect(leerFiltros(new URLSearchParams("coche=c-2"), MARTES_8).coche).toBeNull();
    expect(aParams({ coche: null, mes: "2026-12", estado: null }, MARTES_8).toString()).toBe("");
    expect(aParams({ coche: "c-2", mes: "2026-11", estado: "aprobada" }, MARTES_8).toString()).toBe("coche=c-2&mes=2026-11&estado=aprobada");
    expect(hayFiltros({ coche: null, mes: "2026-12", estado: null }, MARTES_8)).toBe(false);
    expect(hayFiltros({ coche: null, mes: "2026-11", estado: null }, MARTES_8)).toBe(true);
    expect(hayFiltros({ coche: null, mes: "2026-12", estado: "enviada" }, MARTES_8)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("reasignar una rechazada (M5)", () => {
  const persona = (id: string, rol: string, activo = true, nombre = `Persona ${id}`): Persona => ({ id, nombre, rol, activo });
  const rechazada = { estado: "rechazada" as const, limpiadoPor: "p-antiguo", revisadoPor: "p-jefe" };

  it("tiene acceso quien está activo con rol limpieza o admin (como persona_en_limpieza())", () => {
    expect(tieneAccesoLimpieza(persona("a", "limpieza"))).toBe(true);
    expect(tieneAccesoLimpieza(persona("a", "admin"))).toBe(true);
    expect(tieneAccesoLimpieza(persona("a", "equipo"))).toBe(false);
    expect(tieneAccesoLimpieza(persona("a", "limpieza", false))).toBe(false);
    expect(tieneAccesoLimpieza(undefined)).toBe(false);
  });

  it("se ofrece al jefe si quien la hizo está de baja, cambió de rol o ya no tiene perfil", () => {
    expect(sePuedeReasignar(rechazada, "admin", [persona("p-antiguo", "limpieza", false)])).toBe(true);
    expect(sePuedeReasignar(rechazada, "admin", [persona("p-antiguo", "equipo")])).toBe(true);
    expect(sePuedeReasignar(rechazada, "admin", [])).toBe(true);
  });

  it("no se ofrece si su autor sigue con acceso, si no es rechazada, a quien no es jefe o sin la lista de personas", () => {
    expect(sePuedeReasignar(rechazada, "admin", [persona("p-antiguo", "limpieza")])).toBe(false);
    expect(sePuedeReasignar({ ...rechazada, estado: "enviada" }, "admin", [])).toBe(false);
    expect(sePuedeReasignar({ ...rechazada, estado: "pendiente", limpiadoPor: null }, "admin", [])).toBe(false);
    expect(sePuedeReasignar(rechazada, "limpieza", [])).toBe(false);
    expect(sePuedeReasignar(rechazada, "admin", undefined)).toBe(false);
  });

  it("candidatos: activos con rol limpieza o admin, sin quien la rechazó; por nombre", () => {
    const personas = [
      persona("p-jefe", "admin", true, "Jefe de prueba"),
      persona("p-otro-jefe", "admin", true, "Administrador de prueba"),
      persona("p-nuevo", "limpieza", true, "Empleado nuevo"),
      persona("p-baja", "limpieza", false, "Empleado de baja"),
      persona("p-almacen", "equipo", true, "Persona del almacén"),
      persona("p-antiguo", "equipo", true, "Empleado antiguo"),
    ];
    expect(candidatosReasignar(rechazada, personas).map((p) => p.id)).toEqual(["p-otro-jefe", "p-nuevo"]);
    expect(etiquetaPersona(personas[2], "p-otro-jefe")).toBe("Empleado nuevo (Limpieza)");
    expect(etiquetaPersona(personas[1], "p-jefe")).toBe("Administrador de prueba (Administrador)");
    expect(etiquetaPersona(personas[1], "p-otro-jefe")).toBe("Administrador de prueba (tú)");
  });

  it("los errores que cambian la limpieza cierran el diálogo; los de la persona, no", () => {
    expect(["no_existe", "no_rechazada", "autor_activo"].every((c) => reasignarCambioLaLimpieza(c as never))).toBe(true);
    expect(["persona_invalida", "es_revisor", "sin_permiso", "desconocido"].some((c) => reasignarCambioLaLimpieza(c as never))).toBe(false);
    expect(codigoDeError({ hint: "es_revisor" })).toBe("es_revisor");
    expect(MENSAJES.es_revisor).toBe("Quien rechazó esta limpieza no puede quedársela. Elige a otra persona.");
  });
});
