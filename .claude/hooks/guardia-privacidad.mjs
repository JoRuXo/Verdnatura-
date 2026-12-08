#!/usr/bin/env node
// Guardia de privacidad (hook PreToolUse de Claude Code y hooks de Git en .githooks/).
// Antes de un `git commit` o `git push`, revisa lo que se va a subir y lo bloquea
// si encuentra datos privados o confidenciales. Bloquea con código 2; el mensaje
// de stderr le llega a Claude (o a quien haga el commit a mano).
//
// AJUSTA LAS TRES LISTAS DE "CONFIGURACIÓN" A TU PROYECTO.
import { execSync } from 'node:child_process';

// ---------- CONFIGURACIÓN ----------
// Carpetas o archivos que pueden llevar datos sensibles (repositorio privado) sin bloquear.
const EXENTOS = [/^docs\//, /^\.claude\/hooks\//, /^CLAUDE\.md$/];

// Archivos que nunca se suben (carpeta privada, exportaciones, secretos).
const PROHIBIDOS = [
  /^privado\//, // carpeta local con documentos reales (añádela también a .gitignore)
  /(^|\/)\.env(\.|$)(?!example)/,
];

// Patrones de datos personales o confidenciales.
const PATRONES = [
  { nombre: 'posible DNI o NIE', re: /\b[XYZ]?\d{7,8}-?[TRWAGMYFPDXBNJZSQVHLCKE]\b/ },
  { nombre: 'posible BSN', re: /\bBSN[:\s]*\d{8,9}\b/i },
  { nombre: 'posible IBAN', re: /\b(ES|NL|DE|BE|FR)\d{2}[ ]?(?:[A-Z0-9]{4}[ ]?){3,7}\b/ },
  { nombre: 'posible teléfono', re: /(?:\+|00)(?:34|31|32|49)[ -]?\d(?:[ -]?\d){7,9}\b/ },
  { nombre: 'posible correo', re: /\b[A-Za-z0-9._%+-]+@(?!example\.)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ },
  { nombre: 'posible clave o token', re: /\b(sk_live_[A-Za-z0-9]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.)/ },
];
// Valores de prueba evidentes que no cuentan.
const ES_PRUEBA = /TEST|EJEMPLO|0{6}|example/i;
// -----------------------------------

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

let cmd = '';
try {
  cmd = JSON.parse(raw)?.tool_input?.command ?? '';
} catch {
  process.exit(0);
}

const isCommit = /\bgit\b[^\n;|&]*\bcommit\b/.test(cmd);
const isPush = /\bgit\b[^\n;|&]*\bpush\b/.test(cmd);
if (!isCommit && !isPush) process.exit(0);

const git = (args) => {
  try {
    return execSync(`git ${args}`, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
};

let diff = '';
let files = [];
if (isCommit) {
  const all = /\s-[a-zA-Z]*a\b|--all\b/.test(cmd);
  const range = all ? 'HEAD' : '--cached';
  diff = git(`diff ${range} -U0 --no-color`);
  files = git(`diff ${range} --name-only`).split('\n').filter(Boolean);
}
if (isPush) {
  const upstream = git('rev-parse --abbrev-ref --symbolic-full-name @{u}').trim() || 'origin/main';
  diff += git(`diff ${upstream}...HEAD -U0 --no-color`);
  files.push(...git(`diff ${upstream}...HEAD --name-only`).split('\n').filter(Boolean));
}

const exento = (f) => EXENTOS.some((re) => re.test(f));
const problemas = [];

for (const f of new Set(files)) {
  if (PROHIBIDOS.some((re) => re.test(f))) problemas.push(`${f}: archivo privado, no se sube`);
}

let archivo = '';
for (const linea of diff.split('\n')) {
  if (linea.startsWith('+++ ')) {
    archivo = linea.replace(/^\+\+\+ (b\/)?/, '');
    continue;
  }
  if (!linea.startsWith('+') || exento(archivo)) continue;
  for (const { nombre, re } of PATRONES) {
    const m = linea.match(re);
    if (m && !ES_PRUEBA.test(m[0])) problemas.push(`${archivo}: ${nombre} («${m[0]}»)`);
  }
}

if (problemas.length) {
  const lista = [...new Set(problemas)].slice(0, 20).map((p) => `- ${p}`).join('\n');
  process.stderr.write(
    `Guardia de privacidad: bloqueado el ${isPush ? 'push' : 'commit'}. Estos datos no pueden ir al repositorio:\n${lista}\n` +
      'Quítalos y vuelve a intentarlo. Si es un falso positivo claro, explícaselo al usuario y que decida él; no se salta la guardia.\n',
  );
  process.exit(2);
}
process.exit(0);
