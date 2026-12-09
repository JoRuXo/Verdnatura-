import { describe, expect, it } from "vitest";
import {
  agruparSemana,
  codigoDeError,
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
  MAXIMO_INTENTOS,
  motivoSinPermiso,
  quedaPorReintentar,
  horaEnAmsterdam,
  MENSAJES,
  nombreFila,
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

const punto = (id: string, nombre: string, o: Partial<Punto> = {}): Punto => ({
  id,
  nombre,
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
  coche: { id: `c-${o.id}`, nombre: `Coche ${o.id}`, alias: "", orden: Number(o.id), activo: true, ...o.coche },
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
    limpieza({ id: "8", coche: { id: "c-8", nombre: "Coche 8", alias: "", orden: 8, activo: false } }),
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
    expect(nombreFila(lista[2], 1, 5, MARTES_8)).toBe("Coche 2, retrasada, martes 1 de diciembre, 1 de 5 hechos");
    expect(nombreFila(lista[0], 0, 5, MARTES_8)).toBe("Coche 4, pendiente, 0 de 5 hechos");
    expect(nombreFila(lista[5], 5, 5, MARTES_8)).toBe("Coche 6, rechazada, retrasada, martes 24 de noviembre, 5 de 5 hechos");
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
      coches: { id: "c-1", nombre: "Coche 1", alias: "C-01", notas: "", orden: 1, activo: true, created_at: "", updated_at: "" },
      limpieza_resultados: [{ limpieza_id: "l-1", punto_id: "p-1", hecho: true, ruta_foto: "l-1/a.jpg", created_at: "", updated_at: "" }],
    });
    expect(l.estado).toBe("rechazada");
    expect(l.coche.nombre).toBe("Coche 1");
    expect(l.resultados).toEqual([{ puntoId: "p-1", hecho: true, rutaFoto: "l-1/a.jpg" }]);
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
});
