// `puente-ia`: el servidor de IA propio de Puente Científico, en el teléfono (Termux) o en Windows (terminal cmd).
// El servidor es FreeLLMAPI (MIT, https://github.com/tashfeenahmed/freellmapi), empaquetado por servidor/empaquetar.mjs.
// Todo vive en ~/.puente-ia: el programa en app/, las claves (cifradas) en datos/. Escucha sólo en 127.0.0.1.
// Cada equipo crea su propio servidor: cuenta del panel con contraseña aleatoria y clave unificada propia.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, rmSync, openSync, closeSync, statSync, chmodSync, renameSync } from 'node:fs';
import { homedir, networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.PUENTE_IA_HOME || join(homedir(), '.puente-ia');
const DATA = join(BASE, 'datos');
const CONF = join(BASE, 'cuenta.json');
const LINK = join(BASE, 'conexion.json'); // lo lee Puente Científico de escritorio
const PID = join(BASE, 'servidor.pid');
const LOG = join(BASE, 'servidor.log');
const PREFIX = process.env.PREFIX || '';
const TERMUX = PREFIX.includes('com.termux');
const WIN = process.platform === 'win32';
const WEB = 'https://humanx123.github.io';
const SITE = `${WEB}/puente-cientifico`;
const INSTALL_SH = `${SITE}/instalar/puente-ia-termux.sh`;
const INSTALL_PS = `${SITE}/instalar/puente-ia-windows.ps1`;
const ANDROID_APP = 'io.github.humanx123.puentecientifico/.MainActivity';
const BIN = WIN ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'PuenteCientifico', 'bin') : TERMUX ? join(PREFIX, 'bin') : join(homedir(), '.local', 'bin');

