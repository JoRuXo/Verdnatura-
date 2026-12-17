-- Limpieza: el orden se guarda en una sola operación, la ficha de un coche guarda solo
-- lo que cambia, y coches y puntos llegan en tiempo real (fase R3 de docs/PLANNING.md).
-- Va después de 20261219000000_propietario.sql.
--
-- ---------------------------------------------------------------------------
-- QUÉ CAMBIA
-- ---------------------------------------------------------------------------
--   · función nueva guardar_orden(): coloca una lista entera de coches o de puntos. Se
--     guarda toda o nada; hasta ahora la app hacía un UPDATE por fila y un corte a
--     mitad la dejaba a medias;
--   · función nueva editar_coche(): guarda solo los campos que se le mandan, para no
--     pisar lo que otro administrador haya cambiado con la ficha abierta;
--   · coches y limpieza_puntos entran en supabase_realtime (no estaban: solo lo están
--     articulos, existencias, elementos_mapa, historial, limpiezas y
--     limpieza_resultados).
-- coches_notas sigue FUERA de la publicación, a propósito: las notas no viajan por
-- tiempo real. Quien relee es la app, cuando le llega el aviso de coches.
--
-- No toca datos, tablas ni triggers. Tampoco guardar_coche(): la app la sigue usando
-- para dar de alta. hacer_copia() no cambia: no hay tablas ni columnas nuevas.
--
-- ---------------------------------------------------------------------------
-- POLÍTICAS EXISTENTES QUE CAMBIAN DE EFECTO
-- ---------------------------------------------------------------------------
-- Ninguna se redefine, pero dos pasan a decidir también quién recibe los avisos, porque
-- Realtime aplica la RLS de lectura: «Ver coches» y «Ver puntos de limpieza», las dos
-- con en_limpieza() (admin y limpieza; el rol equipo no recibe nada).
-- El aviso lleva la fila entera. La de coches es id, nombre, nombre_en, alias,
-- ilustracion, orden, activo, created_at y updated_at: todo lo puede leer ya el
-- empleado con «Ver coches». Las notas salieron de esa tabla en 20261218000000. Ojo:
-- cualquier columna que se añada a coches o a limpieza_puntos le llegará también.
-- Realtime no filtra los DELETE por RLS, pero solo enseñan el id, y desde la app nadie
-- borra coches ni puntos (no hay política).
--
-- ---------------------------------------------------------------------------
-- COMPATIBILIDAD CON LA APP PUBLICADA
-- ---------------------------------------------------------------------------
-- La app publicada sigue funcionando entera: ordena con un UPDATE por fila, edita con
-- guardar_coche() y no escucha estas dos tablas. Al revés no: la app nueva llama a las
-- dos funciones, así que esta migración se aplica ANTES de publicarla (además, escucha
-- todas las tablas en un solo canal: con una fuera de la publicación puede fallar el
-- tiempo real entero, también el del almacén). Una pestaña con
-- la app antigua todavía puede pisar los campos de un coche, como hasta ahora.
--
-- ---------------------------------------------------------------------------
-- CÓMO VOLVER ATRÁS
-- ---------------------------------------------------------------------------
-- Primero se vuelve a publicar la app anterior, se recargan las pestañas abiertas y
-- después, con otra migración:
--   ALTER PUBLICATION supabase_realtime DROP TABLE public.coches, public.limpieza_puntos;
--   DROP FUNCTION public.guardar_orden(TEXT, UUID[]);
--   DROP FUNCTION public.editar_coche(UUID, JSONB);
-- No se pierde ningún dato.
--
-- ---------------------------------------------------------------------------
-- AVISOS ESPERABLES DE get_advisors
-- ---------------------------------------------------------------------------
-- Ninguno nuevo: las dos funciones son SECURITY INVOKER con search_path fijo.

