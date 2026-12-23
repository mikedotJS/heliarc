const { app, BaseWindow, WebContentsView, webContents, ipcMain, session, Menu, shell, safeStorage, clipboard, screen, dialog, desktopCapturer, net, components } = require('electron')
const path = require('path'), fs = require('fs'), os = require('os')
const headless = require('./lib/headless'), HEADLESS = headless.mode(process.argv) === 'run' // the browser with no window, driven by an AI assistant (lib/headless.js)
if (headless.mode(process.argv) && !HEADLESS) { app.dock?.hide(); app.disableHardwareAcceleration(); app.commandLine.appendSwitch('log-level', '3'); app.setPath('userData', path.join(os.tmpdir(), 'heliarc-headless-cli')); return headless.cli(headless.mode(process.argv)).then(code => app.exit(code)) } // `--headless start|stop|status|token`: a command, not a browser
if (HEADLESS) { app.dock?.hide(); headless.logTo() } // no Dock icon, no menu bar, never in front
const blockerLib = require('@ghostery/adblocker-electron'), { ElectronBlocker } = blockerLib
const bangs = require('./bangs')
const resolve = input => bangs.resolve(input, settings)
const { ElectronChromeExtensions } = require('electron-chrome-extensions')
const store = require('./lib/store')
const keys = require('./lib/shortcuts')
const ext = require('./lib/extensions')
const privacy = require('./lib/privacy')
const importers = require('./lib/importers')
const updates = require('./lib/updates')
const autoupdate = require('./lib/autoupdate')
const mcpLib = require('./lib/mcp')
const assistant = require('./lib/assistant')
const git = require('./lib/git')
const filters = require('./lib/filters')
new (require('worker_threads').Worker)("require('worker_threads').parentPort.postMessage(require('tls').getCACertificates('system'))", { eval: true }).on('message', system => { const tls = require('tls'); tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...system]) }).on('error', e => console.warn('system certificates:', e.message)).unref() // Node's own fetch (GitLab, GitHub, filter lists) also trusts what the system trusts: a company's private authority. Read off the main thread: macOS checks each certificate, and one whose authority can't be reached held the launch for 10 s
const { Client: McpClient } = require('@modelcontextprotocol/sdk/client/index.js')
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js')

const TEST = process.argv.some(a => /^--(selftest|motioncheck)/.test(a))
if (process.env.HELIARC_USER_DATA) app.setPath('userData', process.env.HELIARC_USER_DATA)
if (HEADLESS) app.setPath('userData', headless.dir()) // its own profile: never the user's tabs, session or logins
if (TEST) { // tests never touch the real Downloads folder (nor, unless told otherwise, the real profile)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'heliarc-test-'))
  if (!process.env.HELIARC_USER_DATA) app.setPath('userData', path.join(tmp, 'data'))
  app.setPath('downloads', path.join(tmp, 'downloads')); fs.mkdirSync(app.getPath('downloads'))
}

const HIDDEN = { frame: false, transparent: true, opacity: 0, focusable: false, skipTaskbar: true, hasShadow: false, resizable: false, x: 0, y: 0 } // the headless window: there, so pages draw, but nobody sees it
const TITLEBAR = 36 // room for the Mac window buttons when the sidebar (which normally holds them) is on the right
const MISSION = 400 // the mission panel, right of the page (ui/mission.html)
const SIDEBAR = 262, GAP = 8, EDGE = 6, PEEKBAR = 44, LITTLEBAR = 44
const ICON = path.join(__dirname, 'assets', process.platform === 'darwin' ? 'icon-mac.png' : 'icon.png') // the Mac icon already carries its own rounded-square shape
const SYSTEM = require('url').pathToFileURL(path.join(__dirname, 'ui', 'system.html')).href // the screen for a page that can't load, an offline browser, a crashed tab, an invalid certificate
const UI = require('url').pathToFileURL(path.join(__dirname, 'ui')).href + '/' // Heliarc's own screens; other file: pages are the user's
const NEWTAB = require('url').pathToFileURL(path.join(__dirname, 'ui', 'newtab.html')).href
const TABPRELOAD = path.join(__dirname, 'tabpreload.js')
const SPACES = [ // each space has its own browser profile (cookies, logins, extensions), or shares Home's (shared: true), as Arc's spaces share a profile
  { name: 'Home', icon: 'house', c1: '#5b4bff', c2: '#c04bff', partition: 'persist:main' },
  { name: 'Work', icon: 'briefcase', c1: '#0aa6a6', c2: '#2b6fff', partition: 'persist:work' },
  { name: 'Fun', icon: 'gamepad-2', c1: '#ff7a3d', c2: '#ff3d77', partition: 'persist:fun' },
  { name: 'Private', icon: 'eye-off', c1: '#3b3b4a', c2: '#101018', partition: 'private', private: true }, // in memory only: no history, no saved tabs, wiped when its last tab closes
]
const PRIVATE = SPACES.findIndex(s => s.private)
for (const s of SPACES) s.own = s.partition // the space's own profile, kept on disk while it shares Home's
const shareSpace = (sp, shared) => { sp.shared = !!shared && sp !== SPACES[0] && !sp.private; sp.partition = sp.shared ? SPACES[0].own : sp.own }
const ZOOMS = [.25, .33, .5, .67, .75, .8, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]
const DEFAULTS = { archiveHours: 12, routes: [], blockedSites: [], blockSchedules: {}, blockPauses: {}, shortcuts: {}, autoPip: true, skipSponsors: true, littleExternal: true, pwNever: [], adblockOff: [], cookiesOk: [], fingerprintOff: [], webrtcOff: [], sitePerms: {}, spaces: {}, sidebarSide: 'left', autoUpdateCheck: true, clearOnQuit: false, adblockList: 'adsTrackers', antiAdblock: true, extPrivacy: {}, searchEngine: 'brave', bangs: [], blockThirdPartyCookies: true, httpsOnly: true, webrtcProtect: true, fingerprint: true, mcp: false, assistant: false, filters: [], homeWidgets: [{ id: 'focus' }, { id: 'protection' }, { id: 'downloads', wide: true }] }
// Picture-in-picture for the biggest playing, unmuted video (needs a user gesture, which executeJavaScript can claim)
const PIP_ON = `(async () => { const v = [...document.querySelectorAll('video')].filter(v => !v.paused && !v.ended && !v.muted && v.readyState > 2 && v.videoWidth && !v.disablePictureInPicture).sort((a, b) => b.videoWidth * b.videoHeight - a.videoWidth * a.videoHeight)[0]; if (!v || document.pictureInPictureElement) return false; await v.requestPictureInPicture(); return true })()`
const PIP_OFF = `document.pictureInPictureElement && document.exitPictureInPicture()`
const MEDIA_TOGGLE = `(() => { const m = [...document.querySelectorAll('video,audio')]; const on = m.filter(x => !x.paused); if (on.length) { on.forEach(x => x.pause()); return false } (m.find(x => x.currentTime > 0) || m[0])?.play(); return true })()`

let win, ui, cmd, panel, find, peekUi, edge, little, askUi, missionUi, filterUi
let tabs = [], folders = [], archive = [], history = [], downloads = [], vault = [], profile = {}, settings = structuredClone(DEFAULTS)
let closed = [], undoFolder = null // closed: the last closed tabs, for Mod+Shift+T; undoFolder: the folder just deleted, for a few seconds
let active = null, space = 0, nextId = 1, blocked = 0, blockerState = 'loading', copied = false // copied: the address pill says "Link copied" for a moment after Mod+Shift+C
let restored = false // the session is saved only once the previous one is back, or an early push() would overwrite it with an empty one
let cmdOpen = false, panelOpen = false, findOpen = false, findText = '', recording = false
let fsTab = null // the tab whose page is in HTML fullscreen (YouTube player…): Electron puts the window in fullscreen, we make the page fill it
let fsWinWas = false // the window was already fullscreen (the user's choice) when that page asked: closing the tab must not take it out of fullscreen
let sidebar = true, floating = false, split = null, peek = null, mediaTab = null, pwPending = null, soon = null
let pwAsking = false, pwLater = null // the native password question of Peek / Little is open; the newest capture that came meanwhile
const dls = new Map(), configured = new Set()

const byId = id => tabs.find(t => t.id === id)
const cur = () => byId(active)
const isShown = id => id === active || !!split?.includes(id)
const tabOf = wc => tabs.find(t => t.view?.webContents === wc)
const ownerOf = wc => tabOf(wc) || [peek, little].find(o => o?.view.webContents === wc) // a tab, Peek or the Little window: all of them get the system screens
const realUrl = (wc, o) => wc.getURL().startsWith(SYSTEM) ? o?.sys?.url || '' : wc.getURL() // the address of the page a system screen stands for
const pageOf = wc => tabOf(wc) || (peek?.view.webContents === wc ? peek : little?.view.webContents === wc ? little : null) // a tab, or the Peek / Little window (they have a space too)
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }
const zoneOf = t => t.fav ? 'fav' : t.folder ? 'f' + t.folder : t.pinned ? 'pinned' : 'list'
const snapshot = () => ({
  tabs: tabs.filter(t => !SPACES[t.space].private).map(({ id, title, url, home, icon, pinned, fav, folder, space, muted, last }) => ({ id, title, url, home, icon, pinned, fav, folder, space, muted, last })),
  folders: folders.filter(f => !SPACES[f.space]?.private), active: SPACES[byId(active)?.space]?.private ? null : active, space: SPACES[space].private ? 0 : space, sidebar, archive, settings,
})
const push = () => {
  if (!ui) return
  filterSync()
  const listed = id => { const t = byId(id); return !!t && (!SPACES[t.space].private || space === PRIVATE) } // what the UI is sent must exist in the tab list it receives
  const c = listed(active) ? cur() : null, nav = c?.view?.webContents?.navigationHistory
  const s = {
    active: listed(active) ? active : null, space, spaces: SPACES, copied, undoFolder: undoFolder?.f.name ?? null, update, updater, version: app.getVersion(), blocked, blockerState, adHost: privacy.host(c?.url || ''), blocksOn: privacy.activeBlocks(settings), blocksLocked: settings.blockedSites.filter(blockLocked), siteOff: Object.values(SITE_OFF).filter(f => settings[f].includes(privacy.host(c?.url || ''))).length, canBack: nav?.canGoBack() ?? false, canFwd: nav?.canGoForward() ?? false,
    askReady: !!assistantCfgRaw().key, git: gitPublic(), missions: missions?.summary() ?? [], missionOpen: missionShown(), filt: filterBadge(),
    sidebar, split: split?.every(listed) ? split : null, folders, archive: archive.slice(0, 200), downloads: downloads.filter(d => !d.private || space === PRIVATE).slice(0, 50), settings, engines: Object.fromEntries(Object.entries(bangs.ENGINES).map(([k, v]) => [k, v[0]])), permLabels: { camera: 'Camera', microphone: 'Microphone', geolocation: 'Location', notifications: 'Notifications', 'clipboard-read': 'Clipboard', midi: 'MIDI devices', midiSysex: 'MIDI devices (system exclusive)', fileSystem: 'Files', assistantScript: 'Assistant scripts' }, lists: Object.fromEntries(Object.entries(LISTS).map(([k, v]) => [k, v[0]])), keys: keys.resolve(settings.shortcuts),
    labels: Object.fromEntries(Object.entries(keys.ACTIONS).map(([a, [l]]) => [a, l])), canSavePw: safeStorage.isEncryptionAvailable(),
    media: listed(mediaTab) ? { id: mediaTab, playing: !!byId(mediaTab).playing } : null,
    pw: pwPending && { tab: pwPending.tab, origin: pwPending.origin, user: pwPending.user, update: pwPending.update },
    tabs: tabs.filter(t => !SPACES[t.space].private || space === PRIVATE).map(t => ({ id: t.id, title: t.title, url: t.url, icon: t.icon, loading: t.loading, muted: t.muted, asleep: t.asleep, error: t.error, pinned: t.pinned, fav: t.fav, folder: t.folder, space: t.space, zoom: t.view?.webContents?.isDestroyed() === false ? t.view.webContents.getZoomFactor() : 1 })),
  }
  for (const v of [ui, cmd, panel]) if (!v.webContents.isDestroyed()) v.webContents.send('state', s)
  restored && store.save('session', snapshot())
}
const pushSoon = () => { soon ??= setTimeout(() => { soon = null; push() }, 250) }

const onRight = () => settings.sidebarSide === 'right'
function content() {
  const { width, height } = win.getContentBounds(); if (HEADLESS) return { x: 0, y: 0, w: width, h: height, width, height } // no sidebar to make room for: the page is the whole window
  const side = sidebar ? SIDEBAR : GAP, y = onRight() && process.platform === 'darwin' ? TITLEBAR : GAP
  return { x: onRight() ? GAP : side, y, w: width - side - GAP - (missionShown() || filterShown() ? MISSION + GAP : 0), h: height - y - GAP, width, height } // the mission or filter panel takes its room from the page
}
function layout() {
  const c = content(), full = { x: 0, y: 0, width: c.width, height: c.height }
  ui.setBounds(floating ? { x: onRight() ? c.width - SIDEBAR : 0, y: 0, width: SIDEBAR, height: c.height } : full)
  for (const v of [cmd, panel, peekUi]) v.setBounds(full)
  edge.setBounds({ x: onRight() ? c.width - EDGE : 0, y: 0, width: EDGE, height: c.height })
  find.setBounds({ x: c.x + c.w - 392, y: c.y + 4, width: 380, height: 64 })
  const ids = split || [], half = Math.floor((c.w - GAP) / 2)
  tabs.forEach(t => {
    const i = ids.indexOf(t.id)
    t.view?.setBounds(t === fsTab ? full : i < 0 ? { x: c.x, y: c.y, width: c.w, height: c.h } : { x: c.x + i * (half + GAP), y: c.y, width: i ? c.w - half - GAP : half, height: c.h })
    if (t.view && isShown(t.id)) fitSoon(t)
  })
  if (hungTab && !tabs.includes(hungTab)) hungTab = null
  if (hungUi) { const on = !!hungTab && isShown(hungTab.id); on && hungUi.setBounds(hungTab.view.getBounds()); hungUi.setVisible(on) }
  for (const [v, on] of [[missionUi, missionShown()], [filterUi, filterShown()]]) if (v) { v.setVisible(on); on && v.setBounds({ x: c.x + c.w + GAP, y: c.y, width: MISSION, height: c.h }) }
  if (askUi) { const w = Math.min(560, c.w - 40); askUi.setBounds({ x: c.x + Math.round((c.w - w) / 2), y: Math.max(c.y, c.y + c.h - askH - 18), width: w, height: askH }) }
  if (peek) { const r = peekRect(); peek.view.setBounds({ x: r.x, y: r.y + PEEKBAR, width: r.w, height: r.h - PEEKBAR }) }
}
function stack() { // z-order: sidebar < pages < peek < floating sidebar < edge < find < panel < command bar
  const order = [!floating && ui, ...tabs.map(t => t.view), hungUi, missionUi, filterUi, peekUi, peek?.view, floating && ui, edge, find, askUi, panel, cmd]
  order.forEach(v => v && win.contentView.addChildView(v))
}
const refresh = () => { tabs.forEach(t => t.view?.setVisible(isShown(t.id))); layout(); push() }

