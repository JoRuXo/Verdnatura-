-- =============================================================================
-- Pruebas SQL de M5 (reasignar una limpieza rechazada) y M6 (fotos a los 90 días
-- desde la última revisión). Migración: 20261210000000_limpieza_reasignar_y_fotos.sql
-- =============================================================================
-- Se ejecutan DESPUÉS de las dos migraciones de Limpieza (20261208000000_limpieza.sql
-- ya está en la base; la de M5 y M6 se aplica antes de lanzar esto). No dependen
-- de supabase/pruebas/limpieza_rls.sql: las ayudas t_* están copiadas aquí.
--
-- Cómo se ejecuta (solo con confirmación de Alberto): pegar todo el archivo en
-- el editor SQL de Supabase, o
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/pruebas/limpieza_m5_m6.sql
-- Corre como el dueño de las tablas (postgres): prepara datos con permisos de
-- sobra y después simula cada rol con t_como() (set local role authenticated +
-- request.jwt.claims). t_dueno() vuelve al dueño sin usuario.
--
-- Todo va dentro de BEGIN ... ROLLBACK: no deja nada. Todo es inventado (uuid
-- fijos, nombres «Prueba ...», coches «Coche prueba M5 N», correos
-- @example.invalid). La primera comprobación que falle lanza «FALLA [...]» y
-- aborta; cada una que pasa deja un NOTICE «ok [...]». La base real ya tiene
-- datos: solo se cuentan filas de las limpiezas de prueba (uuid propios).
--
-- Códigos que se esperan (HINT): sin_permiso, no_existe, no_rechazada,
-- autor_activo, persona_invalida, es_revisor, no_suya, cerrada.
-- =============================================================================

BEGIN;

DO $$
DECLARE b boolean;
BEGIN
  SELECT rolbypassrls INTO b FROM pg_roles WHERE rolname = 'postgres';
  RAISE NOTICE 'postgres rolbypassrls = %  (tiene que ser true; si no, los envíos con foto darán incompleta)', b;
END $$;

-- -----------------------------------------------------------------------------
-- Ayudas de prueba (copiadas de limpieza_rls.sql; desaparecen con el ROLLBACK)
-- -----------------------------------------------------------------------------

