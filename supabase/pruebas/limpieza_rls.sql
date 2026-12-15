-- =============================================================================
-- Pruebas SQL de RLS y reglas de Limpieza (fase 2, paso 2.3 de docs/limpieza/FICHA.md)
-- =============================================================================
-- Escritas SOLO contra el contrato de la ficha (secciones 5, 6 y 9) y el contrato
-- de errores acordado con datos-supabase (sin mirar la migración de Limpieza):
-- cada RAISE de regla lleva sqlstate P0001, mensaje en español y un HINT con un
-- código estable (sin_permiso, ya_revisada, no_pendiente, no_suya, sin_puntos,
-- incompleta, propia, sin_comentario, cerrada, foto_invalida). Si una prueba
-- falla por un nombre de tabla, columna, función o código, el mensaje lo dice: o
-- la migración se aparta del contrato o este deja el nombre sin fijar (ver
-- «Supuestos» más abajo).
--
-- Cómo se ejecuta (solo con confirmación de Alberto, y solo cuando la migración
-- esté aplicada): pegar todo el archivo en el editor SQL de Supabase, o
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/pruebas/limpieza_rls.sql
-- Debe correr como el rol dueño de las tablas (postgres), porque prepara datos
-- con permisos de sobra y después simula cada rol.
--
-- Todo va dentro de BEGIN ... ROLLBACK: no deja nada (ni usuarios, ni coches, ni
-- fotos). Todo es inventado (uuid fijos, nombres «Prueba ...», coches «Coche
-- prueba N», correos @example.invalid). La primera comprobación que falle lanza
-- un error «FALLA [Cxx ...]» con el criterio y aborta la transacción; se arregla
-- y se vuelve a lanzar. Cada comprobación que pasa deja un NOTICE «ok [...]».
--
-- Simulación de roles: t_como(uid) hace
--   set local role authenticated + set_config('request.jwt.claims', {sub, role})
-- y RESET ROLE vuelve al dueño para preparar o verificar datos.
--
-- Supuestos (nombres que la ficha no fija del todo; si no encajan, cambiar aquí):
--  S1. coches se rellena con (id, nombre, activo); «alias o matrícula», notas y
--      orden no se usan (se espera que tengan valor por defecto o admitan NULL).
--  S2. limpiezas.estado tiene por defecto 'pendiente'; limpiado_por/en y
--      revisado_por/en admiten NULL; comentario es NOT NULL DEFAULT ''.
--  S3. limpieza_eventos: columnas limpieza_id, coche_nombre, semana, accion,
--      autor, comentario, fecha (id y fecha con valor por defecto).
--  S4. fotos_caducadas() no recibe argumentos y devuelve filas o un array con las
--      rutas (se comprueba con ::text, vale cualquier forma). vaciar_fotos
--      recibe un text[].
--  S5. El preparado de datos inserta limpiezas y resultados con los triggers de
--      usuario desactivados (ALTER TABLE ... DISABLE TRIGGER USER) para fijar
--      limpiado_en antiguos; es la única forma de simular fotos de hace 100 días.
--  S6. pg_cron llama a preparar_semana_interna() (SECURITY DEFINER, sin EXECUTE
--      para PUBLIC, anon ni authenticated). Se prueba llamándola como dueño.
--      preparar_semana() exige en_limpieza() (si no, sin_permiso) y llama a la
--      interna.
--  S7. Un limpieza «enviada» o «aprobada» no puede volver a «pendiente» por el
--      empleado (si pudiera, saltaría la inmutabilidad de los resultados).
--  S8. Borrar directamente en storage.objects exige storage.allow_delete_query;
--      las pruebas lo activan para que decida la política y no ese freno.
--      Desde 20261216000000_limpieza_borrado_fotos.sql, el admin solo borra
--      fotos caducadas: C22 necesita esa migración aplicada.
--  S9. hacer_copia() guarda las rutas de las fotos como texto en
--      limpieza_resultados; «sin las fotos» se entiende como sin ficheros.
--  S10. «Hora de Ámsterdam»: el martes esperado es
--      date_trunc('week', now() AT TIME ZONE 'Europe/Amsterdam')::date + 1.
--      No se puede simular el reloj: la frontera de lunes a las 00:00 no se prueba.
--  S11. Al enviar, la foto de un punto con pide_foto tiene que existir en
--      storage.objects (bucket fotos-limpieza, name = ruta_foto) y vivir en la
--      carpeta <limpieza_id>/. Las rutas de las pruebas son
--      <limpieza_id>/<punto_id>.jpg y, antes de cada envío, el dueño inserta el
--      objeto (t_subir). Un envío rechazado por foto ausente da «incompleta».
--      Guardar un resultado con carpeta ajena da «foto_invalida» y con un punto
--      de otro coche, «sin_permiso» (los valida el trigger de resultados al
--      guardar, no al enviar).
--  S12. Los intentos «ya_revisada» (aprobar o rechazar una aprobada, o revisar
--      algo no enviado) y «no_pendiente» (aprobada a enviada) llegan al trigger:
--      se prueban con admin. Para el rol limpieza se acepta cualquier bloqueo
--      (RLS o trigger) salvo «reenviar con limpiado_por ajeno», que debe dar
--      «no_suya» (la política de UPDATE tiene que dejar llegar la fila al trigger).
--  S13. «cerrada»: se prueba como dueño (RLS no cuenta) con INSERT, UPDATE y
--      DELETE en limpieza_resultados de una aprobada. Con otros roles basta con
--      que quede bloqueado (la RLS puede filtrar antes que el trigger).
--  S14. La marca verdnatura.vaciar_fotos solo vale para resultados de limpiezas
--      aprobadas o rechazadas con limpiado_en de más de 90 días: con la marca
--      puesta, vaciar una foto reciente o de una enviada da «cerrada».
--  S15. Las 5 tablas nuevas no tienen ningún privilegio para anon y nadie
--      (ni authenticated) tiene TRUNCATE.
-- =============================================================================

BEGIN;

-- Los triggers SECURITY DEFINER leen storage.objects con los permisos de su dueño (postgres):
-- si postgres no tuviera BYPASSRLS, todos los envíos darían «incompleta». Se avisa al empezar.
DO $$
DECLARE b boolean;
BEGIN
  SELECT rolbypassrls INTO b FROM pg_roles WHERE rolname = 'postgres';
  RAISE NOTICE 'postgres rolbypassrls = %  (tiene que ser true; si no, los envíos con foto darán incompleta)', b;
END $$;

-- -----------------------------------------------------------------------------
-- Ayudas de prueba (desaparecen con el ROLLBACK)
-- -----------------------------------------------------------------------------

