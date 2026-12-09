-- Limpieza: reasignar una limpieza rechazada (M5) y fotos a los 90 días desde
-- la última revisión (M6). Decisiones de Alberto del 2026-12-09 (docs/PLANNING.md,
-- apartado A). Va después de 20261208000000_limpieza.sql, que ya está aplicada y
-- no se toca: aquí se redefinen sus funciones con CREATE OR REPLACE.
--
-- ---------------------------------------------------------------------------
-- QUÉ CAMBIA
-- ---------------------------------------------------------------------------
-- M5. Hasta ahora, si se daba de baja (o cambiaba de rol) la cuenta de quien
--     hizo una limpieza rechazada, nadie más podía reenviarla (no_suya). Ahora
--     un administrador la puede reasignar con reasignar_limpieza(limpieza,
--     persona), solo si:
--       · la limpieza está «rechazada»;
--       · quien la hizo ya no está activo o ya no tiene rol admin o limpieza;
--       · la persona nueva está activa con rol limpieza o admin;
--       · la persona nueva no es quien la rechazó (nadie revisa lo suyo).
--     Cambia solo limpiado_por (fecha, revisor y comentario se quedan) y deja
--     un evento «reasignada» en limpieza_eventos (se amplía su CHECK).
--     limpieza_reglas() se redefine sin el TODO M5 y con la vía de reasignar.
-- M6. Una limpieza rechazada hace más de 90 días perdía también las fotos que
--     se subían al corregirla, porque se contaba desde limpiado_en. Ahora, en
--     fotos_caducadas(), vaciar_fotos() y la vía de la marca de
--     limpieza_resultados_reglas() (las mismas condiciones en las tres):
--       · la limpieza caduca a los 90 días de su última revisión (revisado_en),
--         solo si está aprobada o rechazada (las enviadas se conservan);
--       · y una foto nunca se borra antes de 90 días desde que se subió
--         (storage.objects.created_at). Una foto sin fecha no se borra.
--     Una ruta cuyo objeto ya no está en el bucket (la app ya lo borró) se
--     puede vaciar si la limpieza ha caducado: no queda foto que proteger.
-- Deuda D: semana_de() deja de ser ejecutable por anon (y por PUBLIC).
--
-- ---------------------------------------------------------------------------
-- POLÍTICAS EXISTENTES QUE CAMBIAN DE EFECTO
-- ---------------------------------------------------------------------------
-- Ninguna política cambia de definición, y ninguna usa las funciones que se
-- redefinen aquí (limpieza_reglas, limpieza_resultados_reglas, fotos_caducadas,
-- vaciar_fotos y semana_de no aparecen en ninguna política).
-- Efecto indirecto de M5 (por los datos, no por las políticas): «suya» es
-- limpiado_por, así que tras reasignar, la persona nueva pasa a poder marcar
-- resultados («Marcar», «Cambiar» y «Borrar resultados de limpieza») y subir
-- fotos («Subir fotos de limpieza») de esa limpieza, y la antigua deja de
-- poder, aunque vuelva a estar activa.
--
-- No toca: tablas ni columnas (solo el CHECK de limpieza_eventos.accion), la
-- copia nocturna (no hay tablas nuevas: los eventos «reasignada» ya entran en
-- la clave limpieza_eventos de hacer_copia()), ningún usuario ni rol.
--
-- ---------------------------------------------------------------------------
-- CÓDIGOS DE ERROR NUEVOS (HINT), solo de reasignar_limpieza()
-- ---------------------------------------------------------------------------
--   no_existe ........ la limpieza no existe
--   no_rechazada ..... la limpieza no está rechazada
--   autor_activo ..... quien la hizo sigue activo con rol admin o limpieza
--   persona_invalida . la persona nueva no está activa o no tiene rol admin o limpieza
--   es_revisor ....... la persona nueva es quien rechazó la limpieza
-- Sin ser admin: sin_permiso (ya existía). Un intento de cambiar limpiado_por
-- a mano (sin pasar por la función) sigue dando sin_permiso desde el trigger.
--
-- ---------------------------------------------------------------------------
-- AVISOS ESPERABLES DE get_advisors
-- ---------------------------------------------------------------------------
-- · «SECURITY DEFINER ejecutable por authenticated» en reasignar_limpieza():
--   a propósito, como preparar_semana() y vaciar_fotos(). Comprueba es_admin()
--   dentro y anon no tiene EXECUTE.
-- · Nada nuevo por persona_en_limpieza() (no es SECURITY DEFINER y ni anon ni
--   authenticated la pueden ejecutar) ni por limpieza_evento_reasignada()
--   (función de trigger sin EXECUTE para la app).
-- · semana_de() no es SECURITY DEFINER, así que quitarle anon no cambia los
--   avisos: es limpieza de permisos (deuda D).

