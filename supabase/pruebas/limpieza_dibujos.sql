-- =============================================================================
-- Pruebas SQL de los dibujos, las zonas y los nombres en inglés de Limpieza.
-- Migración: 20261217000000_limpieza_dibujos_e_idioma.sql
-- =============================================================================
-- Se ejecutan DESPUÉS de esa migración. No dependen de los otros archivos de
-- pruebas: las ayudas t_* están copiadas aquí.
--
-- Cómo se ejecuta (solo con confirmación de Alberto): pegar todo el archivo en
-- el editor SQL de Supabase, o
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/pruebas/limpieza_dibujos.sql
-- Corre como el dueño de las tablas (postgres): prepara datos con permisos de
-- sobra y después simula cada rol con t_como() (set local role authenticated +
-- request.jwt.claims). t_dueno() vuelve al dueño sin usuario.
--
-- Todo va dentro de BEGIN ... ROLLBACK: no deja nada. Todo es inventado (uuid
-- fijos, nombres «Prueba ...», coches «Coche prueba dibujos N», correos
-- @example.invalid). La primera comprobación que falle lanza «FALLA [...]» y
-- aborta; cada una que pasa deja un NOTICE «ok [...]».
--
-- La base real ya tiene datos: ningún cambio va sin el id de un dato de prueba, y
-- al final (D9) se comprueba que los coches y puntos reales siguen igual.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Ayudas de prueba (copiadas de limpieza_borrado_fotos.sql; desaparecen con el ROLLBACK)
-- -----------------------------------------------------------------------------