function leaveFullscreen(tab) {
  if (fsTab !== tab) return
  fsTab = null; tab.view?.setBorderRadius(12); layout()
}
const lockScreen = wc => { // Heliarc's own screens (the ones with the bridge to the app) never open windows and never leave the app's files
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', (e, u) => { if (!u.startsWith(require('url').pathToFileURL(path.join(__dirname, 'ui')).href)) e.preventDefault() })
}
const pagePrefs = partition => ({ partition, sandbox: true, contextIsolation: true, preload: TABPRELOAD, ...(HEADLESS && { backgroundThrottling: false, additionalArguments: ['--heliarc-headless'] }) }) // headless: the window is never shown, the pages must still run and draw // the same for tabs, Peek and the Little window
// window.open(url, name, 'width=420,height=560'): a sign-in or payment window. It must stay linked to the page that opened it (it reports back with postMessage / window.opener),
// so it is a real window, not a tab. Only the tab in front can open one, and only a sized popup: plain links keep opening tabs (Shift+click = Peek)
const POPUP = /\b(width|height|popup)\b/i
let quitting = false // every page is destroyed when the app exits: no tab bookkeeping then
app.once('before-quit', () => { quitting = true }); process.once('exit', () => { quitting = true })
const NO_OPEN = /^(data|javascript|vbscript):/i // addresses a page may never open by window.open or a link: Chromium blocks data: pages opened by a page, and loadURL would skip that
const popupHandler = (tab, wc) => ({ url, disposition, features, frameName, postBody, referrer }) => { // wc: the page the handler belongs to (the tab's, or one of its popups)
  if (NO_OPEN.test(url)) return { action: 'deny' }
  if (disposition === 'new-window' && POPUP.test(features) && tab.id === active && !HEADLESS) return { action: 'allow', overrideBrowserWindowOptions: { title: 'Heliarc', icon: ICON, autoHideMenuBar: true } }
  if (disposition === 'new-window' && !features && !HEADLESS) { openPeek(url); return { action: 'deny' } }
  if (disposition === 'foreground-tab' && (!frameName || frameName === '_blank') && !postBody && /^https?:/i.test(url) && privacy.site(url) === privacy.site(wc.getURL())) { wc === tab.view?.webContents ? loadWeb(wc, tab, url, referrer) : wc.loadURL(url, { httpReferrer: referrer }); return { action: 'deny' } } // a link that stays on the same site (target=_blank) navigates this tab; Cmd+click still opens a new one
  const to = routeFor(url)
  if (to != null && to !== tab.space && !SPACES[tab.space].private) { newTab(url); return { action: 'deny' } } // sent to another space: it can't stay linked
  if (!/^(https?|about|blob|chrome-extension|file):/i.test(url)) { if (referrer.url && privacy.site(referrer.url) === privacy.site(wc.getURL())) wc.loadURL(url).catch(() => {}); return { action: 'deny' } } // an address another app handles (mailto:, zoommtg:…) asks "open in another app?" and gives no page: it must not leave an empty tab behind. Only the page's own request gets the question (an ad iframe's would be blamed on the site)
  // a tab made from the page's own request keeps window.opener, window.name and postMessage working (Teams safe links, payments, sign-ins)
  return { action: 'allow', createWindow: options => newTab('', tab.space, options).view.webContents }
}
// WebRTC doesn't reveal the local network address, except on the sites where the user turned that off (checked again at each navigation)
const webrtcPolicy = wc => settings.webrtcProtect && !settings.webrtcOff.includes(privacy.host(wc.getURL())) ? 'default_public_interface_only' : 'default'
const navTo = new WeakMap() // page -> the address its main frame is loading (wc.getURL() still shows the old page then)
const hardenWc = wc => { wc.setWebRTCIPHandlingPolicy(webrtcPolicy(wc)); wc.on('did-navigate', () => wc.setWebRTCIPHandlingPolicy(webrtcPolicy(wc))); for (const e of ['did-start-navigation', 'did-redirect-navigation']) wc.on(e, d => d.isMainFrame && navTo.set(wc, d.url)); for (const e of ['did-navigate', 'did-stop-loading']) wc.on(e, () => navTo.delete(wc)) } // a navigation that ends without a page (download, 204) is no longer the address being loaded
// the protections the user can turn off for one site: name -> the setting listing the sites where it is off
const SITE_OFF = { ads: 'adblockOff', cookies: 'cookiesOk', webrtc: 'webrtcOff' }
// which system screen a failed load gets: Chromium's net error codes
const sysKind = (code, url) => code === -20 && privacy.blockedBy(privacy.activeBlocks(settings), url) ? 'blocked' : !net.isOnline() || code === -106 ? 'offline' : code === -105 ? 'notfound' : code === -102 || code === -101 ? 'refused' : code === -7 || code === -118 ? 'timeout' : code <= -200 && code > -300 ? 'cert' : 'load'
function showSystem(tab, kind, { url, detail, msg }) {
  const wc = tab.view?.webContents; if (!wc || wc.isDestroyed()) return
  const tries = tab.sys?.url === url && tab.sys.kind === kind ? tab.sys.tries + 1 : 1
  let locked; if (kind === 'blocked') { detail = blockNote(url); locked = blockLocked(privacy.blockedBy(settings.blockedSites, url)) }
  tab.sys = { kind, url, tries, detail, locked, msg: msg || `${{ blocked: 'You blocked this site', offline: 'You’re offline', notfound: 'Address not found', refused: 'Connection refused', timeout: 'The site took too long to answer', cert: 'Connection not private', load: 'Failed to load' }[kind]} — ${url}` }
  tab.loading = false
  wc.loadURL(SYSTEM + '#' + encodeURIComponent(JSON.stringify({ kind, url, host: hostOf(url), detail, tries, locked })))
}
// a page that moves to a blocked address without loading a new one (a link inside a web app, like YouTube Shorts) gets the blocked screen too
const blockInPage = (o, u) => privacy.blockedBy(privacy.activeBlocks(settings), u) && showSystem(o, 'blocked', { url: u })
let hungTab = null, hungUi = null // the tab that stopped responding, and the card shown over it
const endHung = () => { hungTab = null; layout() }
// HTTPS only, for a tab, Peek or the Little window (o): http:// links are upgraded, and a site without HTTPS gets plain http for this host
const toHttps = (wc, o) => (e, u) => { const s = settings.httpsOnly && !o.httpOk?.has(hostOf(u)) && privacy.upgrade(u); if (s && (o.upN = (o.upN || 0) + 1) < 4) { e.preventDefault(); o.upgraded = s; wc.loadURL(s) } }
const noHttps = (wc, o, code, url) => { if (url !== o.upgraded || !privacy.NO_HTTPS.includes(code)) return false; (o.httpOk ??= new Set()).add(hostOf(url)); o.upgraded = null; wc.loadURL(url.replace(/^https:/, 'http:')); return true }
const loadWeb = (wc, o, u, httpReferrer) => { const up = settings.httpsOnly && !o.httpOk?.has(hostOf(u)) && privacy.upgrade(u); if (up) o.upgraded = up; o.upN = 0; wc.loadURL(up || u, { httpReferrer }) }
function watchSystem(wc, owner) { // Peek and the Little window get the same screens as a tab
  const up = toHttps(wc, owner); wc.on('will-navigate', up); wc.on('will-redirect', (e, u) => e.isMainFrame && up(e, u)); wc.on('did-finish-load', () => { owner.upN = 0 })
  wc.on('did-fail-load', (_, code, desc, url, isMain) => { if (isMain && noHttps(wc, owner, code, url)) return; if (isMain && code !== -3 && !url.startsWith(SYSTEM)) showSystem(owner, sysKind(code, url), { url, detail: `${desc} (${code})` }) })
  wc.on('render-process-gone', (_, d) => { if (d.reason !== 'clean-exit') showSystem(owner, 'crash', { url: wc.getURL(), detail: d.reason }) })
  wc.on('did-navigate', (_, u) => { if (!u.startsWith(SYSTEM)) owner.sys = null })
  wc.on('did-navigate-in-page', (_, u, isMain) => isMain && blockInPage(owner, u))
}
function makeView(tab, opened) { // opened: the window options Electron made for a tab the page asked for itself (window.open): that page then loads it, and keeps its link to it
  const view = new WebContentsView(opened ? { webContents: opened.webContents, webPreferences: opened.webPreferences } : { webPreferences: pagePrefs(SPACES[tab.space].partition) })
  const wc = view.webContents
  hardenWc(wc)
  view.setBorderRadius(12)
  tab.view = view; tab.asleep = false
  wc.setWindowOpenHandler(popupHandler(tab, wc))
  wc.once('destroyed', () => { if (!quitting && tab.view === view && byId(tab.id)) closeTab(tab.id) }) // the page closed itself (window.close): its tab goes with it, not left dead in the list
  const guard = w => { hardenWc(w.webContents); w.webContents.setWindowOpenHandler(popupHandler(tab, w.webContents)); w.webContents.on('did-create-window', guard) }
  wc.on('did-create-window', guard) // a popup gets the same protections, and its own popups too
  wc.on('page-title-updated', (_, t) => { tab.title = t; if (history[0]?.url === wc.getURL() && !SPACES[tab.space].private) { history[0].title = t; store.save('history', history) } push() })
  wc.on('page-favicon-updated', (_, icons) => { tab.icon = icons[0]; push() })
  wc.on('did-start-loading', () => { tab.loading = true; tab.error = null; tab.notice = null; push() })
  wc.on('did-stop-loading', () => { tab.loading = false; push() })
  wc.on('did-navigate', (_, u) => { if (hostOf(u) !== hostOf(tab.url)) tab.manual = false; tab.fitW = null; if (isShown(tab.id)) wc.setZoomFactor(tab.manual ? tab.zf : 1); if (u.startsWith(SYSTEM)) { tab.url = tab.sys?.url || ''; tab.error = tab.sys?.msg || null } else { tab.sys = null; tab.url = u.startsWith(UI) ? '' : u; visit(tab, u) } push() })
  wc.on('did-finish-load', () => { tab.upN = 0; setTimeout(() => fitSoon(tab), 500) })
  wc.on('did-navigate-in-page', (_, u, isMainFrame) => { if (isMainFrame && !blockInPage(tab, u)) { tab.url = u; push() } })
  const up = toHttps(wc, tab); wc.on('will-navigate', up); wc.on('will-redirect', (e, u) => e.isMainFrame && up(e, u))
  wc.on('did-fail-load', (_, code, desc, url, isMain) => {
    if (isMain && noHttps(wc, tab, code, url)) return
    if (isMain && code !== -3 && !url.startsWith(SYSTEM)) showSystem(tab, sysKind(code, url), { url, detail: `${desc} (${code})` })
  })
  wc.on('before-input-event', (e, i) => { if (!extCommand(e, i, tab)) shortcut(e, i) })
  wc.on('focus', () => { if (split?.includes(tab.id) && active !== tab.id) { active = tab.id; push() } })
  wc.on('media-started-playing', () => { tab.playing = true; mediaTab = tab.id; push() })
  wc.on('media-paused', () => { tab.playing = false; push() })
  wc.on('zoom-changed', (_, dir) => { if (tab.id === active) zoom(dir === 'in' ? 1 : -1) })
  wc.on('found-in-page', (_, r) => find.webContents.send('found', { active: r.activeMatchOrdinal, total: r.matches }))
  wc.on('context-menu', (_, p) => pageMenu(wc, p))
  wc.on('render-process-gone', (_, d) => { if (tab.reviving) { tab.reviving = false; return wc.reload() } /* the page we crashed ourselves to wake it up (hung card) */ if (hungTab === tab) endHung(); if (d.reason !== 'clean-exit') showSystem(tab, 'crash', { url: tab.url, detail: d.reason, msg: `The tab crashed (${d.reason})` }) })
  wc.on('unresponsive', () => { if (hungTab && hungTab !== tab && isShown(hungTab.id)) return; hungTab = tab; layout(); hungUi.webContents.send('hung', { host: hostOf(tab.url) || 'This page' }) })
  wc.on('responsive', () => { if (hungTab === tab) endHung() })
  wc.on('will-prevent-unload', e => { // the page asks "Leave site?" (unsaved changes)
    if (HEADLESS) return e.preventDefault() // the assistant asked to leave: it leaves
    const i = dialog.showMessageBoxSync(win, { type: 'question', message: 'Leave this page?', detail: 'Changes you made may not be saved.', buttons: ['Leave', 'Stay'], defaultId: 1, cancelId: 1 })
    if (i === 0) e.preventDefault()
  })
  let bt = null, btList = [], btT, btAsking = false // the event repeats as devices show up: the window opens once the list stops changing, shows the newest list, and is answered through the newest callback
  const btAsk = async () => {
    btAsking = true; const list = btList; const i = await choose(`${hostOf(tab.url)} wants to connect to a Bluetooth device`, list.map(x => x.deviceName || 'Unknown device'), { detail: 'Choose a device.' }); btAsking = false
    bt(i < 0 ? '' : list[i].deviceId)
  }
  wc.once('destroyed', () => clearTimeout(btT))
  wc.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) clearTimeout(btT) })
  wc.on('select-bluetooth-device', (e, list, cb) => { e.preventDefault(); bt = cb; btList = list; clearTimeout(btT); if (!btAsking && list.length) btT = setTimeout(btAsk, 1500) })
  wc.on('enter-html-full-screen', () => { fsTab = tab; view.setBorderRadius(0); layout() }) // the page fills the whole window, above the sidebar
  wc.on('leave-html-full-screen', () => leaveFullscreen(tab))
  wc.setAudioMuted(tab.muted)
  win.contentView.addChildView(view)
  crxOf(tab)?.addTab(wc, win)
  stack()
  if (opened) return layout()
  const first = settings.httpsOnly && privacy.upgrade(tab.url); if (first) tab.upgraded = first
  wc.loadURL(first || tab.url || NEWTAB + '#' + encodeURIComponent(keys.resolve(settings.shortcuts).editAddress))
  layout()
}
function extItems(wc, p) {
  const t = tabOf(wc), items = t ? crxOf(t)?.getContextMenuItems(wc, p) : []
  return items?.length ? [{ type: 'separator' }, ...items] : []
}
function pageMenu(wc, p) {
  Menu.buildFromTemplate([
    ...(p.misspelledWord ? [ // spell check: suggestions first, like every browser
      ...(p.dictionarySuggestions.length ? p.dictionarySuggestions.slice(0, 5).map(s => ({ label: s, click: () => wc.replaceMisspelling(s) })) : [{ label: 'No suggestions', enabled: false }]),
      { label: `Add “${p.misspelledWord}” to dictionary`, click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' }] : []),
    ...(p.linkURL ? [{ label: 'Open link in new tab', click: () => newTab(p.linkURL) }, { label: 'Open link in peek', click: () => openPeek(p.linkURL) }, { label: 'Copy link address', click: () => clipboard.writeText(p.linkURL) }, { type: 'separator' }] : []),
    ...(p.mediaType === 'image' ? [{ label: 'Save image', click: () => wc.downloadURL(p.srcURL) }, { type: 'separator' }] : []),
    ...(p.isEditable ? [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }] : p.selectionText ? [{ role: 'copy' }, { type: 'separator' }] : []),
    { label: 'Back', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
    { label: 'Forward', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
    { label: 'Reload', click: () => wc.reload() },
    { type: 'separator' }, { label: 'Print…', click: () => wc.print({ printBackground: true }) }, { label: 'Inspect', click: () => wc.inspectElement(p.x, p.y) },
    ...extItems(wc, p), // e.g. Bitwarden's "Auto-fill" entries
  ]).popup()
}

// ---- shortcuts ----
const RUN = {
  copyLink: () => { const u = cur()?.url; if (!u) return; clipboard.writeText(u); copied = true; push(); setTimeout(() => { copied = false; push() }, 1500) },
  newPrivateTab: () => { const had = tabs.some(t => t.space === PRIVATE); switchSpace(PRIVATE); had && newTab(null, PRIVATE) }, newTab: () => openCmd('new'), editAddress: () => openCmd('edit'), closeTab: () => peek ? closePeek() : active && userClose(active), reload: () => cur()?.view?.webContents.reload(),
  find: () => openFind(), zoomIn: () => zoom(1), zoomOut: () => zoom(-1), zoomReset: () => zoom(0), toggleSidebar: () => toggleSidebar(), splitView: () => toggleSplit(),
  library: () => openPanel('downloads'), history: () => openPanel('history'), settings: () => openPanel('settings'),
  print: () => cur()?.view?.webContents.print({ printBackground: true }), devtools: () => toggleDevtools(), reopenTab: () => reopenTab(),
}
function extCommand(e, i, tab) { // chrome.commands: run an extension's keyboard command (e.g. Bitwarden's auto-fill) when its suggested key is pressed in a page
  const c = i.type === 'keyDown' && !recording && keys.combo(i); if (!c) return false
  const want = c.split('+').sort().join('+'), x = crxOf(tab), plat = process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux'
  for (const ex of session.fromPartition(SPACES[tab.space].partition).extensions.getAllExtensions()) for (const [name, d] of Object.entries(ex.manifest.commands || {})) {
    const k = d.suggested_key?.[plat] ?? d.suggested_key?.default; if (!k || name.startsWith('_')) continue
    const have = k.split('+').map(p => ({ Ctrl: 'Mod', Command: 'Mod', MacCtrl: 'Ctrl' }[p] ?? (p.length === 1 ? p.toUpperCase() : p))).sort().join('+')
    if (have === want) { e.preventDefault(); x.ctx.router.sendEvent(ex.id, 'commands.onCommand', name, x.ctx.store.tabDetailsCache.get(tab.view.webContents.id)); return true }
  }
  return false
}
function shortcut(e, i) {
  if (i.type !== 'keyDown' || recording || !restored) return
  const c = keys.combo(i), a = c && keys.actionFor(keys.resolve(settings.shortcuts), c)
  if (a) { e.preventDefault(); RUN[a]() }
}
function toggleDevtools() { const wc = cur()?.view?.webContents; if (wc) wc.isDevToolsOpened() ? wc.closeDevTools() : wc.openDevTools({ mode: 'detach' }) }
function zoom(dir) { // step through Chromium's zoom levels; 0 resets (and lets the page fit the window again)
  const t = cur(), wc = t?.view?.webContents; if (!wc) return
  const z = wc.getZoomFactor(), i = ZOOMS.reduce((b, v, k) => Math.abs(v - z) < Math.abs(ZOOMS[b] - z) ? k : b, 0)
  t.manual = !!dir; t.zf = dir ? ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + dir))] : 1; wc.setZoomFactor(t.zf); push()
  if (!dir) fit(t)
}
async function fit(t) { // a page wider than the window (min-width layouts) is shrunk to fit instead of scrolling sideways; never below 60%, never over a manual zoom
  const wc = t.view?.webContents; if (!wc || wc.isDestroyed() || !isShown(t.id)) return
  if (t.manual) return void wc.setZoomFactor(t.zf) // Chromium shares the zoom between the tabs of one site: another tab may have changed it
  const w = t.view.getBounds().width; if (!w) return
  const sw = await wc.executeJavaScript('document.documentElement.scrollWidth').catch(() => 0)
  if (t.manual || wc.isDestroyed()) return
  if (sw > (w / wc.getZoomFactor()) * 1.02) t.fitW = sw
  const z = t.fitW ? Math.max(.6, Math.min(1, Math.floor(w / t.fitW * 100) / 100)) : 1
  if (z !== wc.getZoomFactor()) { wc.setZoomFactor(z); push() }
}
const fitSoon = t => { clearTimeout(t.fitTimer); t.fitTimer = setTimeout(() => fit(t), 300) }

// ---- overlays: command bar, panels, find ----
function openCmd(mode) {
  cmdOpen = true
  win.contentView.addChildView(cmd); cmd.setVisible(true); cmd.webContents.focus()
  cmd.webContents.send('open', { mode, value: mode === 'edit' ? cur()?.url || '' : '', left: content().x, right: content().width - content().x - content().w }) // center on the page area, not on the whole window
}
function closeCmd() { cmdOpen = false; cmd.setVisible(false); (peek?.view || cur()?.view)?.webContents.focus() }
function openPanel(section) {
  panelOpen = true; closeCmd()
  win.contentView.addChildView(panel); win.contentView.addChildView(cmd); panel.setVisible(true); panel.webContents.focus()
  panel.webContents.send('panel', { section }); push()
}
function closePanel() { panelOpen = false; recording = false; panel.setVisible(false); (peek?.view || cur()?.view)?.webContents.focus() }
function openFind() {
  if (!cur()?.view) return
  findOpen = true; find.setVisible(true); stack(); find.webContents.focus(); find.webContents.send('find:open', findText)
}
function closeFind() {
  if (!findOpen) return
  findOpen = false; find.setVisible(false); const wc = cur()?.view?.webContents
  wc?.stopFindInPage('clearSelection'); wc?.focus()
}

// ---- tabs ----
function visit(tab, u) { // history
  if (!/^https?:/.test(u) || SPACES[tab.space].private) return
  if (history[0]?.url === u) history[0].at = Date.now()
  else history.unshift({ url: u, title: tab.title, at: Date.now() })
  history.length = Math.min(history.length, 3000); store.save('history', history)
}
function routeFor(url) { // auto-routing: links to a routed site open in that site's space
  const h = hostOf(url); if (!h) return null
  return settings.routes.find(r => h === r.host || h.endsWith('.' + r.host))?.space ?? null
}
function newTab(input, sp, opened) {
  const url = input ? resolve(input) : ''
  const tab = { id: nextId++, title: 'New tab', url, icon: null, loading: false, muted: false, asleep: false, error: null, pinned: false, fav: false, folder: null, space: sp ?? (SPACES[space].private ? null : routeFor(url)) ?? space, last: Date.now() }
  tabs.push(tab); makeView(tab, opened); activate(tab.id)
  return tab
}
function activate(id) {
  const t = byId(id); if (!t) return
  const prev = cur()
  if (prev && prev.id !== id) { closeFind(); prev.last = Date.now(); if (!split?.includes(id)) autoPip(prev) }
  if (split && !split.includes(id)) split = null
  split?.forEach(x => { const s = byId(x); if (s.asleep) makeView(s) })
  if (t.asleep) makeView(t)
  active = id; if (!t.fav) space = t.space
  if (t.view) crxOf(t)?.selectTab(t.view.webContents)
  t.last = Date.now(); exitPip(t)
  refresh()
}
function removeTab(t) {
  tabs.splice(tabs.indexOf(t), 1)
  if (fsTab === t) { fsTab = null; if (!fsWinWas) win.setFullScreen(false) } // the page can't say it left fullscreen once it is gone
  if (t.view) { win.contentView.removeChildView(t.view); try { t.view.webContents.close() } catch {} /* already gone when the page closed itself */ }
  if (split?.includes(t.id)) split = null
  if (mediaTab === t.id) mediaTab = null
  if (pwPending?.tab === t.id) pwPending = null
}
function userClose(id) { // the page may refuse to close ("Leave site?"), so it is asked first; tabs without a live page close at once
  const wc = byId(id)?.view?.webContents
  if (!wc || wc.isDestroyed() || !/^https?:/.test(wc.getURL())) return closeTab(id)
  wc.close({ waitForBeforeUnload: true }) // the tab goes when the page is really gone (see makeView), not if the page stays
}
function closeTab(id) {
  const t = byId(id); if (!t) return
  if ((t.folder || t.pinned) && !SPACES[t.space].private) { if (split?.includes(id)) split = null; sleep(id, true); rehome(t) } else { removeTab(t); if (t.url && !SPACES[t.space].private) closed = [{ url: t.url, space: t.space, title: t.title, icon: t.icon, at: Date.now() }, ...closed].slice(0, 25) } // a tab in a folder is a saved link, as in Arc: closing it frees the page, the link stays in its folder
  if (active === id) closeFind() // the next tab is not 'leaving' this one (activate() looks at the tab in front, now gone)
  if (SPACES[t.space].private && !tabs.some(x => x.space === t.space)) { if (peek?.space === t.space) closePeek(); downloads.forEach(d => d.private && dls.get(d.id)?.cancel()); downloads = downloads.filter(d => !d.private); folders = folders.filter(f => f.space !== t.space); wipe(session.fromPartition(SPACES[t.space].partition)); space === t.space ? switchSpace(0) : refresh(); return }
  if (active !== id) { refresh(); return }
  const sp = t.fav ? space : t.space, same = tabs.filter(x => x.space === sp && !x.fav && x !== t)
  if (same.length) activate((same.find(x => x.id > id) || same.at(-1)).id)
  else newTab(null, sp)
}
const wipe = ses => Promise.all([ses.clearStorageData(), ses.clearCache(), ses.clearHostResolverCache()]).catch(() => {})
function switchSpace(i) {
  space = i
  const mine = tabs.filter(t => t.space === i && !t.fav)
  mine.length ? activate((mine.find(t => !t.asleep) || mine[0]).id) : newTab(null, i)
}
function sleep(id, evenShown) { // hibernate: free the page, keep the tab in the list
  const t = byId(id); if (!t?.view || (isShown(id) && !evenShown)) return
  if (hungTab === t) endHung()
  if (fsTab === t) { fsTab = null; if (!fsWinWas) win.setFullScreen(false) }
  const v = t.view; t.view = null; win.contentView.removeChildView(v); try { v.webContents.close() } catch {} /* already gone when the page closed itself */ t.asleep = true; t.loading = false; t.playing = false
  if (mediaTab === id) mediaTab = null
  push()
}
function go(input) {
  const t = cur(); if (!t) return
  const url = resolve(input), r = routeFor(url)
  if (SPACES[r] && r !== t.space && !SPACES[t.space].private && !t.fav && !t.pinned) { // a routed site opens in its own space (favorites and pinned tabs keep their page and navigate in place)
    if (t.url) return newTab(input)
    retarget(t, r); activate(t.id) // a blank tab is not left behind as an empty tab: it moves to that space
  }
  t.error = null; t.url = url
  const up = settings.httpsOnly && privacy.upgrade(t.url); if (up) t.upgraded = up; t.upN = 0
  t.view ? t.view.webContents.loadURL(up || t.url) : makeView(t)
  push()
}
function retarget(t, sp) { // move a tab to another space: pages must be rebuilt in that space's profile
  if (t.space === sp) return
  t.space = sp; t.folder = null // a folder belongs to one space
  if (hungTab === t) endHung()
  if (t.view) { win.contentView.removeChildView(t.view); t.view.webContents.close(); makeView(t); t.view.setVisible(isShown(t.id)) }
}
function place(id, zone, fid, idx = 1e9) { // drag & drop: put a tab in a zone (fav | pinned | folder | list) at an index
  const t = byId(id); if (!t) return
  tabs.splice(tabs.indexOf(t), 1)
  if (zone !== 'pinned' && zone !== 'folder') delete t.home; else if (!t.pinned && !t.folder) t.home = t.url // a pinned tab, or a link in a folder, remembers the exact page it was saved on
  t.fav = zone === 'fav'; t.pinned = zone === 'pinned'; t.folder = zone === 'folder' ? fid : null
  if (zone === 'folder') { const f = folders.find(x => x.id === fid); if (f) f.open = true; else t.folder = null }
  const mates = tabs.filter(x => zoneOf(x) === zoneOf(t) && (t.fav || x.space === t.space)), ref = mates[idx]
  tabs.splice(ref ? tabs.indexOf(ref) : mates.length ? tabs.indexOf(mates.at(-1)) + 1 : tabs.length, 0, t)
  push()
}
function toFavOrBack(t, zone, fid, idx) { // leaving favorites (shared by every space) adopts the space being viewed
  if (zone === 'fav' ? SPACES[t.space].private : t.fav && SPACES[space].private) return push() // refused (the sidebar redraws): a Private tab must not leak into the other spaces, and a shared favorite must not lose its session by moving into the Private one
  if (t.fav && zone !== 'fav') retarget(t, space)
  place(t.id, zone, fid, idx)
}
function newFolder() { const f = { id: nextId++, name: 'New folder', open: true, space }; folders.push(f); push(); return f.id }
function delFolder(fid) {
  const f = folders.find(x => x.id === fid); if (!f) return
  const kept = tabs.filter(t => t.folder === fid).map(t => ({ t, pinned: t.pinned, home: t.home }))
  kept.forEach(({ t }) => { t.folder = null; t.pinned = true; t.home ??= t.url })
  undoFolder = { f, at: folders.indexOf(f), kept }; folders = folders.filter(x => x !== f); push()
  setTimeout(() => { if (undoFolder?.f === f) { undoFolder = null; push() } }, 8000)
}
function restoreFolder() { // the "Undo" of a folder deleted a moment ago: it comes back where it was, with the tabs still open
  if (!undoFolder) return
  const { f, at, kept } = undoFolder; undoFolder = null
  folders.splice(at, 0, f)
  kept.forEach(({ t, pinned, home }) => { if (byId(t.id) && t.space === f.space && t.pinned && !t.folder) { t.folder = f.id; t.pinned = pinned; t.home = home } })
  push()
}
const splitWith = (a, b) => { split = [a, b]; active = b; refresh() }
function toggleSplit() {
  if (split) { split = null; refresh(); return }
  const a = active; if (!a) return
  splitWith(a, newTab().id)
}
function openSplit(id) {
  if (!byId(id) || id === active) return
  split = [active, id]; activate(id)
}

// ---- auto-archive of unused tabs ----
function archiveTab(t) {
  if (t.url) { archive.unshift({ title: t.title, url: t.url, icon: t.icon, at: Date.now(), space: t.space }); archive.length = Math.min(archive.length, 500) }
  removeTab(t)
}
const REHOME = 10 * 60e3 // a pinned tab left alone this long goes back to the page it was pinned on
function rehome(t) { if (!t.home || t.url === t.home) return; t.error = null; t.url = t.home; t.view?.webContents.loadURL(t.home) }
function sweep(now = Date.now()) {
  const h = settings.archiveHours
  for (const t of [...tabs]) {
    if (isShown(t.id) || t.playing) continue
    if ((t.pinned || t.folder) && t.homed !== t.last && now - t.last > REHOME) { t.homed = t.last; rehome(t) } // once per time away (a page that redirects is not reloaded over and over)
    else if (h && !SPACES[t.space].private && !t.fav && !t.pinned && !t.folder && now - t.last > h * 3600e3) archiveTab(t)
  }
  push()
}

// ---- picture-in-picture ----
function autoPip(t) {
  if (!settings.autoPip || !t?.view) return
  t.view.webContents.executeJavaScript(PIP_ON, true).then(ok => { t.pip = ok; if (ok && isShown(t.id)) exitPip(t) }).catch(() => {})
}
function exitPip(t) { if (t?.pip && t.view) { t.pip = false; t.view.webContents.executeJavaScript(PIP_OFF, true).catch(() => {}) } }

// ---- sidebar ----
function toggleSidebar() { sidebar = !sidebar; floating = false; edge.setVisible(!sidebar); layout(); stack(); push() }
function reveal(on) { // hovering the left edge slides the collapsed sidebar over the page
  if (sidebar || floating === on) return
  floating = on; edge.setVisible(!on); layout(); stack()
}

// ---- peek ----
function peekRect() {
  const c = content(), w = Math.min(1100, Math.round(c.w * .8)), h = Math.round(c.h * .9)
  return { x: c.x + Math.round((c.w - w) / 2), y: c.y + Math.round((c.h - h) / 2), w, h }
}
function peekSend() {
  if (!peek) return
  const wc = peek.view.webContents
  peekUi.webContents.send('peek', { title: wc.getTitle(), url: realUrl(wc, peek), loading: wc.isLoading(), rect: peekRect(), bar: PEEKBAR, color: peek.color })
}
function peekSample() { // the top bar takes the colour the page has at its top edge, so the two read as one piece
  clearTimeout(peek?.timer); if (!peek) return
  const p = peek; p.timer = setTimeout(async () => {
    let color // no colour when the capture fails or the top edge is transparent: the bar goes back to the default
    try { const [b, g, r, a] = (await p.view.webContents.capturePage({ x: 24, y: 1, width: 1, height: 1 })).toBitmap(); if (a) color = `rgb(${r},${g},${b})` } catch {}
    if (peek === p) { p.color = color; peekSend() }
  }, 350)
}
function openPeek(url) {
  closePeek()
  const sp = cur()?.space ?? space, view = new WebContentsView({ webPreferences: pagePrefs(SPACES[sp].partition) })
  const wc = view.webContents
  hardenWc(wc); view.setBorderRadius(12)
  peek = { view, wc, space: sp }; watchSystem(wc, peek)
  wc.once('destroyed', () => { if (!quitting && peek?.view === view) closePeek() }) // the page closed itself (window.close): Peek goes with it, not left empty
  wc.setWindowOpenHandler(({ url }) => { if (!NO_OPEN.test(url)) loadWeb(wc, peek, url); return { action: 'deny' } })
  for (const e of ['page-title-updated', 'did-start-loading', 'did-stop-loading', 'did-navigate']) wc.on(e, peekSend)
  for (const e of ['did-stop-loading', 'did-navigate-in-page', 'dom-ready']) wc.on(e, peekSample)
  wc.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'Escape') { e.preventDefault(); closePeek() } else shortcut(e, i) })
  wc.on('context-menu', (_, p) => pageMenu(wc, p))
  peekUi.setVisible(true); win.contentView.addChildView(view); stack(); layout()
  loadWeb(wc, peek, resolve(url)); wc.focus(); peekSend()
}
function closePeek() {
  if (!peek) return
  win.contentView.removeChildView(peek.view); if (!peek.wc.isDestroyed()) peek.wc.close(); peek = null
  peekUi.setVisible(false); peekUi.webContents.send('peek', null); cur()?.view?.webContents.focus()
}