if (WIN) spawnSync('cmd', ['/c', 'chcp 65001 >nul'], { stdio: 'inherit' }); // acentos y símbolos en la consola de Windows
const color = process.stdout.isTTY ? (n, s) => `\x1b[${n}m${s}\x1b[0m` : (_, s) => s;
const ok = (s) => console.log(color(32, `✔ ${s}`));
const warn = (s) => console.log(color(33, `⚠ ${s}`));
const bold = (s) => color(1, s);
const say = (s = '') => console.log(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Stop extends Error {}

// ── estado guardado ──
const conf = () => { try { return JSON.parse(readFileSync(CONF, 'utf8')); } catch { return {}; } };
function saveJson(file, data) {
  mkdirSync(BASE, { recursive: true, mode: 0o700 });
  writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}
function saveConf(patch) { const c = { ...conf(), ...patch }; saveJson(CONF, c); return c; }
const port = () => conf().puerto || 3001;
const origin = () => `http://127.0.0.1:${port()}`;
const version = () => readFileSync(join(APP, 'VERSION'), 'utf8').trim();

// ── utilidades del sistema (todas opcionales) ──
const has = (cmd) => (WIN ? spawnSync('where', [cmd], { stdio: 'ignore' }) : spawnSync('sh', ['-c', `command -v ${cmd}`], { stdio: 'ignore' })).status === 0;
const quiet = (cmd, args) => has(cmd) && spawnSync(cmd, args, { stdio: 'ignore', timeout: 8000 }).status === 0;
function openUrl(url) {
  if (TERMUX) return quiet('termux-open-url', [url]);
  if (WIN) return spawnSync('rundll32', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore' }).status === 0;
  return quiet('xdg-open', [url]);
}

// ── el proceso ──
function pid() {
  let p; try { p = Number(readFileSync(PID, 'utf8')); } catch { return 0; }
  if (!p) return 0;
  try { process.kill(p, 0); } catch { return 0; }
  if (WIN) { // un número reciclado no debe tomarse por el servidor: tiene que ser un node.exe
    const t = spawnSync('tasklist', ['/FI', `PID eq ${p}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true });
    return t.status !== 0 || /node/i.test(t.stdout || '') ? p : 0;
  }
  // Un número reciclado no debe tomarse por el servidor.
  try { return readFileSync(`/proc/${p}/cmdline`, 'utf8').includes('servidor.mjs') ? p : 0; } catch { return p; }
}
async function alive() {
  try { const r = await fetch(`${origin()}/api/auth/status`, { signal: AbortSignal.timeout(3000) }); return typeof (await r.json()).needsSetup === 'boolean'; } catch { return false; }
}
async function freePort(first) {
  const { createServer, connect: dial } = await import('node:net');
  // Las dos comprobaciones: hay sistemas que dejan compartir un puerto, y no debemos hablar con el servidor de otro.
  const answers = (p) => new Promise((res) => { const s = dial(p, '127.0.0.1'); const end = (v) => { s.destroy(); res(v); }; s.once('connect', () => end(true)); s.once('error', () => end(false)); s.setTimeout(1500, () => end(false)); });
  const canListen = (p) => new Promise((res) => { const s = createServer(); s.once('error', () => res(false)); s.listen(p, '127.0.0.1', () => s.close(() => res(true))); });
  const free = async (p) => !await answers(p) && canListen(p);
  for (const p of [first, ...Array.from({ length: 20 }, (_, i) => 3001 + i)]) if (await free(p)) return p;
  throw new Stop('No hay un puerto libre entre 3001 y 3020.');
}

async function start() {
  if (pid() && await alive()) return false;
  if (pid()) await stop();
  mkdirSync(DATA, { recursive: true, mode: 0o700 });
  const c = saveConf({ puerto: await freePort(port()) });
  try { if (statSync(LOG).size > 2e6) rmSync(LOG); } catch { /* aún sin registro */ }
  if (TERMUX) quiet('termux-wake-lock', []); // Android pausaría el servidor con la pantalla apagada
  const env = {
    ...process.env, PORT: String(c.puerto), HOST: c.red ? '0.0.0.0' : '127.0.0.1',
    FREEAPI_DB_PATH: join(DATA, 'freeapi.db'), CLIENT_DIST: join(APP, 'panel'), FREEAPI_ENV_PATH: join(BASE, 'servidor.env'),
    FREEAPI_VERSION: version(),
    DASHBOARD_ORIGINS: WEB, // la versión web de Puente Científico abierta en este mismo equipo
  };
  delete env.NODE_ENV; // así el servidor crea su propia llave de cifrado junto a la base de datos
  const out = openSync(LOG, 'a', 0o600);
  const child = spawn(process.execPath, ['--no-warnings', join(APP, 'servidor.mjs')], { cwd: BASE, env, detached: true, windowsHide: true, stdio: ['ignore', out, out] });
  closeSync(out);
  let dead = false;
  child.on('exit', () => { dead = true; });
  child.on('error', () => { dead = true; });
  child.unref();
  writeFileSync(PID, String(child.pid), { mode: 0o600 });
  for (let i = 0; i < 180 && !dead; i++) {
    if (await alive()) { await account(); refreshLink(); return true; }
    await sleep(500);
  }
  throw new Stop(`El servidor no arrancó. Últimas líneas del registro:\n${tail(12)}`);
}
async function stop() {
  const p = pid();
  if (!p) { rmSync(PID, { force: true }); return false; }
  process.kill(p, 'SIGTERM');
  for (let i = 0; i < 40 && pid(); i++) await sleep(200);
  if (pid()) process.kill(p, 'SIGKILL');
  rmSync(PID, { force: true });
  if (TERMUX) quiet('termux-wake-unlock', []);
  return true;
}
const tail = (n) => { try { return readFileSync(LOG, 'utf8').trimEnd().split('\n').slice(-n).join('\n'); } catch { return '(sin registro)'; } };

// ── su API ──
let token = '';
async function api(method, path, body) {
  const r = await fetch(origin() + path, {
    method, signal: AbortSignal.timeout(60000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Stop(j.error?.message || `El servidor respondió ${r.status}.`), { status: r.status });
  return j;
}
// La cuenta del panel se crea aquí con una contraseña aleatoria: es única de este equipo y nadie más la reclama antes.
async function account() {
  if (conf().clavePanel) return;
  const usuario = 'yo@puente-cientifico.app', clavePanel = randomBytes(12).toString('base64url');
  try { token = (await api('POST', '/api/auth/setup', { email: usuario, password: clavePanel })).token; } catch (e) {
    throw e.status === 409 ? new Stop('Este servidor ya tiene una cuenta que no creó Puente Científico. Usa «puente-ia quitar» para empezar de cero.') : e;
  }
  saveConf({ usuario, clavePanel });
}
async function enter() {
  await account();
  if (token) return;
  const c = conf();
  token = (await api('POST', '/api/auth/login', { email: c.usuario, password: c.clavePanel })).token;
}
async function login() {
  if (await start()) ok('Servidor encendido');
  await enter();
}
const unifiedKey = async () => (await api('GET', '/api/settings/api-key')).apiKey;
const keys = async () => { const r = await api('GET', '/api/keys'); return Array.isArray(r) ? r : r.keys || []; };

// ── preguntas ──
let typed = null; // sin terminal (pruebas, scripts): una respuesta por línea
function ask(text, { hidden = false } = {}) {
  return new Promise((res, rej) => {
    const inp = process.stdin;
    process.stdout.write(text);
    if (!inp.isTTY) {
      const take = () => { const l = typed.shift(); say(); if (l === undefined) rej(new Stop('Hace falta una terminal para responder.')); else res(l.trim()); };
      if (typed) return void take();
      let all = '';
      inp.setEncoding('utf8');
      inp.on('data', (d) => { all += d; });
      inp.on('end', () => { typed = all.trimEnd().split(/\r?\n/); take(); });
      return;
    }
    let buf = '';
    const done = (v, err) => { inp.off('data', on); inp.setRawMode(false); inp.pause(); say(); if (err) rej(err); else res(v); };
    const on = (d) => {
      for (const ch of String(d).replace(/\x1b\[[0-9;]*[A-Za-z~]/g, '')) {
        if (ch === '\r' || ch === '\n') return done(buf.trim());
        if (ch === '\x03' || ch === '\x04') return done('', new Stop('Cancelado.'));
        if (ch === '\x7f' || ch === '\b') { if (buf) { buf = buf.slice(0, -1); process.stdout.write('\b \b'); } continue; }
        if (ch < ' ') continue;
        buf += ch;
        process.stdout.write(hidden ? '•' : ch);
      }
    };
    inp.setEncoding('utf8');
    inp.setRawMode(true);
    inp.on('data', on);
    inp.resume();
  });
}
const yes = async (q) => /^s/i.test(await ask(`${q} (s/n): `));

// ── claves de proveedores ──
// [id, nombre, página de la clave, cómo, nota]. Los id son las plataformas de FreeLLMAPI; un objeto en su lugar es una
// dirección compatible con OpenAI que se guarda como endpoint propio, con los modelos que la persona elija.
const STRONG = [
  [{ base: 'https://api.anthropic.com/v1', best: /sonnet/i }, 'Claude (Anthropic)', 'https://platform.claude.com/settings/keys', '«Create Key» (empieza con sk-ant-) y agrega saldo en Billing', 'de pago · la mejor traducción'],
  [{ base: 'https://openrouter.ai/api/v1', best: /^anthropic\/claude.*sonnet/i, show: /^(anthropic|openai|google|deepseek|x-ai|moonshotai|qwen|z-ai)\//i }, 'OpenRouter con saldo: Claude, GPT, Gemini Pro', 'https://openrouter.ai/settings/keys', '«Create Key» (empieza con sk-or-) y agrega saldo en Credits', 'de pago · una clave para todos'],
  [{ base: 'https://api.openai.com/v1', best: /^gpt-\d+(\.\d+)?$/i, show: /^(gpt-|o\d)/i }, 'ChatGPT (OpenAI)', 'https://platform.openai.com/api-keys', '«Create new secret key» (empieza con sk-) y agrega saldo en Billing', 'de pago'],
  [{ base: 'https://api.deepseek.com/v1', best: /./ }, 'DeepSeek', 'https://platform.deepseek.com/api_keys', '«Create new API key» (empieza con sk-) y agrega saldo', 'de pago · económico'],
];
const FREE = [
  ['google', 'Google Gemini', 'https://aistudio.google.com/apikey', '«Create API key» › copia la clave', 'empieza por aquí'],
  ['groq', 'Groq', 'https://console.groq.com/keys', '«Create API Key» › copia (empieza con gsk_)', 'muy rápido'],
  ['nvidia', 'NVIDIA NIM', 'https://build.nvidia.com/settings/api-keys', '«Generate API Key» (empieza con nvapi-)', 'modelos grandes'],
  ['openrouter', 'OpenRouter (modelos gratis)', 'https://openrouter.ai/settings/keys', '«Create Key» (empieza con sk-or-)'],
  ['cerebras', 'Cerebras', 'https://cloud.cerebras.ai/platform', '«API Keys» › «Generate API Key» (empieza con csk-)'],
  ['mistral', 'Mistral', 'https://console.mistral.ai/api-keys', 'plan gratis «Experiment» › «Create new key»'],
  ['zhipu', 'Z.ai (GLM)', 'https://z.ai/manage-apikey/apikey-list', '«Create a new API key» › copia'],
  ['cohere', 'Cohere', 'https://dashboard.cohere.com/api-keys', 'copia la «Trial key»'],
  ['huggingface', 'Hugging Face', 'https://huggingface.co/settings/tokens', '«Create new token» con permiso de Inference Providers (empieza con hf_)'],
  ['cloudflare', 'Cloudflare Workers AI', 'https://dash.cloudflare.com/?to=/:account/workers-ai', 'copia tu Account ID y crea un token de Workers AI'],
];
const MORE = [
  ['ollama', 'Ollama Cloud', 'https://ollama.com/settings/keys'],
  ['opencode', 'OpenCode Zen', 'https://opencode.ai/auth', 0, 'de pago'],
  ['requesty', 'Requesty', 'https://www.requesty.ai'],
  ['electronhub', 'ElectronHub', 'https://app.electronhub.ai', 0, 'créditos semanales'],
  ['router9', 'Router9', 'https://www.router9.com', 0, 'créditos mensuales'],
  ['llm7', 'LLM7', 'https://llm7.io'],
  ['pollinations', 'Pollinations', 'https://enter.pollinations.ai'],
  ['routeway', 'Routeway', 'https://routeway.ai'],
  ['sealion', 'SEA-LION', 'https://sea-lion.ai'],
  ['anyapi', 'AnyAPI', 'https://anyapi.ai'],
  ['reka', 'Reka', 'https://platform.reka.ai', 0, 'saldo prepagado'],
];
const MAIN = [...STRONG, ...FREE];
const STATUS = { healthy: '✔ funciona', rate_limited: '✔ funciona (límite alcanzado por ahora)', invalid: '✖ la clave no es válida', error: '⚠ no se pudo comprobar', unknown: '… sin comprobar' };
const nameOf = (k) => (k.platform !== 'custom' ? [...MAIN, ...MORE].find((p) => p[0] === k.platform)?.[1] || k.platform
  : STRONG.some((p) => p[1] === k.label) ? k.label : `Mi IA (${k.label || k.baseUrl || 'propia'})`);
const clean = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const PASTE = TERMUX ? 'Para pegar: mantén pulsada la pantalla › Paste.' : WIN ? 'Para pegar: clic derecho en esta ventana (o Ctrl+V).' : '';

async function visit(url) {
  say(color(36, url));
  if (!(TERMUX || WIN) || /^n/i.test((await ask('¿Abro esa página? (Enter = sí, n = no): ')).trim())) return;
  say(openUrl(url) ? `Crea la clave, cópiala y vuelve aquí. ${PASTE}` : 'No pude abrir el navegador: copia la dirección de arriba.');
}
const askKey = (again) => ask(`${again ? 'Pégala otra vez' : 'Pega la clave'} (no se muestra; Enter sola = volver al menú): `, { hidden: true });

async function addKey([id, name, url, how, note]) {
  say(`\n${bold(name)}${note ? ` · ${note}` : ''}\n${how || 'Crea tu cuenta, busca «API Keys» y crea una clave.'}`);
  await visit(url);
  if (typeof id === 'object') return addEndpoint({ ...id, name });
  let acc = '';
  if (id === 'cloudflare' && !(acc = await ask('Account ID (Enter sola = volver al menú): '))) return;
  for (let again = false; ; again = true) {
    const key = await askKey(again);
    if (!key) return;
    const added = await api('POST', '/api/keys', { platform: id, key: acc && !key.includes(':') ? `${acc}:${key}` : key, label: 'Puente Científico' });
    say('Comprobando…');
    const { status } = await api('POST', `/api/health/check/${added.id}`).catch(() => ({ status: 'error' }));
    if (status !== 'invalid') return (status === 'error' ? warn : ok)(`${name} guardado · ${STATUS[status] || status}`);
    await api('DELETE', `/api/keys/${added.id}`);
    warn(`${name} rechazó esa clave. No se guardó.`);
  }
}

// ── cualquier dirección compatible con OpenAI ──
const NOT_CHAT = /embed|whisper|tts|stt\b|image|imagine|video|voice|dall-e|moderation|audio|realtime|\blive\b|transcri|sora|rerank|guard|\bbatch\b|decisions|^~/i;
const newest = (a, b) => b.localeCompare(a, 'en', { numeric: true });
async function discover(baseUrl, apiKey) {
  const r = await api('POST', '/api/keys/custom/discover-models', { baseUrl, apiKey });
  return (r.models || []).map((m) => m.id || m.modelId || m).filter((x) => typeof x === 'string' && !NOT_CHAT.test(x));
}
async function chooseModels(found, best, show) {
  const dated = (id) => /-\d{8}$|-\d{4}-\d\d-\d\d$|-latest$|:/.test(id);
  const family = (id) => { const i = [/claude/i, /gpt-/i, /gemini/i, /deepseek|kimi|qwen|glm|grok/i].findIndex((re) => re.test(id)); return (i < 0 ? 4 : i) + (/flash|\bmini\b|nano|lite|haiku/i.test(id) ? 10 : 0); };
  const order = (l) => l.sort((a, b) => dated(a) - dated(b) || family(a) - family(b) || newest(a, b));
  const hot = best ? order(found.filter((id) => best.test(id))) : [];
  const list = [...hot, ...order(found.filter((id) => !hot.includes(id) && (!show || show.test(id))))];
  const top = list.slice(0, 25);
  say('\nModelos que ofrece tu cuenta:');
  top.forEach((id, i) => say(`  ${String(i + 1).padStart(2)}) ${id}${hot.length && i === 0 ? color(32, ' · recomendado') : ''}`));
  if (list.length > top.length) say(`  … y ${list.length - top.length} más: escribe su nombre completo`);
  const which = await ask(hot.length ? 'Números o nombres separados por coma (Enter = el recomendado): ' : 'Números o nombres separados por coma (Enter = todos): ');
  if (!which) return hot.length ? [hot[0]] : list.slice(0, 50);
  return [...new Set(which.split(',').map((x) => x.trim()).filter(Boolean).map((x) => (/^\d+$/.test(x) ? top[x - 1] : x)).filter(Boolean))];
}
async function saveEndpoint(baseUrl, apiKey, models, label) {
  if (!models.length) return warn('Sin modelo no se puede guardar.');
  const { keyId } = await api('POST', '/api/keys/custom', { baseUrl, apiKey, models, label });
  say('Haciendo una prueba corta…');
  const bad = await api('POST', '/api/keys/custom/probe', { keyId }).then(() => '', (e) => { if (e.status === undefined) throw e; return e.message; });
  if (/\b(401|403)\b|unauthori|invalid.*key|authentication/i.test(bad)) {
    await api('DELETE', `/api/keys/${keyId}`);
    return warn(`${label} rechazó esa clave. No se guardó.\n  ${bad}`);
  }
  const what = models.length === 1 ? models[0] : `${models.length} modelos`;
  if (bad) warn(`${label} guardado con ${what}, pero la prueba falló. Si la cuenta es nueva, revisa que tenga saldo.\n  ${bad}`);
  else ok(`${label} funciona · ${what}`);
  return true;
}
async function addEndpoint({ base, name, best, show }) {
  for (let again = false; ; again = true) {
    const key = await askKey(again);
    if (!key) return;
    say('Comprobando…');
    let found;
    try { found = await discover(base, key); } catch (e) { if (e.status === undefined) throw e; warn(`${name} no aceptó esa clave: ${e.message}`); continue; }
    if (!found.length) { warn('Esa cuenta no ofrece modelos de texto.'); continue; }
    if (await saveEndpoint(base, key, await chooseModels(found, best, show), name)) return;
  }
}
async function addOther(own) {
  say(own ? `\n${bold('Mi propia IA')}: en este equipo o en tu red.\nEjemplos: http://127.0.0.1:11434/v1 (Ollama) · http://192.168.1.50:1234/v1 (LM Studio en otro PC)`
    : `\n${bold('Otra API')}: cualquier servicio «compatible con OpenAI». Busca en su documentación la «base URL»; suele terminar en /v1.`);
  if (!own) {
    const page = await ask('Página donde se crea la clave (Enter si ya la tienes): ');
    if (page) await visit(/^https?:\/\//i.test(page) ? page : `https://${page}`);
  }
  let baseUrl = await ask('Dirección de la API (Enter sola = volver al menú): ');
  if (!baseUrl) return;
  if (!/^https?:\/\//i.test(baseUrl)) baseUrl = `${own ? 'http' : 'https'}://${baseUrl}`;
  baseUrl = baseUrl.replace(/\/(chat\/completions|models)?\/*$/, '').replace(/\/+$/, '');
  if (!URL.canParse(baseUrl)) return warn('Esa dirección no es válida.');
  const apiKey = await ask(own ? 'Clave (Enter si no usa): ' : 'Pega la clave (no se muestra): ', { hidden: true });
  const found = await discover(baseUrl, apiKey).catch((e) => { warn(e.message); return []; });
  const models = found.length ? await chooseModels(found) : (await ask('Nombre del modelo (Enter sola = volver al menú): ')).split(',').map((x) => x.trim()).filter(Boolean);
  if (!models.length) return;
  await saveEndpoint(baseUrl, apiKey, models, new URL(baseUrl).host);
}

const row = (p, i) => `  ${String(i).padStart(2)}) ${p[1]}${p[4] ? color(2, ` · ${p[4]}`) : ''}`;
async function moreMenu() {
  say(`\n${bold('Más proveedores de FreeLLMAPI')}`);
  MORE.forEach((p, i) => say(row(p, i + 1)));
  warn('Varios son servicios pequeños de terceros: reciben el texto que traduzcas. No les mandes nada privado.');
  const p = pickProvider(await ask('Número o nombre (Enter = volver): '), MORE);
  if (p) await addKey(p);
}
function pickProvider(n, list) {
  if (!n) return null;
  if (/^\d+$/.test(n)) return list[n - 1] || null;
  const q = clean(n);
  return q.length > 2 ? [...list, ...MAIN, ...MORE].find((p) => clean(p[1]).includes(q) || p[0] === q) || null : null;
}
async function removeMenu(list) {
  if (!list.length) return warn('No hay claves que quitar.');
  list.forEach((k, i) => say(`  ${i + 1}) ${nameOf(k)}`));
  const k = list[Number(await ask('Cuál quito (Enter = ninguna): ')) - 1];
  if (k) { await api('DELETE', `/api/keys/${k.id}`); ok('Quitada.'); }
}
async function keyless() {
  warn('Son servicios gratuitos de terceros: reciben el texto que traduzcas. No les mandes nada privado.');
  if (await yes('¿Activarlos?')) { await api('POST', '/api/keys/keyless-available/enable'); ok('Activados.'); }
}

// Sigue abierto hasta que la persona escribe 0, para meter varias claves de una vez.
async function keysMenu(direct) {
  await login();
  for (;;) {
    const list = await keys();
    let n = direct; direct = '';
    if (!n) {
      say(`\n${bold('Claves de tu servidor')} (se guardan cifradas en este equipo)`);
      if (list.length) list.forEach((k) => say(`  · ${nameOf(k)}  ${STATUS[k.status] || k.status || ''}`));
      else say('  todavía no hay ninguna');
      say(`\n${bold('Con plan gratis')} (agrega dos o tres: si una llega a su límite, sigue otra)`);
      FREE.forEach((p, i) => say(row(p, i + 1)));
      say(`\n${bold('De pago, la mejor calidad')}`);
      STRONG.forEach((p, i) => say(row(p, FREE.length + i + 1)));
      say(`\n${bold('Otras opciones')}`);
      say(`   m) Más proveedores (${MORE.length})\n   o) Otra API: abre su página y pega dirección y clave\n   p) Mi propia IA (Ollama, LM Studio…)\n   s) Activar servicios que no piden clave\n   q) Quitar una clave\n   0) Listo`);
      n = await ask(list.length ? 'Agrega otra, o escribe 0 para terminar: ' : 'Número, letra o nombre: ');
    }
    n = n.toLowerCase();
    if (n === '0' || n === 'listo' || n === 'salir') return;
    if (!n) continue;
    try {
      if (n === 'm') await moreMenu();
      else if (n === 'o') await addOther(false);
      else if (n === 'p') await addOther(true);
      else if (n === 's') await keyless();
      else if (n === 'q') await removeMenu(list);
      else {
        const p = pickProvider(n, [...FREE, ...STRONG]);
        if (p) await addKey(p); else warn('Escribe un número, una letra o un nombre de la lista.');
      }
    } catch (e) {
      if (!(e instanceof Stop) || /terminal|Cancelado/.test(e.message)) throw e;
      warn(e.message);
    }
  }
}

// ── conexión con la app ──
// Windows: Puente Científico de escritorio lee conexion.json (sólo lo puede leer este usuario).
function writeLink(clave) { saveJson(LINK, { url: origin(), clave, version: version(), fecha: new Date().toISOString() }); }
function refreshLink() {
  try { const l = JSON.parse(readFileSync(LINK, 'utf8')); if (l.url !== origin()) writeLink(l.clave); } catch { /* aún sin conectar */ }
}
async function connect() {
  await login();
  const key = await unifiedKey();
  writeLink(key);
  if (WIN) {
    ok(`Puente Científico ya puede usar este servidor (${origin()}). Si la app está abierta, pulsa «Comprobar» en Ajustes.`);
    return;
  }
  say(`\n${bold('Datos para la app')} (Ajustes › Servidor de IA en este teléfono)`);
  say(`  Dirección: ${color(36, `127.0.0.1:${port()}`)}`);
  say(color(2, '  La clave unificada es sólo de este servidor: se pasa a la app sin mostrarla.'));
  if (!TERMUX) return;
  // Se manda a Puente Científico por su nombre exacto: ninguna otra app recibe la clave. La app pregunta antes de usarla.
  const uri = `puentecientifico://conectar?h=127.0.0.1:${port()}&k=${encodeURIComponent(key)}`;
  const r = has('am') ? spawnSync('am', ['start', '-a', 'android.intent.action.VIEW', '-n', ANDROID_APP, '-d', uri], { encoding: 'utf8', timeout: 20000 }) : { status: 1 };
  if (r.status === 0 && !/error/i.test(`${r.stdout}${r.stderr}`)) ok('Abriendo Puente Científico: toca «Conectar» en la app.');
  else say(`  ¿Aún no tienes la app? Descárgala en https://github.com/humanx123/puente-cientifico/releases\n  Después ejecuta: puente-ia conectar`);
}
async function showKey() {
  await login();
  say(`Dirección: ${origin()}/v1\nClave:     ${await unifiedKey()}`);
  say(color(2, 'Esa clave es sólo de este servidor. No la compartas.'));
}

async function test() {
  await login();
  say('Preguntando a tu IA…');
  const t = Date.now();
  const r = await fetch(`${origin()}/v1/chat/completions`, {
    method: 'POST', signal: AbortSignal.timeout(240000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await unifiedKey()}` },
    body: JSON.stringify({ model: 'auto', messages: [{ role: 'user', content: 'Traduce al español y responde solo con la traducción: Science bridges worlds.' }] }),
  });
  const j = await r.json().catch(() => ({}));
  const text = j.choices?.[0]?.message?.content;
  if (!r.ok || !text) throw new Stop(`No respondió (${r.status}): ${j.error?.message || 'sin texto'}\nRevisa tus claves con: puente-ia claves`);
  ok(`Responde en ${((Date.now() - t) / 1000).toFixed(1)} s: «${text.trim().slice(0, 60)}»`);
  const via = r.headers.get('x-routed-via') || '';
  if (via) say(color(2, `  Respondió: ${via}`));
}

async function status() {
  const on = pid() && await alive();
  say(`${bold('Servidor de IA de Puente Científico')} · FreeLLMAPI ${version()}`);
  say(on ? color(32, `● Encendido en 127.0.0.1:${port()}${conf().red ? ' (y en tu Wi-Fi)' : ''}`) : '○ Apagado · enciéndelo con: puente-ia iniciar');
  if (!on) return;
  await login();
  const l = await keys();
  say(`Claves: ${l.length ? l.map(nameOf).join(', ') : 'ninguna · agrégalas con: puente-ia claves'}`);
}

function addresses() {
  try { return Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address); } catch { return []; }
}
async function network(v) {
  if (!/^(si|sí|no)$/i.test(v || '')) throw new Stop('Usa: puente-ia red si  ·  puente-ia red no');
  const red = !/^no$/i.test(v);
  saveConf({ red });
  await stop();
  await start();
  if (!red) return ok('Sólo este equipo puede usar el servidor.');
  warn('Los aparatos de tu Wi-Fi ya pueden llegar al servidor (con su clave). Úsalo sólo en redes de confianza.');
  const a = addresses();
  say(a.length ? a.map((x) => `  http://${x}:${port()}/v1`).join('\n') : `  Busca la IP de este equipo en los ajustes de Wi-Fi; el puerto es ${port()}.`);
}

function autostart(v) {
  const off = /^no$/i.test(v || '');
  if (WIN) {
    const f = join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'puente-ia.cmd');
    if (off) { rmSync(f, { force: true }); return ok('Ya no arranca al iniciar Windows.'); }
    writeFileSync(f, `@echo off\r\nstart "" /min "${join(BIN, 'puente-ia.cmd')}" iniciar\r\n`);
    return ok('Listo: el servidor arrancará al iniciar sesión en Windows.');
  }
  const f = join(homedir(), '.termux', 'boot', 'puente-ia');
  if (off) { rmSync(f, { force: true }); return ok('Ya no arranca con el teléfono.'); }
  if (!TERMUX) throw new Stop('Esto es sólo para Termux y Windows.');
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, `#!${PREFIX}/bin/sh\n${PREFIX}/bin/puente-ia iniciar\n`);
  chmodSync(f, 0o700);
  ok('Listo. Instala también «Termux:Boot» desde F-Droid y ábrelo una vez: https://f-droid.org/packages/com.termux.boot/');
}

async function panel() {
  await login();
  const c = conf();
  say(`Panel: ${color(36, origin())}\n  Usuario:    ${c.usuario}\n  Contraseña: ${c.clavePanel}`);
  if (process.stdin.isTTY) await ask('\nCópialos y pulsa Enter para abrirlo en el navegador: ');
  openUrl(origin());
}

async function remove() {
  warn('Se borran el servidor y todas las claves guardadas en él. No se puede deshacer.');
  if ((await ask('Escribe BORRAR para continuar: ')) !== 'BORRAR') return say('No se borró nada.');
  await stop();
  const extra = WIN ? [join(BIN, 'puente-ia.cmd'), join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'puente-ia.cmd')]
    : [join(BIN, 'puente-ia'), join(homedir(), '.termux', 'boot', 'puente-ia')];
  // En Windows este mismo archivo está en uso: la carpeta app/ se borra al final, si se puede.
  for (const f of [LINK, CONF, DATA, LOG, join(BASE, 'servidor.env'), ...extra]) rmSync(f, { recursive: true, force: true });
  try { rmSync(BASE, { recursive: true, force: true }); } catch { /* Windows: queda la carpeta vacía */ }
  ok('Servidor quitado.');
}

function update() {
  const r = WIN
    ? spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `$env:PUENTE_IA_SIN_ASISTENTE='1'; irm '${INSTALL_PS}' | iex`], { stdio: 'inherit' })
    : spawnSync('bash', ['-c', `set -o pipefail; curl -fsSL ${INSTALL_SH} | bash -s -- --sin-asistente`], { stdio: 'inherit' });
  if (r.status) throw new Stop('No se pudo actualizar.');
}

async function wizard() {
  say(bold(`\nServidor de IA de Puente Científico · ${WIN ? 'Windows' : TERMUX ? 'Termux' : 'Linux'}`));
  say(color(2, 'Un servidor FreeLLMAPI nuevo y sólo tuyo: tus claves quedan cifradas en este equipo.\n'));
  if (await start()) ok('Servidor encendido'); else ok('El servidor ya estaba encendido');
  await login();
  if (!(await keys()).length) await keysMenu();
  if ((await keys()).length) await test().catch((e) => warn(e.message));
  await connect();
  say(`\nPara volver a encenderlo otro día: ${bold('puente-ia iniciar')}   ·   todas las opciones: ${bold('puente-ia ayuda')}`);
}

const HELP = `${bold('puente-ia')} — tu servidor de IA para Puente Científico

  puente-ia            enciende, pide claves si faltan y conecta la app
  puente-ia iniciar    enciende el servidor
  puente-ia detener    lo apaga
  puente-ia estado     muestra si está encendido y qué claves tiene
  puente-ia claves     agrega o quita claves: Gemini, Groq, Claude… u otra API
  puente-ia claves groq   va directo a un proveedor (escribe su nombre)
  puente-ia conectar   conecta Puente Científico con este servidor
  puente-ia clave      muestra la dirección y la clave unificada (para otros programas)
  puente-ia probar     comprueba que la IA traduce
  puente-ia panel      abre el panel completo de FreeLLMAPI
  puente-ia red si|no  deja (o no) que lo usen otros aparatos de tu Wi-Fi
  puente-ia autoinicio arranca solo al encender el equipo (si|no)
  puente-ia registro   últimas líneas del registro
  puente-ia actualizar instala la versión nueva
  puente-ia quitar     borra el servidor y sus claves`;

const COMMANDS = {
  asistente: wizard,
  iniciar: async () => ok(`${await start() ? 'Servidor encendido' : 'Ya estaba encendido'} en 127.0.0.1:${port()}`),
  detener: async () => ok(await stop() ? 'Servidor apagado' : 'Ya estaba apagado'),
  reiniciar: async () => { await stop(); await start(); ok('Servidor reiniciado'); },
  estado: status, claves: async (p) => { await keysMenu(p); await connect(); }, conectar: connect, clave: showKey, probar: test, panel, red: network, autoinicio: autostart,
  registro: () => say(tail(60)), actualizar: update, quitar: remove, ayuda: () => say(HELP), help: () => say(HELP),
};
const [cmd = 'asistente', ...args] = process.argv.slice(2);
const name = cmd.replace(/^-+/, '');
try {
  if (!Object.hasOwn(COMMANDS, name)) throw new Stop(`No conozco «${cmd}».\n\n${HELP}`);
  await COMMANDS[name](...args);
  process.exit(0);
} catch (e) {
  console.error(color(31, `✖ ${e instanceof Stop ? e.message : e.stack || e}`));
  process.exit(1);
}
