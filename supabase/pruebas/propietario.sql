-- =============================================================================
-- Pruebas SQL de la cuenta del creador («propietario»).
-- Migración: 20261219000000_propietario.sql
-- =============================================================================
-- Se ejecutan DESPUÉS de esa migración. No dependen de los otros archivos de
-- pruebas: las ayudas t_* están copiadas aquí.
--
-- Cómo se ejecuta (solo con confirmación de Alberto): pegar todo el archivo en
-- el editor SQL de Supabase, o
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/pruebas/propietario.sql
-- Corre como el dueño de las tablas (postgres): prepara datos con permisos de
-- sobra y después simula cada rol con t_como() (set local role + request.jwt.claims).
-- t_dueno() vuelve al dueño sin usuario.
--
-- Todo va dentro de BEGIN ... ROLLBACK: no deja nada, tampoco la copia de
-- seguridad de PR11. Todo es inventado (uuid fijos, nombres «Prueba ...», correos
-- @example.invalid). La primera comprobación que falle lanza «FALLA [...]» y
-- aborta; cada una que pasa deja un NOTICE «ok [...]».
--
-- La base real puede tener ya su cuenta del creador, y solo cabe una: se le quita la
-- marca al empezar, por la vía autorizada, y se le devuelve al final. PR3 intenta dejar
-- sin acceso a todos los administradores, también los reales: la base de datos tiene que
-- rechazarlo, y hasta el ROLLBACK nadie fuera de esta transacción ve nada. Al final
-- (PR13) se comprueba que los datos reales siguen igual.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Ayudas de prueba (las comunes, copiadas de limpieza_notas_jefe.sql; desaparecen con el ROLLBACK)
-- -----------------------------------------------------------------------------

