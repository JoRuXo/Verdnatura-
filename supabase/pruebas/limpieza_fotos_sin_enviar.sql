-- =============================================================================
-- Pruebas SQL de las fotos de limpiezas que nunca se envían y de las que no son
-- de ninguna limpieza. Migración: 20261215000000_limpieza_fotos_sin_enviar.sql
-- =============================================================================
-- Se ejecutan DESPUÉS de las tres migraciones de Limpieza (las dos primeras ya
-- están en la base; la de esta prueba se aplica antes de lanzar esto). No
-- dependen de los otros archivos de pruebas: las ayudas t_* están copiadas aquí.
--
-- Cómo se ejecuta (solo con confirmación de Alberto): pegar todo el archivo en
-- el editor SQL de Supabase, o
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/pruebas/limpieza_fotos_sin_enviar.sql
-- Corre como el dueño de las tablas (postgres): prepara datos con permisos de
-- sobra y después simula cada rol con t_como() (set local role authenticated +
-- request.jwt.claims). t_dueno() vuelve al dueño sin usuario.
--
-- Todo va dentro de BEGIN ... ROLLBACK: no deja nada. Todo es inventado (uuid
-- fijos, nombres «Prueba ...», coches «Coche prueba fotos N», correos
-- @example.invalid). La primera comprobación que falle lanza «FALLA [...]» y
-- aborta; cada una que pasa deja un NOTICE «ok [...]».
--
-- La base real ya tiene datos, y puede tener fotos que caduquen: los totales se
-- comparan con recuentos tomados antes de crear los datos de prueba (apartado
-- «Recuentos de antes»), nunca con números absolutos.
--
-- Las semanas se calculan desde hoy (en hora de Ámsterdam), no son fechas fijas:
-- estas pruebas valen se lancen el día que se lancen.
--
-- Códigos que se esperan (HINT): sin_permiso, cerrada, incompleta.
-- =============================================================================

BEGIN;

DO $$
DECLARE b boolean;
BEGIN
  SELECT rolbypassrls INTO b FROM pg_roles WHERE rolname = 'postgres';
  RAISE NOTICE 'postgres rolbypassrls = %  (tiene que ser true; si no, las funciones no ven las fotos del bucket)', b;
END $$;

-- -----------------------------------------------------------------------------
-- Ayudas de prueba (copiadas de limpieza_m5_m6.sql; desaparecen con el ROLLBACK)
-- -----------------------------------------------------------------------------

/** uuid fijos de los datos de prueba (distintos de los de los otros archivos). */
CREATE FUNCTION public.t_id(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'a1' THEN '66666666-6666-4666-8666-666666666601'  -- admin activo, el jefe
    WHEN 'ab' THEN '66666666-6666-4666-8666-666666666602'  -- admin dado de baja
    WHEN 'ln' THEN '66666666-6666-4666-8666-666666666603'  -- limpieza activo
    WHEN 'eq' THEN '66666666-6666-4666-8666-666666666604'  -- equipo
    WHEN 'sp' THEN '66666666-6666-4666-8666-666666666605'  -- autenticado sin perfil
    WHEN 'c1' THEN '77777777-7777-4777-8777-777777777701'  -- coche activo
    WHEN 'c2' THEN '77777777-7777-4777-8777-777777777702'  -- coche dado de baja
    WHEN 'p1' THEN '88888888-8888-4888-8888-888888888801'  -- punto sin foto
    WHEN 'p2' THEN '88888888-8888-4888-8888-888888888802'  -- punto con foto
    -- Pendientes
    WHEN 'PB' THEN '99999999-9999-4999-8999-999999999901'  -- antigua, coche de baja, foto antigua
    WHEN 'PA' THEN '99999999-9999-4999-8999-999999999902'  -- antigua, coche activo, foto antigua
    WHEN 'PN' THEN '99999999-9999-4999-8999-999999999903'  -- antigua, foto de hace 89 días
    WHEN 'PF' THEN '99999999-9999-4999-8999-999999999904'  -- antigua, foto sin fecha de subida
    WHEN 'PS' THEN '99999999-9999-4999-8999-999999999905'  -- antigua, la foto ya no está en el bucket
    WHEN 'PR' THEN '99999999-9999-4999-8999-999999999906'  -- de esta semana, foto antigua
    WHEN 'L0' THEN '99999999-9999-4999-8999-999999999907'  -- el primer martes que aún no caduca
    WHEN 'L1' THEN '99999999-9999-4999-8999-999999999908'  -- el martes anterior a ese: ya caduca
    -- Enviada, aprobadas y rechazadas
    WHEN 'EV' THEN '99999999-9999-4999-8999-999999999911'  -- enviada antigua sin revisar
    WHEN 'AV' THEN '99999999-9999-4999-8999-999999999912'  -- aprobada hace 95 días
    WHEN 'AR' THEN '99999999-9999-4999-8999-999999999913'  -- aprobada hace 10 días, de una semana antigua
    WHEN 'RV' THEN '99999999-9999-4999-8999-999999999914'  -- rechazada hace 95 días
    WHEN 'RR' THEN '99999999-9999-4999-8999-999999999915'  -- rechazada hace 10 días, de una semana antigua
    WHEN 'AN' THEN '99999999-9999-4999-8999-999999999916'  -- aprobada hace 95 días, foto de hoy
    WHEN 'nada' THEN '99999999-9999-4999-8999-999999999999'  -- no es ninguna limpieza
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

/** Hoy en Ámsterdam, como lo calcula la migración. */
CREATE FUNCTION public.t_hoy() RETURNS date LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'Europe/Amsterdam')::date
$$;

