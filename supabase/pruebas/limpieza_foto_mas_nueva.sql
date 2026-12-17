-- =============================================================================
-- Pruebas SQL de «la foto más nueva gana» (mejora 11, fase R4).
-- Migración: 20261221000000_limpieza_foto_mas_nueva.sql
-- =============================================================================
-- Se ejecutan DESPUÉS de esa migración. No dependen de los otros archivos de
-- pruebas: las ayudas t_* están copiadas aquí (de limpieza_fotos_sin_enviar.sql).
--
-- Cómo se ejecuta (solo con confirmación de Alberto): pegar todo el archivo en
-- el editor SQL de Supabase, o
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/pruebas/limpieza_foto_mas_nueva.sql
-- Corre como el dueño de las tablas (postgres): prepara datos con permisos de
-- sobra y después simula cada rol con t_como() (set local role authenticated +
-- request.jwt.claims). t_dueno() vuelve al dueño sin usuario.
--
-- Todo va dentro de BEGIN ... ROLLBACK: no deja nada. Todo es inventado (uuid
-- fijos, nombres «Prueba ...», coches «Coche prueba foto N», correos
-- @example.invalid). La primera comprobación que falle lanza «FALLA [...]» y
-- aborta; cada una que pasa deja un NOTICE «ok [...]».
--
-- Cada guardado se escribe como lo hace PostgREST con el upsert de la app:
--   INSERT (columnas que manda) ... ON CONFLICT (limpieza_id, punto_id)
--   DO UPDATE SET <esas mismas columnas> = EXCLUDED.<columna>
-- La app publicada no manda foto_en; la nueva, sí (t_foto / t_foto_sin_fecha).
--
-- now() es el mismo en toda la transacción: las horas se escriben como «hace N
-- minutos» desde ese now(), y una foto «ahora» es una guardada con now().
--
-- Lo que NO se puede probar aquí: dos peticiones a la vez desde dos móviles
-- (hacen falta dos sesiones) y lo que hace la app con la fila devuelta.
--
-- Códigos que se esperan (HINT): cerrada, foto_invalida, sin_permiso.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Ayudas de prueba (copiadas de limpieza_fotos_sin_enviar.sql; desaparecen con el ROLLBACK)
-- -----------------------------------------------------------------------------