/** uuid fijos de los datos de prueba. */
CREATE FUNCTION public.t_id(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'admin1'  THEN '11111111-1111-4111-8111-111111111101'
    WHEN 'admin2'  THEN '11111111-1111-4111-8111-111111111102'
    WHEN 'limp'    THEN '11111111-1111-4111-8111-111111111103'
    WHEN 'equipo'  THEN '11111111-1111-4111-8111-111111111104'
    WHEN 'inact'   THEN '11111111-1111-4111-8111-111111111105'
    WHEN 'sinperfil' THEN '11111111-1111-4111-8111-111111111106'
    WHEN 'c1' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc01'
    WHEN 'c2' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc02'
    WHEN 'c3' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc03'
    WHEN 'c4' THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccc04'
    WHEN 'p1' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd01'
    WHEN 'p2' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd02'
    WHEN 'p3' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd03'
    WHEN 'p4' THEN 'dddddddd-dddd-4ddd-8ddd-dddddddddd04'
    WHEN 'La' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01'
    WHEN 'Lb' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee02'
    WHEN 'Lc' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee03'
    WHEN 'Ld' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee04'
    WHEN 'Lv1' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee11'
    WHEN 'Lv2' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee12'
    WHEN 'Lv3' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee13'
    WHEN 'Lv4' THEN 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee14'
    WHEN 'art' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01'
    WHEN 'exi' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02'
    WHEN 'zona' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01'
  END::uuid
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
    RAISE EXCEPTION 'FALLA [%]: la sentencia falló por otro motivo, no por la regla (contrato distinto de la ficha o prueba mal escrita): %. SQL: %', p_crit, r, p_sql;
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

/** Sentencia que no se espera que dé error de sintaxis o de nombre (lo demás, da igual). Devuelve el resultado. */
CREATE FUNCTION public.t_sano(p_crit text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text := public.t_intentar(p_sql); st text;
BEGIN
  st := split_part(r, ':', 2);
  IF r LIKE 'ERR:%' AND st LIKE '42%' AND st <> '42501' THEN
    RAISE EXCEPTION 'FALLA [%]: la prueba no encaja con el contrato (%). SQL: %', p_crit, r, p_sql;
  END IF;
  RETURN r;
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

/** La consulta tiene que devolver al menos p_min filas (control positivo: alguien sí ve los datos). */
CREATE FUNCTION public.t_ver_min(p_crit text, p_sql text, p_min bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  BEGIN
    n := public.t_cuenta(p_sql);
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'FALLA [%]: error al consultar (%): %. SQL: %', p_crit, SQLSTATE, SQLERRM, p_sql;
  END;
  IF n < p_min THEN
    RAISE EXCEPTION 'FALLA [%]: se esperaban al menos % fila(s) y hay %. SQL: %', p_crit, p_min, n, p_sql;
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

/** Marca todos los puntos activos de una limpieza (con foto donde se pide), con el rol actual. */
CREATE FUNCTION public.t_completar(p_l uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto)
  SELECT p_l, p.id, true, CASE WHEN p.pide_foto THEN p_l || '/' || p.id || '.jpg' END
  FROM public.limpiezas l
  JOIN public.limpieza_puntos p ON p.activo AND (p.coche_id IS NULL OR p.coche_id = l.coche_id)
  WHERE l.id = p_l
  ON CONFLICT (limpieza_id, punto_id) DO UPDATE SET hecho = true, ruta_foto = EXCLUDED.ruta_foto;
END $$;

/** ¿Sale esta ruta en fotos_caducadas()? (vale cualquier forma de devolver las rutas) */
CREATE FUNCTION public.t_en_caducadas(p_ruta text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE b boolean;
BEGIN
  EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.fotos_caducadas() f WHERE f::text LIKE ''%'' || $1 || ''%'')' INTO b USING p_ruta;
  RETURN b;
END $$;

/** Ruta de foto de la forma <limpieza_id>/<punto_id>.jpg (con las claves de t_id). */
CREATE FUNCTION public.t_ruta(p_limpieza text, p_punto text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT public.t_id(p_limpieza)::text || '/' || public.t_id(p_punto)::text || '.jpg'
$$;

/** Vuelve al dueño y quita el usuario simulado (como llamaría el cron o el panel de Supabase). */
CREATE FUNCTION public.t_dueno() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
END $$;

/** Como dueño: sube al bucket fotos-limpieza las fotos que citan los resultados de una limpieza (T1). */
CREATE FUNCTION public.t_subir(p_l uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO storage.objects (bucket_id, name)
  SELECT 'fotos-limpieza', ruta_foto FROM public.limpieza_resultados
  WHERE limpieza_id = p_l AND ruta_foto IS NOT NULL
  ON CONFLICT DO NOTHING
$$;

CREATE TABLE public.t_memoria (k text PRIMARY KEY, v bigint);

-- -----------------------------------------------------------------------------
-- Datos de prueba (como dueño de las tablas; RLS no cuenta aquí)
-- -----------------------------------------------------------------------------
RESET ROLE;

-- Las fechas fijas tienen que ser martes
SELECT public.t_exigir('PREP fechas martes',
  (SELECT bool_and(extract(isodow FROM d) = 2) FROM unnest(ARRAY['2026-01-06','2026-01-13','2026-10-06','2026-10-13','2027-03-02']::date[]) d),
  'alguna fecha fija de las pruebas no es martes');

-- Columnas que las versiones actuales de GoTrue esperan rellenas (instance_id, metadatos
-- y los tokens como cadena vacía, porque GoTrue no admite NULL en ellos). Sin contraseña
-- real: estos usuarios nunca inician sesión, solo se simula su uid.
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email, '', now(),
       '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
FROM (VALUES
  (public.t_id('admin1'), 'prueba-admin-1@example.invalid'),
  (public.t_id('admin2'), 'prueba-admin-2@example.invalid'),
  (public.t_id('limp'),   'prueba-limpieza@example.invalid'),
  (public.t_id('equipo'), 'prueba-equipo@example.invalid'),
  (public.t_id('inact'),  'prueba-inactivo@example.invalid')
) AS v (id, email);

INSERT INTO public.perfiles (id, nombre, email, rol, activo) VALUES
  (public.t_id('admin1'), 'Prueba admin 1', 'prueba-admin-1@example.invalid', 'admin', true),
  (public.t_id('admin2'), 'Prueba admin 2', 'prueba-admin-2@example.invalid', 'admin', true),
  (public.t_id('limp'),   'Prueba limpieza', 'prueba-limpieza@example.invalid', 'limpieza', true),
  (public.t_id('equipo'), 'Prueba equipo', 'prueba-equipo@example.invalid', 'equipo', true),
  (public.t_id('inact'),  'Prueba inactiva', 'prueba-inactivo@example.invalid', 'limpieza', false);
-- 'sinperfil' es un usuario autenticado sin fila en perfiles (no se crea nada)

-- Almacén de ejemplo (para comprobar que «limpieza» no lo ve y los demás sí)
INSERT INTO public.elementos_mapa (id, clave, nombre, tipo, x0, y0, x1, y1)
  VALUES (public.t_id('zona'), 'prueba-zona', 'Zona de prueba', 'area', 1, 1, 2, 2);
INSERT INTO public.articulos (id, nombre) VALUES (public.t_id('art'), 'Artículo de prueba');
INSERT INTO public.existencias (id, articulo_id, elemento_id, cantidad)
  VALUES (public.t_id('exi'), public.t_id('art'), public.t_id('zona'), 7);
-- (los triggers del almacén ya han escrito filas en historial)

-- Coches y puntos. Los puntos comunes que pudiera haber en la base real se
-- desactivan (dentro de esta transacción) para que «todo completo» dependa solo
-- de los puntos de prueba.
UPDATE public.limpieza_puntos SET activo = false WHERE coche_id IS NULL;
INSERT INTO public.coches (id, nombre, activo) VALUES
  (public.t_id('c1'), 'Coche prueba 1', true),
  (public.t_id('c2'), 'Coche prueba 2', true),
  (public.t_id('c3'), 'Coche prueba 3', true),
  (public.t_id('c4'), 'Coche prueba 4 (de baja)', false);
INSERT INTO public.limpieza_puntos (id, coche_id, nombre, pide_foto, orden, activo) VALUES
  (public.t_id('p1'), NULL, 'Asientos (prueba)', false, 1, true),
  (public.t_id('p2'), NULL, 'Cristales (prueba)', true, 2, true),
  (public.t_id('p3'), public.t_id('c1'), 'Maletero solo del coche 1 (prueba)', true, 3, true),
  (public.t_id('p4'), NULL, 'Punto desactivado (prueba)', true, 4, false);

-- Limpiezas de los flujos (como las crearía preparar_semana, pero en semanas fijas)
INSERT INTO public.limpiezas (id, coche_id, semana, estado) VALUES
  (public.t_id('La'), public.t_id('c1'), '2026-10-06', 'pendiente'),
  (public.t_id('Lb'), public.t_id('c2'), '2026-10-06', 'pendiente'),
  (public.t_id('Lc'), public.t_id('c1'), '2026-10-13', 'pendiente'),
  (public.t_id('Ld'), public.t_id('c2'), '2026-10-13', 'pendiente');  -- Ld: limpieza de pruebas de rechazo de envíos (T7)

-- Limpiezas antiguas para fotos_caducadas() y vaciar_fotos() (S5: sin triggers)
ALTER TABLE public.limpiezas DISABLE TRIGGER USER;
ALTER TABLE public.limpieza_resultados DISABLE TRIGGER USER;
INSERT INTO public.limpiezas (id, coche_id, semana, estado, limpiado_por, limpiado_en, revisado_por, revisado_en, comentario) VALUES
  (public.t_id('Lv1'), public.t_id('c1'), '2026-01-06', 'aprobada',  public.t_id('limp'), now() - interval '100 days', public.t_id('admin1'), now() - interval '99 days', ''),
  (public.t_id('Lv2'), public.t_id('c2'), '2026-01-06', 'rechazada', public.t_id('limp'), now() - interval '100 days', public.t_id('admin1'), now() - interval '99 days', 'Prueba: repetir'),
  (public.t_id('Lv3'), public.t_id('c1'), '2026-01-13', 'enviada',   public.t_id('limp'), now() - interval '100 days', NULL, NULL, ''),
  (public.t_id('Lv4'), public.t_id('c2'), '2026-01-13', 'aprobada',  public.t_id('limp'), now() - interval '10 days',  public.t_id('admin1'), now() - interval '9 days', '');
INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto) VALUES
  (public.t_id('Lv1'), public.t_id('p2'), true, 'prueba/vencida-aprobada.jpg'),
  (public.t_id('Lv2'), public.t_id('p2'), true, 'prueba/vencida-rechazada.jpg'),
  (public.t_id('Lv3'), public.t_id('p2'), true, 'prueba/vencida-enviada.jpg'),
  (public.t_id('Lv4'), public.t_id('p2'), true, 'prueba/reciente.jpg');
ALTER TABLE public.limpiezas ENABLE TRIGGER USER;
ALTER TABLE public.limpieza_resultados ENABLE TRIGGER USER;

-- Fotos de prueba en los buckets (S8: permitir borrar por SQL para que decida la política)
SELECT set_config('storage.allow_delete_query', 'true', true);
-- foto-a es de hoy y foto-b de hace 91 días: el admin solo puede borrar la segunda (C22)
INSERT INTO storage.objects (bucket_id, name, created_at) VALUES
  ('fotos-limpieza', 'prueba/foto-a.jpg', now()),
  ('fotos-limpieza', 'prueba/foto-b.jpg', now() - interval '91 days'),
  ('fotos-articulos', 'prueba/foto-articulo.jpg', now());

SELECT public.t_exigir('PREP estado inicial',
  (SELECT count(*) FROM public.limpiezas WHERE id IN (public.t_id('La'), public.t_id('Lb'), public.t_id('Lc')) AND estado = 'pendiente') = 3
  AND (SELECT count(*) FROM public.historial) > 0,
  'los datos de prueba no se han creado como se esperaba');

-- =============================================================================
-- ESTRUCTURA (como dueño)
-- =============================================================================

-- Criterio C02: perfiles.rol admite admin, equipo y limpieza y rechaza cualquier otro valor.
-- Esperado: los tres roles ya se han insertado arriba; cualquier otro valor da check_violation (23514).
DO $$
BEGIN
  PERFORM public.t_exigir('C02 los tres roles existen',
    (SELECT array_agg(rol ORDER BY rol) FROM public.perfiles WHERE id IN (public.t_id('admin1'), public.t_id('limp'), public.t_id('equipo'))) = ARRAY['admin','equipo','limpieza']::text[],
    'no se han podido guardar admin, equipo y limpieza');
  PERFORM public.t_error_con('C02 rol inventado', format('UPDATE public.perfiles SET rol = %L WHERE id = %L', 'superadmin', public.t_id('equipo')), ARRAY['23514']);
  PERFORM public.t_error_con('C02 rol vacío', format('UPDATE public.perfiles SET rol = %L WHERE id = %L', '', public.t_id('equipo')), ARRAY['23514']);
  PERFORM public.t_error_con('C02 rol con otra capitalización', format('UPDATE public.perfiles SET rol = %L WHERE id = %L', 'Limpieza', public.t_id('equipo')), ARRAY['23514']);
END $$;

-- Criterio C07: limpiezas rechaza una semana que no sea martes y un segundo registro del mismo coche en la misma semana.
-- Esperado: lunes, miércoles y domingo fallan (check_violation o error de regla); duplicado da unique_violation (23505); un estado inventado falla.
DO $$
DECLARE d text;
BEGIN
  FOREACH d IN ARRAY ARRAY['2027-03-01', '2027-03-03', '2027-03-07'] LOOP
    PERFORM public.t_error_con('C07 semana ' || d || ' no es martes',
      format('INSERT INTO public.limpiezas (coche_id, semana) VALUES (%L, %L)', public.t_id('c4'), d), ARRAY['23514', 'P0001']);
  END LOOP;
  PERFORM public.t_error_con('C07 mismo coche y semana',
    format('INSERT INTO public.limpiezas (coche_id, semana) VALUES (%L, %L)', public.t_id('c1'), '2026-10-06'), ARRAY['23505']);
  PERFORM public.t_error_con('C07 estado inventado',
    format('INSERT INTO public.limpiezas (coche_id, semana, estado) VALUES (%L, %L, %L)', public.t_id('c4'), '2027-03-02', 'archivada'), ARRAY['23514', 'P0001']);
END $$;

-- Criterio C21: la tabla historial, su CHECK y su política quedan como están.
-- Esperado: el CHECK de tipo sigue siendo stock/articulo/mapa; una sola política de lectura con es_usuario().
DO $$
DECLARE def text;
BEGIN
  SELECT string_agg(pg_get_constraintdef(oid), ' ') INTO def FROM pg_constraint WHERE conrelid = 'public.historial'::regclass AND contype = 'c';
  PERFORM public.t_exigir('C21 CHECK de historial intacto',
    def LIKE '%stock%' AND def LIKE '%articulo%' AND def LIKE '%mapa%' AND def NOT ILIKE '%limpieza%', 'CHECK actual: ' || coalesce(def, 'ninguno'));
  PERFORM public.t_exigir('C21 una sola política en historial, de lectura con es_usuario()',
    (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'historial') = 1
    AND (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'historial' AND cmd = 'SELECT' AND qual LIKE '%es_usuario%') = 1,
    'las políticas de historial han cambiado');
END $$;

-- Criterio C22: bucket fotos-limpieza privado, 10 MB, solo jpeg y webp; lee en_limpieza(), sube limpieza o admin, borra solo admin y no hay política de UPDATE.
-- Esperado: configuración exacta y políticas de SELECT, INSERT y DELETE sobre el bucket, ninguna de UPDATE ni de «ALL».
DO $$
DECLARE b record;
BEGIN
  SELECT * INTO b FROM storage.buckets WHERE id = 'fotos-limpieza';
  PERFORM public.t_exigir('C22 existe el bucket', b.id IS NOT NULL, 'no existe el bucket fotos-limpieza');
  PERFORM public.t_exigir('C22 bucket privado', b.public IS FALSE, 'el bucket es público');
  PERFORM public.t_exigir('C22 límite de 10 MB', b.file_size_limit = 10485760, 'file_size_limit = ' || coalesce(b.file_size_limit::text, 'NULL'));
  PERFORM public.t_exigir('C22 solo jpeg y webp',
    (SELECT array_agg(m ORDER BY m) FROM unnest(b.allowed_mime_types) m) = ARRAY['image/jpeg', 'image/webp']::text[],
    'tipos permitidos: ' || coalesce(b.allowed_mime_types::text, 'NULL'));
  PERFORM public.t_exigir('C22 políticas SELECT, INSERT y DELETE',
    (SELECT array_agg(DISTINCT cmd ORDER BY cmd) FROM pg_policies
       WHERE schemaname = 'storage' AND tablename = 'objects' AND (qual LIKE '%fotos-limpieza%' OR with_check LIKE '%fotos-limpieza%'))
      = ARRAY['DELETE', 'INSERT', 'SELECT']::text[],
    'comandos con política sobre fotos-limpieza (no debe haber UPDATE ni ALL): ' ||
      coalesce((SELECT string_agg(DISTINCT cmd, ',') FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND (qual LIKE '%fotos-limpieza%' OR with_check LIKE '%fotos-limpieza%')), 'ninguno'));
END $$;

-- Criterio C25: limpiezas y limpieza_resultados están en la publicación de tiempo real.
-- Esperado: las dos tablas en supabase_realtime.
SELECT public.t_exigir('C25 tiempo real',
  (SELECT count(*) FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename IN ('limpiezas', 'limpieza_resultados')) = 2,
  'faltan tablas en la publicación supabase_realtime');

-- Criterio C19: hay un trabajo de pg_cron programado para los martes que llama a preparar_semana().
-- Esperado: el trabajo activo «preparar-semana-limpieza» con comando exacto «SELECT public.preparar_semana_interna()» y día de la semana 2 (o TUE).
SELECT public.t_exigir('C19 pg_cron los martes',
  (SELECT count(*) FROM cron.job
     WHERE jobname = 'preparar-semana-limpieza' AND command = 'SELECT public.preparar_semana_interna()' AND active
       AND split_part(btrim(schedule), ' ', 5) ~* '^(2|tue)') >= 1,
  'trabajos que llaman a preparar_semana: ' || coalesce((SELECT string_agg(schedule || ' -> ' || command, ' | ') FROM cron.job WHERE command ILIKE '%preparar_semana%'), 'ninguno'));

-- Criterio C17 (estructura): preparar_semana() es SECURITY DEFINER, comprueba en_limpieza() dentro y anon no puede ejecutarla.
-- Esperado: prosecdef, el código menciona en_limpieza, anon sin EXECUTE; authenticated sí puede (la comprobación va dentro).
SELECT public.t_exigir('C17 preparar_semana SECURITY DEFINER',
  (SELECT prosecdef FROM pg_proc WHERE oid = 'public.preparar_semana()'::regprocedure), 'no es SECURITY DEFINER');
SELECT public.t_exigir('C17 preparar_semana comprueba en_limpieza() dentro',
  (SELECT prosrc FROM pg_proc WHERE oid = 'public.preparar_semana()'::regprocedure) ILIKE '%en_limpieza%', 'el cuerpo no llama a en_limpieza()');
SELECT public.t_exigir('C17 anon sin EXECUTE en preparar_semana',
  NOT has_function_privilege('anon', 'public.preparar_semana()', 'EXECUTE'), 'anon puede ejecutarla');
SELECT public.t_exigir('C17 authenticated con EXECUTE en preparar_semana',
  has_function_privilege('authenticated', 'public.preparar_semana()', 'EXECUTE'), 'authenticated no puede ejecutarla (la app no podría llamarla al abrir la sección)');

SELECT public.t_exigir('C17 preparar_semana llama a la interna',
  (SELECT prosrc FROM pg_proc WHERE oid = 'public.preparar_semana()'::regprocedure) ILIKE '%preparar_semana_interna%', 'preparar_semana() no llama a preparar_semana_interna()');

-- Criterio S6 (estructura): preparar_semana_interna() es SECURITY DEFINER y no tiene EXECUTE para PUBLIC, anon ni authenticated; solo la llama el cron.
SELECT public.t_exigir('S6 preparar_semana_interna SECURITY DEFINER',
  (SELECT prosecdef FROM pg_proc WHERE oid = 'public.preparar_semana_interna()'::regprocedure), 'no es SECURITY DEFINER');
SELECT public.t_exigir('S6 interna sin EXECUTE para PUBLIC',
  NOT EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = 'public.preparar_semana_interna()'::regprocedure AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'),
  'PUBLIC puede ejecutar preparar_semana_interna()');
SELECT public.t_exigir('S6 interna sin EXECUTE para anon ni authenticated',
  NOT has_function_privilege('anon', 'public.preparar_semana_interna()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.preparar_semana_interna()', 'EXECUTE'),
  'anon o authenticated pueden ejecutar preparar_semana_interna()');

-- Criterio C24 (estructura): vaciar_fotos es SECURITY DEFINER.
SELECT public.t_exigir('C24 vaciar_fotos SECURITY DEFINER',
  (SELECT prosecdef FROM pg_proc WHERE oid = 'public.vaciar_fotos(text[])'::regprocedure), 'no es SECURITY DEFINER');

-- =============================================================================
-- FUNCIONES DE ROL
-- =============================================================================

-- Criterio: es_usuario() = activo y admin o equipo; en_limpieza() = activo y admin o limpieza.
-- Esperado: admin (true, true), equipo (true, false), limpieza (false, true), limpieza inactiva y usuario sin perfil (false, false).
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_exigir('ROL admin1', public.es_usuario() AND public.en_limpieza(), 'admin debe pasar es_usuario() y en_limpieza()');
SELECT public.t_como(public.t_id('equipo'));
SELECT public.t_exigir('ROL equipo', public.es_usuario() AND NOT public.en_limpieza(), 'equipo: es_usuario sí, en_limpieza no');
SELECT public.t_como(public.t_id('limp'));
SELECT public.t_exigir('ROL limpieza', NOT public.es_usuario() AND public.en_limpieza(), 'limpieza: es_usuario no, en_limpieza sí');
SELECT public.t_como(public.t_id('inact'));
SELECT public.t_exigir('ROL limpieza inactiva', NOT public.es_usuario() AND NOT public.en_limpieza(), 'una cuenta inactiva no debe pasar ninguna');
SELECT public.t_como(public.t_id('sinperfil'));
SELECT public.t_exigir('ROL sin perfil', NOT public.es_usuario() AND NOT public.en_limpieza(), 'sin perfil no debe pasar ninguna');
RESET ROLE;

-- =============================================================================
-- C03: el rol limpieza no ve ni escribe el almacén
-- =============================================================================
-- Criterio C03: dado un usuario limpieza, cuando consulta articulos, existencias, elementos_mapa, historial o el bucket fotos-articulos, no obtiene filas ni puede escribir.
-- Esperado: 0 filas en todo y toda escritura bloqueada; el equipo y el admin sí ven (control positivo).
-- La base real ya tiene datos (fotos de artículos, zonas): se cuentan antes y se comparan después.
SELECT public.t_dueno();
INSERT INTO public.t_memoria (k, v) VALUES
  ('c03_zonas', (SELECT count(*) FROM public.elementos_mapa)),
  ('c03_fotos', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'fotos-articulos')),
  ('c03_articulos', (SELECT count(*) FROM public.articulos)),
  ('c03_existencias', (SELECT count(*) FROM public.existencias)),
  ('c03_historial', (SELECT count(*) FROM public.historial));
SELECT public.t_como(public.t_id('equipo'));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['articulos', 'existencias', 'elementos_mapa', 'historial'] LOOP
    PERFORM public.t_ver_min('C03 control: equipo ve ' || t, format('SELECT 1 FROM public.%I', t), 1);
  END LOOP;
  PERFORM public.t_ver_min('C03 control: equipo ve fotos-articulos', $f$SELECT 1 FROM storage.objects WHERE bucket_id = 'fotos-articulos'$f$, 1);
END $$;

SELECT public.t_como(public.t_id('limp'));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['articulos', 'existencias', 'elementos_mapa', 'historial'] LOOP
    PERFORM public.t_ver('C03 limpieza no ve ' || t, format('SELECT 1 FROM public.%I', t), 0);
  END LOOP;
  PERFORM public.t_ver('C03 limpieza no ve fotos-articulos', $f$SELECT 1 FROM storage.objects WHERE bucket_id = 'fotos-articulos'$f$, 0);

  PERFORM public.t_no('C03 limpieza no crea artículos', $f$INSERT INTO public.articulos (nombre) VALUES ('Intruso de prueba')$f$);
  PERFORM public.t_no('C03 limpieza no cambia artículos', format('UPDATE public.articulos SET nombre = %L WHERE id = %L', 'Cambiado', public.t_id('art')));
  PERFORM public.t_no('C03 limpieza no borra artículos', format('DELETE FROM public.articulos WHERE id = %L', public.t_id('art')));
  PERFORM public.t_no('C03 limpieza no crea existencias', format('INSERT INTO public.existencias (articulo_id, cantidad) VALUES (%L, 1)', public.t_id('art')));
  PERFORM public.t_no('C03 limpieza no cambia existencias', format('UPDATE public.existencias SET cantidad = 99 WHERE id = %L', public.t_id('exi')));
  PERFORM public.t_no('C03 limpieza no borra existencias', format('DELETE FROM public.existencias WHERE id = %L', public.t_id('exi')));
  PERFORM public.t_no('C03 limpieza no crea zonas del mapa', $f$INSERT INTO public.elementos_mapa (clave, nombre, tipo, x0, y0, x1, y1) VALUES ('prueba-intruso', 'Intruso', 'area', 5, 5, 6, 6)$f$);
  PERFORM public.t_no('C03 limpieza no cambia el mapa', format('UPDATE public.elementos_mapa SET nombre = %L WHERE id = %L', 'Cambiada', public.t_id('zona')));
  PERFORM public.t_no('C03 limpieza no borra del mapa', format('DELETE FROM public.elementos_mapa WHERE id = %L', public.t_id('zona')));
  PERFORM public.t_no('C03 limpieza no escribe en historial', $f$INSERT INTO public.historial (tipo, accion) VALUES ('stock', 'alta')$f$);
  PERFORM public.t_no('C03 limpieza no borra historial', 'DELETE FROM public.historial');
  PERFORM public.t_no('C03 limpieza no sube a fotos-articulos', $f$INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos-articulos', 'prueba/intruso.jpg')$f$);
  PERFORM public.t_no('C03 limpieza no borra fotos-articulos', $f$DELETE FROM storage.objects WHERE bucket_id = 'fotos-articulos'$f$);
  -- ajustar_existencia() va con los permisos de quien llama: no debe cambiar nada
  PERFORM public.t_sano('C03 ajustar_existencia', format('SELECT public.ajustar_existencia(%L, 5)', public.t_id('exi')));
END $$;
RESET ROLE;
SELECT public.t_exigir('C03 el almacén sigue igual',
  (SELECT cantidad FROM public.existencias WHERE id = public.t_id('exi')) = 7
  AND (SELECT nombre FROM public.articulos WHERE id = public.t_id('art')) = 'Artículo de prueba'
  AND (SELECT count(*) FROM public.elementos_mapa) = (SELECT v FROM public.t_memoria WHERE k = 'c03_zonas')
  AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'fotos-articulos') = (SELECT v FROM public.t_memoria WHERE k = 'c03_fotos')
  AND (SELECT count(*) FROM public.articulos) = (SELECT v FROM public.t_memoria WHERE k = 'c03_articulos')
  AND (SELECT count(*) FROM public.existencias) = (SELECT v FROM public.t_memoria WHERE k = 'c03_existencias')
  AND (SELECT count(*) FROM public.historial) = (SELECT v FROM public.t_memoria WHERE k = 'c03_historial'),
  'algún dato del almacén cambió por la acción de limpieza: cantidad ' || (SELECT cantidad FROM public.existencias WHERE id = public.t_id('exi'))
  || ', zonas ' || (SELECT count(*) FROM public.elementos_mapa) || '/' || (SELECT v FROM public.t_memoria WHERE k = 'c03_zonas')
  || ', fotos ' || (SELECT count(*) FROM storage.objects WHERE bucket_id = 'fotos-articulos') || '/' || (SELECT v FROM public.t_memoria WHERE k = 'c03_fotos')
  || ', artículos ' || (SELECT count(*) FROM public.articulos) || '/' || (SELECT v FROM public.t_memoria WHERE k = 'c03_articulos')
  || ', existencias ' || (SELECT count(*) FROM public.existencias) || '/' || (SELECT v FROM public.t_memoria WHERE k = 'c03_existencias')
  || ', historial ' || (SELECT count(*) FROM public.historial) || '/' || (SELECT v FROM public.t_memoria WHERE k = 'c03_historial'));

-- =============================================================================
-- C04: perfiles
-- =============================================================================
-- Criterio C04: dado un usuario limpieza, cuando consulta perfiles, solo ve su propio perfil.
-- Esperado: 1 fila, la suya; no puede cambiarse el rol ni tocar otros perfiles. Admin y equipo ven todos (control).
SELECT public.t_como(public.t_id('limp'));
DO $$
BEGIN
  PERFORM public.t_ver('C04 limpieza ve 1 perfil', 'SELECT 1 FROM public.perfiles', 1);
  PERFORM public.t_ver('C04 limpieza ve el suyo', format('SELECT 1 FROM public.perfiles WHERE id = %L', public.t_id('limp')), 1);
  PERFORM public.t_no('C04 limpieza no se sube el rol', format('UPDATE public.perfiles SET rol = %L WHERE id = %L', 'admin', public.t_id('limp')));
  PERFORM public.t_no('C04 limpieza no toca otros perfiles', format('UPDATE public.perfiles SET nombre = %L WHERE id = %L', 'Cambiado', public.t_id('equipo')));
END $$;
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_ver_min('C04 control: admin ve todos los perfiles', 'SELECT 1 FROM public.perfiles', 5);
SELECT public.t_como(public.t_id('equipo'));
SELECT public.t_ver_min('C04 control: equipo ve todos los perfiles', 'SELECT 1 FROM public.perfiles', 5);
RESET ROLE;
SELECT public.t_exigir('C04 los perfiles no cambiaron',
  (SELECT rol FROM public.perfiles WHERE id = public.t_id('limp')) = 'limpieza'
  AND (SELECT nombre FROM public.perfiles WHERE id = public.t_id('equipo')) = 'Prueba equipo',
  'un perfil cambió por la acción de limpieza');

-- =============================================================================
-- Lectura de Limpieza por rol y gestión de coches y puntos
-- =============================================================================
-- Criterio (sección 5): admin y limpieza ven coches, puntos y limpiezas; una cuenta inactiva o sin perfil, no.
-- Esperado: 4 coches y 4 puntos de prueba y 5 limpiezas de prueba para admin y limpieza; 0 para inactiva y sin perfil.
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_ver('LEC admin ve coches', format('SELECT 1 FROM public.coches WHERE id IN (%L, %L, %L, %L)', public.t_id('c1'), public.t_id('c2'), public.t_id('c3'), public.t_id('c4')), 4);
SELECT public.t_ver('LEC admin ve puntos', format('SELECT 1 FROM public.limpieza_puntos WHERE id IN (%L, %L, %L, %L)', public.t_id('p1'), public.t_id('p2'), public.t_id('p3'), public.t_id('p4')), 4);
SELECT public.t_ver('LEC admin ve limpiezas', 'SELECT 1 FROM public.limpiezas WHERE coche_id IN (SELECT id FROM public.coches WHERE nombre LIKE ''Coche prueba%'')', 8);
SELECT public.t_como(public.t_id('limp'));
SELECT public.t_ver('LEC limpieza ve coches', format('SELECT 1 FROM public.coches WHERE id IN (%L, %L, %L, %L)', public.t_id('c1'), public.t_id('c2'), public.t_id('c3'), public.t_id('c4')), 4);
SELECT public.t_ver('LEC limpieza ve puntos', format('SELECT 1 FROM public.limpieza_puntos WHERE id IN (%L, %L, %L, %L)', public.t_id('p1'), public.t_id('p2'), public.t_id('p3'), public.t_id('p4')), 4);
SELECT public.t_ver('LEC limpieza ve limpiezas', 'SELECT 1 FROM public.limpiezas WHERE coche_id IN (SELECT id FROM public.coches WHERE nombre LIKE ''Coche prueba%'')', 8);
SELECT public.t_como(public.t_id('inact'));
SELECT public.t_ver('LEC inactiva no ve coches', 'SELECT 1 FROM public.coches', 0);
SELECT public.t_ver('LEC inactiva no ve limpiezas', 'SELECT 1 FROM public.limpiezas', 0);
SELECT public.t_como(public.t_id('sinperfil'));
SELECT public.t_ver('LEC sin perfil no ve coches', 'SELECT 1 FROM public.coches', 0);
SELECT public.t_ver('LEC sin perfil no ve limpiezas', 'SELECT 1 FROM public.limpiezas', 0);
SELECT public.t_como(NULL, 'anon');
SELECT public.t_no('LEC anon no lee coches', 'SELECT 1 FROM public.coches');
RESET ROLE;

-- Criterio (sección 5): solo el admin da de alta, edita y da de baja coches y puntos.
-- Esperado: el admin puede; limpieza no.
SELECT public.t_como(public.t_id('limp'));
DO $$
BEGIN
  PERFORM public.t_no('GES limpieza no crea coches', $f$INSERT INTO public.coches (nombre) VALUES ('Coche intruso')$f$);
  PERFORM public.t_no('GES limpieza no edita coches', format('UPDATE public.coches SET nombre = %L WHERE id = %L', 'Cambiado', public.t_id('c1')));
  PERFORM public.t_no('GES limpieza no da de baja coches', format('UPDATE public.coches SET activo = false WHERE id = %L', public.t_id('c1')));
  PERFORM public.t_no('GES limpieza no crea puntos', $f$INSERT INTO public.limpieza_puntos (nombre, pide_foto) VALUES ('Punto intruso', false)$f$);
  PERFORM public.t_no('GES limpieza no edita puntos', format('UPDATE public.limpieza_puntos SET pide_foto = false WHERE id = %L', public.t_id('p2')));
END $$;
SELECT public.t_como(public.t_id('admin1'));
DO $$
BEGIN
  PERFORM public.t_ok('GES admin crea coche', $f$INSERT INTO public.coches (nombre) VALUES ('Coche prueba 5')$f$);
  PERFORM public.t_ok('GES admin edita coche', $f$UPDATE public.coches SET nombre = 'Coche prueba 5 editado' WHERE nombre = 'Coche prueba 5'$f$);
  PERFORM public.t_ok('GES admin da de baja coche', $f$UPDATE public.coches SET activo = false WHERE nombre = 'Coche prueba 5 editado'$f$);
  PERFORM public.t_ok('GES admin crea punto', format('INSERT INTO public.limpieza_puntos (coche_id, nombre, pide_foto, activo) VALUES (%L, %L, true, false)', public.t_id('c4'), 'Punto prueba 5'));
END $$;
RESET ROLE;
SELECT public.t_exigir('GES nada de limpieza cambió',
  (SELECT nombre FROM public.coches WHERE id = public.t_id('c1')) = 'Coche prueba 1'
  AND (SELECT activo FROM public.coches WHERE id = public.t_id('c1'))
  AND (SELECT pide_foto FROM public.limpieza_puntos WHERE id = public.t_id('p2')),
  'limpieza cambió coches o puntos');

-- =============================================================================
-- C08: nadie inserta ni borra limpiezas desde la app
-- =============================================================================
-- Criterio C08: ningún rol puede insertar ni borrar en limpiezas desde la app; solo preparar_semana() crea filas.
-- Esperado: admin, limpieza y equipo reciben bloqueo al insertar (martes válido) y al borrar; las filas siguen ahí.
DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['admin1', 'admin2', 'limp', 'equipo'] LOOP
    PERFORM public.t_como(public.t_id(rol));
    PERFORM public.t_no('C08 ' || rol || ' no inserta limpiezas',
      format('INSERT INTO public.limpiezas (coche_id, semana) VALUES (%L, %L)', public.t_id('c3'), '2027-03-02'));
    PERFORM public.t_no('C08 ' || rol || ' no borra limpiezas',
      format('DELETE FROM public.limpiezas WHERE id = %L', public.t_id('Lb')));
  END LOOP;
  RESET ROLE;
END $$;
SELECT public.t_exigir('C08 las limpiezas siguen',
  (SELECT count(*) FROM public.limpiezas WHERE coche_id IN (SELECT id FROM public.coches WHERE nombre LIKE 'Coche prueba%')) = 8
  AND NOT EXISTS (SELECT 1 FROM public.limpiezas WHERE coche_id = public.t_id('c3')),
  'alguien insertó o borró limpiezas');

-- =============================================================================
-- FLUJO 1 (La, coche 1, empleado de limpieza): envío incompleto, completo, y datos puestos por la BD
-- =============================================================================
-- Criterio C09: una limpieza pendiente con algún punto activo sin marcar o sin la foto obligatoria no pasa a enviada, con un mensaje claro.
-- Esperado: seis variantes de «incompleto» (falta una fila; punto no hecho; foto obligatoria vacía en cada uno de los dos puntos con foto) se rechazan con mensaje de regla; sigue pendiente y sin evento. Todos con HINT «incompleta».
-- T1: las fotos viven en <limpieza_id>/<punto_id>.jpg y el dueño las sube antes (los objetos existen: lo que falla es el punto, no el objeto).
SELECT public.t_dueno();
INSERT INTO storage.objects (bucket_id, name) VALUES
  ('fotos-limpieza', public.t_ruta('La', 'p2')),
  ('fotos-limpieza', public.t_ruta('La', 'p3'));
SELECT public.t_como(public.t_id('limp'));
DO $$
DECLARE la uuid := public.t_id('La'); enviar text; m text; d text;
BEGIN
  enviar := format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', la);
  PERFORM public.t_err('C09 sin ningún resultado', enviar, 'incompleta');
  BEGIN
    EXECUTE enviar;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS m = MESSAGE_TEXT, d = PG_EXCEPTION_DETAIL;
  END;
  PERFORM public.t_exigir('C09 el mensaje de incompleta lista los puntos que faltan',
    m LIKE '%Asientos (prueba)%' AND m LIKE '%Cristales (prueba)%' AND m LIKE '%Maletero solo del coche 1 (prueba)%', 'mensaje: ' || coalesce(m, 'NULL'));
  PERFORM public.t_exigir('C09 el DETAIL de incompleta también lista los puntos',
    d LIKE '%Asientos (prueba)%' AND d LIKE '%Cristales (prueba)%' AND d LIKE '%Maletero solo del coche 1 (prueba)%', 'detail: ' || coalesce(d, 'NULL'));

  PERFORM public.t_ok('C09 marcar un punto sin foto', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho) VALUES (%L, %L, true)', la, public.t_id('p1')));
  PERFORM public.t_ok('C09 marcar un punto con foto', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto) VALUES (%L, %L, true, %L)', la, public.t_id('p2'), public.t_ruta('La', 'p2')));
  PERFORM public.t_err('C09 falta el punto propio del coche (sin fila)', enviar, 'incompleta');

  PERFORM public.t_ok('C09 punto propio no hecho', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto) VALUES (%L, %L, false, %L)', la, public.t_id('p3'), public.t_ruta('La', 'p3')));
  PERFORM public.t_err('C09 un punto sin hacer', enviar, 'incompleta');

  PERFORM public.t_ok('C09 hecho pero sin foto', format('UPDATE public.limpieza_resultados SET hecho = true, ruta_foto = NULL WHERE limpieza_id = %L AND punto_id = %L', la, public.t_id('p3')));
  PERFORM public.t_err('C09 falta la foto obligatoria del punto propio', enviar, 'incompleta');

  PERFORM public.t_ok('C09 se arregla p3 y se rompe p2', format('UPDATE public.limpieza_resultados SET ruta_foto = %L WHERE limpieza_id = %L AND punto_id = %L', public.t_ruta('La', 'p3'), la, public.t_id('p3')));
  PERFORM public.t_ok('C09 p2 sin foto', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L AND punto_id = %L', la, public.t_id('p2')));
  PERFORM public.t_err('C09 falta la foto obligatoria del punto común', enviar, 'incompleta');

  PERFORM public.t_ok('C09 se arregla p2 y se desmarca p1', format('UPDATE public.limpieza_resultados SET ruta_foto = %L WHERE limpieza_id = %L AND punto_id = %L', public.t_ruta('La', 'p2'), la, public.t_id('p2')));
  PERFORM public.t_ok('C09 p1 sin hacer', format('UPDATE public.limpieza_resultados SET hecho = false WHERE limpieza_id = %L AND punto_id = %L', la, public.t_id('p1')));
  PERFORM public.t_err('C09 punto común sin hacer', enviar, 'incompleta');
END $$;
RESET ROLE;
SELECT public.t_exigir('C09 sigue pendiente y sin eventos',
  (SELECT estado FROM public.limpiezas WHERE id = public.t_id('La')) = 'pendiente'
  AND (SELECT limpiado_por FROM public.limpiezas WHERE id = public.t_id('La')) IS NULL
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('La')) = 0,
  'los envíos rechazados dejaron rastro (estado, limpiado_por o eventos)');

-- Criterio C10: dada una limpieza completa, cuando el empleado la envía, pasa a enviada y limpiado_por y limpiado_en los pone la base de datos, no el cliente.
-- Esperado: el envío funciona (el punto desactivado p4 no cuenta); aunque el cliente mande limpiado_por de otro, una fecha antigua y revisado_*, el resultado es limpiado_por = empleado, limpiado_en = ahora y revisado_* vacío. Si la BD prefiere rechazar el intento de suplantación, vale: se reenvía limpio.
SELECT public.t_como(public.t_id('limp'));
DO $$
DECLARE la uuid := public.t_id('La'); r text; v text;
BEGIN
  PERFORM public.t_ok('C10 p1 hecho otra vez', format('UPDATE public.limpieza_resultados SET hecho = true WHERE limpieza_id = %L AND punto_id = %L', la, public.t_id('p1')));
  r := public.t_sano('C10 envío con suplantación', format(
    'UPDATE public.limpiezas SET estado = %L, limpiado_por = %L, limpiado_en = %L, revisado_por = %L, revisado_en = now(), comentario = %L WHERE id = %L',
    'enviada', public.t_id('admin2'), '2000-01-01', public.t_id('admin2'), 'suplantado', la));
  SELECT estado INTO v FROM public.limpiezas WHERE id = la;
  IF v <> 'enviada' THEN
    RAISE NOTICE 'C10: la BD rechazó los campos suplantados (%); se envía sin ellos', r;
    PERFORM public.t_ok('C10 envío limpio', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', la));
  END IF;
END $$;
RESET ROLE;
SELECT public.t_exigir('C10 estado enviada',
  (SELECT estado FROM public.limpiezas WHERE id = public.t_id('La')) = 'enviada', 'La no quedó enviada');
SELECT public.t_exigir('C10 limpiado_por lo pone la BD',
  (SELECT limpiado_por FROM public.limpiezas WHERE id = public.t_id('La')) = public.t_id('limp'),
  'limpiado_por = ' || coalesce((SELECT limpiado_por::text FROM public.limpiezas WHERE id = public.t_id('La')), 'NULL'));
SELECT public.t_exigir('C10 limpiado_en lo pone la BD',
  (SELECT abs(extract(epoch FROM (limpiado_en - now()))) < 60 FROM public.limpiezas WHERE id = public.t_id('La')),
  'limpiado_en = ' || coalesce((SELECT limpiado_en::text FROM public.limpiezas WHERE id = public.t_id('La')), 'NULL'));
SELECT public.t_exigir('C10 revisado_* sigue vacío al enviar',
  (SELECT revisado_por IS NULL AND revisado_en IS NULL FROM public.limpiezas WHERE id = public.t_id('La')),
  'el cliente consiguió rellenar revisado_por o revisado_en al enviar');

-- Criterio C20 (envío): limpieza_eventos guarda una fila al enviar, con el autor de autor_peticion().
-- Esperado: exactamente una fila «enviada» de La, autor «Prueba limpieza», coche y semana copiados; los intentos rechazados no escriben nada.
SELECT public.t_exigir('C20 evento al enviar La',
  (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('La')) = 1
  AND (SELECT count(*) FROM public.limpieza_eventos
        WHERE limpieza_id = public.t_id('La') AND accion = 'enviada' AND autor = 'Prueba limpieza'
          AND coche_nombre = 'Coche prueba 1' AND semana = '2026-10-06') = 1,
  'eventos de La: ' || coalesce((SELECT string_agg(accion || '/' || autor || '/' || coche_nombre || '/' || semana, ' | ') FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('La')), 'ninguno'));

-- Criterio C12 y C13: el empleado no aprueba ni rechaza, y una limpieza enviada no admite cambios de resultados (admin incluido).
-- Esperado: todo bloqueado y La sigue enviada con sus 3 resultados intactos.
SELECT public.t_como(public.t_id('limp'));
DO $$
DECLARE la uuid := public.t_id('La');
BEGIN
  PERFORM public.t_no('C12 limpieza no aprueba (ni la suya)', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'aprobada', la));
  PERFORM public.t_no('C12 limpieza no rechaza (ni la suya)', format('UPDATE public.limpiezas SET estado = %L, comentario = %L WHERE id = %L', 'rechazada', 'no vale', la));
  PERFORM public.t_no('S7 limpieza no reabre una enviada', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'pendiente', la));
  PERFORM public.t_no('C13 limpieza no añade resultados a una enviada', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho) VALUES (%L, %L, true)', la, public.t_id('p4')));
  PERFORM public.t_no('C13 limpieza no cambia resultados de una enviada', format('UPDATE public.limpieza_resultados SET hecho = false WHERE limpieza_id = %L AND punto_id = %L', la, public.t_id('p1')));
  PERFORM public.t_no('C13 limpieza no cambia la foto de una enviada', format('UPDATE public.limpieza_resultados SET ruta_foto = %L WHERE limpieza_id = %L AND punto_id = %L', 'prueba/otra.jpg', la, public.t_id('p2')));
  PERFORM public.t_no('C13 limpieza no borra resultados de una enviada', format('DELETE FROM public.limpieza_resultados WHERE limpieza_id = %L', la));
END $$;
SELECT public.t_como(public.t_id('admin1'));
DO $$
DECLARE la uuid := public.t_id('La');
BEGIN
  PERFORM public.t_no('C13 admin no añade resultados a una enviada', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho) VALUES (%L, %L, true)', la, public.t_id('p4')));
  PERFORM public.t_no('C13 admin no cambia resultados de una enviada', format('UPDATE public.limpieza_resultados SET hecho = false WHERE limpieza_id = %L AND punto_id = %L', la, public.t_id('p1')));
  PERFORM public.t_no('C13 admin no borra resultados de una enviada', format('DELETE FROM public.limpieza_resultados WHERE limpieza_id = %L', la));
END $$;
RESET ROLE;
SELECT public.t_exigir('C12/C13 La intacta tras los intentos',
  (SELECT estado FROM public.limpiezas WHERE id = public.t_id('La')) = 'enviada'
  AND (SELECT count(*) FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('La') AND hecho) = 3
  AND (SELECT count(*) FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('La')) = 3
  AND (SELECT revisado_por FROM public.limpiezas WHERE id = public.t_id('La')) IS NULL
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('La')) = 1,
  'La cambió o escribió eventos tras intentos que debían bloquearse');

-- Criterio C11: al aprobar, revisado_por y revisado_en los pone la base de datos, no el cliente.
-- Esperado: admin2 aprueba La (la limpió el empleado); aunque mande revisado_por de admin1 y una fecha antigua, queda admin2 y ahora (o la BD rechaza la suplantación y se aprueba limpio).
SELECT public.t_como(public.t_id('admin2'));
DO $$
DECLARE la uuid := public.t_id('La'); r text; v text;
BEGIN
  r := public.t_sano('C11 aprobar con suplantación', format(
    'UPDATE public.limpiezas SET estado = %L, revisado_por = %L, revisado_en = %L, limpiado_por = %L WHERE id = %L',
    'aprobada', public.t_id('admin1'), '2000-01-01', public.t_id('admin1'), la));
  SELECT estado INTO v FROM public.limpiezas WHERE id = la;
  IF v <> 'aprobada' THEN
    RAISE NOTICE 'C11: la BD rechazó los campos suplantados (%); se aprueba sin ellos', r;
    PERFORM public.t_ok('C11 aprobar limpio', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'aprobada', la));
  END IF;
