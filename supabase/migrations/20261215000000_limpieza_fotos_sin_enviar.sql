-- Limpieza: caducan también las fotos de las limpiezas que nunca se envían y
-- las que no son de ninguna limpieza (fase 6 de docs/limpieza/FICHA.md). Va
-- después de 20261210000000_limpieza_reasignar_y_fotos.sql, que ya está aplicada
-- y no se toca: aquí se redefinen tres de sus funciones con CREATE OR REPLACE.
--
-- ---------------------------------------------------------------------------
-- QUÉ CAMBIA
-- ---------------------------------------------------------------------------
-- Hasta ahora solo caducaban las fotos de limpiezas aprobadas o rechazadas. Se
-- quedaban para siempre las de una pendiente que no se envía (por ejemplo, la
-- de un coche dado de baja) y los objetos del bucket cuya carpeta no es ninguna
-- limpieza. La regla completa, desde ahora:
--   · aprobada o rechazada: a los 90 días de su última revisión (igual que antes);
--   · pendiente: cuando su martes (semana) fue hace más de 90 días, esté el
--     coche activo o no. «Hoy» es la fecha de Ámsterdam, como al preparar la semana;
--   · enviada sin revisar: no caduca nunca (igual que antes);
--   · objeto del bucket cuya carpeta no es el id de ninguna limpieza: caduca;
--   · y siempre, además: una foto no se borra antes de 90 días desde que se
--     subió (storage.objects.created_at), ni si no tiene fecha.
-- Al vaciar la ruta, el resultado conserva «hecho». Si la pendiente se retoma,
-- enviarla da «incompleta» (falta la foto) y hay que repetirla: lo comprueba
-- limpieza_reglas(), que no cambia.
--
-- Las condiciones salen de un solo sitio, foto_limpieza_caduca(), que usan
-- fotos_caducadas(), vaciar_fotos() y la vía de la marca de
-- limpieza_resultados_reglas(). Antes estaban copiadas en las tres.
--
-- fotos_caducadas() pasa a ser SECURITY DEFINER. Hace falta: con SECURITY
-- INVOKER corre como authenticated, que no puede ejecutar la función interna, y
-- fallaría con «permission denied». Lo que protege no cambia: lo primero que
-- hace sigue siendo comprobar es_admin(), y el admin ya leía por la RLS todo lo
-- que devuelve. Además, «no es de ninguna limpieza» se decide viendo siempre
-- todas las limpiezas, no las que deje ver la RLS de quien llama.
--
-- No cambian: las firmas, quién puede ejecutar cada función, los códigos de
-- error (HINT) ni el resto del trigger de resultados. La app no se entera.
--
-- ---------------------------------------------------------------------------
-- POLÍTICAS EXISTENTES QUE CAMBIAN DE EFECTO
-- ---------------------------------------------------------------------------
-- Ninguna: ninguna política usa las funciones que se redefinen aquí.
--
-- No toca: tablas, columnas, datos, usuarios ni roles; la copia nocturna (no
-- hay tablas nuevas). Aplicarla no borra ninguna foto: eso lo hace la app
-- cuando un admin pide fotos_caducadas().
--
-- ---------------------------------------------------------------------------
-- AVISOS ESPERABLES DE get_advisors
-- ---------------------------------------------------------------------------
-- · Uno nuevo: «SECURITY DEFINER ejecutable por authenticated» en
--   fotos_caducadas(), a propósito, como ya pasa con vaciar_fotos() y
--   reasignar_limpieza(). Comprueba es_admin() dentro y anon no tiene EXECUTE.
-- · Nada por foto_limpieza_caduca(): no es SECURITY DEFINER y ni anon ni
--   authenticated la pueden ejecutar.

