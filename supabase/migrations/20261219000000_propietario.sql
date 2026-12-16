-- Cuenta del creador («propietario»): una sola cuenta protegida que además puede
-- revisar sus propias limpiezas (fase R2 de docs/PLANNING.md, decidido por Alberto
-- el 2026-12-16). Va después de 20261218000000_limpieza_notas_jefe.sql.
--
-- ---------------------------------------------------------------------------
-- QUÉ CAMBIA
-- ---------------------------------------------------------------------------
--   · columna nueva perfiles.propietario (por defecto false). Como mucho una cuenta
--     la tiene, y tiene que ser un admin activo. Esta migración NO marca a nadie: se
--     hace aparte (ver «Cómo se pone la marca»), y aquí no va ni correo ni id;
--   · trigger proteger_propietario en perfiles. Nadie (ni otro administrador, ni la
--     clave de servicio, ni el panel, ni la propia persona) borra esa cuenta, le
--     cambia id, rol o acceso, ni pone, quita o mueve la marca. Lo demás (nombre,
--     correo) solo lo cambia ella misma. También frena borrar su usuario desde
--     Authentication (el borrado en cascada) y vaciar la tabla con TRUNCATE;
--   · el propietario aprueba y rechaza también las limpiezas que ha hecho él. Las
--     demás reglas no cambian, tampoco para él: una aprobada es definitiva, rechazar
--     exige comentario y no se envía nada incompleto;
--   · se quita la restricción limpiezas_nadie_se_revisa (por qué basta el trigger, en
--     el apartado 5);
--   · hacer_copia() guarda la marca dentro de cada perfil. Conserva todo lo demás.
--
-- Código de error nuevo (HINT): «propietario». Sus mensajes no llevan la palabra
-- «administrador» a propósito: la app y la función «usuarios» la buscan para
-- reconocer «Tiene que quedar al menos un administrador».
--
-- ---------------------------------------------------------------------------
-- CÓMO SE PONE, SE CAMBIA Y SE QUITA LA MARCA
-- ---------------------------------------------------------------------------
-- Solo desde SQL (editor de Supabase), con la marca de transacción. <id> es el id de
-- la cuenta: no se escribe en ningún archivo del repositorio. Cada UPDATE tiene que
-- cambiar una fila; si cambia 0, el id no es de ningún perfil.
--   Ponerla (la cuenta tiene que ser admin y estar activa; si no, error 23514):
--     BEGIN;
--     SET LOCAL verdnatura.propietario = 'si';
--     UPDATE public.perfiles SET propietario = true WHERE id = '<id>';
--     COMMIT;
--   Pasarla a otra cuenta (primero se quita: dos a la vez dan error 23505):
--     BEGIN;
--     SET LOCAL verdnatura.propietario = 'si';
--     UPDATE public.perfiles SET propietario = false WHERE propietario;
--     UPDATE public.perfiles SET propietario = true WHERE id = '<id>';
--     COMMIT;
--   Quitarla (la cuenta queda como un administrador más):
--     BEGIN;
--     SET LOCAL verdnatura.propietario = 'si';
--     UPDATE public.perfiles SET propietario = false WHERE propietario;
--     COMMIT;
-- Siempre SET LOCAL, que acaba con la transacción; nunca SET a secas.
--
-- ---------------------------------------------------------------------------
-- POLÍTICAS EXISTENTES QUE CAMBIAN DE EFECTO
-- ---------------------------------------------------------------------------
-- Ninguna se redefine y no se toca ninguna función de rol (es_usuario(), es_admin(),
-- en_limpieza()). Las dos funciones que se redefinen, limpieza_reglas() y
-- hacer_copia(), no las usa ninguna política. Efecto indirecto:
--   · «Cambiar perfiles» (es_admin()) sigue igual, pero el trigger rechaza después lo
--     que toque la cuenta protegida o la marca;
--   · «Cambiar limpiezas» (en_limpieza()) sigue igual; el trigger deja al propietario
--     revisar las suyas;
--   · «Ver perfiles» (es_usuario()) enseña también la columna nueva: admin y equipo
--     pueden ver qué cuenta es la del creador.
--
-- ---------------------------------------------------------------------------
-- COMPATIBILIDAD CON LA APP PUBLICADA
-- ---------------------------------------------------------------------------
-- Se puede aplicar con la app actual abierta: la columna tiene valor por defecto y,
-- mientras no haya ninguna cuenta marcada, solo cambia que TRUNCATE queda bloqueado.
-- Con la cuenta ya marcada y la app antigua, tocar esa cuenta desde Usuarios da error
-- sin cambiar nada, y en Revisar sus propias limpiezas siguen saliendo con los botones
-- desactivados.
-- Orden: 1) esta migración; 2) desplegar la función «usuarios» (la nueva lee la columna:
-- antes de la migración fallaría); 3) poner la marca; 4) publicar la app. La función va
-- antes que la marca porque el trigger no ve las contraseñas (están en auth.users): hasta
-- desplegarla, otro administrador podría cambiarle la contraseña al propietario.
--
-- ---------------------------------------------------------------------------
-- LO QUE ESTO NO PROTEGE
-- ---------------------------------------------------------------------------
-- Quien tenga acceso al panel de Supabase puede poner la marca de transacción, apagar el
-- trigger o, en Authentication, cambiar la contraseña o el correo con el que se entra, o
-- bloquear la entrada. La clave de servicio también llega a esto último, y al borrado suave
-- de la cuenta (no borra la fila, así que no hay cascada que frenar); en la app solo la usa
-- la función «usuarios», que no toca la cuenta del creador si la llama otra persona.
--
-- ---------------------------------------------------------------------------
-- CÓMO VOLVER ATRÁS
-- ---------------------------------------------------------------------------
-- Antes, volver a desplegar la función «usuarios» anterior y publicar la app anterior
-- (las nuevas leen la columna). Después, con otra migración y en este orden:
--   1. hacer_copia() como en 20261218000000_limpieza_notas_jefe.sql, apartado 4;
--   2. limpieza_reglas() como en 20261210000000_limpieza_reasignar_y_fotos.sql, apartado 4;
--   3. ALTER TABLE public.limpiezas ADD CONSTRAINT limpiezas_nadie_se_revisa
--        CHECK (revisado_por IS NULL OR limpiado_por IS NULL OR revisado_por <> limpiado_por)
--        NOT VALID;   -- NOT VALID: puede haber ya limpiezas revisadas por quien las hizo
--   4. DROP TRIGGER proteger_propietario ON public.perfiles;
--      DROP TRIGGER proteger_propietario_vaciado ON public.perfiles;
--      DROP FUNCTION public.proteger_propietario();
--      DROP FUNCTION public.es_propietario();
--   5. ALTER TABLE public.perfiles DROP COLUMN propietario;   -- se lleva el CHECK y el índice
--
-- ---------------------------------------------------------------------------
-- AVISOS ESPERABLES DE get_advisors
-- ---------------------------------------------------------------------------
-- Ninguno nuevo de seguridad: las funciones llevan search_path fijo y es_propietario(),
-- que es SECURITY DEFINER, no la puede ejecutar ni anon ni authenticated. En rendimiento
-- puede salir (INFO) que el índice perfiles_un_propietario no se usa: está para impedir
-- dos propietarios, no para acelerar consultas.