// ---- little window: links from other apps ----
function openExternal(url) { // "Little" window: a roomy, borderless-looking page over a space-colored frame, like Little Arc
  if (!settings.littleExternal) { newTab(url, routeFor(resolve(url)) ?? (SPACES[space].private ? 0 : space)); win.show(); win.focus(); return }
  const sp = routeFor(resolve(url)) ?? 0
  if (little?.space === sp) { loadWeb(little.view.webContents, little, url); little.win.focus(); return }
  little?.win.close() // a link for another space needs a window in that space's profile
  const area = screen.getDisplayMatching(win.getBounds()).workArea, width = Math.min(1100, Math.max(760, Math.round(area.width * .55))), height = Math.min(900, Math.max(560, Math.round(area.height * .78)))
  const lw = new BaseWindow({ width, height, x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), minWidth: 480, minHeight: 360, title: 'Heliarc', icon: ICON, backgroundColor: '#2a2a33',
    ...(process.platform === 'darwin' && { titleBarStyle: 'hidden', trafficLightPosition: { x: 16, y: 16 } }) })
  const bar = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } }); lockScreen(bar.webContents)
  const view = new WebContentsView({ webPreferences: pagePrefs(SPACES[sp].partition) })
  const wc = view.webContents
  hardenWc(wc); view.setBorderRadius(12)
  little = { win: lw, view, bar, space: sp }; watchSystem(wc, little)
  wc.once('destroyed', () => { if (!lw.isDestroyed()) lw.close() }) // the page closed itself (window.close): the window goes with it
  const LITTLE = { closeTab: () => lw.close(), reload: () => wc.reload(), zoomIn: () => wc.setZoomLevel(wc.getZoomLevel() + .5), zoomOut: () => wc.setZoomLevel(wc.getZoomLevel() - .5), zoomReset: () => wc.setZoomLevel(0), copyLink: () => clipboard.writeText(wc.getURL()), devtools: () => wc.isDevToolsOpened() ? wc.closeDevTools() : wc.openDevTools({ mode: 'detach' }), print: () => wc.print() }
  wc.on('before-input-event', (e, i) => { // the shortcuts that act on the page itself
    if (i.type !== 'keyDown' || recording) return
    const c = keys.combo(i), a = c && keys.actionFor(keys.resolve(settings.shortcuts), c)
    if (LITTLE[a]) { e.preventDefault(); LITTLE[a]() }
  })
  lw.contentView.addChildView(bar); lw.contentView.addChildView(view) // the frame sits behind the page
  const fit = () => { const { width, height } = lw.getContentBounds(); bar.setBounds({ x: 0, y: 0, width, height }); view.setBounds({ x: GAP, y: LITTLEBAR, width: width - GAP * 2, height: height - LITTLEBAR - GAP }) }
  const send = () => !bar.webContents.isDestroyed() && bar.webContents.send('little', { title: wc.getTitle(), url: realUrl(wc, little), loading: wc.isLoading(), c1: SPACES[sp].c1, c2: SPACES[sp].c2 })
  fit(); lw.on('resize', fit)
  wc.setWindowOpenHandler(({ url }) => { if (!NO_OPEN.test(url)) loadWeb(wc, little, url); return { action: 'deny' } })
  for (const e of ['page-title-updated', 'did-start-loading', 'did-stop-loading', 'did-navigate']) wc.on(e, send)
  wc.on('context-menu', (_, p) => pageMenu(wc, p))
  bar.webContents.loadFile('ui/little.html'); bar.webContents.on('did-finish-load', send)
  loadWeb(wc, little, resolve(url))
  lw.on('closed', () => { if (little?.win === lw) little = null; for (const w of [wc, bar.webContents]) if (!w.isDestroyed()) w.close() })
}
const moveLittle = () => { if (!little) return; const u = realUrl(little.view.webContents, little), sp = little.space; little.win.close(); newTab(u, sp); win.show(); win.focus() }

// ---- downloads ----
const saveDownloads = () => store.save('downloads', downloads.filter(d => !d.private).slice(0, 200)) // the Private space keeps nothing on disk
const dlPaths = new Set() // the files being downloaded: a name is taken from the moment its download starts, before the file exists
function onDownload(_, item, priv) {
  const dir = app.getPath('downloads'), name = path.basename(item.getFilename()) || 'download', ext = path.extname(name), base = path.basename(name, ext)
  let p = path.join(dir, name), n = 1
  while (fs.existsSync(p) || dlPaths.has(p)) p = path.join(dir, `${base} (${n++})${ext}`)
  dlPaths.add(p); item.setSavePath(p)
  const d = { id: nextId++, name: path.basename(p), path: p, url: item.getURL(), mime: item.getMimeType(), state: 'progressing', received: 0, total: item.getTotalBytes(), at: Date.now(), private: priv }
  downloads.unshift(d); dls.set(d.id, item)
  item.on('updated', (_, st) => { d.received = item.getReceivedBytes(); d.total = item.getTotalBytes(); d.state = item.isPaused() ? 'paused' : st === 'interrupted' ? 'interrupted' : 'progressing'; pushSoon() })
  item.once('done', (_, st) => {
    dls.delete(d.id); dlPaths.delete(p)
    if (!downloads.includes(d)) { if (d.private && st !== 'completed') fs.rm(p, { force: true }, () => {}); return } // already removed from the list (the last Private tab closed): nothing to update, and a cancelled Private download leaves no partial file
    d.state = st; d.received = item.getReceivedBytes(); d.at = Date.now()
    saveDownloads(); push(); setTimeout(push, st === 'completed' ? 8000 : 60500) // the sidebar card for a failed download stays a minute
  })
  push()
}

// ---- passwords (encrypted with the OS keychain via safeStorage) ----
const decrypt = v => { try { return safeStorage.decryptString(Buffer.from(v, 'base64')) } catch { return '' } }
function senderOrigin(e) { // only real web origins: file:, data: and about:blank pages have the opaque origin "null" and must never share logins
  try { const u = new URL(e.senderFrame.url); return /^https?:$/.test(u.protocol) ? u.origin : null } catch { return null }
}
// ---- import from other browsers ----
function addHistory(list) {
  const seen = new Set(history.map(h => h.url)), fresh = list.filter(h => !seen.has(h.url))
  history = [...history, ...fresh].sort((a, b) => b.at - a.at).slice(0, 3000); store.save('history', history)
  return { text: `Imported ${fresh.length} history entries.` }
}
function addBookmarks(list, from) { // one folder per bookmark folder; the tabs stay asleep until opened
  const groups = Map.groupBy(list.slice(0, 1000), b => b.folder), sp = SPACES[space].private ? 0 : space
  for (const [name, items] of groups) {
    const f = { id: nextId++, name: name ? `${from} · ${name}` : `Imported from ${from}`, open: false, space: sp }; folders.push(f)
    for (const b of items) tabs.push({ id: nextId++, title: b.title || b.url, url: b.url, home: b.url, icon: null, muted: false, pinned: false, fav: false, folder: f.id, space: sp, last: Date.now(), view: null, loading: false, asleep: true, error: null })
  }
  push(); return { text: `Imported ${Math.min(list.length, 1000)} bookmarks into ${groups.size} folder(s) of the sidebar.` }
}
function addPasswords(list) {
  if (!safeStorage.isEncryptionAvailable()) return { error: 'This system can’t encrypt passwords, so Heliarc can’t store them.' }
  const index = vaultIndex(), n = list.filter(p => savePw(p, index)).length; push(); return { text: `Imported ${n} new or updated passwords.` }
}
const importError = e => ({ error: /EPERM|EACCES|operation not permitted/i.test(e.message) ? 'macOS blocked access. Give Heliarc Full Disk Access (System Settings → Privacy & Security), or use the file buttons.' : e.message })
const attempt = f => { try { return f() } catch (e) { return importError(e) } }
const vaultKey = p => JSON.stringify([p.origin, p.user])
const vaultIndex = () => new Map(vault.toReversed().map(v => [vaultKey(v), v])) // vaultKey -> entry; reversed so the first of any duplicates wins
function savePw(p, index = vaultIndex()) { // -> true when something was added or changed; an import passes one `index` for all its rows
  const o = index.get(vaultKey(p))
  if (o && decrypt(o.pass) === p.pass) return false
  const enc = safeStorage.encryptString(p.pass).toString('base64')
  if (o) o.pass = enc
  else { const v = { id: nextId++, origin: p.origin, user: p.user, pass: enc }; vault.push(v); index.set(vaultKey(p), v) }
  store.save('vault', vault); return true // throttled: a big import is written once, not once per row
}

// ---- spaces / privacy ----
const spaceSessions = () => SPACES.map(s => session.fromPartition(s.partition)) // one per space: spaces sharing a profile give the same session
const extSessions = () => [...new Set(SPACES.filter(s => !s.private).map(s => session.fromPartition(s.partition)))] // once per profile, so a shared one runs one Bitwarden. Not in the private space, like in Chrome's incognito
const spaceOf = ses => session.fromPartition(SPACES[space].partition) === ses ? space : SPACES.findIndex(sp => session.fromPartition(sp.partition) === ses) // the space in front when it uses that profile

