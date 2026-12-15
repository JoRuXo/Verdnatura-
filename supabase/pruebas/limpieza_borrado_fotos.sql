-- =============================================================================
-- Pruebas SQL del borrado en el bucket fotos-limpieza: solo fotos caducadas.
-- Migración: 20261216000000_limpieza_borrado_fotos.sql
-- =============================================================================
-- Se ejecutan DESPUÉS de las cuatro migraciones de Limpieza (las tres primeras ya
-- están en la base; la de esta prueba se aplica antes de lanzar esto). No
-- dependen de los otros archivos de pruebas: las ayudas t_* están copiadas aquí.
--
-- Cómo se ejecuta (solo con confirmación de Alberto): pegar todo el archivo en
-- el editor SQL de Supabase, o
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/pruebas/limpieza_borrado_fotos.sql
-- Corre como el dueño de las tablas (postgres): prepara datos con permisos de
-- sobra y después simula cada rol con t_como() (set local role authenticated +
-- request.jwt.claims). t_dueno() vuelve al dueño sin usuario.
--
-- Todo va dentro de BEGIN ... ROLLBACK: no deja nada. Todo es inventado (uuid
-- fijos, nombres «Prueba ...», coches «Coche prueba borrado N», correos
-- @example.invalid). La primera comprobación que falle lanza «FALLA [...]» y
-- aborta; cada una que pasa deja un NOTICE «ok [...]».
--
-- La base real ya tiene datos: ningún borrado ni cambio va sin el nombre o el id
-- de un dato de prueba, y al final (B12) se comprueba que lo real sigue igual que
-- antes de empezar.
--
-- Borrar por SQL solo quita la fila de storage.objects (y aquí se deshace); la
-- app borra con la API de Storage, con el rol y el usuario de la sesión. Lo que
-- responde esa API no se prueba aquí.
-- =============================================================================

BEGIN;

DO $$
DECLARE b boolean;
BEGIN
  SELECT rolbypassrls INTO b FROM pg_roles WHERE rolname = 'postgres';
  RAISE NOTICE 'postgres rolbypassrls = %  (tiene que ser true; si no, la política no deja borrar ninguna foto)', b;
END $$;

-- -----------------------------------------------------------------------------
-- Ayudas de prueba (copiadas de limpieza_fotos_sin_enviar.sql; desaparecen con el ROLLBACK)
-- -----------------------------------------------------------------------------