-- Si otra transacción tiene perfiles o limpiezas ocupadas más de 5 segundos, la migración
-- falla sin cambiar nada, en vez de dejar la app en cola detrás. Solo dura esta transacción.
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. La marca: como mucho una cuenta, y siempre un admin activo
-- ---------------------------------------------------------------------------
ALTER TABLE public.perfiles
  ADD COLUMN propietario BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT perfiles_propietario_admin_activo
    CHECK (NOT propietario OR (rol = 'admin' AND activo));

CREATE UNIQUE INDEX perfiles_un_propietario ON public.perfiles (propietario) WHERE propietario;

-- ---------------------------------------------------------------------------
-- 2. Proteger la cuenta del creador
-- ---------------------------------------------------------------------------
-- Vía autorizada: la transacción ha puesto verdnatura.propietario = 'si' Y quien ejecuta no
-- es un rol de la API. Hacen falta las dos cosas:
--   · la marca sola no basta para anon, authenticated ni service_role. Además, desde la API
--     no se puede poner (PostgREST no expone set_config);
--   · el usuario solo tampoco: al borrar una cuenta en Authentication, la cascada borra el
--     perfil como el dueño de la tabla (postgres), y eso tiene que quedar bloqueado.
-- SECURITY INVOKER a propósito: con SECURITY DEFINER, current_user sería siempre el dueño.
--
-- Un UPDATE que no cambia ningún valor pasa, lo haga quien lo haga: no hay nada que
-- proteger. Se compara la fila entera, así que una columna futura queda protegida sola.
--
-- Convivencia con queda_un_admin (AFTER, por sentencia): este va antes (BEFORE, por fila),
-- así que al tocar la cuenta protegida sale este error y no el de «último administrador».
-- queda_un_admin no cambia y sigue valiendo si no hay ninguna cuenta marcada.
CREATE FUNCTION public.proteger_propietario()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF coalesce(current_setting('verdnatura.propietario', true), '') = 'si'
     AND current_user NOT IN ('anon', 'authenticated', 'service_role') THEN
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
      RETURN NEW;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'La lista de perfiles no se puede vaciar: la cuenta del creador está protegida'
      USING HINT = 'propietario';
  END IF;

  -- La marca no se pone, se quita ni se mueve
  IF (TG_OP = 'INSERT' AND NEW.propietario)
     OR (TG_OP = 'UPDATE' AND NEW.propietario IS DISTINCT FROM OLD.propietario) THEN
    RAISE EXCEPTION 'La marca de cuenta del creador está protegida y no se puede cambiar'
      USING HINT = 'propietario';
  END IF;

  -- La cuenta protegida no se borra ni cambia de id, rol o acceso; lo demás, solo ella misma
  IF TG_OP = 'DELETE' THEN
    IF OLD.propietario THEN
      RAISE EXCEPTION 'La cuenta del creador está protegida y no se puede borrar'
        USING HINT = 'propietario';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.propietario THEN
    IF (NEW.id, NEW.rol, NEW.activo) IS DISTINCT FROM (OLD.id, OLD.rol, OLD.activo)
       OR (NEW IS DISTINCT FROM OLD AND auth.uid() IS DISTINCT FROM OLD.id) THEN
      RAISE EXCEPTION 'La cuenta del creador está protegida y no se puede cambiar'
        USING HINT = 'propietario';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.proteger_propietario() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER proteger_propietario BEFORE INSERT OR UPDATE OR DELETE ON public.perfiles
  FOR EACH ROW EXECUTE FUNCTION public.proteger_propietario();