/** El primer martes de hace 90 días o menos: la pendiente más antigua que aún no caduca. */
CREATE FUNCTION public.t_martes_limite() RETURNS date LANGUAGE sql STABLE AS $$
  SELECT d FROM (SELECT public.t_hoy() - 90 + n AS d FROM generate_series(0, 6) n) x WHERE extract(isodow FROM d) = 2
$$;

/** Todas las rutas de prueba que tienen que salir en fotos_caducadas(). */
CREATE FUNCTION public.t_esperadas() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    public.t_ruta('PB', 'p2.jpg'), public.t_ruta('PA', 'p2.jpg'), public.t_ruta('PN', 'repetida.jpg'),
    public.t_ruta('PS', 'p2.jpg'), public.t_ruta('L1', 'p2.jpg'),
    public.t_ruta('AV', 'p2.jpg'), public.t_ruta('RV', 'p2.jpg'), public.t_ruta('AN', 'repetida.jpg'),
    public.t_ruta('nada', 'vieja.jpg'), 'prueba-fotos-no-uuid/vieja.jpg', 'prueba-fotos-suelta.jpg',
    '99999999-9999-4999-8999-9999/casi-uuid.jpg']
$$;

/** Todas las rutas de prueba que NO tienen que salir. */
CREATE FUNCTION public.t_conservadas() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    public.t_ruta('PN', 'p2.jpg'), public.t_ruta('PF', 'p2.jpg'), public.t_ruta('PR', 'p2.jpg'), public.t_ruta('L0', 'p2.jpg'),
    public.t_ruta('EV', 'p2.jpg'), public.t_ruta('EV', 'repetida.jpg'),
    public.t_ruta('AR', 'p2.jpg'), public.t_ruta('RR', 'p2.jpg'), public.t_ruta('AN', 'p2.jpg'),
    public.t_ruta('nada', 'nueva.jpg'), 'prueba-fotos-no-uuid/nueva.jpg', 'prueba-fotos-no-uuid/sin-fecha.jpg',
    'prueba-fotos-no-uuid/articulo.jpg']
$$;

-- -----------------------------------------------------------------------------
-- Datos de prueba (como dueño; RLS no cuenta aquí)
-- -----------------------------------------------------------------------------
SELECT public.t_dueno();

-- Usuarios inventados, sin contraseña: nunca inician sesión, solo se simula su uid
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email, '', now(),
       '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
FROM (VALUES
  (public.t_id('a1'), 'prueba-fotos-admin@example.invalid'),
  (public.t_id('ab'), 'prueba-fotos-admin-baja@example.invalid'),
  (public.t_id('ln'), 'prueba-fotos-limpieza@example.invalid'),
  (public.t_id('eq'), 'prueba-fotos-equipo@example.invalid')
) AS v (id, email);

INSERT INTO public.perfiles (id, nombre, email, rol, activo) VALUES
  (public.t_id('a1'), 'Prueba fotos admin',         'prueba-fotos-admin@example.invalid',      'admin',    true),
  (public.t_id('ab'), 'Prueba fotos admin de baja', 'prueba-fotos-admin-baja@example.invalid', 'admin',    false),
  (public.t_id('ln'), 'Prueba fotos limpieza',      'prueba-fotos-limpieza@example.invalid',   'limpieza', true),
  (public.t_id('eq'), 'Prueba fotos equipo',        'prueba-fotos-equipo@example.invalid',     'equipo',   true);
-- 'sp' es un usuario autenticado sin fila en perfiles (no se crea nada)

-- Recuentos de antes: lo que ya hay en la base real, sin los datos de prueba.
-- Se guardan como ajustes de la transacción para leerlos con cualquier rol.
SELECT public.t_como(public.t_id('a1'));
SELECT set_config('prueba.caducadas_antes', (SELECT count(*) FROM public.fotos_caducadas())::text, true);
SELECT public.t_dueno();
SELECT set_config('prueba.con_foto_antes', (SELECT count(*) FROM public.limpieza_resultados WHERE ruta_foto IS NOT NULL)::text, true);
SELECT set_config('prueba.objetos_antes', (SELECT count(*) FROM storage.objects)::text, true);