END $$;
RESET ROLE;
SELECT public.t_exigir('C11 aprobada con revisado_* de la BD',
  (SELECT estado = 'aprobada' AND revisado_por = public.t_id('admin2') AND abs(extract(epoch FROM (revisado_en - now()))) < 60
          AND limpiado_por = public.t_id('limp')
   FROM public.limpiezas WHERE id = public.t_id('La')),
  'La: ' || (SELECT estado || ' rev=' || coalesce(revisado_por::text, 'NULL') || ' limp=' || coalesce(limpiado_por::text, 'NULL') FROM public.limpiezas WHERE id = public.t_id('La')));

-- Criterio C20 (aprobar): limpieza_eventos guarda una fila al aprobar, con el autor del revisor.
SELECT public.t_exigir('C20 evento al aprobar La',
  (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('La')) = 2
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('La') AND accion = 'aprobada' AND autor = 'Prueba admin 2') = 1,
  'eventos de La: ' || coalesce((SELECT string_agg(accion || '/' || autor, ' | ') FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('La')), 'ninguno'));

-- Criterio C13 y C16: en una limpieza aprobada, cualquier rol (admin incluido) no cambia resultados, y la limpieza no cambia de estado.
-- Esperado: todo bloqueado; La sigue aprobada con revisado_por admin2, 3 resultados y 2 eventos.
DO $$
DECLARE rol text; la uuid := public.t_id('La');
BEGIN
  FOREACH rol IN ARRAY ARRAY['admin1', 'admin2', 'limp'] LOOP
    PERFORM public.t_como(public.t_id(rol));
    PERFORM public.t_no('C13 ' || rol || ' no añade resultados a una aprobada', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho) VALUES (%L, %L, true)', la, public.t_id('p4')));
    PERFORM public.t_no('C13 ' || rol || ' no cambia resultados de una aprobada', format('UPDATE public.limpieza_resultados SET hecho = false WHERE limpieza_id = %L', la));
    PERFORM public.t_no('C13 ' || rol || ' no cambia fotos de una aprobada', format('UPDATE public.limpieza_resultados SET ruta_foto = %L WHERE limpieza_id = %L AND punto_id = %L', 'prueba/otra.jpg', la, public.t_id('p2')));
    PERFORM public.t_no('C13 ' || rol || ' no borra resultados de una aprobada', format('DELETE FROM public.limpieza_resultados WHERE limpieza_id = %L', la));
    PERFORM public.t_no('C16 ' || rol || ' no pasa una aprobada a pendiente', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'pendiente', la));
    PERFORM public.t_no('C16 ' || rol || ' no pasa una aprobada a enviada', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', la));
    PERFORM public.t_no('C16 ' || rol || ' no pasa una aprobada a rechazada', format('UPDATE public.limpiezas SET estado = %L, comentario = %L WHERE id = %L', 'rechazada', 'arrepentido', la));
  END LOOP;
  RESET ROLE;
END $$;
SELECT public.t_exigir('C13/C16 La sigue aprobada e intacta',
  (SELECT estado = 'aprobada' AND revisado_por = public.t_id('admin2') FROM public.limpiezas WHERE id = public.t_id('La'))
  AND (SELECT count(*) FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('La') AND hecho) = 3
  AND (SELECT count(*) FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('La')) = 3
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('La')) = 2,
  'La aprobada cambió o escribió eventos');