/** uuid fijos de los datos de prueba. */
CREATE FUNCTION public.t_id(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'a1' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01'  -- admin activo, el jefe
    WHEN 'ab' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02'  -- admin dado de baja
    WHEN 'ln' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa03'  -- limpieza activo, el empleado
    WHEN 'eq' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa04'  -- equipo
    WHEN 'c1' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01'  -- coche creado sin los campos nuevos
    WHEN 'c2' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02'  -- coche que crea el jefe con ellos
    WHEN 'p1' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc01'  -- punto creado sin los campos nuevos
    WHEN 'p2' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc02'  -- punto que crea el jefe con ellos
  END::uuid
$$;

/** Ejecuta una sentencia con el rol actual y devuelve 'OK:<filas>' o 'ERR:<sqlstate>:<mensaje>'. */
CREATE FUNCTION public.t_intentar(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN 'OK:' || n;
EXCEPTION WHEN others THEN
  RETURN 'ERR:' || SQLSTATE || ':' || SQLERRM;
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

/** La sentencia tiene que fallar con ese sqlstate y, si se indica, por esa restricción. */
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

/** Las listas del contrato (src/limpieza/ilustraciones/catalogo.ts). */
CREATE FUNCTION public.t_ilustraciones() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['tractor-verde', 'tractor-naranja', 'tractor-negro', 'transpaleta', 'carretilla']
$$;
CREATE FUNCTION public.t_zonas() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['fuera', 'mandos', 'ruedas', 'basura', 'asiento', 'plataforma', 'respaldo',
               'enganche', 'luces', 'horquillas', 'rejilla', 'tapa', 'techo']
$$;

/** Los valores que admite un CHECK de lista, ordenados. */
CREATE FUNCTION public.t_valores(p_tabla regclass, p_restriccion text) RETURNS text[] LANGUAGE sql STABLE AS $$
  SELECT array_agg(m[1] ORDER BY m[1])
  FROM pg_constraint c, LATERAL regexp_matches(pg_get_constraintdef(c.oid), '''([^'']*)''', 'g') m
  WHERE c.conrelid = p_tabla AND c.conname = p_restriccion AND c.contype = 'c' AND c.convalidated
$$;

/** Huella de los coches y puntos que no son de prueba. */
CREATE FUNCTION public.t_huella() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT md5(concat_ws('|',
    (SELECT count(*) || md5(coalesce(string_agg(c::text, ',' ORDER BY c.id), ''))
     FROM public.coches c WHERE c.id NOT IN (public.t_id('c1'), public.t_id('c2'))),
    (SELECT count(*) || md5(coalesce(string_agg(p::text, ',' ORDER BY p.id), ''))
     FROM public.limpieza_puntos p WHERE p.id NOT IN (public.t_id('p1'), public.t_id('p2')))))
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
  (public.t_id('a1'), 'prueba-dibujos-admin@example.invalid'),
  (public.t_id('ab'), 'prueba-dibujos-admin-baja@example.invalid'),
  (public.t_id('ln'), 'prueba-dibujos-limpieza@example.invalid'),
  (public.t_id('eq'), 'prueba-dibujos-equipo@example.invalid')
) AS v (id, email);

INSERT INTO public.perfiles (id, nombre, email, rol, activo) VALUES
  (public.t_id('a1'), 'Prueba dibujos admin',         'prueba-dibujos-admin@example.invalid',      'admin',    true),
  (public.t_id('ab'), 'Prueba dibujos admin de baja', 'prueba-dibujos-admin-baja@example.invalid', 'admin',    false),
  (public.t_id('ln'), 'Prueba dibujos limpieza',      'prueba-dibujos-limpieza@example.invalid',   'limpieza', true),
  (public.t_id('eq'), 'Prueba dibujos equipo',        'prueba-dibujos-equipo@example.invalid',     'equipo',   true);

-- =============================================================================
-- ESTRUCTURA (como dueño)
-- =============================================================================

-- Criterio D1: las cuatro columnas son las del contrato.
-- Esperado: nombre_en, text NOT NULL DEFAULT '' en las dos tablas; ilustracion y zona, text que admite NULL y sin valor por defecto.
SELECT public.t_exigir('D1 columnas, tipos y valores por defecto',
  (SELECT array_agg(concat_ws(' ', table_name, column_name, data_type, is_nullable, coalesce(column_default, '-')) ORDER BY table_name, column_name)
   FROM information_schema.columns
   WHERE table_schema = 'public'
     AND (table_name, column_name) IN (('coches', 'nombre_en'), ('coches', 'ilustracion'), ('limpieza_puntos', 'nombre_en'), ('limpieza_puntos', 'zona')))
  = ARRAY['coches ilustracion text YES -', 'coches nombre_en text NO ''''::text',
          'limpieza_puntos nombre_en text NO ''''::text', 'limpieza_puntos zona text YES -'],
  'falta una columna o no tiene la forma del contrato');

-- Esperado: los CHECK admiten justo los 5 dibujos y las 13 zonas, ni uno más.
SELECT public.t_exigir('D1 lista de dibujos',
  public.t_valores('public.coches', 'coches_ilustracion_check') = (SELECT array_agg(v ORDER BY v) FROM unnest(public.t_ilustraciones()) v),
  'el CHECK de coches.ilustracion no coincide con el catálogo');
SELECT public.t_exigir('D1 lista de zonas',
  public.t_valores('public.limpieza_puntos', 'limpieza_puntos_zona_check') = (SELECT array_agg(v ORDER BY v) FROM unnest(public.t_zonas()) v),
  'el CHECK de limpieza_puntos.zona no coincide con el catálogo');

-- Criterio D2: las columnas nuevas heredan los permisos de la tabla.
-- Esperado: authenticated lee, inserta y cambia las cuatro (la RLS decide quién); anon, nada.
SELECT public.t_exigir('D2 permisos de las columnas nuevas',
  (SELECT bool_and(has_column_privilege('authenticated', t, c, 'SELECT') AND has_column_privilege('authenticated', t, c, 'INSERT')
                   AND has_column_privilege('authenticated', t, c, 'UPDATE')
                   AND NOT has_column_privilege('anon', t, c, 'SELECT') AND NOT has_column_privilege('anon', t, c, 'INSERT')
                   AND NOT has_column_privilege('anon', t, c, 'UPDATE'))
   FROM (VALUES ('public.coches', 'nombre_en'), ('public.coches', 'ilustracion'),
                ('public.limpieza_puntos', 'nombre_en'), ('public.limpieza_puntos', 'zona')) v (t, c)),
  'authenticated no llega a una columna nueva, o anon sí');

-- =============================================================================
-- LA APP PUBLICADA, QUE NO CONOCE LAS COLUMNAS
-- =============================================================================
-- Criterio D3: entre la migración y el despliegue se puede dar de alta como hasta ahora.
-- Esperado: el alta sin los campos nuevos funciona y quedan '' y NULL.
SELECT public.t_como(public.t_id('a1'));
SELECT public.t_ok('D3 alta de coche sin los campos nuevos',
  format('INSERT INTO public.coches (id, nombre, alias, notas, orden) VALUES (%L, %L, %L, %L, 900)', public.t_id('c1'), 'Coche prueba dibujos 1', '', ''));
SELECT public.t_ok('D3 alta de punto sin los campos nuevos',
  format('INSERT INTO public.limpieza_puntos (id, coche_id, nombre, pide_foto, orden) VALUES (%L, %L, %L, false, 900)', public.t_id('p1'), public.t_id('c1'), 'Punto prueba dibujos 1'));
SELECT public.t_ver('D3 el coche queda sin traducir y sin dibujo',
  format('SELECT 1 FROM public.coches WHERE id = %L AND nombre_en = %L AND ilustracion IS NULL', public.t_id('c1'), ''), 1);
SELECT public.t_ver('D3 el punto queda sin traducir y sin zona',
  format('SELECT 1 FROM public.limpieza_puntos WHERE id = %L AND nombre_en = %L AND zona IS NULL', public.t_id('p1'), ''), 1);

-- =============================================================================
-- EL JEFE GUARDA LOS CAMPOS NUEVOS
-- =============================================================================
-- Criterio D4: el admin guarda el nombre en inglés, cada dibujo y cada zona, y los puede quitar.
-- Esperado: una fila cambiada en cada caso.
DO $$
DECLARE v text;
BEGIN
  FOREACH v IN ARRAY public.t_ilustraciones() LOOP
    PERFORM public.t_ok('D4 dibujo ' || v, format('UPDATE public.coches SET ilustracion = %L WHERE id = %L', v, public.t_id('c1')));
  END LOOP;
  FOREACH v IN ARRAY public.t_zonas() LOOP
    PERFORM public.t_ok('D4 zona ' || v, format('UPDATE public.limpieza_puntos SET zona = %L WHERE id = %L', v, public.t_id('p1')));
  END LOOP;
END $$;
SELECT public.t_ok('D4 quitar el dibujo', format('UPDATE public.coches SET ilustracion = NULL WHERE id = %L', public.t_id('c1')));
SELECT public.t_ok('D4 quitar la zona', format('UPDATE public.limpieza_puntos SET zona = NULL WHERE id = %L', public.t_id('p1')));
SELECT public.t_ok('D4 alta de coche con los campos nuevos',
  format('INSERT INTO public.coches (id, nombre, nombre_en, ilustracion, orden) VALUES (%L, %L, %L, %L, 901)',
         public.t_id('c2'), 'Coche prueba dibujos 2', 'Test car 2', 'carretilla'));
SELECT public.t_ok('D4 alta de punto con los campos nuevos',
  format('INSERT INTO public.limpieza_puntos (id, coche_id, nombre, nombre_en, zona, pide_foto, orden) VALUES (%L, %L, %L, %L, %L, false, 901)',
         public.t_id('p2'), public.t_id('c2'), 'Punto prueba dibujos 2', 'Test point 2', 'techo'));
SELECT public.t_ver('D4 el coche queda como se guardó',
  format('SELECT 1 FROM public.coches WHERE id = %L AND nombre_en = %L AND ilustracion = %L', public.t_id('c2'), 'Test car 2', 'carretilla'), 1);
SELECT public.t_ver('D4 el punto queda como se guardó',
  format('SELECT 1 FROM public.limpieza_puntos WHERE id = %L AND nombre_en = %L AND zona = %L', public.t_id('p2'), 'Test point 2', 'techo'), 1);

-- Criterio D5: editar desde la app publicada no borra lo que ya se rellenó.
-- Esperado: tras cambiar solo los campos de siempre, los nuevos siguen igual.
SELECT public.t_ok('D5 editar el coche como la app publicada',
  format('UPDATE public.coches SET nombre = %L, alias = %L, notas = %L WHERE id = %L', 'Coche prueba dibujos 2 editado', '', '', public.t_id('c2')));
SELECT public.t_ok('D5 editar el punto como la app publicada',
  format('UPDATE public.limpieza_puntos SET nombre = %L, pide_foto = true WHERE id = %L', 'Punto prueba dibujos 2 editado', public.t_id('p2')));
SELECT public.t_ver('D5 el coche conserva nombre en inglés y dibujo',
  format('SELECT 1 FROM public.coches WHERE id = %L AND nombre_en = %L AND ilustracion = %L', public.t_id('c2'), 'Test car 2', 'carretilla'), 1);
SELECT public.t_ver('D5 el punto conserva nombre en inglés y zona',
  format('SELECT 1 FROM public.limpieza_puntos WHERE id = %L AND nombre_en = %L AND zona = %L', public.t_id('p2'), 'Test point 2', 'techo'), 1);

-- =============================================================================
-- VALORES QUE NO VALEN (el jefe, que sí tiene permiso)
-- =============================================================================
-- Criterio D6: un valor fuera de la lista se rechaza, también vacío o con mayúsculas.
-- Esperado: 23514 por la restricción de esa columna. «Sin dibujo» y «sin zona» son NULL, no ''.
DO $$
DECLARE v text;
BEGIN
  FOREACH v IN ARRAY ARRAY['tractor-azul', 'Carretilla', 'carretilla ', 'techo', ''] LOOP
    PERFORM public.t_error_con('D6 dibujo «' || v || '»', format('UPDATE public.coches SET ilustracion = %L WHERE id = %L', v, public.t_id('c2')),
      '23514', 'coches_ilustracion_check');
  END LOOP;
  FOREACH v IN ARRAY ARRAY['maletero', 'Techo', ' techo', 'carretilla', ''] LOOP
    PERFORM public.t_error_con('D6 zona «' || v || '»', format('UPDATE public.limpieza_puntos SET zona = %L WHERE id = %L', v, public.t_id('p2')),
      '23514', 'limpieza_puntos_zona_check');
  END LOOP;
END $$;
SELECT public.t_error_con('D6 alta de coche con un dibujo que no existe',
  $q$INSERT INTO public.coches (nombre, ilustracion) VALUES ('Coche prueba dibujos 3', 'tractor-azul')$q$, '23514', 'coches_ilustracion_check');
SELECT public.t_error_con('D6 alta de punto con una zona que no existe',
  $q$INSERT INTO public.limpieza_puntos (nombre, zona, activo) VALUES ('Punto prueba dibujos 3', 'maletero', false)$q$, '23514', 'limpieza_puntos_zona_check');

-- Criterio D7: nombre_en tiene el mismo límite que nombre.
-- Esperado: 60 en coches y 80 en puntos, sin contar los espacios de los lados; uno más, 23514; NULL, 23502.
SELECT public.t_ok('D7 coche con 60 letras y espacios a los lados', format('UPDATE public.coches SET nombre = %1$L, nombre_en = %1$L WHERE id = %2$L', ' ' || repeat('x', 60) || ' ', public.t_id('c1')));
SELECT public.t_error_con('D7 coche con 61 en nombre', format('UPDATE public.coches SET nombre = %L WHERE id = %L', repeat('x', 61), public.t_id('c1')), '23514', 'coches_nombre_check');
SELECT public.t_error_con('D7 coche con 61 en nombre_en', format('UPDATE public.coches SET nombre_en = %L WHERE id = %L', repeat('x', 61), public.t_id('c1')), '23514', 'coches_nombre_en_check');
SELECT public.t_error_con('D7 coche con nombre_en NULL', format('UPDATE public.coches SET nombre_en = NULL WHERE id = %L', public.t_id('c1')), '23502', 'nombre_en');
SELECT public.t_ok('D7 punto con 80 letras y espacios a los lados', format('UPDATE public.limpieza_puntos SET nombre = %1$L, nombre_en = %1$L WHERE id = %2$L', ' ' || repeat('x', 80) || ' ', public.t_id('p1')));
SELECT public.t_error_con('D7 punto con 81 en nombre', format('UPDATE public.limpieza_puntos SET nombre = %L WHERE id = %L', repeat('x', 81), public.t_id('p1')), '23514', 'limpieza_puntos_nombre_check');
SELECT public.t_error_con('D7 punto con 81 en nombre_en', format('UPDATE public.limpieza_puntos SET nombre_en = %L WHERE id = %L', repeat('x', 81), public.t_id('p1')), '23514', 'limpieza_puntos_nombre_en_check');
SELECT public.t_error_con('D7 punto con nombre_en NULL', format('UPDATE public.limpieza_puntos SET nombre_en = NULL WHERE id = %L', public.t_id('p1')), '23502', 'nombre_en');

-- =============================================================================
-- LOS DEMÁS ROLES
-- =============================================================================
-- Criterio D8: el empleado lee los campos nuevos y no los cambia; equipo, admin de baja y anon ni los leen ni los cambian.
-- Esperado: el empleado ve el coche 2 y el punto 2 con sus valores; los UPDATE dan 0 filas o 42501 y las altas 42501, con valores que sí son válidos.
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_ver('D8 el empleado lee el dibujo y el nombre en inglés del coche',
  format('SELECT 1 FROM public.coches WHERE id = %L AND nombre_en = %L AND ilustracion = %L', public.t_id('c2'), 'Test car 2', 'carretilla'), 1);
SELECT public.t_ver('D8 el empleado lee la zona y el nombre en inglés del punto',
  format('SELECT 1 FROM public.limpieza_puntos WHERE id = %L AND nombre_en = %L AND zona = %L', public.t_id('p2'), 'Test point 2', 'techo'), 1);
SELECT public.t_como(public.t_id('eq'));
SELECT public.t_ver('D8 equipo no lee coches', 'SELECT nombre_en, ilustracion FROM public.coches', 0);
SELECT public.t_ver('D8 equipo no lee puntos', 'SELECT nombre_en, zona FROM public.limpieza_puntos', 0);
SELECT public.t_como(public.t_id('ab'));
SELECT public.t_ver('D8 admin de baja no lee coches', 'SELECT nombre_en, ilustracion FROM public.coches', 0);
SELECT public.t_ver('D8 admin de baja no lee puntos', 'SELECT nombre_en, zona FROM public.limpieza_puntos', 0);
SELECT public.t_como(NULL, 'anon');
SELECT public.t_error_con('D8 anon no lee coches', 'SELECT nombre_en, ilustracion FROM public.coches', '42501');
SELECT public.t_error_con('D8 anon no lee puntos', 'SELECT nombre_en, zona FROM public.limpieza_puntos', '42501');
DO $$
DECLARE quien text;
BEGIN
  FOREACH quien IN ARRAY ARRAY['ln', 'eq', 'ab', 'anon'] LOOP
    IF quien = 'anon' THEN
      PERFORM public.t_como(NULL, 'anon');
    ELSE
      PERFORM public.t_como(public.t_id(quien));
    END IF;
    PERFORM public.t_no('D8 ' || quien || ' no cambia el dibujo', format('UPDATE public.coches SET ilustracion = %L WHERE id = %L', 'transpaleta', public.t_id('c2')));
    PERFORM public.t_no('D8 ' || quien || ' no cambia el nombre en inglés del coche', format('UPDATE public.coches SET nombre_en = %L WHERE id = %L', 'Changed', public.t_id('c2')));
    PERFORM public.t_no('D8 ' || quien || ' no cambia la zona', format('UPDATE public.limpieza_puntos SET zona = %L WHERE id = %L', 'mandos', public.t_id('p2')));
    PERFORM public.t_no('D8 ' || quien || ' no cambia el nombre en inglés del punto', format('UPDATE public.limpieza_puntos SET nombre_en = %L WHERE id = %L', 'Changed', public.t_id('p2')));
    PERFORM public.t_error_con('D8 ' || quien || ' no da de alta un coche con dibujo',
      $q$INSERT INTO public.coches (nombre, ilustracion) VALUES ('Coche intruso', 'transpaleta')$q$, '42501');
    PERFORM public.t_error_con('D8 ' || quien || ' no da de alta un punto con zona',
      $q$INSERT INTO public.limpieza_puntos (nombre, zona, activo) VALUES ('Punto intruso', 'mandos', false)$q$, '42501');
  END LOOP;
END $$;
SELECT public.t_dueno();
SELECT public.t_exigir('D8 el coche y el punto siguen como los dejó el jefe',
  (SELECT nombre_en = 'Test car 2' AND ilustracion = 'carretilla' FROM public.coches WHERE id = public.t_id('c2'))
  AND (SELECT nombre_en = 'Test point 2' AND zona = 'techo' FROM public.limpieza_puntos WHERE id = public.t_id('p2')),
  'alguien que no es admin cambió un campo nuevo');

-- =============================================================================
-- COPIA NOCTURNA Y DATOS REALES
-- =============================================================================
-- Criterio D9: la copia nocturna guarda los campos nuevos sin cambiar hacer_copia(), y las pruebas no tocan nada real.
-- Esperado: el coche 2 y el punto 2 salen en la copia de hoy con sus valores (la copia se deshace con el ROLLBACK); la huella es la del principio.
SELECT public.hacer_copia();
SELECT public.t_exigir('D9 la copia lleva dibujo, zona y nombres en inglés',
  (SELECT datos -> 'coches' @> jsonb_build_array(jsonb_build_object('id', public.t_id('c2'), 'nombre_en', 'Test car 2', 'ilustracion', 'carretilla'))
      AND datos -> 'limpieza_puntos' @> jsonb_build_array(jsonb_build_object('id', public.t_id('p2'), 'nombre_en', 'Test point 2', 'zona', 'techo'))
   FROM public.copias_seguridad WHERE fecha = current_date),
  'falta un campo nuevo en la copia');
SELECT public.t_exigir('D9 los coches y puntos reales siguen igual', public.t_huella() = current_setting('prueba.huella'), 'ha cambiado algo que no es de prueba');

-- =============================================================================
-- FIN
-- =============================================================================
DO $$
BEGIN
  RAISE NOTICE 'TODAS LAS PRUEBAS DE DIBUJOS E IDIOMA PASAN. Se deshace todo con ROLLBACK.';
END $$;

ROLLBACK;