-- Coches y puntos. Los puntos comunes de la base real se desactivan (dentro de
-- esta transacción) para que «todo completo» dependa solo de los de prueba.
UPDATE public.limpieza_puntos SET activo = false WHERE coche_id IS NULL;
INSERT INTO public.coches (id, nombre, activo) VALUES
  (public.t_id('c1'), 'Coche prueba fotos 1', true),
  (public.t_id('c2'), 'Coche prueba fotos 2', false);
INSERT INTO public.limpieza_puntos (id, coche_id, nombre, pide_foto, orden, activo) VALUES
  (public.t_id('p1'), NULL, 'Asientos (prueba fotos)', false, 1, true),
  (public.t_id('p2'), NULL, 'Cristales (prueba fotos)', true, 2, true);

-- Limpiezas con estado y fechas fijados a mano (sin triggers, como en limpieza_m5_m6.sql).
-- L0 y L1 van a un lado y otro del límite; las demás antiguas, bastante más atrás.
ALTER TABLE public.limpiezas DISABLE TRIGGER USER;
ALTER TABLE public.limpieza_resultados DISABLE TRIGGER USER;
INSERT INTO public.limpiezas (id, coche_id, semana, estado, limpiado_por, limpiado_en, revisado_por, revisado_en, comentario) VALUES
  (public.t_id('PB'), public.t_id('c2'), public.t_martes_limite() - 35, 'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('PA'), public.t_id('c1'), public.t_martes_limite() - 35, 'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('PN'), public.t_id('c2'), public.t_martes_limite() - 42, 'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('PF'), public.t_id('c1'), public.t_martes_limite() - 42, 'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('PS'), public.t_id('c2'), public.t_martes_limite() - 49, 'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('PR'), public.t_id('c2'), public.semana_de(public.t_hoy()), 'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('L0'), public.t_id('c1'), public.t_martes_limite(),      'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('L1'), public.t_id('c1'), public.t_martes_limite() - 7,  'pendiente', NULL, NULL, NULL, NULL, ''),
  (public.t_id('EV'), public.t_id('c1'), public.t_martes_limite() - 49, 'enviada',   public.t_id('ln'), now() - interval '130 days', NULL, NULL, ''),
  (public.t_id('AV'), public.t_id('c1'), public.t_martes_limite() - 56, 'aprobada',  public.t_id('ln'), now() - interval '130 days', public.t_id('a1'), now() - interval '95 days', ''),
  (public.t_id('AR'), public.t_id('c2'), public.t_martes_limite() - 56, 'aprobada',  public.t_id('ln'), now() - interval '130 days', public.t_id('a1'), now() - interval '10 days', ''),
  (public.t_id('RV'), public.t_id('c1'), public.t_martes_limite() - 63, 'rechazada', public.t_id('ln'), now() - interval '130 days', public.t_id('a1'), now() - interval '95 days', 'Prueba: repetir'),
  (public.t_id('RR'), public.t_id('c2'), public.t_martes_limite() - 63, 'rechazada', public.t_id('ln'), now() - interval '130 days', public.t_id('a1'), now() - interval '10 days', 'Prueba: repetir'),
  (public.t_id('AN'), public.t_id('c1'), public.t_martes_limite() - 70, 'aprobada',  public.t_id('ln'), now() - interval '130 days', public.t_id('a1'), now() - interval '95 days', '');
-- Un resultado con foto en cada una (14), y en PA y PB también el punto sin foto
INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto)
SELECT public.t_id(k), public.t_id('p2'), true, public.t_ruta(k, 'p2.jpg')
FROM unnest(ARRAY['PB', 'PA', 'PN', 'PF', 'PS', 'PR', 'L0', 'L1', 'EV', 'AV', 'AR', 'RV', 'RR', 'AN']) k;
INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto) VALUES
  (public.t_id('PA'), public.t_id('p1'), true, NULL),
  (public.t_id('PB'), public.t_id('p1'), false, NULL);
ALTER TABLE public.limpiezas ENABLE TRIGGER USER;
ALTER TABLE public.limpieza_resultados ENABLE TRIGGER USER;

