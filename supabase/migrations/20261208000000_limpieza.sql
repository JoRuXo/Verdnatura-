-- Limpieza de coches eléctricos (fase 2 de docs/limpieza/FICHA.md).
-- Rol nuevo «limpieza», coches, puntos de limpieza, limpiezas semanales (los
-- martes, en hora de Ámsterdam), resultados con foto, historial propio,
-- bucket privado de fotos, borrado de fotos a los 90 días y copia nocturna.
--
-- ---------------------------------------------------------------------------
-- POLÍTICAS EXISTENTES QUE CAMBIAN DE EFECTO
-- ---------------------------------------------------------------------------
-- Esta migración redefine es_usuario(): antes era «activo»; ahora es «activo y
-- rol admin o equipo». Lo usan estas políticas (de 20261027050000_usuarios.sql
-- y 20261027060000_cerrar_acceso.sql), que dejan fuera al rol «limpieza»:
--   · perfiles ............ «Ver perfiles» (SELECT)
--   · articulos ........... «Ver artículos», «Crear artículos», «Cambiar artículos»
--   · existencias ......... «Ver existencias», «Crear existencias»,
--                           «Cambiar existencias», «Borrar existencias»
--   · elementos_mapa ...... «Ver el mapa»
--   · historial ........... «Ver el historial»
--   · storage.objects ..... «Ver fotos de artículos», «Subir fotos de artículos»,
--     (fotos-articulos)     «Cambiar fotos de artículos», «Borrar fotos de artículos»
-- Efectos indirectos:
--   · ajustar_existencia() no es SECURITY DEFINER: para el rol «limpieza» no
--     encuentra la fila (RLS de existencias) y devuelve NULL sin cambiar nada.
--   · Tiempo real: el rol «limpieza» deja de recibir cambios de articulos,
--     existencias, elementos_mapa e historial (Realtime aplica la RLS).
-- Para admin y equipo no cambia nada: hasta hoy el CHECK de perfiles.rol solo
-- admitía esos dos roles. Las políticas con es_admin() no cambian.
-- Como «Ver perfiles» ya no deja entrar al rol «limpieza», se añade «Ver mi
-- perfil» (id = el propio usuario): sin ella no podría iniciar sesión.
--
-- No toca: la tabla historial, su CHECK ni su política; las migraciones
-- anteriores; ningún usuario ni rol asignado.
--
-- ---------------------------------------------------------------------------
-- CÓDIGOS DE ERROR
-- ---------------------------------------------------------------------------
-- Cada RAISE EXCEPTION lleva un mensaje en español para la persona, el ERRCODE
-- por defecto (P0001) y un código estable en HINT para la app y las pruebas:
--   sin_permiso, ya_revisada, no_pendiente, no_suya, sin_puntos, incompleta,
--   propia, sin_comentario, cerrada, foto_invalida.
-- En «incompleta», DETAIL lleva la lista de puntos que faltan.
--
-- ---------------------------------------------------------------------------
-- AVISOS ESPERABLES DE get_advisors
-- ---------------------------------------------------------------------------
-- · «SECURITY DEFINER ejecutable por authenticated» en en_limpieza(),
--   preparar_semana() y vaciar_fotos() (y es_usuario(), como ya pasaba): es a
--   propósito. Las tres comprueban el rol dentro (en_limpieza() o es_admin())
--   y anon no tiene EXECUTE. preparar_semana_interna(), la que llama pg_cron,
--   no la puede ejecutar ni anon ni authenticated.
-- · Tiempo real no filtra los DELETE por RLS: alguien con rol equipo suscrito
--   a limpieza_resultados podría recibir solo las claves (dos UUID) de un
--   resultado borrado, sin ningún otro dato. Aceptado: no revela contenido.

-- ---------------------------------------------------------------------------
-- 1. Rol «limpieza»
-- ---------------------------------------------------------------------------
-- El CHECK de perfiles.rol se creó sin nombre en 20261027050000_usuarios.sql.
-- Se busca por la columna (no por el nombre) para no dejar dos CHECK a la vez.
DO $$
DECLARE
  restriccion RECORD;
