-- Limpieza: las notas de los coches solo las lee el jefe, también en la base de
-- datos (fase 6 de docs/limpieza/FICHA.md). Va después de
-- 20261217000000_limpieza_dibujos_e_idioma.sql.
--
-- ---------------------------------------------------------------------------
-- QUÉ CAMBIA
-- ---------------------------------------------------------------------------
-- Hasta ahora las notas eran una columna de coches. La app no se las pedía al
-- empleado, pero «Ver coches» (en_limpieza()) le dejaba leerlas llamando a la
-- API: la RLS decide por filas, no por columnas. Desde ahora:
--   · tabla nueva coches_notas, una fila por coche, que solo lee y escribe
--     es_admin(). Un coche sin fila es un coche sin notas;
--   · las notas que ya hay se copian allí, se comprueba que coinciden todas y se
--     quita la columna coches.notas. Si una sola no coincide, la migración falla
--     y no cambia nada;
--   · función nueva guardar_coche(): da de alta o edita un coche y sus notas en
--     una sola operación. Si falla una parte, no se guarda ninguna;
--   · hacer_copia() guarda también coches_notas. Conserva todas sus claves; las
--     notas ya no van dentro de «coches». Las copias anteriores no se tocan.
--
-- coches_notas NO se añade a supabase_realtime, a propósito: coches tampoco está,
-- y Gestión relee al guardar.
--
-- ---------------------------------------------------------------------------
-- POLÍTICAS EXISTENTES QUE CAMBIAN DE EFECTO
-- ---------------------------------------------------------------------------
-- Ninguna se redefine. «Ver coches», «Crear coches» y «Cambiar coches» siguen
-- igual, pero ya no alcanzan a las notas porque la columna deja de existir. No se
-- toca ninguna función de rol.
-- Nuevas: «Ver notas de coches», «Crear notas de coches» y «Cambiar notas de
-- coches», las tres con es_admin(). Sin política de borrado.
--
-- ---------------------------------------------------------------------------
-- COMPATIBILIDAD CON LA APP PUBLICADA
-- ---------------------------------------------------------------------------
-- La app publicada escribe coches.notas. Entre aplicar esta migración y publicar
-- la nueva (y en las pestañas que sigan abiertas con la antigua):
--   · crear un coche o editar su ficha en Gestión da error y no guarda nada;
--   · Gestión enseña las notas vacías, aunque no se han perdido;
--   · lo demás sigue: ordenar, dar de baja y volver a dar de alta coches, los
--     puntos, Esta semana, la ficha del empleado, Revisar, el historial y el Excel.
-- La app nueva necesita la tabla y la función: esta migración se aplica ANTES de
-- publicarla, y lo más seguido posible.
--
-- ---------------------------------------------------------------------------
-- CÓMO VOLVER ATRÁS
-- ---------------------------------------------------------------------------
-- Con otra migración, a la vez que se vuelve a publicar la app anterior (el
-- empleado podría leer otra vez las notas). En este orden:
--   1. ALTER TABLE public.coches ADD COLUMN notas TEXT NOT NULL DEFAULT ''
--        CONSTRAINT coches_notas_check CHECK (length(notas) <= 1000);
--   2. UPDATE public.coches c SET notas = n.notas
--        FROM public.coches_notas n WHERE n.coche_id = c.id;
--   3. hacer_copia() como en 20261208000000_limpieza.sql, apartado 12;
--   4. DROP FUNCTION public.guardar_coche(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER);
--   5. DROP TABLE public.coches_notas;
--
-- ---------------------------------------------------------------------------
-- AVISOS ESPERABLES DE get_advisors
-- ---------------------------------------------------------------------------
-- Ninguno nuevo: la tabla tiene RLS con políticas y guardar_coche() es SECURITY
-- INVOKER con search_path fijo.

