-- Limpieza: al volver la red, una foto en cola no pisa otra más nueva hecha desde otro
-- móvil (mejora 11, fase R4 de docs/PLANNING.md). Va después de
-- 20261220000000_limpieza_orden_y_tiempo_real.sql. Las ya aplicadas no se tocan: aquí se
-- redefine con CREATE OR REPLACE la función del trigger de resultados, cuya última versión
-- está en 20261215000000_limpieza_fotos_sin_enviar.sql.
--
-- ---------------------------------------------------------------------------
-- QUÉ CAMBIA
-- ---------------------------------------------------------------------------
--   · columna nueva limpieza_resultados.foto_en (TIMESTAMPTZ, admite NULL, por defecto
--     now()): cuándo se hizo la foto de ruta_foto. La app nueva la manda junto con
--     ruta_foto, con la hora a la que se hizo la foto en el móvil. Las filas que ya hay
--     se quedan con NULL (la columna se crea sin valor y el valor por defecto se pone
--     después: no se escribe ningún dato);
--   · limpieza_resultados_reglas(), el trigger BEFORE INSERT OR UPDATE OR DELETE que ya
--     existe, decide qué foto se queda. Va ahí y no en un trigger nuevo porque tiene que
--     ir DESPUÉS de lo que ya hace (rechazar una limpieza enviada o aprobada, limpiar la
--     ruta y comprobar su carpeta) y ANTES de update_limpieza_resultados_updated_at, y
--     porque la vía de vaciar_fotos() sale de él antes de llegar a la regla.
--
-- La regla, cuando llega una ruta_foto distinta de la guardada y no vacía:
--   · si la fila ya tiene foto y fecha (ruta_foto y foto_en) y la foto_en nueva es NULL o
--     anterior a la guardada, se conservan la ruta_foto, la foto_en y el hecho de antes,
--     SIN error. «La más nueva gana» también para hecho: una foto vieja en cola no vuelve
--     a marcar un punto que alguien desmarcó después desde otro móvil (lo normal es que la
--     fila ya tenga hecho = true y no cambie nada). La fila que devuelve la petición lleva
--     la ruta y el hecho que se quedaron; si la ruta no es la que mandó, la app avisa;
--   · si es igual o posterior, gana la nueva (con la misma hora gana la que llega después);
--   · si llega sin foto_en nueva, es la app publicada: pisa como hasta ahora y foto_en
--     pasa a now(), la hora a la que llega (ver «Compatibilidad»).
-- Además:
--   · Reloj del móvil adelantado: una foto_en posterior a now() se guarda como now(),
--     sin margen. Una foto no puede ser de después de que llegue: cualquier hora futura
--     es un reloj adelantado, y la hora de llegada es lo más cerca de la verdad que
--     sabemos. Con un margen (por ejemplo, 5 minutos) una foto con el reloj adelantado
--     se quedaría además en el futuro y ganaría a las que se hagan en esos minutos desde
--     otro móvil.
--     Límite que no tiene solución sin una hora fiable del móvil: en una foto en cola,
--     entre que se hace y que llega pueden pasar minutos u horas. Si ese móvil tiene el
--     reloj adelantado, su hora se recorta a la de llegada y gana a las fotos hechas
--     mientras tanto desde otros móviles, aunque sean más nuevas. Al revés, un reloj
--     ATRASADO hace que sus fotos parezcan viejas y pierdan frente a una que ya esté
--     guardada. La base de datos no puede saber la hora real de la foto.
--   · foto_en va siempre con su foto: sin ruta_foto queda NULL (también al vaciar a los
--     90 días), y un cambio que no trae ruta nueva no la toca (la fecha no se puede
--     cambiar sola, así nadie «adelanta» la suya para que pierdan las demás).
--   · Quitar la foto (ruta_foto a NULL) no pasa por la regla: no es una foto que llega.
--     Hoy solo lo hace vaciar_fotos(); la app nunca manda una ruta vacía.
--
-- Sin cambios: quién puede escribir (RLS), los errores y sus HINT (cerrada, sin_permiso,
-- foto_invalida), marcar o desmarcar la casilla sin foto, la vía de vaciar_fotos() (salvo
-- que vacía también foto_en), la firma y
-- los permisos de la función, y los triggers de la tabla (los mismos dos, en el mismo
-- orden).
--
-- Lo que se ha revisado y no cambia:
--   · Una limpieza enviada o aprobada sigue sin cambiar: la comprobación «cerrada» va
--     antes que la regla, así que un cambio con una foto que no se guardaría sigue
--     dando error, no un «bien» sin hacer nada. Lo mismo con la carpeta de la foto.
--   · limpieza_reglas() (en limpiezas, al enviar) mira ruta_foto y el objeto del bucket;
--     la foto que se queda está en el bucket, así que «incompleta» sale igual que antes.
--   · hacer_copia() copia limpieza_resultados con to_jsonb(t): la columna nueva entra
--     sola en la copia, con las mismas claves de siempre. No se redefine.
--   · Tiempo real: limpieza_resultados ya está en supabase_realtime; la columna nueva
--     viaja a quien lee la tabla («Ver resultados de limpieza», en_limpieza()). Es la
--     hora de una foto que ya puede ver: inocuo.
--   · El informe y el historial de la app no leen esta columna (deFila lee los campos
--     por nombre) y ninguna función SQL lee limpieza_resultados con SELECT * a un tipo
--     fijo, salvo hacer_copia() (arriba).
--   · fotos_caducadas(): la foto que no se guarda sigue en el bucket sin que la apunte
--     ningún resultado. La recoge la segunda parte de la función (objetos del bucket por
--     carpeta) con foto_limpieza_caduca(): se borra cuando caduque su limpieza y tenga
--     90 días, como cualquier foto repetida. No cambia.
--
-- ---------------------------------------------------------------------------
-- POLÍTICAS EXISTENTES QUE CAMBIAN DE EFECTO
-- ---------------------------------------------------------------------------
-- Ninguna: no se redefine ninguna política ni ninguna función que use una política
-- (limpieza_resultados_reglas() solo la usa su trigger). Las cuatro políticas de
-- limpieza_resultados siguen decidiendo quién escribe; la regla nueva solo decide qué
-- foto se queda en una fila que ya se podía cambiar.
--
-- ---------------------------------------------------------------------------
-- COMPATIBILIDAD CON LA APP PUBLICADA
-- ---------------------------------------------------------------------------
-- La app publicada guarda con un upsert de PostgREST con onConflict limpieza_id,punto_id
-- y manda solo {limpieza_id, punto_id, hecho} o {..., ruta_foto}. PostgREST lo convierte
-- en INSERT (esas columnas) ... ON CONFLICT (limpieza_id, punto_id) DO UPDATE SET
-- <solo esas columnas> = EXCLUDED.<columna>. Por eso:
--   · Fila que ya existe: foto_en no está en el SET, así que en el trigger
--     NEW.foto_en = OLD.foto_en. La regla lo trata como «llega sin fecha»: gana, como
--     hasta ahora, y foto_en pasa a now(). Así una foto en cola de la app nueva que se
--     hizo antes de que llegara esta no la pisa después.
--   · Fila nueva: foto_en no está en el INSERT y toma el valor por defecto, now(). Mismo
--     efecto. Si se manda foto_en = null a propósito, queda NULL (foto sin fecha: la
--     siguiente gana siempre). Ninguna de las dos apps lo hace.
--   · Marcar una casilla (sin ruta_foto) no cambia nada: la foto y su fecha se quedan.
-- Es decir: la app publicada sigue pisando como hasta ahora y no ve ningún error nuevo.
-- Al revés no: la app nueva manda foto_en, y sin esta columna PostgREST rechaza el
-- guardado (PGRST204). Esta migración se aplica ANTES de publicar la app nueva.
--
-- ---------------------------------------------------------------------------
-- CÓMO VOLVER ATRÁS
-- ---------------------------------------------------------------------------
-- Primero se vuelve a publicar la app anterior y se recargan las pestañas abiertas (la
-- nueva manda foto_en y fallaría sin la columna). Después, con otra migración:
--   · volver a crear limpieza_resultados_reglas() tal como está en
--     20261215000000_limpieza_fotos_sin_enviar.sql (apartado 2), sin las líneas de foto_en;
--   · ALTER TABLE public.limpieza_resultados DROP COLUMN foto_en;
-- En ese orden: la función de esta migración usa la columna. Solo se pierden las horas de
-- las fotos; las fotos y las rutas se quedan.
--
-- ---------------------------------------------------------------------------
-- AVISOS ESPERABLES DE get_advisors
-- ---------------------------------------------------------------------------
-- Ninguno nuevo: la función sigue siendo SECURITY DEFINER con search_path fijo y sin
-- EXECUTE para PUBLIC, anon ni authenticated (solo la llama su trigger). Una columna
-- nueva en una tabla con RLS no da aviso.

