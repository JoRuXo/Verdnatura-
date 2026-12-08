---
name: medir-rendimiento
description: Receta para medir el rendimiento de una app web con Vite (bundle por trozo con y sin gzip, recursos pesados, modelos 3D, FPS, tiempos de carga y Web Vitals en el navegador integrado) con umbrales de referencia y una tabla de antes y después. Úsalo siempre que se hable de que la app va lenta, pesa mucho, tarda en cargar, va a tirones, consume batería o memoria, o antes y después de cualquier optimización.
---

# Medir rendimiento

Optimizar sin medir lleva a cambios que no ganan nada. Mide la línea base, cambia una cosa y vuelve a medir con el mismo método.

## 1. Bundle
```bash
npm run build
node <ruta-de-esta-skill>/scripts/bundle-report.mjs dist
```
El script lista cada archivo de `dist/` con su tamaño en bruto y en gzip, ordenados, y marca los que superan los umbrales. Guarda su salida en el informe como línea base.

Umbrales orientativos (gzip):
- JavaScript inicial (lo que carga la primera pantalla): menos de 200 KB;
- cualquier trozo suelto: menos de 300 KB, si no, dividirlo o cargarlo bajo demanda;
- CSS: menos de 50 KB;
- modelo 3D: menos de 5 MB para móvil, comprimido con Draco o meshopt y texturas en KTX2 o WebP.

Para saber qué hay dentro de un trozo grande, busca qué importa con Grep en el código (`import(` para lo diferido, librerías pesadas importadas en la entrada).

## 2. Carga real en el navegador integrado
Con la app en marcha (`preview_start`), ejecuta con `javascript_tool`:
```js
(() => {
  const nav = performance.getEntriesByType('navigation')[0];
  const res = performance.getEntriesByType('resource')
    .map(r => ({ n: r.name.split('/').pop(), kb: Math.round(r.transferSize / 1024), ms: Math.round(r.duration) }))
    .sort((a, b) => b.kb - a.kb).slice(0, 10);
  const lcp = performance.getEntriesByType('largest-contentful-paint').at(-1);
  return { domContentLoaded: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), lcp: lcp && Math.round(lcp.startTime), top10: res };
})()
```
Objetivo: LCP por debajo de 2,5 s. El servidor de desarrollo no está minificado: para cifras finales usa `npm run preview` o la URL de producción, y dilo en el informe.

## 3. FPS y fluidez
```js
await new Promise(ok => { let f = 0; const t0 = performance.now();
  const loop = () => { f++; performance.now() - t0 < 3000 ? requestAnimationFrame(loop) : ok(Math.round(f / 3)); };
  requestAnimationFrame(loop); })
```
Mide en reposo y mientras interactúas (girar el 3D, abrir un panel). Objetivo: 60 en escritorio, 30 estables en móvil. Repite con `resize_window` en móvil, aunque recuerda que el navegador integrado no limita la CPU como un teléfono real: es una referencia, no la cifra de un móvil.

## 4. Memoria
`performance.memory?.usedJSHeapSize` antes y después de entrar y salir varias veces de una sección: si solo sube, hay una fuga (geometrías, texturas o suscripciones sin liberar).

## 5. Datos reales
Si el proyecto está en Vercel y tiene Speed Insights o Web Analytics, consúltalos por su conector: son de usuarios reales y mandan sobre las medidas de laboratorio.

## Entrega
| Métrica | Antes | Después | Objetivo | Cambio |
|---|---|---|---|---|