-- Fotos en el bucket con su fecha de subida (created_at). PS no tiene objeto a
-- propósito. Borrar por SQL exige storage.allow_delete_query: se activa para que
-- decida la política.
SELECT set_config('storage.allow_delete_query', 'true', true);
INSERT INTO storage.objects (bucket_id, name, created_at)
SELECT 'fotos-limpieza', public.t_ruta(k, 'p2.jpg'), now() - interval '125 days'
FROM unnest(ARRAY['PB', 'PA', 'PR', 'L0', 'L1', 'EV', 'AV', 'AR', 'RV', 'RR']) k;
INSERT INTO storage.objects (bucket_id, name, created_at) VALUES
  ('fotos-limpieza', public.t_ruta('PN', 'p2.jpg'),        now() - interval '89 days'),
  ('fotos-limpieza', public.t_ruta('PN', 'repetida.jpg'),  now() - interval '91 days'),  -- repetida: ya no la apunta ningún resultado
  ('fotos-limpieza', public.t_ruta('PF', 'p2.jpg'),        NULL),
  ('fotos-limpieza', public.t_ruta('EV', 'repetida.jpg'),  now() - interval '125 days'),
  ('fotos-limpieza', public.t_ruta('AN', 'p2.jpg'),        now()),
  ('fotos-limpieza', public.t_ruta('AN', 'repetida.jpg'),  now() - interval '125 days'),
  -- Carpetas que no son de ninguna limpieza
  ('fotos-limpieza', public.t_ruta('nada', 'vieja.jpg'),   now() - interval '91 days'),
  ('fotos-limpieza', public.t_ruta('nada', 'nueva.jpg'),   now() - interval '89 days'),
  ('fotos-limpieza', 'prueba-fotos-no-uuid/vieja.jpg',     now() - interval '91 days'),
  ('fotos-limpieza', 'prueba-fotos-no-uuid/nueva.jpg',     now() - interval '89 days'),
  ('fotos-limpieza', 'prueba-fotos-no-uuid/sin-fecha.jpg', NULL),
  ('fotos-limpieza', 'prueba-fotos-suelta.jpg',            now() - interval '91 days'),  -- sin carpeta
  ('fotos-limpieza', '99999999-9999-4999-8999-9999/casi-uuid.jpg', now() - interval '91 days'),
  -- De otro bucket: nunca sale
  ('fotos-articulos', 'prueba-fotos-no-uuid/articulo.jpg', now() - interval '125 days');

SELECT public.t_exigir('PREP fechas de las semanas',
  public.t_martes_limite() >= public.t_hoy() - 90 AND public.t_martes_limite() - 7 < public.t_hoy() - 90
  AND extract(isodow FROM public.t_martes_limite()) = 2,
  'el martes límite está mal calculado: ' || public.t_martes_limite());
SELECT public.t_exigir('PREP las fotos conservan su fecha de subida',
  (SELECT created_at FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = public.t_ruta('PB', 'p2.jpg')) = now() - interval '125 days'
  AND (SELECT created_at FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = public.t_ruta('PN', 'p2.jpg')) = now() - interval '89 days'
  AND (SELECT created_at IS NULL FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = public.t_ruta('PF', 'p2.jpg')),
  'Storage ha cambiado created_at al insertar: estas pruebas no valdrían');

-- =============================================================================
-- ESTRUCTURA (como dueño)
-- =============================================================================