/** uuid fijos de los datos de prueba (distintos de los de los otros archivos). */
CREATE FUNCTION public.t_id(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'a1' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01'  -- admin activo, el jefe
    WHEN 'ab' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02'  -- admin dado de baja
    WHEN 'ln' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa03'  -- limpieza activo
    WHEN 'eq' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa04'  -- equipo
    WHEN 'sp' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa05'  -- autenticado sin perfil
    WHEN 'c1' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01'  -- coche de prueba
    WHEN 'p1' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc01'  -- punto con foto
    -- Caducadas
    WHEN 'AV' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd01'  -- aprobada hace 91 días
    WHEN 'RV' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd02'  -- rechazada hace 91 días
    WHEN 'PV' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd03'  -- pendiente de un martes de hace más de 90 días
    WHEN 'RC' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd04'  -- rechazada hace 91 días; se vuelve a enviar a mitad del borrado
    -- Vigentes
    WHEN 'A9' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd11'  -- aprobada hace 89 días
    WHEN 'R9' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd12'  -- rechazada hace 89 días
    WHEN 'EV' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd13'  -- enviada antigua sin revisar
    WHEN 'PR' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd14'  -- pendiente de esta semana
    WHEN 'nada' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd99'  -- no es ninguna limpieza
  END::uuid
$$;

/** Ruta de foto «<limpieza_id>/<archivo>» con las claves de t_id. */
CREATE FUNCTION public.t_ruta(p_limpieza text, p_archivo text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT public.t_id(p_limpieza)::text || '/' || p_archivo
$$;

/** Ejecuta una sentencia con el rol actual y devuelve 'OK:<filas>' o 'ERR:<sqlstate>:<mensaje> [hint=<código>]'. */
CREATE FUNCTION public.t_intentar(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint; v_hint text;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN 'OK:' || n;
EXCEPTION WHEN others THEN
  GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
  RETURN 'ERR:' || SQLSTATE || ':' || SQLERRM || ' [hint=' || coalesce(v_hint, '') || ']';
END $$;

/** La sentencia tiene que quedar bloqueada: error de permisos o de regla, o 0 filas por RLS. */
CREATE FUNCTION public.t_no(p_crit text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := public.t_intentar(p_sql); st text;
BEGIN
  IF r LIKE 'OK:%' THEN
    IF substr(r, 4)::bigint > 0 THEN
      RAISE EXCEPTION 'FALLA [%]: debía bloquearse y se ejecutó (%). SQL: %', p_crit, r, p_sql;
    END IF;
    RAISE NOTICE 'ok [%]: bloqueado (0 filas afectadas)', p_crit;
    RETURN;
  END IF;
  st := split_part(r, ':', 2);
  IF (st LIKE '42%' AND st <> '42501') OR st LIKE '22%' OR st IN ('23502', '23503', '23505') OR st LIKE '25%' OR st LIKE '40%' THEN
    RAISE EXCEPTION 'FALLA [%]: la sentencia falló por otro motivo, no por la regla: %. SQL: %', p_crit, r, p_sql;
  END IF;
  RAISE NOTICE 'ok [%]: bloqueado (%)', p_crit, r;
END $$;

/** La sentencia tiene que fallar con uno de los sqlstate indicados. */
CREATE FUNCTION public.t_error_con(p_crit text, p_sql text, p_estados text[]) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := public.t_intentar(p_sql);
BEGIN
  IF r LIKE 'OK:%' OR NOT (split_part(r, ':', 2) = ANY (p_estados)) THEN
    RAISE EXCEPTION 'FALLA [%]: se esperaba error con sqlstate %, resultado: %. SQL: %', p_crit, p_estados, r, p_sql;
  END IF;
  RAISE NOTICE 'ok [%]: %', p_crit, r;
END $$;

/** La sentencia tiene que funcionar y afectar al menos p_min filas. */
CREATE FUNCTION public.t_ok(p_crit text, p_sql text, p_min bigint DEFAULT 1) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := public.t_intentar(p_sql);
BEGIN
  IF r NOT LIKE 'OK:%' OR substr(r, 4)::bigint < p_min THEN
    RAISE EXCEPTION 'FALLA [%]: debía funcionar con al menos % fila(s) y dio %. SQL: %', p_crit, p_min, r, p_sql;
  END IF;
  RAISE NOTICE 'ok [%]: permitido (%)', p_crit, r;
END $$;

/** Cuántas filas devuelve una consulta con el rol actual. */
CREATE FUNCTION public.t_cuenta(p_sql text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  EXECUTE 'SELECT count(*) FROM (' || p_sql || ') x' INTO n;
  RETURN n;
END $$;

/** La consulta tiene que devolver exactamente p_esperado filas. */
CREATE FUNCTION public.t_ver(p_crit text, p_sql text, p_esperado bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  BEGIN
    n := public.t_cuenta(p_sql);
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'FALLA [%]: error al consultar (%): %. SQL: %', p_crit, SQLSTATE, SQLERRM, p_sql;
  END;
  IF n IS DISTINCT FROM p_esperado THEN
    RAISE EXCEPTION 'FALLA [%]: se esperaban % fila(s) y hay %. SQL: %', p_crit, p_esperado, n, p_sql;
  END IF;
  RAISE NOTICE 'ok [%]: % fila(s)', p_crit, n;
END $$;

CREATE FUNCTION public.t_exigir(p_crit text, p_cond boolean, p_detalle text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_cond IS NOT TRUE THEN
    RAISE EXCEPTION 'FALLA [%]: %', p_crit, p_detalle;
  END IF;
  RAISE NOTICE 'ok [%]', p_crit;
END $$;

/** Simula una petición de la app: rol authenticated (o anon) con el uid indicado. */
CREATE FUNCTION public.t_como(p_uid uuid, p_rol text DEFAULT 'authenticated') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_rol)::text, true);
  PERFORM set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
  EXECUTE format('SET LOCAL ROLE %I', p_rol);
END $$;

/** Vuelve al dueño y quita el usuario simulado (como el cron o el panel de Supabase). */
CREATE FUNCTION public.t_dueno() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
END $$;

/** ¿Sale esta ruta en fotos_caducadas()? (con el rol actual) */
CREATE FUNCTION public.t_en_caducadas(p_ruta text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE b boolean;
BEGIN
  EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.fotos_caducadas() f WHERE f::text = $1)' INTO b USING p_ruta;
  RETURN b;
END $$;

/** Hoy en Ámsterdam, como lo calcula la migración. */
CREATE FUNCTION public.t_hoy() RETURNS date LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'Europe/Amsterdam')::date
$$;

/** Las fotos de prueba de fotos-limpieza que han caducado. RC va aparte: deja de estarlo a mitad (B8). */
CREATE FUNCTION public.t_caducadas() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    public.t_ruta('AV', 'p1.jpg'), public.t_ruta('AV', 'repetida.jpg'), public.t_ruta('RV', 'p1.jpg'), public.t_ruta('PV', 'p1.jpg'),
    public.t_ruta('nada', 'vieja.jpg'), 'prueba-borrado-no-uuid/vieja.jpg', 'prueba-borrado-suelta.jpg',
    'dddddddd-dddd-4ddd-8ddd-dddd/casi-uuid.jpg']
$$;

/** Las que hay que conservar. */
CREATE FUNCTION public.t_vigentes() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    public.t_ruta('AV', 'nueva.jpg'), public.t_ruta('AV', 'sin-fecha.jpg'),
    public.t_ruta('A9', 'p1.jpg'), public.t_ruta('R9', 'p1.jpg'), public.t_ruta('EV', 'p1.jpg'), public.t_ruta('PR', 'p1.jpg'),
    public.t_ruta('nada', 'nueva.jpg'), public.t_ruta('nada', 'sin-fecha.jpg'),
    'prueba-borrado-no-uuid/nueva.jpg', 'prueba-borrado-no-uuid/sin-fecha.jpg']
$$;

/** Borrado por nombre en un bucket, siempre de datos de prueba. */
CREATE FUNCTION public.t_borrar(p_bucket text, p_rutas text[]) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT format('DELETE FROM storage.objects WHERE bucket_id = %L AND name = ANY (%L::text[])', p_bucket, p_rutas)
$$;

/** Huella de lo que no es de prueba: objetos de Storage, limpiezas y resultados. */
CREATE FUNCTION public.t_huella() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT md5(concat_ws('|',
    (SELECT count(*) || md5(coalesce(string_agg(o.id::text || o.bucket_id || coalesce(o.name, ''), ',' ORDER BY o.id), ''))
     FROM storage.objects o
     WHERE coalesce(o.name, '') NOT LIKE 'dddddddd-dddd-4ddd-8ddd-dddd%' AND coalesce(o.name, '') NOT LIKE 'prueba-borrado%'),
    (SELECT count(*) || md5(coalesce(string_agg(l::text, ',' ORDER BY l.id), ''))
     FROM public.limpiezas l WHERE l.coche_id <> public.t_id('c1')),
    (SELECT count(*) || md5(coalesce(string_agg(r::text, ',' ORDER BY r.limpieza_id, r.punto_id), ''))
     FROM public.limpieza_resultados r WHERE r.punto_id <> public.t_id('p1'))))
$$;

-- -----------------------------------------------------------------------------
-- Datos de prueba (como dueño; RLS no cuenta aquí)
-- -----------------------------------------------------------------------------
SELECT public.t_dueno();
SELECT set_config('prueba.huella', public.t_huella(), true);

-- Usuarios inventados, sin contraseña: nunca inician sesión, solo se simula su uid
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email, '', now(),
       '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
FROM (VALUES
  (public.t_id('a1'), 'prueba-borrado-admin@example.invalid'),
  (public.t_id('ab'), 'prueba-borrado-admin-baja@example.invalid'),
  (public.t_id('ln'), 'prueba-borrado-limpieza@example.invalid'),
  (public.t_id('eq'), 'prueba-borrado-equipo@example.invalid')
) AS v (id, email);

INSERT INTO public.perfiles (id, nombre, email, rol, activo) VALUES
  (public.t_id('a1'), 'Prueba borrado admin',         'prueba-borrado-admin@example.invalid',      'admin',    true),
  (public.t_id('ab'), 'Prueba borrado admin de baja', 'prueba-borrado-admin-baja@example.invalid', 'admin',    false),
  (public.t_id('ln'), 'Prueba borrado limpieza',      'prueba-borrado-limpieza@example.invalid',   'limpieza', true),
  (public.t_id('eq'), 'Prueba borrado equipo',        'prueba-borrado-equipo@example.invalid',     'equipo',   true);
-- 'sp' es un usuario autenticado sin fila en perfiles (no se crea nada)

INSERT INTO public.coches (id, nombre, activo) VALUES (public.t_id('c1'), 'Coche prueba borrado 1', true);
INSERT INTO public.limpieza_puntos (id, coche_id, nombre, pide_foto, orden, activo) VALUES
  (public.t_id('p1'), public.t_id('c1'), 'Cristales (prueba borrado)', true, 1, true);

-- Limpiezas con estado y fechas fijados a mano (sin triggers, como en limpieza_m5_m6.sql)
ALTER TABLE public.limpiezas DISABLE TRIGGER USER;
ALTER TABLE public.limpieza_resultados DISABLE TRIGGER USER;
INSERT INTO public.limpiezas (id, coche_id, semana, estado, limpiado_por, limpiado_en, revisado_por, revisado_en, comentario) VALUES
  (public.t_id('AV'), public.t_id('c1'), public.semana_de(public.t_hoy() - 140), 'aprobada',  public.t_id('ln'), now() - interval '130 days', public.t_id('a1'), now() - interval '91 days', ''),
  (public.t_id('RV'), public.t_id('c1'), public.semana_de(public.t_hoy() - 147), 'rechazada', public.t_id('ln'), now() - interval '130 days', public.t_id('a1'), now() - interval '91 days', 'Prueba: repetir'),
  (public.t_id('PV'), public.t_id('c1'), public.semana_de(public.t_hoy() - 154), 'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('RC'), public.t_id('c1'), public.semana_de(public.t_hoy() - 161), 'rechazada', public.t_id('ln'), now() - interval '130 days', public.t_id('a1'), now() - interval '91 days', 'Prueba: repetir'),
  (public.t_id('A9'), public.t_id('c1'), public.semana_de(public.t_hoy() - 168), 'aprobada',  public.t_id('ln'), now() - interval '130 days', public.t_id('a1'), now() - interval '89 days', ''),
  (public.t_id('R9'), public.t_id('c1'), public.semana_de(public.t_hoy() - 175), 'rechazada', public.t_id('ln'), now() - interval '130 days', public.t_id('a1'), now() - interval '89 days', 'Prueba: repetir'),
  (public.t_id('EV'), public.t_id('c1'), public.semana_de(public.t_hoy() - 182), 'enviada',   public.t_id('ln'), now() - interval '130 days', NULL, NULL, ''),
  (public.t_id('PR'), public.t_id('c1'), public.semana_de(public.t_hoy()),       'pendiente', NULL, NULL, NULL, NULL, '');
INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto)
SELECT public.t_id(k), public.t_id('p1'), true, public.t_ruta(k, 'p1.jpg')
FROM unnest(ARRAY['AV', 'RV', 'PV', 'RC', 'A9', 'R9', 'EV', 'PR']) k;
ALTER TABLE public.limpiezas ENABLE TRIGGER USER;
ALTER TABLE public.limpieza_resultados ENABLE TRIGGER USER;

-- Fotos en los buckets con su fecha de subida (created_at). Borrar por SQL exige
-- storage.allow_delete_query: se activa para que decida la política.
SELECT set_config('storage.allow_delete_query', 'true', true);
INSERT INTO storage.objects (bucket_id, name, created_at)
SELECT 'fotos-limpieza', public.t_ruta(k, 'p1.jpg'), now() - interval '125 days'
FROM unnest(ARRAY['AV', 'RV', 'PV', 'RC', 'A9', 'R9', 'EV', 'PR']) k;
INSERT INTO storage.objects (bucket_id, name, created_at) VALUES
  ('fotos-limpieza', public.t_ruta('AV', 'repetida.jpg'),     now() - interval '91 days'),
  ('fotos-limpieza', public.t_ruta('AV', 'nueva.jpg'),        now() - interval '89 days'),
  ('fotos-limpieza', public.t_ruta('AV', 'sin-fecha.jpg'),    NULL),
  -- Carpetas que no son de ninguna limpieza
  ('fotos-limpieza', public.t_ruta('nada', 'vieja.jpg'),      now() - interval '91 days'),
  ('fotos-limpieza', public.t_ruta('nada', 'nueva.jpg'),      now() - interval '89 days'),
  ('fotos-limpieza', public.t_ruta('nada', 'sin-fecha.jpg'),  NULL),
  ('fotos-limpieza', 'prueba-borrado-no-uuid/vieja.jpg',      now() - interval '91 days'),
  ('fotos-limpieza', 'prueba-borrado-no-uuid/nueva.jpg',      now() - interval '89 days'),
  ('fotos-limpieza', 'prueba-borrado-no-uuid/sin-fecha.jpg',  NULL),
  ('fotos-limpieza', 'prueba-borrado-suelta.jpg',             now() - interval '91 days'),  -- sin carpeta
  ('fotos-limpieza', 'dddddddd-dddd-4ddd-8ddd-dddd/casi-uuid.jpg', now() - interval '91 days');
-- Otros buckets, con un nombre que en fotos-limpieza sí ha caducado
INSERT INTO storage.buckets (id, name, public) VALUES ('prueba-borrado', 'prueba-borrado', false);
INSERT INTO storage.objects (bucket_id, name, created_at) VALUES
  ('prueba-borrado',  'prueba-borrado-no-uuid/vieja.jpg',      now() - interval '125 days'),
  ('fotos-articulos', 'prueba-borrado-no-uuid/vieja.jpg',      now() - interval '125 days'),
  ('fotos-articulos', 'prueba-borrado-no-uuid/otra.jpg',       now());

SELECT public.t_exigir('PREP las fotos conservan su fecha de subida',
  (SELECT created_at FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = public.t_ruta('AV', 'nueva.jpg')) = now() - interval '89 days'
  AND (SELECT count(*) = 3 AND bool_and(created_at IS NULL) FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = ANY (public.t_vigentes()) AND name LIKE '%/sin-fecha.jpg'),
  'Storage ha cambiado created_at al insertar: estas pruebas no valdrían');
SELECT public.t_exigir('PREP están todas',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = ANY (public.t_caducadas() || public.t_vigentes() || public.t_ruta('RC', 'p1.jpg')))
    = cardinality(public.t_caducadas()) + cardinality(public.t_vigentes()) + 1,
  'las listas t_caducadas() y t_vigentes() no coinciden con las fotos creadas');

-- =============================================================================
-- ESTRUCTURA (como dueño)
-- =============================================================================

-- Criterio B1: la función de la política es SECURITY DEFINER, STABLE y con search_path fijo; su dueño se salta la RLS; la regla de los 90 días no se copia y sigue cerrada a la app.
-- Esperado: authenticated ejecuta puede_borrar_foto_limpieza(); PUBLIC y anon no; nadie de la app ejecuta foto_limpieza_caduca().
SELECT public.t_exigir('B1 SECURITY DEFINER, STABLE y search_path = public',
  (SELECT prosecdef AND provolatile = 's' AND 'search_path=public' = ANY (proconfig) AND prorettype = 'boolean'::regtype
   FROM pg_proc WHERE oid = 'public.puede_borrar_foto_limpieza(text)'::regprocedure),
  'puede_borrar_foto_limpieza() no tiene la forma esperada');
SELECT public.t_exigir('B1 el dueño de la función se salta la RLS',
  (SELECT r.rolbypassrls OR r.rolsuper FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
   WHERE p.oid = 'public.puede_borrar_foto_limpieza(text)'::regprocedure),
  'el dueño no tiene BYPASSRLS: no vería las fotos y no dejaría borrar ninguna');
SELECT public.t_exigir('B1 usa la regla común y no la repite',
  (SELECT prosrc LIKE '%foto_limpieza_caduca(%' AND prosrc LIKE '%es_admin()%' AND prosrc NOT LIKE '%90%'
   FROM pg_proc WHERE oid = 'public.puede_borrar_foto_limpieza(text)'::regprocedure),
  'no llama a foto_limpieza_caduca() o es_admin(), o tiene condiciones propias');
SELECT public.t_exigir('B1 authenticated sí; PUBLIC y anon no',
  has_function_privilege('authenticated', 'public.puede_borrar_foto_limpieza(text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.puede_borrar_foto_limpieza(text)', 'EXECUTE')
  AND NOT EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                  WHERE p.oid = 'public.puede_borrar_foto_limpieza(text)'::regprocedure AND a.grantee = 0),
  'permisos de EXECUTE distintos de los esperados');
