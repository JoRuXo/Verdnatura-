#!/usr/bin/env node
// Inventario de imágenes: formato, peso, si supera el presupuesto y si le falta
// una versión moderna (AVIF/WebP) junto a un JPEG o PNG.
// Uso: node image-inventory.mjs [carpeta...] [--json]   (por defecto: public src)
import { readdirSync, statSync, existsSync } from 'node:fs'
import { join, extname, basename, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const roots = args.filter((a) => !a.startsWith('--'))
const dirs = roots.length ? roots : ['public', 'src']

const IMG = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif', '.svg'])
const BUDGET_KB = { '.svg': 10, '.gif': 100, default: 250 }
const SKIP = new Set(['node_modules', 'dist', 'dev-dist', '.git'])

// Lo que git ignora (material privado, builds) no se inventaría: sus nombres
// podrían acabar en un informe que sí se sube.
function ignored(p) {
  try {
    execFileSync('git', ['check-ignore', '-q', p], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function walk(p) {
  if (!existsSync(p) || ignored(p)) return []
  if (!statSync(p).isDirectory()) return IMG.has(extname(p).toLowerCase()) ? [p] : []
  return readdirSync(p).flatMap((n) => (SKIP.has(n) ? [] : walk(join(p, n))))
}

const rows = dirs.flatMap(walk).map((p) => {
  const ext = extname(p).toLowerCase()
  const kb = +(statSync(p).size / 1024).toFixed(1)
  const budget = BUDGET_KB[ext] ?? BUDGET_KB.default
  const stem = join(dirname(p), basename(p, extname(p)))
  const legacy = ['.jpg', '.jpeg', '.png'].includes(ext)
  const modern = existsSync(stem + '.avif') || existsSync(stem + '.webp')
  return { file: p.replaceAll('\\', '/'), ext, kb, overBudget: kb > budget, needsModern: legacy && !modern && kb > 30 }
}).sort((a, b) => b.kb - a.kb)

const total = +rows.reduce((s, r) => s + r.kb, 0).toFixed(1)

if (asJson) {
  console.log(JSON.stringify({ totalKB: total, rows }, null, 2))
} else {
  console.log('| Imagen | KB | Aviso |\n|---|---:|---|')
  for (const r of rows) {
    const notes = [r.overBudget && 'supera el presupuesto', r.needsModern && 'sin AVIF/WebP'].filter(Boolean).join(', ')
    console.log(`| ${r.file} | ${r.kb} | ${notes} |`)
  }
  console.log(`\n${rows.length} imágenes, ${total} KB en total. Con aviso: ${rows.filter((r) => r.overBudget || r.needsModern).length}.`)
}