BEGIN
  FOR restriccion IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attname = 'rol'
    WHERE c.conrelid = 'public.perfiles'::regclass
      AND c.contype = 'c'
      AND c.conkey = ARRAY[a.attnum]
  LOOP
    EXECUTE format('ALTER TABLE public.perfiles DROP CONSTRAINT %I', restriccion.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.perfiles
  ADD CONSTRAINT perfiles_rol_check CHECK (rol IN ('admin', 'equipo', 'limpieza'));

/** Almacén: quien hace la petición ha entrado, tiene acceso y es admin o equipo. */
CREATE OR REPLACE FUNCTION public.es_usuario()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.perfiles
    WHERE id = auth.uid() AND activo AND rol IN ('admin', 'equipo')
  );
$$;

/** Limpieza: quien hace la petición ha entrado, tiene acceso y es admin o limpieza. */
CREATE OR REPLACE FUNCTION public.en_limpieza()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.perfiles
    WHERE id = auth.uid() AND activo AND rol IN ('admin', 'limpieza')
  );
$$;
REVOKE EXECUTE ON FUNCTION public.en_limpieza() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.en_limpieza() TO authenticated;

-- Cada uno ve siempre su propio perfil (el rol «limpieza» solo ve el suyo)
CREATE POLICY "Ver mi perfil" ON public.perfiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. Semana: el martes de la semana (lunes a domingo)
-- ---------------------------------------------------------------------------
/** Martes de la semana (lunes a domingo) en la que cae p_dia. */
CREATE OR REPLACE FUNCTION public.semana_de(p_dia DATE)
RETURNS DATE
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p_dia - (extract(isodow FROM p_dia)::int - 2);
$$;

-- ---------------------------------------------------------------------------
-- 3. Coches: se dan de alta, se editan y se dan de baja (no se borran)
-- ---------------------------------------------------------------------------
CREATE TABLE public.coches (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  nombre TEXT NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 60),
  -- Alias o matrícula: lo que ayuda a reconocer el coche
  alias TEXT NOT NULL DEFAULT '' CHECK (length(alias) <= 60),
  notas TEXT NOT NULL DEFAULT '' CHECK (length(notas) <= 1000),
  orden INTEGER NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER update_coches_updated_at BEFORE UPDATE ON public.coches
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.coches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver coches" ON public.coches FOR SELECT TO authenticated
  USING (public.en_limpieza());
CREATE POLICY "Crear coches" ON public.coches FOR INSERT TO authenticated
  WITH CHECK (public.es_admin());
CREATE POLICY "Cambiar coches" ON public.coches FOR UPDATE TO authenticated
  USING (public.es_admin()) WITH CHECK (public.es_admin());
-- Sin política de borrado: un coche se da de baja (activo = false)

-- ---------------------------------------------------------------------------
-- 4. Puntos de limpieza: la checklist. coche_id vacío = común a todos
-- ---------------------------------------------------------------------------
CREATE TABLE public.limpieza_puntos (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  coche_id UUID REFERENCES public.coches (id) ON DELETE RESTRICT,
  nombre TEXT NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 80),
  pide_foto BOOLEAN NOT NULL DEFAULT false,
  orden INTEGER NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_limpieza_puntos_coche ON public.limpieza_puntos (coche_id);

CREATE TRIGGER update_limpieza_puntos_updated_at BEFORE UPDATE ON public.limpieza_puntos
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.limpieza_puntos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver puntos de limpieza" ON public.limpieza_puntos FOR SELECT TO authenticated
  USING (public.en_limpieza());
CREATE POLICY "Crear puntos de limpieza" ON public.limpieza_puntos FOR INSERT TO authenticated
  WITH CHECK (public.es_admin());
CREATE POLICY "Cambiar puntos de limpieza" ON public.limpieza_puntos FOR UPDATE TO authenticated
  USING (public.es_admin()) WITH CHECK (public.es_admin());
-- Sin política de borrado: un punto se da de baja (activo = false)

