---
name: optimizar-imagenes
description: Inventario y optimización de las imágenes de una app web - pesos, formatos (AVIF y WebP con respaldo), tamaños responsivos con srcset y sizes, dimensiones declaradas, carga diferida, alt e iconos de PWA - con un presupuesto de peso por tipo de imagen. Úsalo siempre que se añadan, cambien o revisen fotos, fondos, iconos, renders o capturas, o cuando la app tarde en cargar imágenes, aunque no se diga "optimizar".
---

# Optimizar imágenes

Las imágenes suelen ser lo que más pesa de una web y lo más fácil de arreglar. El objetivo es que se vean igual y pesen una fracción.

## 1. Inventario
```bash
node <ruta-de-esta-skill>/scripts/image-inventory.mjs public src
```
Lista cada imagen con su formato y peso, marca las que pasan el presupuesto y las que tienen una versión moderna pendiente. Respeta las carpetas privadas que indique `docs/ESTUDIO.md`: no las inventaríes ni las muevas a `public/`.

Después, en el código, busca cómo se usan (`<img`, `background-image`, `url(`, importaciones de imágenes) y comprueba en el navegador integrado el tamaño mostrado frente al real:
```js
[...document.images].map(i => ({ src: i.currentSrc.split('/').pop(), natural: `${i.naturalWidth}x${i.naturalHeight}`, shown: `${i.clientWidth}x${i.clientHeight}`, lazy: i.loading, alt: i.alt }))
```
Una imagen natural de más del doble del tamaño mostrado (contando la densidad de pantalla) es peso desperdiciado.

## 2. Presupuesto orientativo
| Tipo | Peso máximo | Formato |
|---|---|---|
| Foto a pantalla completa | 250 KB | AVIF, respaldo WebP o JPEG |
| Foto en tarjeta o miniatura | 60 KB | AVIF o WebP |
| Fondo o textura | 150 KB | AVIF o WebP |
| Icono o ilustración plana | 10 KB | SVG optimizado |
| Iconos PWA | 192 y 512 px, más uno enmascarable | PNG |

## 3. Convertir
Usa la herramienta que ya tenga el proyecto; si no hay, `sharp` por línea de comandos sin añadirla como dependencia:
```bash
npx --yes sharp-cli@6 -i entrada.jpg -o "{dir}/{name}-1600.avif" -f avif -q 55 resize 1600
npx --yes sharp-cli@6 -i entrada.jpg -o "{dir}/{name}-1600.webp" -f webp -q 75 resize 1600
```
(En `sharp-cli` redimensionar es el subcomando `resize`, no una opción, y `-o` admite plantilla. Si cambia la versión, comprueba los ejemplos con `npm view sharp-cli readme`.)
Para tamaños responsivos, genera 2 o 3 anchos (por ejemplo 640, 1024 y 1600). Mira el resultado a tamaño real antes de darlo por bueno: la calidad baja se nota en degradados y bordes.

## 4. Servir bien
```html
<picture>
  <source type="image/avif" srcset="foto-640.avif 640w, foto-1600.avif 1600w" sizes="(max-width: 768px) 100vw, 50vw">
  <source type="image/webp" srcset="foto-640.webp 640w, foto-1600.webp 1600w" sizes="(max-width: 768px) 100vw, 50vw">
  <img src="foto-1600.jpg" width="1600" height="900" loading="lazy" decoding="async" alt="Descripción útil">
</picture>
```
- `width` y `height` siempre, para que la página no salte al cargar.
- `loading="lazy"` en todo lo que no esté en la primera pantalla; la imagen principal, con `fetchpriority="high"` y sin lazy.
- `alt` que diga lo que aporta la imagen; vacío (`alt=""`) si es decorativa.

## 5. Entrega
Tabla de antes y después por imagen (peso y formato) y el total ahorrado, más las capturas que prueben que se ven bien.
