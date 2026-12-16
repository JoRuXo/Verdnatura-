-- =============================================================================
-- Pruebas SQL de las notas de los coches, que solo lee el jefe, y de guardar_coche().
-- Migración: 20261218000000_limpieza_notas_jefe.sql
-- =============================================================================
-- Se ejecutan DESPUÉS de esa migración. No dependen de los otros archivos de
-- pruebas: las ayudas t_* están copiadas aquí.
--
-- Cómo se ejecuta (solo con confirmación de Alberto): pegar todo el archivo en
-- el editor SQL de Supabase, o
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/pruebas/limpieza_notas_jefe.sql
-- Corre como el dueño de las tablas (postgres): prepara datos con permisos de
-- sobra y después simula cada rol con t_como() (set local role authenticated +
-- request.jwt.claims). t_dueno() vuelve al dueño sin usuario.
--
-- Todo va dentro de BEGIN ... ROLLBACK: no deja nada. Todo es inventado (uuid
-- fijos, nombres «Prueba ...», coches «Coche prueba notas N», correos
-- @example.invalid). La primera comprobación que falle lanza «FALLA [...]» y
-- aborta; cada una que pasa deja un NOTICE «ok [...]».
--
-- La base real ya tiene datos: ningún cambio va sin el id de un dato de prueba, y
-- al final (N10) se comprueba que los coches y las notas reales siguen igual.
-- Que la migración copia bien las notas que ya había no se puede probar aquí (la
-- columna antigua ya no existe): lo comprueba la propia migración.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Ayudas de prueba (copiadas de limpieza_dibujos.sql; desaparecen con el ROLLBACK)
-- -----------------------------------------------------------------------------