-- ---------------------------------------------------------------------------
-- 1. ¿Ha caducado esta foto? La regla, en un solo sitio
-- ---------------------------------------------------------------------------
-- p_limpieza: la limpieza de la foto. NULL (o un id que no existe) significa
-- que la foto no es de ninguna: entonces solo cuenta la fecha de subida.
-- p_ruta: su nombre en el bucket. Si el objeto ya no está en el bucket (la app
-- ya lo borró), no queda foto que proteger y solo cuenta la limpieza.
-- Está escrita al revés, buscando lo que la protege: caduca si no hay ni una
-- limpieza que aún la necesite ni una foto reciente. Con cualquier dato que
-- falte (una fecha vacía, un estado nuevo), la foto se conserva.
-- No es SECURITY DEFINER y nadie de la app la puede ejecutar: solo la llaman
-- funciones SECURITY DEFINER, que corren como su dueño (como persona_en_limpieza).
CREATE OR REPLACE FUNCTION public.foto_limpieza_caduca(p_limpieza UUID, p_ruta TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    -- La limpieza ya no la necesita
    NOT EXISTS (
      SELECT 1 FROM public.limpiezas l
      WHERE l.id = p_limpieza
        AND (CASE
               WHEN l.estado IN ('aprobada', 'rechazada')
                 THEN l.revisado_en < now() - interval '90 days'
               WHEN l.estado = 'pendiente'
                 THEN l.semana < (now() AT TIME ZONE 'Europe/Amsterdam')::date - 90
               -- enviada: espera la revisión del jefe, no caduca
               ELSE false
             END) IS NOT TRUE
    )
    -- Y no está en el bucket con menos de 90 días (ni sin fecha)
    AND NOT EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'fotos-limpieza'
        AND o.name = p_ruta
        AND (o.created_at IS NULL OR o.created_at >= now() - interval '90 days')
    );
$$;
REVOKE EXECUTE ON FUNCTION public.foto_limpieza_caduca(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Reglas de resultados: la vía de vaciar_fotos() usa la regla común
-- ---------------------------------------------------------------------------
-- Igual que en 20261210000000_limpieza_reasignar_y_fotos.sql salvo las
-- condiciones de la marca, que ahora son foto_limpieza_caduca().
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
  -- la propia función (foto_limpieza_caduca) y solo para poner ruta_foto a
  -- NULL. Si no se cumplen, sigue la vía normal (que rechaza con «cerrada» si
  -- la limpieza está enviada o aprobada).
  IF TG_OP = 'UPDATE'
     AND current_setting('verdnatura.vaciar_fotos', true) = 'si'
     AND public.foto_limpieza_caduca(la.id, OLD.ruta_foto)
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
-- 3. fotos_caducadas(): también las de pendientes antiguas y las de nadie
-- ---------------------------------------------------------------------------
-- Rutas que hay que borrar del bucket, según foto_limpieza_caduca():
--   · las rutas guardadas en resultados (también si el objeto ya no está en el
--     bucket, para que la app acabe de vaciarlas);
--   · y los objetos del bucket, también las fotos repetidas que ya no apunta
--     ningún resultado y los que no están en la carpeta de ninguna limpieza.
-- El id de la limpieza es la primera parte del nombre, comparada como texto
-- igual que en la política «Subir fotos de limpieza».
-- SECURITY DEFINER desde esta migración (el motivo, arriba).
CREATE OR REPLACE FUNCTION public.fotos_caducadas()
RETURNS SETOF TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo los administradores pueden borrar fotos de limpieza'
      USING HINT = 'sin_permiso';
  END IF;

  RETURN QUERY
  SELECT r.ruta_foto
  FROM public.limpieza_resultados r
  WHERE r.ruta_foto IS NOT NULL
    AND public.foto_limpieza_caduca(r.limpieza_id, r.ruta_foto)
  UNION
  -- Se compara como texto: una carpeta que no es un uuid no se convierte nunca
  SELECT o.name
  FROM storage.objects o
  LEFT JOIN public.limpiezas l ON l.id::text = split_part(o.name, '/', 1)
  WHERE o.bucket_id = 'fotos-limpieza'
    AND o.name IS NOT NULL
    AND public.foto_limpieza_caduca(l.id, o.name);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.fotos_caducadas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fotos_caducadas() TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. vaciar_fotos(rutas) con la regla común
-- ---------------------------------------------------------------------------
-- Solo vacía las rutas que devolvería fotos_caducadas(). Lo normal es que la
-- app ya haya borrado esas fotos del bucket. Las que no son de ninguna limpieza
-- no tienen resultado que vaciar: se pueden mandar en la lista y no cuentan.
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
  WHERE r.ruta_foto = ANY (rutas)
    AND public.foto_limpieza_caduca(r.limpieza_id, r.ruta_foto);
  GET DIAGNOSTICS vaciadas = ROW_COUNT;
  PERFORM set_config('verdnatura.vaciar_fotos', '', true);
  RETURN vaciadas;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.vaciar_fotos(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vaciar_fotos(TEXT[]) TO authenticated;