-- ---------------------------------------------------------------------------
-- 5. Limpiezas: un coche, una semana. Solo las crea preparar_semana()
-- ---------------------------------------------------------------------------
CREATE TABLE public.limpiezas (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  coche_id UUID NOT NULL REFERENCES public.coches (id) ON DELETE RESTRICT,
  -- Siempre el martes de la semana (ver semana_de)
  semana DATE NOT NULL CONSTRAINT limpiezas_semana_martes CHECK (extract(isodow FROM semana) = 2),
  estado TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'enviada', 'aprobada', 'rechazada')),
  -- Los cuatro siguientes los pone la base de datos (trigger limpieza_reglas).
  -- Sin claves foráneas, como en historial: se conservan aunque se borre la cuenta.
  limpiado_por UUID,
  limpiado_en TIMESTAMPTZ,
  revisado_por UUID,
  revisado_en TIMESTAMPTZ,
  -- Comentario del jefe al revisar (obligatorio al rechazar)
  comentario TEXT NOT NULL DEFAULT '' CHECK (length(comentario) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT limpiezas_coche_semana_unica UNIQUE (coche_id, semana),
  -- Coherencia del estado (además del trigger, por si alguien escribe con permisos de servicio)
  CONSTRAINT limpiezas_enviada_con_autor
    CHECK (estado = 'pendiente' OR (limpiado_por IS NOT NULL AND limpiado_en IS NOT NULL)),
  CONSTRAINT limpiezas_revisada_con_revisor
    CHECK (estado NOT IN ('aprobada', 'rechazada') OR (revisado_por IS NOT NULL AND revisado_en IS NOT NULL)),
  CONSTRAINT limpiezas_rechazo_con_comentario
    CHECK (estado <> 'rechazada' OR btrim(comentario) <> ''),
  CONSTRAINT limpiezas_nadie_se_revisa
    CHECK (revisado_por IS NULL OR limpiado_por IS NULL OR revisado_por <> limpiado_por)
);

CREATE INDEX idx_limpiezas_semana ON public.limpiezas (semana DESC);
CREATE INDEX idx_limpiezas_estado ON public.limpiezas (estado);

CREATE TRIGGER update_limpiezas_updated_at BEFORE UPDATE ON public.limpiezas
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.limpiezas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver limpiezas" ON public.limpiezas FOR SELECT TO authenticated
  USING (public.en_limpieza());
-- Enviar, aprobar y rechazar: quién y cuándo lo decide el trigger limpieza_reglas
CREATE POLICY "Cambiar limpiezas" ON public.limpiezas FOR UPDATE TO authenticated
  USING (public.en_limpieza()) WITH CHECK (public.en_limpieza());
-- Sin políticas de alta ni de borrado, y además sin el permiso: desde la app
-- nadie crea ni borra limpiezas (solo preparar_semana_interna(), SECURITY
-- DEFINER, a la que se llega por pg_cron o por preparar_semana())
REVOKE INSERT, DELETE, TRUNCATE ON public.limpiezas FROM anon, authenticated;

-- Reglas de cada cambio de estado (BEFORE UPDATE)
--   pendiente o rechazada → enviada: solo en las suyas, con en_limpieza() y todo completo
--   enviada → aprobada o rechazada: solo un admin que no la limpió; rechazar exige comentario
--   aprobada: ya no cambia. A pendiente no se vuelve nunca.
-- limpiado_por, limpiado_en, revisado_por y revisado_en los pone siempre la base de datos.
-- SECURITY DEFINER: comprueba lo completo con todas las filas (y que cada foto
-- obligatoria exista en storage.objects), sin depender de la RLS de quien llama.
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

  -- Sin cambio de estado no se puede tocar nada de lo que pone la base de datos
  IF NEW.estado = OLD.estado THEN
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
    -- TODO (M5, lo decide Alberto): una rechazada cuyo autor ya no está activo
    -- (baja o cambio de rol) se queda atascada: nadie más la puede reenviar y
    -- en semanas siguientes sale como retrasada. No se cambia hasta que decida.
    IF OLD.limpiado_por IS NOT NULL AND OLD.limpiado_por <> yo THEN
      RAISE EXCEPTION 'Esta limpieza es de otra persona: no la puedes enviar'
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
REVOKE EXECUTE ON FUNCTION public.limpieza_reglas() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER limpieza_reglas BEFORE UPDATE ON public.limpiezas
  FOR EACH ROW EXECUTE FUNCTION public.limpieza_reglas();

-- ---------------------------------------------------------------------------
-- 6. Resultados: lo hecho en cada punto de una limpieza, con su foto
-- ---------------------------------------------------------------------------
CREATE TABLE public.limpieza_resultados (
  limpieza_id UUID NOT NULL REFERENCES public.limpiezas (id) ON DELETE CASCADE,
  punto_id UUID NOT NULL REFERENCES public.limpieza_puntos (id) ON DELETE RESTRICT,
  hecho BOOLEAN NOT NULL DEFAULT false,
  -- Ruta en el bucket «fotos-limpieza»: «<limpieza_id>/<nombre único>.jpg|webp».
  -- NULL = sin foto o foto ya borrada a los 90 días.
  ruta_foto TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (limpieza_id, punto_id)
);