/** uuid fijos de los datos de prueba (distintos de los de limpieza_rls.sql). */
CREATE FUNCTION public.t_id(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'a1' THEN '22222222-2222-4222-8222-222222222201'  -- admin activo, el que rechazó
    WHEN 'a2' THEN '22222222-2222-4222-8222-222222222202'  -- admin activo, el que reasigna
    WHEN 'ab' THEN '22222222-2222-4222-8222-222222222203'  -- admin dado de baja
    WHEN 'lb' THEN '22222222-2222-4222-8222-222222222204'  -- limpieza dado de baja (autor de R1)
    WHEN 'ln' THEN '22222222-2222-4222-8222-222222222205'  -- limpieza activo (la persona nueva)
    WHEN 'la' THEN '22222222-2222-4222-8222-222222222206'  -- limpieza activo (autor de R2)
    WHEN 'eq' THEN '22222222-2222-4222-8222-222222222207'  -- equipo (autor de R3: cambió de rol)
    WHEN 'sp' THEN '22222222-2222-4222-8222-222222222208'  -- autenticado sin perfil
    WHEN 'c1' THEN '33333333-3333-4333-8333-333333333301'
    WHEN 'c2' THEN '33333333-3333-4333-8333-333333333302'
    WHEN 'c3' THEN '33333333-3333-4333-8333-333333333303'
    WHEN 'p1' THEN '44444444-4444-4444-8444-444444444401'
    WHEN 'p2' THEN '44444444-4444-4444-8444-444444444402'
    WHEN 'R1' THEN '55555555-5555-4555-8555-555555555501'
    WHEN 'R2' THEN '55555555-5555-4555-8555-555555555502'
    WHEN 'R3' THEN '55555555-5555-4555-8555-555555555503'
    WHEN 'P1' THEN '55555555-5555-4555-8555-555555555504'
    WHEN 'E1' THEN '55555555-5555-4555-8555-555555555505'
    WHEN 'A1' THEN '55555555-5555-4555-8555-555555555506'
    WHEN 'V1' THEN '55555555-5555-4555-8555-555555555511'
    WHEN 'V2' THEN '55555555-5555-4555-8555-555555555512'
    WHEN 'V3' THEN '55555555-5555-4555-8555-555555555513'
    WHEN 'V4' THEN '55555555-5555-4555-8555-555555555514'
    WHEN 'V5' THEN '55555555-5555-4555-8555-555555555515'
    WHEN 'nada' THEN '55555555-5555-4555-8555-555555555599'  -- no es ninguna limpieza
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

/** Llamada a reasignar_limpieza como texto SQL (p_persona NULL = sin persona). */
CREATE FUNCTION public.t_reasignar(p_limpieza text, p_persona text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT format('SELECT public.reasignar_limpieza(%L::uuid, %L::uuid)', public.t_id(p_limpieza), public.t_id(p_persona))
$$;

-- -----------------------------------------------------------------------------
-- Datos de prueba (como dueño; RLS no cuenta aquí)
-- -----------------------------------------------------------------------------
SELECT public.t_dueno();

SELECT public.t_exigir('PREP fechas martes',
  (SELECT bool_and(extract(isodow FROM d) = 2) FROM unnest(ARRAY['2026-01-06','2026-01-13','2026-11-03','2026-11-10']::date[]) d),
  'alguna fecha fija de las pruebas no es martes');

-- Usuarios inventados, sin contraseña: nunca inician sesión, solo se simula su uid
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email, '', now(),
       '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
FROM (VALUES
  (public.t_id('a1'), 'prueba-m5-admin-1@example.invalid'),
  (public.t_id('a2'), 'prueba-m5-admin-2@example.invalid'),
  (public.t_id('ab'), 'prueba-m5-admin-baja@example.invalid'),
  (public.t_id('lb'), 'prueba-m5-limpieza-baja@example.invalid'),
  (public.t_id('ln'), 'prueba-m5-limpieza-nueva@example.invalid'),
  (public.t_id('la'), 'prueba-m5-limpieza-activa@example.invalid'),
  (public.t_id('eq'), 'prueba-m5-equipo@example.invalid')
) AS v (id, email);

INSERT INTO public.perfiles (id, nombre, email, rol, activo) VALUES
  (public.t_id('a1'), 'Prueba admin 1',          'prueba-m5-admin-1@example.invalid',        'admin',    true),
  (public.t_id('a2'), 'Prueba admin 2',          'prueba-m5-admin-2@example.invalid',        'admin',    true),
  (public.t_id('ab'), 'Prueba admin de baja',    'prueba-m5-admin-baja@example.invalid',     'admin',    false),
  (public.t_id('lb'), 'Prueba limpieza de baja', 'prueba-m5-limpieza-baja@example.invalid',  'limpieza', false),
  (public.t_id('ln'), 'Prueba limpieza nueva',   'prueba-m5-limpieza-nueva@example.invalid', 'limpieza', true),
  (public.t_id('la'), 'Prueba limpieza activa',  'prueba-m5-limpieza-activa@example.invalid','limpieza', true),
  (public.t_id('eq'), 'Prueba equipo',           'prueba-m5-equipo@example.invalid',         'equipo',   true);
-- 'sp' es un usuario autenticado sin fila en perfiles (no se crea nada)

-- Coches y puntos. Los puntos comunes de la base real se desactivan (dentro de
-- esta transacción) para que «todo completo» dependa solo de los de prueba.
UPDATE public.limpieza_puntos SET activo = false WHERE coche_id IS NULL;
INSERT INTO public.coches (id, nombre, activo) VALUES
  (public.t_id('c1'), 'Coche prueba M5 1', true),
  (public.t_id('c2'), 'Coche prueba M5 2', true),
  (public.t_id('c3'), 'Coche prueba M5 3', true);
INSERT INTO public.limpieza_puntos (id, coche_id, nombre, pide_foto, orden, activo) VALUES
  (public.t_id('p1'), NULL, 'Asientos (prueba M5)', false, 1, true),
  (public.t_id('p2'), NULL, 'Cristales (prueba M5)', true, 2, true);

-- Limpiezas con estado y fechas fijados a mano (sin triggers, como en limpieza_rls.sql S5).
-- now() es el mismo en toda la transacción: las fechas se comparan exactas más abajo.
ALTER TABLE public.limpiezas DISABLE TRIGGER USER;
ALTER TABLE public.limpieza_resultados DISABLE TRIGGER USER;
INSERT INTO public.limpiezas (id, coche_id, semana, estado, limpiado_por, limpiado_en, revisado_por, revisado_en, comentario) VALUES
  -- M5
  (public.t_id('R1'), public.t_id('c1'), '2026-11-03', 'rechazada', public.t_id('lb'), now() - interval '3 days', public.t_id('a1'), now() - interval '2 days', 'Prueba: repetir los cristales'),
  (public.t_id('R2'), public.t_id('c2'), '2026-11-03', 'rechazada', public.t_id('la'), now() - interval '3 days', public.t_id('a1'), now() - interval '2 days', 'Prueba: repetir'),
  (public.t_id('R3'), public.t_id('c3'), '2026-11-03', 'rechazada', public.t_id('eq'), now() - interval '3 days', public.t_id('a1'), now() - interval '2 days', 'Prueba: repetir'),
  (public.t_id('P1'), public.t_id('c1'), '2026-11-10', 'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('E1'), public.t_id('c2'), '2026-11-10', 'enviada',   public.t_id('lb'), now() - interval '1 day', NULL, NULL, ''),
  (public.t_id('A1'), public.t_id('c3'), '2026-11-10', 'aprobada',  public.t_id('lb'), now() - interval '2 days', public.t_id('a1'), now() - interval '1 day', ''),
  -- M6
  (public.t_id('V1'), public.t_id('c1'), '2026-01-06', 'rechazada', public.t_id('ln'), now() - interval '101 days', public.t_id('a1'), now() - interval '100 days', 'Prueba: repetir la foto'),
  (public.t_id('V2'), public.t_id('c2'), '2026-01-06', 'aprobada',  public.t_id('ln'), now() - interval '101 days', public.t_id('a1'), now() - interval '95 days', ''),
  (public.t_id('V3'), public.t_id('c3'), '2026-01-06', 'aprobada',  public.t_id('ln'), now() - interval '120 days', public.t_id('a1'), now() - interval '10 days', ''),
  (public.t_id('V4'), public.t_id('c1'), '2026-01-13', 'aprobada',  public.t_id('ln'), now() - interval '101 days', public.t_id('a1'), now() - interval '95 days', ''),
  (public.t_id('V5'), public.t_id('c2'), '2026-01-13', 'enviada',   public.t_id('ln'), now() - interval '100 days', NULL, NULL, '');
INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto) VALUES
  (public.t_id('R1'), public.t_id('p1'), true, NULL),
  (public.t_id('R1'), public.t_id('p2'), true, public.t_ruta('R1', 'p2.jpg')),
  (public.t_id('V1'), public.t_id('p1'), true, NULL),
  (public.t_id('V1'), public.t_id('p2'), true, public.t_ruta('V1', 'p2-vieja.jpg')),
  (public.t_id('V2'), public.t_id('p2'), true, public.t_ruta('V2', 'p2.jpg')),
  (public.t_id('V3'), public.t_id('p2'), true, public.t_ruta('V3', 'p2.jpg')),
  (public.t_id('V4'), public.t_id('p2'), true, public.t_ruta('V4', 'p2.jpg')),
  (public.t_id('V5'), public.t_id('p2'), true, public.t_ruta('V5', 'p2.jpg'));
ALTER TABLE public.limpiezas ENABLE TRIGGER USER;
ALTER TABLE public.limpieza_resultados ENABLE TRIGGER USER;

-- Fotos en el bucket con su fecha de subida (created_at). Borrar por SQL exige
-- storage.allow_delete_query: se activa para que decida la política.
SELECT set_config('storage.allow_delete_query', 'true', true);
INSERT INTO storage.objects (bucket_id, name, created_at) VALUES
  ('fotos-limpieza', public.t_ruta('R1', 'p2.jpg'),        now()),
  ('fotos-limpieza', public.t_ruta('V1', 'p2-vieja.jpg'),  now() - interval '101 days'),
  ('fotos-limpieza', public.t_ruta('V2', 'p2.jpg'),        now() - interval '101 days'),
  ('fotos-limpieza', public.t_ruta('V3', 'p2.jpg'),        now() - interval '120 days'),
  ('fotos-limpieza', public.t_ruta('V4', 'p2.jpg'),        now()),                      -- raro, pero posible: foto reciente en una aprobada caducada
  ('fotos-limpieza', public.t_ruta('V4', 'repetida.jpg'),  now() - interval '100 days'), -- foto repetida que ya no apunta ningún resultado
  ('fotos-limpieza', public.t_ruta('V5', 'p2.jpg'),        now() - interval '100 days');

SELECT public.t_exigir('PREP las fotos conservan su fecha de subida',
  (SELECT created_at FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = public.t_ruta('V1', 'p2-vieja.jpg')) = now() - interval '101 days'
  AND (SELECT created_at FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = public.t_ruta('V4', 'p2.jpg')) = now(),
  'Storage ha cambiado created_at al insertar: las pruebas de M6 no valdrían');

-- =============================================================================
-- ESTRUCTURA (como dueño)
-- =============================================================================

-- Criterio E1: reasignar_limpieza() es SECURITY DEFINER con search_path fijo; anon y PUBLIC no la ejecutan; authenticated sí.
-- Esperado: prosecdef, search_path=public, sin EXECUTE para PUBLIC ni anon, con EXECUTE para authenticated.
SELECT public.t_exigir('E1 reasignar_limpieza SECURITY DEFINER',
  (SELECT prosecdef FROM pg_proc WHERE oid = 'public.reasignar_limpieza(uuid, uuid)'::regprocedure), 'no es SECURITY DEFINER');
SELECT public.t_exigir('E1 reasignar_limpieza con search_path = public',
  (SELECT 'search_path=public' = ANY (proconfig) FROM pg_proc WHERE oid = 'public.reasignar_limpieza(uuid, uuid)'::regprocedure), 'sin SET search_path = public');
SELECT public.t_exigir('E1 reasignar_limpieza sin EXECUTE para PUBLIC',
  NOT EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = 'public.reasignar_limpieza(uuid, uuid)'::regprocedure AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'),
  'PUBLIC puede ejecutarla');
SELECT public.t_exigir('E1 reasignar_limpieza: anon no, authenticated sí',
  NOT has_function_privilege('anon', 'public.reasignar_limpieza(uuid, uuid)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.reasignar_limpieza(uuid, uuid)', 'EXECUTE'),
  'permisos de EXECUTE distintos de los esperados');

-- Criterio E2: las piezas internas de M5 no se llaman desde la app.
-- Esperado: persona_en_limpieza() no es SECURITY DEFINER y ni anon ni authenticated la ejecutan; limpieza_evento_reasignada() tampoco.
SELECT public.t_exigir('E2 persona_en_limpieza no es SECURITY DEFINER',
  NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.persona_en_limpieza(uuid)'::regprocedure), 'es SECURITY DEFINER');
SELECT public.t_exigir('E2 persona_en_limpieza cerrada a la app',
  NOT has_function_privilege('anon', 'public.persona_en_limpieza(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.persona_en_limpieza(uuid)', 'EXECUTE'),
  'anon o authenticated pueden ejecutarla');
SELECT public.t_exigir('E2 limpieza_evento_reasignada cerrada a la app',
  NOT has_function_privilege('anon', 'public.limpieza_evento_reasignada()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.limpieza_evento_reasignada()', 'EXECUTE'),
  'anon o authenticated pueden ejecutarla');

-- Criterio E3 (deuda D): semana_de() sin EXECUTE para anon ni PUBLIC; authenticated la conserva.
SELECT public.t_exigir('E3 semana_de: anon no, authenticated sí',
  NOT has_function_privilege('anon', 'public.semana_de(date)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.semana_de(date)', 'EXECUTE'),
  'permisos de semana_de distintos de los esperados');
SELECT public.t_exigir('E3 semana_de sin EXECUTE para PUBLIC',
  NOT EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = 'public.semana_de(date)'::regprocedure AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'),
  'PUBLIC puede ejecutar semana_de');

-- Criterio E4: limpieza_eventos.accion admite «reasignada» y sigue rechazando lo inventado. Un solo CHECK en la columna.
-- Esperado: alta con «reasignada» funciona (en una limpieza que no existe, no molesta); «archivada» da 23514.
SELECT public.t_ok('E4 accion reasignada admitida',
  format('INSERT INTO public.limpieza_eventos (limpieza_id, semana, accion) VALUES (%L, %L, %L)', public.t_id('nada'), '2026-11-03', 'reasignada'));
SELECT public.t_error_con('E4 accion inventada rechazada',
  format('INSERT INTO public.limpieza_eventos (limpieza_id, semana, accion) VALUES (%L, %L, %L)', public.t_id('nada'), '2026-11-03', 'archivada'), ARRAY['23514']);
SELECT public.t_exigir('E4 un solo CHECK sobre accion',
  (SELECT count(*) FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attname = 'accion'
   WHERE c.conrelid = 'public.limpieza_eventos'::regclass AND c.contype = 'c' AND c.conkey = ARRAY[a.attnum]) = 1,
  'hay más de un CHECK (o ninguno) sobre limpieza_eventos.accion');

-- Criterio E5 (M6): las tres piezas cuentan desde revisado_en y ninguna desde limpiado_en.
-- Desde 20261215000000_limpieza_fotos_sin_enviar.sql esas condiciones están en foto_limpieza_caduca(), que usan las tres: vale cualquiera de las dos formas.
SELECT public.t_exigir('E5 fotos_caducadas, vaciar_fotos y la marca usan revisado_en',
  (SELECT bool_and(cuerpo ILIKE '%revisado_en < now() - interval ''90 days''%' AND cuerpo NOT ILIKE '%limpiado_en < now()%'
                   AND cuerpo ILIKE '%created_at >= now() - interval ''90 days''%')
   FROM (SELECT oid, prosrc || CASE WHEN prosrc LIKE '%foto_limpieza_caduca(%'
                                    THEN coalesce((SELECT c.prosrc FROM pg_proc c WHERE c.oid = to_regprocedure('public.foto_limpieza_caduca(uuid, text)')), '')
                                    ELSE '' END AS cuerpo
         FROM pg_proc) p WHERE oid IN ('public.fotos_caducadas()'::regprocedure, 'public.vaciar_fotos(text[])'::regprocedure,
                               'public.limpieza_resultados_reglas()'::regprocedure)),
  'alguna de las tres piezas no tiene las condiciones nuevas');
SELECT public.t_exigir('E5 limpieza_reglas sin el TODO M5',
  (SELECT prosrc NOT LIKE '%TODO%' FROM pg_proc WHERE oid = 'public.limpieza_reglas()'::regprocedure), 'el trigger aún tiene el TODO');

-- =============================================================================
-- M5. Quién puede reasignar
-- =============================================================================
-- Criterio M5-1: solo un admin activo reasigna.
-- Esperado: anon recibe 42501 (sin EXECUTE); equipo, limpieza (activa o de baja), admin de baja y usuario sin perfil reciben «sin_permiso».
SELECT public.t_como(NULL, 'anon');
SELECT public.t_error_con('M5-1 anon no reasigna', public.t_reasignar('R1', 'ln'), ARRAY['42501']);
SELECT public.t_error_con('M5-1 anon no ejecuta semana_de', 'SELECT public.semana_de(current_date)', ARRAY['42501']);
DO $$
DECLARE quien text;
BEGIN
  FOREACH quien IN ARRAY ARRAY['eq', 'la', 'ln', 'lb', 'ab', 'sp'] LOOP
    PERFORM public.t_como(public.t_id(quien));
    PERFORM public.t_err('M5-1 ' || quien || ' no reasigna', public.t_reasignar('R1', 'ln'), 'sin_permiso');
  END LOOP;
END $$;
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_exigir('E3 control: authenticated calcula el martes con semana_de',
  public.semana_de('2026-12-09') = '2026-12-08'::date, 'semana_de no devuelve el martes');
SELECT public.t_dueno();
SELECT public.t_exigir('M5-1 R1 no cambió',
  (SELECT limpiado_por = public.t_id('lb') AND estado = 'rechazada' FROM public.limpiezas WHERE id = public.t_id('R1')),
  'alguien que no es admin consiguió reasignar R1');

-- =============================================================================
-- M5. Reglas de reasignar (como admin 2)
-- =============================================================================
-- Criterio M5-2: solo limpiezas rechazadas que existen.
-- Esperado: limpieza inexistente «no_existe»; pendiente, enviada y aprobada «no_rechazada» (aunque su autor esté de baja).
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_err('M5-2 limpieza que no existe', public.t_reasignar('nada', 'ln'), 'no_existe');
SELECT public.t_err('M5-2 limpieza NULL', format('SELECT public.reasignar_limpieza(NULL, %L::uuid)', public.t_id('ln')), 'no_existe');
SELECT public.t_err('M5-2 pendiente', public.t_reasignar('P1', 'ln'), 'no_rechazada');
SELECT public.t_err('M5-2 enviada con el autor de baja', public.t_reasignar('E1', 'ln'), 'no_rechazada');
SELECT public.t_err('M5-2 aprobada con el autor de baja', public.t_reasignar('A1', 'ln'), 'no_rechazada');

-- Criterio M5-3: no se reasigna si el autor sigue activo con rol admin o limpieza.
-- Esperado: R2 (su autor es limpieza activo) da «autor_activo».
SELECT public.t_err('M5-3 el autor sigue activo', public.t_reasignar('R2', 'ln'), 'autor_activo');

-- Criterio M5-4: la persona nueva tiene que estar activa con rol limpieza o admin.
-- Esperado: limpieza de baja, admin de baja, equipo, sin perfil y NULL dan «persona_invalida».
SELECT public.t_err('M5-4 a una persona de limpieza de baja', public.t_reasignar('R1', 'lb'), 'persona_invalida');
SELECT public.t_err('M5-4 a un admin de baja', public.t_reasignar('R1', 'ab'), 'persona_invalida');
SELECT public.t_err('M5-4 a alguien del equipo', public.t_reasignar('R1', 'eq'), 'persona_invalida');
SELECT public.t_err('M5-4 a alguien sin perfil', public.t_reasignar('R1', 'sp'), 'persona_invalida');
SELECT public.t_err('M5-4 a nadie (NULL)', format('SELECT public.reasignar_limpieza(%L::uuid, NULL)', public.t_id('R1')), 'persona_invalida');

-- Criterio M5-5: nadie se revisa a sí mismo: la persona nueva no puede ser quien la rechazó.
-- Esperado: R3 (rechazada por admin 1) a admin 1 da «es_revisor» (no un 23514 del CHECK).
SELECT public.t_err('M5-5 a quien la rechazó', public.t_reasignar('R3', 'a1'), 'es_revisor');
SELECT public.t_dueno();
SELECT public.t_exigir('M5-2..5 nada cambió y no hay eventos',
  (SELECT count(*) FROM public.limpiezas
     WHERE (id, limpiado_por) IN ((public.t_id('R1'), public.t_id('lb')), (public.t_id('R2'), public.t_id('la')), (public.t_id('R3'), public.t_id('eq')),
                                  (public.t_id('E1'), public.t_id('lb')), (public.t_id('A1'), public.t_id('lb')))) = 5
  AND (SELECT limpiado_por IS NULL FROM public.limpiezas WHERE id = public.t_id('P1'))
  AND NOT EXISTS (SELECT 1 FROM public.limpieza_eventos WHERE limpieza_id IN (public.t_id('R1'), public.t_id('R2'), public.t_id('R3'), public.t_id('P1'), public.t_id('E1'), public.t_id('A1'))),
  'un intento rechazado cambió limpiado_por o dejó eventos');

-- =============================================================================
-- M5. La marca verdnatura.reasignar no abre un hueco
-- =============================================================================
-- Criterio M5-6: cambiar limpiado_por a mano sigue prohibido; con la marca puesta a mano, el trigger exige las mismas condiciones que reasignar_limpieza().
-- Esperado: todo «sin_permiso» desde el trigger y R1, R2 y R3 sin cambios.
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_err('M5-6 admin sin marca no cambia limpiado_por', format('UPDATE public.limpiezas SET limpiado_por = %L WHERE id = %L', public.t_id('ln'), public.t_id('R1')), 'sin_permiso');
SELECT set_config('verdnatura.reasignar', public.t_id('R3')::text, true);
SELECT public.t_err('M5-6 marca de otra limpieza', format('UPDATE public.limpiezas SET limpiado_por = %L WHERE id = %L', public.t_id('ln'), public.t_id('R1')), 'sin_permiso');
SELECT set_config('verdnatura.reasignar', public.t_id('R1')::text, true);
SELECT public.t_err('M5-6 con marca, cambiando también el comentario', format('UPDATE public.limpiezas SET limpiado_por = %L, comentario = %L WHERE id = %L', public.t_id('ln'), 'Otro', public.t_id('R1')), 'sin_permiso');
SELECT public.t_err('M5-6 con marca, cambiando también limpiado_en', format('UPDATE public.limpiezas SET limpiado_por = %L, limpiado_en = now() WHERE id = %L', public.t_id('ln'), public.t_id('R1')), 'sin_permiso');
SELECT public.t_err('M5-6 con marca, a alguien del equipo', format('UPDATE public.limpiezas SET limpiado_por = %L WHERE id = %L', public.t_id('eq'), public.t_id('R1')), 'sin_permiso');
SELECT public.t_err('M5-6 con marca, a quien la rechazó', format('UPDATE public.limpiezas SET limpiado_por = %L WHERE id = %L', public.t_id('a1'), public.t_id('R1')), 'sin_permiso');
SELECT set_config('verdnatura.reasignar', public.t_id('R2')::text, true);
SELECT public.t_err('M5-6 con marca, autor activo', format('UPDATE public.limpiezas SET limpiado_por = %L WHERE id = %L', public.t_id('ln'), public.t_id('R2')), 'sin_permiso');
SELECT public.t_como(public.t_id('ln'));
SELECT set_config('verdnatura.reasignar', public.t_id('R1')::text, true);
SELECT public.t_err('M5-6 limpieza con marca no se la queda', format('UPDATE public.limpiezas SET limpiado_por = %L WHERE id = %L', public.t_id('ln'), public.t_id('R1')), 'sin_permiso');
SELECT public.t_dueno();
SELECT set_config('verdnatura.reasignar', public.t_id('R1')::text, true);
SELECT public.t_err('M5-6 dueño sin usuario con marca (no es admin)', format('UPDATE public.limpiezas SET limpiado_por = %L WHERE id = %L', public.t_id('ln'), public.t_id('R1')), 'sin_permiso');
SELECT set_config('verdnatura.reasignar', '', true);
SELECT public.t_exigir('M5-6 R1, R2 y R3 sin cambios ni eventos',
  (SELECT count(*) FROM public.limpiezas
     WHERE (id, limpiado_por, comentario) IN ((public.t_id('R1'), public.t_id('lb'), 'Prueba: repetir los cristales'),
                                              (public.t_id('R2'), public.t_id('la'), 'Prueba: repetir'),
                                              (public.t_id('R3'), public.t_id('eq'), 'Prueba: repetir'))) = 3
  AND NOT EXISTS (SELECT 1 FROM public.limpieza_eventos WHERE limpieza_id IN (public.t_id('R1'), public.t_id('R2'), public.t_id('R3'))),
  'la marca dejó pasar un cambio que reasignar_limpieza() no habría hecho');

-- =============================================================================
-- M5. El admin reasigna bien
-- =============================================================================
-- Criterio M5-7: un admin reasigna una rechazada cuyo autor está de baja a una persona de limpieza activa.
-- Esperado: R1 pasa a la persona nueva; sigue rechazada; fecha de limpieza, revisor, fecha de revisión y comentario no cambian.
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_ok('M5-7 admin reasigna R1 a la persona nueva', public.t_reasignar('R1', 'ln'));
SELECT public.t_dueno();
SELECT public.t_exigir('M5-7 R1 reasignada sin tocar nada más',
  (SELECT limpiado_por = public.t_id('ln') AND estado = 'rechazada'
          AND limpiado_en = now() - interval '3 days'
          AND revisado_por = public.t_id('a1') AND revisado_en = now() - interval '2 days'
          AND comentario = 'Prueba: repetir los cristales'
   FROM public.limpiezas WHERE id = public.t_id('R1')),
  'R1: ' || (SELECT estado || ' limp=' || coalesce(limpiado_por::text, 'NULL') || ' rev=' || coalesce(revisado_por::text, 'NULL') || ' com=' || comentario FROM public.limpiezas WHERE id = public.t_id('R1')));

-- Criterio M5-8: el evento queda en limpieza_eventos con el autor de autor_peticion() y de quién a quién.
-- Esperado: un solo evento de R1, «reasignada», autor «Prueba admin 2», coche y semana copiados, comentario con los dos nombres.
SELECT public.t_exigir('M5-8 evento reasignada de R1',
  (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('R1')) = 1
  AND (SELECT count(*) FROM public.limpieza_eventos
        WHERE limpieza_id = public.t_id('R1') AND accion = 'reasignada' AND autor = 'Prueba admin 2'
          AND coche_nombre = 'Coche prueba M5 1' AND semana = '2026-11-03'
          AND comentario = 'Reasignada de Prueba limpieza de baja a Prueba limpieza nueva') = 1,
  'eventos de R1: ' || coalesce((SELECT string_agg(accion || '/' || autor || '/' || comentario, ' | ') FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('R1')), 'ninguno'));
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_ver('M5-8 el empleado ve el evento', format('SELECT 1 FROM public.limpieza_eventos WHERE limpieza_id = %L AND accion = %L', public.t_id('R1'), 'reasignada'), 1);
SELECT public.t_como(public.t_id('eq'));
SELECT public.t_ver('M5-8 equipo no ve el evento', format('SELECT 1 FROM public.limpieza_eventos WHERE limpieza_id = %L', public.t_id('R1')), 0);

-- Criterio M5-9: el autor que cambió de rol (a equipo) también cuenta como «ya no está»; un admin puede quedársela si no la rechazó él.
-- Esperado: admin 2 se reasigna R3 (la rechazó admin 1) y queda su evento.
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_ok('M5-9 admin se reasigna una rechazada cuyo autor pasó a equipo', public.t_reasignar('R3', 'a2'));
-- Una vez reasignada, el autor nuevo está activo: no se puede volver a reasignar
SELECT public.t_err('M5-9 R1 ya no se reasigna (su autor nuevo está activo)', public.t_reasignar('R1', 'la'), 'autor_activo');
SELECT public.t_dueno();
SELECT public.t_exigir('M5-9 R3 de admin 2, con su evento',
  (SELECT limpiado_por = public.t_id('a2') AND estado = 'rechazada' FROM public.limpiezas WHERE id = public.t_id('R3'))
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('R3') AND accion = 'reasignada'
         AND comentario = 'Reasignada de Prueba equipo a Prueba admin 2') = 1
  AND (SELECT limpiado_por = public.t_id('ln') FROM public.limpiezas WHERE id = public.t_id('R1')),
  'R3 o R1 no quedaron como se esperaba');

-- =============================================================================
-- M5. Tras reasignar: la persona nueva reenvía, la antigua no
-- =============================================================================
-- Criterio M5-10: la persona antigua no puede tocarla aunque vuelva a estar activa.
-- Esperado: se reactiva su cuenta; reenviar da «no_suya»; subir fotos y cambiar resultados queda bloqueado.
SELECT public.t_dueno();
UPDATE public.perfiles SET activo = true WHERE id = public.t_id('lb');
SELECT public.t_como(public.t_id('lb'));
SELECT public.t_err('M5-10 la antigua no reenvía', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', public.t_id('R1')), 'no_suya');
SELECT public.t_no('M5-10 la antigua no sube fotos', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_ruta('R1', 'intrusa.jpg')));
SELECT public.t_no('M5-10 la antigua no cambia resultados', format('UPDATE public.limpieza_resultados SET hecho = false WHERE limpieza_id = %L', public.t_id('R1')));

-- Criterio M5-11: la persona nueva corrige y reenvía.
-- Esperado: sube una foto nueva, la pone en el resultado y envía; R1 queda enviada por ella, con su evento; otro admin la aprueba.
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_ok('M5-11 la nueva sube una foto', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_ruta('R1', 'p2-corregida.jpg')));
SELECT public.t_ok('M5-11 la nueva cambia el resultado', format('UPDATE public.limpieza_resultados SET ruta_foto = %L WHERE limpieza_id = %L AND punto_id = %L', public.t_ruta('R1', 'p2-corregida.jpg'), public.t_id('R1'), public.t_id('p2')));
SELECT public.t_ok('M5-11 la nueva reenvía', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', public.t_id('R1')));
SELECT public.t_dueno();
SELECT public.t_exigir('M5-11 R1 enviada por la persona nueva',
  (SELECT estado = 'enviada' AND limpiado_por = public.t_id('ln') AND limpiado_en = now() AND revisado_por IS NULL
   FROM public.limpiezas WHERE id = public.t_id('R1'))
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('R1') AND accion = 'enviada' AND autor = 'Prueba limpieza nueva') = 1,
  'R1: ' || (SELECT estado || ' limp=' || coalesce(limpiado_por::text, 'NULL') FROM public.limpiezas WHERE id = public.t_id('R1')));
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_ok('M5-11 control: el jefe aprueba la reenviada', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'aprobada', public.t_id('R1')));
SELECT public.t_dueno();
SELECT public.t_exigir('M5-11 eventos de R1: reasignada, enviada y aprobada',
  (SELECT string_agg(accion, ',' ORDER BY id) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('R1')) = 'reasignada,enviada,aprobada',
  'eventos de R1: ' || coalesce((SELECT string_agg(accion, ',' ORDER BY id) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('R1')), 'ninguno'));