-- TRUNCATE no pasa por los triggers de fila ni por la RLS, y Supabase da ese permiso a los
-- roles de la API en cada tabla. También salta con TRUNCATE auth.users CASCADE.
CREATE TRIGGER proteger_propietario_vaciado BEFORE TRUNCATE ON public.perfiles
  FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_propietario();

-- ---------------------------------------------------------------------------
-- 3. es_propietario(): quien hace la petición es la cuenta del creador
-- ---------------------------------------------------------------------------
-- Nadie de la app la puede ejecutar: solo la llama limpieza_reglas(), que es SECURITY
-- DEFINER y corre como su dueño. La app lee la columna de perfiles.
CREATE FUNCTION public.es_propietario()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.perfiles
    WHERE id = auth.uid() AND propietario AND activo AND rol = 'admin'
  );
$$;
REVOKE EXECUTE ON FUNCTION public.es_propietario() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Reglas de limpiezas: el propietario revisa también las suyas
-- ---------------------------------------------------------------------------
-- Copia exacta de la versión de 20261210000000_limpieza_reasignar_y_fotos.sql (la última),
-- salvo una condición: la regla «propia» no se aplica al propietario.
CREATE OR REPLACE FUNCTION public.limpieza_reglas()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  yo UUID := auth.uid();
  puntos INTEGER;
  faltan TEXT;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.coche_id IS DISTINCT FROM OLD.coche_id
     OR NEW.semana IS DISTINCT FROM OLD.semana THEN
    RAISE EXCEPTION 'Una limpieza no cambia de coche ni de semana'
      USING HINT = 'sin_permiso';
  END IF;
  NEW.created_at := OLD.created_at;

  -- Una aprobada no cambia, ni siquiera «aprobándola» otra vez (va antes de la
  -- regla de «mismo estado» para que no pase como un cambio vacío). El código
  -- depende de lo que se intentaba hacer: revisarla otra vez, volver a enviarla
  -- o devolverla a pendiente.
  IF OLD.estado = 'aprobada' THEN
    IF NEW.estado IN ('aprobada', 'rechazada') THEN
      RAISE EXCEPTION 'Esta limpieza ya está aprobada y no cambia'
        USING HINT = 'ya_revisada';
    ELSIF NEW.estado = 'enviada' THEN
      RAISE EXCEPTION 'Esta limpieza ya está aprobada y no cambia'
        USING HINT = 'no_pendiente';
    ELSE
      RAISE EXCEPTION 'Esta limpieza ya está aprobada y no cambia'
        USING HINT = 'sin_permiso';
    END IF;
  END IF;

  IF NEW.estado = OLD.estado THEN
    -- Reasignar (M5): solo desde reasignar_limpieza(), con sus mismas condiciones
    IF OLD.estado = 'rechazada'
       AND current_setting('verdnatura.reasignar', true) = OLD.id::text
       AND NEW.limpiado_por IS DISTINCT FROM OLD.limpiado_por
       AND NEW.limpiado_por IS NOT NULL
       AND (NEW.limpiado_en, NEW.revisado_por, NEW.revisado_en, NEW.comentario)
           IS NOT DISTINCT FROM (OLD.limpiado_en, OLD.revisado_por, OLD.revisado_en, OLD.comentario)
       AND yo IS NOT NULL
       AND public.es_admin()
       AND NOT public.persona_en_limpieza(OLD.limpiado_por)
       AND public.persona_en_limpieza(NEW.limpiado_por)
       AND NEW.limpiado_por IS DISTINCT FROM OLD.revisado_por THEN
      RETURN NEW;
    END IF;

    -- Sin cambio de estado no se puede tocar nada de lo que pone la base de datos
    IF (NEW.limpiado_por, NEW.limpiado_en, NEW.revisado_por, NEW.revisado_en, NEW.comentario)
       IS DISTINCT FROM (OLD.limpiado_por, OLD.limpiado_en, OLD.revisado_por, OLD.revisado_en, OLD.comentario) THEN
      RAISE EXCEPTION 'Una limpieza solo cambia al enviarla, aprobarla o rechazarla'
        USING HINT = 'sin_permiso';
    END IF;
    RETURN NEW;
  END IF;

  -- Enviar («Marcar como limpio»)
  IF NEW.estado = 'enviada' THEN
    IF OLD.estado NOT IN ('pendiente', 'rechazada') THEN
      RAISE EXCEPTION 'Solo se puede enviar una limpieza pendiente o rechazada'
        USING HINT = 'no_pendiente';
    END IF;
    IF yo IS NULL OR NOT public.en_limpieza() THEN
      RAISE EXCEPTION 'No tienes acceso a Limpieza'
        USING HINT = 'sin_permiso';
    END IF;
    -- Si quien la hizo ya no está, un admin se la reasigna a otra persona (M5)
    IF OLD.limpiado_por IS NOT NULL AND OLD.limpiado_por <> yo THEN
      RAISE EXCEPTION 'Esta limpieza es de otra persona: no la puedes enviar. Si esa persona ya no está, el jefe te la puede reasignar'
        USING HINT = 'no_suya';
    END IF;

    SELECT count(*) INTO puntos
    FROM limpieza_puntos p
    WHERE p.activo AND (p.coche_id IS NULL OR p.coche_id = NEW.coche_id);
    IF puntos = 0 THEN
      RAISE EXCEPTION 'Este coche no tiene puntos de limpieza: el jefe tiene que darlos de alta antes de enviar'
        USING HINT = 'sin_puntos';
    END IF;

    -- Falta un punto si no está marcado o si pide foto y no la tiene. La foto
    -- tiene que existir de verdad en el bucket, no basta con una ruta escrita.
    SELECT string_agg(p.nombre, ', ' ORDER BY p.orden, p.nombre) INTO faltan
    FROM limpieza_puntos p
    LEFT JOIN limpieza_resultados r ON r.limpieza_id = NEW.id AND r.punto_id = p.id
    WHERE p.activo
      AND (p.coche_id IS NULL OR p.coche_id = NEW.coche_id)
      AND (r.punto_id IS NULL
           OR NOT r.hecho
           OR (p.pide_foto AND coalesce(btrim(r.ruta_foto), '') = '')
           OR (p.pide_foto AND NOT EXISTS (
                 SELECT 1 FROM storage.objects o
                 WHERE o.bucket_id = 'fotos-limpieza'
                   AND o.name = r.ruta_foto
               )));
    IF faltan IS NOT NULL THEN
      RAISE EXCEPTION 'No se puede enviar: faltan puntos por marcar o fotos por hacer (%)', faltan
        USING DETAIL = faltan, HINT = 'incompleta';
    END IF;

    NEW.limpiado_por := yo;
    NEW.limpiado_en := now();
    NEW.revisado_por := NULL;
    NEW.revisado_en := NULL;
    -- El comentario del rechazo anterior queda en limpieza_eventos
    NEW.comentario := '';
    RETURN NEW;
  END IF;

  -- Revisar (aprobar o rechazar)
  IF NEW.estado IN ('aprobada', 'rechazada') THEN
    IF OLD.estado <> 'enviada' THEN
      RAISE EXCEPTION 'Solo se puede aprobar o rechazar una limpieza enviada'
        USING HINT = 'ya_revisada';
    END IF;
    IF yo IS NULL OR NOT public.es_admin() THEN
      RAISE EXCEPTION 'Solo el jefe (administrador) puede aprobar o rechazar'
        USING HINT = 'sin_permiso';
    END IF;
    IF OLD.limpiado_por = yo AND NOT public.es_propietario() THEN
      RAISE EXCEPTION 'No puedes revisar una limpieza que has hecho tú: la tiene que revisar otro administrador'
        USING HINT = 'propia';
    END IF;
    NEW.comentario := btrim(coalesce(NEW.comentario, ''));
    IF NEW.estado = 'rechazada' AND NEW.comentario = '' THEN
      RAISE EXCEPTION 'Para rechazar una limpieza hay que escribir un comentario'
        USING HINT = 'sin_comentario';
    END IF;
    NEW.limpiado_por := OLD.limpiado_por;
    NEW.limpiado_en := OLD.limpiado_en;
    NEW.revisado_por := yo;
    NEW.revisado_en := now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Una limpieza no puede volver a «%»', NEW.estado
    USING HINT = 'sin_permiso';