-- Si otra transacción tiene coches ocupada más de 5 segundos, la migración falla sin
-- cambiar nada, en vez de esperar y dejar toda Limpieza en cola detrás. Va lo primero
-- porque el CREATE TABLE ya bloquea coches, por la clave foránea. Solo dura esta
-- transacción.
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. La tabla: una fila por coche
-- ---------------------------------------------------------------------------
CREATE TABLE public.coches_notas (
  coche_id UUID NOT NULL PRIMARY KEY REFERENCES public.coches (id) ON DELETE RESTRICT,
  notas TEXT NOT NULL DEFAULT '' CONSTRAINT coches_notas_notas_check CHECK (length(notas) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER update_coches_notas_updated_at BEFORE UPDATE ON public.coches_notas
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.coches_notas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver notas de coches" ON public.coches_notas FOR SELECT TO authenticated
  USING (public.es_admin());
CREATE POLICY "Crear notas de coches" ON public.coches_notas FOR INSERT TO authenticated
  WITH CHECK (public.es_admin());
CREATE POLICY "Cambiar notas de coches" ON public.coches_notas FOR UPDATE TO authenticated
  USING (public.es_admin()) WITH CHECK (public.es_admin());
-- Sin política de borrado: para quitar una nota se deja vacía

-- Supabase da todos los permisos a anon y authenticated en cada tabla nueva: se
-- quitan y solo vuelven los tres que tienen política.
REVOKE ALL ON public.coches_notas FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.coches_notas TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Pasar las notas y quitar la columna
-- ---------------------------------------------------------------------------
-- Todo en un solo bloque: o se hace entero o no se hace nada. Con el bloqueo nadie
-- lee ni escribe coches hasta el final, así que no se puede perder una nota escrita
-- entre la copia y el borrado de la columna.
DO $$
DECLARE
  distintas INTEGER;
BEGIN
  LOCK TABLE public.coches IN ACCESS EXCLUSIVE MODE;

  INSERT INTO public.coches_notas (coche_id, notas)
  SELECT c.id, c.notas FROM public.coches c;

  -- Coches sin su fila o con otra nota, y filas que no son de ningún coche
  SELECT count(*) INTO distintas
  FROM public.coches c
  FULL JOIN public.coches_notas n ON n.coche_id = c.id
  WHERE c.id IS NULL OR n.coche_id IS NULL OR n.notas IS DISTINCT FROM c.notas;
  IF distintas > 0 THEN
    RAISE EXCEPTION 'Las notas no se han copiado bien (% sin coincidir): no se cambia nada', distintas;
  END IF;

  -- Sin CASCADE: si algo dependiera de la columna, falla aquí y no cambia nada
  ALTER TABLE public.coches DROP COLUMN notas;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. guardar_coche(): el coche y sus notas, en una sola operación
-- ---------------------------------------------------------------------------
-- p_id NULL = alta; con p_id, edición. Devuelve el id del coche.
--   · p_ilustracion NULL = sin dibujo.
--   · p_orden solo cuenta en el alta (NULL o sin mandar = 0, como en la tabla). Al
--     editar no se toca, ni tampoco activo.
--   · p_notas NULL = no tocar las notas: al editar, su fila queda igual (tampoco
--     cambia updated_at) y, si no la había, no se crea; en el alta, coche sin notas y
--     sin fila. '' las vacía. Así, una ficha abierta con datos viejos no pisa las
--     notas que otro administrador acaba de guardar.
--   · Los textos se guardan tal como llegan. Un NULL en nombre, nombre_en o alias da
--     error (23502) en lugar de vaciar el campo: vacío es ''.
-- Errores: HINT «sin_permiso» si quien llama no es admin o si la edición no
-- encuentra el coche; 23514 si un valor no cumple su CHECK. Con cualquier error se
-- deshace todo, también el coche.
-- SECURITY INVOKER: además de la comprobación de dentro, manda la RLS de las dos
-- tablas.
CREATE FUNCTION public.guardar_coche(
  p_id UUID,
  p_nombre TEXT,
  p_nombre_en TEXT,
  p_ilustracion TEXT,
  p_alias TEXT,
  p_notas TEXT,
  p_orden INTEGER DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  el_coche UUID;
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo el jefe (administrador) puede guardar coches'
      USING HINT = 'sin_permiso';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.coches (nombre, nombre_en, ilustracion, alias, orden)
    VALUES (p_nombre, p_nombre_en, p_ilustracion, p_alias, coalesce(p_orden, 0))
    RETURNING id INTO el_coche;
  ELSE
    UPDATE public.coches
    SET nombre = p_nombre, nombre_en = p_nombre_en, ilustracion = p_ilustracion, alias = p_alias
    WHERE id = p_id
    RETURNING id INTO el_coche;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Ese coche no existe o no lo puedes cambiar'
        USING HINT = 'sin_permiso';
    END IF;
  END IF;

  IF p_notas IS NOT NULL THEN
    INSERT INTO public.coches_notas (coche_id, notas)
    VALUES (el_coche, p_notas)
    ON CONFLICT (coche_id) DO UPDATE SET notas = EXCLUDED.notas;
  END IF;

  RETURN el_coche;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guardar_coche(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_coche(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Copia nocturna: la versión de 20261208000000_limpieza.sql con una clave más
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.hacer_copia()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.copias_seguridad (fecha, datos)
  SELECT current_date, jsonb_build_object(
    'fecha', now(),
    'elementos_mapa', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.orden), '[]'::jsonb) FROM public.elementos_mapa t),
    'articulos', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.nombre), '[]'::jsonb) FROM public.articulos t),
    'existencias', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb) FROM public.existencias t),
    'historial', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb) FROM public.historial t),
    'perfiles', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'email', t.email, 'rol', t.rol, 'activo', t.activo) ORDER BY t.nombre), '[]'::jsonb) FROM public.perfiles t),
    'coches', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.orden, t.nombre), '[]'::jsonb) FROM public.coches t),
    'coches_notas', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.coche_id), '[]'::jsonb) FROM public.coches_notas t),
    'limpieza_puntos', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.orden, t.nombre), '[]'::jsonb) FROM public.limpieza_puntos t),
    'limpiezas', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.semana, t.coche_id), '[]'::jsonb) FROM public.limpiezas t),
    'limpieza_resultados', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.limpieza_id, t.punto_id), '[]'::jsonb) FROM public.limpieza_resultados t),
    'limpieza_eventos', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb) FROM public.limpieza_eventos t)
  )
  ON CONFLICT (fecha) DO UPDATE SET datos = EXCLUDED.datos, creada = now();
  DELETE FROM public.copias_seguridad WHERE fecha < current_date - 30;
END;
$$;
-- CREATE OR REPLACE conserva los permisos; se repite por claridad
REVOKE ALL ON FUNCTION public.hacer_copia() FROM PUBLIC, anon, authenticated;