SELECT public.t_exigir('B1 foto_limpieza_caduca sigue cerrada a la app',
  NOT has_function_privilege('anon', 'public.foto_limpieza_caduca(uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.foto_limpieza_caduca(uuid, text)', 'EXECUTE'),
  'anon o authenticated pueden ejecutar la regla interna');

-- Criterio B2: solo cambia la política de DELETE; las de SELECT e INSERT del bucket quedan como estaban y sigue sin haber de UPDATE.
-- Esperado: una política por operación (DELETE, INSERT, SELECT) sobre el bucket, solo para authenticated; la de DELETE llama a la función nueva.
SELECT public.t_exigir('B2 una sola política por operación, para authenticated',
  (SELECT array_agg(cmd || ' ' || policyname ORDER BY cmd) = ARRAY['DELETE Borrar fotos de limpieza', 'INSERT Subir fotos de limpieza', 'SELECT Ver fotos de limpieza']
          AND bool_and(permissive = 'PERMISSIVE' AND roles::text[] = ARRAY['authenticated'])
   FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND concat(qual, with_check) LIKE '%fotos-limpieza%'),
  'hay políticas de más, de menos o para otros roles: si quedara la de borrado antigua, dejaría borrar todo');
SELECT public.t_exigir('B2 la de DELETE pide el bucket y la función nueva',
  (SELECT replace(qual, 'public.', '') = '((bucket_id = ''fotos-limpieza''::text) AND puede_borrar_foto_limpieza(name))'
   FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Borrar fotos de limpieza'),
  'la condición de borrado no es la esperada');
SELECT public.t_exigir('B2 la de SELECT no cambia',
  (SELECT replace(qual, 'public.', '') = '((bucket_id = ''fotos-limpieza''::text) AND en_limpieza())'
   FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Ver fotos de limpieza'),
  'ha cambiado «Ver fotos de limpieza»');
SELECT public.t_exigir('B2 la de INSERT no cambia',
  (SELECT with_check LIKE '%fotos-limpieza%' AND with_check LIKE '%en_limpieza()%' AND with_check LIKE '%split_part(objects.name%'
          AND with_check LIKE '%pendiente%' AND with_check LIKE '%rechazada%' AND with_check LIKE '%limpiado_por%' AND with_check LIKE '%uid()%'
          AND with_check NOT LIKE '%puede_borrar%'
   FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Subir fotos de limpieza'),
  'ha cambiado «Subir fotos de limpieza»');

-- =============================================================================
-- QUIÉN PUEDE
-- =============================================================================
-- Criterio B3: solo un admin activo borra fotos de limpieza; ni siquiera las caducadas las borra nadie más.
-- Esperado: anon no ejecuta la función (42501) ni borra; limpieza, equipo, admin de baja y usuario sin perfil reciben false, sin error, y borran 0.
SELECT public.t_como(NULL, 'anon');
SELECT public.t_error_con('B3 anon no ejecuta la función', format('SELECT public.puede_borrar_foto_limpieza(%L)', public.t_ruta('AV', 'p1.jpg')), ARRAY['42501']);
SELECT public.t_no('B3 anon no borra', public.t_borrar('fotos-limpieza', public.t_caducadas() || public.t_vigentes()));
DO $$
DECLARE quien text;
BEGIN
  FOREACH quien IN ARRAY ARRAY['ln', 'eq', 'ab', 'sp'] LOOP
    PERFORM public.t_como(public.t_id(quien));
    PERFORM public.t_ver('B3 ' || quien || ': la función contesta false', format('SELECT 1 WHERE public.puede_borrar_foto_limpieza(%L) IS FALSE', public.t_ruta('AV', 'p1.jpg')), 1);
    PERFORM public.t_no('B3 ' || quien || ' no borra', public.t_borrar('fotos-limpieza', public.t_caducadas() || public.t_vigentes()));
  END LOOP;
END $$;
SELECT public.t_dueno();
SELECT public.t_exigir('B3 siguen todas las fotos',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = ANY (public.t_caducadas() || public.t_vigentes()))
    = cardinality(public.t_caducadas()) + cardinality(public.t_vigentes()),
  'alguien que no es admin borró una foto');

-- =============================================================================
-- LO QUE EL ADMIN NO BORRA
-- =============================================================================
-- Criterio B4: el admin no borra ninguna foto vigente de una limpieza, una a una.
-- Esperado: 0 filas en cada caso, sin error.
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_no('B4 foto de hace 89 días de una aprobada caducada', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('AV', 'nueva.jpg')]));
SELECT public.t_no('B4 foto sin fecha de una aprobada caducada', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('AV', 'sin-fecha.jpg')]));
SELECT public.t_no('B4 foto antigua de una aprobada hace 89 días', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('A9', 'p1.jpg')]));
SELECT public.t_no('B4 foto antigua de una rechazada hace 89 días', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('R9', 'p1.jpg')]));
SELECT public.t_no('B4 foto antigua de una enviada sin revisar', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('EV', 'p1.jpg')]));
SELECT public.t_no('B4 foto antigua de una pendiente de esta semana', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('PR', 'p1.jpg')]));