END;
$$;
-- CREATE OR REPLACE conserva los permisos; se repite por claridad
REVOKE EXECUTE ON FUNCTION public.limpieza_reglas() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Fuera la restricción limpiezas_nadie_se_revisa
-- ---------------------------------------------------------------------------
-- Prohibía revisado_por = limpiado_por sin excepción, y un CHECK no puede mirar perfiles
-- para saber quién es el propietario. Basta con el trigger limpieza_reglas():
--   · corre en todo UPDATE de limpiezas, también con la clave de servicio, y es él quien
--     escribe limpiado_por y revisado_por;
--   · las filas solo las crea preparar_semana_interna(), siempre pendientes y sin revisor
--     (anon y authenticated no tienen permiso de INSERT);
--   · reasignar_limpieza() no dependía de ella: comprueba es_revisor por su cuenta, y el
--     trigger lo vuelve a comprobar. Por eso no cambia.
-- Lo único que deja de cubrirse es un INSERT a mano de una limpieza ya revisada con la
-- clave de servicio o desde el editor SQL, que la app no hace.
ALTER TABLE public.limpiezas DROP CONSTRAINT limpiezas_nadie_se_revisa;

-- ---------------------------------------------------------------------------
-- 6. Copia nocturna: la versión de 20261218000000_limpieza_notas_jefe.sql con la marca
--    «propietario» dentro de cada perfil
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
    'perfiles', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'email', t.email, 'rol', t.rol, 'activo', t.activo, 'propietario', t.propietario) ORDER BY t.nombre), '[]'::jsonb) FROM public.perfiles t),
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