-- =============================================================================
-- M6. Fotos a los 90 días desde la última revisión, y nunca antes de 90 días desde la subida
-- =============================================================================
-- Criterio M6-1: en una rechazada revisada hace más de 90 días, la foto nueva que se sube al corregirla no caduca; la vieja sí.
-- Esperado: el empleado sube V1/p2-nueva.jpg y la pone en el resultado; el admin recibe V1/p2-vieja.jpg y no V1/p2-nueva.jpg.
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_ok('M6-1 el empleado sube la foto corregida', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_ruta('V1', 'p2-nueva.jpg')));
SELECT public.t_ok('M6-1 el empleado la pone en el resultado', format('UPDATE public.limpieza_resultados SET ruta_foto = %L WHERE limpieza_id = %L AND punto_id = %L', public.t_ruta('V1', 'p2-nueva.jpg'), public.t_id('V1'), public.t_id('p2')));
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_exigir('M6-1 la foto nueva de la rechazada antigua no caduca',
  NOT public.t_en_caducadas(public.t_ruta('V1', 'p2-nueva.jpg')), 'la foto subida hoy sale en fotos_caducadas()');
SELECT public.t_exigir('M6-1 la foto vieja de la rechazada antigua sí caduca',
  public.t_en_caducadas(public.t_ruta('V1', 'p2-vieja.jpg')), 'la foto de hace 101 días no sale');