// the toolbar only learns about extensions when asked
const refreshExts = () => ui?.webContents.executeJavaScript("document.querySelector('#exts')?.fetchState?.()").catch(() => {})
// chrome.runtime.onInstalled / onStartup, which Electron never sends: an extension's worker asks when it starts (see swpreload.js).
// The first start of this run hears onStartup; after an install it hears onInstalled instead, in the space it came from only (one welcome page, not one per space); an update, everywhere
const extHeard = new WeakMap() // session -> Map(extension id -> what its next start hears, null once told)
const heard = ses => extHeard.get(ses) || extHeard.set(ses, new Map()).get(ses)
const expectInstall = (id, previousVersion) => extSessions().forEach(s => heard(s).set(id, previousVersion ? [['onInstalled', { reason: 'update', previousVersion }]] : s === session.fromPartition(SPACES[SPACES[space].private ? 0 : space].partition) ? [['onInstalled', { reason: 'install' }]] : null))
function hearRuntime(ses, w) {
  const id = w.scope.match(/^chrome-extension:\/\/([a-p]{32})\//)?.[1]; if (!id) return
  w.ipc.handle('ext:runtime', () => { const h = heard(ses), evs = h.has(id) ? h.get(id) || [] : [['onStartup']]; h.set(id, null); return evs })
}
async function installExtension(input) {
  const id = ext.parseId(String(input)); if (id) expectInstall(id, extSessions()[0].extensions.getExtension(id)?.version)
  try { const r = { ok: true, ...await ext.installFromStore(String(input), extSessions()) }; push(); refreshExts(); return r } catch (e) { return { error: e.message } }
}

// ---- Chrome extension APIs (tabs, webNavigation, popups…) for every space's session ----
const crx = new Map()
const crxOf = tab => crx.get(session.fromPartition(SPACES[tab.space].partition))
const EXT_PRIVACY = ['passwordSavingEnabled', 'autofillAddressEnabled', 'autofillCreditCardEnabled'] // the chrome.privacy settings an extension may switch off (Heliarc has no card filling: that one is only remembered)
const ELECTRON_UA = app.userAgentFallback, CHROME_UA = ELECTRON_UA.replace(/ (Electron|Heliarc)\/\S+/gi, '').replace(/Chrome\/(\d+)[\d.]+/, 'Chrome/$1.0.0.0') // Chrome only gives its major version: a full one next to the "Google Chrome" brand gives a fake away (Canal+ sign-in: 403)
// on: sites see a plain Chrome, not an Electron app. The app-wide one counts too: a frame from another site (Cloudflare's check) reads it, and a mismatch fails the check
let langs = '' // the page's own navigator.languages (its workers keep them whatever is done): Accept-Language says the same, as in Chrome
const applyUserAgent = ses => { app.userAgentFallback = settings.fingerprint ? CHROME_UA : ELECTRON_UA; ses.setUserAgent(app.userAgentFallback, langs || undefined) }
// Every page is told who it is at the source, so the page, its frames, its workers and its requests all describe the same browser: anti-bot checks compare them (Canal+ sign-in: 403).
// uaMeta: Chrome's own description of itself (brands, OS version...), read once from Chromium, plus the "Google Chrome" brand Electron lacks (Google sign-in wants it)
let uaMeta = null
const readUaMeta = wc => wc.executeJavaScript(`navigator.userAgentData.getHighEntropyValues(['architecture', 'bitness', 'model', 'platformVersion', 'fullVersionList', 'wow64']).then(h => ({ ...h, langs: navigator.languages.join() }))`)
  .then(({ langs: l, ...h }) => { const g = l => [...l, { brand: 'Google Chrome', version: l.find(b => b.brand === 'Chromium').version }]; uaMeta = { ...h, brands: g(h.brands), fullVersionList: g(h.fullVersionList) }; langs = l; spaceSessions().forEach(applyUserAgent) }).catch(() => {})
const CHROME_OBJ = `(() => { // Electron leaves window.chrome empty, Chrome doesn't (in frames too)
  const t = performance.timeOrigin / 1000, c = window.chrome ||= {}
  c.app ||= { isInstalled: false, InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' }, RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' }, getDetails: () => null, getIsInstalled: () => false }
  c.csi ||= () => ({ startE: Math.round(t * 1000), onloadT: Date.now(), pageT: performance.now(), tran: 15 })
  c.loadTimes ||= () => ({ requestTime: t, startLoadTime: t, commitLoadTime: t, finishDocumentLoadTime: t, finishLoadTime: t, firstPaintTime: t, firstPaintAfterLoadTime: 0, navigationType: 'Other', wasFetchedViaSpdy: true, wasNpnNegotiated: true, npnNegotiatedProtocol: 'h2', wasAlternateProtocolAvailable: false, connectionInfo: 'h2' })
})()`
function chromeIdentity(wc) {
  if (!uaMeta || wc.isDestroyed() || ['backgroundPage', 'remote'].includes(wc.getType())) return // !uaMeta: Heliarc's own screens, made before it is read
  wc.heliarcIdentity = { userAgent: app.userAgentFallback, ...(settings.fingerprint && { userAgentMetadata: uaMeta }) } // lib/devtools.js puts it back after its device mode
  const d = wc.debugger, setUp = async session => { // the page, then each frame from another site (Cloudflare's check runs in one) and each worker, before they run anything. Page.enable: without it the script is lost once the tab moves to another site (Google sign-in from Railway: "browser not secure")
    try { await Promise.all([d.sendCommand('Emulation.setUserAgentOverride', wc.heliarcIdentity, session), d.sendCommand('Page.enable', {}, session), d.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: CHROME_OBJ, runImmediately: true }, session), d.sendCommand('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, session)].map(p => p.catch(() => {}))) }
    finally { if (session) d.sendCommand('Runtime.runIfWaitingForDebugger', {}, session).catch(() => {}) } // never leave a frame paused
  }
  try {
    if (d.isAttached()) return void d.sendCommand('Emulation.setUserAgentOverride', wc.heliarcIdentity).catch(() => {})
    d.attach('1.3'); d.on('message', (_, m, p) => { if (m === 'Target.attachedToTarget') setUp(p.sessionId) }); setUp()
  } catch {}
}
app.on('web-contents-created', (_, wc) => chromeIdentity(wc))
function setupSession(ses) {
  if (configured.has(ses)) return; configured.add(ses)
  const priv = ses === session.fromPartition(SPACES[PRIVATE].partition)
  privacy.filterRequests(ses, () => settings, () => blocker) // Global Privacy Control, Do Not Track, third-party cookies, ad blocker
  applyUserAgent(ses)
  ses.registerPreloadScript({ type: 'service-worker', filePath: path.join(__dirname, 'swpreload.js') })
  ses.serviceWorkers.on('running-status-changed', ({ runningStatus, versionId }) => { const w = runningStatus === 'starting' && ses.serviceWorkers.getWorkerFromVersionID(versionId); if (w) { w.ipc.removeHandler('ext:runtime'); hearRuntime(ses, w) } })
  ses.setPermissionRequestHandler(async (wc, permission, cb, d) => { // camera, microphone, location, notifications, clipboard: ask once per site, then remember
    if (permission === 'fullscreen' && !fsTab) fsWinWas = win.isFullScreen()
    if (SILENT.has(permission) || permission === 'display-capture') return cb(true) // screen sharing asks through the picker below
    const need = permsOf(permission, d), host = privacy.host(d.requestingUrl || wc.getURL()), saved = settings.sitePerms[host] || {}
    if (!need.length || !host) return cb(false)
    if (need.some(n => saved[n] === false)) return cb(false)
    cb(need.every(n => saved[n] === true) || await askPermission(host, need, priv, wc))
  })
  ses.setDisplayMediaRequestHandler(async (req, cb) => { // screen sharing (Meet, Zoom…): the macOS picker, or a list of screens and windows elsewhere
    const sources = (await desktopCapturer.getSources({ types: ['screen', 'window'] })).slice(0, 8), i = await choose(`${privacy.host(req.securityOrigin)} wants to share your screen`, sources.map(x => x.name), { detail: 'Choose what to share.' })
    sources[i] ? cb({ video: sources[i], ...(req.audioRequested && process.platform === 'win32' && { audio: 'loopback' }) }) : cb({})
  }, { useSystemPicker: true })
  const deviceBox = (kind, d, names) => choose(`${privacy.host(d.frame?.url || '')} wants to connect to a ${kind} device`, names, { detail: 'Choose a device.' }) // WebUSB, WebHID, Web Serial
  ses.on('select-usb-device', async (e, d, cb) => { e.preventDefault(); const i = await deviceBox('USB', d, d.deviceList.map(x => x.productName || 'Unknown device')); i < 0 ? cb() : cb(d.deviceList[i].deviceId) })
  ses.on('select-hid-device', async (e, d, cb) => { e.preventDefault(); const i = await deviceBox('HID', d, d.deviceList.map(x => x.name || 'Unknown device')); i < 0 ? cb() : cb(d.deviceList[i].deviceId) })
  ses.on('select-webauthn-account', async (e, d, cb) => { let i = -1; try { i = await choose(`Sign in to ${d.relyingPartyId} with which passkey?`, d.accounts.map(a => a.name || a.displayName || 'Passkey')) } finally { cb(d.accounts[i]?.credentialId) } }) // Touch ID passkeys: several accounts on one site
  ses.on('select-serial-port', async (e, ports, wc, cb) => { e.preventDefault(); const i = await deviceBox('serial', { frame: { url: wc.getURL() } }, ports.map(x => x.displayName || x.portName)); cb(i < 0 ? '' : ports[i].portId) })
  ses.setPermissionCheckHandler((wc, permission, origin, d) => { // what a page reads with navigator.permissions.query: only yes or no, so camera and microphone not yet asked read as yes (Chrome's "ask"), else Meet says "blocked" and never asks
    if (permission === 'speaker-selection') return settings.sitePerms[privacy.host(origin)]?.microphone === true // the speakers' names too, as in Chrome: only once the microphone is allowed
    if (SILENT.has(permission)) return true
    const need = permsOf(permission, d), s = settings.sitePerms[privacy.host(origin)] || {}
    return need.length > 0 && need.every(n => permission === 'media' && !d?.securityOrigin ? s[n] !== false : s[n] === true) // securityOrigin: the page lists the cameras and microphones; their names and ids stay hidden until the site is allowed, as in Chrome
  })
  ses.on('will-download', (e, item) => onDownload(e, item, priv))
  const api = new ElectronChromeExtensions({
    license: 'GPL-3.0', session: ses,
    createTab: async d => { const t = newTab(d.url, spaceOf(ses)); return [t.view.webContents, win] },
    selectTab: wc => { const t = tabOf(wc); if (t) activate(t.id) },
    removeTab: wc => { const t = tabOf(wc); if (t) closeTab(t.id) },
    createWindow: async d => { // chrome.windows.create: pop-out windows (Bitwarden's unlock / login window)
      const url = [d.url].flat()[0], sp = SPACES.find(x => session.fromPartition(x.partition) === ses)
      const w = new BaseWindow({ width: d.width || 420, height: d.height || 640, x: d.left, y: d.top, parent: win, show: !HEADLESS, title: 'Heliarc', icon: ICON, backgroundColor: '#ffffff', minimizable: false })
      const v = new WebContentsView({ webPreferences: { partition: sp.partition, sandbox: true, contextIsolation: true } })
      w.contentView.addChildView(v)
      const fit = () => { const { width, height } = w.getContentBounds(); v.setBounds({ x: 0, y: 0, width, height }) }
      const wc = v.webContents; fit(); w.on('resize', fit)
      api.addTab(wc, w) // as in Chrome, the pop-out is a tab in a window of its own: that is how Bitwarden finds its passkey window again, to close it once you have answered
      if (url) wc.loadURL(url)
      wc.once('destroyed', () => { if (!w.isDestroyed()) w.close() }) // the page closed itself (window.close): the window goes with it
      w.on('closed', () => { if (!wc.isDestroyed()) wc.close() })
      return w
    },
  })
  crx.set(ses, api)
  // chrome.storage.onChanged never reaches extension service workers in Electron: contexts announce their writes (see the patch of the library preload) and we relay them
  const handle = api.ctx.router.apiHandler()
  handle('storage.notifyChanged', ({ extension }, area, changes) => api.ctx.router.sendEvent(extension.id, 'storage.onChanged', changes, area))
  // chrome.privacy.services: a password manager made "the default one" (Bitwarden, Proton Pass) switches Heliarc's own offers off, as it does Chrome's.
  // settings.extPrivacy lists what is switched off and by whom: passwordSavingEnabled (the offer to save a login), autofillAddressEnabled (filling your address)
  handle('privacy.get', ({ extension }, name) => {
    const by = settings.extPrivacy[name]
    return EXT_PRIVACY.includes(name) ? { value: !by, levelOfControl: !by ? 'controllable_by_this_extension' : by.id === extension.id ? 'controlled_by_this_extension' : 'controlled_by_other_extensions' } : { levelOfControl: 'not_controllable' }
  })
  handle('privacy.set', ({ extension }, name, value) => {
    if (!EXT_PRIVACY.includes(name)) return
    if (value === false) settings.extPrivacy[name] = { id: extension.id, name: extension.name }; else if (settings.extPrivacy[name]?.id === extension.id) delete settings.extPrivacy[name]
    push()
  })
}
// ---- site permissions ----
const PERMS = { camera: 'use your camera', microphone: 'use your microphone', geolocation: 'use your location', notifications: 'show notifications', 'clipboard-read': 'read your clipboard', midi: 'use your MIDI devices', midiSysex: 'fully control your MIDI devices', fileSystem: 'read and write the files or folders you picked', assistantScript: 'let the assistant run scripts' } // assistantScript: never asked by a page, only remembered by the assistant's "Always allow"
// what Chrome grants without asking (a video's fullscreen button, copy buttons, keeping the screen awake, DRM players…); everything else not in PERMS is refused
const SILENT = new Set(['hid', 'usb', 'serial', /* these three: the device picker is the question */ 'fullscreen', 'clipboard-sanitized-write', 'screen-wake-lock', 'pointerLock', 'sensors', 'mediaKeySystem', 'persistent-storage', 'background-sync', 'speaker-selection'])
const OPEN_BLOCKED = new Set(['file', 'javascript', 'data', 'vbscript', 'ms-msdt', 'search-ms']) // links that run code or open local files are never handed to another app
const openKey = u => { const x = String(u || '').split(':')[0].toLowerCase(); return x && !OPEN_BLOCKED.has(x) ? 'open:' + x : null } // mailto:, spotify:, zoommtg:… one answer per site and scheme
const say = n => PERMS[n] || `open ${n.slice(5)}: links in another app`
const permsOf = (permission, d) => permission === 'openExternal' ? [openKey(d?.externalURL)].filter(Boolean) : permission === 'media' ? (d?.mediaTypes || [d?.mediaType]).filter(t => t === 'video' || t === 'audio').map(t => t === 'video' ? 'camera' : 'microphone') : PERMS[permission] ? [permission] : []
// one native choice box for every picker below (screens, devices, certificates); returns the index picked, or -1
async function choose(message, names, { detail, cancel = 'Cancel', safe = false } = {}) {
  if (HEADLESS) { refuse(null, message); return -1 }
  const list = names.slice(0, 8), { response } = await dialog.showMessageBox(win, { message, detail, buttons: [...list, cancel], cancelId: list.length, defaultId: safe ? list.length : 0 })
  return response < list.length ? response : -1
}
const asking = new Map() // one question at a time per site and permission
// Heliarc headless: nobody is there to answer a question, so it is refused, and the assistant reads why in the tab (list_tabs, and the answer of open_tab, click…)
function refuse(wc, what) {
  const t = (wc && tabOf(wc)) || cur(); console.log('headless: refused', what)
  if (t) { t.notice = `Heliarc headless refused this: ${what}. Nobody is there to answer, so every question of a site is refused.`; push() }
}
function askPermission(host, need, priv, wc) { // priv: Private keeps nothing, so no "Remember for this site"
  if (HEADLESS) { refuse(wc, `${host} wants to ${need.map(say).join(' and ')}`); return Promise.resolve(false) }
  const key = host + need.join() + priv
  if (!asking.has(key)) asking.set(key, dialog.showMessageBox(win, {
    message: `${host} wants to ${need.map(say).join(' and ')}`,
    buttons: ['Block', 'Allow'], defaultId: 0, cancelId: 0, ...(!priv && { checkboxLabel: 'Remember for this site', checkboxChecked: true }),
  }).then(({ response, checkboxChecked }) => {
    if (checkboxChecked) { const s = settings.sitePerms[host] ??= {}; need.forEach(n => { s[n] = response === 1 }); push() }
    return response === 1
  }).finally(() => asking.delete(key)))
  return asking.get(key)
}
// ---- sign-in (HTTP basic auth, proxies), invalid certificates, client certificates ----
let authCurrent = null, authQueue = Promise.resolve() // one sign-in window at a time, the others wait their turn
function askLogin(info) {
  return new Promise(resolve => {
    const w = new BaseWindow({ width: 380, height: 300, parent: win, modal: true, title: 'Sign in', icon: ICON, resizable: false, minimizable: false, maximizable: false, backgroundColor: '#1e1f22' })
    const v = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } }); lockScreen(v.webContents)
    w.contentView.addChildView(v); const fit = () => v.setBounds({ ...w.getContentBounds(), x: 0, y: 0 }); fit(); v.webContents.loadFile('ui/auth.html')
    const finish = r => { if (!authCurrent || authCurrent.w !== w) return; authCurrent = null; resolve(r); w.close() }
    authCurrent = { w, info, finish }
    w.on('resize', fit); w.on('closed', () => { finish(null); v.webContents.isDestroyed() || v.webContents.close() })
  })
}
app.on('login', (e, wc, d, info, cb) => { // a sign-in window opens for the page itself or the address it is heading to, not for an image or frame of another site (its realm is the site's to write)
  e.preventDefault()
  const mine = wc && [wc.getURL(), navTo.get(wc)].some(u => u && privacy.site(u) === privacy.site(d.url))
  if (!info.isProxy && !mine) return cb()
  if (HEADLESS) { refuse(wc, `${info.host} asks for a user name and password (HTTP sign-in)`); return cb() }
  authQueue = authQueue.then(() => !info.isProxy && wc.isDestroyed() ? null : askLogin({ host: info.host, realm: info.realm, proxy: info.isProxy })).then(r => r ? cb(r.user, r.pass) : cb()) // waiting sign-ins of a tab closed meanwhile are dropped
})
const trustedCerts = new Set(), askedCerts = new Map() // hosts the user chose to open anyway, for this session
app.on('certificate-error', (e, wc, url, error, cert, cb) => {
  e.preventDefault()
  const host = privacy.host(url); if (trustedCerts.has(host)) return cb(true)
  if (ownerOf(wc)) return cb(false) // the load fails next and shows the warning screen (ui/system.html)
  if (!askedCerts.has(host)) askedCerts.set(host, choose(`Your connection to ${host} isn’t private`, ['Continue anyway (unsafe)'], { detail: `${error}. Attackers might be trying to steal your information.`, cancel: 'Go back', safe: true }).then(i => { i === 0 && trustedCerts.add(host); return i === 0 }).finally(() => askedCerts.delete(host)))
  askedCerts.get(host).then(cb)
})
ipcMain.on('headless:dialog', (e, what) => HEADLESS && refuse(e.sender, what))
const mediaToggle = () => byId(mediaTab)?.view?.webContents.executeJavaScript(MEDIA_TOGGLE, true).then(p => { byId(mediaTab).playing = p; push() }).catch(() => {})
const MEDIA_TIME = `(() => { const m = [...document.querySelectorAll('video,audio')].find(x => x.currentTime > 0 && isFinite(x.duration)); return m ? [m.currentTime, m.duration] : null })()`
// ads and trackers blocked today, per hour and per site, for the Home page's Protection widget; on disk so a restart keeps the day. Private tabs count, their sites are not kept
let blockStats = null
const todayStats = () => { blockStats ??= store.load('blockStats', {}); const day = new Date().toDateString(); if (blockStats.day !== day) blockStats = { day, hours: Array(24).fill(0), sites: {} }; return blockStats }
function countBlock(r) {
  const s = todayStats(), t = tabOf(webContents.fromId(r?._originalRequestDetails?.webContentsId ?? -1)), site = (t?.url && privacy.host(t.url)) || r?.sourceDomain
  s.hours[new Date().getHours()]++; if (site && !(t && SPACES[t.space].private)) s.sites[site] = (s.sites[site] || 0) + 1
  store.save('blockStats', s)
}
// the Home page's widgets: what each one shows (only those the user put on the page)
const WIDGETS = ['focus', 'protection', 'downloads', 'reviews', 'playing', 'folder']
async function widgetData(t) {
  const on = new Set(settings.homeWidgets.map(w => w.id)), now = Date.now(), hhmm = x => new Date(x).toTimeString().slice(0, 5), d = {}
  if (on.has('focus')) { const act = privacy.activeBlocks(settings); d.focus = { on: act.length, sites: settings.blockedSites.map(e => ({ site: e, state: settings.blockPauses[e] > now ? `paused until ${hhmm(settings.blockPauses[e])}` : !act.includes(e) ? 'off now' : settings.blockSchedules[e] ? `until ${settings.blockSchedules[e].to}` : 'all day' })) } }
  if (on.has('protection')) { const s = todayStats(), top = Object.entries(s.sites).sort((a, b) => b[1] - a[1])[0]; d.protection = { state: blockerState, hours: s.hours, top: top ? { site: top[0], n: top[1] } : null } }
  if (on.has('downloads')) d.downloads = downloads.filter(x => !x.private).slice(0, 3).map(({ id, name, state, received, total, at }) => ({ id, name, state, received, total, at }))
  if (on.has('reviews')) { const g = gitPublic(); d.reviews = { connected: g.accounts.length > 0, loading: g.loading, error: g.accounts.find(a => a.error)?.error ?? null, items: g.items.filter(i => i.kind === 'review').slice(0, 4).map(({ title, repo, url, at, ci }) => ({ title, repo, url, at, ci })) } }
  if (on.has('playing')) { const m = byId(mediaTab); d.playing = m && !SPACES[m.space].private ? { title: m.title, url: m.url, icon: m.icon, playing: !!m.playing, muted: !!m.muted, space: SPACES[m.space].name, time: await m.view?.webContents.executeJavaScript(MEDIA_TIME, true).catch(() => null) ?? null } : null }
  if (on.has('folder')) { // the folder the user picked for the widget, and the ones they could pick (not the Private space's)
    const fid = settings.homeWidgets.find(w => w.id === 'folder').folder, f = folders.find(x => x.id === fid && !SPACES[x.space].private), links = f ? tabs.filter(x => x.folder === f.id) : []
    d.folder = { choices: folders.filter(x => !SPACES[x.space].private).map(x => ({ id: x.id, name: x.name, space: SPACES[x.space].name })), chosen: f ? { id: f.id, name: f.name, count: links.length, links: links.slice(0, 4).map(({ id, title, url, icon }) => ({ id, title, url, icon })) } : null }
  }
  return d
}
const HOME_ACT = { // the widgets' buttons
  focusPause: () => privacy.activeBlocks(settings).forEach(pauseBlock), settings: () => openPanel('settings'), downloads: () => openPanel('downloads'),
  dlToggle: id => { const i = dls.get(id), d = downloads.find(x => x.id === id); if (!i || !d) return; i.isPaused() ? i.resume() : i.pause(); d.state = i.isPaused() ? 'paused' : 'progressing'; push() },
  dlShow: id => { const d = downloads.find(x => x.id === id && !x.private); d && shell.showItemInFolder(d.path) },
  review: url => { if (gitState.items.some(i => i.url === url)) newTab(url) }, gitRetry: () => gitRefresh(true),
  mediaToggle, mediaMute: () => mediaTab && mute(mediaTab), mediaGo: () => mediaTab && activate(mediaTab),
  read: id => { if (byId(id)?.folder) activate(id) },
}
// the Home page (ui/newtab.html, what an empty tab shows): its space's closed tabs and running mission, and its buttons. Only that page, in the tab in front, may ask
const homeTab = e => { const t = tabOf(e.sender); return t && t === cur() && e.senderFrame?.url.startsWith(NEWTAB) ? t : null }
const homeClosed = t => closed.filter(c => c.space === t.space)
ipcMain.handle('home:get', async e => { const t = tabOf(e.sender); if (!t || !e.senderFrame?.url.startsWith(NEWTAB)) return null; const k = keys.resolve(settings.shortcuts)
  return { space: SPACES[t.space].name, closed: homeClosed(t).map(({ url, title, icon, at }) => ({ url, title, icon, at })), missions: SPACES[t.space].private ? [] : (missions?.summary() ?? []).filter(m => ['run', 'needs', 'paused'].includes(m.status)), keys: { reopen: k.reopenTab, edit: k.editAddress }, widgets: settings.homeWidgets.filter(w => WIDGETS.includes(w.id)), w: await widgetData(t) } }) // a widget this version doesn't know is left out
