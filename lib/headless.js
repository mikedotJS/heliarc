// Heliarc headless: the browser runs in the background (no window, no Dock icon) and an AI assistant drives it over MCP, without taking the screen or the keyboard.
// `Heliarc --headless` (or `--headless run`) is that browser; `Heliarc --headless start|stop|status|token` is the command line around it.
// It has its own profile (never the user's tabs, session or logins) and its own port, so it runs next to the user's Heliarc.
const { app } = require('electron'), path = require('path'), fs = require('fs'), http = require('http'), crypto = require('crypto'), { spawn, execFileSync } = require('child_process')

const PORT = +process.env.HELIARC_HEADLESS_PORT || 47822
const IDLE = +(process.env.HELIARC_HEADLESS_IDLE_MIN ?? 30) * 60e3 // it closes itself after this long without a request from the assistant (0: never)
const START_WAIT = 30e3, STOP_WAIT = 15e3
const COMMANDS = ['start', 'stop', 'status', 'token', 'run']

const mode = argv => { const i = argv.indexOf('--headless'); return i < 0 ? null : COMMANDS.includes(argv[i + 1]) ? argv[i + 1] : 'run' }
const dir = () => process.env.HELIARC_HEADLESS_DATA || path.join(app.getPath('appData'), 'Heliarc Headless')
const file = n => path.join(dir(), n)
const read = n => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')) } catch { return null } }
const url = port => `http://127.0.0.1:${port}/mcp`
const launch = () => [process.execPath, app.isPackaged ? [] : [app.getAppPath()]] // the binary, and the app folder in a dev run
const commandLine = () => { const [exe, args] = launch(); return [exe, ...args].map(x => `"${x}"`).join(' ') + ' --headless' }
const claudeCommand = (port, token) => `claude mcp add --transport http heliarc-headless ${url(port)} --header "Authorization: Bearer ${token}"`