/** uuid fijos de los datos de prueba. */
CREATE FUNCTION public.t_id(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'pr' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa21'  -- el propietario (admin activo)
    WHEN 'a2' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa22'  -- otro admin activo
    WHEN 'a3' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa23'  -- admin activo, para cambiarlo y borrarlo
    WHEN 'ab' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa24'  -- admin dado de baja
    WHEN 'ln' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa25'  -- limpieza activo, el empleado
    WHEN 'eq' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa26'  -- equipo
    WHEN 'sp' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa27'  -- cuenta sin perfil, para las altas
    WHEN 'nx' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa29'  -- id que no existe
    WHEN 'c1' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb21'  -- coche de prueba
    WHEN 'p1' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc21'  -- punto propio de c1, sin foto
    WHEN 'L1' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee21'  -- del propietario: la aprueba él
    WHEN 'L2' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee22'  -- del propietario: la rechaza él y la reenvía
    WHEN 'L3' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee23'  -- incompleta
    WHEN 'L4' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee24'  -- de otro admin
    WHEN 'L5' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee25'  -- del empleado
  END::uuid
$$;

/** Todos los perfiles de prueba, para dejarlos fuera de la huella. */
CREATE FUNCTION public.t_personas() RETURNS uuid[] LANGUAGE sql IMMUTABLE AS $$
  SELECT array_agg(public.t_id(p)) FROM unnest(ARRAY['pr', 'a2', 'a3', 'ab', 'ln', 'eq', 'sp', 'nx']) p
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

/** La rechaza el trigger proteger_propietario: P0001, HINT «propietario» y sin la palabra «administrador». */
CREATE FUNCTION public.t_protegida(p_crit text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := public.t_intentar(p_sql);
BEGIN
  IF r NOT LIKE 'ERR:P0001:%[hint=propietario]' OR r ILIKE '%administrador%' THEN
    RAISE EXCEPTION 'FALLA [%]: se esperaba el rechazo «propietario», sin la palabra administrador; resultado: %. SQL: %', p_crit, r, p_sql;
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

/** Simula una petición de la app: rol authenticated (o anon, o service_role) con el uid indicado. */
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

/** Pone ('si') o quita ('') la marca de transacción de la vía autorizada. */
CREATE FUNCTION public.t_via(p_valor text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('verdnatura.propietario', p_valor, true);
END $$;

/** Un UPDATE de un perfil, como texto. */
CREATE FUNCTION public.t_cambio(p_persona text, p_set text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT format('UPDATE public.perfiles SET %s WHERE id = %L', p_set, public.t_id(p_persona))
$$;

/** Un cambio de estado de una limpieza, como texto. */
CREATE FUNCTION public.t_estado(p_limpieza text, p_estado text, p_comentario text DEFAULT '') RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT format('UPDATE public.limpiezas SET estado = %L, comentario = %L WHERE id = %L', p_estado, p_comentario, public.t_id(p_limpieza))
$$;

/** Huella de lo real: perfiles (con su marca), cuentas, coches, puntos, limpiezas, resultados y eventos, sin lo de prueba. */
CREATE FUNCTION public.t_huella() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT md5(concat_ws('|',
    (SELECT count(*) || md5(coalesce(string_agg(p::text, ',' ORDER BY p.id), '')) FROM public.perfiles p WHERE p.id <> ALL (public.t_personas())),
    (SELECT count(*) || md5(coalesce(string_agg(u.id::text, ',' ORDER BY u.id), '')) FROM auth.users u WHERE u.id <> ALL (public.t_personas())),
    (SELECT count(*) || md5(coalesce(string_agg(c::text, ',' ORDER BY c.id), '')) FROM public.coches c WHERE c.id <> public.t_id('c1')),
    (SELECT count(*) || md5(coalesce(string_agg(p::text, ',' ORDER BY p.id), '')) FROM public.limpieza_puntos p WHERE p.id <> public.t_id('p1')),
    (SELECT count(*) || md5(coalesce(string_agg(l::text, ',' ORDER BY l.id), '')) FROM public.limpiezas l WHERE l.coche_id <> public.t_id('c1')),
    (SELECT count(*) || md5(coalesce(string_agg(r::text, ',' ORDER BY r.limpieza_id, r.punto_id), '')) FROM public.limpieza_resultados r
      WHERE r.limpieza_id NOT IN (SELECT l.id FROM public.limpiezas l WHERE l.coche_id = public.t_id('c1'))),
    (SELECT count(*) || md5(coalesce(string_agg(e::text, ',' ORDER BY e.id), '')) FROM public.limpieza_eventos e
      WHERE e.limpieza_id NOT IN (SELECT l.id FROM public.limpiezas l WHERE l.coche_id = public.t_id('c1')))))
$$;

-- -----------------------------------------------------------------------------
-- Datos de prueba (como dueño; RLS no cuenta aquí)
-- -----------------------------------------------------------------------------
SELECT public.t_dueno();
SELECT set_config('prueba.huella', public.t_huella(), true);

-- Apartar la cuenta del creador real, si la hay ('' = no hay)
SELECT set_config('prueba.real', coalesce((SELECT id::text FROM public.perfiles WHERE propietario), ''), true);
SELECT public.t_via('si');
UPDATE public.perfiles SET propietario = false WHERE propietario;
SELECT public.t_via('');

-- Usuarios inventados, sin contraseña: nunca inician sesión, solo se simula su uid
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email, '', now(),
       '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
FROM (VALUES
  (public.t_id('pr'), 'prueba-creador@example.invalid'),
  (public.t_id('a2'), 'prueba-creador-admin-2@example.invalid'),
  (public.t_id('a3'), 'prueba-creador-admin-3@example.invalid'),
  (public.t_id('ab'), 'prueba-creador-admin-baja@example.invalid'),
  (public.t_id('ln'), 'prueba-creador-limpieza@example.invalid'),
  (public.t_id('eq'), 'prueba-creador-equipo@example.invalid'),
  (public.t_id('sp'), 'prueba-creador-sin-perfil@example.invalid')
) AS v (id, email);

INSERT INTO public.perfiles (id, nombre, email, rol, activo) VALUES
  (public.t_id('pr'), 'Prueba creador',               'prueba-creador@example.invalid',            'admin',    true),
  (public.t_id('a2'), 'Prueba creador admin 2',       'prueba-creador-admin-2@example.invalid',    'admin',    true),
  (public.t_id('a3'), 'Prueba creador admin 3',       'prueba-creador-admin-3@example.invalid',    'admin',    true),
  (public.t_id('ab'), 'Prueba creador admin de baja', 'prueba-creador-admin-baja@example.invalid', 'admin',    false),
  (public.t_id('ln'), 'Prueba creador limpieza',      'prueba-creador-limpieza@example.invalid',   'limpieza', true),
  (public.t_id('eq'), 'Prueba creador equipo',        'prueba-creador-equipo@example.invalid',     'equipo',   true);

-- Un coche con un punto propio y cinco martes. Los puntos comunes reales no se tocan: se
-- marcan como hechos (con su foto si la piden) en todas menos L3, que se queda incompleta.
INSERT INTO public.coches (id, nombre, orden) VALUES (public.t_id('c1'), 'Coche prueba creador', 921);
INSERT INTO public.limpieza_puntos (id, coche_id, nombre, orden) VALUES (public.t_id('p1'), public.t_id('c1'), 'Punto prueba creador', 921);
INSERT INTO public.limpiezas (id, coche_id, semana) VALUES
  (public.t_id('L1'), public.t_id('c1'), '2026-01-06'),
  (public.t_id('L2'), public.t_id('c1'), '2026-01-13'),
  (public.t_id('L3'), public.t_id('c1'), '2026-01-20'),
  (public.t_id('L4'), public.t_id('c1'), '2026-01-27'),
  (public.t_id('L5'), public.t_id('c1'), '2026-02-03');
INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto)
SELECT l.id, p.id, true, CASE WHEN p.pide_foto THEN l.id || '/' || p.id || '.jpg' END
FROM public.limpiezas l
JOIN public.limpieza_puntos p ON p.activo AND (p.coche_id IS NULL OR p.coche_id = l.coche_id)
WHERE l.coche_id = public.t_id('c1') AND l.id <> public.t_id('L3');
INSERT INTO storage.objects (bucket_id, name)
SELECT 'fotos-limpieza', r.ruta_foto
FROM public.limpieza_resultados r
JOIN public.limpiezas l ON l.id = r.limpieza_id
WHERE l.coche_id = public.t_id('c1') AND r.ruta_foto IS NOT NULL;

-- =============================================================================
-- ESTRUCTURA (como dueño)
-- =============================================================================

-- Criterio PR1: columna, restricciones y triggers.
-- Esperado: propietario boolean NOT NULL DEFAULT false; CHECK con su nombre; índice único parcial; tres triggers activos en perfiles (los dos nuevos y queda_un_admin); limpiezas_nadie_se_revisa ya no está y las demás restricciones de limpiezas sí.
SELECT public.t_exigir('PR1 columna propietario',
  (SELECT concat_ws(' ', data_type, is_nullable, column_default) = 'boolean NO false'
   FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'perfiles' AND column_name = 'propietario'),
  'la columna no es la del contrato');
SELECT public.t_exigir('PR1 CHECK admin activo',
  (SELECT count(*) = 1 FROM pg_constraint WHERE conrelid = 'public.perfiles'::regclass AND contype = 'c' AND conname = 'perfiles_propietario_admin_activo' AND convalidated),
  'falta la restricción');
SELECT public.t_exigir('PR1 índice único parcial',
  (SELECT indisunique AND indpred IS NOT NULL FROM pg_index WHERE indexrelid = 'public.perfiles_un_propietario'::regclass),
  'el índice no es único o no es parcial');
SELECT public.t_exigir('PR1 triggers de perfiles',
  (SELECT array_agg(tgname::text ORDER BY tgname::text) = ARRAY['proteger_propietario', 'proteger_propietario_vaciado', 'queda_un_admin'] AND bool_and(tgenabled = 'O')
   FROM pg_trigger WHERE tgrelid = 'public.perfiles'::regclass AND NOT tgisinternal),
  'falta, sobra o está apagado algún trigger');
SELECT public.t_exigir('PR1 restricciones de limpiezas',
  (SELECT bool_and(conname <> 'limpiezas_nadie_se_revisa')
      AND count(*) FILTER (WHERE conname IN ('limpiezas_semana_martes', 'limpiezas_coche_semana_unica', 'limpiezas_enviada_con_autor', 'limpiezas_revisada_con_revisor', 'limpiezas_rechazo_con_comentario')) = 5
   FROM pg_constraint WHERE conrelid = 'public.limpiezas'::regclass),
  'sigue la restricción antigua o falta otra');

-- Criterio PR2: funciones.
-- Esperado: es_propietario y limpieza_reglas SECURITY DEFINER; proteger_propietario SECURITY INVOKER; search_path fijo en las tres; ni anon ni authenticated las ejecutan (anon hereda lo de PUBLIC); llamarla desde la app da 42501.
SELECT public.t_exigir('PR2 modo y search_path',
  (SELECT count(*) = 3 AND bool_and(prosecdef = (proname <> 'proteger_propietario') AND proconfig = ARRAY['search_path=public'])
   FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('es_propietario', 'proteger_propietario', 'limpieza_reglas')),
  'alguna función no es la del contrato');
SELECT public.t_exigir('PR2 cerradas a la app: ' || f,
  NOT has_function_privilege('anon', f, 'EXECUTE') AND NOT has_function_privilege('authenticated', f, 'EXECUTE'),
  'anon, authenticated o PUBLIC la pueden ejecutar')
FROM unnest(ARRAY['public.es_propietario()', 'public.proteger_propietario()', 'public.limpieza_reglas()', 'public.hacer_copia()']) f;
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_error_con('PR2 authenticated no llama a es_propietario', 'SELECT public.es_propietario()', '42501', 'es_propietario');

-- =============================================================================
-- PONER LA MARCA
-- =============================================================================

-- Criterio PR3: queda_un_admin sigue funcionando (sin ninguna cuenta marcada).
-- Esperado: dejar sin acceso, o sin rol, a todos los administradores a la vez da «Tiene que quedar al menos un administrador» y no cambia nada.
SELECT public.t_dueno();
SELECT public.t_error_con('PR3 no se quita el acceso a todos los admin', $q$UPDATE public.perfiles SET activo = false WHERE rol = 'admin'$q$, 'P0001', 'al menos un administrador');
SELECT public.t_error_con('PR3 no se quita el rol a todos los admin', $q$UPDATE public.perfiles SET rol = 'equipo' WHERE rol = 'admin'$q$, 'P0001', 'al menos un administrador');

-- Criterio PR4: la marca solo se pone por la vía autorizada y solo a una cuenta admin activa.
-- Esperado: sin la vía, ni el dueño; con la vía, 23514 para quien no es admin activo y bien para 'pr'; una segunda, 23505 con la vía y «propietario» sin ella.
SELECT public.t_protegida('PR4 el dueño sin la vía no pone la marca', public.t_cambio('pr', 'propietario = true'));
SELECT public.t_via('otra cosa');
SELECT public.t_protegida('PR4 otro valor de la marca de transacción no vale', public.t_cambio('pr', 'propietario = true'));
SELECT public.t_via('si');
SELECT public.t_error_con('PR4 ' || q || ' no puede ser propietario', public.t_cambio(q, 'propietario = true'), '23514', 'perfiles_propietario_admin_activo')
FROM unnest(ARRAY['ab', 'ln', 'eq']) q;
SELECT public.t_ok('PR4 con la vía se pone la marca', public.t_cambio('pr', 'propietario = true'));
SELECT public.t_error_con('PR4 no puede haber dos', public.t_cambio('a2', 'propietario = true'), '23505', 'perfiles_un_propietario');
SELECT public.t_error_con('PR4 ni con la vía queda sin acceso', public.t_cambio('pr', 'activo = false'), '23514', 'perfiles_propietario_admin_activo');
SELECT public.t_via('');
SELECT public.t_protegida('PR4 sin la vía, tampoco una segunda', public.t_cambio('a2', 'propietario = true'));
-- Desde aquí, la fila del propietario tiene que seguir igual hasta PR8
SELECT set_config('prueba.pr', (SELECT md5(p::text) FROM public.perfiles p WHERE id = public.t_id('pr')), true);

-- =============================================================================
-- LA CUENTA PROTEGIDA
-- =============================================================================

-- Criterio PR5: otro administrador no puede con ella.
-- Esperado: rechazo «propietario» al quitarle acceso, rol, nombre, correo, id o marca, y al ponerse la marca; sin permiso de borrado (0 filas); la fila no cambia.
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_protegida('PR5 otro admin: ' || q, public.t_cambio('pr', q))
FROM unnest(ARRAY['activo = false', $q$rol = 'equipo'$q$, $q$rol = 'limpieza'$q$, $q$nombre = 'Cambiado'$q$, $q$email = 'otro@example.invalid'$q$,
                  'id = ''' || public.t_id('nx') || '''', 'propietario = false', 'creado = now() - interval ''1 day''',
                  $q$propietario = false, activo = false, rol = 'equipo'$q$]) q;
SELECT public.t_protegida('PR5 otro admin no se pone la marca', public.t_cambio('a2', 'propietario = true'));
SELECT public.t_protegida('PR5 otro admin no se queda con la marca', format('UPDATE public.perfiles SET propietario = (id = %L) WHERE id IN (%L, %L)', public.t_id('a2'), public.t_id('a2'), public.t_id('pr')));
SELECT public.t_no('PR5 otro admin no la borra', format('DELETE FROM public.perfiles WHERE id = %L', public.t_id('pr')));
SELECT public.t_ver('PR5 otro admin ve la marca', format('SELECT 1 FROM public.perfiles WHERE id = %L AND propietario', public.t_id('pr')), 1);

-- Criterio PR6: ni la clave de servicio, ni el dueño sin la vía, ni un rol de la API con la marca de transacción.
-- Esperado: todo rechazado con «propietario»; tampoco vale un alta que choca con la fila (ON CONFLICT) ni vaciar la tabla.
DO $$
DECLARE quien text; q text;
BEGIN
  FOREACH quien IN ARRAY ARRAY['service_role', 'dueño', 'service_role con marca', 'admin con marca'] LOOP
    IF quien = 'dueño' THEN
      PERFORM public.t_dueno();
    ELSIF quien = 'admin con marca' THEN
      PERFORM public.t_como(public.t_id('a2'));
    ELSE
      PERFORM public.t_como(NULL, 'service_role');
    END IF;
    PERFORM public.t_via(CASE WHEN quien LIKE '%con marca' THEN 'si' ELSE '' END);
    FOREACH q IN ARRAY ARRAY['activo = false', 'rol = ''equipo''', 'nombre = ''Cambiado''', 'email = ''otro@example.invalid''', 'id = ''' || public.t_id('nx') || '''', 'propietario = false'] LOOP
      PERFORM public.t_protegida('PR6 ' || quien || ': ' || q, public.t_cambio('pr', q));
    END LOOP;
    PERFORM public.t_protegida('PR6 ' || quien || ': marca a otra cuenta', public.t_cambio('a2', 'propietario = true'));
    IF quien <> 'admin con marca' THEN
      -- Un admin no tiene política de borrado ni de alta (PR5)
      PERFORM public.t_protegida('PR6 ' || quien || ': borrarla', format('DELETE FROM public.perfiles WHERE id = %L', public.t_id('pr')));
      PERFORM public.t_protegida('PR6 ' || quien || ': alta ya marcada',
        format('INSERT INTO public.perfiles (id, nombre, rol, propietario) VALUES (%L, %L, %L, true)', public.t_id('sp'), 'Prueba intruso', 'admin'));
      PERFORM public.t_protegida('PR6 ' || quien || ': alta encima de la fila',
        format('INSERT INTO public.perfiles (id, nombre) VALUES (%L, %L) ON CONFLICT (id) DO UPDATE SET activo = false', public.t_id('pr'), 'Cambiado'));
    END IF;
  END LOOP;
  PERFORM public.t_via('');
END $$;
SELECT public.t_dueno();
SELECT public.t_protegida('PR6 nadie vacía perfiles', 'TRUNCATE public.perfiles');

-- Criterio PR7: borrar su cuenta de auth.users no se la lleva por delante.
-- Esperado: la cascada queda bloqueada y siguen la cuenta y el perfil. Control: otra cuenta sí se borra, con su perfil.
SELECT public.t_protegida('PR7 borrar su cuenta en cascada', format('DELETE FROM auth.users WHERE id = %L', public.t_id('pr')));
SELECT public.t_ver('PR7 la cuenta sigue', format('SELECT 1 FROM auth.users WHERE id = %L', public.t_id('pr')), 1);
SELECT public.t_ok('PR7 control: otra cuenta sí se borra', format('DELETE FROM auth.users WHERE id = %L', public.t_id('ab')));
SELECT public.t_ver('PR7 control: y su perfil con ella', format('SELECT 1 FROM public.perfiles WHERE id = %L', public.t_id('ab')), 0);
SELECT public.t_exigir('PR7 la fila del propietario no ha cambiado en todo PR5-PR7',
  (SELECT md5(p::text) FROM public.perfiles p WHERE id = public.t_id('pr')) = current_setting('prueba.pr'), 'algún intento cambió la fila');

-- Criterio PR8: lo que puede cambiar ella misma.
-- Esperado: su nombre y su correo, sí (también como guarda la app: nombre y rol juntos, con el mismo rol); acceso, rol, id y marca, no.
SELECT public.t_como(public.t_id('pr'));
SELECT public.t_ok('PR8 cambia su nombre', public.t_cambio('pr', $q$nombre = 'Prueba creador nuevo', rol = 'admin'$q$));
SELECT public.t_ok('PR8 cambia su correo', public.t_cambio('pr', $q$email = 'prueba-creador-nuevo@example.invalid'$q$));
SELECT public.t_ver('PR8 quedan guardados', format('SELECT 1 FROM public.perfiles WHERE id = %L AND nombre = %L AND email = %L AND rol = %L AND activo AND propietario',
  public.t_id('pr'), 'Prueba creador nuevo', 'prueba-creador-nuevo@example.invalid', 'admin'), 1);
SELECT public.t_protegida('PR8 ella misma: ' || q, public.t_cambio('pr', q))
FROM unnest(ARRAY['activo = false', $q$rol = 'equipo'$q$, 'propietario = false', 'id = ''' || public.t_id('nx') || '''', $q$nombre = 'Otro', activo = false$q$]) q;
SELECT public.t_protegida('PR8 ella misma no pasa la marca', public.t_cambio('a2', 'propietario = true'));
SELECT public.t_no('PR8 ella misma no se borra', format('DELETE FROM public.perfiles WHERE id = %L', public.t_id('pr')));

-- Criterio PR9: los demás perfiles se gestionan como siempre.
-- Esperado: otro admin y el propietario cambian nombre, rol y acceso de otros; la clave de servicio da altas, bajas y borra; un UPDATE que no cambia nada en la cuenta protegida pasa; equipo, 0 filas; a limpieza la para queda_un_admin, como antes (no ve a los administradores y cree que no queda ninguno).
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_ok('PR9 otro admin cambia nombre y rol', public.t_cambio('eq', $q$nombre = 'Prueba creador equipo 2', rol = 'limpieza'$q$));
SELECT public.t_ok('PR9 otro admin devuelve el rol', public.t_cambio('eq', $q$rol = 'equipo'$q$));
SELECT public.t_ok('PR9 otro admin cambia su propio nombre', public.t_cambio('a2', $q$nombre = 'Prueba creador admin dos'$q$));
SELECT public.t_como(public.t_id('pr'));
SELECT public.t_ok('PR9 el propietario baja el rol a otro admin', public.t_cambio('a3', $q$rol = 'equipo'$q$));
SELECT public.t_ok('PR9 y se lo devuelve', public.t_cambio('a3', $q$rol = 'admin'$q$));
SELECT public.t_como(NULL, 'service_role');
SELECT public.t_ok('PR9 servicio quita el acceso a otro', public.t_cambio('a3', 'activo = false'));
SELECT public.t_ok('PR9 servicio se lo devuelve', public.t_cambio('a3', 'activo = true'));
SELECT public.t_ok('PR9 servicio da de alta un perfil', format('INSERT INTO public.perfiles (id, nombre, rol) VALUES (%L, %L, %L)', public.t_id('sp'), 'Prueba creador alta', 'equipo'));
SELECT public.t_ver('PR9 el alta queda sin marca', format('SELECT 1 FROM public.perfiles WHERE id = %L AND NOT propietario', public.t_id('sp')), 1);
SELECT public.t_ok('PR9 servicio borra un perfil', format('DELETE FROM public.perfiles WHERE id = %L', public.t_id('sp')));
SELECT public.t_ok('PR9 un UPDATE sin cambios en la protegida pasa', public.t_cambio('pr', 'activo = true'));
SELECT public.t_como(public.t_id('eq'));
SELECT public.t_no('PR9 equipo no cambia la protegida', public.t_cambio('pr', $q$nombre = 'Cambiado'$q$));
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_error_con('PR9 limpieza no se pone la marca', public.t_cambio('ln', 'propietario = true'), 'P0001', 'al menos un administrador');

-- =============================================================================
-- LIMPIEZAS
-- =============================================================================

-- Criterio PR10a: el propietario envía, pero nunca incompleta.
-- Esperado: L3, sin marcar, «incompleta»; L1 y L2, enviadas a su nombre.
SELECT public.t_como(public.t_id('pr'));
SELECT public.t_error_con('PR10a no envía una incompleta', public.t_estado('L3', 'enviada'), 'P0001', '[hint=incompleta]');
SELECT public.t_ok('PR10a envía L1', public.t_estado('L1', 'enviada'));
SELECT public.t_ok('PR10a envía L2', public.t_estado('L2', 'enviada'));
SELECT public.t_error_con('PR10a no aprueba una sin enviar', public.t_estado('L3', 'aprobada'), 'P0001', '[hint=ya_revisada]');

-- Criterio PR10b: aprueba la suya.
-- Esperado: aprobada con limpiado_por = revisado_por; dos eventos, los dos con su nombre; después ya no cambia.
SELECT public.t_ok('PR10b aprueba la suya', public.t_estado('L1', 'aprobada'));
SELECT public.t_ver('PR10b la limpió y la revisó la misma persona',
  format('SELECT 1 FROM public.limpiezas WHERE id = %L AND estado = %L AND limpiado_por = %L AND revisado_por = limpiado_por AND revisado_en = now()', public.t_id('L1'), 'aprobada', public.t_id('pr')), 1);
SELECT public.t_exigir('PR10b dos eventos con su autor',
  (SELECT array_agg(accion || ' ' || autor ORDER BY id) = ARRAY['enviada Prueba creador nuevo', 'aprobada Prueba creador nuevo'] FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('L1')),
  'los eventos no son los esperados');
SELECT public.t_error_con('PR10b una aprobada no se rechaza', public.t_estado('L1', 'rechazada', 'Me lo he pensado'), 'P0001', '[hint=ya_revisada]');
SELECT public.t_error_con('PR10b una aprobada no se reenvía', public.t_estado('L1', 'enviada'), 'P0001', '[hint=no_pendiente]');
SELECT public.t_error_con('PR10b una aprobada no vuelve a pendiente', public.t_estado('L1', 'pendiente'), 'P0001', '[hint=sin_permiso]');
SELECT public.t_error_con('PR10b los puntos de una aprobada no cambian', format('UPDATE public.limpieza_resultados SET hecho = false WHERE limpieza_id = %L AND punto_id = %L', public.t_id('L1'), public.t_id('p1')), 'P0001', '[hint=cerrada]');

-- Criterio PR10c: rechaza la suya, con comentario, y la puede corregir.
-- Esperado: sin comentario, «sin_comentario»; con él, rechazada; la reenvía y la aprueba; cuatro eventos con su autor.
SELECT public.t_error_con('PR10c rechazar sin comentario', public.t_estado('L2', 'rechazada', '  '), 'P0001', '[hint=sin_comentario]');
SELECT public.t_ok('PR10c rechaza la suya', public.t_estado('L2', 'rechazada', 'Repetir los cristales'));
SELECT public.t_ver('PR10c queda rechazada por quien la limpió',
  format('SELECT 1 FROM public.limpiezas WHERE id = %L AND estado = %L AND limpiado_por = %L AND revisado_por = limpiado_por AND comentario = %L', public.t_id('L2'), 'rechazada', public.t_id('pr'), 'Repetir los cristales'), 1);
SELECT public.t_ok('PR10c la reenvía', public.t_estado('L2', 'enviada'));
SELECT public.t_ok('PR10c y la aprueba', public.t_estado('L2', 'aprobada'));
SELECT public.t_exigir('PR10c cuatro eventos con su autor',
  (SELECT array_agg(accion ORDER BY id) = ARRAY['enviada', 'rechazada', 'enviada', 'aprobada'] AND bool_and(autor = 'Prueba creador nuevo') FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('L2')),
  'los eventos no son los esperados');

-- Criterio PR10d: para los demás no cambia nada.
-- Esperado: otro admin sigue con «propia» en la suya (aprobar y rechazar) y la revisa el propietario; el empleado no revisa ni la suya; la del empleado la revisa otro admin.
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_ok('PR10d otro admin envía la suya', public.t_estado('L4', 'enviada'));
SELECT public.t_error_con('PR10d otro admin no aprueba la suya', public.t_estado('L4', 'aprobada'), 'P0001', '[hint=propia]');
SELECT public.t_error_con('PR10d otro admin no rechaza la suya', public.t_estado('L4', 'rechazada', 'Por mi cuenta'), 'P0001', '[hint=propia]');
SELECT public.t_como(public.t_id('ln'));
SELECT public.t_ok('PR10d el empleado envía la suya', public.t_estado('L5', 'enviada'));
SELECT public.t_error_con('PR10d el empleado no aprueba la suya', public.t_estado('L5', 'aprobada'), 'P0001', '[hint=sin_permiso]');
SELECT public.t_error_con('PR10d el empleado no rechaza la de otro', public.t_estado('L4', 'rechazada', 'No'), 'P0001', '[hint=sin_permiso]');
SELECT public.t_como(public.t_id('pr'));
SELECT public.t_ok('PR10d el propietario revisa la de otro admin', public.t_estado('L4', 'aprobada'));
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_ok('PR10d otro admin revisa la del empleado', public.t_estado('L5', 'aprobada'));

-- Criterio PR10e: sin la restricción antigua, el trigger sigue frenando a la clave de servicio.
-- Esperado: ni aprueba ni escribe a mano quién limpió y quién revisó.
SELECT public.t_como(NULL, 'service_role');
SELECT public.t_error_con('PR10e servicio no revisa', public.t_estado('L3', 'aprobada'), 'P0001', '[hint=ya_revisada]');
SELECT public.t_error_con('PR10e servicio no escribe revisado_por', format('UPDATE public.limpiezas SET limpiado_por = %L, revisado_por = %L WHERE id = %L', public.t_id('a2'), public.t_id('a2'), public.t_id('L3')), 'P0001', '[hint=sin_permiso]');

-- =============================================================================
-- COPIA NOCTURNA
-- =============================================================================
-- Criterio PR11: la copia lleva la marca y conserva lo demás.
-- Esperado: las doce claves de siempre; cada perfil con sus cinco campos y su marca, y solo uno marcado.
SELECT public.t_dueno();
SELECT public.hacer_copia();
SELECT public.t_exigir('PR11 claves de la copia',
  (SELECT array_agg(k ORDER BY k) FROM public.copias_seguridad s, LATERAL jsonb_object_keys(s.datos) k WHERE s.fecha = current_date)
  = (SELECT array_agg(k ORDER BY k) FROM unnest(ARRAY['fecha', 'elementos_mapa', 'articulos', 'existencias', 'historial', 'perfiles', 'coches',
       'limpieza_puntos', 'limpiezas', 'limpieza_resultados', 'limpieza_eventos', 'coches_notas']) k),
  'falta o sobra una clave');
SELECT public.t_exigir('PR11 los perfiles de la copia',
  (SELECT count(*) = (SELECT count(*) FROM public.perfiles)
      AND bool_and(c = (SELECT jsonb_build_object('id', p.id, 'nombre', p.nombre, 'email', p.email, 'rol', p.rol, 'activo', p.activo, 'propietario', p.propietario)
                        FROM public.perfiles p WHERE p.id = (c ->> 'id')::uuid))
      AND count(*) FILTER (WHERE (c ->> 'propietario')::boolean) = 1
   FROM public.copias_seguridad s, LATERAL jsonb_array_elements(s.datos -> 'perfiles') c WHERE s.fecha = current_date),
  'los perfiles de la copia no son los de la tabla');

-- =============================================================================
-- MOVER Y QUITAR LA MARCA, Y DATOS REALES
-- =============================================================================
-- Criterio PR12: con la vía, el dueño pasa la marca a otra cuenta y la quita.
-- Esperado: la cuenta nueva queda protegida y la antigua es una más, sin revisar las suyas; con la vía hasta se puede borrar.
SELECT public.t_via('si');
SELECT public.t_ok('PR12 se quita a una', public.t_cambio('pr', 'propietario = false'));
SELECT public.t_ok('PR12 se pone a otra', public.t_cambio('a3', 'propietario = true'));
SELECT public.t_via('');
SELECT public.t_como(public.t_id('a2'));
SELECT public.t_protegida('PR12 la nueva queda protegida', public.t_cambio('a3', 'activo = false'));
SELECT public.t_ok('PR12 la antigua ya se puede cambiar', public.t_cambio('pr', $q$nombre = 'Prueba creador antiguo'$q$));
SELECT public.t_dueno();
INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto)
SELECT public.t_id('L3'), r.punto_id, true, CASE WHEN r.ruta_foto IS NOT NULL THEN public.t_id('L3') || '/' || r.punto_id || '.jpg' END
FROM public.limpieza_resultados r WHERE r.limpieza_id = public.t_id('L1');
INSERT INTO storage.objects (bucket_id, name)
SELECT 'fotos-limpieza', ruta_foto FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('L3') AND ruta_foto IS NOT NULL;
SELECT public.t_como(public.t_id('pr'));
SELECT public.t_ok('PR12 la antigua envía', public.t_estado('L3', 'enviada'));
SELECT public.t_error_con('PR12 la antigua ya no revisa la suya', public.t_estado('L3', 'aprobada'), 'P0001', '[hint=propia]');
SELECT public.t_dueno();
SELECT public.t_via('si');
SELECT public.t_ok('PR12 con la vía se puede borrar', format('DELETE FROM auth.users WHERE id = %L', public.t_id('a3')));
SELECT public.t_ver('PR12 y no queda ninguna marcada', 'SELECT 1 FROM public.perfiles WHERE propietario', 0);

-- Criterio PR13: las pruebas no tocan nada real.
-- Esperado: devuelta la marca a la cuenta real (si la había), la huella es la del principio.
UPDATE public.perfiles SET propietario = true WHERE id::text = current_setting('prueba.real');
SELECT public.t_via('');
SELECT public.t_exigir('PR13 los datos reales siguen igual', public.t_huella() = current_setting('prueba.huella'), 'ha cambiado algo que no es de prueba');

-- =============================================================================
-- FIN
-- =============================================================================
DO $$
BEGIN
  RAISE NOTICE 'TODAS LAS PRUEBAS DE LA CUENTA DEL CREADOR PASAN. Se deshace todo con ROLLBACK.';
END $$;

ROLLBACK;