-- Criterio B5: tampoco una que no es de ninguna limpieza si es reciente o no tiene fecha; una carpeta que no es un uuid no da error.
-- Esperado: 0 filas en cada caso, sin error de conversión (t_no falla con cualquier sqlstate 22xxx).
SELECT public.t_no('B5 huérfana de hace 89 días', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('nada', 'nueva.jpg')]));
SELECT public.t_no('B5 huérfana sin fecha', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('nada', 'sin-fecha.jpg')]));
SELECT public.t_no('B5 carpeta que no es uuid, de hace 89 días', public.t_borrar('fotos-limpieza', ARRAY['prueba-borrado-no-uuid/nueva.jpg']));
SELECT public.t_no('B5 carpeta que no es uuid, sin fecha', public.t_borrar('fotos-limpieza', ARRAY['prueba-borrado-no-uuid/sin-fecha.jpg']));

-- Criterio B6: con la duda, la función dice que no.
-- Esperado: false (ni NULL ni error) con una ruta vacía, NULL o que no está en el bucket.
SELECT public.t_ver('B6 NULL, vacía o inexistente: false',
  format('SELECT 1 FROM unnest(ARRAY[NULL, %L, %L, %L]) r WHERE public.puede_borrar_foto_limpieza(r) IS FALSE', '', 'prueba-borrado-no-existe.jpg', public.t_ruta('AV', 'no-existe.jpg')), 4);