-- Criterio M6-2: se cuenta desde la última revisión (no desde limpiado_en) y foto por foto.
-- Esperado: sale V2 (aprobada hace 95 días, foto de hace 101); no sale V3 (limpiada hace 120 días pero revisada hace 10); en V4 (aprobada hace 95 días) sale la foto repetida de hace 100 días y no la de hoy; no sale V5 (enviada sin revisar).
SELECT public.t_exigir('M6-2 aprobada hace 95 días con foto vieja: sale',
  public.t_en_caducadas(public.t_ruta('V2', 'p2.jpg')), 'no sale V2');
SELECT public.t_exigir('M6-2 limpiada hace 120 días pero revisada hace 10: no sale',
  NOT public.t_en_caducadas(public.t_ruta('V3', 'p2.jpg')), 'sale V3: se sigue contando desde limpiado_en');
SELECT public.t_exigir('M6-2 aprobada caducada: la foto de hoy no sale y la repetida vieja sí',
  NOT public.t_en_caducadas(public.t_ruta('V4', 'p2.jpg')) AND public.t_en_caducadas(public.t_ruta('V4', 'repetida.jpg')),
  'V4 no se evalúa foto por foto');
SELECT public.t_exigir('M6-2 enviada sin revisar: no sale',
  NOT public.t_en_caducadas(public.t_ruta('V5', 'p2.jpg')), 'sale una foto de una enviada sin revisar');
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_err('M6-2 el empleado no pide caducadas', 'SELECT * FROM public.fotos_caducadas()', 'sin_permiso');