ipcMain.handle('home:act', (e, k, a) => { if (homeTab(e) && Object.hasOwn(HOME_ACT, k)) HOME_ACT[k](a) })
ipcMain.handle('home:widgets', (e, list) => { // the user's order, sizes and choice of widgets (null: back to the default)
  if (!homeTab(e)) return
  settings.homeWidgets = (list === null ? DEFAULTS.homeWidgets : Array.isArray(list) ? list : []).filter((w, i, a) => WIDGETS.includes(w?.id) && a.findIndex(x => x?.id === w.id) === i).map(w => ({ id: w.id, ...(w.wide && { wide: true }), ...(w.id === 'folder' && Number.isInteger(w.folder) && { folder: w.folder }) })); push(); return settings.homeWidgets
})
ipcMain.handle('home:open', (e, i) => { const t = homeTab(e), c = t && homeClosed(t)[i]; if (!c) return; closed = closed.filter(x => x !== c); go(c.url) })
ipcMain.handle('home:go', (e, text) => { if (homeTab(e) && String(text || '').trim()) go(String(text).trim()) })
ipcMain.handle('home:ask', (e, q) => { if (homeTab(e)) askStart(q) })
ipcMain.handle('home:history', e => { if (homeTab(e)) openPanel('history') })
ipcMain.handle('home:mission', (e, id) => { if (homeTab(e)) showMission(id) })
ipcMain.handle('sys:trust', e => { // "Continue anyway" on the invalid-certificate screen
  const t = ownerOf(e.sender)
  if (!t || t.sys?.kind !== 'cert' || !e.senderFrame?.url.startsWith(SYSTEM)) return
  trustedCerts.add(privacy.host(t.sys.url)); t.view.webContents.loadURL(t.sys.url)
})
ipcMain.handle('sys:unblock', e => { // "Unblock" on the blocked-site screen
  const t = ownerOf(e.sender)
  if (t?.sys?.kind === 'blocked' && e.senderFrame?.url.startsWith(SYSTEM)) unblock(privacy.blockedBy(settings.blockedSites, t.sys.url))
})
ipcMain.handle('sys:pause', e => { // "Pause 5 min" on the blocked-site screen
  const t = ownerOf(e.sender)
  if (t?.sys?.kind === 'blocked' && e.senderFrame?.url.startsWith(SYSTEM)) pauseBlock(privacy.blockedBy(settings.blockedSites, t.sys.url))
})
// pages that are open: tabs (awake), Peek and the Little window, with the address they show
const openPages = () => [...tabs.filter(t => t.view), peek, little].filter(o => o && !o.view.webContents.isDestroyed()).map(o => [o, o.sys?.url || o.view.webContents.getURL()])
const BLOCK_PAUSE = 5 * 6e4, omit = (o, k) => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k))
const blockNote = u => { const s = settings.blockSchedules[privacy.blockedBy(privacy.activeBlocks(settings), u)]; return s ? s.from === s.to ? 'Your schedule blocks it all day.' : `Your schedule blocks it until ${s.to}.` : '' }
const blockLocked = e => !!settings.blockSchedules[e]?.strict && privacy.blockOn(settings.blockSchedules[e]) // strict: no unblocking, pausing or schedule change while its blocked period runs
let blocksWere = null
function applyBlocks() { // what is blocked right now may have changed (the list, a schedule starting or ending, a pause): open pages follow at once
  const on = privacy.activeBlocks(settings)
  for (const [o, u] of openPages()) { const b = privacy.blockedBy(on, u); if (b && (o.sys?.kind !== 'blocked' || !!o.sys.locked !== blockLocked(b))) showSystem(o, 'blocked', { url: u }); else if (!b && o.sys?.kind === 'blocked') o.view.webContents.loadURL(u) } // a blocked screen made before strict was turned on (or off) is redone, to drop (or bring back) Pause and Unblock
  if (on.join('\n') !== blocksWere) { blocksWere = on.join('\n'); push() }
}
function blockSite(input) {
  const e = privacy.blockEntry(input || '')
  if (!e) return { error: 'Enter a site address, like example.com, or a precise address, like youtube.com/shorts.' }
  if (settings.blockedSites.includes(e)) return { error: `${e} is already blocked.` }
  settings.blockedSites = [...settings.blockedSites, e]
  applyBlocks(); push(); return { ok: true, entry: e }
}
function unblock(e) {
  if (!settings.blockedSites.includes(e) || blockLocked(e)) return
  settings.blockedSites = settings.blockedSites.filter(x => x !== e); settings.blockSchedules = omit(settings.blockSchedules, e); settings.blockPauses = omit(settings.blockPauses, e)
  applyBlocks(); push()
}
function pauseBlock(e) { // the site opens for 5 minutes, then is blocked again, in the pages still on it too
  if (!settings.blockedSites.includes(e) || blockLocked(e)) return
  settings.blockPauses = { ...Object.fromEntries(Object.entries(settings.blockPauses).filter(([, end]) => end > Date.now())), [e]: Date.now() + BLOCK_PAUSE }
  setTimeout(applyBlocks, BLOCK_PAUSE + 100); applyBlocks(); push()
}
const resumeBlock = e => { settings.blockPauses = omit(settings.blockPauses, e); applyBlocks(); push() }
function blockSchedule(e, s) { // s: { days, from, to, strict } to block it only then, null to block it all the time
  const hm = /^([01]\d|2[0-3]):[0-5]\d$/
  if (!settings.blockedSites.includes(e) || blockLocked(e) || s && (!hm.test(s.from) || !hm.test(s.to) || !Array.isArray(s.days))) return
  settings.blockSchedules = s ? { ...settings.blockSchedules, [e]: { days: [...new Set(s.days)].filter(d => Number.isInteger(d) && d >= 0 && d < 7).sort(), from: s.from, to: s.to, strict: !!s.strict } } : omit(settings.blockSchedules, e)
  if (s?.strict) settings.blockPauses = omit(settings.blockPauses, e) // going strict ends a running pause
  applyBlocks(); push()
}
app.on('select-client-certificate', async (e, wc, url, list, cb) => {
  e.preventDefault()
  const i = await choose(`${privacy.host(url)} asks for a certificate to identify you`, list.map(c => c.subjectName), { safe: true })
  i < 0 ? cb() : cb(list[i])
})
let update = null // a newer release, when there is one
let updater = null, installing = false // the background download of that release (Mac, signed app): { state: 'downloading' | 'ready' | 'error' }
const autoUpdate = !TEST && !HEADLESS && process.platform === 'darwin' && app.isPackaged ? autoupdate.setup({
  autoUpdater: require('electron').autoUpdater, feed: `https://update.electronjs.org/mikedotJS/heliarc/darwin-${process.arch}/${app.getVersion()}`,
  onChange: s => { updater = s; if (s?.state === 'error') installing = false; push() },
}) : null
async function checkUpdate() {
  try { update = await updates.check(app.getVersion()); if (update && autoUpdate && !updater) autoUpdate.check(); push(); return update ? { text: `Heliarc ${update.version} is available.` } : { text: `Heliarc ${app.getVersion()} is up to date.` } } catch (e) { return { error: `Couldn’t check for updates: ${e.message}` } }
}
let blocker = null
const LISTS = { ads: ['Ads only', 'adsLists'], adsTrackers: ['Ads and trackers', 'adsAndTrackingLists'], full: ['Ads, trackers and annoyances', 'fullLists'] } // the second item names the library's list of lists
const ANTI_ADBLOCK = 'https://easylist-downloads.adblockplus.org/antiadblockfilters.txt' // Adblock Warning Removal List, updated daily
const adsAllowed = u => privacy.adsAllowed(settings.adblockOff, privacy.host(u))
let blockerList = null, loading = 0, loadSeq = 0, blockerSeq = 0 // the list of the blocker that is running; loads in flight; order of the loads started / of the one that runs
async function loadBlocker() { // (re)loads the filter lists picked in Settings, then points every space's session at them
  const want = settings.adblockList, seq = ++loadSeq // the list asked for by THIS call: a later pick must not be mistaken for it
  blockerState = 'loading'; loading++; push()
  try {
    const b = await ElectronBlocker.fromLists(fetch, [...blockerLib[LISTS[want]?.[1] || LISTS.adsTrackers[1]], ...(settings.antiAdblock ? [ANTI_ADBLOCK] : [])])
    if (seq < blockerSeq) return // a newer pick already finished first: this older load must not replace it
    blockerSeq = seq
    b.on('request-blocked', r => { blocked++; countBlock(r); pushSoon() })
    const cosmetics = b.getCosmeticsFilters.bind(b) // ChatGPT's and TF1+'s own filters stub out fetch calls, and the page then answers "Content failed to load" / "Nous éprouvons des difficultés à lancer cette vidéo": keep their ad hiding, drop the injected scripts
    b.getCosmeticsFilters = p => /(^|\.)(chatgpt|openai)\.com$/.test(p.hostname) ? { ...cosmetics(p), scripts: [] } : cosmetics(p)
    const cosmetic = '@ghostery/adblocker/' // its cosmetic-filter handlers are global: ours skip the sites where ads are allowed
    const unhandle = () => ['inject-cosmetic-filters', 'is-mutation-observer-enabled'].forEach(ch => ipcMain.removeHandler(cosmetic + ch))
    for (const ses of configured) { // enabling installs the cosmetic-filter preload; we then take the web request listeners back (one per event) and run the blocker from them
      unhandle(); blocker?.disableBlockingInSession(ses); b.enableBlockingInSession(ses) // each session's context registers the same two global handlers
      privacy.filterRequests(ses, () => settings, () => blocker)
    }
    unhandle()
    // its scriptlets go through webContents.executeJavaScript, which Electron holds until the page has finished loading: on YouTube they then landed on a running page and broke it
    // (the next video clicked showed no player until a reload). The frame that asked runs them at once, each in its own block (several declare the same class, and all but the first failed)
    const early = e => ({ frameId: e.frameId, processId: e.processId, sender: { insertCSS: (...c) => e.sender.insertCSS(...c), executeJavaScript: (c, g) => e.senderFrame?.executeJavaScript(`{${c}\n}`, g).catch(() => {}) } })
    ipcMain.handle(cosmetic + 'inject-cosmetic-filters', (e, ...a) => adsAllowed(e.sender.getURL()) ? undefined : b.onInjectCosmeticFilters(early(e), ...a))
    ipcMain.handle(cosmetic + 'is-mutation-observer-enabled', e => adsAllowed(e.sender.getURL()) ? false : b.onIsMutationObserverEnabled(e))
    blocker = b; blockerState = 'on'; blockerList = want
  } catch (e) { console.warn('ad blocker:', e.message); blockerState = blocker ? 'on' : 'error' } finally {
    if (!--loading && blocker) settings.adblockList = blockerList // once nothing is loading (whichever way this load ended), Settings shows the list that really runs (a list that can't be loaded isn't shown as chosen)
    push()
  }
}
async function setupPrivacy() {
  new Set(spaceSessions()).forEach(setupSession)
  await loadBlocker()
}

function reopenTab() { const c = closed.shift(); if (c) newTab(c.url, SPACES[c.space] ? c.space : 0); else push() }

// ---- context menu on a sidebar tab ----
function tabMenu(id) {
  const t = byId(id); if (!t) return
  const h = hostOf(t.url), here = folders.filter(f => f.space === t.space)
  Menu.buildFromTemplate([
    { label: t.pinned ? 'Unpin tab' : 'Pin tab', click: () => toFavOrBack(t, t.pinned ? 'list' : 'pinned') },
    ...(t.pinned || t.folder ? [{ label: t.folder ? 'Back to saved page' : 'Back to pinned page', enabled: !!t.home && t.url !== t.home, click: () => { rehome(t); push() } }] : []),
    ...(SPACES[t.space].private ? [] : [{ label: t.fav ? 'Remove from favorites' : 'Add to favorites', click: () => toFavOrBack(t, t.fav ? 'list' : 'fav') }]),
    { label: 'Move to folder', enabled: !t.fav, submenu: [...here.map(f => ({ label: f.name, click: () => place(id, 'folder', f.id) })), { label: 'New folder', click: () => place(id, 'folder', newFolder()) }] },
    { label: 'Open in split view', enabled: id !== active, click: () => openSplit(id) },
    { type: 'separator' },
    { label: h ? `Always open ${h} in…` : 'Always open site in…', enabled: !!h, submenu: SPACES.flatMap((s, i) => s.private ? [] : [{ label: s.name, click: () => setRoute(h, i) }]) },
    { label: h ? `Block ${h}` : 'Block site', enabled: !!h, click: () => blockSite(h) },
    { label: t.muted ? 'Unmute' : 'Mute', click: () => mute(id) },
    { label: 'Reload', enabled: !!t.view, click: () => t.view.webContents.reload() },
    { label: 'Hibernate', enabled: !!t.view && !isShown(id), click: () => sleep(id) },
    { type: 'separator' }, { label: 'Close tab', click: () => userClose(id) },
  ]).popup()
}
function sideMenu(fid) { // right-click on a folder header or on the empty part of the sidebar
  const f = folders.find(x => x.id === fid)
  Menu.buildFromTemplate(f ? [
    { label: 'Rename folder', click: () => ui.webContents.send('renameFolder', f.id) },
    { label: f.open ? 'Collapse folder' : 'Expand folder', click: () => { f.open = !f.open; push() } },
    { type: 'separator' }, { label: 'Delete folder', click: () => delFolder(f.id) },
  ] : [
    { label: 'New tab', click: () => openCmd('new') }, { label: 'Reopen closed tab', enabled: closed.length > 0, click: reopenTab }, { label: 'New folder', click: newFolder },
    { type: 'separator' },
    { label: 'Switch space', submenu: SPACES.map((s, i) => ({ label: s.name, type: 'radio', checked: i === space, click: () => switchSpace(i) })) },
    { label: 'Collapse sidebar', click: toggleSidebar },
    { label: onRight() ? 'Move sidebar to the left' : 'Move sidebar to the right', click: () => { settings.sidebarSide = onRight() ? 'left' : 'right'; layout(); push() } },
  ]).popup()
}
const mute = id => { const t = byId(id); if (t) { t.muted = !t.muted; t.view?.webContents.setAudioMuted(t.muted); push() } }
function setRoute(host, sp) { settings.routes = [...settings.routes.filter(r => r.host !== host), { host, space: sp }]; push() }