-- =============================================================================
-- LA MISMA REGLA QUE fotos_caducadas()
-- =============================================================================
-- Criterio B7: la política deja borrar justo lo que fotos_caducadas() manda borrar. Se mira todo el bucket (solo lectura).
-- Esperado: ninguna foto en la que no coincidan, y se pueden borrar todas las de t_caducadas().
SELECT public.t_ver('B7 coinciden en todo el bucket',
  $f$SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'fotos-limpieza' AND o.name IS NOT NULL
     AND public.puede_borrar_foto_limpieza(o.name) IS DISTINCT FROM (o.name IN (SELECT f FROM public.fotos_caducadas() f))$f$, 0);
SELECT public.t_ver('B7 las caducadas de prueba se pueden borrar',
  'SELECT 1 FROM unnest(public.t_caducadas()) r WHERE public.puede_borrar_foto_limpieza(r)', cardinality(public.t_caducadas()));

-- =============================================================================
-- LA LIMPIEZA CAMBIA ENTRE LA LISTA Y EL BORRADO
-- =============================================================================
-- Criterio B8: si una rechazada caducada se vuelve a enviar después de pedir fotos_caducadas(), su foto no se borra ni se vacía su ruta.
-- Esperado: RC sale en la lista; pasa a enviada; el borrado con esa ruta da 0 filas, la foto se sigue viendo en el bucket (así la app no vacía su ruta) y vaciar_fotos() devuelve 0.
SELECT public.t_exigir('B8 antes: la foto de RC está en la lista', public.t_en_caducadas(public.t_ruta('RC', 'p1.jpg')), 'no sale RC');
SELECT public.t_dueno();
ALTER TABLE public.limpiezas DISABLE TRIGGER USER;
UPDATE public.limpiezas SET estado = 'enviada', limpiado_en = now() WHERE id = public.t_id('RC');
ALTER TABLE public.limpiezas ENABLE TRIGGER USER;
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_no('B8 el admin ya no la borra', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('RC', 'p1.jpg')]));
SELECT public.t_ver('B8 la app la sigue viendo en el bucket',
  format('SELECT 1 FROM storage.objects WHERE bucket_id = %L AND name = %L', 'fotos-limpieza', public.t_ruta('RC', 'p1.jpg')), 1);
