import type { Idioma } from "@/lib/idioma";
import carretilla from "./carretilla.svg?url";
import tractorNaranja from "./tractor-naranja.svg?url";
import tractorNegro from "./tractor-negro.svg?url";
import tractorVerde from "./tractor-verde.svg?url";
import transpaleta from "./transpaleta.svg?url";

// Dibujos de los vehículos y dónde está cada zona en cada uno. Las claves son las que
// guardan `coches.ilustracion` y `limpieza_puntos.zona` (las limita un CHECK): añadir
// una aquí pide también una migración.

export const ILUSTRACIONES = ["tractor-verde", "tractor-naranja", "tractor-negro", "transpaleta", "carretilla"] as const;
export type Ilustracion = (typeof ILUSTRACIONES)[number];

export const ZONAS = ["fuera", "mandos", "ruedas", "basura", "asiento", "plataforma", "respaldo", "enganche", "luces", "horquillas", "rejilla", "tapa", "techo"] as const;
export type Zona = (typeof ZONAS)[number];

export const aIlustracion = (v: string | null | undefined): Ilustracion | null => ILUSTRACIONES.find((i) => i === v) ?? null;
export const aZona = (v: string | null | undefined): Zona | null => ZONAS.find((z) => z === v) ?? null;

/** Nombres para los selectores de Gestión (solo en español). */
export const NOMBRE_ILUSTRACION: Record<Ilustracion, string> = {
  "tractor-verde": "Tractor verde (de pie)",
  "tractor-naranja": "Tractor naranja",
  "tractor-negro": "Tractor negro y lima",
  transpaleta: "Transpaleta",
  carretilla: "Carretilla elevadora",
};

export const NOMBRE_ZONA: Record<Zona, string> = {
  fuera: "Por fuera (todo el vehículo)",
  mandos: "Mandos",
  ruedas: "Ruedas",
  basura: "Sin basura",
  asiento: "Asiento y suelo",
  plataforma: "Plataforma",
  respaldo: "Respaldo y barra",
  enganche: "Enganche",
  luces: "Faros y luces",
  horquillas: "Horquillas",
  rejilla: "Rejilla",
  tapa: "Tapa",
  techo: "Techo",
};

/** Círculo [x, y, radio] en las unidades del dibujo. */
export type Circulo = readonly [number, number, number];
/** x, y, ancho y alto: el `viewBox` del archivo SVG (lo comprueba el test). */
export type Caja = readonly [number, number, number, number];

export const DIBUJOS: Record<Ilustracion, { url: string; caja: Caja; zonas: Partial<Record<Zona, Circulo>> }> = {
  "tractor-verde": {
    url: tractorVerde,
    caja: [-40, -30, 1080, 940],
    zonas: { mandos: [330, 130, 110], ruedas: [673, 815, 85], basura: [305, 390, 110], plataforma: [490, 700, 130], respaldo: [730, 190, 140], enganche: [940, 620, 75] },
  },
  "tractor-naranja": {
    url: tractorNaranja,
    caja: [-40, -60, 1080, 700],
    zonas: { mandos: [300, 100, 110], ruedas: [790, 476, 120], basura: [330, 420, 100], asiento: [550, 165, 140], plataforma: [810, 225, 145], luces: [150, 185, 80], enganche: [965, 420, 65] },
  },
  "tractor-negro": {
    url: tractorNegro,
    caja: [-20, 60, 1060, 740],
    zonas: { mandos: [275, 225, 110], ruedas: [732, 660, 118], basura: [330, 580, 100], asiento: [520, 300, 135], plataforma: [740, 360, 155], luces: [145, 315, 75], enganche: [940, 425, 85] },
  },
  transpaleta: {
    url: transpaleta,
    caja: [-150, 0, 1290, 1150],
    zonas: { mandos: [90, 460, 110], ruedas: [885, 1025, 90], basura: [640, 940, 150], horquillas: [690, 990, 290], rejilla: [350, 280, 220], tapa: [270, 600, 95] },
  },
  carretilla: {
    url: carretilla,
    caja: [-350, 20, 1290, 1170],
    zonas: { mandos: [410, 560, 100], ruedas: [262, 1056, 120], basura: [400, 840, 110], asiento: [590, 620, 145], horquillas: [-110, 1090, 210], techo: [650, 230, 220], luces: [444, 208, 75] },
  },
};

type Texto = Record<Idioma, string>;

// Una línea de ayuda por zona, con palabras de todos los días
const AYUDA: Record<Zona, Texto> = {
  fuera: { es: "Limpia toda la carrocería", en: "Clean the whole body" },
  mandos: { es: "Volante, botones y llave", en: "Steering, buttons and key" },
  ruedas: { es: "Quita cuerdas, plásticos y hojas", en: "Remove string, plastic and leaves" },
  basura: { es: "Que no quede nada suelto", en: "Leave nothing loose" },
  asiento: { es: "Y donde van los pies", en: "And where your feet go" },
  plataforma: { es: "La chapa de atrás", en: "The metal plate at the back" },
  respaldo: { es: "Por delante y por detrás", en: "Front and back" },
  enganche: { es: "La parte de atrás", en: "At the back" },
  luces: { es: "Que se vean limpias", en: "They must look clean" },
  horquillas: { es: "Los dos brazos, de punta a punta", en: "Both arms, from end to end" },
  rejilla: { es: "La parte alta", en: "The tall part" },
  tapa: { es: "Que no tenga polvo", en: "No dust on it" },
  techo: { es: "La jaula de arriba", en: "The cage on top" },
};

const AYUDA_PROPIA: Partial<Record<Ilustracion, Partial<Record<Zona, Texto>>>> = {
  "tractor-verde": { plataforma: { es: "Donde se ponen los pies", en: "Where you stand" } },
  carretilla: { horquillas: { es: "Con las horquillas abajo, en el suelo", en: "With the forks down, on the floor" } },
};

/** Línea de ayuda de un paso ("" si el punto no tiene zona). */
export const ayudaDe = (zona: Zona | null | undefined, ilustracion: Ilustracion | null | undefined, idioma: Idioma): string =>
  zona ? ((ilustracion && AYUDA_PROPIA[ilustracion]?.[zona]) || AYUDA[zona])[idioma] : "";

/**
 * Encuadre de un paso: acerca el dibujo a su zona sin perder de vista el vehículo.
 * Sin zona marcada en ese dibujo (o «fuera»), el vehículo entero y sin círculo.
 */
export function encuadre(ilustracion: Ilustracion, zona?: Zona | null): { caja: Caja; circulo: Circulo | null } {
  const { caja, zonas } = DIBUJOS[ilustracion];
  const circulo = (zona && zonas[zona]) || null;
  if (!circulo) return { caja, circulo: null };
  const [x, y, ancho, alto] = caja;
  const lado = Math.max(circulo[2] * 3, ancho * 0.6);
  const centro = (z: number, desde: number, largo: number) => z * 0.7 + (desde + largo / 2) * 0.3 - lado / 2;
  return { caja: [centro(circulo[0], x, ancho), centro(circulo[1], y, alto), lado, lado], circulo };
}
