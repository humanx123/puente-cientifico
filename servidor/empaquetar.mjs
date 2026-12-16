// Construye docs/instalar/servidor.tgz: FreeLLMAPI en un solo archivo + su panel + el comando `puente-ia`.
// El teléfono o el PC descargan ~4 MB y no compilan nada. Escribe la huella SHA-256 en los dos instaladores.
//
//   node servidor/empaquetar.mjs <servidor.tgz base>
//
// La base es el paquete de FreeLLMAPI ya compilado del proyecto hermano ReelForge (reelforge-mobile/termux/empaquetar.mjs:
// FreeLLMAPI 0.16.72, commit dc8228cd45f498ffe37f20920af480207cc3745e, con node:sqlite y sin servicios automáticos).
// Aquí sólo se cambia el comando: se quita reelforge.mjs y se pone puente-ia.mjs.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const DEST = join(ROOT, 'docs', 'instalar');
const TGZ = join(DEST, 'servidor.tgz');
const tar = process.platform === 'win32' ? `${process.env.SystemRoot}\\System32\\tar.exe` : 'tar';

const base = resolve(process.argv[2] || TGZ);
if (!existsSync(base)) throw new Error(`No existe ${base}`);
const work = mkdtempSync(join(tmpdir(), 'puente-ia-'));
const out = join(work, 'app');
mkdirSync(out);
execFileSync(tar, ['-xzf', base, '-C', out], { stdio: 'inherit' });
for (const f of ['servidor.mjs', 'VERSION', 'panel', 'LICENSE-FreeLLMAPI']) if (!existsSync(join(out, f))) throw new Error(`Falta ${f} en el paquete base`);
rmSync(join(out, 'reelforge.mjs'), { force: true });
cpSync(join(HERE, 'puente-ia.mjs'), join(out, 'puente-ia.mjs'));
writeFileSync(join(out, 'package.json'), '{ "type": "module", "private": true }\n');

const leak = readFileSync(join(out, 'servidor.mjs'), 'latin1').match(/[A-Z]:[\\/]+Users[\\/]+\w+/);
if (leak) throw new Error(`El paquete contiene una ruta personal: ${leak[0]}`);

const tmp = join(work, 'servidor.tgz');
execFileSync(tar, ['-czf', tmp, '-C', out, '.'], { stdio: 'inherit' });
mkdirSync(DEST, { recursive: true });
cpSync(tmp, TGZ);
const sha = createHash('sha256').update(readFileSync(TGZ)).digest('hex');
for (const [f, re, put] of [
  ['puente-ia-termux.sh', /^SHA256=.*$/m, `SHA256=${sha}`],
  ['puente-ia-windows.ps1', /^\$SHA256 = '.*'$/m, `$SHA256 = '${sha}'`],
]) {
  const p = join(DEST, f);
  const s = readFileSync(p, 'utf8');
  if (!re.test(s)) throw new Error(`No encontré la línea de la huella en ${f}`);
  writeFileSync(p, s.replace(re, put));
}
rmSync(work, { recursive: true, force: true });
console.log(`✔ ${TGZ} · ${(readFileSync(TGZ).length / 1e6).toFixed(1)} MB · ${sha}`);
