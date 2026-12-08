#!/usr/bin/env node
// Informe del tamaño de un build: cada archivo con su peso en bruto y en gzip,
// ordenado de mayor a menor, marcando los que pasan los umbrales orientativos.
// Uso: node bundle-report.mjs [carpeta=dist] [--json]
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, extname } from 'node:path'
import { gzipSync } from 'node:zlib'

const args = process.argv.slice(2)
const dir = args.find((a) => !a.startsWith('--')) ?? 'dist'
const asJson = args.includes('--json')

const LIMITS_KB = { '.js': 300, '.css': 50, '.glb': 5120, '.gltf': 5120 }
const TEXT = new Set(['.js', '.mjs', '.css', '.html', '.json', '.svg', '.webmanifest', '.gltf', '.txt'])

function walk(d) {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

let files
try {
  files = walk(dir)
} catch (e) {
  console.error(e.code === 'ENOENT' ? `No existe la carpeta "${dir}". Compila antes (npm run build).` : `No se puede leer "${dir}": ${e.message}`)
  process.exit(1)
}

const rows = files.map((p) => {
  const ext = extname(p).toLowerCase()
  const raw = statSync(p).size
  // Los binarios ya comprimidos (imágenes, glb con Draco) apenas ganan con gzip.
  const gz = TEXT.has(ext) ? gzipSync(readFileSync(p)).length : raw
  const limit = LIMITS_KB[ext]
  return { file: relative(dir, p).replaceAll('\\', '/'), ext, rawKB: +(raw / 1024).toFixed(1), gzipKB: +(gz / 1024).toFixed(1), over: limit ? gz / 1024 > limit : false }
}).sort((a, b) => b.gzipKB - a.gzipKB)

const sum = (ext) => +rows.filter((r) => r.ext === ext).reduce((s, r) => s + r.gzipKB, 0).toFixed(1)
const totals = { jsGzipKB: sum('.js'), cssGzipKB: sum('.css'), allGzipKB: +rows.reduce((s, r) => s + r.gzipKB, 0).toFixed(1), files: rows.length }

if (asJson) {
  console.log(JSON.stringify({ totals, rows }, null, 2))
} else {
  console.log('| Archivo | Bruto KB | Gzip KB | Aviso |\n|---|---:|---:|---|')
  for (const r of rows.slice(0, 40)) console.log(`| ${r.file} | ${r.rawKB} | ${r.gzipKB} | ${r.over ? 'supera el umbral' : ''} |`)
  if (rows.length > 40) console.log(`| (${rows.length - 40} archivos más) | | | |`)
  console.log(`\nTotal JS gzip: ${totals.jsGzipKB} KB · CSS gzip: ${totals.cssGzipKB} KB · Todo: ${totals.allGzipKB} KB en ${totals.files} archivos`)
}