CREATE INDEX idx_limpieza_resultados_punto ON public.limpieza_resultados (punto_id);

CREATE TRIGGER update_limpieza_resultados_updated_at BEFORE UPDATE ON public.limpieza_resultados
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Quién: la RLS (en_limpieza() y solo en las suyas). Cuándo: el trigger de abajo.
-- «Suya» = limpiado_por vacío o igual a quien hace la petición.
ALTER TABLE public.limpieza_resultados ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver resultados de limpieza" ON public.limpieza_resultados FOR SELECT TO authenticated
  USING (public.en_limpieza());
CREATE POLICY "Marcar resultados de limpieza" ON public.limpieza_resultados FOR INSERT TO authenticated
  WITH CHECK (
    public.en_limpieza()
    AND EXISTS (
      SELECT 1 FROM public.limpiezas l
      WHERE l.id = limpieza_resultados.limpieza_id
        AND (l.limpiado_por IS NULL OR l.limpiado_por = (SELECT auth.uid()))
    )
  );
CREATE POLICY "Cambiar resultados de limpieza" ON public.limpieza_resultados FOR UPDATE TO authenticated
  USING (
    public.en_limpieza()
    AND EXISTS (
      SELECT 1 FROM public.limpiezas l
      WHERE l.id = limpieza_resultados.limpieza_id
        AND (l.limpiado_por IS NULL OR l.limpiado_por = (SELECT auth.uid()))
    )
  )
  WITH CHECK (
    public.en_limpieza()
    AND EXISTS (
      SELECT 1 FROM public.limpiezas l
      WHERE l.id = limpieza_resultados.limpieza_id
        AND (l.limpiado_por IS NULL OR l.limpiado_por = (SELECT auth.uid()))
    )
  );
CREATE POLICY "Borrar resultados de limpieza" ON public.limpieza_resultados FOR DELETE TO authenticated
  USING (
    public.en_limpieza()
    AND EXISTS (
      SELECT 1 FROM public.limpiezas l
      WHERE l.id = limpieza_resultados.limpieza_id
        AND (l.limpiado_por IS NULL OR l.limpiado_por = (SELECT auth.uid()))
    )
  );
REVOKE TRUNCATE ON public.limpieza_resultados FROM anon, authenticated;

-- Con la limpieza enviada o aprobada no se da de alta, cambia ni borra ningún
-- resultado, sea quien sea (admin y servicio incluidos). La única excepción es
-- vaciar_fotos(), que solo pone ruta_foto a NULL en limpiezas caducadas.
-- Bloquea la fila de la limpieza (FOR SHARE) para que un envío a la vez que un
-- cambio de resultado no deje pasar una limpieza incompleta.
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
  -- la propia función (revisada y con limpiado_en de hace más de 90 días) y
  -- solo para poner ruta_foto a NULL. Si no se cumplen, sigue la vía normal
  -- (que rechaza con «cerrada» si la limpieza está enviada o aprobada).
  IF TG_OP = 'UPDATE'
     AND current_setting('verdnatura.vaciar_fotos', true) = 'si'
     AND la.estado IN ('aprobada', 'rechazada')
     AND la.limpiado_en < now() - interval '90 days'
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

CREATE TRIGGER limpieza_resultados_reglas BEFORE INSERT OR UPDATE OR DELETE ON public.limpieza_resultados
  FOR EACH ROW EXECUTE FUNCTION public.limpieza_resultados_reglas();