/** uuid fijos de los datos de prueba (distintos de los de los otros archivos). */
CREATE FUNCTION public.t_id(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'a1' THEN 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f001'  -- admin activo, el jefe
    WHEN 'a2' THEN 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f002'  -- otro admin, que se ha quedado LO
    WHEN 'ln' THEN 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f003'  -- limpieza activo, el empleado
    WHEN 'eq' THEN 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f004'  -- equipo
    WHEN 'c1' THEN 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f101'  -- coche 1: puntos p1, p2, p5
    WHEN 'c2' THEN 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f102'  -- coche 2: puntos p3, p4, p6
    WHEN 'p1' THEN 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f201'  -- c1, pide foto
    WHEN 'p2' THEN 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f202'  -- c1, sin foto
    WHEN 'p5' THEN 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f205'  -- c1, pide foto
    WHEN 'p3' THEN 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f203'  -- c2, pide foto
    WHEN 'p4' THEN 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f204'  -- c2, sin foto
    WHEN 'p6' THEN 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f206'  -- c2, pide foto
    WHEN 'LP' THEN 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f301'  -- c1, esta semana, pendiente, de nadie
    WHEN 'LR' THEN 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f302'  -- c2, esta semana, rechazada, del empleado
    WHEN 'LE' THEN 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f303'  -- c1, la semana pasada, enviada
    WHEN 'LA' THEN 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f304'  -- c2, la semana pasada, aprobada
    WHEN 'LO' THEN 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f305'  -- c1, hace dos semanas, pendiente, de a2
    WHEN 'LV' THEN 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f306'  -- c2, hace 18 semanas, pendiente, de nadie
  END::uuid
$$;

/** Ruta de foto «<limpieza_id>/<archivo>» con las claves de t_id. */
CREATE FUNCTION public.t_ruta(p_limpieza text, p_archivo text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT public.t_id(p_limpieza)::text || '/' || p_archivo
$$;

/** Hace N minutos desde now() (negativo: en el futuro). */
CREATE FUNCTION public.t_hace(p_minutos integer) RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT now() - make_interval(mins => p_minutos)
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

/** La sentencia tiene que fallar con una regla de Limpieza: sqlstate P0001, mensaje claro y HINT igual al código esperado. */
CREATE FUNCTION public.t_err(p_crit text, p_sql text, p_codigo text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := public.t_intentar(p_sql); st text; msg text; hint text;
BEGIN
  IF r LIKE 'OK:%' THEN
    RAISE EXCEPTION 'FALLA [%]: debía rechazarse con la regla «%» y se ejecutó (%). SQL: %', p_crit, p_codigo, r, p_sql;
  END IF;
  st := split_part(r, ':', 2);
  hint := coalesce(substring(r from '\[hint=([a-z_]*)\]$'), '');
  msg := regexp_replace(substr(r, length('ERR:' || st || ':') + 1), ' \[hint=[a-z_]*\]$', '');
  IF st <> 'P0001' OR msg ILIKE '%row-level security%' OR msg ILIKE '%permission denied%' THEN
    RAISE EXCEPTION 'FALLA [%]: se esperaba la regla «%» (sqlstate P0001) y llegó sqlstate %: %', p_crit, p_codigo, st, msg;
  END IF;
  IF hint <> p_codigo THEN
    RAISE EXCEPTION 'FALLA [%]: se esperaba el código «%» en el HINT y la regla dio «%» (mensaje: %)', p_crit, p_codigo, hint, msg;
  END IF;
  IF length(btrim(msg)) < 12 THEN
    RAISE EXCEPTION 'FALLA [%]: el mensaje de rechazo no es claro: «%»', p_crit, msg;
  END IF;
  RAISE NOTICE 'ok [%]: rechazada [%] con «%»', p_crit, hint, msg;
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

-- Ayudas propias de este archivo

/**
 * El guardado de la app como lo escribe PostgREST: un upsert con las columnas que manda y
 * solo esas en el SET. p_archivo NULL: no manda ruta_foto. p_con_fecha false: no manda
 * foto_en (app publicada); true con p_fecha NULL: la manda a null.
 */
CREATE FUNCTION public.t_upsert(p_l text, p_p text, p_hecho boolean, p_archivo text, p_con_fecha boolean, p_fecha timestamptz)
RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE
  cols text[] := ARRAY['limpieza_id', 'punto_id', 'hecho'];
  vals text[] := ARRAY[quote_literal(public.t_id(p_l)), quote_literal(public.t_id(p_p)), quote_literal(p_hecho)];
BEGIN
  IF p_archivo IS NOT NULL THEN
    cols := cols || 'ruta_foto'::text;
    vals := vals || quote_literal(public.t_ruta(p_l, p_archivo));
  END IF;
  IF p_con_fecha THEN
    cols := cols || 'foto_en'::text;
    vals := vals || coalesce(quote_literal(p_fecha) || '::timestamptz', 'NULL');
  END IF;
  RETURN format('INSERT INTO public.limpieza_resultados (%s) VALUES (%s) ON CONFLICT (limpieza_id, punto_id) DO UPDATE SET %s',
    array_to_string(cols, ', '), array_to_string(vals, ', '),
    (SELECT string_agg(format('%1$I = EXCLUDED.%1$I', c), ', ' ORDER BY n) FROM unnest(cols) WITH ORDINALITY AS u (c, n)));
END $$;

/** La app nueva: foto con la hora a la que se hizo (y hecho = true, como la app). */
CREATE FUNCTION public.t_foto(p_l text, p_p text, p_archivo text, p_fecha timestamptz) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT public.t_upsert(p_l, p_p, true, p_archivo, true, p_fecha)
$$;

/** La app publicada: foto sin foto_en. */
CREATE FUNCTION public.t_foto_sin_fecha(p_l text, p_p text, p_archivo text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT public.t_upsert(p_l, p_p, true, p_archivo, false, NULL)
$$;

/** Las dos apps: marcar o desmarcar la casilla, sin foto. */
CREATE FUNCTION public.t_marcar(p_l text, p_p text, p_hecho boolean) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT public.t_upsert(p_l, p_p, p_hecho, NULL, false, NULL)
$$;

/** Un UPDATE directo (un PATCH de PostgREST, no el upsert de la app) de la foto y su hora. */
CREATE FUNCTION public.t_cambiar(p_l text, p_p text, p_archivo text, p_fecha timestamptz) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT format('UPDATE public.limpieza_resultados SET ruta_foto = %L, foto_en = %L::timestamptz WHERE limpieza_id = %L AND punto_id = %L',
    public.t_ruta(p_l, p_archivo), p_fecha, public.t_id(p_l), public.t_id(p_p))
$$;

/** El resultado como texto: «hecho | archivo | hora». Hora: «ahora» (now()), «hace N min» o «sin fecha». */
CREATE FUNCTION public.t_fila(p_l text, p_p text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce((
    SELECT concat_ws(' | ', r.hecho, coalesce(split_part(r.ruta_foto, '/', 2), 'sin foto'),
      CASE WHEN r.foto_en IS NULL THEN 'sin fecha'
           WHEN r.foto_en = now() THEN 'ahora'
           ELSE 'hace ' || round(extract(epoch FROM now() - r.foto_en) / 60) || ' min' END)
    FROM public.limpieza_resultados r
    WHERE r.limpieza_id = public.t_id(p_l) AND r.punto_id = public.t_id(p_p)), 'no hay fila')
$$;

/** Guarda (tiene que cambiar justo una fila, sin error) y comprueba cómo queda el resultado. */
CREATE FUNCTION public.t_queda(p_crit text, p_sql text, p_l text, p_p text, p_esperado text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := public.t_intentar(p_sql); hay text := public.t_fila(p_l, p_p);
BEGIN
  IF r <> 'OK:1' OR hay IS DISTINCT FROM p_esperado THEN
    RAISE EXCEPTION 'FALLA [%]: se esperaba «%» y queda «%» (%). SQL: %', p_crit, p_esperado, hay, r, p_sql;
  END IF;
  RAISE NOTICE 'ok [%]: %', p_crit, hay;
END $$;

/** Lo que ve la app en la fila devuelta (RETURNING, como el .select() del upsert): el archivo de la foto. */
CREATE FUNCTION public.t_devuelve(p_crit text, p_sql text, p_archivo text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE hay text;
BEGIN
  BEGIN
    EXECUTE p_sql || ' RETURNING split_part(ruta_foto, ''/'', 2)' INTO STRICT hay;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'FALLA [%]: el guardado falló (%): %. SQL: %', p_crit, SQLSTATE, SQLERRM, p_sql;
  END;
  IF hay IS DISTINCT FROM p_archivo THEN
    RAISE EXCEPTION 'FALLA [%]: la fila devuelta trae «%» y se esperaba «%»', p_crit, hay, p_archivo;
  END IF;
  RAISE NOTICE 'ok [%]: devuelve %', p_crit, hay;
END $$;

/** Huella de los resultados que no son de prueba (la base real ya tiene datos). */
CREATE FUNCTION public.t_huella() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT count(*) || ':' || md5(coalesce(string_agg(r::text, ',' ORDER BY r.limpieza_id, r.punto_id), ''))
  FROM public.limpieza_resultados r
  WHERE r.limpieza_id::text NOT LIKE 'f3f3f3f3-%'
$$;

-- =============================================================================
-- ESTRUCTURA (como dueño, antes de crear datos)
-- =============================================================================
SELECT public.t_dueno();
SELECT set_config('prueba.huella', public.t_huella(), true);

-- Criterio F1: la columna nueva y la función de siempre, con los mismos permisos.
-- Esperado: foto_en timestamptz, admite NULL, por defecto now(); la función SECURITY DEFINER con search_path = public y sin EXECUTE para nadie de la app; en la tabla, los mismos dos triggers; RLS y las cuatro políticas; la tabla sigue en tiempo real.
SELECT public.t_exigir('F1 columna foto_en',
  (SELECT data_type = 'timestamp with time zone' AND is_nullable = 'YES' AND column_default = 'now()'
   FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'limpieza_resultados' AND column_name = 'foto_en'),
  'falta la columna o no es timestamptz NULL con DEFAULT now()');
SELECT public.t_exigir('F1 las filas sin foto no tienen fecha',
  NOT EXISTS (SELECT 1 FROM public.limpieza_resultados WHERE ruta_foto IS NULL AND foto_en IS NOT NULL),
  'hay resultados sin foto con foto_en');
SELECT public.t_exigir('F1 función de reglas: DEFINER y search_path',
  (SELECT prosecdef AND proconfig = ARRAY['search_path=public'] FROM pg_proc WHERE oid = 'public.limpieza_resultados_reglas()'::regprocedure),
  'ya no es SECURITY DEFINER o perdió el search_path');
SELECT public.t_exigir('F1 nadie de la app ejecuta la función de reglas',
  NOT has_function_privilege('anon', 'public.limpieza_resultados_reglas()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.limpieza_resultados_reglas()', 'EXECUTE'),
  'anon o authenticated la pueden ejecutar');
SELECT public.t_exigir('F1 los mismos dos triggers',
  (SELECT array_agg(tgname::text ORDER BY tgname) FROM pg_trigger WHERE tgrelid = 'public.limpieza_resultados'::regclass AND NOT tgisinternal)
  = ARRAY['limpieza_resultados_reglas', 'update_limpieza_resultados_updated_at'],
  'los triggers de limpieza_resultados han cambiado');
SELECT public.t_exigir('F1 RLS y las cuatro políticas',
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.limpieza_resultados'::regclass)
  AND (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'limpieza_resultados' AND roles = '{authenticated}') = 4,
  'RLS apagado o políticas distintas');
SELECT public.t_exigir('F1 sigue en tiempo real',
  EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'limpieza_resultados'),
  'limpieza_resultados ya no está en la publicación');

-- -----------------------------------------------------------------------------
-- Datos de prueba (como dueño; RLS no cuenta aquí)
-- -----------------------------------------------------------------------------

-- Usuarios inventados, sin contraseña: nunca inician sesión, solo se simula su uid
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email, '', now(),
       '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
FROM (VALUES
  (public.t_id('a1'), 'prueba-foto-admin@example.invalid'),
  (public.t_id('a2'), 'prueba-foto-admin-2@example.invalid'),
  (public.t_id('ln'), 'prueba-foto-limpieza@example.invalid'),
  (public.t_id('eq'), 'prueba-foto-equipo@example.invalid')
) AS v (id, email);

INSERT INTO public.perfiles (id, nombre, email, rol, activo) VALUES
  (public.t_id('a1'), 'Prueba foto admin',    'prueba-foto-admin@example.invalid',    'admin',    true),
  (public.t_id('a2'), 'Prueba foto admin 2',  'prueba-foto-admin-2@example.invalid',  'admin',    true),
  (public.t_id('ln'), 'Prueba foto limpieza', 'prueba-foto-limpieza@example.invalid', 'limpieza', true),
  (public.t_id('eq'), 'Prueba foto equipo',   'prueba-foto-equipo@example.invalid',   'equipo',   true);

-- Los puntos comunes de la base real se desactivan (dentro de esta transacción) para que
-- enviar dependa solo de los de prueba
UPDATE public.limpieza_puntos SET activo = false WHERE coche_id IS NULL;
INSERT INTO public.coches (id, nombre, activo) VALUES
  (public.t_id('c1'), 'Coche prueba foto 1', true),
  (public.t_id('c2'), 'Coche prueba foto 2', true);
INSERT INTO public.limpieza_puntos (id, coche_id, nombre, pide_foto, orden, activo) VALUES
  (public.t_id('p1'), public.t_id('c1'), 'Cristales (prueba foto)', true,  1, true),
  (public.t_id('p2'), public.t_id('c1'), 'Asientos (prueba foto)',  false, 2, true),
  (public.t_id('p5'), public.t_id('c1'), 'Ruedas (prueba foto)',    true,  3, true),
  (public.t_id('p3'), public.t_id('c2'), 'Cristales (prueba foto)', true,  1, true),
  (public.t_id('p4'), public.t_id('c2'), 'Asientos (prueba foto)',  false, 2, true),
  (public.t_id('p6'), public.t_id('c2'), 'Ruedas (prueba foto)',    true,  3, true);

-- Limpiezas y resultados de partida con estado y fechas fijados a mano (sin triggers, como
-- en limpieza_fotos_sin_enviar.sql)
ALTER TABLE public.limpiezas DISABLE TRIGGER USER;
ALTER TABLE public.limpieza_resultados DISABLE TRIGGER USER;
INSERT INTO public.limpiezas (id, coche_id, semana, estado, limpiado_por, limpiado_en, revisado_por, revisado_en, comentario) VALUES
  (public.t_id('LP'), public.t_id('c1'), public.semana_de((now() AT TIME ZONE 'Europe/Amsterdam')::date),       'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('LR'), public.t_id('c2'), public.semana_de((now() AT TIME ZONE 'Europe/Amsterdam')::date),       'rechazada', public.t_id('ln'), now() - interval '2 days', public.t_id('a1'), now() - interval '1 day', 'Prueba: repetir'),
  (public.t_id('LE'), public.t_id('c1'), public.semana_de((now() AT TIME ZONE 'Europe/Amsterdam')::date) - 7,   'enviada',   public.t_id('ln'), now() - interval '6 days', NULL, NULL, ''),
  (public.t_id('LA'), public.t_id('c2'), public.semana_de((now() AT TIME ZONE 'Europe/Amsterdam')::date) - 7,   'aprobada',  public.t_id('ln'), now() - interval '6 days', public.t_id('a1'), now() - interval '5 days', ''),
  (public.t_id('LO'), public.t_id('c1'), public.semana_de((now() AT TIME ZONE 'Europe/Amsterdam')::date) - 14,  'pendiente', public.t_id('a2'), NULL, NULL, NULL, ''),
  (public.t_id('LV'), public.t_id('c2'), public.semana_de((now() AT TIME ZONE 'Europe/Amsterdam')::date) - 126, 'pendiente', NULL, NULL, NULL, NULL, '');
INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto, foto_en) VALUES
  (public.t_id('LE'), public.t_id('p1'), true, public.t_ruta('LE', 'guardada.jpg'), public.t_hace(60)),
  (public.t_id('LA'), public.t_id('p3'), true, public.t_ruta('LA', 'guardada.jpg'), public.t_hace(60)),
  (public.t_id('LO'), public.t_id('p1'), true, public.t_ruta('LO', 'guardada.jpg'), public.t_hace(60)),
  (public.t_id('LO'), public.t_id('p2'), true, NULL, public.t_hace(10)),  -- hora sin foto: con triggers no se puede, por si acaso
  (public.t_id('LV'), public.t_id('p3'), true, public.t_ruta('LV', 'guardada.jpg'), public.t_hace(130 * 24 * 60));
ALTER TABLE public.limpiezas ENABLE TRIGGER USER;
ALTER TABLE public.limpieza_resultados ENABLE TRIGGER USER;

-- Las fotos de LV en el bucket, subidas hace tiempo: la guardada y la que llegará tarde
INSERT INTO storage.objects (bucket_id, name, created_at) VALUES
  ('fotos-limpieza', public.t_ruta('LV', 'guardada.jpg'), now() - interval '130 days'),
  ('fotos-limpieza', public.t_ruta('LV', 'en-cola.jpg'),  now() - interval '100 days');

-- =============================================================================
-- LA FOTO MÁS NUEVA GANA (el empleado, en LP, que no es de nadie)
-- =============================================================================
SELECT public.t_como(public.t_id('ln'));

-- Criterio F2: una foto más nueva sustituye a la guardada.
-- Esperado: la primera foto (fila nueva) se guarda con su hora; otra hecha después la sustituye; la fila devuelta trae la nueva.
SELECT public.t_queda('F2 primera foto, fila nueva', public.t_foto('LP', 'p1', 'a.jpg', public.t_hace(30)), 'LP', 'p1', 't | a.jpg | hace 30 min');
SELECT public.t_queda('F2 una más nueva la sustituye', public.t_foto('LP', 'p1', 'b.jpg', public.t_hace(20)), 'LP', 'p1', 't | b.jpg | hace 20 min');
SELECT public.t_devuelve('F2 la fila devuelta trae la nueva', public.t_foto('LP', 'p1', 'b2.jpg', public.t_hace(19)), 'b2.jpg');

-- Criterio F3: una foto más vieja (la que estaba en cola en otro móvil) no pisa a la guardada, sin error.
-- Esperado: el guardado funciona (1 fila, sin error) pero se quedan la ruta y la hora de antes; la fila devuelta trae la de antes, que es lo que la app compara.
SELECT public.t_queda('F3 una más vieja no la pisa', public.t_foto('LP', 'p1', 'c.jpg', public.t_hace(25)), 'LP', 'p1', 't | b2.jpg | hace 19 min');
SELECT public.t_devuelve('F3 la fila devuelta trae la que se quedó', public.t_foto('LP', 'p1', 'c.jpg', public.t_hace(25)), 'b2.jpg');
SELECT public.t_queda('F3 foto_en a null tampoco la pisa', public.t_foto('LP', 'p1', 'c.jpg', NULL), 'LP', 'p1', 't | b2.jpg | hace 19 min');
-- Esperado: «la más nueva gana» también para hecho: desmarcado después desde otro móvil, la foto vieja en cola no lo vuelve a marcar (ni con upsert ni con UPDATE directo); sin error.
SELECT public.t_queda('F3 desmarcar no toca la foto ni su hora', public.t_marcar('LP', 'p1', false), 'LP', 'p1', 'f | b2.jpg | hace 19 min');
SELECT public.t_queda('F3 la vieja no vuelve a marcar lo desmarcado', public.t_foto('LP', 'p1', 'd.jpg', public.t_hace(25)), 'LP', 'p1', 'f | b2.jpg | hace 19 min');
SELECT public.t_queda('F3 tampoco con UPDATE directo',
  format('UPDATE public.limpieza_resultados SET hecho = true, ruta_foto = %L, foto_en = %L::timestamptz WHERE limpieza_id = %L AND punto_id = %L',
    public.t_ruta('LP', 'd.jpg'), public.t_hace(25), public.t_id('LP'), public.t_id('p1')),
  'LP', 'p1', 'f | b2.jpg | hace 19 min');
-- Esperado: reintentar la misma foto (misma ruta) la vuelve a marcar, pero no cambia su hora; la hora no se puede cambiar sola.
SELECT public.t_queda('F3 reintento de la misma foto', public.t_foto('LP', 'p1', 'b2.jpg', public.t_hace(5)), 'LP', 'p1', 't | b2.jpg | hace 19 min');
SELECT public.t_queda('F3 la hora sola no cambia',
  format('UPDATE public.limpieza_resultados SET foto_en = now() WHERE limpieza_id = %L AND punto_id = %L', public.t_id('LP'), public.t_id('p1')),
  'LP', 'p1', 't | b2.jpg | hace 19 min');
-- Esperado: con un UPDATE directo en vez del upsert, lo mismo: la más vieja no pisa, sin error.
SELECT public.t_queda('F3 UPDATE directo, más vieja', public.t_cambiar('LP', 'p1', 'c.jpg', public.t_hace(25)), 'LP', 'p1', 't | b2.jpg | hace 19 min');
-- Esperado: una ruta fuera de su carpeta sigue dando foto_invalida, aunque además sea más vieja.
SELECT public.t_err('F3 ruta de otra limpieza, más vieja', replace(public.t_foto('LP', 'p1', 'x.jpg', public.t_hace(40)), public.t_id('LP')::text || '/', public.t_id('LO')::text || '/'), 'foto_invalida');

-- Criterio F4: la app publicada (sin foto_en) pisa como hasta ahora; su foto queda con la hora de llegada.
-- Esperado: sustituye a la guardada aunque esta tenga hora; queda «ahora»; después, una foto en cola hecha antes de que llegara no la pisa.
SELECT public.t_queda('F4 la app publicada pisa como antes', public.t_foto_sin_fecha('LP', 'p1', 'e.jpg'), 'LP', 'p1', 't | e.jpg | ahora');
SELECT public.t_queda('F4 una en cola de antes no pisa la de la app publicada', public.t_foto('LP', 'p1', 'f.jpg', public.t_hace(1)), 'LP', 'p1', 't | e.jpg | ahora');
-- Esperado: marcar la casilla crea la fila sin foto ni hora; la app publicada pone la foto (fila que ya existe) con hora «ahora»; en una fila nueva, igual (valor por defecto).
SELECT public.t_queda('F4 marcar una casilla, fila nueva', public.t_marcar('LP', 'p2', true), 'LP', 'p2', 't | sin foto | sin fecha');
SELECT public.t_queda('F4 la app publicada, fila sin foto', public.t_foto_sin_fecha('LP', 'p2', 'g.jpg'), 'LP', 'p2', 't | g.jpg | ahora');
SELECT public.t_queda('F4 la app publicada, fila nueva', public.t_foto_sin_fecha('LP', 'p5', 'h.jpg'), 'LP', 'p5', 't | h.jpg | ahora');
SELECT public.t_queda('F4 la app publicada vuelve a pisar', public.t_foto_sin_fecha('LP', 'p5', 'h2.jpg'), 'LP', 'p5', 't | h2.jpg | ahora');
-- Esperado: quitar la foto quita también su hora; después cualquier foto se guarda, por vieja que sea (no hay ninguna que proteger).
SELECT public.t_queda('F4 quitar la foto quita la hora',
  format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L AND punto_id = %L', public.t_id('LP'), public.t_id('p5')),
  'LP', 'p5', 't | sin foto | sin fecha');
SELECT public.t_queda('F4 sin foto guardada, una vieja se guarda', public.t_foto('LP', 'p5', 'i.jpg', public.t_hace(500)), 'LP', 'p5', 't | i.jpg | hace 500 min');

-- =============================================================================
-- RELOJ DEL MÓVIL ADELANTADO E INSERT NUEVO (el empleado, en LR, rechazada y suya)
-- =============================================================================
-- Criterio F5: una hora en el futuro se guarda como la de llegada (now()).
-- Esperado: en una fila nueva, una foto con el reloj una hora adelantado queda «ahora»; otra con un año adelantado empata y gana por llegar después, también «ahora»; una en cola de hace un minuto ya no gana; en una fila que ya tiene foto, una adelantada gana pero queda «ahora».
SELECT public.t_queda('F5 una hora adelantada, fila nueva', public.t_foto('LR', 'p3', 'j.jpg', public.t_hace(-60)), 'LR', 'p3', 't | j.jpg | ahora');
SELECT public.t_queda('F5 un año adelantada: empata y no se queda en el futuro', public.t_foto('LR', 'p3', 'k.jpg', now() + interval '1 year'), 'LR', 'p3', 't | k.jpg | ahora');
SELECT public.t_queda('F5 una en cola de antes no gana', public.t_foto('LR', 'p3', 'l.jpg', public.t_hace(1)), 'LR', 'p3', 't | k.jpg | ahora');
SELECT public.t_queda('F5 fila con foto: primero una de hace 30 min', public.t_foto('LR', 'p4', 'm.jpg', public.t_hace(30)), 'LR', 'p4', 't | m.jpg | hace 30 min');
SELECT public.t_queda('F5 UPDATE directo, adelantada: gana y queda ahora', public.t_cambiar('LR', 'p4', 'n1.jpg', now() + interval '1 year'), 'LR', 'p4', 't | n1.jpg | ahora');
SELECT public.t_queda('F5 fila con foto: una adelantada gana y queda ahora', public.t_foto('LR', 'p4', 'n.jpg', now() + interval '10 years'), 'LR', 'p4', 't | n.jpg | ahora');
SELECT public.t_queda('F5 un segundo adelantada', public.t_foto('LR', 'p4', 'n2.jpg', now() + interval '1 second'), 'LR', 'p4', 't | n2.jpg | ahora');

-- Criterio F6: insert de una fila nueva.
-- Esperado: con hora, se guarda con esa hora (F2, F5); con foto_en a null, sin hora, y la siguiente foto gana por vieja que sea.
SELECT public.t_queda('F6 fila nueva con foto_en a null', public.t_foto('LR', 'p6', 'o.jpg', NULL), 'LR', 'p6', 't | o.jpg | sin fecha');
SELECT public.t_queda('F6 sin hora guardada, gana cualquiera', public.t_foto('LR', 'p6', 'q.jpg', public.t_hace(100)), 'LR', 'p6', 't | q.jpg | hace 100 min');
SELECT public.t_queda('F6 y la siguiente, más vieja, ya no', public.t_foto('LR', 'p6', 'r.jpg', public.t_hace(101)), 'LR', 'p6', 't | q.jpg | hace 100 min');
-- Esperado: con la misma hora que la guardada no se distingue de la app publicada (no trae hora nueva): gana y queda con la de llegada.
SELECT public.t_queda('F6 con la misma hora gana la que llega después', public.t_foto('LR', 'p6', 'q2.jpg', public.t_hace(100)), 'LR', 'p6', 't | q2.jpg | ahora');

-- =============================================================================
-- CERRADAS: una enviada o aprobada sigue sin cambiar (error, no un «bien» sin hacer nada)
-- =============================================================================
-- Criterio F7: con la limpieza enviada o aprobada, cualquier guardado da «cerrada», sea la foto más nueva, más vieja o sin hora, y lo haga quien lo haga.
-- Esperado: P0001 con HINT cerrada en todos; el resultado guardado sigue igual.
SELECT public.t_err('F7 enviada, foto más nueva',  public.t_foto('LE', 'p1', 's.jpg', public.t_hace(1)), 'cerrada');
SELECT public.t_err('F7 enviada, foto más vieja',  public.t_foto('LE', 'p1', 's.jpg', public.t_hace(90)), 'cerrada');
SELECT public.t_err('F7 enviada, foto sin hora',   public.t_foto_sin_fecha('LE', 'p1', 's.jpg'), 'cerrada');
SELECT public.t_err('F7 enviada, UPDATE directo con foto más vieja', public.t_cambiar('LE', 'p1', 's.jpg', public.t_hace(90)), 'cerrada');
SELECT public.t_err('F7 enviada, UPDATE directo con foto más nueva', public.t_cambiar('LE', 'p1', 's.jpg', public.t_hace(1)), 'cerrada');
SELECT public.t_err('F7 enviada, desmarcar',       public.t_marcar('LE', 'p1', false), 'cerrada');
SELECT public.t_err('F7 enviada, fila nueva',      public.t_foto('LE', 'p2', 's.jpg', public.t_hace(1)), 'cerrada');
SELECT public.t_err('F7 enviada, cambiar la hora', format('UPDATE public.limpieza_resultados SET foto_en = now() WHERE limpieza_id = %L', public.t_id('LE')), 'cerrada');
SELECT public.t_err('F7 aprobada, foto más vieja', public.t_foto('LA', 'p3', 's.jpg', public.t_hace(90)), 'cerrada');
SELECT public.t_err('F7 aprobada, borrar',         format('DELETE FROM public.limpieza_resultados WHERE limpieza_id = %L', public.t_id('LA')), 'cerrada');
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_err('F7 el jefe, enviada, foto más vieja',  public.t_foto('LE', 'p1', 's.jpg', public.t_hace(90)), 'cerrada');
SELECT public.t_err('F7 el jefe, aprobada, foto más nueva', public.t_foto('LA', 'p3', 's.jpg', public.t_hace(1)), 'cerrada');
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_err('F7 aprobada, UPDATE directo con foto más vieja', public.t_cambiar('LA', 'p3', 's.jpg', public.t_hace(90)), 'cerrada');
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_exigir('F7 las cerradas siguen igual',
  public.t_fila('LE', 'p1') = 't | guardada.jpg | hace 60 min' AND public.t_fila('LA', 'p3') = 't | guardada.jpg | hace 60 min'
  AND public.t_fila('LE', 'p2') = 'no hay fila',
  public.t_fila('LE', 'p1') || ' / ' || public.t_fila('LA', 'p3'));

-- =============================================================================
-- ROLES: igual que antes
-- =============================================================================
-- Criterio F8: admin y limpieza escriben en las limpiezas que pueden, con la misma regla; equipo, anon y quien no es el dueño de la limpieza, no.
-- Esperado: el jefe guarda una foto más nueva en LP y una más vieja no la pisa; a2, en la suya (LO), igual; el empleado no escribe en LO (de a2); equipo y anon, bloqueados y sin ver nada.
SELECT public.t_queda('F8 el jefe, foto más nueva', public.t_foto('LP', 'p1', 't.jpg', now()), 'LP', 'p1', 't | t.jpg | ahora');
SELECT public.t_queda('F8 el jefe, foto más vieja', public.t_foto('LP', 'p1', 'u.jpg', public.t_hace(2)), 'LP', 'p1', 't | t.jpg | ahora');
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_queda('F8 a2 en la suya, más vieja', public.t_foto('LO', 'p1', 'v.jpg', public.t_hace(61)), 'LO', 'p1', 't | guardada.jpg | hace 60 min');
SELECT public.t_queda('F8 a2 en la suya, más nueva', public.t_foto('LO', 'p1', 'w.jpg', public.t_hace(59)), 'LO', 'p1', 't | w.jpg | hace 59 min');
-- Esperado: si una fila tiene hora pero no foto (no debería pasar), no hay foto que proteger: una más vieja se guarda.
SELECT public.t_queda('F8 una hora sin foto no protege nada', public.t_foto('LO', 'p2', 'x2.jpg', public.t_hace(20)), 'LO', 'p2', 't | x2.jpg | hace 20 min');
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_no('F8 el empleado no escribe en la de otro', public.t_foto('LO', 'p1', 'y.jpg', now()));
SELECT public.t_no('F8 ni con la app publicada', public.t_foto_sin_fecha('LO', 'p1', 'y.jpg'));
SELECT public.t_como(public.t_id('eq'));
SELECT public.t_no('F8 equipo no guarda fotos', public.t_foto('LP', 'p1', 'y.jpg', now()));
SELECT public.t_no('F8 equipo no marca casillas', public.t_marcar('LP', 'p2', false));
SELECT public.t_ver('F8 equipo no ve resultados ni su hora', 'SELECT foto_en FROM public.limpieza_resultados', 0);
SELECT public.t_como(NULL, 'anon');
SELECT public.t_no('F8 anon no guarda fotos', public.t_foto('LP', 'p1', 'y.jpg', now()));
SELECT public.t_dueno();
SELECT public.t_exigir('F8 nada de eso cambió las filas',
  public.t_fila('LP', 'p1') = 't | t.jpg | ahora' AND public.t_fila('LP', 'p2') = 't | g.jpg | ahora' AND public.t_fila('LO', 'p1') = 't | w.jpg | hace 59 min',
  public.t_fila('LP', 'p1') || ' / ' || public.t_fila('LP', 'p2') || ' / ' || public.t_fila('LO', 'p1'));

-- =============================================================================
-- ENVIAR CON LA FOTO QUE SE QUEDÓ, CADUCIDAD Y COPIA
-- =============================================================================
-- Criterio F9: la foto que se quedó vale para enviar, y después ya nada cambia.
-- Esperado: con las fotos de LR en el bucket, el empleado la envía; después, una foto más nueva da «cerrada».
INSERT INTO storage.objects (bucket_id, name)
SELECT 'fotos-limpieza', ruta_foto FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('LR') AND ruta_foto IS NOT NULL;
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_ok('F9 el empleado envía LR', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', public.t_id('LR')));
SELECT public.t_err('F9 enviada: ni una foto más nueva', public.t_foto('LR', 'p3', 'z.jpg', now()), 'cerrada');
SELECT public.t_exigir('F9 la foto enviada es la que se quedó', public.t_fila('LR', 'p6') = 't | q2.jpg | ahora', public.t_fila('LR', 'p6'));

-- Criterio F10: la foto que no se guarda sigue en el bucket y caduca como cualquier foto repetida.
-- Esperado: en LV (pendiente de hace 18 semanas) una foto en cola más vieja no pisa; su archivo, de hace 100 días y sin resultado que lo apunte, sale en fotos_caducadas(); en LP, el archivo de una foto descartada hoy no sale (tiene menos de 90 días).
SELECT public.t_queda('F10 en LV, la de la cola es más vieja', public.t_foto('LV', 'p3', 'en-cola.jpg', public.t_hace(131 * 24 * 60)), 'LV', 'p3', 't | guardada.jpg | hace 187200 min');
SELECT public.t_dueno();
INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos-limpieza', public.t_ruta('LP', 'u.jpg'));
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_exigir('F10 la descartada antigua caduca', public.t_en_caducadas(public.t_ruta('LV', 'en-cola.jpg')), 'no sale en fotos_caducadas()');
SELECT public.t_exigir('F10 la descartada de hoy espera sus 90 días', NOT public.t_en_caducadas(public.t_ruta('LP', 'u.jpg')), 'sale en fotos_caducadas() antes de tiempo');
-- Esperado: al vaciar la guardada (caducada) con vaciar_fotos() se van la ruta y su hora; hecho se queda.
SELECT public.t_exigir('F10 vaciar_fotos() vacía la guardada', public.vaciar_fotos(ARRAY[public.t_ruta('LV', 'guardada.jpg')]) = 1, 'no vació una fila');
SELECT public.t_exigir('F10 sin foto, sin hora', public.t_fila('LV', 'p3') = 't | sin foto | sin fecha', public.t_fila('LV', 'p3'));

-- Criterio F11: la copia nocturna lleva foto_en sin cambiar sus claves.
-- Esperado: las doce claves de siempre; el resultado de prueba sale con su foto_en.
SELECT public.t_dueno();
SELECT public.hacer_copia();
SELECT public.t_exigir('F11 claves de la copia',
  (SELECT array_agg(k ORDER BY k) FROM public.copias_seguridad s, LATERAL jsonb_object_keys(s.datos) k WHERE s.fecha = current_date)
  = (SELECT array_agg(k ORDER BY k) FROM unnest(ARRAY['fecha', 'elementos_mapa', 'articulos', 'existencias', 'historial', 'perfiles', 'coches',
       'limpieza_puntos', 'limpiezas', 'limpieza_resultados', 'limpieza_eventos', 'coches_notas']) k),
  'la copia no tiene las claves de siempre');
SELECT public.t_exigir('F11 la copia lleva foto_en',
  (SELECT datos -> 'limpieza_resultados' @> jsonb_build_array(jsonb_build_object(
            'limpieza_id', public.t_id('LO'), 'punto_id', public.t_id('p1'), 'ruta_foto', public.t_ruta('LO', 'w.jpg'), 'foto_en', to_jsonb(public.t_hace(59))))
   FROM public.copias_seguridad WHERE fecha = current_date),
  'el resultado de prueba no sale con su foto_en');

-- Criterio F12: las pruebas no tocan resultados reales.
SELECT public.t_exigir('F12 los resultados reales siguen igual', public.t_huella() = current_setting('prueba.huella'), 'ha cambiado un resultado que no es de prueba');

DO $$ BEGIN RAISE NOTICE 'TODAS LAS PRUEBAS DE LA FOTO MÁS NUEVA HAN PASADO'; END $$;

ROLLBACK;