-- Criterio M6-3: la vía de la marca del trigger de resultados tiene las mismas condiciones.
-- Esperado: como dueño y con la marca, vaciar la foto de hoy de V4 o la de V3 (revisada hace 10 días) da «cerrada»; la de V2 (caducada de verdad) sí se vacía (se deshace al momento).
SELECT public.t_dueno();
SELECT set_config('verdnatura.vaciar_fotos', 'si', true);
SELECT public.t_err('M6-3 marca: no vacía una foto de hoy de una aprobada caducada', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('V4')), 'cerrada');
SELECT public.t_err('M6-3 marca: no vacía una aprobada revisada hace 10 días', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('V3')), 'cerrada');
DO $$
DECLARE n bigint;
BEGIN
  BEGIN
    UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = public.t_id('V2');
    GET DIAGNOSTICS n = ROW_COUNT;
    PERFORM public.t_exigir('M6-3 marca: la caducada de verdad sí se vacía', n = 1, 'filas: ' || n);
    RAISE EXCEPTION 'deshacer' USING ERRCODE = 'P0099';
  EXCEPTION WHEN SQLSTATE 'P0099' THEN
    NULL;
  END;
END $$;
SELECT set_config('verdnatura.vaciar_fotos', '', true);

-- Criterio M6-4: el flujo de la app (borrar del bucket y vaciar_fotos) solo vacía lo caducado de verdad.
-- Esperado: el admin borra del bucket V1/p2-vieja.jpg y V2/p2.jpg; vaciar_fotos con todas las rutas vacía 1 (V2); la foto nueva de V1 sigue en el resultado y en el bucket; V3, V4 y V5 no cambian.
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_ok('M6-4 el admin borra del bucket las caducadas',
  format('DELETE FROM storage.objects WHERE bucket_id = %L AND name IN (%L, %L)', 'fotos-limpieza', public.t_ruta('V1', 'p2-vieja.jpg'), public.t_ruta('V2', 'p2.jpg')), 2);