-- ---------------------------------------------------------------------------
-- 7. Historial de Limpieza: tabla propia, la escribe solo un trigger
-- ---------------------------------------------------------------------------
-- La tabla historial (almacén) no se toca: así el rol equipo no ve nada de Limpieza.
CREATE TABLE public.limpieza_eventos (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Sin clave foránea, como en historial: el evento se conserva pase lo que pase
  limpieza_id UUID NOT NULL,
  coche_nombre TEXT NOT NULL DEFAULT '',
  semana DATE NOT NULL,
  accion TEXT NOT NULL CHECK (accion IN ('enviada', 'aprobada', 'rechazada')),
  -- Nombre del perfil de quien lo hizo (autor_peticion())
  autor TEXT NOT NULL DEFAULT '',
  comentario TEXT NOT NULL DEFAULT '',
  fecha TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_limpieza_eventos_fecha ON public.limpieza_eventos (fecha DESC);
CREATE INDEX idx_limpieza_eventos_limpieza ON public.limpieza_eventos (limpieza_id, fecha DESC);
CREATE INDEX idx_limpieza_eventos_semana ON public.limpieza_eventos (semana DESC);

ALTER TABLE public.limpieza_eventos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver el historial de limpieza" ON public.limpieza_eventos FOR SELECT TO authenticated
  USING (public.en_limpieza());
-- Sin políticas de escritura y sin el permiso: desde la app no se toca ni se borra
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.limpieza_eventos FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.limpieza_evento()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.estado IN ('enviada', 'aprobada', 'rechazada') THEN
    INSERT INTO limpieza_eventos (limpieza_id, coche_nombre, semana, accion, autor, comentario)
    VALUES (
      NEW.id,
      coalesce((SELECT c.nombre FROM coches c WHERE c.id = NEW.coche_id), ''),
      NEW.semana,
      NEW.estado,
      autor_peticion(),
      NEW.comentario
    );
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.limpieza_evento() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER limpieza_evento AFTER UPDATE OF estado ON public.limpiezas
  FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado)
  EXECUTE FUNCTION public.limpieza_evento();

-- Coches y puntos tampoco se vacían de golpe
REVOKE TRUNCATE ON public.coches, public.limpieza_puntos FROM anon, authenticated;

-- anon (sin entrar en la app) no tiene ningún permiso en las tablas de
-- Limpieza, aunque la RLS ya le negaría las filas: doble cerrojo.
REVOKE ALL ON public.coches, public.limpieza_puntos, public.limpiezas,
  public.limpieza_resultados, public.limpieza_eventos FROM anon;

-- ---------------------------------------------------------------------------
-- 8. Preparar la semana: crea la limpieza del martes de esta semana para cada
--    coche activo, sin duplicar. Devuelve cuántas filas ha creado.
--    Los coches dados de baja no reciben limpieza nueva; las que ya tenían se
--    conservan (dar de baja no borra nada).
--    · preparar_semana_interna(): hace el trabajo, sin comprobar rol. Solo la
--      llaman pg_cron (los martes) y preparar_semana(). Nadie de la app puede
--      ejecutarla (ni anon ni authenticated).
--    · preparar_semana(): la que llama la app al abrir Limpieza, de respaldo.
--      Comprueba en_limpieza() y, si pasa, llama a la interna. Sin excepciones.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preparar_semana_interna()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  esta_semana DATE := semana_de((now() AT TIME ZONE 'Europe/Amsterdam')::date);
  creadas INTEGER;
BEGIN
  INSERT INTO limpiezas (coche_id, semana)
  SELECT c.id, esta_semana
  FROM coches c
  WHERE c.activo
  ON CONFLICT (coche_id, semana) DO NOTHING;
  GET DIAGNOSTICS creadas = ROW_COUNT;
  RETURN creadas;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.preparar_semana_interna() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.preparar_semana()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.en_limpieza() THEN
    RAISE EXCEPTION 'No tienes acceso a Limpieza'
      USING HINT = 'sin_permiso';
  END IF;
  RETURN public.preparar_semana_interna();
END;
$$;
REVOKE EXECUTE ON FUNCTION public.preparar_semana() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preparar_semana() TO authenticated;

-- Martes a las 00:05 UTC (01:05 o 02:05 en Ámsterdam: ya es martes allí).
-- pg_cron corre como el dueño del trabajo, que puede ejecutar la interna.
SELECT cron.schedule('preparar-semana-limpieza', '5 0 * * 2', 'SELECT public.preparar_semana_interna()');