// ---- app lifecycle ----
const urlArg = argv => { for (const a of argv) { const u = /^https?:\/\//i.test(a) ? a : bangs.localFile(a, true); if (u) return u } } // a web address, or a web page file (Open with… / default browser)
// MCP: lets an AI assistant drive the browser (lib/mcp.js). Off until the user turns it on in Settings; never sees the Private space
const mcpSecrets = new Set() // sites whose cookies the user let an AI assistant read, until Heliarc quits
const mcpHost = {
  version: app.getVersion(),
  tabs: () => tabs.filter(t => !SPACES[t.space].private).map(t => ({ id: t.id, title: t.title, url: t.url, space: SPACES[t.space].name, active: t.id === active, pinned: t.pinned, loading: t.loading, asleep: t.asleep, error: t.error, ...(t.folder && { folder: folders.find(f => f.id === t.folder)?.name }), ...(t.notice && { notice: t.notice }) })),
  folders: () => folders.filter(f => !SPACES[f.space]?.private).map(f => ({ id: f.id, name: f.name, space: SPACES[f.space].name, tabs: tabs.filter(t => t.folder === f.id).length })),
  folder: (fid, action, name) => { // rename or delete a folder of the sidebar (deleting keeps its tabs, pinned, with Undo)
    const f = folders.find(x => x.id === fid && !SPACES[x.space]?.private); if (!f) return 'No such folder. Use list_folders.'
    if (action === 'delete') return void delFolder(fid)
    if (!name?.trim()) return 'Give the new name'
    f.name = name.trim().slice(0, 40); push()
  },
  spaces: () => SPACES.filter(s => !s.private).map(s => s.name),
  page: id => { const t = byId(id); return t?.view && isShown(id) ? t.view.webContents : null },
  awake: id => { const t = byId(id); return t?.view && !SPACES[t.space].private ? t.view.webContents : null }, // DevTools tools: a tab awake, in front or not
  devtools: id => { const wc = byId(id)?.view?.webContents; if (wc && !wc.isDevToolsOpened()) wc.openDevTools({ mode: 'detach' }) },
  allowSecrets: async site => { if (HEADLESS) throw new Error('Heliarc headless never hands out cookies: nobody is there to allow it'); return mcpSecrets.has(site) || (await choose(`An AI assistant wants the cookies of ${site}`, ['Allow until Heliarc quits'], { detail: 'With them it can act on this site as you, from anywhere. Allow only if you asked it to.', cancel: 'Deny', safe: true }) === 0 && !!mcpSecrets.add(site)) },
  open: (url, name) => { const named = SPACES.findIndex(s => s.name.toLowerCase() === name?.toLowerCase()); return newTab(url, named >= 0 ? named : routeFor(url) ?? (SPACES[space].private ? 0 : space)).id },
  navigate: (id, url) => { activate(id); return go(url)?.id ?? id }, // a routed site may open in a new tab of its own space: that tab is the answer
  activate, close: closeTab,
  organize: (id, action, arg) => {
    const t = byId(id); if (!t || SPACES[t.space].private) return 'No such tab'
    if (action === 'pin' || action === 'unpin') { if (t.fav) return 'This tab is a favorite: unfavorite it first'; toFavOrBack(t, action === 'pin' ? 'pinned' : 'list') }
    else if (action === 'favorite' || action === 'unfavorite') toFavOrBack(t, action === 'favorite' ? 'fav' : 'list')
    else if (action === 'sleep') { if (isShown(id)) return 'This tab is in front: switch to another tab first'; if (t.asleep) return 'Already asleep'; sleep(id) }
    else if (action === 'move_to_space') {
      const sp = SPACES.findIndex(x => !x.private && x.name.toLowerCase() === arg?.toLowerCase()); if (sp < 0) return 'Unknown space. Choose one of: ' + SPACES.filter(x => !x.private).map(x => x.name).join(', ')
      if (t.fav) return 'A favorite belongs to every space'
      retarget(t, sp); active === id ? activate(id) : push()
    } else if (action === 'move_to_folder') {
      if (!arg?.trim()) return 'Give the name of the folder'
      if (t.fav) return 'Unfavorite this tab first'
      let f = folders.find(x => x.space === t.space && x.name.toLowerCase() === arg.trim().toLowerCase())
      if (!f) { newFolder(); f = folders.at(-1); f.name = arg.trim().slice(0, 40); f.space = t.space }
      place(id, 'folder', f.id)
    }
  },
  searchHistory: (q, limit) => history.filter(x => !q || (x.title + ' ' + x.url).toLowerCase().includes(q.toLowerCase())).slice(0, limit).map(x => ({ title: x.title, url: x.url, at: new Date(x.at).toISOString() })),
  downloads: () => downloads.filter(d => !d.private).slice(0, 50).map(d => ({ name: d.name, path: d.path, url: d.url, state: d.state, bytes: d.received || d.total, at: new Date(d.at).toISOString() })),
  history: (id, action) => { const wc = byId(id).view.webContents; action === 'reload' ? wc.reload() : action === 'back' ? wc.navigationHistory.goBack() : wc.navigationHistory.goForward() },
}
let headlessRun = null // the running headless browser (lib/headless.js): its idle clock
const mcp = mcpLib.create(mcpHost, HEADLESS ? { port: headless.PORT, onRequest: () => headlessRun?.seen(), onShutdown: () => app.quit() } : {})
let mcpToken = null
const mcpSync = async () => { // starts or stops the server to match the setting
  await mcp.stop()
  if (settings.mcp) { mcpToken ??= store.load('mcp', {}).token; if (!mcpToken) { mcpToken = mcp.newToken(); store.save('mcp', { token: mcpToken }) } await mcp.start(mcpToken) }
  push()
}

// "Ask Heliarc": a sentence typed in the command bar; Claude acts through the same tools as an MCP assistant (lib/assistant.js), in-process.
// The API key is kept encrypted by the system (like the passwords); only a yes/no about it ever reaches the screens.
let askRun = null, askH = 150 // askRun: { q, steps, status: 'run' | 'confirm' | 'done' | 'error', text, error, confirm, ctl }
let assistantData = null // what is saved: { key (encrypted), model }, read once
const assistantSave = patch => { assistantData = { ...assistantCfgRaw(), ...patch }; store.save('assistant', assistantData) }
const assistantCfgRaw = () => assistantData ??= store.load('assistant', {})
let jevData = null // the Jev key of the filters: { key (encrypted) }, read once
const jevCfg = () => jevData ??= store.load('jev', {}), jevSave = v => store.save('jev', jevData = v)
const assistantCfg = () => { const c = assistantCfgRaw(); let key = null; try { key = c.key ? safeStorage.decryptString(Buffer.from(c.key, 'base64')) : null } catch {} return { key, model: assistant.MODELS[c.model] ? c.model : 'haiku' } }
// ---- code hosts: GitHub and GitLab (lib/git.js). A token is kept encrypted by the system, like the passwords; the screens only get who is connected and how the last read went. ----
let gitData = null, gitBusy = false, gitLast = 0 // gitData: [{ id, kind, host, login, token (encrypted) }], read once
const gitAccounts = () => gitData ??= store.load('git', [])
let gitState = { loading: false, items: [], errors: {}, at: 0 } // errors: account id -> failure code of the last read
const gitPublic = () => {
  const accounts = gitAccounts().map(({ token, ...a }) => ({ ...a, error: gitState.errors[a.id] || null }))
  return { accounts, loading: gitState.loading, at: gitState.at, items: gitState.items.slice(0, 40), count: gitState.items.filter(i => i.kind !== 'mine' || i.ci === 'fail').length }
}
async function gitRefresh(force) {
  const accs = gitAccounts()
  if (!accs.length) { gitState = { loading: false, items: [], errors: {}, at: 0 }; return push() }
  if (gitBusy || (force && Date.now() - gitLast < 5000)) return // a button pressed twice, or a read already under way
  gitBusy = true; gitLast = Date.now(); gitState.loading = true; push()
  const errors = {}, items = []
  await Promise.all(accs.map(async a => {
    const token = decrypt(a.token), r = token ? await git.fetchItems({ kind: a.kind, host: a.host, token }) : { error: 'invalid' }
    if (r.error) errors[a.id] = r.error; else { a.login = r.login; items.push(...r.items.map(i => ({ ...i, account: a.id, source: a.kind }))) }
  }))
  const kept = accs.filter(a => errors[a.id]).flatMap(a => gitState.items.filter(i => i.account === a.id)) // an account that failed keeps what it showed last time
  gitState = { loading: false, items: [...items, ...kept].sort((x, y) => git.rank(x) - git.rank(y) || new Date(y.at) - new Date(x.at)), errors, at: Date.now() }
  gitBusy = false; store.save('git', gitAccounts()); push()
}
const gitText = { invalid: 'This token was refused: check it is right and has not expired.', forbidden: 'This token lacks the permissions to read your data.', offline: 'No connection: check your network and try again.', timeout: 'The service took too long to answer: try again.' }
async function gitAdd({ id, kind, host, token }) { // the token is checked against the service before it is kept; with an id it replaces the token of that account (reconnect)
  token = String(token || '').trim(); kind = git.KINDS.includes(kind) ? kind : null
  const base = kind && git.normalizeHost(kind, host, TEST)
  if (!kind || !base) return { error: 'This address doesn’t look right: use something like https://gitlab.example.com.' }
  if (!/^\S{10,}$/.test(token)) return { error: 'Paste a personal access token (no spaces).' }
  if (!safeStorage.isEncryptionAvailable()) return { error: 'This system can’t encrypt the token, so Heliarc won’t keep it.' }
  const r = await git.fetchItems({ kind, host: base, token }); if (r.error) return { error: gitText[r.error] || r.error }
  const old = gitAccounts().find(a => a.id === id || a.kind === kind && a.host === base && a.login === r.login), enc = safeStorage.encryptString(token).toString('base64')
  const acc = old || { id: Date.now().toString(36), kind, host: base }
  Object.assign(acc, { login: r.login, token: enc }); if (!old) gitAccounts().push(acc)
  delete gitState.errors[acc.id] // the row stops saying "expired" now, not when the next read ends
  store.save('git', gitAccounts()); gitRefresh(); return { ok: true, login: r.login }
}
const askSend = () => { if (!askUi || askUi.webContents.isDestroyed()) return; const { ctl, confirm, ...r } = askRun || {}; askUi.webContents.send('ask', askRun && { ...r, confirm: confirm && { label: confirm.label, site: confirm.site, what: confirm.what } }); layout() } // only what the card shows: a function (ctl, confirm.resolve) cannot cross to the screen
const askEnd = patch => { if (!askRun || askRun.status === 'done' || askRun.status === 'error') return; Object.assign(askRun, { confirm: null }, patch); askSend() }
function askConfirm({ label, site, what }) { // the click would send, pay, delete or publish: nothing happens until the user says so (no answer in 2 minutes = no)
  const saved = what === 'script' && settings.sitePerms[site]?.assistantScript; if (typeof saved === 'boolean') return Promise.resolve(saved) // "Always allow" scripts on this site, or Block / Ask again set in Settings, site permissions
  return new Promise(resolve => {
    const done = ok => { clearTimeout(timer); if (ok === 'always') { (settings.sitePerms[site] ??= {}).assistantScript = true; push() } if (askRun?.confirm?.resolve === done) { askRun.confirm = null; askRun.status = 'run'; askSend() } resolve(!!ok) }
    const timer = setTimeout(() => done(false), 120000)
    askRun.confirm = { label, site, what, resolve: done }; askRun.status = 'confirm'; askSend()
  })
}
let askHistory = [] // the conversation so far as plain text ({ role, content }): kept while the card is open, so a follow-up knows what was said
const askHere = () => { // the page the user is looking at, told to Claude with each question. The Private space is never described
  const t = cur(); if (!t) return {}
  if (SPACES[t.space].private) return { text: 'the Private space, which you cannot see' }
  const clean = (s, n) => String(s || '').replace(/[\r\n[\]]+/g, ' ').trim().slice(0, n)
  return { text: `“${clean(t.title, 150)}” ${clean(t.url, 300) || 'blank tab'} (tab ${t.id}, space ${SPACES[t.space].name})`, site: t.url && privacy.host(t.url) }
}
async function askStart(question, follow) { // follow: continues the conversation of the open card; otherwise a new one starts
  question = String(question || '').trim().slice(0, 1000); if (!question || askRun?.status === 'run' || askRun?.status === 'confirm') return
  const cfg = assistantCfg(); if (!settings.assistant || !cfg.key) return openPanel('settings')
  if (!follow) askHistory = []
  const here = askHere()
  closeCmd(); const ctl = new AbortController(); askRun = { q: question, page: here.site, steps: [], status: 'run', text: '', error: null, confirm: null, ctl }
  askUi.setVisible(true); stack(); askSend()
  const run = askRun, [a, b] = InMemoryTransport.createLinkedPair(), server = mcpLib.build(mcpHost, { confirm: askConfirm }), client = new McpClient({ name: 'heliarc-assistant', version: app.getVersion() })
  try {
    await Promise.all([server.connect(b), client.connect(a)])
    const r = await assistant.ask({ apiKey: cfg.key, model: assistant.MODELS[cfg.model], question, history: askHistory, here: here.text, mcp: client, signal: ctl.signal,
      onEvent: e => { if (askRun !== run) return; const i = run.steps.findIndex(x => x.id === e.id); i < 0 ? run.steps.push({ id: e.id, name: e.name, input: e.input, state: e.state }) : Object.assign(run.steps[i], { state: e.state }); askSend() } })
    if (askRun === run) askHistory = [...askHistory, { role: 'user', content: r.prompt }, { role: 'assistant', content: r.text || 'Done.' }].slice(-20)
    askEnd({ status: 'done', text: r.text || 'Done.' })
  } catch (e) { askEnd({ status: 'error', error: ctl.signal.aborted ? 'Stopped.' : assistant.friendly(e) }) }
  finally { run.confirm?.resolve(false); client.close().catch(() => {}); server.close().catch(() => {}) }
}
const askClose = () => { if (askRun?.status === 'run' || askRun?.status === 'confirm') { askRun.ctl.abort(); askRun.confirm?.resolve(false) } askRun = null; askHistory = []; askUi.setVisible(false); (peek?.view || cur()?.view)?.webContents.focus() }

// Missions: a long task Claude carries out on its own until it is really done (lib/mission.js), followed in a panel right of the page (ui/mission.html).
// Same browser tools as "Ask Heliarc", in-process; "always accept" answers the clicks itself, except paying, ordering or deleting an account.
let missions = null, missionOpen = false, missionSel = null
const missionShown = () => missionOpen && !!missionUi && !fsTab
const showMission = id => { missionSel = id ?? null; missionOpen = true; filterOpen = false; refresh(); missionSend(); missionUi.webContents.focus() }
const missionSend = () => { if (missionUi && !missionUi.webContents.isDestroyed()) missionUi.webContents.send('missions', { list: missions.list(), sel: missionSel }) }
function missionsInit() {
  missions = require('./lib/mission').create({
    store, dir: path.join(app.getPath('userData'), 'mission-files'), key: () => assistantCfg().key, here: () => askHere().text,
    connect: async confirm => {
      const [a, b] = InMemoryTransport.createLinkedPair(), server = mcpLib.build(mcpHost, { confirm }), client = new McpClient({ name: 'heliarc-mission', version: app.getVersion() })
      await Promise.all([server.connect(b), client.connect(a)])
      return { client, close: () => { client.close().catch(() => {}); server.close().catch(() => {}) } }
    },
    onChange: () => { missionSend(); pushSoon() },
    notify: (title, body) => { if (!win?.isFocused()) new (require('electron').Notification)({ title, body: String(body).slice(0, 200) }).show() },
  })
}
function missionNew(goal) { // from the command bar: the launch form opens with what was typed, and Claude writes how it will know it's done
  goal = String(goal || '').trim(); if (!goal) return
  if (!settings.assistant || !assistantCfg().key) return openPanel('settings')
  closeCmd(); missionSel = missions.draft(goal).id; missionOpen = true; filterOpen = false; refresh(); missionSend(); missionUi.webContents.focus()
}

// Filters: what the user doesn't want to see, in their own words (lib/filters.js judges, tabpreload.js hides, ui/filters.html is the panel, right of the page).
// A filter: { id, text, hide, keep (its definition), sites, level, pics, on, ex: { post id: { text, hide } } (the user's corrections) }. The one being tried is filterTry: nothing is hidden until it is saved.
let filterOpen = false, filterTry = null, filterUndo = null, filterErr = null, filterAt = '' // filterTry: { tab, site, f, busy, seen }
const filterShown = () => filterOpen && !!filterUi && !fsTab
const filterSite = url => /^https?:/.test(url || '') ? filters.siteOf(hostOf(url)) : ''
const filterKey = () => decrypt(jevCfg().key || '')
const filterRules = (site, skip) => settings.filters.filter(f => f.on && f.id !== skip && f.sites.includes(site))
const filterState = (t, url = t?.url) => { // what the page of this tab must do
  const site = !t || SPACES[t.space]?.private ? '' : filterSite(url), draft = filterTry?.tab === t?.id && filterTry?.site === site && !filterTry.busy ? filterTry.f : null, rules = site && jevCfg().key ? filterRules(site, draft?.id) : []
  return { v: t?.fv || 0, watch: !!rules.length, look: !!site && filterShown() && t === cur(), preview: !!site && !!draft, pics: [...rules, draft].some(f => f?.pics) }
}
const filterTell = t => { if (t?.view && !t.view.webContents.isDestroyed()) { t.fv = (t.fv || 0) + 1; t.view.webContents.send('filter:update', filterState(t)) } }
const filterBadge = () => { const t = cur(), site = t && !SPACES[t.space].private ? filterSite(t.url) : ''; return site ? { open: filterShown(), n: t.filt?.hits.length || 0, word: filterWord(site) } : null }
const filterWord = site => ({ 'youtube.com': 'video', 'instagram.com': 'post', 'x.com': 'post', 'reddit.com': 'post' }[site] || 'item')
function filterSync() { // called on every push: another tab or another site ends the preview, and the page in front learns that the panel looks at it
  const t = cur(), at = filterShown() && t ? t.id + '|' + filterSite(t.url) : ''
  if (filterTry && (filterTry.tab !== t?.id || filterTry.site !== filterSite(t.url))) { const old = byId(filterTry.tab); filterTry = null; filterTell(old) }
  if (at !== filterAt) { const old = byId(+filterAt.split('|')[0]); filterAt = at; filterErr = null; if (old && old !== t) filterTell(old); filterTell(t) }
  filterSend()
}
function filterSend() {
  if (!filterUi || filterUi.webContents.isDestroyed() || !filterShown()) return
  const t = cur(), priv = !!t && SPACES[t.space].private, site = t && !priv ? filterSite(t.url) : '', r = t?.filt, p = filterTry
  filterUi.webContents.send('filters', { site, name: filters.SITES[site] || site, word: filterWord(site), known: site in filters.SITES, priv, n: r?.n ?? null, ideas: filters.ideas(site), names: filters.SITES,
    hasKey: !!jevCfg().key, canEncrypt: safeStorage.isEncryptionAvailable(), hasClaude: !!assistantCfgRaw().key, error: filterErr || (r?.failed && filters.status()) || null, undo: filterUndo?.what || null,
    filters: settings.filters.map(f => ({ id: f.id, text: f.text, sites: f.sites, on: f.on, hits: f.on && f.sites.includes(site) ? (r?.hits || []).filter(x => x.by.includes(f.id)).map(x => ({ h: x.h, text: x.text })) : [] })),
    draft: p && { id: p.f.id, text: p.f.text, level: p.f.level, pics: p.f.pics, sites: p.f.sites, hide: p.f.hide, keep: p.f.keep, plain: !!p.f.plain, fixed: Object.keys(p.f.ex).length, ready: !!p.seen, busy: p.busy || !p.seen || !!r?.pending, marks: r?.marks || 0, judged: r?.judged || 0, left: r?.priv || 0 } })
}
const filterSave = list => { settings.filters = list; tabs.forEach(filterTell); push() } // every open page follows
const filterKeepOld = what => { filterUndo = { what, list: structuredClone(settings.filters) } }
async function filterStart({ id, text }) { // "Try it on this page": the definition first, then the page marks what would go
  const t = cur(), site = t && filterSite(t.url), old = settings.filters.find(f => f.id === id); text = filters.clip(text, 300); if (!text || !site || SPACES[t.space].private || !jevCfg().key) return
  filterErr = null; filterUndo = null; filters.retry()
  const same = old && old.text === text, f = { level: 'balanced', pics: site === 'instagram.com', sites: [site], ex: {}, ...(old && structuredClone(old)), id: old?.id, text }, mine = filterTry = { tab: t.id, site, f, busy: !same, seen: false }
  if (!f.sites.includes(site)) f.sites.push(site)
  if (!same) { filterSend(); const d = await filters.define(text, assistantCfg().key); if (filterTry !== mine) return; delete f.plain; Object.assign(f, d); mine.busy = false }
  if (t.filt) t.filt.pending = true; filterTell(t); filterSend()
  setTimeout(() => { if (filterTry === mine && !mine.seen) filterFail(filters.status() || 'This page took too long') }, 25000)
}
const filterFail = why => { const t = byId(filterTry?.tab); filterTry = null; filterErr = why; filterTell(t); filterSend() }
const filterEnd = () => { const t = byId(filterTry?.tab); filterTry = null; filterTell(t); filterSend() }
function filterKeep() { // "Turn on"
  if (!filterTry || filterTry.busy) return
  const { f } = filterTry, n = cur()?.filt?.marks || 0, old = settings.filters; filterTry = null; filterKeepOld({ kind: 'on', n }); filterSave([{ ...f, id: f.id || require('crypto').randomUUID().slice(0, 8), on: true }, ...old.filter(x => x.id !== f.id)])
}
function filterFix(h) { // the button on a post of the preview: keep it, hide it too, or take the correction back. The filter learns from it: its definition gets the post as an example
  const t = byId(filterTry?.tab), p = t?.filt?.posts?.get(h); if (!p || !filterTry) return
  const ex = filterTry.f.ex; if (ex[h]) delete ex[h]; else { ex[h] = { text: p.text, hide: !p.mark }; for (const k of Object.keys(ex).slice(0, -60)) delete ex[k] }
  filterTell(t); filterSend()
}
async function filterJudge(wc, posts) { // null: no filter here, the page stops asking. Never for the Private space, which keeps nothing
  const t = pageOf(wc), site = filterSite(wc.getURL()), key = filterKey(); if (!t || !site || !key || SPACES[t.space]?.private || !Array.isArray(posts)) return null
  const draft = filterTry?.tab === t.id && filterTry.site === site && !filterTry.busy ? filterTry.f : null, rules = filterRules(site, draft?.id); if (!rules.length && !draft) return null
  return Promise.all(posts.slice(0, 40).map(async x => {
    const text = filters.clip(x?.text, 300), url = typeof x?.pic === 'string' ? x.pic.slice(0, 4000) : '', h = filters.hash(text + '|' + url.split('?')[0]), needed = f => !f.ex?.[h]
    const open = ![...rules, draft].some(f => f && needed(f)) || (!x?.secret && (site !== 'instagram.com' || /^\/explore\//.test(new URL(wc.getURL()).pathname) || await filters.isPublic({ code: String(x?.code || ''), who: String(x?.who || '') })))
    if (!open) return { h, priv: true } // a private account's post is never sent, so it stays
    const clip = typeof x?.gif === 'string' ? x.gif.slice(0, 4000) : '', post = { id: h, text, hasPic: !!(url || clip), moves: !!clip || /\.gif$/i.test(url.split('?')[0]), picture: async () => (clip && await filterPic(clip, wc)) || (url ? filterPic(url, wc) : null) }, test = async f => f.ex?.[h] ? +f.ex[h].hide : filters.score(key, f, post).then(s => s === null ? null : +(s >= filters.LEVELS[f.level]))
    const [by, mark] = await Promise.all([Promise.all(rules.map(async f => [f.id, await test(f)])), draft ? test(draft) : 0]), out = { h, hide: by.some(([, s]) => s), by: by.filter(([, s]) => s).map(([id]) => id), mark: !!mark, fixed: !!draft?.ex[h], wait: mark === null || by.some(([, s]) => s === null) }
    if (t.filt) { const m = t.filt.posts ??= new Map(); if (m.size > 2000) m.clear(); m.set(h, { text, mark: out.mark }) }
    return out
  }))
}
const filterPics = new Map() // picture address -> promise of its small JPEGs (base64): one, or three moments of a GIF; or null. The last hundred, for the next filter or correction
function filterPic(url, wc) {
  const id = url.split('?')[0] + (/[?&]format=mp4\b/.test(url) ? '#clip' : ''); if (filterPics.has(id)) return filterPics.get(id)
  const get = async () => {
    const u = new URL(url), page = new URL(wc.getURL()); if (u.origin !== page.origin && (u.protocol !== 'https:' || !/\.[a-z]{2,}$/i.test(u.hostname) || /\.(local|internal|lan|home)$/i.test(u.hostname))) return null // a page must not make Heliarc read a device of the local network
    const r = await wc.session.fetch(url, { credentials: 'omit', redirect: 'error', headers: { Accept: 'image/jpeg,image/png,image/*,video/mp4' }, signal: AbortSignal.timeout(8000) }); const type = (r.headers.get('content-type') || '').split(';')[0].trim(), gif = type === 'image/gif'; if (!r.ok || !/^(image\/[\w.+-]+|video\/mp4)$/.test(type) || (!gif && +r.headers.get('content-length') > 8e6)) return null
    const parts = []; let size = 0; for await (const p of r.body) { parts.push(p); size += p.length; if (size > 8e6) { if (!gif) return null; break } } // a long GIF: its first 8 MB hold enough moments
    const b = Buffer.concat(parts); if (!b.length) return null
    return Promise.race([filterUi.webContents.executeJavaScript(`toJpegs("${b.toString('base64')}", "${type}")`), new Promise(res => setTimeout(() => res(null), 10000))]) // decoded and shrunk in the panel's own page: any format the browser knows
  }
  const p = get().catch(() => null); filterPics.set(id, p); p.then(x => { if (!x) filterPics.delete(id) }); if (filterPics.size > 100) filterPics.delete(filterPics.keys().next().value)
  return p
}

let ready
const whenReady = new Promise(r => { ready = r })
app.setName('Heliarc')
app.commandLine.appendSwitch('disable-features', 'Prerender2,NoStatePrefetch,NetworkPrediction,FedCm') // no speculative page loading; no FedCM: Electron has no account chooser to show, so "Sign in with Google" did nothing. Without it Google opens its usual sign-in window
const gotLock = TEST || app.requestSingleInstanceLock()
if (!gotLock) app.quit()
const toUser = u => { const [exe, args] = [process.execPath, app.isPackaged ? [] : [app.getAppPath()]]; require('child_process').spawn(exe, [...args, u], { detached: true, stdio: 'ignore' }).unref() } // headless: a link meant for the user goes to the user's Heliarc
app.on('second-instance', (_, argv) => !HEADLESS && whenReady.then(() => { const u = urlArg(argv); u ? openExternal(u) : (win.show(), win.focus()) }))
app.on('open-url', (e, u) => { e.preventDefault(); HEADLESS ? toUser(u) : whenReady.then(() => openExternal(u)) })
app.on('open-file', (e, f) => { e.preventDefault(); const u = require('url').pathToFileURL(f).href; HEADLESS ? toUser(u) : whenReady.then(() => openExternal(u)) }) // macOS: a file opened with Heliarc, or dropped on its icon
let cleaned = false, clearing = false
const dropRecords = () => { history = []; downloads = []; store.save('history', history); store.save('downloads', downloads); store.flushAll() } // on disk right away: the exit may come before the slower cleaning is done
const clearAll = () => { dropRecords(); return Promise.all(SPACES.map(s => wipe(session.fromPartition(s.own)))) } // every profile, the ones set aside by a shared space too
app.on('before-quit', e => { // "clear everything when I quit": cookies, logins, caches, history, download list
  if (clearing) return e.preventDefault() // closing the window with the X asks to quit twice: the second must not end the app before the cleaning is done
  if (installing || !settings.clearOnQuit || cleaned) return store.flushAll()
  e.preventDefault(); cleaned = clearing = true
  clearAll().then(() => { clearing = false; app.quit() })
})

app.whenReady().then(async () => {
  if (!gotLock) return // another instance is running: it handles this launch
  await components?.whenReady() // Widevine DRM (castlabs Electron): TF1+, Netflix, Disney+ …
  if (process.platform === 'darwin' && !HEADLESS) app.dock?.setIcon(ICON)
  if (process.platform === 'darwin' && app.isPackaged) app.configureWebAuthn({ touchID: { keychainAccessGroup: 'D7F9KXB7PH.app.heliarc.browser.webauthn', promptReason: 'sign in to $1' } }) // passkeys with Touch ID, kept in this Mac's keychain (needs the signed build: scripts/entitlements-app.plist)
  const saved = store.load('session', {})
  settings = { ...structuredClone(DEFAULTS), ...saved.settings, ...(!saved.settings && { spaces: { 1: { shared: true }, 2: { shared: true } } }) } // a new install: Work and Fun share Home's profile, as in Arc; an existing one keeps its profiles until the user shares them
  if (HEADLESS) Object.assign(settings, { mcp: true, autoPip: false, autoUpdateCheck: false, clearOnQuit: false }) // driven by an assistant: nothing pops up, nothing updates itself
  const bait = { 'youtube.com': settings.baitYoutube, 'reddit.com': settings.baitReddit, 'x.com': settings.baitX } // the clickbait filter of 0.5.12 becomes an ordinary filter
  if (Object.values(bait).some(Boolean)) { settings.filters = [{ id: 'bait', text: 'Clickbait and ragebait', ...await filters.define('Clickbait and ragebait'), sites: Object.keys(bait).filter(s => bait[s]), level: 'balanced', pics: false, on: true, ex: {} }, ...settings.filters]; store.save('bait', {}) }
  for (const k of ['baitYoutube', 'baitReddit', 'baitX']) delete settings[k]
  for (const [i, o] of Object.entries(settings.spaces)) if (SPACES[i] && !SPACES[i].private) { Object.assign(SPACES[i], o); shareSpace(SPACES[i], o.shared) } history = store.load('history', []); vault = store.load('vault', []); profile = store.load('profile', {})
  downloads = store.load('downloads', []).map(d => d.state === 'progressing' || d.state === 'paused' ? { ...d, state: 'interrupted' } : d)
  win = new BaseWindow({ width: 1280, height: HEADLESS ? 800 : 820, show: !HEADLESS, title: 'Heliarc', icon: ICON, backgroundColor: '#2a2a33', ...(HEADLESS ? HIDDEN : process.platform === 'darwin' && { titleBarStyle: 'hidden', trafficLightPosition: { x: 16, y: 16 } }) })
  const MAC = process.platform === 'darwin' // Electron's default menu: the same, except Cmd+W. Its "Close Window" took the keys whenever no page had the focus (Cmd+W pressed fast, the next tab not focused yet) and closed Heliarc
  Menu.setApplicationMenu(Menu.buildFromTemplate([...(MAC ? [{ role: 'appMenu' }] : []), { role: 'fileMenu', submenu: [{ label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: (_, w) => w && w !== win ? w.close() : RUN.closeTab() }, MAC ? { role: 'close', accelerator: 'CmdOrCtrl+Shift+W' } : { role: 'quit' }] }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu', submenu: [{ role: 'minimize' }, { role: 'zoom' }, ...(MAC ? [{ type: 'separator' }, { role: 'front' }] : [])] }]))
  if (HEADLESS) { win.setIgnoreMouseEvents(true); win.showInactive() } // a hidden window draws nothing (no click, no screenshot): this one is shown, but fully transparent, never in front, never focused, and lets the mouse through
  const prefs = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true }
  const overlay = (file, visible = false) => {
    const v = new WebContentsView({ webPreferences: prefs }); lockScreen(v.webContents)
    v.setBackgroundColor('#00000000'); v.setVisible(visible); win.contentView.addChildView(v)
    v.webContents.loadFile('ui/' + file); v.webContents.on('before-input-event', shortcut)
    if (TEST) v.webContents.on('console-message', d => console.warn(`[${file}]`, d.level, d.message, d.sourceId?.split('/').pop() + ':' + d.lineNumber))
    return v
  }
  ElectronChromeExtensions.handleCRXProtocol(session.defaultSession) // extension icons in <browser-action-list>
  ui = new WebContentsView({ webPreferences: { ...prefs, sandbox: false } }); lockScreen(ui.webContents) // not sandboxed: its preload loads the extension toolbar element
  win.contentView.addChildView(ui); ui.webContents.loadFile('ui/arc.html'); const uaReady = readUaMeta(ui.webContents); ui.webContents.on('before-input-event', shortcut)
  peekUi = overlay('peek.html'); edge = overlay('edge.html'); find = overlay('find.html'); panel = overlay('panel.html'); cmd = overlay('cmdbar.html'); hungUi = overlay('hung.html'); askUi = overlay('ask.html'); missionUi = overlay('mission.html'); filterUi = overlay('filters.html'); missionsInit()
  // the sidebar of the previous session shows at once; the page of the active tab loads once extensions and the ad blocker are ready (below)
  nextId = Math.max(1, ...(saved.tabs || []).map(t => t.id + 1), ...(saved.folders || []).map(f => f.id + 1), ...downloads.map(d => d.id + 1), ...vault.map(v => v.id + 1))
  folders = saved.folders || []; archive = saved.archive || []; sidebar = saved.sidebar !== false; space = SPACES[saved.space] ? saved.space : 0
  tabs = (HEADLESS ? [] : saved.tabs || []).filter(t => SPACES[t.space]).map(t => ({ title: 'New tab', url: '', icon: null, muted: false, pinned: false, fav: false, folder: null, last: Date.now(), ...t, home: t.home ?? (t.pinned || t.folder ? t.url : undefined), view: null, loading: false, asleep: true, error: null }))
  active = byId(saved.active)?.id ?? tabs[0]?.id ?? null; if (cur()) cur().loading = true
  edge.setVisible(!sidebar); layout()
  win.on('resize', layout)
  win.on('enter-full-screen', layout); win.on('leave-full-screen', layout) // the page follows the window
  win.on('closed', () => app.quit())
  win.on('session-end', () => { if (settings.clearOnQuit) dropRecords() }) // Windows shutdown or log-off: no before-quit then, and no time for more than this
  const privacyReady = setupPrivacy().catch(e => console.warn('privacy setup:', e.message)) // runs while the handlers below register; awaited before the first page loads

  const h = (n, f) => ipcMain.handle(n, (_, ...a) => restored || ['ready', 'authInfo', 'authDone'].includes(n) ? f(...a) : undefined) // until the session is back, only the UI asking for the state and the sign-in window (a proxy can ask before) are answered
  h('new', () => openCmd('new')); h('edit', () => openCmd('edit')); h('closeCmd', closeCmd)
  h('activate', activate); h('close', userClose); h('sleep', sleep); h('space', switchSpace); h('mute', mute)
  h('go', input => { go(input); closeCmd() }); h('open', input => { newTab(input); closeCmd() }) // the command bar hands the keyboard to the page it just opened or moved to, not to the one before
  h('pin', id => { const t = byId(id); if (t) toFavOrBack(t, t.pinned ? 'list' : 'pinned') })
  h('back', () => cur()?.view?.webContents.navigationHistory.goBack())
  h('fwd', () => cur()?.view?.webContents.navigationHistory.goForward())
  h('reload', () => cur()?.view?.webContents.reload())
  h('ready', push)
  h('hungAct', act => { const t = hungTab; endHung(); if (act === 'reload' && t?.view && !t.view.webContents.isDestroyed()) { t.reviving = true; t.view.webContents.forcefullyCrashRenderer() } })
  h('ctx', tabMenu); h('ctxSide', sideMenu)
  h('move', (id, zone, fid, idx) => { const t = byId(id); t && toFavOrBack(t, zone, fid, idx) })
  h('newFolder', newFolder); h('delFolder', delFolder); h('undoFolder', restoreFolder)
  h('renameFolder', (fid, name) => { const f = folders.find(x => x.id === fid); if (f && name.trim()) { f.name = name.trim(); push() } })
  h('toggleFolder', fid => { const f = folders.find(x => x.id === fid); if (f) { f.open = !f.open; push() } })
  h('toggleSidebar', toggleSidebar); h('reveal', () => reveal(true)); h('unreveal', () => reveal(false))
  h('split', toggleSplit); h('zoomReset', () => zoom(0))
  h('openPanel', openPanel); h('closePanel', closePanel); h('recording', v => { recording = v })
  h('findText', (text, forward = true, next = false) => {
    findText = text; const wc = cur()?.view?.webContents; if (!wc) return
    // never pass findNext:false: Electron then drops the result event
    text ? wc.findInPage(text, next ? { forward, findNext: true } : { forward }) : (wc.stopFindInPage('clearSelection'), find.webContents.send('found', { active: 0, total: 0 }))
  })
  h('findClose', closeFind); h('comboOf', keys.combo)
  h('peekToTab', () => { if (!peek) return; const u = realUrl(peek.view.webContents, peek), sp = peek.space; closePeek(); newTab(u, sp) }); h('peekClose', closePeek)
  h('littleToMain', moveLittle)
  h('mediaToggle', mediaToggle)
  h('mediaGo', () => mediaTab && activate(mediaTab))
  // library
  h('restoreArchive', i => { const a = archive.splice(i, 1)[0]; if (a) newTab(a.url, a.space); push() })
  h('clearArchive', () => { archive = []; push() })
  h('openFile', id => { const d = downloads.find(x => x.id === id); return d && shell.openPath(d.path) })
  h('showFile', id => { const d = downloads.find(x => x.id === id); d && shell.showItemInFolder(d.path) })
  h('cancelDownload', id => { dls.get(id)?.cancel() })
  h('retryDownload', id => { // start the same download again, from the same kind of tab (a Private one for a Private download)
    const d = downloads.find(x => x.id === id), t = d && [cur(), ...tabs].find(x => x?.view && (d.private ? x.space === PRIVATE : !SPACES[x.space].private))
    if (!t) return { error: d?.private ? 'Open a Private tab to try this download again.' : 'Open a tab to try this download again.' }
    downloads = downloads.filter(x => x !== d); saveDownloads(); t.view.webContents.downloadURL(d.url); push()
  })
  h('delDownload', id => { downloads = downloads.filter(d => d.id !== id); saveDownloads(); push() })
  h('clearDownloads', () => { downloads = downloads.filter(d => d.state === 'progressing'); saveDownloads(); push() })
  // history, passwords, profile
  h('bangList', () => bangs.list(settings.bangs))
  h('history', q => history.filter(x => !q || (x.title + ' ' + x.url).toLowerCase().includes(q.toLowerCase())).slice(0, 300))
  h('delHistory', at => { history = history.filter(x => x.at !== at); store.save('history', history) })
  h('clearHistory', () => { history = []; store.save('history', history) })
  h('passwords', () => vault.map(({ id, origin, user }) => ({ id, origin, user })))
  h('delPassword', id => { vault = vault.filter(v => v.id !== id); store.save('vault', vault) })
  h('profile', () => profile)
  h('setProfile', p => { profile = { ...p, name: [p.first, p.last].filter(Boolean).join(' ') }; store.save('profile', profile) })
  h('pwSave', () => { if (pwPending) { savePw(pwPending); pwPending = null; push() } })
  h('allowPw', origin => { settings.pwNever = settings.pwNever.filter(x => x !== origin); push() })
  h('pwOfferAgain', () => { delete settings.extPrivacy.passwordSavingEnabled; push() }) // take the offer to save passwords back from the extension that switched it off
  h('pwNever', () => { if (pwPending) { if (!settings.pwNever.includes(pwPending.origin)) settings.pwNever.push(pwPending.origin); pwPending = null; push() } })
  h('pwDismiss', () => { pwPending = null; push() })
  h('extensions', () => [...ext.list(extSessions()[0]), ...ext.failures().map(f => ({ ...f, failed: true }))])
  h('retryExtension', async id => { const ok = await ext.retry(id, extSessions()); push(); refreshExts(); return { ok } })
  h('installExtension', installExtension)
  h('removeExtension', async id => { await ext.remove(id, extSessions()); for (const k of Object.keys(settings.extPrivacy)) if (settings.extPrivacy[k].id === id) delete settings.extPrivacy[k]; push(); refreshExts() }) // what the extension had switched off comes back with its removal
  // settings
  h('setSetting', (k, v) => {
    if (k === 'adblockList') { if (Object.hasOwn(LISTS, v)) { settings[k] = v; loadBlocker() } return } // loadBlocker pushes by itself
    if (k === 'antiAdblock') { settings.antiAdblock = !!v; loadBlocker(); return } // loadBlocker pushes by itself
    if (k === 'mcp') { settings.mcp = !!v; mcpSync(); return }
    const plain = ['assistant', 'archiveHours', 'autoPip', 'skipSponsors', 'littleExternal', 'blockThirdPartyCookies', 'httpsOnly', 'webrtcProtect', 'fingerprint', 'clearOnQuit', 'autoUpdateCheck'].includes(k)
    if (!plain && !(k === 'searchEngine' && Object.hasOwn(bangs.ENGINES, v)) && !(k === 'sidebarSide' && (v === 'left' || v === 'right'))) return
    settings[k] = v
    if (k === 'sidebarSide') layout()
    if (k === 'fingerprint') { spaceSessions().forEach(applyUserAgent); webContents.getAllWebContents().filter(w => w.heliarcIdentity).forEach(chromeIdentity) }
    push()
  })
  h('addRoute', (host, sp) => { host = hostOf('https://' + host.trim().replace(/^https?:\/\//i, '')); if (host && SPACES[sp] && !SPACES[sp].private) setRoute(host, sp) })
  h('editSpace', (i, o) => { // rename a space, pick its icon and colours; the Private space stays as it is
    const sp = SPACES[i]; if (!sp || sp.private || !o) return
    const edit = { ...(typeof o.name === 'string' && o.name.trim() && { name: o.name.trim().slice(0, 20) }), ...(/^[a-z0-9-]{1,30}$/.test(o.icon) && { icon: o.icon }), ...(/^#[0-9a-f]{6}$/i.test(o.c1) && { c1: o.c1 }), ...(/^#[0-9a-f]{6}$/i.test(o.c2) && { c2: o.c2 }) }
    Object.assign(sp, edit); settings.spaces = { ...settings.spaces, [i]: { ...settings.spaces[i], ...edit } }; push()
  })
  h('shareSpace', async (i, shared) => { // a space uses Home's profile, or its own again: its extensions follow, and its open tabs reload in the profile it now uses
    const sp = SPACES[i]; if (!sp || sp.private || i === 0 || !!shared === !!sp.shared) return
    const before = session.fromPartition(sp.partition); shareSpace(sp, shared); settings.spaces = { ...settings.spaces, [i]: { ...settings.spaces[i], shared: sp.shared } }
    const now = session.fromPartition(sp.partition); setupSession(now)
    if (!now.extensions.getAllExtensions().length) await ext.loadInstalled([now]) // its own profile wasn't running: its extensions start now
    if (!spaceSessions().includes(before)) for (const e of before.extensions.getAllExtensions()) before.extensions.removeExtension(e.id) // no space uses that profile any more: its extensions stop
    const mine = tabs.filter(t => t.space === i && t.view), front = mine.find(t => isShown(t.id))
    for (const t of mine) sleep(t.id, true)
    if (front) activate(front.id)
    push(); refreshExts()
  })
  h('addBang', (trigger, url) => { // a bang is "!trigger some words" -> the URL, where %s stands for the words
    trigger = String(trigger).trim().replace(/^!/, '').toLowerCase(); url = String(url).trim()
    if (!/^\w{1,12}$/.test(trigger)) return { error: 'The shortcut is one short word, like “npm”.' }
    if (!/^https?:\/\/\S+$/.test(url) || !url.includes('%s')) return { error: 'The address must start with https:// and contain %s where the search goes.' }
    try { new URL(url.replace('%s', 'x')) } catch { return { error: 'This address is not valid.' } }
    settings.bangs = [...settings.bangs.filter(x => x.trigger !== trigger), { trigger, url }]; push(); return { ok: true }
  })
  h('delBang', trigger => { settings.bangs = settings.bangs.filter(x => x.trigger !== trigger); push() })
  h('setSitePerm', (host, perm, value) => { const s = settings.sitePerms[host]; if (!s || !(PERMS[perm] || perm.startsWith('open:'))) return; value === null ? delete s[perm] : (s[perm] = !!value); if (!Object.keys(s).length) delete settings.sitePerms[host]; push() })
  h('importDetect', () => importers.detect().map(({ id, name, history, bookmarks, passwords }) => ({ id, name, history: !!history, bookmarks: !!bookmarks, passwords: !!passwords })))
  h('importRun', async (id, what) => {
    if (what !== 'passwords') return attempt(() => what === 'history' ? addHistory(importers.history(id)) : addBookmarks(importers.bookmarks(id), importers.BROWSERS[id].name))
    try { // the browser's key may need the user's OK first (macOS keychain), so this waits
      const { list, skipped, failed } = await importers.browserPasswords(id), r = addPasswords(list)
      return r.error ? r : { text: `${r.text}${skipped ? ` ${skipped} more can only be read by ${importers.BROWSERS[id].name} itself: export them as a CSV from its settings and import the file.` : ''}${failed ? ` ${failed} couldn’t be decrypted and were left out.` : ''}` }
    } catch (e) { return importError(e) }
  })
  h('importFile', async what => {
    const filters = { bookmarks: [{ name: 'Bookmarks', extensions: ['html', 'htm', 'json', 'sqlite'] }], passwords: [{ name: 'Passwords (CSV)', extensions: ['csv'] }], safari: [{ name: 'Safari history', extensions: ['db'] }] }[what]
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters }); if (r.canceled) return { canceled: true }
    const file = r.filePaths[0]
    return attempt(() => what === 'passwords' ? addPasswords(importers.passwords(fs.readFileSync(file, 'utf8'))) : what === 'safari' ? addHistory(importers.history('safari', file)) : addBookmarks(importers.bookmarks('file', file), 'Imported file'))
  })
  h('installUpdate', async () => { if (settings.clearOnQuit) await clearAll(); installing = true; try { autoUpdate?.install() } catch { installing = false } }) // the restart skips the cleaning of the quit, so it is done first
  h('authInfo', () => authCurrent?.info); h('authDone', r => authCurrent?.finish(r))
  h('checkUpdate', checkUpdate); h('openRelease', async () => { // the update feed can lag behind a fresh release: try the in-app update first, the release page is the way out
    if (!update) return
    if (autoUpdate && !updater) { updater = { state: 'downloading' }; push(); if (await autoUpdate.check()) return }
    if (update.url?.startsWith('https://github.com/mikedotJS/heliarc/')) newTab(update.url, SPACES[space].private ? 0 : space) // only our own release page, whatever the feed says; in a tab here, as the system may have no default browser to send it to
  })
  const siteChanged = host => { for (const x of tabs) if (x.view && privacy.host(x.url) === host) x.view.webContents.reload(); push() } // a page reloads so the change applies to it
  h('toggleSite', (kind, host) => { // turn one protection off (or back on) for a site: the current one, or the one named in Settings
    const f = SITE_OFF[kind], t = cur(), h = host || (t && privacy.host(t.url)); if (!f || !h) return
    settings[f] = settings[f].includes(h) ? settings[f].filter(x => x !== h) : [...settings[f], h]; siteChanged(h)
  })
  h('resetSite', host => { for (const f of Object.values(SITE_OFF)) settings[f] = settings[f].filter(x => x !== host); siteChanged(host) })
  h('blockSite', blockSite); h('unblockSite', unblock); h('pauseBlock', pauseBlock); h('resumeBlock', resumeBlock); h('blockSchedule', blockSchedule)
  setInterval(applyBlocks, 15e3) // schedules start and end on the minute
  h('delRoute', host => { settings.routes = settings.routes.filter(r => r.host !== host); push() })
  h('setShortcut', (action, c) => {
    if (!keys.ACTIONS[action]) return { error: 'Unknown action' }
    if (c === null) { delete settings.shortcuts[action]; push(); return { ok: true } }
    if (!keys.valid(c)) return { error: `Use ${process.platform === 'darwin' ? '⌘' : 'Ctrl'} or Alt with a key` }
    if (c === 'F12' && action !== 'devtools') return { error: 'F12 is reserved for developer tools' }
    const clash = Object.entries(keys.resolve(settings.shortcuts)).find(([a, k]) => k === c && a !== action)
    if (clash) return { error: `Already used by “${keys.ACTIONS[clash[0]][0]}”` }
    settings.shortcuts[action] = c; push(); return { ok: true }
  })
  const mission = (n, f) => h(n, (id, ...a) => { missionSel = id ?? missionSel; return f(id, ...a) }) // a button of the mission panel: the mission it shows
  h('missionReady', missionSend); h('missionClose', () => { missionOpen = false; refresh(); cur()?.view?.webContents.focus() }); h('missionNew', missionNew)
  mission('missionShow', () => missionSend()); mission('missionRedraft', id => missions.redraft(id)); mission('missionStart', (id, o) => missions.start(id, o)); mission('missionPause', id => missions.pause(id)); mission('missionAttach', (id, f) => missions.attach(id, f)); mission('missionDetach', (id, i) => missions.detach(id, i))
  mission('missionResume', (id, more) => missions.resume(id, more)); mission('missionStop', id => missions.stop(id)); mission('missionAnswer', (id, t) => missions.answer(id, t)); mission('missionInstruct', (id, t) => missions.instruct(id, t))
  mission('missionHide', id => { missions.hide(id); missionSel = null; missionSend() }); h('missionOpen', showMission)
  h('ask', askStart); h('askStop', () => askRun?.ctl.abort()); h('askClose', askClose); h('askConfirm', ok => askRun?.confirm?.resolve(ok === 'always' && askRun.confirm.what === 'script' ? 'always' : !!ok)); h('askSize', n => { askH = Math.max(60, Math.min(Math.round(+n) || 150, 520)); layout() })
  h('assistantInfo', () => ({ hasKey: !!assistantCfgRaw().key, model: assistantCfg().model, canEncrypt: safeStorage.isEncryptionAvailable() }))
  h('assistantModel', m => { if (assistant.MODELS[m]) { assistantSave({ model: m }); push() } })
  h('assistantRemoveKey', () => { assistantSave({ key: null }); push() })
  h('assistantSetKey', async key => { // checked with Claude before it is kept
    key = String(key || '').trim(); if (!/^sk-ant-[\w-]{20,}$/.test(key)) return { error: 'This doesn’t look like a Claude API key (it starts with sk-ant-).' }
    if (!safeStorage.isEncryptionAvailable()) return { error: 'This system can’t encrypt the key, so Heliarc won’t keep it.' }
    const r = await assistant.checkKey(key); if (r.error) return r
    assistantSave({ key: safeStorage.encryptString(key).toString('base64') }); push(); return { ok: true }
  })
  // filters: the panel right of the page, and the Jev key, kept encrypted like the Claude key
  h('filterOpen', on => { filterOpen = on ?? !filterOpen; if (filterOpen) missionOpen = false; else { filterUndo = filterErr = null; if (filterTry) filterEnd() } refresh(); (filterOpen ? filterUi : cur()?.view)?.webContents.focus() }); h('filterReady', filterSend)
  h('filterTry', x => filterStart(x || {})); h('filterCancel', filterEnd); h('filterSave', filterKeep)
  h('filterPatch', x => { const f = filterTry?.f; if (!f) return; if (x.level in filters.LEVELS) f.level = x.level; if (typeof x.pics === 'boolean') f.pics = x.pics; if (Array.isArray(x.sites)) { f.sites = [...new Set([filterTry.site, ...x.sites.filter(s => s in filters.SITES)])]; return filterSend() } const t = byId(filterTry.tab); filterTell(t); filterSend() })
  h('filterToggle', id => { const f = settings.filters.find(x => x.id === id); if (f) { filterUndo = null; f.on = !f.on; filterSave(settings.filters) } })
  h('filterDelete', id => { const f = settings.filters.find(x => x.id === id); if (f) { filterKeepOld({ kind: 'deleted', text: f.text }); filterSave(settings.filters.filter(x => x !== f)) } })
  h('filterUndo', () => { if (filterUndo) { const { list } = filterUndo; filterUndo = null; filterSave(list) } })
  h('filterShow', (id, post) => { const f = settings.filters.find(x => x.id === id), x = cur()?.filt?.hits.find(y => y.h === post); if (f && x) { filterUndo = null; f.ex = { ...f.ex, [post]: { text: x.text, hide: false } }; filterSave(settings.filters) } })
  h('jevInfo', () => ({ hasKey: !!jevCfg().key, canEncrypt: safeStorage.isEncryptionAvailable(), error: filters.status() }))
  h('jevRemoveKey', () => { jevSave({}); tabs.forEach(filterTell); push() })
  h('jevSetKey', async key => {
    key = String(key || '').trim(); if (key.length < 16 || /\s/.test(key)) return { error: 'This doesn’t look like a Jev key.' }
    if (!safeStorage.isEncryptionAvailable()) return { error: 'This system can’t encrypt the key, so Heliarc won’t keep it.' }
    const r = await filters.check(key); if (r.error) return r
    jevSave({ key: safeStorage.encryptString(key).toString('base64') }); tabs.forEach(filterTell); push(); return { ok: true }
  })
  h('gitAdd', gitAdd); h('gitRefresh', () => gitRefresh(true))
  h('gitRemove', id => { gitData = gitAccounts().filter(a => a.id !== id); store.save('git', gitData); gitState.items = gitState.items.filter(i => i.account !== id); delete gitState.errors[id]; gitRefresh() })
  h('gitOpen', url => { try { const u = new URL(url); if (gitAccounts().some(a => u.origin === new URL(a.host).origin)) newTab(url) } catch {} }) // only addresses of a connected host
  h('mcpInfo', () => ({ ...mcp.status(), token: settings.mcp ? mcpToken : null }))
  const headlessInfo = async () => { const s = await headless.info(); return { ...s, claude: headless.claudeCommand(s.port, headless.token()), cli: headless.commandLine() } }
  h('headlessInfo', headlessInfo)
  h('headlessStart', async () => { const r = await headless.start(); return r.error ? { error: r.error } : headlessInfo() })
  h('headlessStop', async () => { const r = await headless.stop(); return r.error ? { error: r.error } : headlessInfo() })
  h('mcpNewToken', async () => { mcpToken = mcp.newToken(); store.save('mcp', { token: mcpToken }); await mcpSync() }) // the old token stops working at once
  h('defaultBrowser', () => {
    for (const p of ['http', 'https']) process.defaultApp ? app.setAsDefaultProtocolClient(p, process.execPath, [path.resolve(__dirname)]) : app.setAsDefaultProtocolClient(p)
    if (process.platform === 'win32') shell.openExternal('ms-settings:defaultapps')
    return process.platform !== 'win32' && app.isDefaultProtocolClient('http')
  })
  ipcMain.handle('ext:has', (e, id) => senderOrigin(e) === 'https://chromewebstore.google.com' && ext.list(extSessions()[0]).some(x => x.id === id))
  ipcMain.handle('ext:install', async (e, url) => { // the Web Store page's own button (see tabpreload.js)
    if (senderOrigin(e) !== 'https://chromewebstore.google.com') return { error: 'Not allowed here' }
    return installExtension(url)
  })
  ipcMain.handle('swipe-nav', (e, dir) => { // two-finger swipe on a page (see tabpreload.js); the new page is told to slide in once it commits
    const wc = e.sender, h = wc.navigationHistory, can = dir === 'back' ? h.canGoBack() : h.canGoForward(); if (!can) return false
    const slideIn = () => { wc.off('did-navigate', slideIn); wc.off('did-navigate-in-page', slideIn); wc.send('swipe-in', dir) }
    wc.on('did-navigate', slideIn); wc.on('did-navigate-in-page', slideIn); setTimeout(() => { wc.off('did-navigate', slideIn); wc.off('did-navigate-in-page', slideIn) }, 5000)
    dir === 'back' ? h.goBack() : h.goForward(); return true
  })
  ipcMain.on('pw:captured', async (e, { user, pass }) => {
    const t = pageOf(e.sender), origin = senderOrigin(e)
    if (!t || SPACES[t.space].private || !origin || !pass || !safeStorage.isEncryptionAvailable() || settings.pwNever.includes(origin) || settings.extPrivacy.passwordSavingEnabled) return
    const old = vault.find(v => v.origin === origin && v.user === user)
    if (old && decrypt(old.pass) === pass) return
    if (!tabs.includes(t)) { // Peek / Little have no sidebar bar: a native question instead, one at a time; a capture that arrives meanwhile waits (the newest one is asked next)
      if (pwAsking) { pwLater = { origin, user, pass }; return }
      pwAsking = true
      try {
        for (let c = { origin, user, pass }; c; c = pwLater, pwLater = null) {
          const o = vault.find(v => v.origin === c.origin && v.user === c.user)
          if (settings.pwNever.includes(c.origin) || (o && decrypt(o.pass) === c.pass)) continue
          const i = await choose(`${o ? 'Update' : 'Save'} the password for ${c.user || 'this login'} on ${privacy.host(c.origin)}?`, [o ? 'Update' : 'Save', 'Never for this site'], { cancel: 'Not now', safe: true })
          if (i === 0) savePw(c); else if (i === 1 && !settings.pwNever.includes(c.origin)) { settings.pwNever.push(c.origin); push() }
        }
      } finally { pwAsking = false; pwLater = null }
      return
    }
    pwPending = { tab: t.id, origin, user, pass, update: !!old }; push()
    const mine = pwPending; setTimeout(() => { if (pwPending === mine) { pwPending = null; push() } }, 90e3)
  })
  ipcMain.handle('pw:get', e => { const o = senderOrigin(e); return o && pageOf(e.sender) ? vault.filter(v => v.origin === o).map(v => ({ user: v.user, pass: decrypt(v.pass) })) : [] })
  ipcMain.handle('sb:segments', async (e, id) => { // YouTube: the sponsor reads and self-promotion SponsorBlock users marked in this video, as [start, end] seconds
    if (!settings.skipSponsors || !/^[\w-]{11}$/.test(id)) return []
    const prefix = require('crypto').createHash('sha256').update(id).digest('hex').slice(0, 4) // SponsorBlock only learns a code shared by many videos, not which one is watched
    try { const r = await net.fetch(`https://sponsor.ajay.app/api/skipSegments/${prefix}?categories=["sponsor","selfpromo"]`, { signal: AbortSignal.timeout(8000) }); return r.ok ? ((await r.json()).find(v => v.videoID === id)?.segments || []).map(x => x.segment) : [] } catch { return [] }
  })
  ipcMain.handle('filter:hello', e => { const t = pageOf(e.sender); if (!t) return null; t.filt = null; return filterState(t, e.sender.getURL()) })
  ipcMain.handle('filter:judge', (e, posts) => filterJudge(e.sender, posts))
  ipcMain.on('filter:fix', (e, h) => { if (tabOf(e.sender)?.id === filterTry?.tab) filterFix(String(h)) })
  ipcMain.on('filter:report', (e, r) => { // what the page found, marked and hid
    const t = tabOf(e.sender); if (!t || !r || r.v !== (t.fv || 0)) return
    const num = x => Math.max(0, Math.min(1e4, +x || 0)), hits = (Array.isArray(r.hits) ? r.hits : []).slice(0, 100).map(x => ({ h: String(x?.h).slice(0, 16), text: filters.clip(x?.text, 300), by: (Array.isArray(x?.by) ? x.by : []).map(String).slice(0, 50) }))
    t.filt = { n: num(r.n), judged: num(r.judged), marks: num(r.marks), priv: num(r.priv), pending: !!r.pending, failed: !!r.failed, hits: r.pending && !hits.length ? t.filt?.hits || [] : hits, posts: t.filt?.posts }
    if (filterTry?.tab === t.id && !filterTry.busy && !r.pending) { if (r.failed && !filterTry.seen) return filterFail(filters.status() || 'Couldn’t reach Jev'); filterTry.seen = true }
    if (t === cur()) pushSoon(), filterSend()
  })
  ipcMain.handle('profile:get', e => pageOf(e.sender) && !settings.extPrivacy.autofillAddressEnabled ? profile : null)

  await ext.loadInstalled(extSessions()) // before any page loads, so content scripts reach restored tabs
  refreshExts()
  await uaReady
  let cap; await Promise.race([privacyReady, new Promise(r => { cap = setTimeout(r, 3000) })]); clearTimeout(cap) // the restored tab waits for the ad blocker, but never more than 3 s
  restored = true; missions.restore()
  tabs.length ? activate(byId(saved.active)?.id ?? tabs[0].id) : newTab()
  layout(); stack(); sweep(); setInterval(sweep, 60e3).unref()
  gitRefresh(); setInterval(gitRefresh, 5 * 60e3).unref()
  if (!TEST && !HEADLESS && app.isPackaged) { const autoCheck = () => settings.autoUpdateCheck && checkUpdate(); setTimeout(autoCheck, 20e3).unref(); setInterval(autoCheck, 6 * 3600e3).unref() }
  if (!app.isPackaged && !TEST) for (const ses of spaceSessions()) ses.serviceWorkers.on('console-message', (_, d) => console.log('extension worker:', d.level, d.message.slice(0, 300))) // dev: surface extension worker warnings and errors
  if (!app.isPackaged && !TEST) { // dev only: reload the UI when ui/* changes, restart when the main process or the page preload changes
    let timer
    fs.watch(__dirname, { recursive: true }, (_, f) => {
      if (!f || /node_modules|\.git|dist|build|selftest|assets/.test(f)) return
      clearTimeout(timer); timer = setTimeout(() => {
        console.log('dev: changed', f)
        if (/^ui[\\/]/.test(f)) [ui, cmd, panel, find, edge, peekUi, missionUi, filterUi].forEach(v => v.webContents.reloadIgnoringCache())
        else if (/^(main|preload|tabpreload)\.js$|^lib[\\/]/.test(f)) { app.relaunch(); app.exit() }
      }, 250)
    })
  }
  ready(); settings.mcp && await mcpSync()
  if (HEADLESS) { // the assistant can reach it, or it says why not and stops (the start command shows the log)
    const st = mcp.status(); if (!st.running) { console.error('headless: the MCP server did not start:', st.error); return app.exit(1) }
    headlessRun = headless.running({ port: st.port, version: app.getVersion(), quit: () => app.quit() }); console.log(`headless: ready on http://127.0.0.1:${st.port}/mcp`)
  }
  const first = !HEADLESS && urlArg(process.argv.slice(1)); if (first) openExternal(first)

  if (process.argv.includes('--motioncheck')) require('./scripts/motion-check')({ newTab, switchSpace, openCmd, closeCmd, ui: () => ui, cmd: () => cmd })
  if (process.argv.some(x => x === '--selftest' || x === '--selftest-local')) require('./selftest')({
    tabs: () => tabs, newTab, closeTab, sleep, activate, go, resolve, cur, switchSpace, openCmd, closeCmd, cmdOpen: () => cmdOpen,
    pin: id => { const t = byId(id); t.pinned = !t.pinned; push() }, stats: () => ({ blocked, blockerState }), win: () => win, ui: () => ui, cmd: () => cmd,
    // library of hooks for the feature tests
    S: { gitRefresh: () => gitRefresh(), expectInstall, applyBlocks, mcpHost, mcpLib, askUi: () => askUi, userClose, authCurrent: () => authCurrent, trustedCerts, setUpdater: s => { updater = s; push() }, setUpdate: u => { update = u; push() }, checkUpdate, addHistory, addBookmarks, addPasswords, extSessions, snapshot, wipe, pageMenu, place, rehome, newFolder, delFolder, restoreFolder, reopenTab, openSplit, toggleSplit, splitState: () => split, folders: () => folders, active: () => active, sweep, archive: () => archive, settings: () => settings,
      zoom, openFind, closeFind, find: () => find, findOpen: () => findOpen, openPanel, closePanel, panel: () => panel, openPeek, closePeek, peek: () => peek, peekUi: () => peekUi,
      openExternal, little: () => little, toggleSidebar, reveal, sidebar: () => sidebar, floating: () => floating, edge: () => edge, history: () => history, downloads: () => downloads,
      filters, filterUi: () => filterUi, filterTry: () => filterTry, setJevKey: k => { jevSave({ key: k && safeStorage.encryptString(k).toString('base64') }); tabs.forEach(filterTell); push() },
      ext, crx, extCommand, SYSTEM, realUrl, hungUi: () => hungUi, hungTab: () => hungTab, spaceSessions, vault: () => vault, pending: () => pwPending, savePw, tabMenu, mediaTab: () => mediaTab, byId, push, setRoute, routeFor, toggleDevtools, keys, shortcut, store, space: () => space, content, SPACES },
  })
})
app.on('window-all-closed', () => app.quit())
