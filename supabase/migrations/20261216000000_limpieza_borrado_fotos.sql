-- Limpieza: del bucket fotos-limpieza solo se borran fotos caducadas (fase 6 de
-- docs/limpieza/FICHA.md). Va después de
-- 20261215000000_limpieza_fotos_sin_enviar.sql, que ya está aplicada y no se
-- toca: aquí se usa su regla, foto_limpieza_caduca(), sin cambiarla ni copiarla.
--
-- ---------------------------------------------------------------------------
-- QUÉ CAMBIA
-- ---------------------------------------------------------------------------
-- Hasta ahora la política de borrado solo pedía ser admin. Eso dejaba dos huecos:
--   · entre que la app pide fotos_caducadas() y borra pasan segundos. Si en ese
--     rato una rechazada se vuelve a enviar, se borraba una foto que el jefe
--     aún tiene que revisar;
--   · un admin podía borrar cualquier foto vigente llamando a la API.
-- Desde ahora la política pregunta, foto por foto y en el momento de borrar, si
-- ha caducado. Se puede borrar lo mismo que devuelve fotos_caducadas() para el
-- bucket en ese instante, ni una más.
--
-- Nueva función puede_borrar_foto_limpieza(p_ruta). Hace falta porque la política
-- corre con los permisos de quien llama, y authenticated no puede ejecutar
-- foto_limpieza_caduca() (a propósito). Es SECURITY DEFINER por dos motivos:
--   · para poder llamar a la regla, que sigue cerrada a la app;
--   · para que la regla vea todas las limpiezas y todas las fotos, no solo las
--     que deje ver la RLS de quien llama. Su dueño (postgres) tiene BYPASSRLS,
--     así que consultar storage.objects desde una política de storage.objects
--     no vuelve a pasar por sus políticas.
--
-- La app publicada no necesita cambios: solo borra de este bucket lo que
-- devuelve fotos_caducadas() (src/limpieza/caducidad.ts). Si la política no deja
-- borrar una, Storage responde sin error y sin ella en la lista; la app la busca
-- en su carpeta, ve que sigue y no vacía su ruta.
--
-- Para borrar una foto antes de los 90 días (por ejemplo, una subida por error)
-- queda el panel de Supabase, que no pasa por la RLS.
--
-- ---------------------------------------------------------------------------
-- POLÍTICAS EXISTENTES QUE CAMBIAN DE EFECTO
-- ---------------------------------------------------------------------------
--   · storage.objects, «Borrar fotos de limpieza» (DELETE): de «cualquier foto,
--     si es admin» a «solo las caducadas, si es admin».
-- Ninguna más. «Ver fotos de limpieza», «Subir fotos de limpieza» y las de
-- fotos-articulos quedan como están. Sigue sin haber política de UPDATE.
--
-- No toca: tablas, columnas, datos, usuarios ni roles; la copia nocturna (no hay
-- tablas nuevas). Aplicarla no borra ninguna foto.
--
-- ---------------------------------------------------------------------------
-- AVISOS ESPERABLES DE get_advisors
-- ---------------------------------------------------------------------------
-- · Uno nuevo: «SECURITY DEFINER ejecutable por authenticated» en
--   puede_borrar_foto_limpieza(), a propósito: la política la ejecuta como quien
--   llama. Solo contesta sí o no, dice que no a quien no es admin y anon no
--   tiene EXECUTE.

-- ---------------------------------------------------------------------------
-- 1. ¿Puede quien llama borrar esta foto del bucket?
-- ---------------------------------------------------------------------------
-- p_ruta: el nombre del objeto en fotos-limpieza.
-- Contesta false, nunca un error: una excepción dentro de una política haría
-- fallar también otros borrados de storage.objects.
-- La limpieza se busca igual que en fotos_caducadas(): la primera parte del
-- nombre, comparada como texto. Una carpeta que no es un uuid no se convierte
-- nunca; si no es de ninguna limpieza, solo cuenta la fecha de subida.
-- La foto tiene que estar en el bucket y verse desde aquí. Si no (ruta vacía, o
-- un dueño sin BYPASSRLS), contesta false: sin esto, foto_limpieza_caduca()
-- entendería que no queda foto que proteger.
CREATE OR REPLACE FUNCTION public.puede_borrar_foto_limpieza(p_ruta TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.es_admin()
    AND EXISTS (
      SELECT 1
      FROM storage.objects o
      LEFT JOIN public.limpiezas l ON l.id::text = split_part(o.name, '/', 1)
      WHERE o.bucket_id = 'fotos-limpieza'
        AND o.name = p_ruta
        AND public.foto_limpieza_caduca(l.id, o.name)
    );
$$;
REVOKE EXECUTE ON FUNCTION public.puede_borrar_foto_limpieza(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.puede_borrar_foto_limpieza(TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. La política de borrado
-- ---------------------------------------------------------------------------
-- Sin IF EXISTS a propósito: si la antigua no se llamara así, seguiría viva y
-- dejaría borrar todo (las políticas se suman). Mejor que la migración falle.
DROP POLICY "Borrar fotos de limpieza" ON storage.objects;
CREATE POLICY "Borrar fotos de limpieza" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'fotos-limpieza' AND public.puede_borrar_foto_limpieza(name));