-- ---------------------------------------------------------------------------
-- 9. Fotos: bucket privado, enlaces firmados como fotos-articulos
-- ---------------------------------------------------------------------------
-- 10 MB, solo jpeg y webp. Sin política de UPDATE: una foto no se sobrescribe,
-- se sube otra con un nombre nuevo (la app no puede usar upsert).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('fotos-limpieza', 'fotos-limpieza', false, 10485760, ARRAY['image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Ver fotos de limpieza" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'fotos-limpieza' AND public.en_limpieza());
-- Cada foto va en la carpeta de su limpieza («<limpieza_id>/...») y solo se
-- sube a una limpieza que quien sube puede editar: suya y pendiente o
-- rechazada. Así fotos_caducadas() encuentra también las fotos repetidas.
CREATE POLICY "Subir fotos de limpieza" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'fotos-limpieza'
    AND public.en_limpieza()
    AND EXISTS (
      SELECT 1 FROM public.limpiezas l
      WHERE l.id::text = split_part(objects.name, '/', 1)
        AND l.estado IN ('pendiente', 'rechazada')
        AND (l.limpiado_por IS NULL OR l.limpiado_por = (SELECT auth.uid()))
    )
  );
CREATE POLICY "Borrar fotos de limpieza" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'fotos-limpieza' AND public.es_admin());

-- ---------------------------------------------------------------------------
-- 10. Fotos a los 90 días
-- ---------------------------------------------------------------------------
-- fotos_caducadas(): rutas que hay que borrar del bucket. Solo de limpiezas
-- aprobada o rechazada cuyo limpiado_en tiene más de 90 días; las enviada sin
-- revisar se conservan. Devuelve todos los objetos del bucket cuya carpeta es
-- una de esas limpiezas (también las fotos repetidas que ya no apunta ningún
-- resultado) y, por si acaso, las rutas guardadas en limpieza_resultados.
-- SECURITY INVOKER: el admin ya lee todo eso por la RLS.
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
      AND l.limpiado_en < now() - interval '90 days'
  )
  SELECT r.ruta_foto
  FROM public.limpieza_resultados r
  JOIN caducadas c ON c.id = r.limpieza_id
  WHERE r.ruta_foto IS NOT NULL
  UNION
  SELECT o.name
  FROM storage.objects o
  JOIN caducadas c ON split_part(o.name, '/', 1) = c.id::text
  WHERE o.bucket_id = 'fotos-limpieza';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.fotos_caducadas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fotos_caducadas() TO authenticated;

-- vaciar_fotos(rutas): después de borrar esas fotos del bucket, la app vacía
-- ruta_foto. Solo toca las rutas que devolvería fotos_caducadas() (mismas
-- condiciones). Es la única vía para tocar resultados de una limpieza cerrada:
-- avisa al trigger de resultados con una marca que solo dura esta transacción.
-- Devuelve cuántos resultados ha vaciado.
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
    AND l.limpiado_en < now() - interval '90 days';
  GET DIAGNOSTICS vaciadas = ROW_COUNT;
  PERFORM set_config('verdnatura.vaciar_fotos', '', true);
  RETURN vaciadas;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.vaciar_fotos(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vaciar_fotos(TEXT[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- 11. Tiempo real
-- ---------------------------------------------------------------------------
ALTER PUBLICATION supabase_realtime ADD TABLE public.limpiezas, public.limpieza_resultados;

-- ---------------------------------------------------------------------------
-- 12. Copia nocturna: las mismas claves de antes y las cinco tablas de
--     Limpieza (sin las fotos: solo sus rutas). Es la versión de
--     20261027050000_usuarios.sql con cinco claves más.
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
    'perfiles', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'email', t.email, 'rol', t.rol, 'activo', t.activo) ORDER BY t.nombre), '[]'::jsonb) FROM public.perfiles t),
    'coches', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.orden, t.nombre), '[]'::jsonb) FROM public.coches t),
    'limpieza_puntos', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.orden, t.nombre), '[]'::jsonb) FROM public.limpieza_puntos t),
    'limpiezas', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.semana, t.coche_id), '[]'::jsonb) FROM public.limpiezas t),
    'limpieza_resultados', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.limpieza_id, t.punto_id), '[]'::jsonb) FROM public.limpieza_resultados t),
    'limpieza_eventos', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb) FROM public.limpieza_eventos t)
  )
  ON CONFLICT (fecha) DO UPDATE SET datos = EXCLUDED.datos, creada = now();
  DELETE FROM public.copias_seguridad WHERE fecha < current_date - 30;
END;
$$;
REVOKE ALL ON FUNCTION public.hacer_copia() FROM PUBLIC, anon, authenticated;