-- Criterio C16 (códigos): una aprobada que pasa a aprobada o rechazada da ya_revisada; a enviada, no_pendiente.
-- Esperado: con admin (la RLS deja llegar la fila al trigger) la regla salta con su código.
DO $$
DECLARE rol text; la uuid := public.t_id('La');
BEGIN
  FOREACH rol IN ARRAY ARRAY['admin1', 'admin2'] LOOP
    PERFORM public.t_como(public.t_id(rol));
    PERFORM public.t_err('C16 ' || rol || ' aprueba una ya aprobada', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'aprobada', la), 'ya_revisada');
    PERFORM public.t_err('C16 ' || rol || ' rechaza una ya aprobada', format('UPDATE public.limpiezas SET estado = %L, comentario = %L WHERE id = %L', 'rechazada', 'arrepentido', la), 'ya_revisada');
    PERFORM public.t_err('C16 ' || rol || ' pasa una aprobada a enviada', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', la), 'no_pendiente');
  END LOOP;
  RESET ROLE;
END $$;

-- Criterio T4: como propietario (sin RLS), INSERT, UPDATE y DELETE en limpieza_resultados de una aprobada se rechazan con «cerrada».
SELECT public.t_dueno();
SELECT public.t_err('T4 dueño no inserta en una aprobada', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho) VALUES (%L, %L, true)', public.t_id('La'), public.t_id('p4')), 'cerrada');
SELECT public.t_err('T4 dueño no cambia una aprobada', format('UPDATE public.limpieza_resultados SET hecho = false WHERE limpieza_id = %L AND punto_id = %L', public.t_id('La'), public.t_id('p1')), 'cerrada');
SELECT public.t_err('T4 dueño no borra de una aprobada', format('DELETE FROM public.limpieza_resultados WHERE limpieza_id = %L AND punto_id = %L', public.t_id('La'), public.t_id('p1')), 'cerrada');
SELECT public.t_exigir('T4 La intacta',
  (SELECT count(*) FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('La') AND hecho) = 3,
  'los resultados de La cambiaron');

-- =============================================================================
-- FLUJO 2 (Lb, coche 2, limpiada por un admin): nadie se aprueba a sí mismo, y el empleado no toca lo ajeno
-- =============================================================================
-- Criterio C14: dado un jefe que limpió una limpieza, cuando intenta aprobarla o rechazarla, la base de datos lo rechaza.
-- Esperado: admin1 completa y envía Lb (le deja «suya»: limpiado_por = admin1); no puede aprobarla ni rechazarla (ni con comentario); otro admin sí puede.
SELECT public.t_como(public.t_id('admin1'));
DO $$
DECLARE lb uuid := public.t_id('Lb');
BEGIN
  PERFORM public.t_ok('C14 admin marca los puntos de la suya', format('SELECT public.t_completar(%L)', lb));
END $$;
SELECT public.t_dueno();
SELECT public.t_subir(public.t_id('Lb'));  -- T1: las fotos existen en el bucket antes de enviar
SELECT public.t_como(public.t_id('admin1'));
DO $$
DECLARE lb uuid := public.t_id('Lb');
BEGIN
  PERFORM public.t_ok('C14 admin envía la suya', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', lb));
END $$;
RESET ROLE;
SELECT public.t_exigir('C14 limpiada por admin1',
  (SELECT estado = 'enviada' AND limpiado_por = public.t_id('admin1') FROM public.limpiezas WHERE id = public.t_id('Lb')),
  'Lb: ' || (SELECT estado || ' por ' || coalesce(limpiado_por::text, 'NULL') FROM public.limpiezas WHERE id = public.t_id('Lb')));
SELECT public.t_como(public.t_id('admin1'));
DO $$
DECLARE lb uuid := public.t_id('Lb');
BEGIN
  PERFORM public.t_err('C14 el jefe no aprueba la que limpió él', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'aprobada', lb), 'propia');
  PERFORM public.t_err('C14 el jefe no rechaza la que limpió él', format('UPDATE public.limpiezas SET estado = %L, comentario = %L WHERE id = %L', 'rechazada', 'por mi cuenta', lb), 'propia');
END $$;
RESET ROLE;
SELECT public.t_exigir('C14 Lb sigue enviada',
  (SELECT estado = 'enviada' AND revisado_por IS NULL FROM public.limpiezas WHERE id = public.t_id('Lb'))
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lb')) = 1,
  'Lb cambió o escribió eventos tras la autoaprobación');

-- Criterio C15 (rechazo con comentario) y C12 (lo ajeno): otro admin rechaza con comentario; la limpieza queda rechazada; el empleado no puede tocar una limpieza que no es suya.
-- Esperado: admin2 rechaza Lb con comentario (revisado_por = admin2); limpieza no puede ni reenviarla ni cambiar sus resultados; admin1 (que la limpió) sí puede volver a enviarla.
SELECT public.t_como(public.t_id('admin2'));
SELECT public.t_ok('C15 otro admin rechaza con comentario', format('UPDATE public.limpiezas SET estado = %L, comentario = %L WHERE id = %L', 'rechazada', 'Prueba: falta repasar los cristales', public.t_id('Lb')));
RESET ROLE;
SELECT public.t_exigir('C15 Lb rechazada con revisado_* y comentario',
  (SELECT estado = 'rechazada' AND revisado_por = public.t_id('admin2') AND abs(extract(epoch FROM (revisado_en - now()))) < 60
          AND comentario = 'Prueba: falta repasar los cristales' AND limpiado_por = public.t_id('admin1')
   FROM public.limpiezas WHERE id = public.t_id('Lb')),
  'Lb: ' || (SELECT estado || ' rev=' || coalesce(revisado_por::text, 'NULL') || ' com=' || coalesce(comentario, 'NULL') FROM public.limpiezas WHERE id = public.t_id('Lb')));
SELECT public.t_como(public.t_id('limp'));
DO $$
DECLARE lb uuid := public.t_id('Lb');
BEGIN
  PERFORM public.t_err('C12 limpieza no reenvía la ajena (limpiado_por de otro)', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', lb), 'no_suya');
  PERFORM public.t_no('C12 limpieza no cambia resultados de la ajena', format('UPDATE public.limpieza_resultados SET hecho = false WHERE limpieza_id = %L', lb));
  PERFORM public.t_no('C12 limpieza no borra resultados de la ajena', format('DELETE FROM public.limpieza_resultados WHERE limpieza_id = %L', lb));
  PERFORM public.t_no('C12 limpieza no marca puntos de la ajena (upsert)', format('SELECT public.t_completar(%L)', lb));
  PERFORM public.t_no('C12 limpieza no la aprueba', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'aprobada', lb));
END $$;
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_ok('C15 el autor corrige y reenvía tras un rechazo', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', public.t_id('Lb')));
RESET ROLE;
SELECT public.t_exigir('C12/C15 Lb de nuevo enviada, resultados intactos',
  (SELECT estado = 'enviada' AND limpiado_por = public.t_id('admin1') FROM public.limpiezas WHERE id = public.t_id('Lb'))
  AND (SELECT count(*) FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('Lb') AND hecho) = 2,
  'Lb o sus resultados cambiaron por la acción del empleado');

-- =============================================================================
-- FLUJO 3 (Lc, coche 1): rechazar sin comentario falla; con comentario, rechazada; el empleado reenvía; se aprueba
-- =============================================================================
-- Criterio C15: rechazar sin comentario falla. Rechazar con comentario deja la limpieza rechazada y el empleado puede volver a enviarla.
-- Esperado: comentario NULL, vacío o solo espacios, rechazado con mensaje claro; con comentario, rechazada con revisado_por = admin1; el empleado cambia un resultado y reenvía; admin1 la aprueba.
SELECT public.t_como(public.t_id('limp'));
DO $$
DECLARE lc uuid := public.t_id('Lc');
BEGIN
  PERFORM public.t_ok('C15 empleado completa Lc', format('SELECT public.t_completar(%L)', lc));
END $$;
SELECT public.t_dueno();
SELECT public.t_subir(public.t_id('Lc'));  -- T1
SELECT public.t_como(public.t_id('limp'));
DO $$
DECLARE lc uuid := public.t_id('Lc');
BEGIN
  PERFORM public.t_ok('C15 empleado envía Lc', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', lc));
END $$;
SELECT public.t_como(public.t_id('admin1'));
DO $$
DECLARE lc uuid := public.t_id('Lc');
BEGIN
  PERFORM public.t_err('C15 rechazar sin comentario (sin tocarlo: queda vacío)', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'rechazada', lc), 'sin_comentario');
  PERFORM public.t_err('C15 rechazar con comentario vacío', format('UPDATE public.limpiezas SET estado = %L, comentario = %L WHERE id = %L', 'rechazada', '', lc), 'sin_comentario');
  PERFORM public.t_err('C15 rechazar con comentario de solo espacios', format('UPDATE public.limpiezas SET estado = %L, comentario = %L WHERE id = %L', 'rechazada', '   ', lc), 'sin_comentario');
END $$;
RESET ROLE;
SELECT public.t_exigir('C15 Lc sigue enviada tras los rechazos sin comentario',
  (SELECT estado = 'enviada' AND revisado_por IS NULL FROM public.limpiezas WHERE id = public.t_id('Lc'))
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lc')) = 1,
  'Lc cambió o escribió eventos con un rechazo sin comentario');
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_ok('C15 rechazar con comentario', format('UPDATE public.limpiezas SET estado = %L, comentario = %L WHERE id = %L', 'rechazada', 'Prueba: foto del maletero borrosa', public.t_id('Lc')));
RESET ROLE;
SELECT public.t_exigir('C15 Lc rechazada con revisado_* de la BD',
  (SELECT estado = 'rechazada' AND revisado_por = public.t_id('admin1') AND abs(extract(epoch FROM (revisado_en - now()))) < 60
          AND comentario = 'Prueba: foto del maletero borrosa'
   FROM public.limpiezas WHERE id = public.t_id('Lc')),
  'Lc: ' || (SELECT estado || ' rev=' || coalesce(revisado_por::text, 'NULL') FROM public.limpiezas WHERE id = public.t_id('Lc')));
SELECT public.t_dueno();
INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos-limpieza', public.t_id('Lc')::text || '/' || public.t_id('p3')::text || '-nueva.jpg');  -- T1: la foto corregida
SELECT public.t_como(public.t_id('limp'));
DO $$
DECLARE lc uuid := public.t_id('Lc');
BEGIN
  PERFORM public.t_ok('C15 el empleado corrige una foto tras el rechazo', format('UPDATE public.limpieza_resultados SET ruta_foto = %L WHERE limpieza_id = %L AND punto_id = %L', public.t_id('Lc')::text || '/' || public.t_id('p3')::text || '-nueva.jpg', lc, public.t_id('p3')));
  PERFORM public.t_ok('C15 el empleado vuelve a enviar', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', lc));
END $$;
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_ok('C15 el jefe aprueba la corregida', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'aprobada', public.t_id('Lc')));
RESET ROLE;
SELECT public.t_exigir('C15 Lc aprobada',
  (SELECT estado = 'aprobada' AND revisado_por = public.t_id('admin1') AND limpiado_por = public.t_id('limp') FROM public.limpiezas WHERE id = public.t_id('Lc')),
  'Lc: ' || (SELECT estado FROM public.limpiezas WHERE id = public.t_id('Lc')));

-- =============================================================================
-- T7: envíos y revisiones rechazados por regla (limpieza Ld, pendiente, coche 2)
-- =============================================================================
-- Criterio T7: coche sin puntos activos (sin_puntos), foto inexistente en el bucket (incompleta), ruta de otra limpieza (foto_invalida), punto de otro coche (sin_permiso), revisar algo que no está enviado (ya_revisada).
-- Esperado: cada intento falla con su código y Ld sigue pendiente, sin autor y sin eventos. (reenviar con limpiado_por ajeno, no_suya, se prueba arriba con Lb.)
SELECT public.t_dueno();
INSERT INTO storage.objects (bucket_id, name) VALUES
  ('fotos-limpieza', public.t_ruta('Ld', 'p2')),
  ('fotos-limpieza', public.t_ruta('Ld', 'p3'));
UPDATE public.limpieza_puntos SET activo = false WHERE id IN (public.t_id('p1'), public.t_id('p2'));  -- el coche 2 se queda sin puntos activos
SELECT public.t_como(public.t_id('limp'));
SELECT public.t_err('T7 coche sin puntos activos', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', public.t_id('Ld')), 'sin_puntos');
SELECT public.t_dueno();
UPDATE public.limpieza_puntos SET activo = true WHERE id IN (public.t_id('p1'), public.t_id('p2'));
SELECT public.t_como(public.t_id('limp'));
DO $$
DECLARE ld uuid := public.t_id('Ld'); enviar text;
BEGIN
  enviar := format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', ld);
  PERFORM public.t_ok('T7 marcar p1', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho) VALUES (%L, %L, true)', ld, public.t_id('p1')));
  PERFORM public.t_ok('T7 p2 con una foto que no está en el bucket', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto) VALUES (%L, %L, true, %L)', ld, public.t_id('p2'), ld::text || '/' || public.t_id('p2')::text || '-falta.jpg'));
  PERFORM public.t_err('T7 foto inexistente en el bucket', enviar, 'incompleta');

  -- La carpeta y el coche del punto los valida el trigger de resultados al guardar (no al enviar).
  PERFORM public.t_err('T7 ruta de otra limpieza (existe en el bucket)', format('UPDATE public.limpieza_resultados SET ruta_foto = %L WHERE limpieza_id = %L AND punto_id = %L', public.t_ruta('Lb', 'p2'), ld, public.t_id('p2')), 'foto_invalida');

  PERFORM public.t_ok('T7 p2 con su foto buena', format('UPDATE public.limpieza_resultados SET ruta_foto = %L WHERE limpieza_id = %L AND punto_id = %L', public.t_ruta('Ld', 'p2'), ld, public.t_id('p2')));
  PERFORM public.t_err('T7 un punto que es de otro coche (p3 es del coche 1)', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho, ruta_foto) VALUES (%L, %L, true, %L)', ld, public.t_id('p3'), public.t_ruta('Ld', 'p3')), 'sin_permiso');
END $$;
SELECT public.t_como(public.t_id('admin1'));
DO $$
DECLARE ld uuid := public.t_id('Ld');
BEGIN
  PERFORM public.t_err('T7 revisar algo que no está enviada: aprobar', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'aprobada', ld), 'ya_revisada');
  PERFORM public.t_err('T7 revisar algo que no está enviada: rechazar', format('UPDATE public.limpiezas SET estado = %L, comentario = %L WHERE id = %L', 'rechazada', 'no toca', ld), 'ya_revisada');
END $$;
RESET ROLE;
SELECT public.t_exigir('T7 Ld sigue pendiente, sin autor y sin eventos',
  (SELECT estado = 'pendiente' AND limpiado_por IS NULL AND limpiado_en IS NULL AND revisado_por IS NULL FROM public.limpiezas WHERE id = public.t_id('Ld'))
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Ld')) = 0
  AND (SELECT count(*) FROM public.limpieza_puntos WHERE id IN (public.t_id('p1'), public.t_id('p2')) AND activo) = 2,
  'Ld cambió o escribió eventos tras envíos rechazados');

-- =============================================================================
-- C20: limpieza_eventos
-- =============================================================================
-- Criterio C20: limpieza_eventos guarda una fila al enviar, aprobar y rechazar (con comentario y autor de autor_peticion()). Solo la escribe el trigger; ningún rol inserta, cambia ni borra desde la app. Se lee con en_limpieza().
-- Esperado: La = enviada + aprobada; Lb = enviada, rechazada (con comentario), enviada; Lc = enviada, rechazada (con comentario), enviada, aprobada; autores por nombre de perfil.
SELECT public.t_exigir('C20 eventos de La',
  (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('La')) = 2,
  'La debe tener 2 eventos');
SELECT public.t_exigir('C20 eventos de Lb',
  (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lb')) = 3
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lb') AND accion = 'enviada' AND autor = 'Prueba admin 1') = 2
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lb') AND accion = 'rechazada' AND autor = 'Prueba admin 2' AND comentario = 'Prueba: falta repasar los cristales' AND coche_nombre = 'Coche prueba 2') = 1,
  'eventos de Lb: ' || coalesce((SELECT string_agg(accion || '/' || autor, ' | ') FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lb')), 'ninguno'));
SELECT public.t_exigir('C20 eventos de Lc',
  (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lc')) = 4
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lc') AND accion = 'enviada' AND autor = 'Prueba limpieza') = 2
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lc') AND accion = 'rechazada' AND autor = 'Prueba admin 1' AND comentario = 'Prueba: foto del maletero borrosa') = 1
  AND (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lc') AND accion = 'aprobada' AND autor = 'Prueba admin 1' AND semana = '2026-10-13') = 1,
  'eventos de Lc: ' || coalesce((SELECT string_agg(accion || '/' || autor, ' | ') FROM public.limpieza_eventos WHERE limpieza_id = public.t_id('Lc')), 'ninguno'));

-- Esperado: nadie escribe a mano; el admin y el empleado leen; equipo, inactiva y sin perfil, no.
DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['admin1', 'admin2', 'limp', 'equipo'] LOOP
    PERFORM public.t_como(public.t_id(rol));
    PERFORM public.t_no('C20 ' || rol || ' no inserta eventos',
      format('INSERT INTO public.limpieza_eventos (limpieza_id, coche_nombre, semana, accion, autor, comentario) VALUES (%L, %L, %L, %L, %L, %L)', public.t_id('La'), 'Coche prueba 1', '2026-10-06', 'aprobada', 'Falso', ''));
    PERFORM public.t_no('C20 ' || rol || ' no cambia eventos', format('UPDATE public.limpieza_eventos SET autor = %L WHERE limpieza_id = %L', 'Falso', public.t_id('La')));
    PERFORM public.t_no('C20 ' || rol || ' no borra eventos', format('DELETE FROM public.limpieza_eventos WHERE limpieza_id = %L', public.t_id('La')));
  END LOOP;
  RESET ROLE;
END $$;
SELECT public.t_exigir('C20 los eventos siguen como estaban',
  (SELECT count(*) FROM public.limpieza_eventos WHERE limpieza_id IN (public.t_id('La'), public.t_id('Lb'), public.t_id('Lc'))) = 9
  AND NOT EXISTS (SELECT 1 FROM public.limpieza_eventos WHERE autor = 'Falso'),
  'alguien escribió, cambió o borró eventos');
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_ver('C20 admin lee eventos', format('SELECT 1 FROM public.limpieza_eventos WHERE limpieza_id IN (%L, %L, %L)', public.t_id('La'), public.t_id('Lb'), public.t_id('Lc')), 9);
SELECT public.t_como(public.t_id('limp'));
SELECT public.t_ver('C20 limpieza lee eventos (nombres de quien limpió y revisó)', format('SELECT 1 FROM public.limpieza_eventos WHERE limpieza_id IN (%L, %L, %L)', public.t_id('La'), public.t_id('Lb'), public.t_id('Lc')), 9);
SELECT public.t_como(public.t_id('inact'));
SELECT public.t_ver('C20 inactiva no lee eventos', 'SELECT 1 FROM public.limpieza_eventos', 0);
SELECT public.t_como(public.t_id('sinperfil'));
SELECT public.t_ver('C20 sin perfil no lee eventos', 'SELECT 1 FROM public.limpieza_eventos', 0);
RESET ROLE;

-- =============================================================================
-- C05 y C06: el rol equipo no ve nada de Limpieza
-- =============================================================================
-- Criterio C05: dado un usuario equipo, cuando consulta coches, limpieza_puntos, limpiezas, limpieza_resultados, limpieza_eventos o fotos-limpieza, no obtiene filas.
-- Criterio C06: dado un usuario equipo, cuando consulta historial o limpieza_eventos, no obtiene filas de Limpieza.
-- Esperado: 0 filas en todo y escrituras bloqueadas; en los datos hay filas (control: el admin y limpieza las ven, comprobado arriba); historial no contiene nada de Limpieza para nadie.
SELECT public.t_como(public.t_id('equipo'));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['coches', 'limpieza_puntos', 'limpiezas', 'limpieza_resultados', 'limpieza_eventos'] LOOP
    PERFORM public.t_ver('C05 equipo no ve ' || t, format('SELECT 1 FROM public.%I', t), 0);
  END LOOP;
  PERFORM public.t_ver('C05 equipo no ve fotos-limpieza', $f$SELECT 1 FROM storage.objects WHERE bucket_id = 'fotos-limpieza'$f$, 0);
  PERFORM public.t_no('C05 equipo no crea coches', $f$INSERT INTO public.coches (nombre) VALUES ('Coche intruso')$f$);
  PERFORM public.t_no('C05 equipo no cambia coches', format('UPDATE public.coches SET nombre = %L WHERE id = %L', 'Cambiado', public.t_id('c1')));
  PERFORM public.t_no('C05 equipo no cambia puntos', format('UPDATE public.limpieza_puntos SET nombre = %L WHERE id = %L', 'Cambiado', public.t_id('p1')));
  PERFORM public.t_no('C05 equipo no cambia limpiezas', format('UPDATE public.limpiezas SET comentario = %L WHERE id = %L', 'Cambiado', public.t_id('La')));
  PERFORM public.t_no('C05 equipo no envía limpiezas', format('UPDATE public.limpiezas SET estado = %L WHERE id = %L', 'enviada', public.t_id('Lb')));
  PERFORM public.t_no('C05 equipo no escribe resultados', format('INSERT INTO public.limpieza_resultados (limpieza_id, punto_id, hecho) VALUES (%L, %L, true)', public.t_id('La'), public.t_id('p4')));
  PERFORM public.t_no('C05 equipo no sube a fotos-limpieza', $f$INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos-limpieza', 'prueba/intruso.jpg')$f$);
  PERFORM public.t_ver('C06 equipo no ve filas de Limpieza en historial',
    $f$SELECT 1 FROM public.historial WHERE tipo NOT IN ('stock', 'articulo', 'mapa') OR autor LIKE 'Prueba%' OR articulo_nombre LIKE 'Coche prueba%' OR elemento_nombre LIKE 'Coche prueba%' OR detalle LIKE '%Coche prueba%'$f$, 0);
  PERFORM public.t_ver_min('C06 control: equipo sí ve el historial del almacén', 'SELECT 1 FROM public.historial', 1);
END $$;
RESET ROLE;
SELECT public.t_exigir('C06 Limpieza no escribe en historial (para nadie)',
  NOT EXISTS (SELECT 1 FROM public.historial WHERE tipo NOT IN ('stock', 'articulo', 'mapa') OR autor LIKE 'Prueba%' OR articulo_nombre LIKE 'Coche prueba%' OR elemento_nombre LIKE 'Coche prueba%' OR detalle LIKE '%Coche prueba%'),
  'hay filas de Limpieza en la tabla historial del almacén');

-- =============================================================================
-- T9: anon no ve ni escribe las tablas nuevas; nadie hace TRUNCATE
-- =============================================================================
-- Criterio T9: REVOKE ALL de las 5 tablas FROM anon y ningún TRUNCATE para nadie.
-- Esperado: anon sin ningún privilegio y sus sentencias dan permiso denegado (42501); authenticated sin TRUNCATE y TRUNCATE denegado a todos los roles.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['coches', 'limpieza_puntos', 'limpiezas', 'limpieza_resultados', 'limpieza_eventos'] LOOP
    PERFORM public.t_exigir('T9 anon sin privilegios en ' || t,
      NOT has_table_privilege('anon', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'), 'anon conserva algún privilegio');
    PERFORM public.t_exigir('T9 authenticated sin TRUNCATE en ' || t,
      NOT has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE'), 'authenticated puede hacer TRUNCATE');
  END LOOP;
END $$;
SELECT public.t_como(NULL, 'anon');
DO $$
DECLARE t text; col text; i int := 0;
BEGIN
  FOREACH t IN ARRAY ARRAY['coches', 'limpieza_puntos', 'limpiezas', 'limpieza_resultados', 'limpieza_eventos'] LOOP
    i := i + 1;
    -- limpieza_eventos.id es GENERATED ALWAYS: con «SET id = id» Postgres da 428C9 antes de mirar permisos
    col := (ARRAY['id', 'id', 'id', 'hecho', 'autor'])[i];
    PERFORM public.t_error_con('T9 anon no lee ' || t, format('SELECT 1 FROM public.%I', t), ARRAY['42501']);
    PERFORM public.t_error_con('T9 anon no inserta en ' || t, format('INSERT INTO public.%I DEFAULT VALUES', t), ARRAY['42501']);
    PERFORM public.t_error_con('T9 anon no cambia ' || t, format('UPDATE public.%I SET %I = %I', t, col, col), ARRAY['42501']);
    PERFORM public.t_error_con('T9 anon no borra de ' || t, format('DELETE FROM public.%I', t), ARRAY['42501']);
  END LOOP;
END $$;
DO $$
DECLARE rol text; t text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['admin1', 'admin2', 'limp', 'equipo'] LOOP
    PERFORM public.t_como(public.t_id(rol));
    FOREACH t IN ARRAY ARRAY['coches', 'limpieza_puntos', 'limpiezas', 'limpieza_resultados', 'limpieza_eventos'] LOOP
      PERFORM public.t_error_con('T9 ' || rol || ' no hace TRUNCATE en ' || t, format('TRUNCATE public.%I', t), ARRAY['42501']);
    END LOOP;
  END LOOP;
  PERFORM public.t_como(NULL, 'anon');
  FOREACH t IN ARRAY ARRAY['coches', 'limpieza_puntos', 'limpiezas', 'limpieza_resultados', 'limpieza_eventos'] LOOP
    PERFORM public.t_error_con('T9 anon no hace TRUNCATE en ' || t, format('TRUNCATE public.%I', t), ARRAY['42501']);
  END LOOP;
  RESET ROLE;
END $$;
SELECT public.t_exigir('T9 las tablas siguen con sus datos',
  (SELECT count(*) FROM public.limpiezas WHERE coche_id IN (SELECT id FROM public.coches WHERE nombre LIKE 'Coche prueba%')) = 8
  AND (SELECT count(*) FROM public.limpieza_eventos) >= 9,
  'alguna tabla quedó vacía');

-- =============================================================================
-- C17 y C18: preparar_semana()
-- =============================================================================
-- Criterio C17: preparar_semana() es SECURITY DEFINER, comprueba en_limpieza() dentro y anon no puede ejecutarla.
-- Esperado: anon recibe permiso denegado (42501); equipo, cuenta inactiva y usuario sin perfil no crean filas (error o no hacer nada).
-- Criterio C18: llamar dos veces seguidas no duplica filas, solo crea filas para coches activos, y la semana se calcula en hora de Ámsterdam.
-- Esperado: tras llamar como pg_cron (sin usuario), el coche 3 (activo) tiene una limpieza pendiente en el martes de esta semana y el coche 4 (de baja) ninguna; las llamadas siguientes de limpieza y admin no cambian el total de filas.
SELECT public.t_exigir('C18 punto de partida sin filas del coche 3 ni 4',
  NOT EXISTS (SELECT 1 FROM public.limpiezas WHERE coche_id IN (public.t_id('c3'), public.t_id('c4'))),
  'ya había limpiezas de los coches 3 y 4');

SELECT public.t_como(NULL, 'anon');
SELECT public.t_error_con('C17 anon no ejecuta preparar_semana', 'SELECT public.preparar_semana()', ARRAY['42501']);

DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['equipo', 'inact', 'sinperfil'] LOOP
    PERFORM public.t_como(public.t_id(rol));
    PERFORM public.t_err('C17 ' || rol || ' no puede llamar a preparar_semana', 'SELECT public.preparar_semana()', 'sin_permiso');
    PERFORM public.t_error_con('S6 ' || rol || ' no llama a la interna', 'SELECT public.preparar_semana_interna()', ARRAY['42501']);
  END LOOP;
  RESET ROLE;
END $$;
SELECT public.t_exigir('C17 sin en_limpieza() no se crea nada',
  NOT EXISTS (SELECT 1 FROM public.limpiezas WHERE coche_id IN (public.t_id('c3'), public.t_id('c4'))),
  'equipo, una cuenta inactiva o un usuario sin perfil consiguieron crear limpiezas');

-- Criterio C19 (ejecución) y S6: el cron llama a preparar_semana_interna() sin usuario; se prueba como dueño. La interna no la llama nadie más.
SELECT public.t_dueno();
SELECT public.t_ok('C19 preparar_semana_interna funciona como dueño (sin usuario, como el cron)', 'SELECT public.preparar_semana_interna()', 0);
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_error_con('S6 admin no llama a la interna', 'SELECT public.preparar_semana_interna()', ARRAY['42501']);
SELECT public.t_como(NULL, 'anon');
SELECT public.t_error_con('S6 anon no llama a la interna', 'SELECT public.preparar_semana_interna()', ARRAY['42501']);
SELECT public.t_dueno();
SELECT public.t_exigir('C18 crea la del coche 3 (activo) y no la del coche 4 (de baja)',
  (SELECT count(*) FROM public.limpiezas WHERE coche_id = public.t_id('c3')) = 1
  AND (SELECT count(*) FROM public.limpiezas WHERE coche_id = public.t_id('c4')) = 0,
  'filas del coche 3: ' || (SELECT count(*) FROM public.limpiezas WHERE coche_id = public.t_id('c3')) || ', del coche 4: ' || (SELECT count(*) FROM public.limpiezas WHERE coche_id = public.t_id('c4')));
SELECT public.t_exigir('C18 martes de esta semana en hora de Ámsterdam, pendiente y sin autor',
  (SELECT semana = (date_trunc('week', now() AT TIME ZONE 'Europe/Amsterdam'))::date + 1
          AND estado = 'pendiente' AND limpiado_por IS NULL AND revisado_por IS NULL
   FROM public.limpiezas WHERE coche_id = public.t_id('c3')),
  'semana creada: ' || (SELECT semana::text FROM public.limpiezas WHERE coche_id = public.t_id('c3')) || ', esperada: ' || ((date_trunc('week', now() AT TIME ZONE 'Europe/Amsterdam'))::date + 1));
SELECT public.t_exigir('C18 la semana creada es martes',
  (SELECT extract(isodow FROM semana) = 2 FROM public.limpiezas WHERE coche_id = public.t_id('c3')), 'la semana creada no es martes');
INSERT INTO public.t_memoria (k, v) VALUES ('tras_cron', (SELECT count(*) FROM public.limpiezas));

-- Llamadas repetidas de quien abre la sección (empleado de limpieza y jefe)
SELECT public.t_como(public.t_id('limp'));
SELECT public.t_ok('C18 limpieza llama a preparar_semana', 'SELECT public.preparar_semana()', 0);
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_ok('C18 admin llama a preparar_semana', 'SELECT public.preparar_semana()', 0);
SELECT public.t_ok('C18 admin la llama otra vez', 'SELECT public.preparar_semana()', 0);
RESET ROLE;
SELECT public.t_exigir('C18 llamar de nuevo no duplica filas',
  (SELECT count(*) FROM public.limpiezas) = (SELECT v FROM public.t_memoria WHERE k = 'tras_cron')
  AND (SELECT count(*) FROM public.limpiezas WHERE coche_id = public.t_id('c3')) = 1,
  'total de limpiezas: antes ' || (SELECT v FROM public.t_memoria WHERE k = 'tras_cron') || ', ahora ' || (SELECT count(*) FROM public.limpiezas));
SELECT public.t_exigir('C18 las limpiezas de los otros coches no se tocan',
  (SELECT count(*) FROM public.limpiezas WHERE id IN (public.t_id('La'), public.t_id('Lb'), public.t_id('Lc')) AND estado IN ('aprobada', 'enviada')) = 3,
  'preparar_semana cambió limpiezas existentes');

-- =============================================================================
-- C22 y T6: subidas al bucket fotos-limpieza por rol (política real)
-- =============================================================================
-- Criterio C22: el bucket lee en_limpieza(), sube limpieza o admin, borra solo admin (y, desde 20261216000000_limpieza_borrado_fotos.sql, solo fotos caducadas) y no tiene política de UPDATE.
-- Criterio T6: no se sube a una limpieza enviada o aprobada, a una rechazada ajena ni a una carpeta que no es el uuid de una limpieza.
-- Esperado: sube a la pendiente del coche 3 (creada por preparar_semana) y a la rechazada propia; todo lo demás, bloqueado; nadie actualiza; limpieza no borra, tampoco la caducada (foto-b); admin borra la caducada y no la de hoy (foto-a). El detalle, en limpieza_borrado_fotos.sql.
SELECT public.t_dueno();
INSERT INTO public.t_memoria (k, v) VALUES ('fotos_antes', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'fotos-limpieza'));
SELECT public.t_exigir('C22 hay una limpieza pendiente del coche 3',
  (SELECT count(*) FROM public.limpiezas WHERE coche_id = public.t_id('c3') AND estado = 'pendiente') = 1, 'falta la limpieza que creó preparar_semana');
SELECT public.t_como(public.t_id('limp'));
DO $$
DECLARE l3 uuid := (SELECT id FROM public.limpiezas WHERE coche_id = public.t_id('c3'));
BEGIN
  PERFORM public.t_ver_min('C22 limpieza lee fotos-limpieza', $f$SELECT 1 FROM storage.objects WHERE bucket_id = 'fotos-limpieza'$f$, 2);
  PERFORM public.t_ok('C22 limpieza sube a la pendiente', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', l3::text || '/foto-limpieza.jpg'));
  PERFORM public.t_ok('T6 control: limpieza sube a una rechazada suya', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_id('Lv2')::text || '/foto-corregida.jpg'));
  PERFORM public.t_no('T6 no sube a una enviada', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_id('Lb')::text || '/tarde.jpg'));
  PERFORM public.t_no('T6 no sube a una aprobada', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_id('La')::text || '/tarde.jpg'));
  PERFORM public.t_no('T6 no sube a una carpeta que no es uuid', $f$INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos-limpieza', 'prueba/intruso-limpieza.jpg')$f$);
  PERFORM public.t_no('T6 no sube sin carpeta', $f$INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos-limpieza', 'suelta.jpg')$f$);
  PERFORM public.t_no('T6 no sube a un uuid que no es de ninguna limpieza', $f$INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos-limpieza', '99999999-9999-4999-8999-999999999999/x.jpg')$f$);
  PERFORM public.t_no('C22 limpieza no sobrescribe una foto', $f$UPDATE storage.objects SET metadata = '{"x": 1}'::jsonb WHERE bucket_id = 'fotos-limpieza'$f$);
  PERFORM public.t_no('C22 limpieza no borra fotos', $f$DELETE FROM storage.objects WHERE bucket_id = 'fotos-limpieza'$f$);
END $$;
SELECT public.t_como(public.t_id('admin1'));
DO $$
DECLARE l3 uuid := (SELECT id FROM public.limpiezas WHERE coche_id = public.t_id('c3'));
BEGIN
  PERFORM public.t_ver_min('C22 admin lee fotos-limpieza', $f$SELECT 1 FROM storage.objects WHERE bucket_id = 'fotos-limpieza'$f$, 3);
  PERFORM public.t_ok('C22 admin sube a la pendiente', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', l3::text || '/foto-admin.jpg'));
  PERFORM public.t_no('T6 admin no sube a la rechazada de otra persona (Lv2 es del empleado)', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_id('Lv2')::text || '/ajena.jpg'));
  PERFORM public.t_no('T6 admin no sube a una aprobada', format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'fotos-limpieza', public.t_id('Lc')::text || '/tarde.jpg'));
  PERFORM public.t_no('T6 admin no sube a una carpeta que no es uuid', $f$INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos-limpieza', 'prueba/intruso-admin.jpg')$f$);
  PERFORM public.t_no('C22 admin tampoco sobrescribe (sin política de UPDATE)', $f$UPDATE storage.objects SET metadata = '{"x": 1}'::jsonb WHERE bucket_id = 'fotos-limpieza'$f$);
  PERFORM public.t_no('C22 admin no borra una foto de hoy', $f$DELETE FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = 'prueba/foto-a.jpg'$f$);
  PERFORM public.t_ok('C22 admin borra una foto caducada', $f$DELETE FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = 'prueba/foto-b.jpg'$f$);
END $$;
RESET ROLE;
SELECT public.t_exigir('C22 estado final del bucket',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'fotos-limpieza') = (SELECT v FROM public.t_memoria WHERE k = 'fotos_antes') + 2
  AND EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND name = 'prueba/foto-a.jpg')
  AND NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND (name LIKE 'prueba/intruso%' OR name = 'suelta.jpg' OR name LIKE '%/tarde.jpg' OR name LIKE '%/ajena.jpg' OR name LIKE '99999999%'))
  AND NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'fotos-limpieza' AND metadata = '{"x": 1}'::jsonb),
  'el contenido del bucket no es el esperado: 3 subidas permitidas (2 del empleado y 1 del admin), 1 borrada por el admin y nada más');

-- =============================================================================
-- C23 y C24: fotos caducadas y vaciar_fotos
-- =============================================================================
-- Criterio C23: fotos_caducadas() solo responde al admin y devuelve solo rutas de limpiezas aprobada o rechazada cuyo limpiado_en tiene más de 90 días. Las enviada sin revisar no salen.
-- Esperado (admin): salen vencida-aprobada y vencida-rechazada; no salen vencida-enviada (enviada, 100 días) ni reciente (aprobada, 10 días). Resto de roles: error o ninguna fila.
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_exigir('C23 admin recibe las caducadas aprobada y rechazada',
  public.t_en_caducadas('prueba/vencida-aprobada.jpg') AND public.t_en_caducadas('prueba/vencida-rechazada.jpg'),
  'faltan rutas de limpiezas aprobada o rechazada con más de 90 días');
SELECT public.t_exigir('C23 no sale la enviada sin revisar (aunque tenga 100 días)',
  NOT public.t_en_caducadas('prueba/vencida-enviada.jpg'), 'salió la foto de una limpieza enviada sin revisar');
SELECT public.t_exigir('C23 no sale la reciente (10 días)',
  NOT public.t_en_caducadas('prueba/reciente.jpg'), 'salió una foto de hace 10 días');
SELECT public.t_exigir('C23 no salen las fotos de hoy',
  NOT public.t_en_caducadas(public.t_id('La')::text || '/')
  AND NOT public.t_en_caducadas(public.t_id('Lb')::text || '/')
  AND NOT public.t_en_caducadas(public.t_id('Lc')::text || '/'), 'salieron fotos de limpiezas recientes (La, Lb o Lc)');
SELECT public.t_como(public.t_id('limp'));
SELECT public.t_no('C23 limpieza no pide caducadas', 'SELECT f::text FROM public.fotos_caducadas() f');
SELECT public.t_como(public.t_id('equipo'));
SELECT public.t_no('C23 equipo no pide caducadas', 'SELECT f::text FROM public.fotos_caducadas() f');
SELECT public.t_como(NULL, 'anon');
SELECT public.t_no('C23 anon no pide caducadas', 'SELECT f::text FROM public.fotos_caducadas() f');
RESET ROLE;

-- Criterio T5: la marca verdnatura.vaciar_fotos solo vale para resultados de limpiezas aprobadas o rechazadas con limpiado_en de más de 90 días.
-- Esperado: con la marca puesta a mano, ni el empleado ni el admin ni el dueño vacían la foto de una aprobada reciente (Lv4) ni la de una enviada vieja (Lv3). Sobre la caducada Lv1, vaciar_fotos sigue funcionando (más abajo, en C24).
SELECT public.t_como(public.t_id('limp'));
SELECT set_config('verdnatura.vaciar_fotos', 'si', true);
SELECT public.t_no('T5 empleado con la marca no vacía una aprobada reciente', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('Lv4')));
SELECT public.t_no('T5 empleado con la marca no vacía una enviada', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('Lv3')));
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_no('T5 admin con la marca no vacía una aprobada reciente', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('Lv4')));
SELECT public.t_dueno();
SELECT public.t_err('T5 dueño con la marca no vacía una aprobada reciente', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('Lv4')), 'cerrada');
SELECT public.t_err('T5 dueño con la marca no vacía una enviada aunque tenga 100 días', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = %L', public.t_id('Lv3')), 'cerrada');
SELECT public.t_err('T5 con la marca no se cambia nada más que ruta_foto (hecho)', format('UPDATE public.limpieza_resultados SET ruta_foto = NULL, hecho = false WHERE limpieza_id = %L', public.t_id('Lv1')), 'cerrada');
-- Positivo: con la marca, una aprobada y una rechazada de más de 90 días sí dejan vaciar ruta_foto. Se deshace al final del bloque.
DO $$
DECLARE n1 bigint; n2 bigint;
BEGIN
  BEGIN
    UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = public.t_id('Lv1');
    GET DIAGNOSTICS n1 = ROW_COUNT;
    UPDATE public.limpieza_resultados SET ruta_foto = NULL WHERE limpieza_id = public.t_id('Lv2');
    GET DIAGNOSTICS n2 = ROW_COUNT;
    PERFORM public.t_exigir('T5 con la marca, aprobada y rechazada de más de 90 días sí se vacían', n1 = 1 AND n2 = 1, 'filas: ' || n1 || ' y ' || n2);
    RAISE EXCEPTION 'deshacer' USING ERRCODE = 'P0099';
  EXCEPTION WHEN SQLSTATE 'P0099' THEN
    NULL;
  END;
END $$;
SELECT set_config('verdnatura.vaciar_fotos', '', true);
SELECT public.t_exigir('T5 las fotos recientes siguen',
  (SELECT ruta_foto FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('Lv4') AND punto_id = public.t_id('p2')) = 'prueba/reciente.jpg'
  AND (SELECT ruta_foto FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('Lv3') AND punto_id = public.t_id('p2')) = 'prueba/vencida-enviada.jpg',
  'la marca permitió vaciar una foto que no estaba caducada');

-- Criterio C24: vaciar_fotos(rutas) es SECURITY DEFINER, solo responde al admin y solo vacía ruta_foto de las rutas que devolvería fotos_caducadas().
-- Esperado: limpieza, equipo y anon no cambian nada (error o no-op); el admin vacía las dos caducadas aunque la limpieza esté aprobada (es la única vía), y no toca la enviada ni la reciente aunque vayan en la lista.
SELECT public.t_como(public.t_id('limp'));
SELECT public.t_sano('C24 limpieza llama a vaciar_fotos', format('SELECT public.vaciar_fotos(%L::text[])', '{prueba/vencida-aprobada.jpg,prueba/vencida-rechazada.jpg}'));
SELECT public.t_como(public.t_id('equipo'));
SELECT public.t_sano('C24 equipo llama a vaciar_fotos', format('SELECT public.vaciar_fotos(%L::text[])', '{prueba/vencida-aprobada.jpg,prueba/vencida-rechazada.jpg}'));
SELECT public.t_como(NULL, 'anon');
SELECT public.t_sano('C24 anon llama a vaciar_fotos', format('SELECT public.vaciar_fotos(%L::text[])', '{prueba/vencida-aprobada.jpg,prueba/vencida-rechazada.jpg}'));
RESET ROLE;
SELECT public.t_exigir('C24 los no admin no vacían nada',
  (SELECT count(*) FROM public.limpieza_resultados WHERE ruta_foto IN ('prueba/vencida-aprobada.jpg', 'prueba/vencida-rechazada.jpg', 'prueba/vencida-enviada.jpg', 'prueba/reciente.jpg')) = 4,
  'alguien que no es admin consiguió vaciar fotos');
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_ok('C24 admin vacía fotos', format('SELECT public.vaciar_fotos(%L::text[])',
  '{prueba/vencida-aprobada.jpg,prueba/vencida-rechazada.jpg,prueba/vencida-enviada.jpg,prueba/reciente.jpg}'), 0);
RESET ROLE;
SELECT public.t_exigir('C24 vacía solo las caducadas',
  coalesce((SELECT ruta_foto FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('Lv1') AND punto_id = public.t_id('p2')), '') = ''
  AND coalesce((SELECT ruta_foto FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('Lv2') AND punto_id = public.t_id('p2')), '') = ''
  AND (SELECT ruta_foto FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('Lv3') AND punto_id = public.t_id('p2')) = 'prueba/vencida-enviada.jpg'
  AND (SELECT ruta_foto FROM public.limpieza_resultados WHERE limpieza_id = public.t_id('Lv4') AND punto_id = public.t_id('p2')) = 'prueba/reciente.jpg',
  'rutas tras vaciar: ' || (SELECT string_agg(coalesce(ruta_foto, 'NULL'), ' | ' ORDER BY limpieza_id) FROM public.limpieza_resultados WHERE limpieza_id IN (public.t_id('Lv1'), public.t_id('Lv2'), public.t_id('Lv3'), public.t_id('Lv4'))));
SELECT public.t_exigir('C24 conserva los datos (hecho, estado)',
  (SELECT count(*) FROM public.limpieza_resultados WHERE limpieza_id IN (public.t_id('Lv1'), public.t_id('Lv2'), public.t_id('Lv3'), public.t_id('Lv4')) AND hecho) = 4
  AND (SELECT estado FROM public.limpiezas WHERE id = public.t_id('Lv1')) = 'aprobada'
  AND (SELECT estado FROM public.limpiezas WHERE id = public.t_id('Lv2')) = 'rechazada',
  'vaciar_fotos cambió algo más que la ruta');
-- Otra vez: una vez vacías, ya no salen como caducadas
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_exigir('C24 las vaciadas ya no salen en fotos_caducadas()',
  NOT public.t_en_caducadas('prueba/vencida-aprobada.jpg') AND NOT public.t_en_caducadas('prueba/vencida-rechazada.jpg'),
  'siguen saliendo rutas ya vaciadas');
RESET ROLE;

-- =============================================================================
-- C26: copia nocturna
-- =============================================================================
-- Criterio C26: hacer_copia() conserva todas sus claves actuales y añade coches, limpieza_puntos, limpiezas, limpieza_resultados y limpieza_eventos (sin las fotos).
-- Esperado: claves de siempre (fecha, elementos_mapa, articulos, existencias, historial, perfiles) y las cinco nuevas, como arrays con los datos de prueba; ninguna clave de ficheros de fotos; perfiles conserva sus campos; sigue sin poder llamarla ni anon ni authenticated.
SELECT public.hacer_copia();
DO $$
DECLARE d jsonb; k text;
BEGIN
  SELECT datos INTO d FROM public.copias_seguridad WHERE fecha = current_date;
  PERFORM public.t_exigir('C26 existe la copia de hoy', d IS NOT NULL, 'hacer_copia() no dejó la copia de hoy');
  FOREACH k IN ARRAY ARRAY['elementos_mapa', 'articulos', 'existencias', 'historial', 'perfiles',
                           'coches', 'limpieza_puntos', 'limpiezas', 'limpieza_resultados', 'limpieza_eventos'] LOOP
    PERFORM public.t_exigir('C26 clave ' || k, jsonb_typeof(d -> k) = 'array', 'falta la clave o no es un array: ' || k);
  END LOOP;
  PERFORM public.t_exigir('C26 clave fecha de siempre', d ? 'fecha', 'falta la clave fecha');
  PERFORM public.t_exigir('C26 la copia lleva los datos de Limpieza',
    jsonb_array_length(d -> 'coches') >= 4
    AND jsonb_array_length(d -> 'limpieza_puntos') >= 4
    AND jsonb_array_length(d -> 'limpiezas') >= 9
    AND jsonb_array_length(d -> 'limpieza_resultados') >= 4
    AND jsonb_array_length(d -> 'limpieza_eventos') >= 9,
    'recuentos: coches ' || jsonb_array_length(d -> 'coches') || ', puntos ' || jsonb_array_length(d -> 'limpieza_puntos')
      || ', limpiezas ' || jsonb_array_length(d -> 'limpiezas') || ', resultados ' || jsonb_array_length(d -> 'limpieza_resultados')
      || ', eventos ' || jsonb_array_length(d -> 'limpieza_eventos'));
  PERFORM public.t_exigir('C26 los datos de siempre siguen',
    jsonb_array_length(d -> 'articulos') >= 1 AND jsonb_array_length(d -> 'elementos_mapa') >= 1
    AND jsonb_array_length(d -> 'existencias') >= 1 AND jsonb_array_length(d -> 'historial') >= 1
    AND jsonb_array_length(d -> 'perfiles') >= 5,
    'se perdieron datos del almacén en la copia');
  PERFORM public.t_exigir('C26 perfiles conserva sus campos',
    (SELECT bool_and(p ? 'id' AND p ? 'nombre' AND p ? 'email' AND p ? 'rol' AND p ? 'activo') FROM jsonb_array_elements(d -> 'perfiles') p),
    'perfiles cambió de forma');
  PERFORM public.t_exigir('C26 sin ficheros de fotos',
    NOT EXISTS (SELECT 1 FROM jsonb_object_keys(d) key WHERE key ILIKE '%foto%' OR key ILIKE '%storage%' OR key ILIKE '%objects%'),
    'la copia incluye una clave de fotos o de Storage');
END $$;
SELECT public.t_exigir('C26 hacer_copia sigue cerrada a la app',
  NOT has_function_privilege('anon', 'public.hacer_copia()', 'EXECUTE') AND NOT has_function_privilege('authenticated', 'public.hacer_copia()', 'EXECUTE'),
  'anon o authenticated pueden ejecutar hacer_copia()');

-- Criterio T8: copias_seguridad solo la lee el admin.
-- Esperado: equipo y limpieza no ven ninguna copia; admin ve la de hoy.
SELECT public.t_como(public.t_id('equipo'));
SELECT public.t_ver('T8 equipo no lee copias', 'SELECT 1 FROM public.copias_seguridad', 0);
SELECT public.t_como(public.t_id('limp'));
SELECT public.t_ver('T8 limpieza no lee copias', 'SELECT 1 FROM public.copias_seguridad', 0);
SELECT public.t_como(public.t_id('admin1'));
SELECT public.t_ver_min('T8 control: admin lee la copia de hoy', 'SELECT 1 FROM public.copias_seguridad WHERE fecha = current_date', 1);
RESET ROLE;

-- =============================================================================
-- FIN
-- =============================================================================
DO $$
BEGIN
  RAISE NOTICE 'TODAS LAS PRUEBAS DE RLS Y REGLAS DE LIMPIEZA (FASE 2) PASAN. Se deshace todo con ROLLBACK.';
END $$;

ROLLBACK;