-- Si otra transacción tiene ocupada la tabla más de 5 segundos, la migración falla sin
-- cambiar nada, en vez de esperar. Solo dura esta transacción.
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Columna nueva: cuándo se hizo la foto
-- ---------------------------------------------------------------------------
-- Primero sin valor por defecto: las filas que ya hay se quedan con NULL (con el valor
-- por defecto en el ADD COLUMN, todas recibirían la hora de la migración).
ALTER TABLE public.limpieza_resultados ADD COLUMN foto_en TIMESTAMPTZ;
-- Después, para las filas nuevas que no la mandan (app publicada): la hora de llegada
ALTER TABLE public.limpieza_resultados ALTER COLUMN foto_en SET DEFAULT now();

COMMENT ON COLUMN public.limpieza_resultados.foto_en IS
  'Cuándo se hizo la foto de ruta_foto (hora del móvil, nunca posterior a su llegada). NULL si no hay foto o es de antes de 20261221000000. Una foto más vieja no pisa a una más nueva: lo decide limpieza_resultados_reglas().';

-- ---------------------------------------------------------------------------
-- 2. Reglas de resultados: la foto más nueva gana
-- ---------------------------------------------------------------------------
-- Igual que en 20261215000000_limpieza_fotos_sin_enviar.sql, más dos cosas: la vía de
-- vaciar_fotos() vacía también foto_en, y el bloque «La foto más nueva gana» del final.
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
    -- Nuevo: sin foto no queda su fecha (esta vía solo puede quitar, nunca poner)
    NEW.foto_en := NULL;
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

  -- La foto más nueva gana (20261221000000). Va después de todo lo anterior: una
  -- limpieza cerrada o una ruta fuera de su carpeta siguen dando su error.
  -- «Reloj adelantado»: una hora futura se guarda como la de llegada (now()). Se hace
  -- con CASE y no con LEAST, que se salta los NULL y convertiría «sin fecha» en now().
  IF NEW.ruta_foto IS NULL THEN
    -- Sin foto no hay fecha
    NEW.foto_en := NULL;
  ELSIF TG_OP = 'INSERT' THEN
    -- Fila nueva: la fecha que traiga (now() por defecto si no la trae)
    NEW.foto_en := CASE WHEN NEW.foto_en > now() THEN now() ELSE NEW.foto_en END;
  ELSIF NEW.ruta_foto = OLD.ruta_foto THEN
    -- La misma foto (un reintento, o marcar la casilla): su fecha no cambia
    NEW.foto_en := OLD.foto_en;
  ELSIF NEW.foto_en IS NOT DISTINCT FROM OLD.foto_en THEN
    -- Foto nueva sin fecha nueva: la app publicada. Pisa como siempre y se fecha al
    -- llegar. Se mira antes de recortar el reloj: si otra petición que empezó después
    -- acaba de guardar su foto, now() es anterior a esa foto_en y, recortada, esta
    -- dejaría de pisar
    NEW.foto_en := now();
  ELSE
    NEW.foto_en := CASE WHEN NEW.foto_en > now() THEN now() ELSE NEW.foto_en END;
    IF OLD.ruta_foto IS NOT NULL
       AND OLD.foto_en IS NOT NULL
       AND (NEW.foto_en IS NULL OR NEW.foto_en < OLD.foto_en) THEN
      -- Más vieja (o sin fecha) que la guardada: se queda todo como estaba, sin error.
      -- También hecho: la foto vieja no vuelve a marcar un punto que alguien desmarcó
      -- después desde otro móvil. El archivo que no se guarda caduca con
      -- fotos_caducadas(), como cualquier foto repetida
      NEW.ruta_foto := OLD.ruta_foto;
      NEW.foto_en := OLD.foto_en;
      NEW.hecho := OLD.hecho;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- CREATE OR REPLACE conserva los permisos; se repite por claridad
REVOKE EXECUTE ON FUNCTION public.limpieza_resultados_reglas() FROM PUBLIC, anon, authenticated;