-- Si otra transacción tiene ocupada una de las tablas más de 5 segundos, la migración
-- falla sin cambiar nada, en vez de esperar. Solo dura esta transacción.
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. guardar_orden(): una lista entera, de una vez
-- ---------------------------------------------------------------------------
-- p_ids es la lista ENTERA tal como se quiere ver: los coches activos, o los puntos
-- activos de una lista. Reparte entre esas filas los valores de orden que ya tenían, de
-- menor a mayor y quitando repetidos, como cambiosDeOrden() de
-- src/limpieza/useGestion.ts. Las filas que no están en la lista no se tocan.
-- Una lista vacía no hace nada.
-- Errores: HINT «sin_permiso» si quien llama no es admin o si falta alguna fila; 22023 si
-- la tabla no es una de las dos o si la lista es nula, lleva nulos o ids repetidos. Con
-- cualquier error no cambia nada.
-- SECURITY INVOKER: además de la comprobación de dentro, manda la RLS de cada tabla.
CREATE FUNCTION public.guardar_orden(p_tabla TEXT, p_ids UUID[])
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  bloqueadas INTEGER;
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo el jefe (administrador) puede cambiar el orden'
      USING HINT = 'sin_permiso';
  END IF;

  -- p_tabla se usa más abajo como nombre de tabla: solo pasa de aquí si es una de estas dos
  IF (p_tabla IN ('coches', 'limpieza_puntos')) IS NOT TRUE THEN
    RAISE EXCEPTION 'Esa lista no se puede ordenar'
      USING ERRCODE = '22023';
  END IF;

  -- count(DISTINCT) no cuenta los nulos: así salen a la vez los nulos y los repetidos
  IF p_ids IS NULL OR cardinality(p_ids) <> (SELECT count(DISTINCT i) FROM unnest(p_ids) i) THEN
    RAISE EXCEPTION 'La lista que hay que ordenar no es válida'
      USING ERRCODE = '22023';
  END IF;
  IF cardinality(p_ids) = 0 THEN
    RETURN;
  END IF;

  -- Siempre en el mismo orden (por id): dos administradores que ordenan a la vez esperan
  -- uno al otro, en vez de bloquearse mutuamente. NO KEY: no estorba a preparar_semana(),
  -- que al crear limpiezas bloquea la clave de cada coche
  EXECUTE format(
    'SELECT count(*) FROM (SELECT 1 FROM public.%I WHERE id = ANY ($1) ORDER BY id FOR NO KEY UPDATE) filas', p_tabla)
    INTO bloqueadas USING p_ids;
  IF bloqueadas <> cardinality(p_ids) THEN
    RAISE EXCEPTION 'Alguno de los elementos ya no existe o no lo puedes cambiar'
      USING HINT = 'sin_permiso';
  END IF;

  -- En otra sentencia, para leer el orden ya con las filas bloqueadas.
  -- «valores»: el valor n es el mayor entre el suyo y el anterior más uno, que es lo mismo
  -- que n + el mayor (orden - n) hasta ahí.
  EXECUTE format($sql$
    WITH valores AS (
      SELECT n, n + max(orden - n) OVER (ORDER BY n) AS nuevo
      FROM (SELECT orden, row_number() OVER (ORDER BY orden) AS n FROM public.%1$I WHERE id = ANY ($1)) filas
    )
    UPDATE public.%1$I t
    SET orden = v.nuevo
    FROM unnest($1) WITH ORDINALITY AS lista (id, n)
    JOIN valores v ON v.n = lista.n
    WHERE t.id = lista.id AND t.orden <> v.nuevo
  $sql$, p_tabla) USING p_ids;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guardar_orden(TEXT, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_orden(TEXT, UUID[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. editar_coche(): solo los campos que cambian
-- ---------------------------------------------------------------------------
-- p_cambios es un objeto con las claves que hay que guardar, y solo esas: nombre,
-- nombre_en, ilustracion, alias y notas. Lo que no viene se queda como esté en la base
-- de datos, aunque otro administrador lo acabe de cambiar. No toca orden ni activo.
--   · ilustracion null = sin dibujo. null en las demás da error (23502): vacío es ''.
--   · Los textos se guardan tal como llegan.
--   · SIEMPRE se hace el UPDATE de coches, también si solo cambian las notas: cambia su
--     updated_at y el tiempo real avisa a los demás de que relean, sin que las notas
--     viajen por él (coches_notas no está en la publicación).
-- Errores: HINT «sin_permiso» si quien llama no es admin o si el coche no existe; 22023 si
-- p_cambios no es un objeto o lleva otra clave; 23514 si un valor no cumple su CHECK. Con
-- cualquier error se deshace todo, también el coche.
-- SECURITY INVOKER: además de la comprobación de dentro, manda la RLS de las dos tablas.
CREATE FUNCTION public.editar_coche(p_id UUID, p_cambios JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo el jefe (administrador) puede guardar coches'
      USING HINT = 'sin_permiso';
  END IF;

  IF jsonb_typeof(p_cambios) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Los cambios del coche no son válidos'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(p_cambios) clave
    WHERE clave NOT IN ('nombre', 'nombre_en', 'ilustracion', 'alias', 'notas')
  ) THEN
    RAISE EXCEPTION 'Los cambios del coche llevan un campo que no se puede guardar'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.coches
  SET nombre = CASE WHEN p_cambios ? 'nombre' THEN p_cambios ->> 'nombre' ELSE nombre END,
      nombre_en = CASE WHEN p_cambios ? 'nombre_en' THEN p_cambios ->> 'nombre_en' ELSE nombre_en END,
      ilustracion = CASE WHEN p_cambios ? 'ilustracion' THEN p_cambios ->> 'ilustracion' ELSE ilustracion END,
      alias = CASE WHEN p_cambios ? 'alias' THEN p_cambios ->> 'alias' ELSE alias END
  WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ese coche no existe o no lo puedes cambiar'
      USING HINT = 'sin_permiso';
  END IF;

  IF p_cambios ? 'notas' THEN
    INSERT INTO public.coches_notas (coche_id, notas)
    VALUES (p_id, p_cambios ->> 'notas')
    ON CONFLICT (coche_id) DO UPDATE SET notas = EXCLUDED.notas;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.editar_coche(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.editar_coche(UUID, JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Tiempo real: coches y puntos. coches_notas NO, a propósito
-- ---------------------------------------------------------------------------
ALTER PUBLICATION supabase_realtime ADD TABLE public.coches, public.limpieza_puntos;