SELECT public.t_exigir('B8 vaciar_fotos() tampoco la toca', public.vaciar_fotos(ARRAY[public.t_ruta('RC', 'p1.jpg')]) = 0, 'vació la ruta de una enviada');
SELECT public.t_dueno();
SELECT public.t_exigir('B8 el resultado conserva su ruta',
  (SELECT ruta_foto FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('RC') AND punto_id = public.t_id('p1')) = public.t_ruta('RC', 'p1.jpg'),
  'el resultado se quedó sin ruta con la foto en el bucket');

-- =============================================================================
-- LO QUE EL ADMIN SÍ BORRA
-- =============================================================================
-- Criterio B9: el admin borra las caducadas, también mezcladas con vigentes en la misma petición, y solo esas.
-- Esperado: de una en una, AV/p1 (aprobada hace 91 días), nada/vieja (huérfana) y la de la carpeta que no es uuid; con todas las demás en una petición, se borran justo las caducadas que quedaban.
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_ok('B9 foto caducada de una aprobada', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('AV', 'p1.jpg')]));
SELECT public.t_ok('B9 huérfana de hace 91 días', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('nada', 'vieja.jpg')]));
SELECT public.t_ok('B9 carpeta que no es uuid, de hace 91 días', public.t_borrar('fotos-limpieza', ARRAY['prueba-borrado-no-uuid/vieja.jpg']));
DO $$
DECLARE borradas text[]; quedaban text[];
BEGIN
  SELECT array_agg(r ORDER BY r) INTO quedaban FROM unnest(public.t_caducadas()) r
  WHERE r NOT IN (public.t_ruta('AV', 'p1.jpg'), public.t_ruta('nada', 'vieja.jpg'), 'prueba-borrado-no-uuid/vieja.jpg');
  WITH d AS (
    DELETE FROM storage.objects
    WHERE bucket_id = 'fotos-limpieza' AND name = ANY (public.t_caducadas() || public.t_vigentes() || public.t_ruta('RC', 'p1.jpg'))
    RETURNING name
  )
  SELECT array_agg(name ORDER BY name) INTO borradas FROM d;
  PERFORM public.t_exigir('B9 todas en una petición: solo las caducadas', borradas = quedaban,
    'borradas: ' || coalesce(borradas::text, 'ninguna') || '; se esperaban: ' || quedaban::text);