function token (create = true) { // the same file the running browser reads (lib/store.js format), so an assistant can be set up before the first start
  const t = read('mcp.json')?.token; if (t || !create) return t || null
  const n = crypto.randomBytes(24).toString('hex'); fs.mkdirSync(dir(), { recursive: true }); fs.writeFileSync(file('mcp.json'), JSON.stringify({ token: n })); return n
}
const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
const answers = port => new Promise(res => { // anything that answers on /mcp as our server does (it refuses a request without the token)
  const r = http.request({ host: '127.0.0.1', port, path: '/mcp', method: 'POST', timeout: 1500 }, x => { x.resume(); res(x.statusCode === 401) })
  r.on('error', () => res(false)); r.on('timeout', () => { r.destroy(); res(false) }); r.end()
})
async function info () {
  const s = read('headless.json')
  return s?.pid && alive(s.pid) && await answers(s.port) ? { running: true, ...s, url: url(s.port) } : { running: false, port: PORT }
}
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function start () { // -> { ok, info } | { error }
  const now = await info(); if (now.running) return { ok: true, info: now, already: true }
  fs.mkdirSync(dir(), { recursive: true }); token()
  const [exe, args] = launch(), argv = [...args, '--headless', 'run'], env = { ...process.env, HELIARC_HEADLESS_DATA: dir() }
  let pid
  if (process.platform === 'win32') { // a process made by CreateProcess inherits our output pipe and holds it open: whoever ran this command would wait for ever. Start-Process hands nothing down
    const q = x => `'${x.replace(/'/g, "''")}'`
    pid = +execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Start-Process -FilePath ${q(exe)} -ArgumentList ${argv.map(a => q(`"${a}"`)).join(',')} -WindowStyle Hidden -PassThru).Id`], { env, encoding: 'utf8', windowsHide: true }).trim()
  } else { const c = spawn(exe, argv, { detached: true, stdio: 'ignore', env }); c.unref(); pid = c.pid }
  for (const end = Date.now() + START_WAIT; Date.now() < end; await sleep(300)) {
    if (!alive(pid)) return { error: `Heliarc headless stopped while starting. See ${file('headless.log')}` }
    const s = await info(); if (s.running && s.pid === pid) return { ok: true, info: s }
  }
  try { process.kill(pid) } catch {}
  return { error: `Heliarc headless did not start within ${START_WAIT / 1000} seconds. See ${file('headless.log')}` }
}

function logTo () { // the running browser keeps its own log (it has no terminal): what start points to when something goes wrong
  fs.mkdirSync(dir(), { recursive: true }); const out = fs.createWriteStream(file('headless.log'), { flags: 'w' })
  for (const k of ['log', 'warn', 'error']) { const was = console[k]; console[k] = (...a) => { out.write(`${new Date().toISOString()} ${require('util').format(...a)}
`); was(...a) } }
}

async function stop () { // asks it to quit (it closes its pages and saves), then waits; forces it only if it does not go
  const s = await info(); if (!s.running) return { ok: true, already: true }
  await new Promise(res => { const r = http.request({ host: '127.0.0.1', port: s.port, path: '/shutdown', method: 'POST', timeout: 3000, headers: { Authorization: 'Bearer ' + token(false) } }, x => { x.resume(); res() }); r.on('error', res); r.on('timeout', () => { r.destroy(); res() }); r.end() })
  for (const end = Date.now() + STOP_WAIT; Date.now() < end; await sleep(250)) if (!alive(s.pid)) return { ok: true }
  try { process.kill(s.pid, 'SIGKILL') } catch {}
  return alive(s.pid) ? { error: `Heliarc headless (pid ${s.pid}) would not stop` } : { ok: true, forced: true }
}

// the running browser: says where it listens, and closes itself when the assistant has been silent too long
function running ({ port, version, quit }) {
  const me = { pid: process.pid, port, version, since: new Date().toISOString() }
  fs.writeFileSync(file('headless.json'), JSON.stringify(me))
  const gone = () => { if (read('headless.json')?.pid === process.pid) try { fs.unlinkSync(file('headless.json')) } catch {} }
  app.on('will-quit', gone); process.on('exit', gone)
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, quit)
  let last = Date.now()
  if (IDLE > 0) setInterval(() => { if (Date.now() - last > IDLE) { console.log(`headless: no request for ${IDLE / 60e3} minutes, closing`); quit() } }, Math.min(IDLE, 60e3)).unref()
  return { seen: () => { last = Date.now() } }
}

async function cli (cmd) { // `Heliarc --headless start|stop|status|token`: prints one answer, exits 0 (done / running), 1 (failed) or 3 (not running)
  process.stdout.on('error', () => {}) // a reader that stops early (| head) must not turn into an error box
  const say = s => process.stdout.write(s + '\n')
  try {
    if (cmd === 'token') { say(token()); return 0 }
    if (cmd === 'status') { const s = await info(); say(s.running ? `Heliarc headless is running: ${s.url} (pid ${s.pid}, since ${s.since})` : 'Heliarc headless is not running'); return s.running ? 0 : 3 }
    if (cmd === 'start') {
      const r = await start(); if (r.error) { say(r.error); return 1 }
      say(`Heliarc headless ${r.already ? 'is already running' : 'started'}: ${r.info.url} (pid ${r.info.pid})`)
      say(`Claude Code: ${claudeCommand(r.info.port, token())}`); return 0
    }
    if (cmd === 'stop') { const r = await stop(); say(r.error || (r.already ? 'Heliarc headless is not running' : r.forced ? 'Heliarc headless did not answer: stopped by force' : 'Heliarc headless stopped')); return r.error ? 1 : 0 }
  } catch (e) { say('Heliarc headless: ' + e.message); return 1 }
}

module.exports = { PORT, mode, logTo, dir, token, info, start, stop, running, cli, commandLine, claudeCommand }