-- ---------------------------------------------------------------------------
-- 1. Deuda D: semana_de() solo para quien ha entrado
-- ---------------------------------------------------------------------------
-- Es una función pura (no lee tablas). La usa preparar_semana_interna(), que
-- corre como su dueño, así que no le afecta. authenticated la conserva.
REVOKE EXECUTE ON FUNCTION public.semana_de(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.semana_de(DATE) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. M5: ¿esta persona puede hacer limpiezas? (activa y rol admin o limpieza)
-- ---------------------------------------------------------------------------
-- La comparten reasignar_limpieza() y el trigger limpieza_reglas(), para que
-- las dos comprueben exactamente lo mismo. Es como en_limpieza(), pero para
-- cualquier persona y no solo para quien hace la petición.
-- No es SECURITY DEFINER y nadie de la app la puede ejecutar: solo la llaman
-- funciones SECURITY DEFINER, que corren como su dueño.
CREATE OR REPLACE FUNCTION public.persona_en_limpieza(p_persona UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.perfiles
    WHERE id = p_persona AND activo AND rol IN ('admin', 'limpieza')
  );
$$;
REVOKE EXECUTE ON FUNCTION public.persona_en_limpieza(UUID) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. M5: limpieza_eventos admite la acción «reasignada»
-- ---------------------------------------------------------------------------
-- El CHECK de accion se creó sin nombre en 20261208000000_limpieza.sql. Se
-- busca por la columna (no por el nombre) para no dejar dos CHECK a la vez.
DO $$
DECLARE
  restriccion RECORD;
BEGIN
  FOR restriccion IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attname = 'accion'
    WHERE c.conrelid = 'public.limpieza_eventos'::regclass
      AND c.contype = 'c'
      AND c.conkey = ARRAY[a.attnum]
  LOOP
    EXECUTE format('ALTER TABLE public.limpieza_eventos DROP CONSTRAINT %I', restriccion.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.limpieza_eventos
  ADD CONSTRAINT limpieza_eventos_accion_check
  CHECK (accion IN ('enviada', 'aprobada', 'rechazada', 'reasignada'));

-- ---------------------------------------------------------------------------
-- 4. M5: reglas de limpiezas, con la vía de reasignar (y sin el TODO M5)
-- ---------------------------------------------------------------------------
-- Igual que en 20261208000000_limpieza.sql salvo el bloque «Reasignar» y el
-- mensaje de no_suya. Cómo se reasigna sin abrir un hueco:
--   · reasignar_limpieza() pone la marca de transacción verdnatura.reasignar
--     con el id de la limpieza, hace el UPDATE y la quita.
--   · Aquí, la marca solo deja pasar un cambio de limpiado_por si se cumplen
--     otra vez TODAS las condiciones de la función: la marca es de esta misma
--     limpieza, sigue rechazada, no cambia nada más (ni fecha, ni revisor, ni
--     comentario), quien hace la petición es admin activo, el autor antiguo ya
--     no puede hacer limpiezas, la persona nueva sí y no es quien la rechazó.
--   · Por eso poner la marca a mano no sirve de nada: lo único que deja hacer
--     es lo mismo que reasignar_limpieza(), y solo a un admin. Con cualquier
--     otra combinación sigue el camino de siempre («sin_permiso»).
--   · La marca es local a la transacción (set_config(..., true)) y desde la
--     API no se puede poner (PostgREST no expone set_config).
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
    IF OLD.limpiado_por = yo THEN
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
-- 5. M5: reasignar_limpieza(limpieza, persona)
-- ---------------------------------------------------------------------------
-- La llama el jefe desde la app. Comprueba cada condición con su código
-- (para que la app explique el motivo) y después hace el UPDATE con la marca;
-- el trigger limpieza_reglas() vuelve a comprobarlo todo. FOR UPDATE: si a la
-- vez alguien cambia la limpieza, se espera y se comprueba con lo último.
CREATE OR REPLACE FUNCTION public.reasignar_limpieza(p_limpieza UUID, p_persona UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  la limpiezas%ROWTYPE;
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo el jefe (administrador) puede reasignar una limpieza'
      USING HINT = 'sin_permiso';
  END IF;

  SELECT * INTO la FROM limpiezas WHERE id = p_limpieza FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esa limpieza no existe o ya no está'
      USING HINT = 'no_existe';
  END IF;

  IF la.estado <> 'rechazada' THEN
    RAISE EXCEPTION 'Solo se puede reasignar una limpieza rechazada'
      USING HINT = 'no_rechazada';
  END IF;

  IF public.persona_en_limpieza(la.limpiado_por) THEN
    RAISE EXCEPTION 'Quien hizo esta limpieza sigue teniendo acceso a Limpieza: la tiene que corregir esa persona'
      USING HINT = 'autor_activo';
  END IF;

  IF p_persona IS NULL OR NOT public.persona_en_limpieza(p_persona) THEN
    RAISE EXCEPTION 'La persona nueva tiene que tener la cuenta activa y el rol limpieza o administrador'
      USING HINT = 'persona_invalida';
  END IF;

  -- limpiezas_nadie_se_revisa lo impediría con un 23514: se avisa antes y claro
  IF p_persona = la.revisado_por THEN
    RAISE EXCEPTION 'Quien rechazó esta limpieza no puede quedársela: nadie revisa su propio trabajo'
      USING HINT = 'es_revisor';
  END IF;

  PERFORM set_config('verdnatura.reasignar', la.id::text, true);
  UPDATE limpiezas SET limpiado_por = p_persona WHERE id = la.id;
  PERFORM set_config('verdnatura.reasignar', '', true);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.reasignar_limpieza(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reasignar_limpieza(UUID, UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. M5: evento «reasignada» en el historial de Limpieza
-- ---------------------------------------------------------------------------
-- Como limpieza_evento(): lo escribe un trigger SECURITY DEFINER con
-- autor_peticion() (el admin que reasigna). El comentario dice de quién a quién.
-- Solo salta cuando cambia limpiado_por sin cambiar de estado, y eso solo lo
-- deja pasar limpieza_reglas() por la vía de reasignar.
CREATE OR REPLACE FUNCTION public.limpieza_evento_reasignada()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO limpieza_eventos (limpieza_id, coche_nombre, semana, accion, autor, comentario)
  VALUES (
    NEW.id,
    coalesce((SELECT c.nombre FROM coches c WHERE c.id = NEW.coche_id), ''),
    NEW.semana,
    'reasignada',
    autor_peticion(),
    format('Reasignada de %s a %s',
      coalesce((SELECT p.nombre FROM perfiles p WHERE p.id = OLD.limpiado_por), 'una cuenta que ya no existe'),
      coalesce((SELECT p.nombre FROM perfiles p WHERE p.id = NEW.limpiado_por), 'una cuenta que ya no existe'))
  );
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.limpieza_evento_reasignada() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER limpieza_evento_reasignada AFTER UPDATE OF limpiado_por ON public.limpiezas
  FOR EACH ROW WHEN (OLD.estado = NEW.estado AND OLD.limpiado_por IS DISTINCT FROM NEW.limpiado_por)
  EXECUTE FUNCTION public.limpieza_evento_reasignada();

-- ---------------------------------------------------------------------------
-- 7. M6: reglas de resultados, con la vía de vaciar_fotos() al día
-- ---------------------------------------------------------------------------
-- Igual que en 20261208000000_limpieza.sql salvo las condiciones de la marca,
-- que ahora son las mismas que fotos_caducadas() y vaciar_fotos():
--   · limpieza aprobada o rechazada con revisado_en de hace más de 90 días;
--   · y la foto que se vacía (OLD.ruta_foto) no está en el bucket con menos de
--     90 días ni sin fecha (si ya no está en el bucket, se puede vaciar).
CREATE OR REPLACE FUNCTION public.limpieza_resultados_reglas()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  id_limpieza UUID;
  la limpiezas%ROWTYPE;
  coche_punto UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    id_limpieza := OLD.limpieza_id;
  ELSE
    id_limpieza := NEW.limpieza_id;
  END IF;

  IF TG_OP = 'UPDATE'
     AND (NEW.limpieza_id IS DISTINCT FROM OLD.limpieza_id OR NEW.punto_id IS DISTINCT FROM OLD.punto_id) THEN
    RAISE EXCEPTION 'Un resultado no cambia de limpieza ni de punto'
      USING HINT = 'sin_permiso';
  END IF;

  SELECT * INTO la FROM limpiezas WHERE id = id_limpieza FOR SHARE;
  IF NOT FOUND THEN
    -- Borrado en cascada de la limpieza entera; en un alta avisa la clave foránea
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  -- Vía de vaciar_fotos(): la marca solo vale con las mismas condiciones que
  -- la propia función (ver arriba) y solo para poner ruta_foto a NULL. Si no
  -- se cumplen, sigue la vía normal (que rechaza con «cerrada» si la limpieza
  -- está enviada o aprobada).
  IF TG_OP = 'UPDATE'
     AND current_setting('verdnatura.vaciar_fotos', true) = 'si'
     AND la.estado IN ('aprobada', 'rechazada')
     AND la.revisado_en < now() - interval '90 days'
     AND NOT EXISTS (
       SELECT 1 FROM storage.objects o
       WHERE o.bucket_id = 'fotos-limpieza'
         AND o.name = OLD.ruta_foto
         AND (o.created_at IS NULL OR o.created_at >= now() - interval '90 days')
     )
     AND NEW.ruta_foto IS NULL
     AND NEW.hecho = OLD.hecho THEN
    NEW.created_at := OLD.created_at;
    RETURN NEW;
  END IF;

  IF la.estado IN ('enviada', 'aprobada') THEN
    RAISE EXCEPTION 'Esta limpieza ya está % y no se puede cambiar', la.estado
      USING HINT = 'cerrada';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.ruta_foto := nullif(btrim(NEW.ruta_foto), '');
  IF NEW.ruta_foto IS NOT NULL AND NEW.ruta_foto NOT LIKE la.id::text || '/%' THEN
    RAISE EXCEPTION 'La foto tiene que estar en la carpeta de su limpieza'
      USING HINT = 'foto_invalida';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT p.coche_id INTO coche_punto FROM limpieza_puntos p WHERE p.id = NEW.punto_id;
    IF coche_punto IS NOT NULL AND coche_punto <> la.coche_id THEN
      RAISE EXCEPTION 'Ese punto de limpieza es de otro coche'
        USING HINT = 'sin_permiso';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.limpieza_resultados_reglas() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. M6: fotos_caducadas() desde la última revisión, por foto
-- ---------------------------------------------------------------------------
-- Rutas que hay que borrar del bucket:
--   · objetos del bucket cuya carpeta es una limpieza caducada (aprobada o
--     rechazada con revisado_en de hace más de 90 días) y que se subieron hace
--     más de 90 días (también las fotos repetidas que ya no apunta nadie);
--   · y, por si acaso, las rutas guardadas en resultados de esas limpiezas
--     cuyo objeto ya no está en el bucket o se subió hace más de 90 días.
-- Una foto subida al corregir una rechazada antigua no sale hasta que tenga
-- 90 días. Las enviadas sin revisar se conservan, como antes.
-- SECURITY INVOKER, como antes: el admin ya lee todo eso por la RLS (también
-- todos los objetos de fotos-limpieza, así que el NOT EXISTS ve lo que hay).
CREATE OR REPLACE FUNCTION public.fotos_caducadas()
RETURNS SETOF TEXT
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo los administradores pueden borrar fotos de limpieza'
      USING HINT = 'sin_permiso';
  END IF;

  RETURN QUERY
  WITH caducadas AS (
    SELECT l.id
    FROM public.limpiezas l
    WHERE l.estado IN ('aprobada', 'rechazada')
      AND l.revisado_en < now() - interval '90 days'
  )
  SELECT r.ruta_foto
  FROM public.limpieza_resultados r
  JOIN caducadas c ON c.id = r.limpieza_id
  WHERE r.ruta_foto IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'fotos-limpieza'
        AND o.name = r.ruta_foto
        AND (o.created_at IS NULL OR o.created_at >= now() - interval '90 days')
    )
  UNION
  SELECT o.name
  FROM storage.objects o
  JOIN caducadas c ON split_part(o.name, '/', 1) = c.id::text
  WHERE o.bucket_id = 'fotos-limpieza'
    AND o.created_at < now() - interval '90 days';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.fotos_caducadas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fotos_caducadas() TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. M6: vaciar_fotos(rutas) con las mismas condiciones
-- ---------------------------------------------------------------------------
-- Solo vacía las rutas que devolvería fotos_caducadas(): limpieza caducada
-- desde su última revisión y foto que ya no está en el bucket o que se subió
-- hace más de 90 días. Lo normal es que la app ya la haya borrado del bucket.
CREATE OR REPLACE FUNCTION public.vaciar_fotos(rutas TEXT[])
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  vaciadas INTEGER;
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo los administradores pueden borrar fotos de limpieza'
      USING HINT = 'sin_permiso';
  END IF;
  IF rutas IS NULL OR cardinality(rutas) = 0 THEN
    RETURN 0;
  END IF;

  PERFORM set_config('verdnatura.vaciar_fotos', 'si', true);
  UPDATE limpieza_resultados r
  SET ruta_foto = NULL
  FROM limpiezas l
  WHERE l.id = r.limpieza_id
    AND r.ruta_foto = ANY (rutas)
    AND l.estado IN ('aprobada', 'rechazada')
    AND l.revisado_en < now() - interval '90 days'
    AND NOT EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'fotos-limpieza'
        AND o.name = r.ruta_foto
        AND (o.created_at IS NULL OR o.created_at >= now() - interval '90 days')
    );
  GET DIAGNOSTICS vaciadas = ROW_COUNT;
  PERFORM set_config('verdnatura.vaciar_fotos', '', true);
  RETURN vaciadas;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.vaciar_fotos(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vaciar_fotos(TEXT[]) TO authenticated;