/** uuid fijos de los datos de prueba. */
CREATE FUNCTION public.t_id(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'a1' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa11'  -- admin activo, el jefe
    WHEN 'ab' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa12'  -- admin dado de baja
    WHEN 'ln' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa13'  -- limpieza activo, el empleado
    WHEN 'eq' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa14'  -- equipo
    WHEN 'c1' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb11'  -- coche con notas, un punto y una limpieza
    WHEN 'c2' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb12'  -- coche sin fila de notas, dado de baja
    WHEN 'c6' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb16'  -- coche con notas, para editarlo sin tocarlas
    WHEN 'c9' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb19'  -- coche que no existe
    WHEN 'p1' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc11'  -- punto propio de c1
    WHEN 'l1' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee11'  -- limpieza pendiente de c1
  END::uuid
$$;

/** Ejecuta una sentencia con el rol actual y devuelve 'OK:<filas>' o 'ERR:<sqlstate>:<mensaje> [hint=<código>]'. */
CREATE FUNCTION public.t_intentar(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint; pista text;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN 'OK:' || n;
EXCEPTION WHEN others THEN
  GET STACKED DIAGNOSTICS pista = PG_EXCEPTION_HINT;
  RETURN 'ERR:' || SQLSTATE || ':' || SQLERRM || ' [hint=' || coalesce(pista, '') || ']';
END $$;

/** La sentencia no puede cambiar nada: error de permisos (42501) o 0 filas por RLS. */
CREATE FUNCTION public.t_no(p_crit text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := public.t_intentar(p_sql);
BEGIN
  IF r <> 'OK:0' AND r NOT LIKE 'ERR:42501:%' THEN
    RAISE EXCEPTION 'FALLA [%]: debía quedar bloqueada por permisos y dio %. SQL: %', p_crit, r, p_sql;
  END IF;
  RAISE NOTICE 'ok [%]: bloqueado (%)', p_crit, r;
END $$;

/** La sentencia tiene que fallar con ese sqlstate y, si se indica, con ese texto (restricción, columna o hint). */
CREATE FUNCTION public.t_error_con(p_crit text, p_sql text, p_estado text, p_texto text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := public.t_intentar(p_sql);
BEGIN
  IF r NOT LIKE 'ERR:' || p_estado || ':%' OR strpos(r, p_texto) = 0 THEN
    RAISE EXCEPTION 'FALLA [%]: se esperaba el error % (%), resultado: %. SQL: %', p_crit, p_estado, p_texto, r, p_sql;
  END IF;
  RAISE NOTICE 'ok [%]: %', p_crit, r;
END $$;

/** La sentencia tiene que funcionar y afectar justo a una fila. */
CREATE FUNCTION public.t_ok(p_crit text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := public.t_intentar(p_sql);
BEGIN
  IF r <> 'OK:1' THEN
    RAISE EXCEPTION 'FALLA [%]: debía cambiar una fila y dio %. SQL: %', p_crit, r, p_sql;
  END IF;
  RAISE NOTICE 'ok [%]: permitido', p_crit;
END $$;

/** La consulta tiene que devolver exactamente p_esperado filas con el rol actual. */
CREATE FUNCTION public.t_ver(p_crit text, p_sql text, p_esperado bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  EXECUTE 'SELECT count(*) FROM (' || p_sql || ') x' INTO n;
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

/** Vuelve al dueño y quita el usuario simulado. */
CREATE FUNCTION public.t_dueno() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
END $$;

/** La llamada a guardar_coche() como texto, para ejecutarla con cada rol. */
CREATE FUNCTION public.t_guardar(p_id uuid, p_nombre text, p_notas text, p_orden integer DEFAULT NULL, p_ilustracion text DEFAULT NULL)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT format('SELECT public.guardar_coche(p_id => %L, p_nombre => %L, p_nombre_en => %L, p_ilustracion => %L, p_alias => %L, p_notas => %L, p_orden => %L)',
                p_id, p_nombre, '', p_ilustracion, '', p_notas, p_orden)
$$;

/** Permisos que tiene un rol (o PUBLIC, con '') en coches_notas, ordenados. */
CREATE FUNCTION public.t_permisos(p_rol text) RETURNS text[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(array_agg(a.privilege_type::text ORDER BY a.privilege_type::text), '{}')
  FROM pg_class c, LATERAL aclexplode(c.relacl) a
  WHERE c.oid = 'public.coches_notas'::regclass
    AND a.grantee = CASE WHEN p_rol = '' THEN 0::oid ELSE (SELECT r.oid FROM pg_roles r WHERE r.rolname = p_rol) END
$$;

/** Huella de todos los coches y notas, salvo los que se indiquen. */
CREATE FUNCTION public.t_huella(p_menos uuid[]) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT md5(concat_ws('|',
    (SELECT count(*) || md5(coalesce(string_agg(c::text, ',' ORDER BY c.id), '')) FROM public.coches c WHERE c.id <> ALL (p_menos)),
    (SELECT count(*) || md5(coalesce(string_agg(n::text, ',' ORDER BY n.coche_id), '')) FROM public.coches_notas n WHERE n.coche_id <> ALL (p_menos))))
$$;

/** Huella de todo lo que cuelga de los coches: puntos, limpiezas, resultados y eventos. */
CREATE FUNCTION public.t_huella_resto() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT md5(concat_ws('|',
    (SELECT count(*) || md5(coalesce(string_agg(p::text, ',' ORDER BY p.id), '')) FROM public.limpieza_puntos p),
    (SELECT count(*) || md5(coalesce(string_agg(l::text, ',' ORDER BY l.id), '')) FROM public.limpiezas l),
    (SELECT count(*) || md5(coalesce(string_agg(r::text, ',' ORDER BY r.limpieza_id, r.punto_id), '')) FROM public.limpieza_resultados r),
    (SELECT count(*) || md5(coalesce(string_agg(e::text, ',' ORDER BY e.id), '')) FROM public.limpieza_eventos e)))
$$;

-- -----------------------------------------------------------------------------
-- Datos de prueba (como dueño; RLS no cuenta aquí)
-- -----------------------------------------------------------------------------
SELECT public.t_dueno();
SELECT set_config('prueba.huella', public.t_huella('{}'), true);

-- Usuarios inventados, sin contraseña: nunca inician sesión, solo se simula su uid
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email, '', now(),
       '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
FROM (VALUES
  (public.t_id('a1'), 'prueba-notas-admin@example.invalid'),
  (public.t_id('ab'), 'prueba-notas-admin-baja@example.invalid'),
  (public.t_id('ln'), 'prueba-notas-limpieza@example.invalid'),
  (public.t_id('eq'), 'prueba-notas-equipo@example.invalid')
) AS v (id, email);

INSERT INTO public.perfiles (id, nombre, email, rol, activo) VALUES
  (public.t_id('a1'), 'Prueba notas admin',         'prueba-notas-admin@example.invalid',      'admin',    true),
  (public.t_id('ab'), 'Prueba notas admin de baja', 'prueba-notas-admin-baja@example.invalid', 'admin',    false),
  (public.t_id('ln'), 'Prueba notas limpieza',      'prueba-notas-limpieza@example.invalid',   'limpieza', true),
  (public.t_id('eq'), 'Prueba notas equipo',        'prueba-notas-equipo@example.invalid',     'equipo',   true);

-- Con fecha antigua, para ver que al editar cambia updated_at y no created_at
INSERT INTO public.coches (id, nombre, nombre_en, ilustracion, alias, orden, activo, created_at, updated_at) VALUES
  (public.t_id('c1'), 'Coche prueba notas 1', 'Test car 1', 'carretilla', 'PN-1', 901, true,  '2026-01-01', '2026-01-01'),
  (public.t_id('c2'), 'Coche prueba notas 2', '',           NULL,         '',     902, false, '2026-01-01', '2026-01-01'),
  (public.t_id('c6'), 'Coche prueba notas 6', '',           NULL,         '',     906, true,  '2026-01-01', '2026-01-01');
INSERT INTO public.coches_notas (coche_id, notas, created_at, updated_at) VALUES
  (public.t_id('c1'), 'Nota inventada 1', '2026-01-01', '2026-01-01'),
  (public.t_id('c6'), 'Nota inventada 6', '2026-01-01', '2026-01-01');
INSERT INTO public.limpieza_puntos (id, coche_id, nombre, orden) VALUES (public.t_id('p1'), public.t_id('c1'), 'Punto prueba notas 1', 901);
INSERT INTO public.limpiezas (id, coche_id, semana) VALUES (public.t_id('l1'), public.t_id('c1'), '2026-01-06');
INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho) VALUES (public.t_id('l1'), public.t_id('p1'), true);

-- =============================================================================
-- ESTRUCTURA (como dueño)
-- =============================================================================

-- Criterio N1: las notas viven en su tabla y la columna antigua no existe.
-- Esperado: cuatro columnas; clave primaria coche_id; foránea a coches con ON DELETE RESTRICT; límite con nombre; coches sin notas.
SELECT public.t_exigir('N1 columnas de coches_notas',
  (SELECT array_agg(concat_ws(' ', column_name, data_type, is_nullable, coalesce(column_default, '-')) ORDER BY column_name)
   FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'coches_notas')
  = ARRAY['coche_id uuid NO -', 'created_at timestamp with time zone NO now()', 'notas text NO ''''::text', 'updated_at timestamp with time zone NO now()'],
  'la tabla no tiene la forma del contrato');
SELECT public.t_exigir('N1 coches ya no tiene la columna notas',
  NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'coches' AND column_name = 'notas'),
  'coches.notas sigue existiendo');
SELECT public.t_exigir('N1 clave primaria, foránea y límite',
  (SELECT bool_or(contype = 'p' AND pg_get_constraintdef(oid) = 'PRIMARY KEY (coche_id)')
      AND bool_or(contype = 'f' AND confrelid = 'public.coches'::regclass AND confdeltype = 'r')
      AND bool_or(contype = 'c' AND conname = 'coches_notas_notas_check')
   FROM pg_constraint WHERE conrelid = 'public.coches_notas'::regclass),
  'falta una restricción o no es la del contrato');

-- Criterio N2: RLS solo con es_admin() y permisos justos.
-- Esperado: RLS activado; tres políticas (SELECT, INSERT, UPDATE) para authenticated, todas con es_admin(); anon y PUBLIC, nada; authenticated, solo esos tres permisos.
SELECT public.t_exigir('N2 RLS activado', (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.coches_notas'::regclass), 'RLS apagado');
SELECT public.t_exigir('N2 tres políticas, solo es_admin()',
  (SELECT array_agg(cmd ORDER BY cmd) = ARRAY['INSERT', 'SELECT', 'UPDATE']
      AND bool_and(roles = '{authenticated}')
      AND bool_and(cmd = 'INSERT' OR qual IN ('es_admin()', 'public.es_admin()'))
      AND bool_and(cmd = 'SELECT' OR with_check IN ('es_admin()', 'public.es_admin()'))
   FROM pg_policies WHERE schemaname = 'public' AND tablename = 'coches_notas'),
  'las políticas no son las del contrato');
SELECT public.t_exigir('N2 permisos de tabla',
  public.t_permisos('anon') = '{}' AND public.t_permisos('') = '{}'
  AND public.t_permisos('authenticated') = ARRAY['INSERT', 'SELECT', 'UPDATE'],
  concat_ws(' ', 'anon', public.t_permisos('anon')::text, 'PUBLIC', public.t_permisos('')::text, 'authenticated', public.t_permisos('authenticated')::text));

-- Criterio N3: fuera de tiempo real.
-- Esperado: coches_notas no está en ninguna publicación.
SELECT public.t_exigir('N3 fuera de tiempo real',
  NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE schemaname = 'public' AND tablename = 'coches_notas'),
  'coches_notas está en una publicación');

-- Criterio N4: guardar_coche() corre con los permisos de quien llama y solo la ejecuta quien ha entrado.
-- Esperado: una sola versión, SECURITY INVOKER, search_path = public, EXECUTE para authenticated; ni anon ni PUBLIC.
SELECT public.t_exigir('N4 guardar_coche: una versión, INVOKER y search_path',
  (SELECT count(*) = 1 AND bool_and(NOT prosecdef AND proconfig = ARRAY['search_path=public'] AND prorettype = 'uuid'::regtype)
   FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'guardar_coche'),
  'la función no es la del contrato');
-- anon hereda lo de PUBLIC: si PUBLIC pudiera, anon también saldría
SELECT public.t_exigir('N4 guardar_coche: permisos',
  has_function_privilege('authenticated', 'public.guardar_coche(uuid,text,text,text,text,text,integer)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.guardar_coche(uuid,text,text,text,text,text,integer)', 'EXECUTE'),
  'anon o PUBLIC la pueden ejecutar, o authenticated no');

-- =============================================================================
-- EL JEFE
-- =============================================================================
-- Criterio N5: alta con guardar_coche().
-- Esperado: devuelve el id; el coche queda activo con sus campos y su orden, y sus notas en la otra tabla. Sin p_orden, orden 0. Sin dibujo, NULL.
SELECT public.t_como(public.t_id('a1'));
SELECT set_config('prueba.c3', public.guardar_coche(NULL, 'Coche prueba notas 3', 'Test car 3', 'transpaleta', 'PN-3', 'Nota inventada 3', 903)::text, true);
SELECT public.t_ver('N5 el coche queda como se guardó',
  format('SELECT 1 FROM public.coches WHERE id = %L AND nombre = %L AND nombre_en = %L AND ilustracion = %L AND alias = %L AND orden = 903 AND activo',
         current_setting('prueba.c3'), 'Coche prueba notas 3', 'Test car 3', 'transpaleta', 'PN-3'), 1);
SELECT public.t_ver('N5 y sus notas', format('SELECT 1 FROM public.coches_notas WHERE coche_id = %L AND notas = %L', current_setting('prueba.c3'), 'Nota inventada 3'), 1);
-- Por nombre y sin p_orden, como la puede llamar la app
SELECT set_config('prueba.c4', public.guardar_coche(p_id => NULL, p_nombre => 'Coche prueba notas 4', p_nombre_en => '', p_ilustracion => NULL, p_alias => '', p_notas => '')::text, true);
SELECT public.t_ver('N5 sin p_orden queda en 0, sin dibujo y con las notas vacías',
  format('SELECT 1 FROM public.coches c JOIN public.coches_notas n ON n.coche_id = c.id WHERE c.id = %L AND c.orden = 0 AND c.ilustracion IS NULL AND n.notas = %L', current_setting('prueba.c4'), ''), 1);
-- Esperado: con p_notas NULL se crea el coche, sin fila de notas.
SELECT set_config('prueba.c7', public.guardar_coche(NULL, 'Coche prueba notas 7', '', NULL, '', NULL, 907)::text, true);
SELECT public.t_ver('N5 alta con notas NULL: el coche está', format('SELECT 1 FROM public.coches WHERE id = %L AND nombre = %L AND orden = 907 AND activo', current_setting('prueba.c7'), 'Coche prueba notas 7'), 1);
SELECT public.t_ver('N5 alta con notas NULL: sin fila de notas', format('SELECT 1 FROM public.coches_notas WHERE coche_id = %L', current_setting('prueba.c7')), 0);

-- Criterio N6: edición con guardar_coche().
-- Esperado: cambian los cinco campos y ninguno más (ni orden, aunque se mande otro, ni activo ni created_at); updated_at se pone al día; no cambia nada que cuelgue de los coches.
SELECT public.t_dueno();
SELECT set_config('prueba.resto', public.t_huella_resto(), true);
SELECT set_config('prueba.otros', public.t_huella(ARRAY[public.t_id('c1')]), true);
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_exigir('N6 editar devuelve el mismo id',
  public.guardar_coche(public.t_id('c1'), 'Coche prueba notas 1 editado', 'Test car 1 edited', 'tractor-verde', 'PN-1b', 'Nota inventada 1 editada', 5) = public.t_id('c1'),
  'devolvió otro id');
SELECT public.t_ver('N6 cambian los campos y no orden, activo ni created_at',
  format('SELECT 1 FROM public.coches WHERE id = %L AND nombre = %L AND nombre_en = %L AND ilustracion = %L AND alias = %L AND orden = 901 AND activo AND created_at = %L AND updated_at = now()',
         public.t_id('c1'), 'Coche prueba notas 1 editado', 'Test car 1 edited', 'tractor-verde', 'PN-1b', '2026-01-01'), 1);
SELECT public.t_ver('N6 cambian las notas, en la misma fila',
  format('SELECT 1 FROM public.coches_notas WHERE coche_id = %L AND notas = %L AND created_at = %L AND updated_at = now()', public.t_id('c1'), 'Nota inventada 1 editada', '2026-01-01'), 1);
SELECT public.t_dueno();
SELECT public.t_exigir('N6 puntos, limpiezas, resultados y eventos siguen igual', public.t_huella_resto() = current_setting('prueba.resto'), 'editar un coche cambió algo más');
SELECT public.t_exigir('N6 los demás coches y sus notas siguen igual', public.t_huella(ARRAY[public.t_id('c1')]) = current_setting('prueba.otros'), 'editar un coche cambió otro');
-- Esperado: con p_notas NULL cambia el coche y la fila de notas queda igual, también updated_at; con '' se vacía.
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_ok('N6 editar con notas NULL', public.t_guardar(public.t_id('c6'), 'Coche prueba notas 6 editado', NULL, NULL, 'carretilla'));
SELECT public.t_ver('N6 con notas NULL cambia lo demás',
  format('SELECT 1 FROM public.coches WHERE id = %L AND nombre = %L AND ilustracion = %L AND updated_at = now()', public.t_id('c6'), 'Coche prueba notas 6 editado', 'carretilla'), 1);
SELECT public.t_ver('N6 con notas NULL la nota queda igual',
  format('SELECT 1 FROM public.coches_notas WHERE coche_id = %L AND notas = %L AND created_at = %L AND updated_at = %L', public.t_id('c6'), 'Nota inventada 6', '2026-01-01', '2026-01-01'), 1);
SELECT public.t_ok('N6 editar con notas vacías', public.t_guardar(public.t_id('c6'), 'Coche prueba notas 6 editado', ''));
SELECT public.t_ver('N6 con notas vacías la nota se vacía',
  format('SELECT 1 FROM public.coches_notas WHERE coche_id = %L AND notas = %L AND updated_at = now()', public.t_id('c6'), ''), 1);
-- Esperado: un coche sin fila de notas sigue sin ella si se edita con NULL.
SELECT public.t_ok('N6 editar con notas NULL un coche sin fila', public.t_guardar(public.t_id('c2'), 'Coche prueba notas 2 editado', NULL));
SELECT public.t_ver('N6 ese coche cambia', format('SELECT 1 FROM public.coches WHERE id = %L AND nombre = %L', public.t_id('c2'), 'Coche prueba notas 2 editado'), 1);
SELECT public.t_ver('N6 y sigue sin fila de notas', format('SELECT 1 FROM public.coches_notas WHERE coche_id = %L', public.t_id('c2')), 0);
-- Esperado: la estrena al editarlo con notas, y sigue de baja; el dibujo y las notas se pueden quitar.
SELECT public.t_ok('N6 editar un coche sin fila de notas', public.t_guardar(public.t_id('c2'), 'Coche prueba notas 2', 'Nota inventada 2', NULL, 'carretilla'));
SELECT public.t_ver('N6 tiene sus notas y sigue de baja y en su orden',
  format('SELECT 1 FROM public.coches c JOIN public.coches_notas n ON n.coche_id = c.id WHERE c.id = %L AND NOT c.activo AND c.orden = 902 AND c.ilustracion = %L AND n.notas = %L', public.t_id('c2'), 'carretilla', 'Nota inventada 2'), 1);
SELECT public.t_ok('N6 quitar el dibujo y las notas', public.t_guardar(public.t_id('c2'), 'Coche prueba notas 2', ''));
SELECT public.t_ver('N6 quedan vacíos y la fila de notas no se borra',
  format('SELECT 1 FROM public.coches c JOIN public.coches_notas n ON n.coche_id = c.id WHERE c.id = %L AND c.ilustracion IS NULL AND n.notas = %L', public.t_id('c2'), ''), 1);
-- Esperado: un id que no existe da sin_permiso y no crea nada.
SELECT public.t_error_con('N6 editar un coche que no existe', public.t_guardar(public.t_id('c9'), 'Coche prueba notas 9', 'x'), 'P0001', '[hint=sin_permiso]');
SELECT public.t_ver('N6 no se ha creado', format('SELECT 1 FROM public.coches WHERE id = %L OR nombre = %L', public.t_id('c9'), 'Coche prueba notas 9'), 0);

-- Criterio N7: o se guarda todo o nada.
-- Esperado: 1000 caracteres valen; con 1001 (23514) en las notas no queda el coche nuevo ni cambia el que había, y un coche no válido no cambia las notas. NULL en nombre, nombre_en o alias da 23502.
SELECT public.t_ok('N7 notas de 1000 caracteres', public.t_guardar(public.t_id('c1'), 'Coche prueba notas 1', repeat('ñ', 1000)));
SELECT public.t_dueno();
SELECT set_config('prueba.todo', public.t_huella('{}'), true);
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_error_con('N7 alta con notas de 1001', public.t_guardar(NULL, 'Coche prueba notas 5', repeat('x', 1001), 905), '23514', 'coches_notas_notas_check');
SELECT public.t_error_con('N7 alta con nombre NULL', public.t_guardar(NULL, NULL, 'No se tiene que guardar', 905), '23502', '"nombre"');
SELECT public.t_error_con('N7 edición con notas de 1001', public.t_guardar(public.t_id('c1'), 'No se tiene que guardar', repeat('x', 1001)), '23514', 'coches_notas_notas_check');
SELECT public.t_error_con('N7 edición con nombre NULL', public.t_guardar(public.t_id('c1'), NULL, 'No se tiene que guardar'), '23502', '"nombre"');
SELECT public.t_error_con('N7 edición con nombre_en NULL', format('SELECT public.guardar_coche(%L, %L, NULL, NULL, %L, %L)', public.t_id('c1'), 'No se tiene que guardar', '', 'x'), '23502', '"nombre_en"');
SELECT public.t_error_con('N7 edición con alias NULL', format('SELECT public.guardar_coche(%L, %L, %L, NULL, NULL, %L)', public.t_id('c1'), 'No se tiene que guardar', '', 'x'), '23502', '"alias"');
SELECT public.t_error_con('N7 edición con el nombre vacío', public.t_guardar(public.t_id('c1'), ' ', 'No se tiene que guardar'), '23514', 'coches_nombre_check');
SELECT public.t_error_con('N7 edición con un dibujo que no existe', public.t_guardar(public.t_id('c1'), 'Coche prueba notas 1', 'No se tiene que guardar', NULL, 'tractor-azul'), '23514', 'coches_ilustracion_check');
SELECT public.t_ver('N7 el coche nuevo no está', $q$SELECT 1 FROM public.coches WHERE nombre = 'Coche prueba notas 5'$q$, 0);
SELECT public.t_dueno();
SELECT public.t_exigir('N7 coches y notas siguen igual', public.t_huella('{}') = current_setting('prueba.todo'), 'un guardado fallido dejó algo a medias');

-- =============================================================================
-- LOS DEMÁS ROLES
-- =============================================================================
-- Criterio N8: las notas solo las lee y escribe el admin activo, y nadie las borra.
-- Esperado: el admin lee y escribe también directamente en la tabla; el empleado ve el coche pero no sus notas; equipo y admin de baja, nada; anon, 42501.
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_ver('N8 admin lee las notas', format('SELECT 1 FROM public.coches_notas WHERE coche_id IN (%L, %L)', public.t_id('c1'), public.t_id('c2')), 2);
SELECT public.t_ok('N8 admin cambia una nota', format('UPDATE public.coches_notas SET notas = %L WHERE coche_id = %L', 'Nota inventada para el jefe', public.t_id('c1')));
SELECT public.t_error_con('N8 admin no borra notas', format('DELETE FROM public.coches_notas WHERE coche_id = %L', public.t_id('c1')), '42501');
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_ver('N8 el empleado sigue viendo el coche', format('SELECT 1 FROM public.coches WHERE id = %L', public.t_id('c1')), 1);
SELECT public.t_ver('N8 el empleado no ve notas junto al coche',
  format('SELECT 1 FROM public.coches c LEFT JOIN public.coches_notas n ON n.coche_id = c.id WHERE c.id = %L AND n.notas IS NULL', public.t_id('c1')), 1);
SELECT public.t_error_con('N8 el empleado ya no puede pedir coches.notas', 'SELECT notas FROM public.coches', '42703', 'notas');
-- c2 se queda sin fila de notas: así el alta directa no choca con la clave primaria
SELECT public.t_dueno();
DELETE FROM public.coches_notas WHERE coche_id = public.t_id('c2');
SELECT set_config('prueba.todo', public.t_huella('{}'), true);
DO $$
DECLARE quien text;
BEGIN
  FOREACH quien IN ARRAY ARRAY['ln', 'eq', 'ab', 'anon'] LOOP
    IF quien = 'anon' THEN
      PERFORM public.t_como(NULL, 'anon');
      PERFORM public.t_error_con('N8 anon no lee notas', 'SELECT 1 FROM public.coches_notas', '42501');
      PERFORM public.t_error_con('N8 anon no ejecuta guardar_coche', public.t_guardar(NULL, 'Coche intruso', ''), '42501', 'guardar_coche');
    ELSE
      PERFORM public.t_como(public.t_id(quien));
      PERFORM public.t_ver('N8 ' || quien || ' no lee notas', 'SELECT 1 FROM public.coches_notas', 0);
      PERFORM public.t_error_con('N8 ' || quien || ' no da de alta con guardar_coche', public.t_guardar(NULL, 'Coche intruso', 'x'), 'P0001', '[hint=sin_permiso]');
      PERFORM public.t_error_con('N8 ' || quien || ' no edita con guardar_coche', public.t_guardar(public.t_id('c1'), 'Coche cambiado', 'x'), 'P0001', '[hint=sin_permiso]');
    END IF;
    PERFORM public.t_error_con('N8 ' || quien || ' no crea notas', format('INSERT INTO public.coches_notas (coche_id, notas) VALUES (%L, %L)', public.t_id('c2'), 'x'), '42501');
    PERFORM public.t_no('N8 ' || quien || ' no cambia notas', format('UPDATE public.coches_notas SET notas = %L WHERE coche_id = %L', 'x', public.t_id('c1')));
    PERFORM public.t_error_con('N8 ' || quien || ' no borra notas', format('DELETE FROM public.coches_notas WHERE coche_id = %L', public.t_id('c1')), '42501');
    PERFORM public.t_error_con('N8 ' || quien || ' no vacía la tabla', 'TRUNCATE public.coches_notas', '42501');
  END LOOP;
END $$;
SELECT public.t_dueno();
SELECT public.t_exigir('N8 coches y notas siguen igual', public.t_huella('{}') = current_setting('prueba.todo'), 'alguien que no es admin cambió algo');
-- Esperado: sin usuario (el dueño desde el editor SQL) guardar_coche() también da sin_permiso.
SELECT public.t_error_con('N8 sin usuario, guardar_coche no guarda', public.t_guardar(NULL, 'Coche intruso', ''), 'P0001', '[hint=sin_permiso]');

-- =============================================================================
-- COPIA NOCTURNA Y DATOS REALES
-- =============================================================================
-- Criterio N9: la copia conserva todas sus claves y añade coches_notas.
-- Esperado: las once claves de antes y la nueva, ni una más ni una menos; todas las notas dentro; «coches» sin notas; hacer_copia() sigue cerrada; la copia solo la lee el admin.
SELECT public.hacer_copia();
SELECT public.t_exigir('N9 claves de la copia',
  (SELECT array_agg(k ORDER BY k) FROM public.copias_seguridad s, LATERAL jsonb_object_keys(s.datos) k WHERE s.fecha = current_date)
  = (SELECT array_agg(k ORDER BY k) FROM unnest(ARRAY['fecha', 'elementos_mapa', 'articulos', 'existencias', 'historial', 'perfiles', 'coches',
       'limpieza_puntos', 'limpiezas', 'limpieza_resultados', 'limpieza_eventos', 'coches_notas']) k),
  'falta o sobra una clave');
SELECT public.t_exigir('N9 la copia lleva todas las notas',
  (SELECT jsonb_array_length(datos -> 'coches_notas') = (SELECT count(*) FROM public.coches_notas)
      AND jsonb_array_length(datos -> 'coches') = (SELECT count(*) FROM public.coches)
      AND datos -> 'coches_notas' @> jsonb_build_array(jsonb_build_object('coche_id', public.t_id('c1'), 'notas', 'Nota inventada para el jefe'))
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(datos -> 'coches') c WHERE c ? 'notas')
   FROM public.copias_seguridad WHERE fecha = current_date),
  'faltan notas o siguen dentro de coches');
SELECT public.t_exigir('N9 hacer_copia sigue cerrada a la app',
  NOT has_function_privilege('anon', 'public.hacer_copia()', 'EXECUTE') AND NOT has_function_privilege('authenticated', 'public.hacer_copia()', 'EXECUTE'),
  'anon o authenticated pueden ejecutar hacer_copia()');
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_ver('N9 el empleado no lee las copias', 'SELECT 1 FROM public.copias_seguridad', 0);
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_ver('N9 el admin sí', 'SELECT 1 FROM public.copias_seguridad WHERE fecha = current_date', 1);
SELECT public.t_dueno();

-- Criterio N10: las pruebas no tocan nada real.
-- Esperado: sin contar los seis coches de prueba, la huella es la del principio.
SELECT public.t_exigir('N10 los coches y las notas reales siguen igual',
  public.t_huella(ARRAY[public.t_id('c1'), public.t_id('c2'), public.t_id('c6'), current_setting('prueba.c3')::uuid, current_setting('prueba.c4')::uuid, current_setting('prueba.c7')::uuid]) = current_setting('prueba.huella'),
  'ha cambiado algo que no es de prueba');

-- =============================================================================
-- FIN
-- =============================================================================
DO $$
BEGIN
  RAISE NOTICE 'TODAS LAS PRUEBAS DE NOTAS DE COCHES PASAN. Se deshace todo con ROLLBACK.';
END $$;

ROLLBACK;