END $$;
SELECT public.t_exigir('B9 y después vaciar_fotos() vacía sus tres resultados',
  public.vaciar_fotos(public.t_caducadas() || public.t_vigentes()) = 3, 'no vació justo AV, RV y PV');
SELECT public.t_dueno();
SELECT public.t_exigir('B9 quedan todas las vigentes y RC',
  (SELECT array_agg(name ORDER BY name) FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = ANY (public.t_caducadas() || public.t_vigentes() || public.t_ruta('RC', 'p1.jpg')))
    = (SELECT array_agg(r ORDER BY r) FROM unnest(public.t_vigentes() || public.t_ruta('RC', 'p1.jpg')) r),
  'falta una foto vigente o sobra una caducada');
SELECT public.t_exigir('B9 ningún resultado de prueba apunta a una foto que no está',
  NOT EXISTS (SELECT 1 FROM public.limpieza_resultados r WHERE r.punto_id = public.t_id('p1') AND r.ruta_foto IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'fotos-limpieza' AND o.name = r.ruta_foto)),
  'hay un resultado con ruta y sin foto');

-- =============================================================================
-- OTROS BUCKETS Y LAS OTRAS OPERACIONES
-- =============================================================================
-- Criterio B10: los demás buckets no cambian, aunque la foto se llame como una caducada de fotos-limpieza.
-- Esperado: nadie borra en un bucket sin políticas; de fotos-articulos borran equipo y admin (es_usuario()), también fotos recientes, y limpieza no.
INSERT INTO storage.objects (bucket_id, name, created_at) VALUES ('fotos-limpieza', 'prueba-borrado-no-uuid/vieja.jpg', now() - interval '91 days');
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_ver('B10 control: ese nombre ha caducado en fotos-limpieza', 'SELECT 1 WHERE public.puede_borrar_foto_limpieza(''prueba-borrado-no-uuid/vieja.jpg'')', 1);
SELECT public.t_no('B10 el admin no borra en un bucket sin políticas', public.t_borrar('prueba-borrado', ARRAY['prueba-borrado-no-uuid/vieja.jpg']));
SELECT public.t_ok('B10 el admin borra una foto de artículo', public.t_borrar('fotos-articulos', ARRAY['prueba-borrado-no-uuid/vieja.jpg']));
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_no('B10 limpieza no borra fotos de artículos', public.t_borrar('fotos-articulos', ARRAY['prueba-borrado-no-uuid/otra.jpg']));
SELECT public.t_como(public.t_id('eq'));
SELECT public.t_ok('B10 equipo borra una foto de artículo de hoy', public.t_borrar('fotos-articulos', ARRAY['prueba-borrado-no-uuid/otra.jpg']));

