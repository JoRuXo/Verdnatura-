-- =============================================================================
-- Pruebas SQL de guardar_orden(), editar_coche() y el tiempo real de coches y puntos.
-- Migración: 20261220000000_limpieza_orden_y_tiempo_real.sql
-- =============================================================================
-- Se ejecutan DESPUÉS de esa migración. No dependen de los otros archivos de
-- pruebas: las ayudas t_* están copiadas aquí.
--
-- Cómo se ejecuta (solo con confirmación de Alberto): pegar todo el archivo en
-- el editor SQL de Supabase, o
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/pruebas/limpieza_orden_y_tiempo_real.sql
-- Corre como el dueño de las tablas (postgres): prepara datos con permisos de
-- sobra y después simula cada rol con t_como() (set local role authenticated +
-- request.jwt.claims). t_dueno() vuelve al dueño sin usuario.
--
-- Todo va dentro de BEGIN ... ROLLBACK: no deja nada. Todo es inventado (uuid
-- fijos, nombres «Prueba ...», coches «Coche prueba orden N», correos
-- @example.invalid). La primera comprobación que falle lanza «FALLA [...]» y
-- aborta; cada una que pasa deja un NOTICE «ok [...]».
--
-- La base real ya tiene datos: solo se ordenan y editan ids de prueba, y al final
-- (R9) se comprueba que los coches, las notas y los puntos reales siguen igual.
--
-- Lo que NO se puede probar aquí, porque hacen falta dos sesiones a la vez: que dos
-- administradores que ordenan a la vez se esperan sin bloquearse, y que los avisos de
-- tiempo real llegan a cada rol.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Ayudas de prueba (copiadas de limpieza_notas_jefe.sql; desaparecen con el ROLLBACK)
-- -----------------------------------------------------------------------------