-- Criterio E1: la regla está en un solo sitio, que nadie de la app puede ejecutar.
-- Esperado: foto_limpieza_caduca() no es SECURITY DEFINER y ni anon ni authenticated la ejecutan; las tres piezas la llaman y ninguna repite los 90 días.
SELECT public.t_exigir('E1 foto_limpieza_caduca no es SECURITY DEFINER',
  NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.foto_limpieza_caduca(uuid, text)'::regprocedure), 'es SECURITY DEFINER');
SELECT public.t_exigir('E1 foto_limpieza_caduca cerrada a la app',
  NOT has_function_privilege('anon', 'public.foto_limpieza_caduca(uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.foto_limpieza_caduca(uuid, text)', 'EXECUTE'),
  'anon o authenticated pueden ejecutarla');
SELECT public.t_exigir('E1 las tres piezas usan la regla común y no la repiten',
  (SELECT count(*) = 3 AND bool_and(prosrc LIKE '%foto_limpieza_caduca(%' AND prosrc NOT LIKE '%90%')
   FROM pg_proc WHERE oid IN ('public.fotos_caducadas()'::regprocedure, 'public.vaciar_fotos(text[])'::regprocedure,
                               'public.limpieza_resultados_reglas()'::regprocedure)),
  'alguna de las tres piezas no usa foto_limpieza_caduca() o tiene condiciones propias');

-- El día exacto del límite (90 y no 89 u 91) solo lo notan los casos F4 algunos días de la semana, porque las semanas van de martes en martes: se mira también en el texto.
SELECT public.t_exigir('E1 pendiente: 90 días desde su martes, en hora de Ámsterdam',
  (SELECT prosrc LIKE '%l.semana < (now() AT TIME ZONE ''Europe/Amsterdam'')::date - 90%' FROM pg_proc WHERE oid = 'public.foto_limpieza_caduca(uuid, text)'::regprocedure),
  'foto_limpieza_caduca() no cuenta 90 días desde el martes en hora de Ámsterdam');

-- Criterio E2: las firmas y los permisos de lo que llama la app no cambian.
-- Esperado: fotos_caducadas() devuelve SETOF text y vaciar_fotos(text[]) integer; las dos SECURITY DEFINER con search_path fijo, con EXECUTE para authenticated y sin él para PUBLIC ni anon.
SELECT public.t_exigir('E2 lo que devuelven no cambia',
  pg_get_function_result('public.fotos_caducadas()'::regprocedure) = 'SETOF text'
  AND pg_get_function_result('public.vaciar_fotos(text[])'::regprocedure) = 'integer',
  'ha cambiado lo que devuelve alguna función');
SELECT public.t_exigir('E2 las dos son SECURITY DEFINER con search_path = public',
  (SELECT count(*) = 2 AND bool_and(prosecdef AND 'search_path=public' = ANY (proconfig)) FROM pg_proc
   WHERE oid IN ('public.fotos_caducadas()'::regprocedure, 'public.vaciar_fotos(text[])'::regprocedure)),
  'alguna no es SECURITY DEFINER o no fija search_path');
SELECT public.t_exigir('E2 anon no, authenticated sí',
  NOT has_function_privilege('anon', 'public.fotos_caducadas()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.vaciar_fotos(text[])', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.fotos_caducadas()', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.vaciar_fotos(text[])', 'EXECUTE'),
  'permisos de EXECUTE distintos de los esperados');
SELECT public.t_exigir('E2 sin EXECUTE para PUBLIC',
  NOT EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid IN ('public.fotos_caducadas()'::regprocedure, 'public.vaciar_fotos(text[])'::regprocedure, 'public.foto_limpieza_caduca(uuid, text)'::regprocedure)
                AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'),
  'PUBLIC puede ejecutar alguna');

-- =============================================================================
-- Quién puede
-- =============================================================================
-- Criterio F1: solo un admin activo pide las caducadas y las vacía.
-- Esperado: anon recibe 42501; limpieza, equipo, admin de baja y usuario sin perfil reciben «sin_permiso» en las dos; nadie de la app ejecuta la función interna (42501), tampoco el admin.
SELECT public.t_como(NULL, 'anon');
SELECT public.t_error_con('F1 anon no pide caducadas', 'SELECT * FROM public.fotos_caducadas()', ARRAY['42501']);
SELECT public.t_error_con('F1 anon no vacía', format('SELECT public.vaciar_fotos(%L::text[])', public.t_esperadas()), ARRAY['42501']);
SELECT public.t_error_con('F1 anon no ejecuta la interna', format('SELECT public.foto_limpieza_caduca(%L::uuid, %L)', public.t_id('PB'), 'x'), ARRAY['42501']);
DO $$
DECLARE quien text;
BEGIN
  FOREACH quien IN ARRAY ARRAY['ln', 'eq', 'ab', 'sp'] LOOP
    PERFORM public.t_como(public.t_id(quien));
    PERFORM public.t_err('F1 ' || quien || ' no pide caducadas', 'SELECT * FROM public.fotos_caducadas()', 'sin_permiso');
    PERFORM public.t_err('F1 ' || quien || ' no vacía', format('SELECT public.vaciar_fotos(%L::text[])', public.t_esperadas()), 'sin_permiso');
    PERFORM public.t_error_con('F1 ' || quien || ' no ejecuta la interna', format('SELECT public.foto_limpieza_caduca(%L::uuid, %L)', public.t_id('PB'), 'x'), ARRAY['42501']);
  END LOOP;
END $$;
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_error_con('F1 el admin tampoco ejecuta la interna', format('SELECT public.foto_limpieza_caduca(%L::uuid, %L)', public.t_id('PB'), 'x'), ARRAY['42501']);
SELECT public.t_dueno();
SELECT public.t_exigir('F1 nadie ha vaciado nada',
  (SELECT count(*) FROM public.limpieza_resultados WHERE ruta_foto IS NOT NULL) = current_setting('prueba.con_foto_antes')::bigint + 14,
  'alguien que no es admin consiguió vaciar fotos');

-- =============================================================================
-- Pendientes que nunca se envían (como admin)
-- =============================================================================
-- Criterio F2: una pendiente caduca cuando su martes fue hace más de 90 días y la foto se subió hace más de 90 días, esté el coche activo o no.
-- Esperado: salen PB (coche de baja) y PA (coche activo).
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_exigir('F2 pendiente antigua de un coche de baja, foto antigua: sale',
  public.t_en_caducadas(public.t_ruta('PB', 'p2.jpg')), 'no sale PB');
SELECT public.t_exigir('F2 pendiente antigua de un coche activo, foto antigua: sale',
  public.t_en_caducadas(public.t_ruta('PA', 'p2.jpg')), 'no sale PA');

-- Criterio F3: nunca se borra una foto de menos de 90 días, ni una sin fecha; se mira foto por foto.
-- Esperado: en PN no sale la de hace 89 días y sí la repetida de hace 91; no sale la de PF (sin fecha).
SELECT public.t_exigir('F3 pendiente antigua con foto de hace 89 días: no sale',
  NOT public.t_en_caducadas(public.t_ruta('PN', 'p2.jpg')), 'sale una foto de menos de 90 días');
SELECT public.t_exigir('F3 en la misma limpieza, la repetida de hace 91 días sí sale',
  public.t_en_caducadas(public.t_ruta('PN', 'repetida.jpg')), 'no sale la foto repetida antigua');
SELECT public.t_exigir('F3 foto sin fecha de subida: no sale',
  NOT public.t_en_caducadas(public.t_ruta('PF', 'p2.jpg')), 'sale una foto sin fecha');

-- Criterio F4: una pendiente reciente conserva sus fotos, aunque la foto sea antigua; el límite son 90 días desde su martes.
-- Esperado: no salen PR (esta semana) ni L0 (el martes más antiguo que aún no pasa de 90 días); sí L1 (una semana antes).
SELECT public.t_exigir('F4 pendiente de esta semana: no sale',
  NOT public.t_en_caducadas(public.t_ruta('PR', 'p2.jpg')), 'sale una foto de una pendiente de esta semana');
SELECT public.t_exigir('F4 límite: martes de hace 90 días o menos, no sale; el anterior, sí',
  NOT public.t_en_caducadas(public.t_ruta('L0', 'p2.jpg')) AND public.t_en_caducadas(public.t_ruta('L1', 'p2.jpg')),
  'el límite de 90 días desde el martes no está donde debe (L0 = ' || public.t_martes_limite() || ')');

-- Criterio F5: «hoy» es en hora de Ámsterdam, no en la de la sesión.
-- Esperado: con la sesión en otras dos zonas horarias (UTC+14 y UTC-11) el límite no se mueve.
SELECT set_config('TimeZone', 'Pacific/Kiritimati', true);
SELECT public.t_exigir('F5 sesión en UTC+14: mismo límite',
  NOT public.t_en_caducadas(public.t_ruta('L0', 'p2.jpg')) AND public.t_en_caducadas(public.t_ruta('L1', 'p2.jpg')), 'el límite depende de la zona horaria de la sesión');
SELECT set_config('TimeZone', 'Pacific/Pago_Pago', true);
SELECT public.t_exigir('F5 sesión en UTC-11: mismo límite',
  NOT public.t_en_caducadas(public.t_ruta('L0', 'p2.jpg')) AND public.t_en_caducadas(public.t_ruta('L1', 'p2.jpg')), 'el límite depende de la zona horaria de la sesión');
SELECT set_config('TimeZone', 'UTC', true);

-- Criterio F6: si la foto de una pendiente antigua ya no está en el bucket, su ruta sale para acabar de vaciarla.
-- Esperado: sale PS.
SELECT public.t_exigir('F6 pendiente antigua sin objeto en el bucket: sale',
  public.t_en_caducadas(public.t_ruta('PS', 'p2.jpg')), 'no sale la ruta de una foto ya borrada');

-- =============================================================================
-- Enviadas, aprobadas y rechazadas: como antes (como admin)
-- =============================================================================
-- Criterio F7: una enviada sin revisar conserva siempre sus fotos.
-- Esperado: no salen ni la foto de EV ni la repetida, aunque su martes, su envío y las fotos pasen de 90 días.
SELECT public.t_exigir('F7 enviada antigua: no sale ninguna foto suya',
  NOT public.t_en_caducadas(public.t_ruta('EV', 'p2.jpg')) AND NOT public.t_en_caducadas(public.t_ruta('EV', 'repetida.jpg')),
  'sale una foto de una enviada sin revisar');

-- Criterio F8: aprobadas y rechazadas siguen contando desde su última revisión, no desde su martes.
-- Esperado: salen AV y RV (revisadas hace 95 días); no AR ni RR (hace 10, aunque su martes sea antiguo); en AN sale la repetida antigua y no la de hoy.
SELECT public.t_exigir('F8 aprobada y rechazada hace 95 días: salen',
  public.t_en_caducadas(public.t_ruta('AV', 'p2.jpg')) AND public.t_en_caducadas(public.t_ruta('RV', 'p2.jpg')), 'no sale AV o RV');
SELECT public.t_exigir('F8 aprobada y rechazada hace 10 días de una semana antigua: no salen',
  NOT public.t_en_caducadas(public.t_ruta('AR', 'p2.jpg')) AND NOT public.t_en_caducadas(public.t_ruta('RR', 'p2.jpg')),
  'sale AR o RR: se cuenta desde el martes y no desde la revisión');
SELECT public.t_exigir('F8 aprobada caducada: la foto de hoy no sale y la repetida antigua sí',
  NOT public.t_en_caducadas(public.t_ruta('AN', 'p2.jpg')) AND public.t_en_caducadas(public.t_ruta('AN', 'repetida.jpg')),
  'AN no se evalúa foto por foto');

-- =============================================================================
-- Objetos que no son de ninguna limpieza (como admin)
-- =============================================================================
-- Criterio F9: un objeto cuya carpeta no es el id de ninguna limpieza caduca a los 90 días de subirse, también si la carpeta no es un uuid.
-- Esperado: salen los de hace 91 días (uuid sin limpieza, carpeta que no es uuid, uuid a medias y sin carpeta); no los de hace 89 ni el que no tiene fecha; nada de otro bucket. Ninguna consulta falla al convertir.
SELECT public.t_exigir('F9 carpeta uuid sin limpieza: sale la antigua y no la nueva',
  public.t_en_caducadas(public.t_ruta('nada', 'vieja.jpg')) AND NOT public.t_en_caducadas(public.t_ruta('nada', 'nueva.jpg')),
  'la carpeta sin limpieza no caduca por la fecha de subida');
SELECT public.t_exigir('F9 carpeta que no es un uuid: sale la antigua y no la nueva ni la que no tiene fecha',
  public.t_en_caducadas('prueba-fotos-no-uuid/vieja.jpg') AND NOT public.t_en_caducadas('prueba-fotos-no-uuid/nueva.jpg')
  AND NOT public.t_en_caducadas('prueba-fotos-no-uuid/sin-fecha.jpg'),
  'la carpeta que no es un uuid no caduca por la fecha de subida');
SELECT public.t_exigir('F9 uuid a medias y archivo sin carpeta: salen',
  public.t_en_caducadas('99999999-9999-4999-8999-9999/casi-uuid.jpg') AND public.t_en_caducadas('prueba-fotos-suelta.jpg'),
  'no sale un objeto antiguo con un nombre raro');
SELECT public.t_exigir('F9 otro bucket: no sale',
  NOT public.t_en_caducadas('prueba-fotos-no-uuid/articulo.jpg'), 'sale un objeto de fotos-articulos');

-- Criterio F10: la lista completa es la esperada, ni una más ni una menos, y sin repetidas.
-- Esperado: lo que ya salía antes más las de t_esperadas(); ninguna de t_conservadas().
SELECT public.t_exigir('F10 lo de antes más las esperadas',
  (SELECT count(*) FROM public.fotos_caducadas()) = current_setting('prueba.caducadas_antes')::bigint + cardinality(public.t_esperadas())
  AND (SELECT count(*) FROM public.fotos_caducadas() f WHERE f = ANY (public.t_esperadas())) = cardinality(public.t_esperadas()),
  'antes ' || current_setting('prueba.caducadas_antes') || ', ahora ' || (SELECT count(*) FROM public.fotos_caducadas()) || ', esperadas ' || cardinality(public.t_esperadas()));
SELECT public.t_ver('F10 ninguna de las que se conservan', 'SELECT 1 FROM public.fotos_caducadas() f WHERE f = ANY (public.t_conservadas())', 0);

-- =============================================================================
-- La marca del trigger de resultados
-- =============================================================================
-- Criterio F11: la vía de la marca tiene las mismas condiciones que las otras dos piezas.
-- Esperado: como dueño y con la marca, vaciar EV (enviada), AR (revisada hace 10 días) o AN (foto de hoy) da «cerrada», igual que cambiar «hecho» en AV; AV y PB sí se vacían (se deshace al momento). Sin la marca, AV da «cerrada».
SELECT public.t_dueno();
SELECT public.t_err('F11 sin marca: una aprobada caducada no se toca', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('AV')), 'cerrada');
SELECT set_config('verdnatura.vaciar_fotos', 'si', true);
SELECT public.t_err('F11 marca: no vacía una enviada antigua', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('EV')), 'cerrada');
SELECT public.t_err('F11 marca: no vacía una aprobada hace 10 días', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('AR')), 'cerrada');
SELECT public.t_err('F11 marca: no vacía una foto de hoy', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('AN')), 'cerrada');
SELECT public.t_err('F11 marca: no cambia «hecho»', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL, hecho = false WHERE limpieza_id = %L', public.t_id('AV')), 'cerrada');
DO $$
DECLARE n bigint;
BEGIN
  BEGIN
    UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id IN (public.t_id('AV'), public.t_id('PB')) AND punto_id = public.t_id('p2');
    GET DIAGNOSTICS n = ROW_COUNT;
    PERFORM public.t_exigir('F11 marca: una aprobada y una pendiente caducadas sí se vacían', n = 2, 'filas: ' || n);
    RAISE EXCEPTION 'deshacer' USING ERRCODE = 'P0099';
  EXCEPTION WHEN SQLSTATE 'P0099' THEN
    NULL;
  END;
END $$;
SELECT set_config('verdnatura.vaciar_fotos', '', true);

-- =============================================================================
-- El flujo de la app: borrar del bucket y vaciar (como admin)
-- =============================================================================
-- Criterio F12: vaciar_fotos() solo vacía lo caducado.
-- Esperado: con las rutas que se conservan devuelve 0. El admin borra del bucket 11 objetos (las 12 esperadas menos PS, que ya no estaba) y vaciar_fotos() con todas las rutas devuelve 6: PB, PA, PS, L1, AV y RV (las repetidas y las de ninguna limpieza no tienen resultado).
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_exigir('F12 con lo que se conserva no vacía nada',
  public.vaciar_fotos(public.t_conservadas()) = 0, 'vaciar_fotos vació una foto que no estaba caducada');
SELECT public.t_exigir('F12 sin rutas devuelve 0',
  public.vaciar_fotos(ARRAY[]::text[]) = 0 AND public.vaciar_fotos(NULL) = 0, 'vaciar_fotos sin rutas no devuelve 0');
SELECT public.t_ok('F12 el admin borra del bucket las caducadas',
  format('DELETE FROM storage.objects WHERE bucket_id = %L AND name = ANY (%L::text[])', 'fotos-limpieza', public.t_esperadas()), 11);
SELECT public.t_exigir('F12 vacía las seis caducadas con resultado',
  public.vaciar_fotos(public.t_esperadas() || public.t_conservadas()) = 6, 'vaciar_fotos no devolvió 6');
SELECT public.t_dueno();
SELECT public.t_exigir('F12 las pendientes vaciadas conservan hecho y estado',
  (SELECT count(*) FROM public.limpieza_resultados r JOIN public.limpiezas l ON l.id = r.limpieza_id
   WHERE l.id IN (public.t_id('PB'), public.t_id('PA'), public.t_id('PS'), public.t_id('L1')) AND r.punto_id = public.t_id('p2')
     AND r.ruta_foto IS NULL AND r.hecho AND l.estado = 'pendiente' AND l.limpiado_por IS NULL) = 4
  AND (SELECT NOT hecho FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('PB') AND punto_id = public.t_id('p1')),
  'una pendiente no se vació, o perdió hecho o estado');
SELECT public.t_exigir('F12 la aprobada y la rechazada vaciadas conservan hecho y estado',
  (SELECT count(*) FROM public.limpieza_resultados r JOIN public.limpiezas l ON l.id = r.limpieza_id
   WHERE (l.id, l.estado) IN ((public.t_id('AV'), 'aprobada'), (public.t_id('RV'), 'rechazada')) AND r.ruta_foto IS NULL AND r.hecho) = 2,
  'AV o RV no se vaciaron, o perdieron hecho o estado');
SELECT public.t_exigir('F12 lo demás sigue igual, también lo real',
  (SELECT count(*) FROM public.limpieza_resultados WHERE ruta_foto IS NOT NULL) = current_setting('prueba.con_foto_antes')::bigint + 14 - 6
  AND (SELECT count(*) FROM storage.objects) = current_setting('prueba.objetos_antes')::bigint + cardinality(public.t_conservadas()),
  'se vació o se borró algo que no tocaba');
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_exigir('F12 ya no sale ninguna de prueba',
  (SELECT count(*) FROM public.fotos_caducadas()) = current_setting('prueba.caducadas_antes')::bigint,
  'siguen saliendo rutas ya borradas y vaciadas');

-- =============================================================================
-- La pendiente se retoma
-- =============================================================================
-- Criterio F13: si alguien retoma la pendiente, tiene que repetir la foto, y la nueva no caduca.
-- Esperado: enviar PA da «incompleta»; el empleado sube otra foto, la pone y envía; PA queda enviada y su foto nueva no caduca.
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_err('F13 enviar sin la foto', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', public.t_id('PA')), 'incompleta');
SELECT public.t_ok('F13 el empleado repite la foto', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_ruta('PA', 'p2-otra.jpg')));
SELECT public.t_ok('F13 la pone en el resultado', format('UPDATE public.limpieza_resultados SET ruta_foto = %L WHERE limpieza_id = %L AND punto_id = %L', public.t_ruta('PA', 'p2-otra.jpg'), public.t_id('PA'), public.t_id('p2')));
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_exigir('F13 la foto nueva de la pendiente antigua no caduca',
  NOT public.t_en_caducadas(public.t_ruta('PA', 'p2-otra.jpg')) AND public.vaciar_fotos(ARRAY[public.t_ruta('PA', 'p2-otra.jpg')]) = 0,
  'la foto subida hoy a una pendiente antigua caduca');
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_ok('F13 el empleado la envía', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', public.t_id('PA')));
SELECT public.t_dueno();
SELECT public.t_exigir('F13 PA enviada con su foto nueva',
  (SELECT l.estado = 'enviada' AND l.limpiado_por = public.t_id('ln') AND r.hecho AND r.ruta_foto = public.t_ruta('PA', 'p2-otra.jpg')
   FROM public.limpiezas l JOIN public.limpieza_resultados r ON r.limpieza_id = l.id AND r.punto_id = public.t_id('p2')
   WHERE l.id = public.t_id('PA')),
  'PA no quedó enviada con su foto nueva');

-- =============================================================================
-- FIN
-- =============================================================================
DO $$
BEGIN
  RAISE NOTICE 'TODAS LAS PRUEBAS DE FOTOS SIN ENVIAR PASAN. Se deshace todo con ROLLBACK.';
END $$;

ROLLBACK;