-- Criterio B11: ver y subir fotos de limpieza funciona como antes, y nadie las sobrescribe.
-- Esperado: admin y limpieza ven las de prueba y suben a la pendiente de esta semana, no a una enviada; equipo y anon ni ven ni suben; UPDATE, 0 filas.
DO $$
DECLARE
  quien text;
  ver text := format('SELECT 1 FROM storage.objects WHERE bucket_id = %L AND name = ANY (%L::text[])', 'fotos-limpieza', public.t_vigentes());
BEGIN
  FOREACH quien IN ARRAY ARRAY['a1', 'ln'] LOOP
    PERFORM public.t_como(public.t_id(quien));
    PERFORM public.t_ver('B11 ' || quien || ' ve las fotos', ver, cardinality(public.t_vigentes()));
    PERFORM public.t_ok('B11 ' || quien || ' sube a una pendiente', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_ruta('PR', quien || '.jpg')));
    PERFORM public.t_no('B11 ' || quien || ' no sube a una enviada', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_ruta('EV', quien || '.jpg')));
    PERFORM public.t_no('B11 ' || quien || ' no sobrescribe', format('UPDATE storage.objects SET metadata = %L::jsonb WHERE bucket_id = %L AND name = ANY (%L::text[])', '{"x": 1}', 'fotos-limpieza', public.t_vigentes()));
    PERFORM public.t_no('B11 ' || quien || ' no borra la que acaba de subir', public.t_borrar('fotos-limpieza', ARRAY[public.t_ruta('PR', quien || '.jpg')]));
  END LOOP;
  PERFORM public.t_como(public.t_id('eq'));
  PERFORM public.t_ver('B11 equipo no ve ninguna', ver, 0);
  PERFORM public.t_no('B11 equipo no sube', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_ruta('PR', 'eq.jpg')));
  PERFORM public.t_como(NULL, 'anon');
  PERFORM public.t_ver('B11 anon no ve ninguna', ver, 0);
  PERFORM public.t_no('B11 anon no sube', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_ruta('PR', 'anon.jpg')));
END $$;

-- Criterio B12: las pruebas no han tocado nada real.
-- Esperado: la huella de los objetos, limpiezas y resultados que no son de prueba es la de antes de empezar.
SELECT public.t_dueno();
SELECT public.t_exigir('B12 lo real sigue igual', public.t_huella() = current_setting('prueba.huella'), 'ha cambiado algo que no es de prueba');

-- =============================================================================
-- FIN
-- =============================================================================
DO $$
BEGIN
  RAISE NOTICE 'TODAS LAS PRUEBAS DEL BORRADO DE FOTOS PASAN. Se deshace todo con ROLLBACK.';
END $$;

ROLLBACK;