/** uuid fijos de los datos de prueba. */
CREATE FUNCTION public.t_id(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'a1' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa21'  -- admin activo, el jefe
    WHEN 'ab' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa22'  -- admin dado de baja
    WHEN 'ln' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa23'  -- limpieza activo, el empleado
    WHEN 'eq' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa24'  -- equipo
    WHEN 'c1' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb21'  -- coche con todos los campos y notas
    WHEN 'c2' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb22'  -- coche sin fila de notas
    WHEN 'c3' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb23'  -- coche
    WHEN 'c4' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb24'  -- coche dado de baja
    WHEN 'c9' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb29'  -- coche que no existe
    WHEN 'p1' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc21'  -- puntos propios de c1
    WHEN 'p2' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc22'
    WHEN 'p3' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc23'
    WHEN 'p4' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc24'  -- punto propio de c2, otra lista
  END::uuid
$$;

/** Varios a la vez, en ese orden: t_ids('c3 c1 c2'). */
CREATE FUNCTION public.t_ids(p text) RETURNS uuid[] LANGUAGE sql IMMUTABLE AS $$
  SELECT array_agg(public.t_id(x) ORDER BY n) FROM unnest(string_to_array(p, ' ')) WITH ORDINALITY AS u (x, n)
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

/** La llamada a guardar_orden() como texto: t_ordenar('coches', 'c3 c1 c2'). */
CREATE FUNCTION public.t_ordenar(p_tabla text, p_ids text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT format('SELECT public.guardar_orden(p_tabla => %L, p_ids => %L)', p_tabla, public.t_ids(p_ids))
$$;

/** La llamada a editar_coche() como texto: t_editar('c1', '{"alias": "x"}'). */
CREATE FUNCTION public.t_editar(p_coche text, p_cambios text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT format('SELECT public.editar_coche(p_id => %L, p_cambios => %L)', public.t_id(p_coche), p_cambios)
$$;

/** El orden que tienen esas filas, en el orden en que se piden: '901 902 903'. */
CREATE FUNCTION public.t_orden(p_tabla text, p_ids text) RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE r text;
BEGIN
  EXECUTE format('SELECT string_agg(t.orden::text, %L ORDER BY u.n) FROM unnest($1) WITH ORDINALITY AS u (id, n) JOIN public.%I t ON t.id = u.id', ' ', p_tabla)
    INTO r USING public.t_ids(p_ids);
  RETURN r;
END $$;

/** Ordena con guardar_orden() y comprueba el valor de orden que queda en cada fila de la lista. */
CREATE FUNCTION public.t_queda(p_crit text, p_tabla text, p_ids text, p_esperado text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text; hay text;
BEGIN
  r := public.t_intentar(public.t_ordenar(p_tabla, p_ids));
  hay := public.t_orden(p_tabla, p_ids);
  IF r <> 'OK:1' OR hay IS DISTINCT FROM p_esperado THEN
    RAISE EXCEPTION 'FALLA [%]: se esperaba «%» y queda «%» (%)', p_crit, p_esperado, hay, r;
  END IF;
  RAISE NOTICE 'ok [%]: %', p_crit, hay;
END $$;

/** El coche entero como texto, con sus notas («sin fila» si no la tiene) y sin las fechas. */
CREATE FUNCTION public.t_coche(p text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT concat_ws(' | ', c.nombre, c.nombre_en, coalesce(c.ilustracion, 'sin dibujo'), c.alias, c.orden, c.activo, coalesce(n.notas, 'sin fila'))
  FROM public.coches c LEFT JOIN public.coches_notas n ON n.coche_id = c.id WHERE c.id = public.t_id(p)
$$;

/** Edita c1 y comprueba cómo queda entero, que los demás se enteran (updated_at del coche) y si se escribe la fila de notas. */
CREATE FUNCTION public.t_edita(p_crit text, p_cambios text, p_esperado text, p_toca_notas boolean) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text; hay text; fecha timestamptz; fecha_notas timestamptz;
BEGIN
  r := public.t_intentar(public.t_editar('c1', p_cambios));
  hay := public.t_coche('c1');
  SELECT updated_at INTO fecha FROM public.coches WHERE id = public.t_id('c1');
  SELECT updated_at INTO fecha_notas FROM public.coches_notas WHERE coche_id = public.t_id('c1');
  IF r <> 'OK:1' OR hay IS DISTINCT FROM p_esperado THEN
    RAISE EXCEPTION 'FALLA [%]: se esperaba «%» y queda «%» (%)', p_crit, p_esperado, hay, r;
  END IF;
  IF fecha IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'FALLA [%]: no cambia updated_at del coche y los demás no se enteran', p_crit;
  END IF;
  IF (fecha_notas = now()) IS DISTINCT FROM p_toca_notas THEN
    RAISE EXCEPTION 'FALLA [%]: la fila de notas %', p_crit, CASE WHEN p_toca_notas THEN 'no cambia' ELSE 'cambia sin pedirlo' END;
  END IF;
  RAISE NOTICE 'ok [%]: %', p_crit, hay;
END $$;

/** Deja los datos de prueba como al principio, con fechas antiguas (se borran y se crean: el trigger pondría updated_at al día). */
CREATE FUNCTION public.t_preparar() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM public.limpieza_puntos WHERE id = ANY (public.t_ids('p1 p2 p3 p4'));
  DELETE FROM public.coches_notas WHERE coche_id = ANY (public.t_ids('c1 c2 c3 c4'));
  DELETE FROM public.coches WHERE id = ANY (public.t_ids('c1 c2 c3 c4'));
  INSERT INTO public.coches (id, nombre, nombre_en, ilustracion, alias, orden, activo, created_at, updated_at) VALUES
    (public.t_id('c1'), 'Coche prueba orden 1', 'Test car 1', 'carretilla', 'PO-1', 901, true,  '2026-01-01', '2026-01-01'),
    (public.t_id('c2'), 'Coche prueba orden 2', '',           NULL,         '',     905, true,  '2026-01-01', '2026-01-01'),
    (public.t_id('c3'), 'Coche prueba orden 3', '',           NULL,         '',     909, true,  '2026-01-01', '2026-01-01'),
    (public.t_id('c4'), 'Coche prueba orden 4', '',           NULL,         '',     905, false, '2026-01-01', '2026-01-01');
  INSERT INTO public.coches_notas (coche_id, notas, created_at, updated_at) VALUES (public.t_id('c1'), 'Nota inventada 1', '2026-01-01', '2026-01-01');
  INSERT INTO public.limpieza_puntos (id, coche_id, nombre, orden, created_at, updated_at) VALUES
    (public.t_id('p1'), public.t_id('c1'), 'Punto prueba orden 1', 901, '2026-01-01', '2026-01-01'),
    (public.t_id('p2'), public.t_id('c1'), 'Punto prueba orden 2', 901, '2026-01-01', '2026-01-01'),
    (public.t_id('p3'), public.t_id('c1'), 'Punto prueba orden 3', 901, '2026-01-01', '2026-01-01'),
    (public.t_id('p4'), public.t_id('c2'), 'Punto prueba orden 4', 902, '2026-01-01', '2026-01-01');
END $$;

/** Huella de los coches, las notas y los puntos, salvo los que se indiquen. */
CREATE FUNCTION public.t_huella(p_menos uuid[]) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT md5(concat_ws('|',
    (SELECT count(*) || md5(coalesce(string_agg(c::text, ',' ORDER BY c.id), '')) FROM public.coches c WHERE c.id <> ALL (p_menos)),
    (SELECT count(*) || md5(coalesce(string_agg(n::text, ',' ORDER BY n.coche_id), '')) FROM public.coches_notas n WHERE n.coche_id <> ALL (p_menos)),
    (SELECT count(*) || md5(coalesce(string_agg(p::text, ',' ORDER BY p.id), '')) FROM public.limpieza_puntos p WHERE p.id <> ALL (p_menos))))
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
  (public.t_id('a1'), 'prueba-orden-admin@example.invalid'),
  (public.t_id('ab'), 'prueba-orden-admin-baja@example.invalid'),
  (public.t_id('ln'), 'prueba-orden-limpieza@example.invalid'),
  (public.t_id('eq'), 'prueba-orden-equipo@example.invalid')
) AS v (id, email);

INSERT INTO public.perfiles (id, nombre, email, rol, activo) VALUES
  (public.t_id('a1'), 'Prueba orden admin',         'prueba-orden-admin@example.invalid',      'admin',    true),
  (public.t_id('ab'), 'Prueba orden admin de baja', 'prueba-orden-admin-baja@example.invalid', 'admin',    false),
  (public.t_id('ln'), 'Prueba orden limpieza',      'prueba-orden-limpieza@example.invalid',   'limpieza', true),
  (public.t_id('eq'), 'Prueba orden equipo',        'prueba-orden-equipo@example.invalid',     'equipo',   true);

SELECT public.t_preparar();

-- =============================================================================
-- ESTRUCTURA (como dueño)
-- =============================================================================

-- Criterio R1: las dos funciones corren con los permisos de quien llama y solo las ejecuta quien ha entrado.
-- Esperado: una versión de cada una, SECURITY INVOKER, search_path = public, sin resultado; EXECUTE para authenticated; ni anon ni PUBLIC.
SELECT public.t_exigir('R1 dos funciones, INVOKER y search_path',
  (SELECT array_agg(proname || '(' || pg_get_function_identity_arguments(oid) || ')' ORDER BY proname)
          = ARRAY['editar_coche(p_id uuid, p_cambios jsonb)', 'guardar_orden(p_tabla text, p_ids uuid[])']
      AND bool_and(NOT prosecdef AND proconfig = ARRAY['search_path=public'] AND prorettype = 'void'::regtype)
   FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('guardar_orden', 'editar_coche')),
  'las funciones no son las del contrato');
-- anon hereda lo de PUBLIC: si PUBLIC pudiera, anon también saldría
SELECT public.t_exigir('R1 permisos de ' || f,
  has_function_privilege('authenticated', f, 'EXECUTE') AND NOT has_function_privilege('anon', f, 'EXECUTE'),
  'anon o PUBLIC la pueden ejecutar, o authenticated no')
FROM unnest(ARRAY['public.guardar_orden(text,uuid[])', 'public.editar_coche(uuid,jsonb)']) f;

-- Criterio R2: tiempo real.
-- Esperado: coches y limpieza_puntos en supabase_realtime, y siguen las seis de antes; coches_notas en ninguna publicación; las dos tablas con RLS y lectura solo para en_limpieza(); coches, sin notas.
SELECT public.t_exigir('R2 las ocho tablas en tiempo real',
  (SELECT count(*) FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
     AND tablename IN ('articulos', 'existencias', 'elementos_mapa', 'historial', 'limpiezas', 'limpieza_resultados', 'coches', 'limpieza_puntos')) = 8,
  'falta alguna tabla en la publicación');
SELECT public.t_exigir('R2 coches_notas fuera de tiempo real',
  NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE schemaname = 'public' AND tablename = 'coches_notas'),
  'coches_notas está en una publicación');
SELECT public.t_exigir('R2 los avisos solo llegan a quien está en Limpieza',
  (SELECT count(*) = 2 AND bool_and(roles = '{authenticated}' AND qual IN ('en_limpieza()', 'public.en_limpieza()'))
   FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('coches', 'limpieza_puntos') AND cmd IN ('SELECT', 'ALL'))
  AND (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.coches'::regclass, 'public.limpieza_puntos'::regclass)),
  'RLS apagado o política de lectura distinta');
SELECT public.t_exigir('R2 la fila de coches no lleva notas',
  NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'coches' AND column_name LIKE '%nota%'),
  'las notas viajarían por tiempo real');

-- =============================================================================
-- guardar_orden(), EL JEFE
-- =============================================================================
-- Criterio R3: coloca la lista repartiendo los valores que ya había.
-- Esperado: c3, c1, c2 se reparten 901, 905 y 909; el coche de baja, que no va en la lista, no cambia; solo se escriben las filas que cambian.
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_queda('R3 el último pasa al principio', 'coches', 'c3 c1 c2', '901 905 909');
SELECT public.t_exigir('R3 el coche de baja no cambia', public.t_orden('coches', 'c4') = '905', 'cambió un coche que no iba en la lista');
SELECT public.t_dueno(); SELECT public.t_preparar(); SELECT public.t_como(public.t_id('a1'));
SELECT public.t_queda('R3 intercambiar los dos últimos', 'coches', 'c1 c3 c2', '901 905 909');
SELECT public.t_ver('R3 la fila que no cambia no se escribe', format('SELECT 1 FROM public.coches WHERE id = %L AND updated_at = %L', public.t_id('c1'), '2026-01-01'), 1);
SELECT public.t_ver('R3 las otras dos sí', format('SELECT 1 FROM public.coches WHERE id IN (%L, %L) AND updated_at = now()', public.t_id('c2'), public.t_id('c3')), 2);
SELECT public.t_exigir('R3 lo demás del coche no cambia',
  public.t_coche('c3') = 'Coche prueba orden 3 |  | sin dibujo |  | 905 | t | sin fila', public.t_coche('c3'));
-- Esperado: la misma lista otra vez, una de un solo coche y una vacía no escriben nada.
SELECT public.t_dueno();
SELECT public.t_preparar();
SELECT set_config('prueba.todo', public.t_huella('{}'), true);
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_queda('R3 la lista como ya estaba', 'coches', 'c1 c2 c3', '901 905 909');
SELECT public.t_queda('R3 una lista de uno', 'coches', 'c2', '905');
SELECT public.t_ok('R3 una lista vacía de coches', $q$SELECT public.guardar_orden('coches', '{}')$q$);
SELECT public.t_ok('R3 una lista vacía de puntos', $q$SELECT public.guardar_orden('limpieza_puntos', '{}')$q$);
SELECT public.t_dueno();
SELECT public.t_exigir('R3 no se ha escrito nada', public.t_huella('{}') = current_setting('prueba.todo'), 'escribió filas que no cambiaban');

-- Criterio R4: con valores repetidos, cada uno queda por encima del anterior.
-- Esperado: 901 901 901 pasa a 901 902 903 (aunque otra lista ya use el 902, que no cambia); 901 901 903 y 901 901 902, también a 901 902 903; con negativos, -5 -5 0 pasa a -5 -4 0.
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_queda('R4 tres puntos iguales', 'limpieza_puntos', 'p2 p3 p1', '901 902 903');
SELECT public.t_exigir('R4 el punto de otra lista no cambia', public.t_orden('limpieza_puntos', 'p4') = '902', 'cambió un punto de otra lista');
SELECT public.t_ver('R4 nada más que el orden',
  format('SELECT 1 FROM public.limpieza_puntos WHERE id = %L AND coche_id = %L AND nombre = %L AND activo AND NOT pide_foto', public.t_id('p3'), public.t_id('c1'), 'Punto prueba orden 3'), 1);
SELECT public.t_dueno();
UPDATE public.limpieza_puntos SET orden = CASE id WHEN public.t_id('p3') THEN 903 ELSE 901 END WHERE id = ANY (public.t_ids('p1 p2 p3'));
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_queda('R4 dos iguales y un hueco detrás', 'limpieza_puntos', 'p3 p1 p2', '901 902 903');
SELECT public.t_dueno();
UPDATE public.limpieza_puntos SET orden = CASE id WHEN public.t_id('p3') THEN 902 ELSE 901 END WHERE id = ANY (public.t_ids('p1 p2 p3'));
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_queda('R4 dos iguales que empujan al siguiente', 'limpieza_puntos', 'p1 p2 p3', '901 902 903');
SELECT public.t_dueno();
UPDATE public.limpieza_puntos SET orden = CASE id WHEN public.t_id('p3') THEN 0 ELSE -5 END WHERE id = ANY (public.t_ids('p1 p2 p3'));
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_queda('R4 con negativos', 'limpieza_puntos', 'p3 p2 p1', '-5 -4 0');

-- Criterio R5: o se coloca la lista entera o nada.
-- Esperado: un id que no existe o de la otra tabla, sin_permiso; una lista nula, con nulos o con repetidos, 22023; una tabla que no es de las dos, 22023; un error al escribir una fila (su orden ya no cabe, 22003) deshace las demás. Nada cambia.
SELECT public.t_dueno();
SELECT public.t_preparar();
UPDATE public.coches SET orden = 2147483647 WHERE id = ANY (public.t_ids('c2 c3'));
SELECT set_config('prueba.todo', public.t_huella('{}'), true);
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_error_con('R5 error a mitad de la escritura', public.t_ordenar('coches', 'c3 c2 c1'), '22003');
SELECT public.t_exigir('R5 ningún coche ha cambiado de orden', public.t_orden('coches', 'c1 c2 c3') = '901 2147483647 2147483647', public.t_orden('coches', 'c1 c2 c3'));
SELECT public.t_error_con('R5 un coche que no existe', public.t_ordenar('coches', 'c3 c1 c9'), 'P0001', '[hint=sin_permiso]');
SELECT public.t_error_con('R5 un punto entre los coches', public.t_ordenar('coches', 'c3 p1 c1'), 'P0001', '[hint=sin_permiso]');
SELECT public.t_error_con('R5 un coche entre los puntos', public.t_ordenar('limpieza_puntos', 'p3 c1 p1'), 'P0001', '[hint=sin_permiso]');
SELECT public.t_error_con('R5 un id repetido', public.t_ordenar('coches', 'c3 c1 c3'), '22023');
SELECT public.t_error_con('R5 un id nulo', format('SELECT public.guardar_orden(%L, ARRAY[%L, NULL]::uuid[])', 'coches', public.t_id('c1')), '22023');
SELECT public.t_error_con('R5 solo nulos', $q$SELECT public.guardar_orden('coches', ARRAY[NULL]::uuid[])$q$, '22023');
SELECT public.t_error_con('R5 lista nula', $q$SELECT public.guardar_orden('coches', NULL)$q$, '22023');
SELECT public.t_error_con('R5 tabla no admitida: ' || coalesce(tabla, 'NULL'), public.t_ordenar(tabla, 'c3 c1'), '22023')
FROM unnest(ARRAY['elementos_mapa', 'coches_notas', 'public.coches', 'COCHES', 'coches ', 'coches; DROP TABLE public.coches', '', NULL]) tabla;
SELECT public.t_error_con('R5 tabla no admitida, también con la lista vacía', $q$SELECT public.guardar_orden('elementos_mapa', '{}')$q$, '22023');
SELECT public.t_dueno();
SELECT public.t_exigir('R5 todo sigue igual', public.t_huella('{}') = current_setting('prueba.todo'), 'un orden fallido dejó algo a medias');

-- =============================================================================
-- editar_coche(), EL JEFE
-- =============================================================================
-- Criterio R6: cambia solo los campos que se mandan y siempre avisa.
-- Esperado: cada campo por separado deja los demás, el orden, el alta y las notas como estaban; updated_at del coche cambia siempre, también si solo cambian las notas; la fila de notas solo se escribe si vienen.
SELECT public.t_preparar();
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_edita('R6 solo el nombre', '{"nombre": "Coche prueba editado"}', 'Coche prueba editado | Test car 1 | carretilla | PO-1 | 901 | t | Nota inventada 1', false);
SELECT public.t_dueno(); SELECT public.t_preparar(); SELECT public.t_como(public.t_id('a1'));
SELECT public.t_edita('R6 solo el nombre en inglés', '{"nombre_en": "Edited car"}', 'Coche prueba orden 1 | Edited car | carretilla | PO-1 | 901 | t | Nota inventada 1', false);
SELECT public.t_dueno(); SELECT public.t_preparar(); SELECT public.t_como(public.t_id('a1'));
SELECT public.t_edita('R6 solo el dibujo', '{"ilustracion": "transpaleta"}', 'Coche prueba orden 1 | Test car 1 | transpaleta | PO-1 | 901 | t | Nota inventada 1', false);
SELECT public.t_dueno(); SELECT public.t_preparar(); SELECT public.t_como(public.t_id('a1'));
SELECT public.t_edita('R6 quitar el dibujo', '{"ilustracion": null}', 'Coche prueba orden 1 | Test car 1 | sin dibujo | PO-1 | 901 | t | Nota inventada 1', false);
SELECT public.t_dueno(); SELECT public.t_preparar(); SELECT public.t_como(public.t_id('a1'));
SELECT public.t_edita('R6 solo el alias', '{"alias": "PO-1b"}', 'Coche prueba orden 1 | Test car 1 | carretilla | PO-1b | 901 | t | Nota inventada 1', false);
SELECT public.t_dueno(); SELECT public.t_preparar(); SELECT public.t_como(public.t_id('a1'));
SELECT public.t_edita('R6 solo las notas, y el coche avisa', '{"notas": "Nota editada"}', 'Coche prueba orden 1 | Test car 1 | carretilla | PO-1 | 901 | t | Nota editada', true);
SELECT public.t_dueno(); SELECT public.t_preparar(); SELECT public.t_como(public.t_id('a1'));
SELECT public.t_edita('R6 vaciar las notas', '{"notas": ""}', 'Coche prueba orden 1 | Test car 1 | carretilla | PO-1 | 901 | t | ', true);
SELECT public.t_dueno(); SELECT public.t_preparar(); SELECT public.t_como(public.t_id('a1'));
SELECT public.t_edita('R6 vaciar el nombre en inglés y el alias', '{"nombre_en": "", "alias": ""}', 'Coche prueba orden 1 |  | carretilla |  | 901 | t | Nota inventada 1', false);
SELECT public.t_dueno(); SELECT public.t_preparar(); SELECT public.t_como(public.t_id('a1'));
SELECT public.t_edita('R6 los cinco a la vez', '{"nombre": "A «b» ''c'' \"d\"", "nombre_en": "B", "ilustracion": "tractor-verde", "alias": "C", "notas": "Uno\nDos"}',
  E'A «b» ''c'' "d" | B | tractor-verde | C | 901 | t | Uno\nDos', true);
SELECT public.t_ver('R6 created_at no cambia',
  format('SELECT 1 FROM public.coches c JOIN public.coches_notas n ON n.coche_id = c.id WHERE c.id = %L AND c.created_at = %L AND n.created_at = %L', public.t_id('c1'), '2026-01-01', '2026-01-01'), 1);
SELECT public.t_dueno(); SELECT public.t_preparar(); SELECT public.t_como(public.t_id('a1'));
SELECT public.t_edita('R6 un objeto vacío no cambia ningún campo', '{}', 'Coche prueba orden 1 | Test car 1 | carretilla | PO-1 | 901 | t | Nota inventada 1', false);
-- Esperado: dos ediciones seguidas de campos distintos se suman; ninguna pisa a la otra.
SELECT public.t_ok('R6 un administrador cambia el alias', public.t_editar('c1', '{"alias": "PO-1c"}'));
SELECT public.t_edita('R6 y otro el nombre, sin pisarlo', '{"nombre": "Coche prueba editado"}', 'Coche prueba editado | Test car 1 | carretilla | PO-1c | 901 | t | Nota inventada 1', false);
-- Esperado: un coche sin fila de notas sigue sin ella si no vienen, y la estrena si vienen; uno de baja se edita y sigue de baja.
SELECT public.t_ok('R6 editar un coche sin fila de notas', public.t_editar('c2', '{"alias": "PO-2"}'));
SELECT public.t_exigir('R6 sigue sin fila', public.t_coche('c2') = 'Coche prueba orden 2 |  | sin dibujo | PO-2 | 905 | t | sin fila', public.t_coche('c2'));
SELECT public.t_ok('R6 ponerle notas', public.t_editar('c2', '{"notas": "Nota inventada 2"}'));
SELECT public.t_exigir('R6 la estrena', public.t_coche('c2') = 'Coche prueba orden 2 |  | sin dibujo | PO-2 | 905 | t | Nota inventada 2', public.t_coche('c2'));
SELECT public.t_ok('R6 editar un coche de baja', public.t_editar('c4', '{"alias": "PO-4"}'));
SELECT public.t_exigir('R6 sigue de baja', public.t_coche('c4') = 'Coche prueba orden 4 |  | sin dibujo | PO-4 | 905 | f | sin fila', public.t_coche('c4'));

-- Criterio R7: o se guarda todo o nada.
-- Esperado: 22023 con una clave que no es de las cinco o si no es un objeto; 23502 con null donde no vale; 23514 si un valor no cumple su CHECK, también en las notas, que se guardan después del coche; sin_permiso si el coche no existe. Nada cambia.
SELECT public.t_dueno();
SELECT public.t_preparar();
SELECT set_config('prueba.todo', public.t_huella('{}'), true);
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_error_con('R7 clave no admitida: ' || clave, public.t_editar('c1', jsonb_build_object('alias', 'No se guarda', clave, 5)::text), '22023')
FROM unnest(ARRAY['orden', 'activo', 'id', 'updated_at', 'Nombre', 'coche_id', 'otra', '']) clave;
SELECT public.t_error_con('R7 no es un objeto: ' || valor, public.t_editar('c1', valor), '22023')
FROM unnest(ARRAY['[]', '["nombre"]', '"nombre"', '5', 'true', 'null']) valor;
SELECT public.t_error_con('R7 cambios NULL', public.t_editar('c1', NULL), '22023');
SELECT public.t_error_con('R7 null en ' || clave, public.t_editar('c1', jsonb_build_object('ilustracion', NULL, clave, NULL)::text), '23502', '"' || clave || '"')
FROM unnest(ARRAY['nombre', 'nombre_en', 'alias', 'notas']) clave;
SELECT public.t_error_con('R7 notas de 1001: tampoco se guarda el nombre', public.t_editar('c1', jsonb_build_object('nombre', 'No se guarda', 'notas', repeat('x', 1001))::text), '23514', 'coches_notas_notas_check');
SELECT public.t_error_con('R7 nombre vacío: tampoco se guardan las notas', public.t_editar('c1', '{"nombre": " ", "notas": "No se guarda"}'), '23514', 'coches_nombre_check');
SELECT public.t_error_con('R7 dibujo que no existe', public.t_editar('c1', '{"ilustracion": "tractor-azul"}'), '23514', 'coches_ilustracion_check');
SELECT public.t_error_con('R7 un coche que no existe', public.t_editar('c9', '{"nombre": "No se guarda", "notas": "x"}'), 'P0001', '[hint=sin_permiso]');
SELECT public.t_error_con('R7 sin coche', $q$SELECT public.editar_coche(NULL, '{"nombre": "No se guarda"}')$q$, 'P0001', '[hint=sin_permiso]');
SELECT public.t_dueno();
SELECT public.t_exigir('R7 todo sigue igual', public.t_huella('{}') = current_setting('prueba.todo'), 'una edición fallida dejó algo a medias');

-- =============================================================================
-- LOS DEMÁS ROLES
-- =============================================================================
-- Criterio R8: solo el admin activo ordena y edita.
-- Esperado: admin de baja, limpieza y equipo, sin_permiso (también con la lista vacía); anon, 42501; sin usuario (el dueño desde el editor SQL), sin_permiso. Tampoco cambian el orden a mano. Nada cambia. El empleado sigue viendo coches y puntos.
DO $$
DECLARE quien text;
BEGIN
  FOREACH quien IN ARRAY ARRAY['ab', 'ln', 'eq'] LOOP
    PERFORM public.t_como(public.t_id(quien));
    PERFORM public.t_error_con('R8 ' || quien || ' no ordena coches', public.t_ordenar('coches', 'c3 c1 c2'), 'P0001', '[hint=sin_permiso]');
    PERFORM public.t_error_con('R8 ' || quien || ' no ordena puntos', public.t_ordenar('limpieza_puntos', 'p3 p1 p2'), 'P0001', '[hint=sin_permiso]');
    PERFORM public.t_error_con('R8 ' || quien || ' tampoco una lista vacía', $q$SELECT public.guardar_orden('coches', '{}')$q$, 'P0001', '[hint=sin_permiso]');
    PERFORM public.t_error_con('R8 ' || quien || ' no edita coches', public.t_editar('c1', '{"nombre": "Coche cambiado"}'), 'P0001', '[hint=sin_permiso]');
    PERFORM public.t_error_con('R8 ' || quien || ' no edita notas', public.t_editar('c1', '{"notas": "x"}'), 'P0001', '[hint=sin_permiso]');
    PERFORM public.t_no('R8 ' || quien || ' no cambia el orden a mano', format('UPDATE public.coches SET orden = 1 WHERE id = %L', public.t_id('c1')));
  END LOOP;
  PERFORM public.t_como(NULL, 'anon');
  PERFORM public.t_error_con('R8 anon no ejecuta guardar_orden', public.t_ordenar('coches', 'c3 c1 c2'), '42501', 'guardar_orden');
  PERFORM public.t_error_con('R8 anon no ejecuta editar_coche', public.t_editar('c1', '{"nombre": "Coche cambiado"}'), '42501', 'editar_coche');
END $$;
SELECT public.t_dueno();
SELECT public.t_error_con('R8 sin usuario, guardar_orden no ordena', public.t_ordenar('coches', 'c3 c1 c2'), 'P0001', '[hint=sin_permiso]');
SELECT public.t_error_con('R8 sin usuario, editar_coche no guarda', public.t_editar('c1', '{"nombre": "Coche cambiado"}'), 'P0001', '[hint=sin_permiso]');
SELECT public.t_exigir('R8 todo sigue igual', public.t_huella('{}') = current_setting('prueba.todo'), 'alguien que no es admin cambió algo');
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_ver('R8 el empleado sigue viendo los coches', format('SELECT 1 FROM public.coches WHERE id = ANY (%L)', public.t_ids('c1 c2 c3 c4')), 4);
SELECT public.t_ver('R8 y los puntos', format('SELECT 1 FROM public.limpieza_puntos WHERE id = ANY (%L)', public.t_ids('p1 p2 p3 p4')), 4);
SELECT public.t_dueno();

-- =============================================================================
-- DATOS REALES
-- =============================================================================
-- Criterio R9: las pruebas no tocan nada real.
-- Esperado: sin contar los coches y puntos de prueba, la huella es la del principio.
SELECT public.t_exigir('R9 los coches, las notas y los puntos reales siguen igual',
  public.t_huella(public.t_ids('c1 c2 c3 c4 p1 p2 p3 p4')) = current_setting('prueba.huella'),
  'ha cambiado algo que no es de prueba');

-- =============================================================================
-- FIN
-- =============================================================================
DO $$
BEGIN
  RAISE NOTICE 'TODAS LAS PRUEBAS DE ORDEN Y TIEMPO REAL PASAN. Se deshace todo con ROLLBACK.';
END $$;

ROLLBACK;
