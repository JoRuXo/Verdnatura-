-- Limpieza: dibujo de cada coche, zona de cada punto y nombres en inglés. Va
-- después de 20261216000000_limpieza_borrado_fotos.sql.
--
-- ---------------------------------------------------------------------------
-- QUÉ CAMBIA
-- ---------------------------------------------------------------------------
-- Cuatro columnas nuevas, dos por tabla:
--   · coches.nombre_en e limpieza_puntos.nombre_en: el nombre en inglés. Vacío =
--     sin traducir; la app enseña entonces el nombre en español.
--   · coches.ilustracion: qué dibujo le toca. NULL = sin dibujo.
--   · limpieza_puntos.zona: qué parte del dibujo se señala. NULL = ninguna.
-- Las dos listas son las de src/limpieza/ilustraciones/catalogo.ts. Añadir un
-- dibujo o una zona allí pide también una migración que cambie el CHECK (por eso
-- las restricciones llevan nombre).
--
-- La app publicada sigue funcionando sin cambios: no conoce estas columnas, al
-- dar de alta se queda el valor por defecto y al editar no las toca. Al revés no:
-- la app nueva las pide, así que esta migración se aplica ANTES de publicarla.
--
-- ---------------------------------------------------------------------------
-- POLÍTICAS EXISTENTES QUE CAMBIAN DE EFECTO
-- ---------------------------------------------------------------------------
-- Ninguna. Las de coches y limpieza_puntos son por fila y valen también para las
-- columnas nuevas: las lee en_limpieza() y las cambia solo es_admin().
--
-- No hace falta tocar (comprobado):
--   · permisos: son de tabla, no por columna, y las columnas nuevas los heredan;
--   · triggers: en estas dos tablas solo está el de updated_at;
--   · copia nocturna: hacer_copia() guarda la fila entera (to_jsonb);
--   · tiempo real: estas dos tablas no están en la publicación.
--
-- No toca datos: los coches y puntos que ya hay quedan sin dibujo, sin zona y
-- sin traducir hasta que el jefe los rellene.

-- ---------------------------------------------------------------------------
-- 1. Coches: nombre en inglés y dibujo
-- ---------------------------------------------------------------------------
-- nombre_en se mide igual que nombre (sin los espacios de los lados), pero
-- puede quedar vacío.
ALTER TABLE public.coches
  ADD COLUMN nombre_en TEXT NOT NULL DEFAULT ''
    CONSTRAINT coches_nombre_en_check CHECK (length(btrim(nombre_en)) <= 60),
  ADD COLUMN ilustracion TEXT
    CONSTRAINT coches_ilustracion_check CHECK (ilustracion IN (
      'tractor-verde', 'tractor-naranja', 'tractor-negro', 'transpaleta', 'carretilla'
    ));

-- ---------------------------------------------------------------------------
-- 2. Puntos de limpieza: nombre en inglés y zona del dibujo
-- ---------------------------------------------------------------------------
-- Un punto común vale para varios dibujos: si el de un coche no tiene esa zona,
-- la app enseña el vehículo entero. Por eso aquí no se cruza zona con dibujo.
ALTER TABLE public.limpieza_puntos
  ADD COLUMN nombre_en TEXT NOT NULL DEFAULT ''
    CONSTRAINT limpieza_puntos_nombre_en_check CHECK (length(btrim(nombre_en)) <= 80),
  ADD COLUMN zona TEXT
    CONSTRAINT limpieza_puntos_zona_check CHECK (zona IN (
      'fuera', 'mandos', 'ruedas', 'basura', 'asiento', 'plataforma', 'respaldo',
      'enganche', 'luces', 'horquillas', 'rejilla', 'tapa', 'techo'
    ));