SELECT public.t_exigir('M6-4 vaciar_fotos vacía solo la caducada de verdad',
  public.vaciar_fotos(ARRAY[public.t_ruta('V1', 'p2-vieja.jpg'), public.t_ruta('V1', 'p2-nueva.jpg'), public.t_ruta('V2', 'p2.jpg'),
                            public.t_ruta('V3', 'p2.jpg'), public.t_ruta('V4', 'p2.jpg'), public.t_ruta('V5', 'p2.jpg')]) = 1,
  'vaciar_fotos no devolvió 1');
SELECT public.t_dueno();
SELECT public.t_exigir('M6-4 la foto nueva de V1 sigue',
  (SELECT ruta_foto FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('V1') AND punto_id = public.t_id('p2')) = public.t_ruta('V1', 'p2-nueva.jpg')
  AND EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = public.t_ruta('V1', 'p2-nueva.jpg')),
  'se perdió la foto subida al corregir');
SELECT public.t_exigir('M6-4 V2 vaciada y con su dato',
  (SELECT ruta_foto IS NULL AND hecho FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('V2') AND punto_id = public.t_id('p2'))
  AND (SELECT estado FROM public.limpiezas WHERE id = public.t_id('V2')) = 'aprobada',
  'V2 no se vació o perdió hecho o estado');
SELECT public.t_exigir('M6-4 V3, V4 y V5 intactas',
  (SELECT count(*) FROM public.limpieza_resultados
     WHERE (limpieza_id, ruta_foto) IN ((public.t_id('V3'), public.t_ruta('V3', 'p2.jpg')),
                                        (public.t_id('V4'), public.t_ruta('V4', 'p2.jpg')),
                                        (public.t_id('V5'), public.t_ruta('V5', 'p2.jpg')))) = 3,
  'vaciar_fotos tocó una foto que no estaba caducada');
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_exigir('M6-4 lo vaciado y borrado ya no sale en fotos_caducadas()',
  NOT public.t_en_caducadas(public.t_ruta('V2', 'p2.jpg')) AND NOT public.t_en_caducadas(public.t_ruta('V1', 'p2-vieja.jpg')),
  'siguen saliendo rutas ya borradas y vaciadas');
SELECT public.t_dueno();

-- =============================================================================
-- FIN
-- =============================================================================
DO $$
BEGIN
  RAISE NOTICE 'TODAS LAS PRUEBAS DE M5 Y M6 PASAN. Se deshace todo con ROLLBACK.';
END $$;

ROLLBACK;
