// Feature tests that need no internet: they drive the real browser against a local HTTP server.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn().catch(() => false)) return true; await sleep(100) } return false }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const VIDEO = `<title>Video</title><video id=v width=320 height=180></video><canvas id=c width=320 height=180></canvas><script>const c=document.getElementById('c'),g=c.getContext('2d');setInterval(()=>{g.fillStyle='hsl('+(Date.now()/10%360)+',80%,50%)';g.fillRect(0,0,320,180)},30);const v=document.getElementById('v');v.srcObject=c.captureStream(30);v.play()</script>`
const PAGES = {
  '/headless': `<title>Headless</title><h1 id=h>Hello</h1><input id=who><button id=go onclick="h.textContent='Hi '+who.value">Go</button><button id=ask onclick="h.textContent='confirm='+confirm('Sure?')">Ask</button><p id=f></p><script>let n=0;(function d(){f.textContent=++n;requestAnimationFrame(d)})()</script>`,
  '/': '<title>Local home</title><h1>hello</h1><p>needle needle needle</p><a id=l href="/second">second</a>',
  '/second': '<title>Second page</title><p>second</p>',
  '/wide': '<title>Wide</title><body style="margin:0;min-width:1200px"><p>wide</p>',
  '/login': '<title>Login</title><form id=f method=post action=/done><input id=u name=user type=text><input id=p name=pass type=password><button type=button id=eye>Show</button><button>Go</button></form>',
  '/form': '<title>Form</title><label for=c>Colour</label><select id=c name=colour><option value=r>Red</option><option value=b>Blue</option></select><script>setTimeout(() => { const p = document.createElement("p"); p.id = "late"; p.textContent = "Loaded later"; document.body.append(p) }, 800)</script>',
  '/rich': '<title>Rich</title><style>#box{height:120px;overflow:auto}#agree{position:absolute;opacity:0;width:0;height:0}</style><input id=agree type=checkbox><label for=agree>I accept the terms</label><br>' +
    '<button id=dd onclick="menu.hidden=!menu.hidden">Country</button><div id=menu hidden><div role=option onclick="dd.textContent=this.textContent;menu.hidden=true">France</div><div role=option onclick="dd.textContent=this.textContent;menu.hidden=true">Spain</div></div><br>' +
    '<input id=ind placeholder="Industry" oninput="sug.hidden=false"><ul id=sug hidden><li role=option onclick="ind.value=this.textContent;sug.hidden=true">Software Development</li><li role=option>Retail</li></ul>' +
    '<div id=box><div style="height:500px">tall</div><button id=deep>Deep button</button></div>' + '<p>' + 'lorem ipsum '.repeat(300) + '</p>' +
    '',
  '/late': '<title>Late</title><script>setTimeout(() => document.body.append("Built late"), 900)</script>',
  '/risky':'<title>Risky</title><button id=d onclick="window.hit = 1">Delete account</button><button id=ok onclick="window.safe = 1">Save draft</button>',
  '/done': '<title>Done</title>ok',
  '/links': '<title>Links</title><ul style="display:none">' + Array.from({ length: 8 }, (_, i) => `<li><a href="/second?h${i}">A long link in a column that is not displayed SPORTY ${i}</a></li>`).join('') + '</ul><ul id=u>' + ['Cup final tonight SPORTY', 'A quiet lake at dawn', 'Bread, the third day', 'A cat asleep in a box', 'Trains to the north', 'Old maps of the city'].map((t, i) => `<li id=l${i}><div>${i + 1}.</div><div><a href="/second?${i}">${t}</a></div><div>by someone</div></li>`).join('') + '</ul>',
  '/gifs': '<title>Gifs</title>' + ['A wall being painted', 'A plain wall', 'A door', 'A window', 'A roof'].map((t, i) => `<article id=g${i}><h3><a href="/second?${i}">${t} today</a></h3>${i < 1 ? '<img src="/anim.gif" width=120 height=120>' : ''}</article>`).join(''),
  '/posts': '<title>Posts</title><body style="margin:0;font:16px sans-serif">' + ['Cup final tonight SPORTY', 'A quiet lake', 'Transfer news SPORTY', 'Bread, day three', 'Jogging in the park MAYBE', 'A cat in a box'].map((t, i) => `<article id=a${i} style="height:150px;margin:10px"><h3><a href="/second?${i}">${t}</a></h3>${i === 1 ? '<img src="/photo.png" width=120 height=120>' : ''}</article>`).join(''),
  '/darktop': '<title>Dark top</title><body style="margin:0;background:#112233;color:#fff"><p>night</p>',
  '/profile': '<title>Profile</title><form><input id=em autocomplete=email><input id=fn autocomplete=given-name><input id=ci autocomplete=address-level2></form>',
  '/video': VIDEO,
  '/popup-opener': '<title>Popup opener</title><script>window.got = null; addEventListener("message", e => got = e.data)</script>',
  '/popup-child': '<title>Popup</title><script>opener ? opener.postMessage(JSON.stringify({ hi: 1, node: typeof require + typeof process }), "*") : document.title = "no opener"; setTimeout(() => close(), 300)</script>',
}
const shots = path.join(os.tmpdir(), 'heliarc-shots')

module.exports = async (a, ok) => {
  const S = a.S, ui = () => a.ui().webContents, panel = () => S.panel().webContents
  if (process.env.HELIARC_EXPECT_RESTORE) { // second launch on the profile left by a previous run (see README: testing session restore)
    await sleep(1500); const t = a.tabs()
    ok('previous tabs come back', t.length >= 3, 'tabs=' + t.length)
    ok('pinned tab comes back', t.some(x => x.pinned && /127\.0\.0\.1/.test(x.url))); ok('favorite comes back', t.some(x => x.fav)); ok('folder comes back', S.folders().length === 1)
    ok('only the active tab is loaded', t.filter(x => x.view).length === 1 && !!a.cur()?.view, 'loaded=' + t.filter(x => x.view).length)
    return
  }
  const js = (wc, code) => wc.executeJavaScript(code, true)
  const snap = async (v, n) => { fs.mkdirSync(shots, { recursive: true }); fs.writeFileSync(path.join(shots, n + '.png'), (await v.webContents.capturePage()).toPNG()) }
  let tpSent = ''
  const server = http.createServer((q, r) => {
    const u = q.url.split('?')[0]
    if (u === '/file.bin') { r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="data.bin"', 'Content-Length': 200000 }); return r.end(Buffer.alloc(200000, 7)) }
    if (u === '/pic.png') { r.writeHead(200, { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="pic.png"' }); return r.end(PNG) }
    if (u === '/anim.gif') { r.writeHead(200, { 'Content-Type': 'image/gif' }); return r.end(Buffer.from('R0lGODlhUABQAIEAAP///wAA/wAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAUABQAAAIgwADABhIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3DjIg0IACH5BAEKAAIALAAAAAACAAEAgf///wAA/wAAAAAAAAgFAAEECAgAIfkEAQoAAgAsAQAAAAIAAQCB////AAD/AAAAAAAACAUAAQQICAAh+QQBCgACACwCAAAAAgABAIH///8AAP8AAAAAAAAIBQABBAgIACH5BAEKAAIALAAAAABQAFAAgf8AAAAA/wAAAAAAAAiEAAEIBBBgoMGDCBMqXMiwocOHECNKnEixosWLGDNq3Mixo8ePIEOKHEmypMmTKFOqXMmypcuXMGPKnEmzps2bOHPq3Mmzp8+fQIMKHUq0qNGjSJMqXcq0qdOnUKNKnUq1qtWrWLNq3cq1q9evYMOKHUu2rNmzaNOqXcu2rdu3cOPKRRoQACH5BAEKAAIALAQAAAACAAEAgf8AAAAA/wAAAAAAAAgFAAEECAgAOw==', 'base64')) } // six images, white then red for the last two
    if (u === '/photo.png') { r.writeHead(200, { 'Content-Type': 'image/png' }); return r.end(fs.readFileSync(path.join(__dirname, 'assets', 'icon.png'))) }
    if (u === '/secret') { if (q.headers.authorization !== 'Basic ' + Buffer.from('mike:pw').toString('base64')) { r.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Test area"' }); return r.end('no') } r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end('<title>Welcome</title>welcome') }
    if (u === '/embed3p') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end(`<title>Embed</title><img src="http://localhost:${server.address().port}/tpcookie">`) }
    if (u === '/tpcookie') { tpSent = q.headers.cookie || ''; r.writeHead(200, { 'Content-Type': 'image/png', 'Set-Cookie': ['tp=1; Path=/; SameSite=None; Secure', 'tpp=1; Path=/; SameSite=None; Secure; Partitioned'] }); return r.end(PNG) } // what an embedded tracker sends, and a partitioned cookie (CHIPS) like Claude's artifacts use
    if (u === '/cookie') { r.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'who=someone; Path=/' }); return r.end('<title>Cookie set</title>set') }
    if (u === '/whoami') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end(`<title>Who</title><p id=c>${q.headers.cookie || 'none'}</p>`) }
    r.writeHead(PAGES[u] ? 200 : 404, { 'Content-Type': 'text/html' }); r.end(PAGES[u] || '<title>404</title>')
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const open = async (p, sp) => { const t = a.newTab(base + p, sp); await until(async () => t.view && t.title !== 'New tab' && !t.loading && t.url.startsWith(base)); return t }
  const reset = () => { a.switchSpace(0); S.folders().slice().forEach(f => S.delFolder(f.id)); for (const t of [...a.tabs()]) { t.pinned = false; a.closeTab(t.id) } } // closing a pinned tab only unloads it
  const uiN = sel => js(ui(), `document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const section = async (name, fn) => { if (process.env.HELIARC_ONLY && !process.env.HELIARC_ONLY.split(',').some(w => name.includes(w))) return; try { await fn() } catch (e) { ok(name + ' (exception)', false, e.stack.split('\n').slice(0, 3).join(' | ')) } }
  reset(); await sleep(500)

  await section('browser basics', async () => {
    const t = await open('/'); const wc = t.view.webContents
    ok('history records a visit', S.history()[0]?.url === base + '/', S.history()[0]?.url)
    S.openFind(); await until(async () => S.findOpen())
    await js(S.find().webContents, `(()=>{const q=document.querySelector('#q');q.value='needle';q.dispatchEvent(new Event('input'))})()`)
    ok('find in page counts matches', await until(async () => await js(S.find().webContents, `document.querySelector('#n').textContent`) === '1 / 3'), await js(S.find().webContents, `document.querySelector('#n').textContent`))
    await snap(S.find(), 'find')
    await js(S.find().webContents, `(()=>{const q=document.querySelector('#q');q.value='zzzz';q.dispatchEvent(new Event('input'))})()`)
    ok('find shows "No match"', await until(async () => await js(S.find().webContents, `document.querySelector('#n').textContent`) === 'No match'), await js(S.find().webContents, `document.querySelector('#n').textContent`))
    S.closeFind(); ok('find closes', !S.findOpen())
    S.zoom(1); ok('zoom in', Math.abs(wc.getZoomFactor() - 1.1) < .01, wc.getZoomFactor())
    await sleep(300); ok('zoom badge in sidebar', await js(ui(), `!document.querySelector('#zoom').hidden && document.querySelector('#zoom').textContent`) === '110%')
    S.zoom(0); ok('zoom reset', wc.getZoomFactor() === 1)
    S.toggleDevtools(); ok('devtools open', await until(async () => wc.isDevToolsOpened())); S.toggleDevtools(); ok('devtools close', await until(async () => !wc.isDevToolsOpened()))
    const pdf = await wc.printToPDF({}); ok('print engine produces a PDF', pdf.length > 1000 && pdf.subarray(0, 4).toString() === '%PDF', pdf.length)
    wc.downloadURL(base + '/file.bin')
    ok('download completes', await until(async () => S.downloads()[0]?.state === 'completed'), JSON.stringify(S.downloads()[0]))
    const d = S.downloads()[0]; ok('downloaded file is on disk', fs.existsSync(d.path) && fs.statSync(d.path).size === 200000, d.path)
    wc.downloadURL(base + '/pic.png'); await until(async () => S.downloads()[0]?.name === 'pic.png' && S.downloads()[0]?.state === 'completed')
    wc.downloadURL(base + '/pic.png'); await until(async () => S.downloads().length === 3 && S.downloads()[0].state === 'completed')
    ok('same name is not overwritten', S.downloads()[0].name === 'pic (1).png', S.downloads()[0].name)
    await sleep(300); ok('sidebar shows the finished download', await uiN('#dl .card') === 1)
    S.push(); await sleep(400)
    ok('updating the download card does not replay its entrance animation', await js(ui(), "(() => { const c = document.querySelector('#dl .card'); return c.classList.contains('still') && getComputedStyle(c).animationName === 'none' })()"))
    for (const sec of ['downloads', 'media', 'archive', 'history', 'passwords', 'settings']) {
      S.openPanel(sec); await sleep(700)
      const bad = await js(panel(), `!!document.querySelector('.err') || !document.querySelector('#body').innerHTML.trim()`)
      ok('panel section ' + sec + ' renders', !bad)
      if (sec === 'media') ok('library media lists downloaded pictures', await js(panel(), `document.querySelectorAll('.thumb').length`) === 2, await js(panel(), `document.querySelectorAll('.thumb').length`))
      if (sec === 'history') ok('history panel lists the visit', await js(panel(), `document.body.innerText.includes('Local home')`))
      if (sec === 'downloads' || sec === 'settings') await snap(S.panel(), 'panel-' + sec)
    }
    S.closePanel()
  })

  await section('passwords and autofill', async () => {
    ok('passwords can be encrypted here', require('electron').safeStorage.isEncryptionAvailable())
    const t = await open('/login'); const wc = t.view.webContents
    await js(wc, `document.getElementById('u').value='michael'; document.getElementById('p').value='s3cret!'; document.getElementById('f').requestSubmit()`)
    ok('login is detected', await until(async () => S.pending()?.user === 'michael'), JSON.stringify(S.pending()?.user))
    await sleep(300); await snap(a.ui(), 'pwbar')
    ok('sidebar offers to save', await js(ui(), `document.querySelector('#pwbar').classList.contains('show') && document.querySelector('#pwbar').innerText.includes('michael')`))
    await js(ui(), `document.querySelector('[data-pw=pwSave]').click()`)
    ok('password saved encrypted', await until(async () => S.vault().length === 1) && !JSON.stringify(S.vault()).includes('s3cret'), JSON.stringify(S.vault()).slice(0, 80))
    ok('offer disappears after saving', S.pending() === null)
    const nf = await js(ui(), `(() => { const b = document.querySelector('#nf').getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } })()`)
    ui().sendInputEvent({ type: 'mouseMove', ...nf }); await sleep(400)
    ok('hovering "new folder" lightens the button (no black fill)', await js(ui(), `getComputedStyle(document.querySelector('#nf')).backgroundColor`) === 'rgba(255, 255, 255, 0.16)', await js(ui(), `getComputedStyle(document.querySelector('#nf')).backgroundColor`))
    const tabBox = () => js(ui(), `(() => { const b = document.querySelector('.tab').getBoundingClientRect(); return { x: Math.round(b.x + 40), y: Math.round(b.y + b.height / 2), h: b.height } })()`)
    const rest = await tabBox(); ui().sendInputEvent({ type: 'mouseMove', x: rest.x, y: rest.y }); await sleep(400)
    ok('a tab keeps its height on hover', (await tabBox()).h === rest.h, `${rest.h} → ${(await tabBox()).h}`)
    ui().sendInputEvent({ type: 'mouseMove', x: 100, y: 600 })
    await open('/login'); const t2 = a.cur(); await sleep(300)
    const val = (wc, ids) => js(wc, `${JSON.stringify(ids)}.map(i => document.getElementById(i).value).join('/')`)
    const click = async (wc, sel) => {
      const p = await js(wc, `(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } })()`)
      wc.focus(); wc.sendInputEvent({ type: 'mouseMove', ...p }); wc.sendInputEvent({ type: 'mouseDown', ...p, button: 'left', clickCount: 1 }); wc.sendInputEvent({ type: 'mouseUp', ...p, button: 'left', clickCount: 1 })
    }
    await js(t2.view.webContents, `document.getElementById('u').focus()`); await sleep(700)
    ok('a page script cannot trigger autofill', await val(t2.view.webContents, ['u', 'p']) === '/', await val(t2.view.webContents, ['u', 'p']))
    await click(t2.view.webContents, '#u')
    ok('saved login is filled when you click the field', await until(async () => await val(t2.view.webContents, ['u', 'p']) === 'michael/s3cret!'))
    await click(t2.view.webContents, '#eye'); await sleep(500)
    ok('"show password" button does not offer to save', S.pending() === null)
    // same login again: no new offer; changed password: offer an update
    await js(t2.view.webContents, `document.getElementById('p').value='another'; document.getElementById('f').requestSubmit()`)
    ok('changed password offers an update', await until(async () => S.pending()?.update === true))
    await js(ui(), `document.querySelector('[data-pw=pwDismiss]').click()`)
    await js(panel(), `api.call('setProfile', { first: 'Ada', last: 'Lovelace', email: 'ada@example.com', city: 'Paris' })`)
    const t3 = await open('/profile'); await click(t3.view.webContents, '#em')
    ok('profile fills address forms', await until(async () => await js(t3.view.webContents, `[...document.querySelectorAll('input')].map(i => i.value).join('|')`) === 'ada@example.com|Ada|Paris'), await js(t3.view.webContents, `[...document.querySelectorAll('input')].map(i => i.value).join('|')`))
  })

  await section('organizing tabs', async () => {
    reset(); await sleep(300)
    const t1 = await open('/'), t2 = await open('/second'), t3 = await open('/login')
    S.place(t1.id, 'fav'); S.place(t2.id, 'pinned'); await sleep(300)
    ok('favorites show at the top', await uiN('#pins .tile') === 1); ok('pinned show in their own list', await uiN('#pinned .tab') === 1)
    const fid = S.newFolder(); S.place(t3.id, 'folder', fid); await sleep(300)
    ok('folder holds the tab', t3.folder === fid && await uiN(`.folder[data-fid="${fid}"] .fb .tab`) === 1)
    a.activate(t3.id); a.go(base + '/second'); await until(async () => t3.url === base + '/second' && !t3.loading)
    S.userClose(t3.id); await sleep(800) // as in Arc, a tab in a folder is a saved link
    ok('closing a tab in a folder keeps its link there, unloaded', a.tabs().includes(t3) && t3.folder === fid && t3.asleep && !t3.view && await uiN(`.folder[data-fid="${fid}"] .fb .tab`) === 1, `kept=${a.tabs().includes(t3)} folder=${t3.folder} asleep=${t3.asleep}`)
    ok('…and goes back to the page it was saved on', t3.url === base + '/login', t3.url)
    { const t5 = await open('/video'); a.closeTab(t5.id); S.reopenTab(); await sleep(400)
      ok('Mod+Shift+T reopens the last closed tab', a.cur() !== t5 && a.cur()?.url === base + '/video', a.cur()?.url); a.closeTab(a.cur().id) }
    await js(ui(), `document.querySelector('.fh .n').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`); await sleep(200)
    await js(ui(), `(() => { const i = document.querySelector('.fh input'); i.value = 'Research'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })) })()`); await sleep(300)
    ok('folder can be renamed', S.folders()[0].name === 'Research', S.folders()[0].name)
    const fhBox = () => js(ui(), `(() => { const b = document.querySelector('.fh').getBoundingClientRect(); return { x: Math.round(b.x + 60), y: Math.round(b.y + b.height / 2), h: b.height } })()`)
    const fh0 = await fhBox(); ui().sendInputEvent({ type: 'mouseMove', x: fh0.x, y: fh0.y }); await sleep(400)
    ok('a folder keeps its height on hover', (await fhBox()).h === fh0.h, `${fh0.h} → ${(await fhBox()).h}`)
    ui().sendInputEvent({ type: 'mouseMove', x: 100, y: 700 })
    await snap(a.ui(), 'sidebar-organized')
    const t4 = await open('/video'); await sleep(300)
    // drag the new tab into the folder with the mouse
    const r = async sel => js(ui(), `(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } })()`)
    const m = (type, p, extra = {}) => ui().sendInputEvent({ type, x: p.x, y: p.y, button: 'left', clickCount: 1, ...extra })
    const drag = async (fromSel, toSel) => { // the layout shifts once a drag starts, so aim after it began
      const from = await r(fromSel)
      m('mouseMove', from); m('mouseDown', from); await sleep(100); m('mouseMove', { x: from.x + 6, y: from.y + 6 }, { modifiers: ['leftButtonDown'] }); await sleep(250)
      const to = await r(toSel)
      for (let i = 1; i <= 10; i++) { m('mouseMove', { x: from.x + 6 + (to.x - from.x - 6) * i / 10, y: from.y + 6 + (to.y - from.y - 6) * i / 10 }, { modifiers: ['leftButtonDown'] }); await sleep(40) }
      await sleep(150); m('mouseUp', to); await sleep(600)
    }
    await drag(`[data-id="${t4.id}"]`, `.fb[data-fid="${fid}"] .tab`)
    if (t4.folder !== fid) await drag(`[data-id="${t4.id}"]`, `.fb[data-fid="${fid}"] .tab`) // synthetic mouse timing can miss on a slow CI machine
    ok('drag & drop moves a tab into a folder', t4.folder === fid, `folder=${t4.folder} pinned=${t4.pinned} fav=${t4.fav}`)
    await drag(`[data-id="${t4.id}"]`, '#pins .tile')
    ok('drag & drop makes a favorite', t4.fav === true && t4.folder === null, `fav=${t4.fav} folder=${t4.folder}`)
    S.place(t4.id, 'list'); // favorites are shared by every space
    S.place(t1.id, 'fav'); a.switchSpace(1); await sleep(400)
    ok('favorites follow you to other spaces', await uiN('#pins .tile') === 1 && await uiN('#list .tab') === 1)
    a.switchSpace(0); await sleep(300)
    const swipe = dx => js(ui(), `document.querySelector('#side').dispatchEvent(new WheelEvent('wheel', { deltaX: ${dx}, deltaY: 0, bubbles: true }))`)
    await swipe(90); await sleep(400)
    ok('swiping the sidebar left goes to the next space', S.space() === 1, 'space=' + S.space())
    await sleep(700); await swipe(-90); await sleep(400)
    ok('swiping it right goes back', S.space() === 0, 'space=' + S.space())
    await sleep(700); await swipe(-90); await sleep(400)
    ok('swiping past the first space does nothing', S.space() === 0)
    // right-click menus on the sidebar: capture the template instead of showing a native menu
    const { Menu } = require('electron'), realBuild = Menu.buildFromTemplate; let menu = null
    Menu.buildFromTemplate = t => { menu ??= t; const m = realBuild(t); m.popup = () => {}; return m }
    const rclick = sel => (menu = null, js(ui(), `document.querySelector('${sel}').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`))
    await rclick('#folders .fh'); await sleep(200)
    ok('right-click on a folder offers rename and delete', menu?.some(m => m.label === 'Rename folder') && menu.some(m => m.label === 'Delete folder'), JSON.stringify(menu?.map(m => m.label)))
    await rclick('#foot'); await sleep(200)
    const nFolders = S.folders().length, newF = menu?.find(m => m.label === 'New folder')
    ok('right-click on the sidebar offers new tab, folder and spaces', !!newF && menu.some(m => m.label === 'Switch space') && menu.some(m => m.label === 'New tab'), JSON.stringify(menu?.map(m => m.label)))
    newF?.click(); await sleep(200)
    ok('its New folder entry creates a folder', S.folders().length === nFolders + 1)
    S.delFolder(S.folders().at(-1).id); Menu.buildFromTemplate = realBuild
    { const uf = S.newFolder(), ut = await open('/second'); S.place(ut.id, 'folder', uf); S.delFolder(uf); await sleep(300)
      ok('deleting a folder offers Undo', await uiN('#undo button') === 1 && ut.pinned && !ut.folder)
      await js(ui(), `document.querySelector('#undo button').click()`); await sleep(300)
      ok('Undo brings the folder back with its tabs', S.folders().some(f => f.id === uf) && ut.folder === uf && !ut.pinned && await uiN('#undo button') === 0, `folder=${ut.folder} pinned=${ut.pinned}`)
      S.delFolder(uf); ut.pinned = false; a.closeTab(ut.id) }
    // two-finger swipe on a page = back / forward
    const nav = await open('/'), navUrl = () => nav.view.webContents.getURL()
    await js(nav.view.webContents, `location.href = '/second'`); await until(async () => navUrl().endsWith('/second'))
    const wheel = dx => js(nav.view.webContents, `document.body.dispatchEvent(new WheelEvent('wheel', { deltaX: ${dx}, deltaY: 0, bubbles: true }))`)
    await wheel(-150); let moved = false
    for (let i = 0; i < 40 && !moved; i++) { moved = await js(nav.view.webContents, `document.getAnimations().some(x => x.effect.target === document.documentElement)`).catch(() => false); await sleep(15) }
    ok('the swipe plays a short slide animation', moved)
    ok('swiping right on a page goes back', await until(async () => navUrl() === base + '/'), navUrl())
    await sleep(1000); await wheel(150); ok('swiping left on a page goes forward', await until(async () => navUrl().endsWith('/second')), navUrl())
    a.closeTab(nav.id)
    // privacy defaults
    const pv = require('./lib/privacy'), ses0 = S.spaceSessions()[0]
    ok('http addresses are upgraded to https', pv.upgrade('http://example.com/a?b=1') === 'https://example.com/a?b=1')
    ok('local and private addresses are not upgraded', ['http://localhost:3000/', 'http://127.0.0.1/', 'http://192.168.1.2/', 'http://nas/', 'https://example.com/'].every(u => pv.upgrade(u) === null))
    await ses0.cookies.remove('http://localhost:' + base.split(':')[2], 'tp').catch(() => {})
    const emb = await open('/embed3p'); await sleep(800)
    ok('a third-party cookie is not stored', (await ses0.cookies.get({ name: 'tp', domain: 'localhost' })).length === 0)
    await js(emb.view.webContents, `fetch('http://localhost:${base.split(':')[2]}/tpcookie', { credentials: 'include', mode: 'no-cors' })`)
    ok('a partitioned third-party cookie is kept and sent back to that embed (Claude artifacts need it)', tpSent === 'tpp=1', JSON.stringify(tpSent))
    ok('the page looks like a plain Chrome', !/Electron|Heliarc/.test(await js(emb.view.webContents, 'navigator.userAgent')), await js(emb.view.webContents, 'navigator.userAgent'))
    const inWorker = `new Promise(r => { const w = new Worker(URL.createObjectURL(new Blob(['postMessage([navigator.hardwareConcurrency, navigator.userAgentData.brands.map(b => b.brand).join(), navigator.languages.join(), navigator.userAgent].join("|"))']))); w.onmessage = e => r(e.data) })`, inPage = '[navigator.hardwareConcurrency, navigator.userAgentData.brands.map(b => b.brand).join(), navigator.languages.join(), navigator.userAgent].join("|")'
    ok('its workers describe the same browser as the page: hardware, brands, languages (anti-bot checks compare them)', await js(emb.view.webContents, inWorker) === await js(emb.view.webContents, inPage), await js(emb.view.webContents, inWorker))
    ok('the hardware is not retouched in the page: a retouch is visible, and workers would still tell the truth', await js(emb.view.webContents, 'navigator.hardwareConcurrency') === require('os').cpus().length && await js(emb.view.webContents, `/native code/.test(Function.prototype.toString.call(Object.getOwnPropertyDescriptor(Navigator.prototype, "hardwareConcurrency").get))`))
    ok('a frame from another site describes the same browser too', await js(emb.view.webContents, `new Promise(r => { const f = document.createElement('iframe'); f.src = location.origin.replace('127.0.0.1', 'localhost') + '/second'; f.onload = () => r(true); document.body.append(f) })`) && await until(async () => { const fr = emb.view.webContents.mainFrame.frames.find(x => /localhost/.test(x.url)); return fr && await fr.executeJavaScript('navigator.userAgentData.brands.some(b => b.brand === "Google Chrome")') }))
    ok('the page is a "Google Chrome" brand, which Google sign-in requires', await js(emb.view.webContents, 'navigator.userAgentData.brands.some(b => b.brand === "Google Chrome") && navigator.userAgentData.getHighEntropyValues(["fullVersionList"]).then(r => r.fullVersionList.some(b => b.brand === "Google Chrome"))'))
    const hop = await open('/'); hop.view.webContents.executeJavaScript(`location.href = location.origin.replace('127.0.0.1', 'localhost') + '/second'`)
    ok('a tab that moves to another site still looks like Chrome there (Google sign-in reached from another site said "browser not secure")', await until(async () => /localhost/.test(hop.view.webContents.getURL()) && !hop.view.webContents.isLoading() && await js(hop.view.webContents, 'typeof window.chrome?.loadTimes === "function"')))
    ok('it gives only its major version, as Chrome does (a full one next to the "Google Chrome" brand gives a fake away: Canal+ sign-in)', /Chrome\/\d+\.0\.0\.0 /.test(await js(emb.view.webContents, 'navigator.userAgent')))
    const wcE = emb.view.webContents, area = () => a.win().getContentBounds(), placed = emb.view.getBounds() // a video's fullscreen button: the page fills the whole window, then goes back
    await wcE.executeJavaScript('void document.documentElement.requestFullscreen()', true); for (let i = 0; i < 30 && emb.view.getBounds().x !== 0; i++) await sleep(200); await sleep(800) // the window itself takes a moment to go fullscreen
    ok('a page can go fullscreen over the sidebar', emb.view.getBounds().x === 0 && emb.view.getBounds().y === 0 && emb.view.getBounds().width === area().width, JSON.stringify([emb.view.getBounds(), area()]))
    wcE.executeJavaScript('void document.exitFullscreen()'); for (let i = 0; i < 30 && emb.view.getBounds().x === 0; i++) await sleep(200); await sleep(1500)
    ok('and comes back to its place', emb.view.getBounds().x === placed.x && emb.view.getBounds().y === placed.y, JSON.stringify(emb.view.getBounds()))
    ok('WebRTC hides the local address', emb.view.webContents.getWebRTCIPHandlingPolicy() === 'default_public_interface_only')
    S.settings().blockThirdPartyCookies = false; const emb2 = await open('/embed3p'); await sleep(800) // control: with the setting off, the same embed does store its cookie
    ok('(control) the cookie is stored when the setting is off', (await ses0.cookies.get({ name: 'tp', domain: 'localhost' })).length === 1)
    S.settings().blockThirdPartyCookies = true; await ses0.cookies.remove('http://localhost:' + base.split(':')[2], 'tp').catch(() => {})
    // third-party cookies can be allowed on one site and stay blocked on the others
    S.settings().cookiesOk = ['example.org']; const emb3 = await open('/embed3p'); await sleep(800)
    ok('allowing another site changes nothing here', (await ses0.cookies.get({ name: 'tp', domain: 'localhost' })).length === 0, 'cookies stored: ' + (await ses0.cookies.get({ name: 'tp', domain: 'localhost' })).length)
    S.settings().cookiesOk = []; await js(ui(), "api.call('toggleSite', 'cookies')"); await sleep(1500)
    ok('third-party cookies can be turned off for this site, and the sidebar says so', S.settings().cookiesOk.join() === '127.0.0.1' && (await ses0.cookies.get({ name: 'tp', domain: 'localhost' })).length === 1 && /1 protection off on 127\.0\.0\.1/.test(await js(ui(), "document.querySelector('#shield').innerText")), JSON.stringify(S.settings().cookiesOk))
    await js(panel(), "api.call('toggleSite', 'cookies', '127.0.0.1')"); await ses0.cookies.remove('http://localhost:' + base.split(':')[2], 'tp').catch(() => {})
    ok('and blocked again from Settings', S.settings().cookiesOk.length === 0); a.closeTab(emb3.id)
    // a sign-in popup (window.open with a size) stays linked to the page that opened it; a plain link still opens a tab
    const po = await open('/popup-opener'), n0 = a.tabs().length
    await js(po.view.webContents, "void window.open('/popup-child', 'signin', 'width=420,height=560')")
    ok('a sign-in popup reports back to the page that opened it', await until(async () => await js(po.view.webContents, 'window.got') !== null) && JSON.parse(await js(po.view.webContents, 'window.got')).hi === 1, String(await js(po.view.webContents, 'window.got')))
    ok('as a window of its own, not a tab, and sandboxed like a page', a.tabs().length === n0 && JSON.parse(await js(po.view.webContents, 'window.got')).node === 'undefinedundefined', n0 + ' / ' + a.tabs().length)
    const known = new Set(a.tabs().map(x => x.id));     const linked = await js(po.view.webContents, "(() => { const w = window.open('/second', 'linked'); return [!!w, w && w.name, w && w.opener === window] })()")
    ok('a tab opened by a page keeps its link to it (opener and name)', JSON.stringify(linked) === '[true,"linked",true]', JSON.stringify(linked))
    await sleep(800)
    ok('a plain link or window.open without a size still opens a tab', a.tabs().length === n0 + 1, String(a.tabs().length)); for (const t of a.tabs().filter(x => !known.has(x.id))) a.closeTab(t.id)
    await js(po.view.webContents, "void window.open('/popup-child', 'closer')"); await sleep(1200)
    ok('a tab that closes itself leaves no dead tab behind, and the app keeps running', a.tabs().length === n0 && (() => { try { S.push(); return true } catch { return false } })(), String(a.tabs().length))
    await js(po.view.webContents, "void window.open('/second', '_blank')"); await sleep(800)
    ok('a link that stays on the same site navigates the tab instead of opening another', a.tabs().length === n0 && /second/.test(po.view.webContents.getURL()), a.tabs().length + ' ' + po.view.webContents.getURL()); a.closeTab(po.id)
    const nl = await open('/popup-opener'), n1 = a.tabs().length
    await js(nl.view.webContents, "(() => { const l = document.createElement('a'); l.href = '/second'; l.target = '_new'; document.body.append(l); l.click() })()"); await sleep(800)
    ok('a same-site link aimed at a named window (target=_new) navigates the tab too', a.tabs().length === n1 && /second/.test(nl.view.webContents.getURL()), a.tabs().length + ' ' + nl.view.webContents.getURL()); a.closeTab(nl.id)
    a.closeTab(emb.id); a.closeTab(emb2.id)
    // search engine and custom bangs
    const bg = require('./bangs'), mine = [{ trigger: 'npm', url: 'https://www.npmjs.com/search?q=%s' }]
    ok('the search engine can be changed', bg.resolve('cats', { searchEngine: 'ddg' }) === 'https://duckduckgo.com/?q=cats' && bg.resolve('cats').startsWith('https://search.brave.com/'))
    await js(ui(), "api.call('setSetting', 'searchEngine', 'google')"); await sleep(300)
    ok('the engine chosen in the settings is the one used for a search', a.resolve('cats') === 'https://www.google.com/search?q=cats', a.resolve('cats'))
    await js(ui(), "api.call('setSetting', 'searchEngine', 'brave')"); await sleep(300)
    ok('your own bangs work and win over built-in ones', bg.resolve('!npm left pad', { bangs: mine }) === 'https://www.npmjs.com/search?q=left%20pad' && bg.resolve('!g x', { bangs: [{ trigger: 'g', url: 'https://example.com/?q=%s' }] }) === 'https://example.com/?q=x')
    ok('!gh and !gl jump to a repository, an issue or a merge request', bg.resolve('!gh mikedotJS/heliarc') === 'https://github.com/mikedotJS/heliarc' && bg.resolve('!gh mikedotJS/heliarc#12') === 'https://github.com/mikedotJS/heliarc/issues/12' && bg.resolve('!gh o/r!3') === 'https://github.com/o/r/pull/3' && bg.resolve('!gl grp/sub/proj!7') === 'https://gitlab.com/grp/sub/proj/-/merge_requests/7' && bg.resolve('!gl grp/proj#4') === 'https://gitlab.com/grp/proj/-/issues/4')
    ok('and still search when it is not a repository', bg.resolve('!gh react hooks') === 'https://github.com/search?q=react%20hooks' && bg.resolve('!gl runner') === 'https://gitlab.com/search?search=runner' && bg.resolve('!gh x/y', { bangs: [{ trigger: 'gh', url: 'https://git.example/s?q=%s' }] }) === 'https://git.example/s?q=x%2Fy')
    ok('built-in bangs work in capitals too', bg.resolve('!W cats') === 'https://en.wikipedia.org/w/index.php?search=cats')
    ok('names that only exist on every object are not bangs', bg.resolve('!constructor cats').startsWith('https://search.brave.com/') && bg.resolve('!__proto__ cats').startsWith('https://search.brave.com/'))
    await js(ui(), "api.call('setSetting', 'searchEngine', 'constructor')"); await sleep(300)
    ok('an unknown search engine name is refused', S.settings().searchEngine === 'brave', S.settings().searchEngine)
    const ua = () => S.spaceSessions()[0].getUserAgent()
    await js(ui(), "api.call('setSetting', 'fingerprint', false)"); await sleep(300)
    ok('turning fingerprint protection off shows the real browser identity at once', /Electron/.test(ua()), ua())
    await js(ui(), "api.call('setSetting', 'fingerprint', true)"); await sleep(300)
    ok('and turning it back on hides it again, without a restart', !/Electron|Heliarc/.test(ua()), ua())
    S.settings().pwNever.push('https://never.example'); await js(ui(), "api.call('allowPw', 'https://never.example')"); await sleep(300)
    ok('a site the user said "never" to for passwords can be allowed again', !S.settings().pwNever.includes('https://never.example'))
    ok('the bang list has the built-in ones, and your own first and without duplicates', (l => l[0].trigger === 'g' && l[0].url === 'https://example.com/?q=%s' && l.filter(x => x.trigger === 'g').length === 1 && l.find(x => x.trigger === 'yt').name === 'YouTube' && l.find(x => x.trigger === 'npm'))(bg.list([{ trigger: 'g', url: 'https://example.com/?q=%s' }])))
    ok('the new built-in bangs work', bg.resolve('!so left pad') === 'https://stackoverflow.com/search?q=left%20pad' && bg.resolve('!gm paris') === 'https://www.google.com/maps/search/paris')
    // a file on this computer opens as a page: by its path in the address bar, and from the system (Open with…)
    const page = path.join(os.tmpdir(), 'heliarc test page.html'); fs.writeFileSync(page, '<title>Opened from disk</title><p>local file</p>')
    ok('a path to a file on this computer opens it instead of searching', bg.resolve(page) === require('url').pathToFileURL(page).href && bg.resolve('"' + page + '"') === bg.resolve(page) && bg.resolve(os.tmpdir() + '/no such file.html').startsWith('https://search.'), bg.resolve(page))
    ok('and the system can hand over web page files only', bg.localFile(page, true) === bg.resolve(page) && bg.localFile(process.execPath, true) === null && bg.localFile('page.html', true) === null)
    const fileTab = a.newTab(page); await sleep(1500); await until(async () => fileTab.title === 'Opened from disk')
    ok('the page shows', fileTab.title === 'Opened from disk', fileTab.title); a.closeTab(fileTab.id); fs.rmSync(page, { force: true })
    a.openCmd('new'); await sleep(900)
    const typed = async v => js(a.cmd().webContents, `(async () => { const i = document.getElementById('in'); i.value = ${JSON.stringify(v)}; i.oninput(); await new Promise(r => setTimeout(r, 300)); return [...document.querySelectorAll('.row')].map(r => r.textContent) })()`)
    const listed = await typed('!yt'), going = await typed('!yt lofi')
    const tagged = await js(a.cmd().webContents, `(() => { const t = document.getElementById('tag'), i = document.getElementById('in'); const s = [t.hidden, t.textContent, getComputedStyle(t).backgroundColor, i.value]; i.setSelectionRange(0, 0); i.onkeydown({ key: 'Backspace', preventDefault() {} }); return [s, t.hidden, i.value] })()`)
    // a visited site is offered as the end of what is typed: selected, so typing goes on over it; Tab accepts, Backspace drops it
    const cw = () => a.cmd().webContents, seen = await js(cw(), "api.call('history', '127.0.0')")
    const autoc = (v, ev) => js(cw(), `(async () => { const i = document.getElementById('in'); i.value = ${JSON.stringify(v)}; i.oninput(${ev || ''}); await new Promise(r => setTimeout(r, 300)); return [i.value, i.selectionStart, i.selectionEnd, document.querySelector('.row').textContent] })()`)
    const offered = await autoc('127.0.0')
    ok('typing the start of a visited site offers its address, the rest selected', seen.length > 0 && offered[0] === '127.0.0.1' && offered[1] === 7 && offered[2] === 9, JSON.stringify([seen.length, offered]))
    ok('and the first line of the list is that site', /Open “127\.0\.0\.1” in a new tab/.test(offered[3]), offered[3])
    const accepted = await js(cw(), "(() => { const i = document.getElementById('in'); i.onkeydown({ key: 'Tab', preventDefault() {} }); return [i.value, i.selectionStart, i.selectionEnd] })()")
    ok('Tab accepts it', JSON.stringify(accepted) === '["127.0.0.1",9,9]', JSON.stringify(accepted))
    const deleted = await autoc('127.0.0', "{ inputType: 'deleteContentBackward' }")
    ok('deleting does not bring it back', deleted[0] === '127.0.0' && deleted[1] === 7 && deleted[2] === 7, JSON.stringify(deleted))
    const nope = await autoc('qqqnever'), spaced = await autoc('127.0.0 x')
    ok('an unknown site, or a search with spaces, offers nothing', nope[0] === 'qqqnever' && spaced[0] === '127.0.0 x', JSON.stringify([nope, spaced]))
    a.closeCmd(); await sleep(300)
    ok('a full bang becomes a tag in the site\'s colour, and only the search stays typed', JSON.stringify(tagged[0]) === JSON.stringify([false, 'YouTube', 'rgb(255, 0, 51)', 'lofi']), JSON.stringify(tagged[0]))
    ok('Backspace at the start turns the tag back into text', tagged[1] === true && tagged[2] === '!yt lofi', JSON.stringify(tagged.slice(1)))
    ok('typing ! in the command bar lists the matching bangs', /!yt.*YouTube/.test(listed[0]), JSON.stringify(listed))
    ok('and a full bang says where it will search', /Search YouTube for “lofi”/.test(going[0]), JSON.stringify(going))
    await js(ui(), "api.call('editSpace', 1, { name: ' Studio ', icon: 'palette', c1: '#112233', c2: 'red' })"); await sleep(300)
    ok('a space can be renamed and given another icon and colour', S.SPACES[1].name === 'Studio' && S.SPACES[1].icon === 'palette' && S.SPACES[1].c1 === '#112233' && S.SPACES[1].c2 === '#2b6fff', JSON.stringify(S.SPACES[1]))
    ok('and it is kept in the settings, so it comes back after a restart', S.settings().spaces[1]?.name === 'Studio' && !('c2' in S.settings().spaces[1]), JSON.stringify(S.settings().spaces))
    await js(ui(), "api.call('editSpace', 3, { name: 'Hacked' })"); await sleep(200)
    ok('the Private space cannot be changed', S.SPACES[3].name === 'Private')
    await js(ui(), "api.call('editSpace', 1, { name: 'Work', icon: 'briefcase', c1: '#0aa6a6', c2: '#2b6fff' })"); await sleep(200)
    { const sd = await open('/'); a.activate(sd.id); await sleep(300); const w = a.win().getContentBounds().width, L = S.content()
      await js(ui(), "api.call('setSetting', 'sidebarSide', 'right')"); await sleep(400)
      const R = S.content(), page = sd.view.getBounds()
      ok('the sidebar can go to the right: the page moves to the left edge', L.x > 100 && R.x < 20 && R.w === L.w && page.x === R.x && page.x + page.width <= w - 100, JSON.stringify({ L, R, page, w }))
      ok('the sidebar page knows it is on the right', await js(ui(), "document.body.classList.contains('right') && getComputedStyle(document.getElementById('side')).marginLeft !== '0px'"))
      await js(ui(), "api.call('setSetting', 'sidebarSide', 'sideways')"); await sleep(200)
      ok('anything but left or right is ignored', S.settings().sidebarSide === 'right')
      await js(ui(), "api.call('toggleSidebar')"); await sleep(300)
      ok('a collapsed sidebar reveals from the right edge too', S.edge().getBounds().x > w - 20, JSON.stringify(S.edge().getBounds()))
      await js(ui(), "api.call('toggleSidebar')"); await sleep(300)
      await js(ui(), "api.call('setSetting', 'sidebarSide', 'left')"); await sleep(400)
      ok('and back to the left', S.content().x === L.x && S.settings().sidebarSide === 'left'); a.closeTab(sd.id) }
    ok('built-in bangs still work', bg.resolve('!w cats') === 'https://en.wikipedia.org/w/index.php?search=cats')
    // ads can be allowed on one site
    const sitePage = await open('/'); a.activate(sitePage.id); await sleep(300)
    await js(ui(), "api.call('toggleSite', 'ads')"); await sleep(400)
    ok('ads can be allowed on the current site', S.settings().adblockOff.includes('127.0.0.1'), JSON.stringify(S.settings().adblockOff))
    await js(ui(), "api.call('toggleSite', 'ads')"); await sleep(400)
    ok('and blocked again', !S.settings().adblockOff.includes('127.0.0.1'))
    // the Site protections window: this site's switches and every site with something turned off
    await js(ui(), "api.call('openPanel', 'protections')"); await until(async () => js(panel(), "document.querySelectorAll('[data-a=prot]').length === 3"))
    ok('the window lists the three protections of the current site, all on', await js(panel(), "[...document.querySelectorAll('[data-a=prot]')].every(i => i.checked) && /127\\.0\\.0\\.1/.test(document.body.innerText)"))
    await js(panel(), "document.querySelector('[data-kind=ads]').click()"); await sleep(1500)
    ok('turning one off applies to that site only', S.settings().adblockOff.join() === '127.0.0.1' && S.settings().webrtcOff.length === 0, JSON.stringify(S.settings().adblockOff))
    await js(panel(), "document.querySelector('[data-kind=webrtc]').click()"); await sleep(1500)
    ok('WebRTC follows the site it is on', sitePage.view.webContents.getWebRTCIPHandlingPolicy() === 'default', sitePage.view.webContents.getWebRTCIPHandlingPolicy())
    ok('the sidebar counts what is off here', /2 protections off on 127\.0\.0\.1/.test(await js(ui(), "document.querySelector('#shield').innerText")), await js(ui(), "document.querySelector('#shield').innerText"))
    ok('and the site is listed with what is off', await until(async () => js(panel(), "/Off: ad and tracker blocker, hide my local network address/.test(document.body.innerText)")))
    await js(panel(), "document.querySelector('[data-a=protReset]').click()"); await sleep(1500)
    ok('turning everything back on resets the site', S.settings().adblockOff.length === 0 && S.settings().webrtcOff.length === 0 && sitePage.view.webContents.getWebRTCIPHandlingPolicy() === 'default_public_interface_only')
    S.closePanel(); await sleep(300)
    a.closeTab(sitePage.id)
    // site permissions: ask once, remember, and let the user change their mind
    const { dialog } = require('electron'), realBox = dialog.showMessageBox; let asked = []
    dialog.showMessageBox = async (_, o) => { asked.push(o.message); return { response: 1, checkboxChecked: true } }
    const pp = await open('/'); const notif = () => js(pp.view.webContents, 'Notification.requestPermission()')
    ok('a site is asked before it can show notifications', await notif() === 'granted' && asked.length === 1 && /127.0.0.1 wants to show notifications/.test(asked[0]), JSON.stringify(asked))
    ok('the answer is remembered', S.settings().sitePerms['127.0.0.1']?.notifications === true)
    await notif(); ok('and it is not asked twice', asked.length === 1)
    await js(ui(), "api.call('setSitePerm', '127.0.0.1', 'notifications', false)"); await sleep(300)
    ok('a remembered permission can be changed', S.settings().sitePerms['127.0.0.1'].notifications === false)
    await js(ui(), "api.call('setSitePerm', '127.0.0.1', 'notifications', null)"); await sleep(300)
    ok('or forgotten', !S.settings().sitePerms['127.0.0.1'])
    ok('a site cannot read the names of the cameras, microphones and speakers before it is allowed, as in Chrome', await js(pp.view.webContents, 'navigator.mediaDevices.enumerateDevices().then(l => l.every(d => !d.label && !d.deviceId))'))
    const wcP = pp.view.webContents, asks = asked.length
    ok('the screen can be kept awake without a question', await wcP.executeJavaScript("navigator.wakeLock.request('screen').then(l => (l.release(), 'ok'), e => e.name)", true) === 'ok')
    ok('copy buttons work without a question', await wcP.executeJavaScript("navigator.clipboard.writeText('x').then(() => 'ok', e => e.name)", true) === 'ok' && asked.length === asks)
    S.settings().sitePerms['127.0.0.1'] = { camera: true }
    ok('a camera allowed for the site shows as granted to the page', await wcP.executeJavaScript("navigator.permissions.query({ name: 'camera' }).then(p => p.state)") === 'granted')
    S.settings().sitePerms['127.0.0.1'] = { camera: false }
    ok('a camera refused for the site shows as denied', await wcP.executeJavaScript("navigator.permissions.query({ name: 'camera' }).then(p => p.state)") === 'denied')
    delete S.settings().sitePerms['127.0.0.1']
    ok('a camera and microphone not asked yet are not reported as blocked (Meet would never ask)', await wcP.executeJavaScript("Promise.all(['camera', 'microphone'].map(n => navigator.permissions.query({ name: n }).then(p => p.state)))").then(r => r.join()) === 'granted,granted')
    dialog.showMessageBox = async (_, o) => { asked.push(o.message); return { response: 0, checkboxChecked: false } } // a mailto: link asks before opening the mail app (blocked here)
    await wcP.executeJavaScript("location.href = 'mailto:a@b.c'", true); await sleep(600)
    ok('a mailto: link asks before opening another app', /127.0.0.1 wants to open mailto: links in another app/.test(asked.at(-1)), asked.at(-1))
    const nAsked = asked.length; await wcP.executeJavaScript("location.href = 'file:///C:/Windows/notepad.exe'", true); await sleep(600)
    ok('a file: link is never handed over', asked.length === nAsked)
    // devices (USB, serial), a page that refuses to close, a crashed tab, a password-protected page
    dialog.showMessageBox = async (_, o) => { asked.push(o.message); return { response: 0, checkboxChecked: false } }
    const nDev = asked.length
    wcP.executeJavaScript("void navigator.usb.requestDevice({ filters: [] }).catch(() => {})", true); await sleep(1500) // not awaited: with no chooser the request would wait forever
    ok('a USB device request opens the picker', /wants to connect to a USB device/.test(asked[nDev] || ''), asked[nDev])
    wcP.executeJavaScript("void navigator.serial.requestPort().catch(() => {})", true); await sleep(1500)
    ok('and so does a serial port request', /wants to connect to a serial device/.test(asked.at(-1)), asked.at(-1))
    const { dialog: dlg } = require('electron'), realSync = dlg.showMessageBoxSync; let answer = 1
    dlg.showMessageBoxSync = () => answer
    await wcP.executeJavaScript("addEventListener('beforeunload', e => { e.preventDefault(); e.returnValue = '' }); 1", true)
    S.userClose(pp.id); await sleep(1200)
    ok('a page that asks "Leave site?" stays open when the user says Stay', !!a.tabs().find(t => t.id === pp.id))
    answer = 0; S.userClose(pp.id); await sleep(1200)
    ok('and closes when the user says Leave', !a.tabs().find(t => t.id === pp.id))
    dlg.showMessageBoxSync = realSync
    const cr = await open('/'); cr.view.webContents.forcefullyCrashRenderer(); await sleep(1500)
    ok('a crashed tab says so, on a screen of its own with a way out', /crashed/.test(cr.error || '') && cr.title === 'This tab crashed' && await js(cr.view.webContents, `[...document.querySelectorAll('.acts button')].map(b => b.textContent).join()`) === 'Reload tab', cr.error + ' | ' + cr.title)
    await js(cr.view.webContents, `document.querySelector('.acts .primary').click()`); await sleep(1500)
    ok('and reloading brings the page back', cr.title !== 'This tab crashed' && !cr.error, cr.title + ' | ' + cr.error); a.closeTab(cr.id)
    const sec = a.newTab(base + '/secret'); await sleep(1500)
    ok('a password-protected page asks for a sign-in', S.authCurrent()?.info?.realm === 'Test area', JSON.stringify(S.authCurrent()?.info))
    ok('the sign-in window explains who is asking', /Test area/.test(await S.authCurrent().w.contentView.children[0].webContents.executeJavaScript("document.querySelector('#why').textContent")))
    S.authCurrent().finish({ user: 'mike', pass: 'pw' }); await sleep(1500)
    ok('and the page opens once signed in', /Welcome/.test(sec.title || ''), sec.title); a.closeTab(sec.id)
    // an invalid certificate: a warning first, the page only if the user insists (skipped where openssl is missing)
    const key = path.join(os.tmpdir(), 'heliarc-test.key'), crt = path.join(os.tmpdir(), 'heliarc-test.crt')
    if (require('child_process').spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '1', '-subj', '/CN=localhost']).status === 0) {
      const tls = require('https').createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(crt) }, (q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end('<title>Secure page</title>ok') })
      await new Promise(r => tls.listen(0, r)); const url = 'https://localhost:' + tls.address().port + '/'; let pick = 1
      const bad = a.newTab(url); await sleep(2500)
      ok('an invalid certificate shows a warning screen and the page stays closed', /localhost isn’t private/.test(bad.title) && bad.title !== 'Secure page' && !!bad.error && bad.url === url, bad.title + ' | ' + bad.error + ' | ' + bad.url)
      ok('with a safe way out first and the risky one marked', await js(bad.view.webContents, `[...document.querySelectorAll('.acts button')].map(b => (b.classList.contains('primary') ? 'primary' : b.classList.contains('danger') ? 'danger' : '') + ':' + b.textContent).join('|')`) === 'primary:Go back to safety|danger:Continue anyway (unsafe)')
      await js(bad.view.webContents, `document.querySelector('.acts .danger').click()`); await sleep(2500)
      ok('and opens once the user continues anyway', bad.title === 'Secure page' && S.trustedCerts.has('localhost'), bad.title); a.closeTab(bad.id); S.trustedCerts.clear()
      S.openPeek(url.replace('localhost', '127.0.0.1')); await sleep(2500)
      ok('an invalid certificate in Peek shows the warning screen too, without a box', /isn’t private/.test(S.peek()?.view.webContents.getTitle() || ''), S.peek()?.view.webContents.getTitle()); S.closePeek(); tls.close()
    }
    dialog.showMessageBox = realBox
    // pages that can't load: one screen with a clear cause and a way out, in the tab
    const closedPort = await new Promise(r => { const srv = require('net').createServer().listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => r(p)) }) }) // a port nobody listens on
    const closedUrl = 'http://127.0.0.1:' + closedPort + '/', refused = a.newTab(closedUrl); await until(async () => refused.title === '127.0.0.1 refused to connect')
    ok('a site that refuses the connection says so', refused.title === '127.0.0.1 refused to connect' && !!refused.error && refused.url === closedUrl, refused.title + ' | ' + refused.error + ' | ' + refused.url + ' | ' + refused.sys?.detail)
    ok('and offers Try again, with the technical details folded away', await js(refused.view.webContents, `document.querySelector('.acts .primary').textContent + '|' + document.querySelector('details').open`) === 'Try again|false')
    await js(refused.view.webContents, `document.querySelector('.acts .primary').click(); document.querySelector('.acts .primary').textContent`); await sleep(2000)
    ok('trying again that fails again says so instead of looking frozen', await js(refused.view.webContents, `!document.getElementById('again').hidden && /Still not working/.test(document.getElementById('again').textContent)`))
    a.closeTab(refused.id)
    S.openPeek(closedUrl); await until(async () => S.peek()?.view.webContents.getTitle() === '127.0.0.1 refused to connect')
    ok('a link opened in Peek that fails gets the same screen', S.peek()?.sys?.kind === 'refused' && S.peek().view.webContents.getTitle() === '127.0.0.1 refused to connect', S.peek()?.view.webContents.getTitle())
    S.closePeek()
    S.openExternal(closedUrl); await until(async () => S.little()?.view.webContents.getTitle() === '127.0.0.1 refused to connect')
    ok('and so does the Little window, which keeps the real address for "Open in a tab"', S.little()?.sys?.kind === 'refused' && S.little().view.webContents.getTitle() === '127.0.0.1 refused to connect' && S.realUrl?.(S.little().view.webContents, S.little()) === closedUrl, S.little()?.view.webContents.getTitle())
    S.little()?.win.close(); await sleep(500)
    // sites the user blocked: a screen instead of the site, in every way a page can open, until the user unblocks it
    const pvb = require('./lib/privacy'), L = ['reddit.com', 'youtube.com/shorts']
    ok('a blocked site covers its subdomains, not look-alike names', pvb.blockedBy(L, 'https://old.reddit.com/r/x') === 'reddit.com' && pvb.blockedBy(L, 'https://www.reddit.com/') === 'reddit.com' && !pvb.blockedBy(L, 'https://notreddit.com/'))
    ok('a precise address covers the pages under it only', pvb.blockedBy(L, 'https://www.youtube.com/shorts/abc') === 'youtube.com/shorts' && !pvb.blockedBy(L, 'https://youtube.com/watch?v=1') && !pvb.blockedBy(L, 'https://youtube.com/shortsx'))
    ok('with an empty list nothing is blocked', !pvb.blockedBy([], 'https://reddit.com/') && !pvb.blockedBy(undefined, 'https://reddit.com/'))
    const mon = (h, m = 0) => new Date(2026, 10, 16, h, m), tue = (h, m = 0) => new Date(2026, 10, 17, h, m) // Monday and Tuesday 16-17 November 2026
    const wk = { days: [1, 2, 3, 4, 5], from: '09:00', to: '18:00' }, night = { days: [1], from: '22:00', to: '07:00' }
    ok('a schedule blocks on its days between its hours only', pvb.blockOn(wk, mon(10)) && !pvb.blockOn(wk, mon(18)) && !pvb.blockOn(wk, mon(8, 59)) && !pvb.blockOn(wk, new Date(2026, 10, 15, 10)) && pvb.blockOn(undefined))
    ok('a night schedule runs past midnight, counted on the day it started; from = to is the whole day', pvb.blockOn(night, mon(23)) && pvb.blockOn(night, tue(6, 59)) && !pvb.blockOn(night, tue(7)) && !pvb.blockOn(night, mon(3)) && pvb.blockOn({ days: [1], from: '00:00', to: '00:00' }, mon(15)))
    ok('a paused site is not blocked until its pause ends', pvb.activeBlocks({ blockedSites: L, blockPauses: { 'reddit.com': Date.now() + 6e4 } }).join() === 'youtube.com/shorts' && pvb.activeBlocks({ blockedSites: L, blockPauses: { 'reddit.com': Date.now() - 1 } }).length === 2)
    const opened = await open('/cookie')
    const bad = await js(panel(), "api.call('blockSite', 'not a site')"), added = await js(panel(), "api.call('blockSite', 'http://127.0.0.1/')"), twice = await js(panel(), "api.call('blockSite', '127.0.0.1')")
    ok('blocking refuses what is not a site address, and a site already blocked', /Enter a site address/.test(bad?.error) && added?.entry === '127.0.0.1' && /already blocked/.test(twice?.error), JSON.stringify([bad, added, twice]))
    await until(async () => opened.title === '127.0.0.1 is blocked')
    ok('a tab already open on the site shows the blocked screen right away', opened.title === '127.0.0.1 is blocked' && opened.url === base + '/cookie', opened.title + ' | ' + opened.url)
    ok('with Go back first, then Pause 5 min and Unblock', await js(opened.view.webContents, `[...document.querySelectorAll('.acts button')].map(b => (b.classList.contains('primary') ? 'primary:' : '') + b.textContent).join('|')`) === 'primary:Go back|Pause 5 min|Unblock')
    const fresh = a.newTab(base + '/whoami'); await until(async () => fresh.title === '127.0.0.1 is blocked')
    ok('a new tab on the site is blocked before the site is reached', fresh.title === '127.0.0.1 is blocked', fresh.title)
    const pvTab = a.newTab(base + '/whoami', S.SPACES.findIndex(x => x.private)); await until(async () => pvTab.sys?.kind === 'blocked')
    ok('the Private space blocks it too', pvTab.sys?.kind === 'blocked'); a.closeTab(pvTab.id)
    S.openPeek(base + '/whoami'); await until(async () => S.peek()?.view.webContents.getTitle() === '127.0.0.1 is blocked')
    ok('and so does Peek', S.peek()?.view.webContents.getTitle() === '127.0.0.1 is blocked', S.peek()?.view.webContents.getTitle()); S.closePeek()
    await js(opened.view.webContents, "document.querySelectorAll('.acts button')[1].click()"); await until(async () => opened.title === 'Cookie set' && fresh.title === 'Who')
    ok('Pause 5 min opens the site for 5 minutes, in every page it was blocking', S.settings().blockPauses['127.0.0.1'] - Date.now() > 4.9 * 6e4 && opened.title === 'Cookie set' && fresh.title === 'Who', opened.title + ' | ' + fresh.title + ' | ' + JSON.stringify(S.settings().blockPauses) + ' ' + Date.now())
    S.settings().blockPauses['127.0.0.1'] = Date.now() - 1; S.applyBlocks(); await until(async () => opened.title === '127.0.0.1 is blocked' && fresh.title === '127.0.0.1 is blocked')
    ok('when the pause ends the site is blocked again, in the pages still on it too', opened.title === '127.0.0.1 is blocked' && fresh.title === '127.0.0.1 is blocked', opened.title + ' | ' + fresh.title)
    const hm = t => new Date(t).toTimeString().slice(0, 5)
    await js(panel(), `api.call('blockSchedule', '127.0.0.1', { days: [0, 1, 2, 3, 4, 5, 6], from: '${hm(Date.now() + 2 * 3.6e6)}', to: '${hm(Date.now() + 3 * 3.6e6)}' })`); await until(async () => opened.title === 'Cookie set' && fresh.title === 'Who')
    ok('outside its schedule a blocked site opens, and its open pages come back', opened.title === 'Cookie set' && fresh.title === 'Who', opened.title + ' | ' + fresh.title)
    await js(panel(), `api.call('blockSchedule', '127.0.0.1', { days: [0, 1, 2, 3, 4, 5, 6], from: '${hm(Date.now() - 3.6e6)}', to: '${hm(Date.now() + 3.6e6)}' })`); await until(async () => opened.title === '127.0.0.1 is blocked')
    const why = await js(opened.view.webContents, "document.querySelector('#why').textContent")
    ok('inside its schedule it is blocked again, and the screen says until when', opened.title === '127.0.0.1 is blocked' && /^Your schedule blocks it until \d\d:\d\d\. Pause it/.test(why), why)
    const sched = S.settings().blockSchedules['127.0.0.1']
    await js(panel(), `api.call('blockSchedule', '127.0.0.1', ${JSON.stringify({ ...sched, strict: true })})`); await until(async () => opened.sys?.locked && await js(opened.view.webContents, "document.querySelectorAll('.acts button').length") === 1)
    const lockedBtns = await js(opened.view.webContents, "[...document.querySelectorAll('.acts button')].map(b => b.textContent).join('|')"), lockedWhy = await js(opened.view.webContents, "document.querySelector('#why').textContent")
    ok('strict: the blocked screen loses Pause and Unblock while the period runs, and says so', lockedBtns === 'Go back' && /Strict mode is on/.test(lockedWhy), lockedBtns + ' | ' + lockedWhy)
    await js(panel(), "api.call('unblockSite', '127.0.0.1')"); await js(panel(), "api.call('pauseBlock', '127.0.0.1')"); await js(panel(), `api.call('blockSchedule', '127.0.0.1', null)`); await js(panel(), `api.call('blockSchedule', '127.0.0.1', ${JSON.stringify({ ...sched, strict: false })})`)
    ok('strict: unblock, pause, schedule change and turning strict off are all refused while blocked', S.settings().blockedSites.includes('127.0.0.1') && !(S.settings().blockPauses['127.0.0.1'] > Date.now()) && S.settings().blockSchedules['127.0.0.1']?.strict === true && opened.sys?.kind === 'blocked', JSON.stringify(S.settings().blockSchedules))
    S.settings().blockSchedules['127.0.0.1'] = { ...sched, strict: false }; S.applyBlocks(); await until(async () => !opened.sys?.locked && await js(opened.view.webContents, "document.querySelectorAll('.acts button').length") === 3) // what the end of the period gives back: the screen gets its buttons again
    await js(opened.view.webContents, "document.querySelectorAll('.acts button')[2].click()"); await until(async () => opened.title === 'Cookie set' && fresh.title === 'Who')
    ok('Unblock removes it from the list, with its schedule, and opens every page it was blocking', !S.settings().blockedSites.length && !Object.keys(S.settings().blockSchedules).length && opened.title === 'Cookie set' && fresh.title === 'Who', opened.title + ' | ' + fresh.title)
    await js(panel(), "api.call('blockSite', '127.0.0.1/whoami')"); await until(async () => fresh.sys?.kind === 'blocked')
    ok('a precise address blocks its page and leaves the rest of the site open', fresh.sys?.kind === 'blocked' && !opened.sys, opened.title)
    await js(panel(), "api.call('unblockSite', '127.0.0.1/whoami')"); await until(async () => fresh.title === 'Who'); a.closeTab(opened.id); a.closeTab(fresh.id)
    const gone = a.newTab('http://no-such-host.invalid/'); await sleep(4000)
    ok('an address that does not exist says so (or says offline when there is no network)', /^We can’t find no-such-host.invalid$|^You’re offline$/.test(gone.title), gone.title); a.closeTab(gone.id)
    const off = a.newTab(S.SYSTEM + '#' + encodeURIComponent(JSON.stringify({ kind: 'offline', url: base + '/', host: '127.0.0.1', tries: 1 }))); await sleep(1500)
    ok('the offline screen reloads the page by itself when the connection is back', off.title === 'You’re offline')
    ok('the offline screen is the Red Room of the Black Lodge, drawn in two colours', await js(off.view.webContents, `new Promise(r => setTimeout(() => { const i = document.getElementById('lodge'); if (!i || !i.naturalWidth) return r('no picture'); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let k = 0; k < d.length; k += 4) seen.add(d[k] + ',' + d[k + 1] + ',' + d[k + 2] + ',' + d[k + 3]); r(c.width + 'x' + c.height + ' ' + seen.size) }, 800))`) === '512x384 2', 'the picture of the offline screen')
    const dance = await js(off.view.webContents, `new Promise(r => { const i = document.getElementById('lodge'), still = i.src, seen = new Set(); dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true })); const t = setInterval(() => seen.add(i.src.length), 60); setTimeout(() => { clearInterval(t); r(JSON.stringify([seen.size >= 6, i.src === still])) }, 800); setTimeout(() => r('late'), 6000) })`)
    ok('Space makes the Man from Another Place dance in the room (many different pictures)', dance === '[true,false]', dance)
    await sleep(3000)
    ok('and when the dance is over the room is back as it was', await js(off.view.webContents, `!!document.getElementById('lodge').src`))
    await js(off.view.webContents, `dispatchEvent(new Event('online'))`); await sleep(2000)
    ok('and it did', off.title !== 'You’re offline' && off.url.startsWith(base), off.title + ' | ' + off.url); a.closeTab(off.id)
    // a page that stops responding: a card over the tab, not a native box
    const hang = await open('/'); a.activate(hang.id); await sleep(300)
    hang.view.webContents.emit('unresponsive'); await sleep(500)
    ok('a page that stops responding gets a card over the tab', S.hungTab() === hang && S.hungUi().getVisible() && JSON.stringify(S.hungUi().getBounds()) === JSON.stringify(hang.view.getBounds()))
    await js(S.hungUi().webContents, `document.getElementById('wait').click()`); await sleep(400)
    ok('Wait puts it away', S.hungTab() === null && !S.hungUi().getVisible())
    hang.view.webContents.emit('unresponsive'); await sleep(300); hang.view.webContents.emit('responsive'); await sleep(300)
    ok('and it goes away by itself when the page answers again', S.hungTab() === null && !S.hungUi().getVisible()); a.closeTab(hang.id)
    // a download that fails says so and can be started again
    let hits = 0, cutting = true; const flaky = require('http').createServer((q, r) => { hits++; r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': 100000, 'Content-Disposition': 'attachment; filename="flaky.bin"' }); cutting ? (r.write(Buffer.alloc(1000)), setTimeout(() => r.destroy(), 100)) : r.end(Buffer.alloc(100000)) })
    await new Promise(r => flaky.listen(0, '127.0.0.1', r)); const dlHost = await open('/'); a.activate(dlHost.id); await sleep(300)
    dlHost.view.webContents.downloadURL('http://127.0.0.1:' + flaky.address().port + '/flaky.bin'); await until(async () => S.downloads().some(d => d.name === 'flaky.bin' && d.state === 'interrupted'), 20000)
    const failedDl = S.downloads().find(d => d.name === 'flaky.bin'); await sleep(500)
    ok('a failed download is marked failed', failedDl?.state === 'interrupted', JSON.stringify(failedDl))
    ok('and the sidebar says so with a Retry button', /Download failed/.test(await js(ui(), "document.querySelector('#dl').innerText")) && await js(ui(), "!!document.querySelector('#dl [data-dl=retry]')"))
    cutting = false; await js(ui(), "document.querySelector('#dl [data-dl=retry]').click()"); await until(async () => S.downloads().some(d => d.name.startsWith('flaky') && d.state === 'completed'), 10000)
    ok('Retry downloads it again and the failed entry is gone', S.downloads().filter(d => d.name.startsWith('flaky')).length === 1, JSON.stringify(S.downloads().map(d => d.name + ':' + d.state)))
    for (const d of S.downloads().filter(x => x.name.startsWith('flaky'))) { await js(ui(), `api.call('delDownload', ${d.id})`); fs.rmSync(d.path, { force: true }) }
    flaky.close(); a.closeTab(dlHost.id)
    // design system: tokens, components and the guard that keeps hard-coded values out of migrated screens
    if (!require('electron').app.isPackaged) { // the guard needs Node on the source files: a packaged app has neither (RunAsNode fuse off, ui inside app.asar), npm run ds:check runs it in CI
      const dsRun = require('child_process').spawnSync(process.execPath, ['scripts/ds-check.js'], { cwd: __dirname, encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
      ok('the design-system guard passes (token contrast, no hand-written colours or sizes in migrated screens)', dsRun.status === 0, dsRun.stderr + dsRun.stdout)
      { // the guard really fails when a screen writes a colour, a font size or a radius by hand
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'heliarc-ds-')); for (const f of fs.readdirSync(path.join(__dirname, 'ui')).filter(x => /\.(html|css)$/.test(x))) fs.copyFileSync(path.join(__dirname, 'ui', f), path.join(tmp, f))
        fs.appendFileSync(path.join(tmp, 'hung.html'), '<style>b { color: #ff0000; font-size: 13px; border-radius: 7px }</style>')
        const bad = require('child_process').spawnSync(process.execPath, ['scripts/ds-check.js'], { cwd: __dirname, encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', DS_UI: tmp } })
        ok('and it fails when a migrated screen writes a colour, a font size or a radius by hand', bad.status === 1 && /#ff0000/.test(bad.stderr) && /font-size: 13px/.test(bad.stderr) && /border-radius: 7px/.test(bad.stderr), bad.stderr)
        fs.rmSync(tmp, { recursive: true, force: true })
      }
    }
    const dsTab = a.newTab(require('url').pathToFileURL(path.join(__dirname, 'ui', 'design-system.html')).href); await sleep(1500)
    const dsWc = dsTab.view.webContents, pageBg = () => dsWc.executeJavaScript("getComputedStyle(document.body).backgroundColor")
    const ntWc = a.newTab(''); await sleep(1500); await until(async () => /New tab/.test(ntWc.title) || ntWc.view)
    ok('the new tab page is styled by the design system (its background in either theme, not the browser default)', await until(async () => js(ntWc.view.webContents, "['rgb(22, 22, 26)', 'rgb(244, 244, 248)'].includes(getComputedStyle(document.body).backgroundColor)")), await js(ntWc.view.webContents, 'getComputedStyle(document.body).backgroundColor')); a.closeTab(ntWc.id)
    ok('the showcase page shows every colour token and every component', await dsWc.executeJavaScript("[document.querySelectorAll('#colours .sw').length, document.querySelectorAll('.ds-btn').length >= 8, !!document.querySelector('.ds-field.is-error'), !!document.querySelector('.ds-check input:checked'), !!document.querySelector('.ds-modal')].join()") === '12,true,true,true,true')
    await dsWc.executeJavaScript("document.documentElement.dataset.theme = 'light'"); const light = await pageBg()
    await dsWc.executeJavaScript("document.documentElement.dataset.theme = 'dark'"); const dark = await pageBg()
    await dsWc.executeJavaScript("document.documentElement.dataset.theme = 'dark'"); dsWc.focus(); dsWc.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' }); dsWc.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' }); await sleep(300)
    ok('a select has its own chevron with room on its right', await dsWc.executeJavaScript("(() => { const c = getComputedStyle(document.querySelector('.ds-select')); return c.appearance === 'none' && parseFloat(c.paddingRight) >= 30 && c.backgroundImage.includes('svg+xml') })()"))
    ok('keyboard focus is visible on a component (a solid 2px ring)', await dsWc.executeJavaScript("(() => { const e = document.activeElement, c = getComputedStyle(e); return [e.tagName, c.outlineStyle, c.outlineWidth].join() })()") === 'BUTTON,solid,2px')
    ok('and follows the light and the dark theme', light === 'rgb(244, 244, 248)' && dark === 'rgb(22, 22, 26)', light + ' | ' + dark); a.closeTab(dsTab.id)
    // private space: nothing is kept
    const PV = 3, pses = S.spaceSessions()[PV], histBefore = S.history().length
    const pt = await open('/cookie', PV); const pt2 = await open('/private-page', PV)
    ok('the private space stores its cookies in memory only', (await pses.cookies.get({ name: 'who' })).length === 1 && !require('electron').session.fromPartition('private').storagePath)
    ok('private tabs are not saved with the session', S.snapshot().tabs.every(t => t.space !== PV))
    ok('private pages never reach the history', S.history().length === histBefore && !S.history().some(h => h.url.endsWith('/private-page')))
    pt2.view.webContents.downloadURL(base + '/file.bin'); await until(async () => S.downloads().some(d => d.private && d.state === 'completed'), 10000)
    require('./lib/store').flushAll(); const onDisk = () => { try { return JSON.parse(fs.readFileSync(path.join(require('electron').app.getPath('userData'), 'downloads.json'), 'utf8')) } catch { return [] } }
    ok('a download made in the private space is listed but never written to disk', S.downloads().some(d => d.private) && !onDisk().some(d => d.private), JSON.stringify(onDisk().map(d => d.name)))
    await js(ui(), "api.call('move', " + pt2.id + ", 'fav')"); await sleep(300)
    ok('a private tab cannot be made a favorite', !pt2.fav)
    a.switchSpace(0); await sleep(400)
    ok('the command bar and sidebar are not told about private tabs while another space is open', !(await js(ui(), 'state.tabs.some(t => t.space === ' + PV + ')')))
    ok('the library is not told about private downloads while another space is open', !(await js(ui(), 'state.downloads.some(d => d.private)')))
    a.closeTab(pt.id); await sleep(300); ok('closing one private tab keeps the session', (await pses.cookies.get({ name: 'who' })).length === 1)
    a.closeTab(pt2.id); await sleep(800)
    ok('closing the last private tab wipes everything and goes home', (await pses.cookies.get({ name: 'who' })).length === 0 && S.space() === 0 && !S.downloads().some(d => d.private))
    a.switchSpace(0)
    // importing from other browsers: build the same files they write, read them back
    { const I = require('./lib/importers'), { DatabaseSync } = require('node:sqlite'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heliarc-imp-')), db = (n, sql) => { const f = path.join(dir, n), d = new DatabaseSync(f); d.exec(sql); d.close(); return f }
      const t0 = Date.now() - 60000
      const chrome = db('History', `create table urls(id integer primary key, url text, title text, last_visit_time integer); insert into urls(url, title, last_visit_time) values ('https://c.example/', 'Chrome page', ${(t0 + 11644473600000) * 1000}), ('chrome://settings', 'skip', 5)`)
      const ch = I.history('chrome', chrome); ok('Chrome history is read (web pages only, real dates)', ch.length === 1 && ch[0].url === 'https://c.example/' && Math.abs(ch[0].at - t0) < 2000, JSON.stringify(ch))
      const ff = db('places.sqlite', `create table moz_places(id integer primary key, url text, title text, last_visit_date integer); create table moz_bookmarks(id integer primary key, parent integer, type integer, fk integer, title text);
        insert into moz_places values (1, 'https://f.example/', 'Fox page', ${t0 * 1000}), (2, 'https://g.example/', 'Loose', null);
        insert into moz_bookmarks values (1, 0, 2, null, ''), (3, 1, 2, null, 'toolbar'), (10, 3, 2, null, 'Reading'), (11, 10, 1, 1, 'Fox page'), (12, 3, 1, 2, 'Loose')`)
      const fh = I.history('firefox', ff), fb = I.bookmarks('firefox', ff)
      ok('Firefox history is read', fh.length === 1 && Math.abs(fh[0].at - t0) < 2000, JSON.stringify(fh))
      ok('Firefox bookmarks keep their folder', fb.find(b => b.url === 'https://f.example/')?.folder === 'Reading' && fb.find(b => b.url === 'https://g.example/')?.folder === '', JSON.stringify(fb))
      const saf = db('History.db', `create table history_items(id integer primary key, url text); create table history_visits(id integer primary key, history_item integer, title text, visit_time real); insert into history_items values (1, 'https://s.example/'); insert into history_visits values (1, 1, 'Safari page', ${(t0 / 1000) - 978307200})`)
      // saved passwords of the Chromium browsers: built the way Chrome writes them (Mac: AES-CBC, Windows: AES-GCM), read back with the same keys
      { const cr = require('crypto'), hex = b => "x'" + Buffer.from(b).toString('hex') + "'"
        const encMac = (txt, key) => { const c = cr.createCipheriv('aes-128-cbc', key, Buffer.alloc(16, 0x20)); return Buffer.concat([Buffer.from('v10'), c.update(txt, 'utf8'), c.final()]) }
        const encWin = (txt, key) => { const n = cr.randomBytes(12), c = cr.createCipheriv('aes-256-gcm', key, n); return Buffer.concat([Buffer.from('v10'), n, c.update(txt, 'utf8'), c.final(), c.getAuthTag()]) }
        for (const [label, mac, key, enc] of [['Mac', true, I.macKey('keychain secret'), encMac], ['Windows', false, cr.randomBytes(32), encWin]]) {
          const ld = db('Login Data ' + label, `create table logins(origin_url text, username_value text, password_value blob, blacklisted_by_user integer);
            insert into logins values ('https://site.example/login', 'mike', ${hex(enc('p@ss wörd', key))}, 0), ('https://other.example/', '', ${hex(enc('second', key))}, 0),
            ('https://never.example/', 'x', ${hex(enc('never saved', key))}, 1), ('chrome://settings', 'y', ${hex(enc('internal', key))}, 0), ('https://new.example/', 'z', ${hex(Buffer.concat([Buffer.from('v20'), Buffer.alloc(40, 1)]))}, 0), ('android://app', 'a', ${hex(Buffer.from('v20xxxx'))}, 0), ('https://broken.example/', 'b', ${hex(Buffer.from('v10abc'))}, 0), ('https://legacy.example/', 'c', ${hex(Buffer.from('legacyblob'))}, 0)`)
          const r = I.chromiumLogins(ld, key, mac)
          ok(label + ' browser passwords are decrypted (never-saved sites and internal pages left out)', r.list.length === 2 && r.list[0].origin === 'https://site.example' && r.list[0].user === 'mike' && r.list[0].pass === 'p@ss wörd' && r.list[1].pass === 'second', JSON.stringify(r.list))
          ok(label + ': passwords only the browser itself can read are counted, not guessed', r.skipped === 1 && r.failed === 2, 'skipped ' + r.skipped + ' failed ' + r.failed + ' (a non-web origin is ignored; only v20 is "browser only": a v10 row that does not decrypt and an unprefixed row are failures)') } }
      const sh = I.history('safari', saf); ok('Safari history is read', sh.length === 1 && Math.abs(sh[0].at - t0) < 2000, JSON.stringify(sh))
      const cb = path.join(dir, 'Bookmarks'); fs.writeFileSync(cb, JSON.stringify({ roots: { bookmark_bar: { type: 'folder', children: [{ type: 'url', name: 'Top', url: 'https://t.example/' }, { type: 'folder', name: 'Work', children: [{ type: 'url', name: 'Deep', url: 'https://d.example/' }, { type: 'folder', name: 'Inner', children: [{ type: 'url', name: 'Deeper', url: 'https://dd.example/' }] }] }] } } }))
      const cbm = I.bookmarks('chrome', cb); ok('Chrome bookmarks keep their top folder', cbm.length === 3 && cbm.find(b => b.url === 'https://dd.example/').folder === 'Work' && cbm.find(b => b.url === 'https://t.example/').folder === '', JSON.stringify(cbm))
      const hb = path.join(dir, 'b.html'); fs.writeFileSync(hb, '<DL><p><DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Bar</H3><DL><p><DT><A HREF="https://a.example/">A</A><DT><H3>Dev</H3><DL><p><DT><A HREF="https://b.example/">B</A></DL><p></DL><p></DL>')
      ok('exported bookmarks files (HTML) are read', JSON.stringify(I.bookmarks('file', hb).map(b => b.folder)) === '["","Dev"]')
      const pw = I.passwords('name,url,username,password,note\nGitHub,https://github.com/login,me@x.com,pw1,\nBad,nope,u,p,\n'), pw2 = I.passwords('Title,URL,Username,Password,Notes,OTPAuth\nApple,https://appleid.apple.com/,a@b.c,"p,w",,')
      ok('passwords CSV from Chrome and Safari are read', pw.length === 1 && pw[0].origin === 'https://github.com' && pw2.length === 1 && pw2[0].pass === 'p,w', JSON.stringify([pw, pw2]))
      { const v0 = S.vault().length, row = (user, pass) => ({ origin: 'https://bulk.example', user, pass }), b1 = S.addPasswords([row('a', '1'), row('a', '1'), row('b', '2')]), b2 = S.addPasswords([row('a', '3'), row('b', '2')])
        ok('an imported passwords list adds new rows once, updates changed ones, and skips identical ones', /Imported 2 /.test(b1.text) && /Imported 1 /.test(b2.text) && S.vault().length === v0 + 2, b1.text + ' / ' + b2.text)
        for (let i = S.vault().length - 1; i >= 0; i--) if (S.vault()[i].origin === 'https://bulk.example') S.vault().splice(i, 1) }
      const before = S.history().length; const r1 = S.addHistory([...ch, ...fh]); const r2 = S.addHistory(ch)
      ok('imported history is merged without duplicates', S.history().length === before + 2 && /Imported 0/.test(r2.text), r1.text + ' / ' + r2.text)
      const nf = S.folders().length, nt = a.tabs().length; S.addBookmarks(cbm, 'Chrome')
      ok('imported bookmarks become folders of sleeping tabs', S.folders().length === nf + 2 && a.tabs().length === nt + 3 && a.tabs().slice(-3).every(t => t.asleep && !t.view), S.folders().length + ' folders')
      S.folders().filter(f => /Chrome|Imported/.test(f.name)).forEach(f => S.delFolder(f.id)); for (const t of [...a.tabs()].filter(t => /\.example\//.test(t.url) && t.asleep)) { t.pinned = false; a.closeTab(t.id) }
      fs.rmSync(dir, { recursive: true, force: true }) }
    // update check against a fake GitHub
    { const U = require('./lib/updates'), real = global.fetch, release = tag => { global.fetch = async () => ({ ok: true, json: async () => ({ tag_name: tag, html_url: 'https://example.com/release' }) }) }
      release('v99.0.0'); const up = await U.check('0.2.4'); release('v0.2.4'); const same = await U.check('0.2.4'); release('nightly'); const odd = await U.check('0.2.4')
      ok('a newer release is detected', up?.version === '99.0.0' && up.url === 'https://example.com/release' && same === null && odd === null, JSON.stringify([up, same, odd]))
      release('v99.0.0'); const res = await S.checkUpdate(); await sleep(400)
      ok('the sidebar offers the new version', /99.0.0 is available/.test(res.text) && /99.0.0/.test(await js(ui(), "document.querySelector('#upd').textContent")), JSON.stringify(res))
      global.fetch = real
      // the downloader (Mac): a fake one walks through its states
      const { EventEmitter } = require('events'), AU = require('./lib/autoupdate'), seen = []
      const fake = Object.assign(new EventEmitter(), { feed: null, checks: 0, installed: false, setFeedURL(o) { this.feed = o.url }, checkForUpdates() { this.checks++ }, quitAndInstall() { this.installed = true } })
      const au = AU.setup({ autoUpdater: fake, feed: 'https://example.com/feed', onChange: s => seen.push(s) })
      fake.emit('update-available'); fake.emit('update-downloaded', {}, 'notes', 'Heliarc 9'); fake.emit('error', new Error('boom')); fake.emit('update-not-available'); au.check(); au.install()
      ok('the update downloader reports its states', fake.feed === 'https://example.com/feed' && JSON.stringify(seen) === '[{"state":"downloading"},{"state":"ready","name":"Heliarc 9"},{"state":"error","error":"boom"},null]' && fake.checks === 1 && fake.installed, JSON.stringify(seen))
      const hit = au.check(); fake.emit('update-available'); const miss = au.check(); fake.emit('update-not-available')
      ok('a check says whether a download started', await hit === true && await miss === false)
      S.setUpdater({ state: 'downloading' }); await sleep(300)
      ok('the sidebar shows the download', /Downloading/.test(await js(ui(), "document.querySelector('#upd').textContent")))
      S.setUpdater({ state: 'ready' }); await sleep(300)
      ok('and offers to restart once it is downloaded', /Restart/.test(await js(ui(), "document.querySelector('#upd').textContent")))
      S.setUpdater(null)
      const rel = 'https://github.com/mikedotJS/heliarc/releases/tag/v9.9.9'; S.setUpdate({ version: '9.9.9', url: rel }); await sleep(300)
      await js(ui(), `document.querySelector('#upd [data-u="open"]').click()`); await sleep(500)
      ok('"Get it" opens the release page in a tab (Windows may have no default browser to send it to)', a.cur()?.url === rel, a.cur()?.url)
      if (a.cur()?.url === rel) a.closeTab(a.cur().id); S.setUpdate(null) }
    // spell check suggestions in the right-click menu
    { const { Menu: M } = require('electron'), build = M.buildFromTemplate; let tpl = null; M.buildFromTemplate = t => { tpl ??= t; const x = build(t); x.popup = () => {}; return x }
      const sp = await open('/'); S.pageMenu(sp.view.webContents, { misspelledWord: 'teh', dictionarySuggestions: ['the', 'tea'], x: 1, y: 1 })
      ok('right-click on a misspelled word offers suggestions and "add to dictionary"', tpl?.[0]?.label === 'the' && tpl[1]?.label === 'tea' && /Add “teh”/.test(tpl[2]?.label), JSON.stringify(tpl?.slice(0, 4).map(i => i.label)))
      M.buildFromTemplate = build; a.closeTab(sp.id) }
    // split view
    a.activate(t3.id); S.openSplit(t2.id); await sleep(400)
    const b1 = t3.view.getBounds(), b2 = t2.view.getBounds()
    ok('split view shows two pages side by side', S.splitState()?.length === 2 && b1.width === b2.width && b2.x > b1.x + b1.width - 1 && t3.view.getVisible() && t2.view.getVisible(), JSON.stringify([b1, b2]))
    await snap(a.ui(), 'sidebar-split'); await snap(a.cur().view, 'split-page')
    S.toggleSplit(); await sleep(200); ok('split view exits', S.splitState() === null && t2.view.getBounds().width === t3.view.getBounds().width)
    const before = a.tabs().length; S.toggleSplit(); await sleep(400); ok('new split opens a blank partner tab', S.splitState()?.length === 2 && a.tabs().length === before + 1, 'tabs=' + a.tabs().length); S.toggleSplit()
    // auto-archive
    const old = await open('/second'); a.activate(t3.id); old.last = Date.now() - 13 * 3600e3; const n = S.archive().length
    S.sweep(); ok('tabs unused for 12h are archived', S.archive().length === n + 1 && !a.tabs().includes(old) && S.archive()[0].url === base + '/second')
    t2.last = 0; t1.last = 0; S.sweep(); ok('pinned tabs and favorites survive archiving', a.tabs().includes(t1) && a.tabs().includes(t2))
    // pinned tabs go back to the page they were pinned on
    const pinTab = [t1, t2].find(x => x.pinned), home = pinTab.home
    ok('a pinned tab remembers the page it was pinned on', !!home, 'home=' + home)
    a.activate(pinTab.id); a.go(base + '/late'); await until(async () => pinTab.url === base + '/late'); S.rehome(pinTab); await until(async () => pinTab.view.webContents.getURL() === home)
    ok('a pinned tab goes back to its pinned page on demand', pinTab.url === home && pinTab.view.webContents.getURL() === home, pinTab.url)
    a.go(base + '/late'); await until(async () => pinTab.url === base + '/late'); a.activate(t3.id); pinTab.last = Date.now() - 11 * 60e3; S.sweep(); await until(async () => pinTab.view.webContents.getURL() === home)
    ok('a pinned tab left alone for 10 minutes goes back to its pinned page', pinTab.url === home && pinTab.view.webContents.getURL() === home, pinTab.url)
    a.go(base + '/late'); await until(async () => a.cur().url === base + '/late'); S.sweep(); ok('a tab in front never jumps back', a.cur().url === base + '/late')
    a.activate(pinTab.id); a.go(base + '/late'); await until(async () => pinTab.url === base + '/late'); a.closeTab(pinTab.id)
    ok('closing a pinned tab unloads it but keeps it pinned, back on its pinned page', a.tabs().includes(pinTab) && pinTab.pinned && pinTab.asleep && pinTab.url === home && a.cur() !== pinTab, `pinned=${pinTab.pinned} asleep=${pinTab.asleep} url=${pinTab.url}`)
    S.openPanel('archive'); await sleep(600); ok('archive lists the tab', await js(panel(), `document.body.innerText.includes('Second page')`)); await snap(S.panel(), 'panel-archive')
    const count = a.tabs().length; await js(panel(), `document.querySelector('[data-a=restoreArchive]').click()`); await sleep(600)
    ok('archived tab restores', a.tabs().length === count + 1 && a.cur().url === base + '/second' && S.archive().length === n)
    S.closePanel()
  })

  await section('spaces, routing, peek, little', async () => {
    reset(); await sleep(300)
    const h = await open('/cookie'); const w = await open('/whoami', 1)
    const who = t => js(t.view.webContents, `document.getElementById('c').textContent`)
    ok('a new install shares the Home profile with the other spaces, as in Arc', await who(w) === 'who=someone' && w.space === 1, await who(w))
    ok('so they run each extension once', S.extSessions().length === 1, String(S.extSessions().length))
    await js(panel(), "api.call('shareSpace', 1, false)")
    ok('a space can have its own profile again: its open tabs reload in it', await until(async () => w.view && await who(w) === 'none'), w.view ? await who(w) : 'asleep')
    ok('and its extensions run there too', S.extSessions().length === 2 && S.extSessions().includes(w.view.webContents.session))
    ok('the choice is remembered', S.settings().spaces[1].shared === false)
    await js(panel(), "api.call('shareSpace', 2, false)"); ok('spaces have separate profiles when asked', S.extSessions().length === 3)
    const h2 = await open('/whoami', 0); ok('same space keeps its cookies', await js(h2.view.webContents, `document.getElementById('c').textContent`) === 'who=someone')
    a.switchSpace(0)
    S.setRoute('127.0.0.1', 2); const r = a.newTab(base + '/second'); await sleep(300)
    ok('links to a routed site open in its space', r.space === 2 && S.space() === 2, 'space=' + r.space); S.settings().routes = []; a.switchSpace(0)
    S.setRoute('localhost', 2); a.switchSpace(0); const here = await open('/'); const nTabs = a.tabs().length
    a.go('http://localhost:' + base.split(':')[2] + '/second'); await sleep(600)
    ok('a typed address to a routed site opens in that site’s space', a.tabs().length === nTabs + 1 && a.tabs().at(-1).space === 2 && here.url === base + '/', 'tabs ' + nTabs + '→' + a.tabs().length + ' space ' + a.tabs().at(-1).space)
    { a.switchSpace(0); const pin = await open('/', 0); a.pin(pin.id); const n = a.tabs().length; a.go('http://localhost:' + base.split(':')[2] + '/second'); await sleep(600)
      ok('a typed address in a pinned tab navigates in place, whatever its route', a.tabs().length === n && /localhost/.test(pin.url) && pin.space === 0, 'tabs ' + n + '→' + a.tabs().length + ' space ' + pin.space + ' ' + pin.url) }
    { a.switchSpace(0); const blank = a.newTab(), n = a.tabs().length, fo = S.newFolder(); S.place(blank.id, 'folder', fo); a.go('http://localhost:' + base.split(':')[2] + '/second'); await sleep(600)
      ok('a typed routed address on a blank tab moves that tab instead of leaving it empty', a.tabs().length === n && blank.space === 2 && /localhost/.test(blank.url) && S.space() === 2, 'tabs ' + n + '→' + a.tabs().length + ' space ' + blank.space + ' ' + blank.url)
      ok('and the tab leaves the folder of its old space', blank.folder === null, 'folder=' + blank.folder); S.delFolder(fo); a.closeTab(blank.id) }
    S.settings().routes = []; a.switchSpace(0)
    // peek
    const t = await open('/'); S.openPeek(base + '/second'); await until(async () => S.peek() && !S.peek().view.webContents.isLoading() && S.peek().view.webContents.getTitle() === 'Second page')
    ok('peek opens a floating page', !!S.peek() && S.peek().view.webContents.getTitle() === 'Second page')
    ok('peek is hardened like a tab (WebRTC, fingerprint)', S.peek().view.webContents.getWebRTCIPHandlingPolicy() === 'default_public_interface_only' && await js(S.peek().view.webContents, 'navigator.userAgentData.brands.some(b => b.brand === "Google Chrome")'))
    S.openPeek(base + '/login'); await until(async () => S.peek() && S.peek().view.webContents.getTitle() === 'Login'); await sleep(500)
    { const pwc = S.peek().view.webContents, p = await js(pwc, "(() => { const b = document.querySelector('#u').getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } })()")
      pwc.focus(); pwc.sendInputEvent({ type: 'mouseMove', ...p }); pwc.sendInputEvent({ type: 'mouseDown', ...p, button: 'left', clickCount: 1 }); pwc.sendInputEvent({ type: 'mouseUp', ...p, button: 'left', clickCount: 1 }); await sleep(900)
      ok('a saved password fills in peek too', S.vault().length > 0 && await js(pwc, "document.getElementById('u').value") === 'michael', await js(pwc, "document.getElementById('u').value")) }
    S.openPeek(base + '/second'); await until(async () => S.peek() && S.peek().view.webContents.getTitle() === 'Second page')
    await sleep(500); await snap(S.peekUi(), 'peek-ui'); await snap(S.peek().view, 'peek-page')
    ok('peek is centered over the page', (() => { const b = S.peek().view.getBounds(), c = S.content(); return b.x > c.x && b.y > c.y && b.x + b.width < c.x + c.w })())
    S.openPeek(base + '/darktop'); await sleep(1500)
    ok('the peek top bar takes the colour of the top of the page', await js(S.peekUi().webContents, "getComputedStyle(document.querySelector('#bar')).backgroundColor") === 'rgb(17, 34, 51)', await js(S.peekUi().webContents, "getComputedStyle(document.querySelector('#bar')).backgroundColor"))
    ok('and the corners behind the page share that colour', await js(S.peekUi().webContents, "getComputedStyle(document.querySelector('#card')).backgroundColor") === 'rgb(17, 34, 51)')
    S.openPeek(base + '/second'); await sleep(800)
    const n = a.tabs().length; await js(S.peekUi().webContents, `document.querySelector('#tab').click()`); await sleep(700)
    ok('peek can be opened in a tab', S.peek() === null && a.tabs().length === n + 1 && a.cur().url === base + '/second')
    S.openPeek(base + '/'); await sleep(500); await js(S.peekUi().webContents, `document.querySelector('#x').click()`); await sleep(300); ok('peek closes', S.peek() === null)
    a.activate(t.id); await sleep(300)
    // shift+click on a link opens a peek
    const wc = t.view.webContents, pt = await js(wc, `(() => { const b = document.getElementById('l').getBoundingClientRect(); return { x: Math.round(b.x + 5), y: Math.round(b.y + b.height / 2) } })()`)
    wc.focus(); wc.sendInputEvent({ type: 'mouseMove', ...pt }); wc.sendInputEvent({ type: 'mouseDown', ...pt, button: 'left', clickCount: 1, modifiers: ['shift'] }); wc.sendInputEvent({ type: 'mouseUp', ...pt, button: 'left', clickCount: 1, modifiers: ['shift'] })
    ok('shift+click on a link opens a peek', await until(async () => !!S.peek()), 'peek=' + !!S.peek()); S.closePeek()
    // little window
    S.openExternal(base + '/second'); await until(async () => S.little() && S.little().view.webContents.getTitle() === 'Second page')
    ok('link from another app opens in the little window', !!S.little() && S.little().view.webContents.getURL() === base + '/second')
    ok('the little window is hardened like a tab (WebRTC, fingerprint)', S.little().view.webContents.getWebRTCIPHandlingPolicy() === 'default_public_interface_only' && await js(S.little().view.webContents, 'navigator.userAgentData.brands.some(b => b.brand === "Google Chrome")'))
    await sleep(500); await snap(S.little().bar, 'little-bar')
    const nn = a.tabs().length, lv = S.little().view.webContents, lb = S.little().bar.webContents
    await js(lb, `document.querySelector('#mv').click()`); await sleep(800)
    ok('little window moves the page to the main window', S.little() === null && a.tabs().length === nn + 1 && a.cur().url === base + '/second')
    ok('closed little window frees its pages', lv.isDestroyed() && lb.isDestroyed())
    { const MOD = process.platform === 'darwin' ? 'meta' : 'control'
      S.openExternal(base + '/second'); await until(async () => S.little() && S.little().view.webContents.getTitle() === 'Second page'); const lw = S.little().view.webContents
      lw.setZoomLevel(1); lw.focus(); lw.sendInputEvent({ type: 'keyDown', keyCode: '0', modifiers: [MOD] }); await sleep(400)
      ok('shortcuts work in the little window (actual size)', lw.getZoomLevel() === 0, String(lw.getZoomLevel()))
      lw.sendInputEvent({ type: 'keyDown', keyCode: 'W', modifiers: [MOD] }); await sleep(700)
      ok('and so does close', S.little() === null) }
    S.settings().littleExternal = false; S.openExternal(base + '/'); await sleep(500); ok('little window can be turned off', S.little() === null && a.cur().url === base + '/'); S.settings().littleExternal = true
  })

  await section('media', async () => {
    reset(); await sleep(300)
    const v = await open('/video'); await until(async () => js(v.view.webContents, `!document.getElementById('v').paused`))
    ok('video plays', await js(v.view.webContents, `!document.getElementById('v').paused`))
    ok('playing tab is tracked for the mini player', await until(async () => S.mediaTab() === v.id))
    const o = await open('/second'); await sleep(1200)
    ok('video goes picture-in-picture when you leave its tab', await until(async () => await js(v.view.webContents, `!!document.pictureInPictureElement`), 6000))
    ok('mini player appears in the sidebar', await uiN('#mini .card') === 1); await snap(a.ui(), 'sidebar-mini')
    await js(ui(), `document.querySelector('[data-m=toggle]').click()`)
    ok('mini player pauses the video', await until(async () => await js(v.view.webContents, `document.getElementById('v').paused`)))
    a.activate(v.id); await sleep(600)
    ok('coming back leaves picture-in-picture', await until(async () => !(await js(v.view.webContents, `!!document.pictureInPictureElement`))))
    ok('mini player hides on its own tab', await uiN('#mini .card') === 0)
    S.settings().autoPip = false; await js(v.view.webContents, `document.getElementById('v').play()`); await sleep(500); a.activate(o.id); await sleep(1000)
    ok('picture-in-picture can be turned off', !(await js(v.view.webContents, `!!document.pictureInPictureElement`))); S.settings().autoPip = true
  })

  await section('sidebar and shortcuts', async () => {
    reset(); await sleep(300); const t = await open('/')
    ok('a normal page stays at 100%', await sleep(1200).then(() => t.view.webContents.getZoomFactor() === 1))
    const ww = t.view.webContents, vw = () => t.view.getBounds().width; await ww.loadURL(base + '/wide')
    ok('a page wider than the window is shrunk to fit', await until(async () => ww.getZoomFactor() < 1) && Math.abs(ww.getZoomFactor() - Math.floor(vw() / 1200 * 100) / 100) < .011, `zoom=${ww.getZoomFactor()} view=${vw()}`)
    ok('no sideways scroll left', await js(ww, 'document.documentElement.scrollWidth <= innerWidth + 1'))
    S.zoom(1); const manual = ww.getZoomFactor(); await sleep(900); ok('manual zoom wins over the fit', ww.getZoomFactor() === manual, `${manual} → ${ww.getZoomFactor()}`)
    S.zoom(0); ok('Ctrl+0 fits the page again', await until(async () => ww.getZoomFactor() < 1))
    await ww.loadURL(base + '/'); ok('fit is dropped on the next page', await until(async () => ww.getZoomFactor() === 1))
    S.toggleSidebar(); await sleep(300)
    ok('sidebar collapses and the page grows', !S.sidebar() && t.view.getBounds().x === 8 && !ui().isDestroyed(), JSON.stringify(t.view.getBounds()))
    S.edge().webContents.sendInputEvent({ type: 'mouseMove', x: 2, y: 300 }); await sleep(500)
    ok('hovering the left edge reveals the sidebar over the page', S.floating() && a.ui().getBounds().width === 262, 'floating=' + S.floating()); await snap(a.ui(), 'sidebar-floating')
    ui().sendInputEvent({ type: 'mouseMove', x: 100, y: 200 }); ui().sendInputEvent({ type: 'mouseLeave', x: 400, y: 200 }); await sleep(500)
    ok('moving away hides the sidebar again', !S.floating(), 'floating=' + S.floating())
    const shownBy = []
    for (const opts of [undefined, { window: a.win() }]) { // native menus must appear for a BaseWindow
      const { Menu } = require('electron'), menu = Menu.buildFromTemplate([{ label: 'x' }]); let shown = false
      menu.on('menu-will-show', () => { shown = true }); setTimeout(() => menu.popup(opts), 0); await sleep(600); menu.closePopup(); await sleep(200)
      shownBy.push(shown)
    }
    ok('context menu shows', shownBy.some(Boolean), JSON.stringify(shownBy))
    S.toggleSidebar(); await sleep(300); ok('sidebar comes back', S.sidebar() && t.view.getBounds().x === 262)
    const fits = async () => (await js(t.view.webContents, 'innerWidth')) === t.view.getBounds().width
    ok('page layout matches the view width after the sidebar returns', await until(fits), `${await js(t.view.webContents, 'innerWidth')} vs ${t.view.getBounds().width}`)
    // the command palette sits in the middle of the page area, not of the whole window
    const cmdCenter = async () => { a.openCmd('new'); await sleep(900); const r = await js(a.cmd().webContents, `(() => { const b = document.getElementById('box').getBoundingClientRect(); return { mid: b.x + b.width / 2, w: innerWidth } })()`); a.closeCmd(); await sleep(300); return r }
    const pageMid = () => { const b = t.view.getBounds(); return b.x + b.width / 2 }
    let cc = await cmdCenter(); ok('palette is centered over the page (sidebar open)', Math.abs(cc.mid - pageMid()) <= 2, `palette=${cc.mid} page=${pageMid()}`)
    S.toggleSidebar(); await sleep(300); cc = await cmdCenter(); ok('palette is centered over the page (sidebar collapsed)', Math.abs(cc.mid - pageMid()) <= 2, `palette=${cc.mid} page=${pageMid()}`); S.toggleSidebar(); await sleep(300)
    const key = (k, extra = {}) => { let prevented = false; S.shortcut({ preventDefault: () => { prevented = true } }, { type: 'keyDown', key: k, control: process.platform !== 'darwin', meta: process.platform === 'darwin', alt: false, shift: false, ...extra }); return prevented }
    ok('Ctrl+F opens find', key('f') && S.findOpen()); S.closeFind()
    ok('Ctrl+S toggles the sidebar', key('s') && !S.sidebar()); key('s')
    ok('a plain key does nothing', !key('f', { control: false, meta: false }))
    // Mod+Shift+C copies the page address and the pill confirms it for a moment
    const cb = require('electron').clipboard; await cb.writeText('nothing yet'); const pill = () => js(a.ui().webContents, `document.querySelector('#pill').textContent`)
    ok('Mod+Shift+C is handled', key('c', { shift: true })); ok('it copies the address of the page', await until(async () => (await cb.readText()) === t.url), `${await cb.readText()} vs ${t.url}`)
    ok('the pill says the link was copied', await until(async () => /Link copied/.test(await pill()))); ok('and goes back to the site name', await until(async () => !/Link copied/.test(await pill()), 4000))
    const set = (act, c) => js(panel(), `api.call('setShortcut', ${JSON.stringify(act)}, ${JSON.stringify(c)})`)
    ok('shortcut can be changed', (await set('find', 'Mod+Shift+K')).ok === true)
    ok('old shortcut no longer works', !key('f')); ok('new shortcut works', key('k', { shift: true }) && S.findOpen()); S.closeFind()
    ok('conflicting shortcut is refused', (await set('print', 'Mod+Shift+K')).error?.includes('Find in page'))
    ok('shortcut needs a modifier', !!(await set('print', 'P')).error)
    ok('F12 stays reserved for developer tools', (await set('reload', 'F12')).error?.includes('F12'))
    ok('shortcut can be reset', (await set('find', null)).ok === true && key('f')); S.closeFind()
    S.openPanel('settings'); await sleep(600); await js(panel(), `document.querySelector('[data-a=record]').click()`); await sleep(200)
    panel().sendInputEvent({ type: 'keyDown', keyCode: 'U', modifiers: [process.platform === 'darwin' ? 'meta' : 'control', 'shift'] }); panel().sendInputEvent({ type: 'keyUp', keyCode: 'U', modifiers: [process.platform === 'darwin' ? 'meta' : 'control', 'shift'] }); await sleep(500)
    ok('shortcut recorder captures a key press', await until(async () => S.settings().shortcuts.newTab === 'Mod+Shift+U'), JSON.stringify(S.settings().shortcuts)); S.settings().shortcuts = {}; S.closePanel()
  })

  await section('extensions', async () => {
    reset(); await sleep(300)
    const { zipSync } = require('fflate'), crypto = require('crypto')
    const der = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' })
    const varint = n => { const o = []; do { o.push(n & 127 | (n > 127 ? 128 : 0)); n >>= 7 } while (n); return Buffer.from(o) }
    const pb = (tag, buf) => Buffer.concat([Buffer.from([tag << 3 | 2]), varint(buf.length), buf])
    const header = Buffer.concat([pb(2, pb(1, der)), pb(10000, pb(1, crypto.createHash('sha256').update(der).digest().subarray(0, 16)))])
    const zip = zipSync({ 'manifest.json': Buffer.from(JSON.stringify({ manifest_version: 3, name: 'Heliarc test extension', version: '1.2', host_permissions: ['https://*/*'], action: { default_popup: 'p.html' }, commands: { 'do-it': { description: 'Do it', suggested_key: { default: 'Ctrl+Shift+K', mac: 'Command+Shift+K' } } }, content_scripts: [{ matches: ['<all_urls>'], js: ['c.js'], run_at: 'document_start' }] })), 'c.js': Buffer.from(`document.documentElement.dataset.heliarcExt = 'on'`), 'p.html': Buffer.from('<title>popup ok</title><p>hi</p>') })
    const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }
    const crx = Buffer.concat([Buffer.from('Cr24'), u32(3), u32(header.length), header, Buffer.from(zip)])
    const r = await S.ext.installCrx(crx, S.extSessions())
    ok('extension installs from a CRX package', r.name === 'Heliarc test extension' && r.version === '1.2', JSON.stringify(r))
    ok('extension keeps its Chrome Web Store id', r.id === S.ext.idOf(der), r.id)
    const attr = async t => js(t.view.webContents, `document.documentElement.dataset.heliarcExt || 'off'`)
    const home = await open('/'), work = await open('/', 1)
    ok('extension runs in the first space', await attr(home) === 'on'); ok('extension runs in every space', await attr(work) === 'on')
    a.switchSpace(0); await sleep(300); S.push()
    const { BrowserWindow, webContents } = require('electron'), router = S.crx.get(S.spaceSessions()[0]).ctx.router, sent = [], realSend = router.sendEvent
    router.sendEvent = (...a) => { a[1] === 'commands.onCommand' && sent.push(a.slice(0, 3)); return realSend.apply(router, a) }
    const mac = process.platform === 'darwin', press = k => S.extCommand({ preventDefault() {} }, { type: 'keyDown', key: k, control: !mac, meta: mac, alt: false, shift: true }, home)
    ok('an extension keyboard command runs from its suggested key', press('K') && sent.length === 1 && sent[0][2] === 'do-it', JSON.stringify(sent)); ok('other keys are left alone', !press('J') && sent.length === 1)
    router.sendEvent = realSend
    const actions = () => js(ui(), `document.querySelector('#exts').shadowRoot?.querySelectorAll('[part~=action]').length`)
    await js(ui(), "document.querySelector('#exts').fetchState?.()") // what a Web Store install does (refreshExts); switching spaces no longer does it when they share a profile
    ok('extension shows in the sidebar toolbar', await until(async () => await actions() === 1), String(await actions()))
    await js(ui(), `document.querySelector('#exts').shadowRoot.querySelector('[part~=action]').click()`)
    const popup = () => webContents.getAllWebContents().find(w => w.getURL() === `chrome-extension://${r.id}/p.html`)
    ok('clicking it opens the extension popup', await until(async () => !!popup()), webContents.getAllWebContents().map(w => w.getURL()).join(' | '))
    ok('the popup page loads', await until(async () => popup()?.getTitle() === 'popup ok'))
    ok('a popup has no current tab, like in Chrome', await popup().executeJavaScript('chrome.tabs.getCurrent().then(t => t === undefined)'))
    ok('host permissions match by pattern', await popup().executeJavaScript("chrome.permissions.contains({ origins: ['https://account.example.com/*'] })"))
    ok('the browser alias carries the same APIs', await popup().executeJavaScript("typeof browser === 'undefined' || typeof browser.permissions?.contains === 'function'"))
    BrowserWindow.getAllWindows().forEach(w => w.webContents.getURL().startsWith('chrome-extension://') && w.close())
    // a package Chromium refuses reports an error, leaves no folder behind and keeps the installed version
    const bad = (m, extra = {}) => Buffer.concat([Buffer.from('Cr24'), u32(3), u32(header.length), header, Buffer.from(zipSync({ 'manifest.json': Buffer.from(JSON.stringify({ manifest_version: 3, name: 'Broken', version: '2.0', content_scripts: [{ matches: [m], js: ['c.js'] }], ...extra })), 'c.js': Buffer.from('1') }))])
    const root = path.join(require('electron').app.getPath('userData'), 'extensions')
    const err = await S.ext.installCrx(bad('bogus'), S.extSessions()).then(() => null, e => e.message)
    ok('a broken extension reports an error', /install the extension/.test(err), err)
    // an installed extension that won't start is listed with a way to retry or remove it
    const brokenDir = path.join(root, 'brokenext'), writeManifest = patterns => { fs.mkdirSync(brokenDir, { recursive: true }); fs.writeFileSync(path.join(brokenDir, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Sleepy', version: '1', content_scripts: [{ matches: patterns, js: ['a.js'] }] })); fs.writeFileSync(path.join(brokenDir, 'a.js'), '') }
    writeManifest(['nope']); await S.ext.loadOne('brokenext', S.extSessions())
    ok('an extension that cannot start is remembered with its reason', S.ext.failures().some(x => x.id === 'brokenext' && x.name === 'Sleepy' && x.error), JSON.stringify(S.ext.failures()))
    ok('and the Extensions page lists it as failed', (await js(panel(), "api.call('extensions')")).some(x => x.id === 'brokenext' && x.failed))
    ok('retrying while it is still broken says so', (await js(panel(), "api.call('retryExtension', 'brokenext')")).ok === false)
    writeManifest(['https://example.com/*'])
    ok('and once fixed, retrying starts it', (await js(panel(), "api.call('retryExtension', 'brokenext')")).ok === true && !S.ext.failures().length)
    const started = S.ext.list(S.spaceSessions()[0]).find(x => x.name === 'Sleepy'); await S.ext.remove(started.id, S.extSessions()); fs.rmSync(brokenDir, { recursive: true, force: true }) // started under the id Chromium gave it
    ok('failed update keeps the working version', fs.readdirSync(root).filter(n => !n.startsWith('.')).join() === r.id && S.ext.list(S.spaceSessions()[0]).some(x => x.id === r.id && x.name === 'Heliarc test extension'), fs.readdirSync(root).join())
    ok('failed install leaves no leftovers', !fs.readdirSync(root).some(n => n.startsWith('.')), fs.readdirSync(root).join())
    // CRX2 packages keep the store id too
    const crx2 = Buffer.concat([Buffer.from('Cr24'), u32(2), u32(der.length), u32(4), der, Buffer.from('sig!'), Buffer.from(zip)])
    const r2 = await S.ext.installCrx(crx2, S.extSessions())
    ok('CRX2 package keeps its id and replaces the old copy', r2.id === S.ext.idOf(der) && fs.readdirSync(root).length === 1, JSON.stringify(r2))
    // like Bitwarden: a tiny content script asks the background worker, which injects the real scripts with chrome.scripting
    const der2 = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' })
    const header2 = Buffer.concat([pb(2, pb(1, der2)), pb(10000, pb(1, crypto.createHash('sha256').update(der2).digest().subarray(0, 16)))])
    const zip2 = zipSync({
      'manifest.json': Buffer.from(JSON.stringify({ manifest_version: 3, name: 'Injector', version: '1', permissions: ['scripting', 'tabs', 'storage', 'privacy'], optional_permissions: ['nativeMessaging'], host_permissions: ['<all_urls>'], background: { service_worker: 'bg.js' }, content_scripts: [{ matches: ['<all_urls>'], js: ['t.js'], run_at: 'document_start', all_frames: true }] })),
      't.js': Buffer.from(`chrome.runtime.sendMessage({ hello: 1 }); chrome.runtime.sendMessage({ ask: 1 }).then(r => { document.documentElement.dataset.reply = JSON.stringify(r) }).catch(e => { document.documentElement.dataset.reply = 'ERR ' + e.message })`),
      'bg.js': Buffer.from(`chrome.runtime.onInstalled.addListener(d => chrome.storage.local.set({ installed: d.reason })); chrome.scripting.registerContentScripts([{ id: 'reg', matches: ['<all_urls>'], js: ['reg.js'], runAt: 'document_start', allFrames: true, world: 'ISOLATED' }]).catch(e => chrome.scripting.executeScript({ target: { tabId: 0 }, func: () => 0 }).catch(() => {})); let n = 0; chrome.tabs.onCreated.addListener(() => { throw new Error('boom') }); chrome.runtime.onMessage.addListener((m, s, send) => { if (m.ask) { setTimeout(() => send({ ok: 1 }), 50); return true } if (m.count) { send({ n: ++n }); return } if (m.closePop) { chrome.tabs.query({ url: chrome.runtime.getURL('w.html') + '*' }).then(ts => ts.forEach(t => chrome.windows.remove(t.windowId))); return } if (m.takeover) { chrome.privacy.services.passwordSavingEnabled.set({ value: false }).then(() => chrome.privacy.services.passwordSavingEnabled.get({})).then(send); return true } if (m.native) { chrome.permissions.request({ permissions: ['nativeMessaging'] }).then(() => { const p = chrome.runtime.connectNative('heliarc.missing.host'); p.onDisconnect.addListener(() => { send({ why: chrome.runtime.lastError?.message }); throw new Error('boom') }) }); return true } chrome.scripting.executeScript({ target: { tabId: s.tab.id, frameIds: [s.frameId ?? 0] }, files: ['inj.js'], injectImmediately: true, world: 'ISOLATED' }); chrome.windows.create({ url: chrome.runtime.getURL('w.html'), type: 'popup', width: 300, height: 300 }) }); chrome.storage.onChanged.addListener((c, a) => { if (c.ping) chrome.storage.session.set({ pong: [a, c.ping.newValue] }) })`),
      'w.html': Buffer.from('<title>popout ok</title><script src="w.js"></script>'),
      'w.js': Buffer.from(`setTimeout(() => chrome.storage.local.set({ ping: 7 }), 1500)`),
      'reg.js': Buffer.from(`document.documentElement.dataset.registered = 'yes'`),
      'inj.js': Buffer.from(`document.documentElement.dataset.injected = 'yes'`),
    })
    S.expectInstall(S.ext.idOf(der2)) // what a Web Store install does first
    const r3 = await S.ext.installCrx(Buffer.concat([Buffer.from('Cr24'), u32(3), u32(header2.length), header2, Buffer.from(zip2)]), S.extSessions())
    await open('/second'); const inj = a.cur()
    ok('an extension worker can inject scripts into a page', await until(async () => await js(inj.view.webContents, `document.documentElement.dataset.injected`) === 'yes'), await js(inj.view.webContents, `document.documentElement.dataset.injected || 'no'`))
    ok('a worker can answer a page message asynchronously', await until(async () => (await js(inj.view.webContents, `document.documentElement.dataset.reply || ''`)).length > 0) && await js(inj.view.webContents, `document.documentElement.dataset.reply`) === '{"ok":1}', await js(inj.view.webContents, `document.documentElement.dataset.reply || 'none'`))
    ok('an extension can open a pop-out window', await until(async () => require('electron').webContents.getAllWebContents().some(w => w.getURL() === `chrome-extension://${r3.id}/w.html` && w.getTitle() === 'popout ok')))
    const pong = async () => { try { return await wpage()?.executeJavaScript(`chrome.storage.session.get('pong').then(o => JSON.stringify(o.pong || null))`) } catch (e) { return 'ERR ' + e.message.slice(0, 80) } }
    const wpage = () => require('electron').webContents.getAllWebContents().find(w => w.getURL() === `chrome-extension://${r3.id}/w.html`)
    ok('an extension is told it was just installed, as in Chrome (welcome page, menus)', await until(async () => await wpage()?.executeJavaScript(`chrome.storage.local.get('installed').then(o => o.installed)`) === 'install'))
    ok('a worker hears storage changes made by an extension page', await until(async () => await pong() === '["local",7]'), await pong())
    // what a password manager leans on (found with Bitwarden): its own errors must not restart it, its desktop app may be missing, it can become the default manager, and it closes its own pop-out
    const ask = m => wpage().executeJavaScript(`chrome.runtime.sendMessage(${JSON.stringify(m)})`).catch(e => ({ error: e.message }))
    const c1 = (await ask({ count: 1 })).n; await open('/second'); await sleep(500)
    ok('an extension listener that throws does not restart the extension', (await ask({ count: 1 })).n === c1 + 1, String(c1))
    const gone = await ask({ native: 1 })
    ok('a missing desktop app ends the connection with a reason', gone.why === 'Native host has exited.', JSON.stringify(gone))
    ok('and the extension is still running after it', (await ask({ count: 1 })).n === c1 + 2)
    const took = await ask({ takeover: 1 })
    ok('an extension can become the default password manager', took.value === false && took.levelOfControl === 'controlled_by_this_extension' && S.settings().extPrivacy.passwordSavingEnabled?.name === 'Injector', JSON.stringify([took, S.settings().extPrivacy]))
    S.openPanel('passwords'); await sleep(700)
    ok('the Passwords page says who manages them', await js(panel(), `document.body.innerText.includes('Injector is your password manager')`)); await snap(S.panel(), 'panel-passwords-extension')
    await js(panel(), `document.querySelector('[data-a=pwOfferAgain]').click()`)
    ok('and Heliarc can take the offer to save passwords back', await until(async () => !S.settings().extPrivacy.passwordSavingEnabled && !await js(panel(), `document.body.innerText.includes('is your password manager')`)))
    await ask({ takeover: 1 }); await ask({ closePop: 1 })
    ok('an extension finds its pop-out among the tabs and closes it', await until(async () => !wpage()))
    require('electron').BaseWindow.getAllWindows().forEach(w => w.getTitle() === 'Heliarc' && w !== a.win() && w.close())
    await js(panel(), `api.call('removeExtension', '${r3.id}')`)
    ok('removing the extension gives password saving back to Heliarc', await until(async () => !S.settings().extPrivacy.passwordSavingEnabled && !S.ext.list(S.spaceSessions()[0]).some(x => x.id === r3.id)), JSON.stringify(S.settings().extPrivacy))
    S.openPanel('extensions'); await sleep(700)
    ok('extensions panel lists it', await js(panel(), `document.body.innerText.includes('Heliarc test extension')`)); await snap(S.panel(), 'panel-extensions')
    await js(panel(), `document.querySelector('#extin').value = 'not an id'; document.querySelector('[data-a=installExt]').click()`)
    ok('bad extension id shows an error', await until(async () => await js(panel(), `document.querySelector('.msg.bad')?.innerText.includes('32-letter')`)))
    await js(panel(), `document.querySelector('[data-a=removeExt]').click()`)
    ok('extension can be removed', await until(async () => S.ext.list(S.spaceSessions()[0]).length === 0))
    const after = await open('/second'); ok('removed extension no longer runs', await attr(after) === 'off')
    S.closePanel()
  })

  await section('shortcut hints follow the OS', async () => {
    reset(); await sleep(300)
    const mac = process.platform === 'darwin', want = { edit: mac ? '⌘L' : 'Ctrl+L', newTab: mac ? '⌘T' : 'Ctrl+T', split: mac ? '⌘⇧S' : 'Ctrl+Shift+S' }
    const blank = a.newTab(); await until(async () => blank.title !== 'New tab' || !blank.loading); await sleep(500)
    ok('new tab page names the address shortcut for this OS', await js(blank.view.webContents, `document.getElementById('k').textContent`) === want.edit, await js(blank.view.webContents, `document.getElementById('k').textContent`))
    ok('sidebar button shows the new-tab shortcut for this OS', await js(ui(), `document.querySelector('#newbtn small').textContent`) === want.newTab)
    ok('address tooltip shows the shortcut for this OS', await js(ui(), `document.querySelector('#pill').title`) === `Edit address (${want.edit})`)
    S.openPanel('settings'); await sleep(700)
    ok('settings show an icon catalogue and a name field for each space but the Private one', await js(panel(), `[document.querySelectorAll('.spedit').length, document.querySelectorAll('.spedit')[0].querySelectorAll('.ibtn').length, document.querySelector('.spedit input[data-f=name]').value].join()`) === '3,' + 50 + ',Home', 'got ' + await js(panel(), `document.querySelectorAll('.spedit').length + ',' + document.querySelectorAll('.ibtn.on').length`))
    ok('settings list shortcuts for this OS', await js(panel(), `[...document.querySelectorAll('.line')].find(l => l.innerText.startsWith('Split view')).querySelector('kbd').textContent`) === want.split)
    // macOS formatting, checked by running the page's own formatter with a Mac platform
    const pageScript = await js(blank.view.webContents, `document.querySelector('script').textContent`) // the page's CSP forbids new Function, so the script text is run from here
    const macText = await js(blank.view.webContents, `(() => { const el = { textContent: '' }; ((navigator, location, document) => { ${pageScript}
 })({ platform: 'MacIntel' }, { hash: '#Mod%2BShift%2BK' }, { getElementById: () => el }); return el.textContent })()`)
    ok('macOS shows symbols (⌘⇧K)', macText === '⌘⇧K', macText)
    await js(panel(), `api.call('setShortcut', 'editAddress', 'Mod+Shift+K')`); const b2 = a.newTab(); await sleep(1000)
    ok('new tab page follows a customized shortcut', await js(b2.view.webContents, `document.getElementById('k').textContent`) === (mac ? '⌘⇧K' : 'Ctrl+Shift+K'))
    await js(panel(), `api.call('setShortcut', 'editAddress', null)`); S.closePanel()
  })

  await section('session restore', async () => {
    const tf = path.join(require('electron').app.getPath('userData'), 'throttle-test.json')
    for (let i = 0; i < 14; i++) { S.store.save('throttle-test', { i }); await sleep(100) } // constant activity must not postpone saving forever
    ok('saving still happens during constant activity', fs.existsSync(tf) && !fs.existsSync(tf + '.tmp'))
    reset(); await sleep(300); const t1 = await open('/'), t2 = await open('/second'); S.place(t1.id, 'pinned'); S.place(t2.id, 'fav'); const f = S.newFolder(); S.push(); S.store.flushAll()
    const saved = JSON.parse(fs.readFileSync(path.join(require('electron').app.getPath('userData'), 'session.json'), 'utf8'))
    ok('session is saved to disk', saved.tabs.length === a.tabs().length && saved.tabs.some(t => t.pinned && t.url === base + '/') && saved.tabs.some(t => t.fav) && saved.folders.some(x => x.id === f), `tabs=${saved.tabs.length}`)
  })

  await section('MCP: an AI assistant can drive the browser', async () => {
    const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js')
    const url = 'http://127.0.0.1:47821/mcp', info = () => js(panel(), `api.call('mcpInfo')`), post = (headers, body = '{}') => new Promise(res => { const r = http.request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers } }, x => { x.resume(); res(x.statusCode) }); r.on('error', () => res(0)); r.end(body) })
    const connect = async token => { const c = new Client({ name: 'selftest', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: 'Bearer ' + token } } })); return c }
    const call = async (c, name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return { err: !!r.isError, text: r.content[0].text ?? '', img: r.content[0].type === 'image' && r.content[0].data.length } }
    reset(); await sleep(300)
    ok('MCP is off by default', (await info()).running === false && await post({}) === 0)
    await js(panel(), `api.call('setSetting', 'mcp', true)`)
    ok('MCP starts when turned on', await until(async () => (await info()).running), JSON.stringify(await info()))
    const { token } = await info()
    ok('no token: refused', await post({}) === 401); ok('wrong token: refused', await post({ Authorization: 'Bearer nope' }) === 401)
    ok('a web page (Origin header) is refused even with the token', await post({ Authorization: 'Bearer ' + token, Origin: 'https://evil.example' }) === 403)
    ok('a foreign Host (DNS rebinding) is refused', await post({ Authorization: 'Bearer ' + token, Host: 'evil.example:47821' }) === 403)
    const c = await connect(token), tools = (await c.listTools()).tools.map(t => t.name)
    ok('tools are listed', ['open_tab', 'read_page', 'click', 'type', 'screenshot'].every(n => tools.includes(n)), tools.join(','))
    const o = JSON.parse((await call(c, 'open_tab', { url: base + '/' })).text)
    ok('open_tab opens and waits for the page', o.title === 'Local home' && a.cur().id === o.id, JSON.stringify(o))
    const r = JSON.parse((await call(c, 'read_page')).text)
    ok('read_page gives the text and the clickable elements', /hello/.test(r.text) && r.elements.some(e => e.label === 'second' && e.selector === '#l'), JSON.stringify(r.elements).slice(0, 200))
    const k = JSON.parse((await call(c, 'click', { text: 'second' })).text)
    ok('click follows a link by its text', await until(async () => a.cur().url === base + '/second'), a.cur().url + ' ' + JSON.stringify(k))
    ok('history goes back', (await call(c, 'history', { action: 'back' })).err === false && await until(async () => a.cur().url === base + '/'))
    const lg = JSON.parse((await call(c, 'open_tab', { url: base + '/login' })).text)
    ok('type fills a field', (await call(c, 'type', { selector: '#u', value: 'mike' })).text === 'Typed' && await js(a.cur().view.webContents, 'document.querySelector("#u").value') === 'mike')
    ok('screenshot returns a picture', (await call(c, 'screenshot')).img > 1000)
    ok('only http(s) addresses open', (await call(c, 'open_tab', { url: 'file:///C:/Windows/notepad.exe' })).err && (await call(c, 'open_tab', { url: 'javascript:alert(1)' })).err)
    ok('an unknown tab is an error', (await call(c, 'navigate', { url: base + '/', tab: 99999 })).err)
    ok('the Private space cannot be named', (await call(c, 'open_tab', { url: base + '/', space: 'Private' })).err)
    const pv = a.newTab(base + '/', S.SPACES.findIndex(x => x.private)); await sleep(800)
    const listed = JSON.parse((await call(c, 'list_tabs')).text)
    ok('a Private tab is invisible and out of reach', !listed.some(t => t.id === pv.id) && (await call(c, 'switch_tab', { tab: pv.id })).err && (await call(c, 'close_tab', { tab: pv.id })).err && a.tabs().some(t => t.id === pv.id))
    ok('a tab that is not in front must be brought forward first', (await call(c, 'read_page', { tab: o.id })).err && !(await call(c, 'switch_tab', { tab: o.id })).err && !(await call(c, 'read_page', { tab: o.id })).err)
    ok('close_tab closes', !(await call(c, 'close_tab', { tab: lg.id })).err && !a.tabs().some(t => t.id === lg.id))
    const fm = JSON.parse((await call(c, 'open_tab', { url: base + '/form' })).text)
    ok('wait_for waits for a text that comes later', (await call(c, 'wait_for', { text: 'Loaded later' })).text === 'Found' && (await call(c, 'wait_for', { selector: '#late' })).text === 'Found')
    ok('wait_for gives up with an error', (await call(c, 'wait_for', { text: 'never here', seconds: 1 })).err)
    ok('select_option picks by label and by option text', (await call(c, 'select_option', { text: 'Colour', option: 'Blue' })).text === 'Chose Blue' && await js(a.cur().view.webContents, 'document.querySelector("#c").value') === 'b')
    ok('select_option lists the options when one is wrong', /Red | Blue/.test((await call(c, 'select_option', { selector: '#c', option: 'Green' })).text))
    const rc = JSON.parse((await call(c, 'open_tab', { url: base + '/rich' })).text), wr = () => a.cur().view.webContents
    const p1 = JSON.parse((await call(c, 'read_page', { max_chars: 500 })).text), p2 = JSON.parse((await call(c, 'read_page', { max_chars: 500, offset: p1.next_offset })).text)
    ok('read_page lists the elements before the text, and keeps a custom check box with its state', Object.keys(p1).indexOf('elements') < Object.keys(p1).indexOf('text') && p1.elements.some(e => e.label === 'I accept the terms' && e.checked === false), JSON.stringify(p1.elements))
    ok('a long text comes in parts, each one continuing the last', p1.text.length === 500 && p1.next_offset === 500 && p2.text.length === 500 && p1.textTotal > 3000 && p2.text !== p1.text)
    ok('click ticks a custom check box by its label', !(await call(c, 'click', { text: 'I accept the terms' })).err && await js(wr(), 'document.querySelector("#agree").checked') === true)
    ok('select_option opens a custom drop-down and clicks the option', (await call(c, 'select_option', { text: 'Country', option: 'France' })).text === 'Chose France' && await js(wr(), 'document.querySelector("#dd").textContent') === 'France')
    await call(c, 'type', { selector: '#ind', value: 'soft' })
    ok('select_option alone picks a suggestion of the open list', (await call(c, 'select_option', { option: 'Software Development' })).text === 'Chose Software Development' && await js(wr(), 'document.querySelector("#ind").value') === 'Software Development')
    ok('click finds any text on the page', !(await call(c, 'click', { text: 'tall' })).err)
    const sc = JSON.parse((await call(c, 'scroll', { to: 'bottom', selector: '#box' })).text)
    ok('scroll moves the area that scrolls and says where it is', sc.scrollY > 0 && sc.scrollY === sc.scrollMax && sc.scrolling === '#box', JSON.stringify(sc))
    ok('type without value says what is missing', /Missing value/.test((await call(c, 'type', { selector: '#ind' })).text))
    const sh = await c.callTool({ name: 'screenshot', arguments: {} })
    ok('screenshot comes with a written description', sh.content[0].type === 'image' && /On screen:.*Industry/.test(sh.content[1]?.text), sh.content[1]?.text)
    await call(c, 'open_tab', { url: base + '/late' })
    ok('read_page waits for a page that builds itself late', /Built late/.test((await call(c, 'read_page')).text))
    await call(c, 'close_tab', { tab: rc.id }); await call(c, 'switch_tab', { tab: fm.id })
    ok('organize_tab pins and unpins',!(await call(c, 'organize_tab', { tab: fm.id, action: 'pin' })).err && a.tabs().find(t => t.id === fm.id).pinned && !(await call(c, 'organize_tab', { tab: fm.id, action: 'unpin' })).err && !a.tabs().find(t => t.id === fm.id).pinned)
    ok('organize_tab puts a tab in a folder, created if missing', !(await call(c, 'organize_tab', { tab: fm.id, action: 'move_to_folder', arg: 'Reading' })).err && S.folders().some(f => f.name === 'Reading' && f.id === a.tabs().find(t => t.id === fm.id).folder))
    { const rf = JSON.parse((await call(c, 'list_folders')).text).find(f => f.name === 'Reading')
      ok('list_folders and list_tabs show the folder', rf?.tabs === 1 && JSON.parse((await call(c, 'list_tabs')).text).find(t => t.id === fm.id)?.folder === 'Reading', JSON.stringify(rf))
      ok('organize_folder renames a folder', !(await call(c, 'organize_folder', { folder: rf.id, action: 'rename', arg: 'UI & motion' })).err && S.folders().find(f => f.id === rf.id)?.name === 'UI & motion' && (await call(c, 'organize_folder', { folder: 99999, action: 'rename', arg: 'x' })).err)
      ok('organize_folder deletes a folder, its tab kept', !(await call(c, 'organize_folder', { folder: rf.id, action: 'delete' })).err && !S.folders().some(f => f.id === rf.id) && a.tabs().some(t => t.id === fm.id && !t.folder)) }
    ok('organize_tab moves a tab to another space', !(await call(c, 'organize_tab', { tab: fm.id, action: 'move_to_space', arg: 'Work' })).err && a.tabs().find(t => t.id === fm.id).space === 1 && (await call(c, 'organize_tab', { tab: fm.id, action: 'move_to_space', arg: 'Private' })).err)
    const x2 = JSON.parse((await call(c, 'open_tab', { url: base + '/second' })).text)
    ok('organize_tab sleeps a tab that is not in front, not the one in front', !(await call(c, 'organize_tab', { tab: fm.id, action: 'sleep' })).err && a.tabs().find(t => t.id === fm.id).asleep && (await call(c, 'organize_tab', { tab: x2.id, action: 'sleep' })).err)
    ok('search_history finds a visited page', JSON.parse((await call(c, 'search_history', { query: 'Second page' })).text).some(h => h.url === base + '/second'))
    const dl = JSON.parse((await call(c, 'list_downloads')).text)
    ok('list_downloads lists the files', Array.isArray(dl) && dl.every(d => d.path && d.state), JSON.stringify(dl).slice(0, 120))
    // DevTools: console, network, scripts, styles, storage, emulation, performance
    ok('DevTools tools are listed', ['list_console_messages', 'list_network_requests', 'get_network_request', 'evaluate_script', 'inspect_element', 'list_storage', 'edit_storage', 'emulate', 'performance_report', 'open_devtools'].every(n => tools.includes(n)))
    const dv = JSON.parse((await call(c, 'open_tab', { url: base + '/' })).text), dwc = () => a.tabs().find(t => t.id === dv.id).view.webContents
    const ev = JSON.parse((await call(c, 'evaluate_script', { code: 'console.error("selftest oops"); const n = 20; await new Promise(r => setTimeout(r, 10)); n + 1' })).text)
    ok('evaluate_script runs statements and top-level await, like the console', ev.result === 21, JSON.stringify(ev))
    ok('evaluate_script calls a function, and gives an error back with its message', JSON.parse((await call(c, 'evaluate_script', { code: 'async () => ({ t: document.title })' })).text).result.t === 'Local home' && /nope is not defined/.test((await call(c, 'evaluate_script', { code: 'nope()' })).text))
    const cm = JSON.parse((await call(c, 'list_console_messages', { level: 'error' })).text)
    ok('list_console_messages has what the page logged', cm.messages.some(m => m.text === 'selftest oops'), JSON.stringify(cm).slice(0, 300))
    const nr = JSON.parse((await call(c, 'list_network_requests', { reload: true })).text), doc = nr.requests.find(q => q.type === 'Document')
    ok('list_network_requests records the page from the start when asked to reload', doc?.url === base + '/' && doc.status === 200, JSON.stringify(nr).slice(0, 300))
    ok('get_network_request gives the headers and the body', /hello/.test(JSON.parse((await call(c, 'get_network_request', { id: doc?.id || '' })).text).body || ''))
    const ie = JSON.parse((await call(c, 'inspect_element', { selector: '#l' })).text)
    ok('inspect_element gives the HTML, the box and the computed styles', ie.tag === 'a' && ie.box.width > 0 && !!ie.styles.display && /second/.test(ie.html), JSON.stringify(ie).slice(0, 200))
    const screen = async () => JSON.parse((await call(c, 'evaluate_script', { code: '[screen.width, matchMedia("(prefers-color-scheme: dark)").matches, navigator.maxTouchPoints]' })).text).result
    await call(c, 'emulate', { device: 'iphone', color_scheme: 'dark' }); const phone = await screen()
    await call(c, 'emulate', { reset: true }); const back = await screen()
    ok('emulate turns the tab into a phone in dark mode, and reset brings it back', phone[0] === 390 && phone[1] === true && phone[2] === 5 && back[0] !== 390 && back[2] !== 5, JSON.stringify([phone, back]))
    ok('edit_storage and list_storage reach localStorage', !(await call(c, 'edit_storage', { kind: 'local', action: 'set', key: 'k', value: 'v' })).err && JSON.parse((await call(c, 'list_storage', { kind: 'local' })).text).k === 'v')
    const secrets = S.mcpHost.allowSecrets; S.mcpHost.allowSecrets = async () => false
    ok('cookies are only read once the user allows it', /declined/.test((await call(c, 'list_storage', { kind: 'cookies' })).text))
    S.mcpHost.allowSecrets = async () => true; ok('then they are listed', Array.isArray(JSON.parse((await call(c, 'list_storage', { kind: 'cookies' })).text))); S.mcpHost.allowSecrets = secrets
    ok('screenshot takes one element, or the whole page', (await call(c, 'screenshot', { selector: '#l' })).img > 100 && (await call(c, 'screenshot', { full_page: true })).img > 1000)
    const pr = JSON.parse((await call(c, 'performance_report')).text)
    ok('performance_report gives the Web Vitals and load times', pr.vitals.TTFB?.rating && pr.vitals.FCP?.value >= 0 && pr.navigation.loadMs >= 0 && pr.browser.domNodes > 0, JSON.stringify(pr).slice(0, 300))
    ok('open_devtools opens the DevTools window of the tab', !(await call(c, 'open_devtools')).err && await until(async () => dwc().isDevToolsOpened())); dwc().closeDevTools()
    await c.close()
    await js(panel(), `api.call('mcpNewToken')`)
    ok('a new token cuts off the old one', await until(async () => (await info()).token && (await info()).token !== token && await post({ Authorization: 'Bearer ' + token }) === 401))
    await js(panel(), `api.call('setSetting', 'mcp', false)`)
    ok('MCP stops when turned off', await until(async () => (await post({})) === 0))
    reset()
  })

  await section('Ask Heliarc: the assistant asks before it sends, pays or deletes', async () => {
    const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js')
    let asked = [], answer = false
    const connect = async () => { const [x, y] = InMemoryTransport.createLinkedPair(), srv = S.mcpLib.build(S.mcpHost, { confirm: async q => (asked.push(q), answer) }), c = new Client({ name: 't', version: '1' }); await Promise.all([srv.connect(y), c.connect(x)]); return c }
    const c = await connect(), t = await open('/risky'), wc = t.view.webContents, call = async (name, args) => (await c.callTool({ name, arguments: args })).isError ? 'error' : 'ok'
    ok('the in-app assistant has the DevTools tools too', (await c.listTools()).tools.some(x => x.name === 'list_console_messages') && (await c.listTools()).tools.some(x => x.name === 'evaluate_script'))
    ok('running a script asks first, and nothing runs when the user says no', await call('evaluate_script', { code: 'window.ran = 1' }) === 'error' && asked.at(-1)?.what === 'script' && asked.at(-1)?.site === '127.0.0.1' && await js(wc, 'window.ran') === undefined)
    asked = []
    ok('a harmless click goes through without a question', await call('click', { text: 'Save draft' }) === 'ok' && await js(wc, 'window.safe') === 1 && asked.length === 0)
    ok('a risky click is held, with what it is and where', await call('click', { text: 'Delete account' }) === 'error' && asked.length === 1 && asked[0].label === 'Delete account' && asked[0].site === '127.0.0.1')
    ok('and does not happen when the user says no', await js(wc, 'window.hit') === undefined)
    answer = true; ok('it happens when the user says yes', await call('click', { selector: '#d' }) === 'ok' && await js(wc, 'window.hit') === 1)
    await c.close()
    const noKey = await js(panel(), `api.call('assistantSetKey', 'hello')`), info = await js(panel(), `api.call('assistantInfo')`)
    ok('a key that is not a Claude key is refused, nothing is kept', /sk-ant-/.test(noKey.error) && info.hasKey === false)
    const askWc = S.askUi().webContents, show = o => askWc.send('ask', o), dom = code => js(askWc, code)
    show({ q: 'Order the same coffee again', steps: [{ id: 1, name: 'open_tab', input: { url: 'https://shop.example/cart' }, state: 'done' }], status: 'confirm', confirm: { label: 'Place order', site: 'shop.example' } }); await sleep(300)
    ok('the card says what is about to be clicked', await dom(`document.body.innerText`).then(x => /Place order/.test(x) && /shop.example/.test(x) && /Allow this click/.test(x) && /Open shop.example/.test(x)))
    show({ q: 'Why is this page slow?', steps: [], status: 'confirm', confirm: { site: 'shop.example', what: 'script' } }); await sleep(300)
    ok('before a script, the card says so', await dom(`document.body.innerText`).then(x => /run a script/.test(x) && /Allow this script/.test(x) && !/click/.test(x)))
    show({ q: 'x y z', steps: [], status: 'error', error: 'Couldn’t reach Claude.' }); await sleep(300)
    ok('an error card has a way out', await dom(`document.body.innerText`).then(x => /Couldn’t reach Claude/.test(x) && /Try again/.test(x) && /Close/.test(x)))
    const done = { q: 'Summarize this', page: 'example.com', steps: [], status: 'done', text: 'It is a demo page.' }
    show(done); await sleep(300)
    ok('an answer card says which page it is about and offers a follow-up', await dom(`document.body.innerText`).then(x => /On example.com/.test(x) && /It is a demo page/.test(x)) && await dom(`!!document.querySelector('#fu')`))
    await dom(`(() => { const f = document.querySelector('#fu'); f.value = 'and the pricing?'; f.dispatchEvent(new Event('input', { bubbles: true })) })()`); show({ ...done }); await sleep(300)
    ok('what was typed in the follow-up survives a redraw', await dom(`document.querySelector('#fu').value`) === 'and the pricing?')
    show({ ...done, text: 'Voici **trois** points :\n\n- un\n- deux avec `code`\n\n[Docs](https://example.com/docs) ![pixel](https://evil.example/p.png) <img src=x onerror="window.__pwn=1"> [piège](javascript:window.__pwn=1)' }); await sleep(300)
    ok('the answer is shown as formatted markdown', await dom(`(() => { const a = document.querySelector('.answer'); return !!a.querySelector('strong') && a.querySelectorAll('li').length === 2 && !!a.querySelector('code') && !/\\*\\*/.test(a.innerText) })()`))
    ok('a link in the answer is a real http link', await dom(`document.querySelector('.answer a[href="https://example.com/docs"]')?.innerText`) === 'Docs')
    ok('but images, scripts and javascript: links are stripped', await dom(`(() => { const a = document.querySelector('.answer'); return !a.querySelector('img,script') && ![...a.querySelectorAll('a')].some(x => /^javascript/i.test(x.getAttribute('href') || '')) && !window.__pwn })()`))
    show({ ...done, status: 'run' }); await sleep(300)
    ok('no follow-up field while the assistant is working', await dom(`!document.querySelector('#fu')`))
    show(null); reset()
  })

  await section('code hosts: GitHub and GitLab reduced to one list in the sidebar', async () => {
    if (!await js(panel(), 'state.canSavePw')) return ok('code hosts: skipped, this system cannot encrypt tokens', true)
    const TOKEN = 'ghp_valid_token_1234567890'; let gone = false
    const fake = http.createServer((q, r) => { // a tiny GitHub (GraphQL + notifications) and GitLab (REST), one token for both
      const send = (code, body) => { r.writeHead(code, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(body)) }
      const u = new URL(q.url, 'http://x'), host = 'http://' + q.headers.host, auth = (q.headers.authorization || '') + ' ' + (q.headers['private-token'] || '')
      if (!auth.includes(TOKEN) || gone) return send(401, { message: 'Bad credentials' })
      const now = new Date().toISOString()
      const pr = (title, state) => ({ title, url: host + '/o/r/pull/1', updatedAt: now, repository: { nameWithOwner: 'o/r' }, commits: { nodes: [{ commit: { statusCheckRollup: state && { state } } }] } })
      if (u.pathname === '/api/graphql') return send(200, { data: { viewer: { login: 'tester' }, review: { nodes: [pr('Please review me')] }, mine: { nodes: [pr('My broken PR', 'FAILURE'), pr('My green PR', 'SUCCESS')] }, issue: { nodes: [{ title: 'A bug for me', url: host + '/o/r/issues/2', updatedAt: now, repository: { nameWithOwner: 'o/r' } }] } } })
      if (u.pathname === '/api/v3/notifications') return send(200, [{ subject: { title: 'Build broke', url: host + '/api/v3/repos/o/r/issues/7' }, repository: { full_name: 'o/r' }, updated_at: now }])
      const mr = (title, status) => ({ title, web_url: host + '/g/p/-/merge_requests/3', updated_at: now, references: { full: 'g/p!3' }, head_pipeline: status && { status } })
      if (u.pathname === '/api/v4/user') return send(200, { username: 'gltester' })
      if (u.pathname === '/api/v4/merge_requests') return send(200, u.searchParams.get('scope') === 'created_by_me' ? [mr('GitLab failing MR', 'failed')] : [mr('GitLab review me')])
      if (u.pathname === '/api/v4/issues') return send(200, [{ title: 'GitLab issue', web_url: host + '/g/p/-/issues/4', updated_at: now, references: { full: 'g/p#4' } }])
      if (u.pathname === '/api/v4/todos') return send(200, [{ body: 'GitLab todo', target_url: host + '/g/p/-/issues/5', updated_at: now, project: { path_with_namespace: 'g/p' } }])
      send(404, { message: 'nope' })
    })
    await new Promise(r => fake.listen(0, '127.0.0.1', r)); const hbase = 'http://127.0.0.1:' + fake.address().port
    const add = o => js(panel(), `api.call('gitAdd', ${JSON.stringify(o)})`), git = code => js(panel(), 'state.git.' + code), card = () => js(ui(), "document.querySelector('#git')?.innerText || ''")
    const refused = await add({ kind: 'github', host: hbase, token: 'ghp_wrong_token_999999' })
    ok('a refused token is explained and nothing is kept', /refused/.test(refused.error) && await git('accounts.length') === 0 && await card() === '', JSON.stringify(refused))
    ok('an address that is not a web address is refused', /address/.test((await add({ kind: 'gitlab', host: 'ftp://x.example', token: TOKEN })).error))
    const gh = await add({ kind: 'github', host: hbase, token: TOKEN })
    ok('a valid token connects GitHub', gh.ok && gh.login === 'tester', JSON.stringify(gh))
    await sleep(800); ok('the token is stored encrypted, not in clear', !fs.readFileSync(path.join(require('electron').app.getPath('userData'), 'git.json'), 'utf8').includes(TOKEN))
    ok('the sidebar card counts what waits for you (review, issue, notification, failing CI)', await until(async () => /4 waiting for you/.test(await card())), await card())
    await js(ui(), "document.querySelector('#git .card .mt').click()"); await sleep(300)
    ok('opening the card lists the items and marks the CI', await uiN('#git .gi[data-url]') === 5 && await uiN('#git .ci.fail') === 1 && await uiN('#git .ci.ok') === 1, await uiN('#git .gi[data-url]'))
    await snap(a.ui(), 'git-card')
    await js(ui(), "document.querySelector('#git .gi[data-url]').click()")
    ok('a row opens the item in a tab', await until(async () => a.tabs().some(t => t.url.startsWith(hbase + '/o/r/'))))
    const n = a.tabs().length; await js(panel(), "api.call('gitOpen', 'https://evil.example/x')"); await sleep(300)
    ok('an address of another site is never opened', a.tabs().length === n)
    const gl = await add({ kind: 'gitlab', host: hbase, token: TOKEN })
    ok('GitLab connects the same way', gl.ok && gl.login === 'gltester', JSON.stringify(gl))
    ok('its items join the same list, in the same format', await until(async () => await git("items.filter(i => i.source === 'gitlab').length") === 4) && await git('items.every(i => i.title && i.repo && i.url && i.at)'))
    ok('the two services add up in the badge', await until(async () => /8 waiting for you/.test(await card())), await card())
    gone = true; await S.gitRefresh()
    ok('an expired token is shown, with a way to reconnect, and the last list stays', await until(async () => /token expired/.test(await card()) && await uiN('#git [data-g=fix]') === 1) && await uiN('#git .gi[data-url]') > 0)
    await js(ui(), "document.querySelector('#git [data-g=fix]').click()")
    ok('the reconnect button opens the settings on the integrations', await until(async () => await js(panel(), "!!document.querySelector('[data-a=gitReconnect]')")))
    await js(panel(), "document.querySelector('[data-a=gitReconnect]').click()"); await sleep(200)
    ok('reconnecting asks for a new token only', await js(panel(), "document.querySelector('#gtoken').placeholder.includes('New token') && document.querySelector('#gprov').disabled"))
    gone = false; await js(panel(), `(() => { const i = document.querySelector('#gtoken'); i.value = '${TOKEN}'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-a=gitAdd]').click() })()`)
    ok('a new token brings the account back', await until(async () => await git('accounts.every(a => !a.error)') && /8 waiting for you/.test(await card()), 10000), await card())
    await snap(S.panel(), 'git-settings')
    await js(panel(), "document.querySelector('[data-a=gitAsk]').click()"); await sleep(200)
    ok('removing asks first, and can be cancelled', await js(panel(), "document.body.innerText.includes('Remove this account?')") && await git('accounts.length') === 2)
    await js(panel(), "document.querySelector('[data-a=gitKeep]').click()"); await sleep(100)
    ok('cancelling keeps the account', await git('accounts.length') === 2)
    for (let i = 0; i < 2; i++) { await js(panel(), "document.querySelector('[data-a=gitAsk]').click()"); await sleep(150); await js(panel(), "document.querySelector('[data-a=gitRemove]').click()"); await sleep(400) }
    ok('removed accounts take their items and the card away', await until(async () => await git('accounts.length') === 0 && await git('items.length') === 0 && await card() === ''), await card())
    S.closePanel(); fake.close(); reset()
  })

  await section('headless: a browser with no window, for an AI assistant', async () => {
    const hl = require('./lib/headless'), { execFileSync } = require('child_process'), { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js')
    process.env.HELIARC_HEADLESS_DATA = fs.mkdtempSync(path.join(require('os').tmpdir(), 'heliarc-headless-')); process.env.HELIARC_HEADLESS_PORT = '47839' // its own profile and port: never the tester's real one
    const cli = cmd => { try { return { code: 0, out: execFileSync(process.execPath, [...(require('electron').app.isPackaged ? [] : [__dirname]), '--headless', cmd], { encoding: 'utf8', timeout: 60000 }) } } catch (e) { return { code: e.status, out: String(e.stdout) } } }
    ok('the command says it is not running', cli('status').code === 3)
    const started = cli('start'); ok('the command starts it and gives the Claude Code command', started.code === 0 && /started: http:\/\/127\.0\.0\.1:47839\/mcp/.test(started.out) && started.out.includes('claude mcp add'), started.out)
    const st = await hl.info(); ok('it runs in its own profile, apart from this one', st.running && st.port === 47839 && fs.existsSync(path.join(process.env.HELIARC_HEADLESS_DATA, 'headless.json')))
    ok('a second start finds it already running', /already running/.test(cli('start').out))
    const c = new Client({ name: 'selftest', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(st.url), { requestInit: { headers: { Authorization: 'Bearer ' + hl.token() } } }))
    const call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return { err: !!r.isError, text: r.content[0].text ?? '', img: r.content[0].type === 'image' && r.content[0].data.length } }
    ok('the Private space is not reachable', !(await call('list_spaces')).text.includes('Private'))
    const t = JSON.parse((await call('open_tab', { url: base + '/headless' })).text)
    await call('type', { selector: '#who', value: 'Ada' }); await call('click', { selector: '#go' })
    const page = async code => JSON.parse((await call('evaluate_script', { code, tab: t.id })).text).result
    ok('the assistant types and clicks in a page nobody sees', await page('h.textContent') === 'Hi Ada', await page('h.textContent'))
    ok('the page keeps drawing (animation frames run)', await page('+f.textContent') > 5, await page('f.textContent'))
    ok('a screenshot comes back', (await call('screenshot')).img > 2000)
    await call('click', { selector: '#ask' })
    ok('confirm() answers no at once instead of freezing the page', await page('h.textContent') === 'confirm=false')
    const notice = async () => JSON.parse((await call('list_tabs')).text).find(x => x.id === t.id)?.notice || ''
    ok('and the assistant is told', (await notice()).includes('the page opened confirm("Sure?"), answered "no"'), await notice())
    await page('new Promise(r => navigator.geolocation.getCurrentPosition(r, r))')
    ok('a site asking for the location is refused, and the assistant is told', (await notice()).includes('refused this: 127.0.0.1 wants to use your location'), await notice())
    await c.close()
    const stopped = cli('stop'); ok('the command stops it', stopped.code === 0 && /stopped/.test(stopped.out) && !(await hl.info()).running, stopped.out)
    ok('and it says so', cli('status').code === 3 && !fs.existsSync(path.join(process.env.HELIARC_HEADLESS_DATA, 'headless.json')))
    delete process.env.HELIARC_HEADLESS_PORT
  })

  await section('filters in the user\'s own words', async () => {
    const { safeStorage } = require('electron'), real = ['encryptString', 'decryptString', 'isEncryptionAvailable'].map(k => [k, safeStorage[k]]) // this computer may not be able to encrypt: the test key needs no secrecy
    Object.assign(safeStorage, { encryptString: x => Buffer.from(x), decryptString: b => b.toString(), isEncryptionAvailable: () => true })
    const F = S.filters, was = { ...F.cfg }, asked = []; let down = false, reds = null
    const jev = http.createServer(async (q, r) => {
      if (q.url.startsWith('/oembed')) { const pub = q.url.includes('PUBLIC'); r.writeHead(pub ? 200 : 404); return r.end(JSON.stringify(pub ? { author_name: 'open.account' } : { message: 'No Media Match' })) }
      let b = ''; for await (const x of q) b += x; const j = JSON.parse(b); if (down) { r.writeHead(500); return r.end() } asked.push(j)
      r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ answers: Object.fromEntries(Object.entries(j.questions).map(([k, x]) => [k, { type: 'noul', noul: reds && Object.entries(j.assets || {}).some(([ref, p]) => x.instructions.includes(ref) && reds(p.data_base64)) ? .95 : /Text of the post: "[^"]*SPORTY/.test(x.instructions) ? .95 : /MAYBE/.test(x.instructions) ? .5 : .05 }])) }))
    })
    await new Promise(r => jev.listen(0, '127.0.0.1', r)); F.cfg.api = `http://127.0.0.1:${jev.address().port}/jev`; F.cfg.instagram = `http://127.0.0.1:${jev.address().port}/oembed`
    const fu = () => S.filterUi().webContents, say = () => js(fu(), 'document.querySelector("#fp").innerText'), click = sel => js(fu(), `document.querySelector(${JSON.stringify(sel)}).click()`), questions = () => asked.reduce((n, j) => n + Object.keys(j.questions).length, 0)
    try {
      S.setJevKey(null); const t = await open('/posts'), wc = t.view.webContents, gone = () => js(wc, '[...document.querySelectorAll("article")].filter(a => getComputedStyle(a).display === "none").map(a => a.id).join()')
      ok('the sidebar offers to filter the site', await until(async () => (await js(ui(), 'document.querySelector("#filt").innerText')).includes('Filter this site')))
      await js(ui(), 'document.querySelector("#filt").click()')
      ok('without a key, the panel asks for it', await until(async () => (await say()).toUpperCase().includes('FIRST, YOUR JEV KEY')), await say())
      S.setJevKey('test-key-0123456789')
      ok('the panel finds the list of an unknown site, and warns about private ones', await until(async () => (await js(fu(), '!!document.querySelector("#txt")')) && (await say()).includes('may show private things')), await say())
      await sleep(500); ok('nothing is sent before a filter is tried', asked.length === 0)
      await js(fu(), 'const x = document.querySelector("#txt"); x.value = "ball games"; x.dispatchEvent(new Event("input", { bubbles: true }))'); await js(fu(), 'window.early = false; new MutationObserver(() => { early ||= document.querySelector("#fp").innerText.includes("Nothing matches") }).observe(document.querySelector("#fp"), { childList: true, subtree: true })'); await click('#go')
      ok('trying it says how many would go', await until(async () => /2 of 6 items would go/.test(await say())), await say())
      ok('and hides nothing yet', await until(async () => await js(wc, 'getComputedStyle(a0).opacity') < .5) && await gone() === '' && await js(wc, 'getComputedStyle(a1).opacity') === '1', await gone())
      ok('and never says "nothing matches" while Jev is still looking', !await js(fu(), 'early'))
      const n = questions(); await click('[data-a=level][data-v=wide]')
      ok('a wider setting adds the close ones without asking Jev again', await until(async () => /3 of 6/.test(await say())) && questions() === n, await say()); await click('[data-a=level][data-v=balanced]'); await until(async () => /2 of 6/.test(await say()))
      const at = JSON.parse(await js(wc, '(() => { const r = a2.getBoundingClientRect(); return JSON.stringify([Math.round(r.right - 60), Math.round(r.top + 18)]) })()')), z = wc.getZoomFactor()
      for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: Math.round(at[0] * z), y: Math.round(at[1] * z), button: 'left', clickCount: 1 })
      ok('"Keep this one" on the page keeps the post', await until(async () => /1 of 6/.test(await say()) && /1 correction/.test(await say())), await say())
      ok('and Jev gets it as an example', asked.some(j => Object.values(j.questions).some(x => x.criteria.false.includes('Transfer news'))))
      await click('[data-a=save]')
      ok('turned on, the matching post goes', await until(async () => await gone() === 'a0'), await gone())
      ok('the sidebar counts it', await until(async () => (await js(ui(), 'document.querySelector("#filt").innerText')).includes('1 item hidden')))
      await js(wc, 'document.body.append(Object.assign(document.createElement("article"), { id: "late", innerHTML: "<h3><a href=/x>Late match report SPORTY</a></h3>" }))')
      ok('a post that arrives later goes too', await until(async () => await gone() === 'a0,late'), await gone())
      await js(wc, 'document.querySelector("#late a").textContent = "A poem about rain"')
      ok('a card the site reuses shows its new content', await until(async () => await gone() === 'a0'), await gone())
      const m2 = questions(); wc.reload(); ok('after a reload it is hidden again, from memory', await until(async () => !t.loading && await gone() === 'a0') && questions() === m2, (await gone()) + ' ' + (questions() - m2))
      await until(async () => js(fu(), '!!document.querySelector("[data-a=seen]")')); await click('[data-a=seen]'); await click('[data-a=back]')
      ok('"Show it again" brings it back', await until(async () => await gone() === ''), await gone())
      S.settings().filters[0].ex = {}; await click('[data-a=toggle]'); await sleep(200); await click('[data-a=toggle]'); ok('off and on again', await until(async () => await gone() === 'a0,a2'), await gone())
      await click('[data-a=del]'); ok('deleted, everything is back', await until(async () => await gone() === '' && !S.settings().filters.length), await gone())
      await click('[data-a=undo]'); ok('undo brings the filter back', await until(async () => await gone() === 'a0,a2'), await gone())
      await snap(S.filterUi(), 'filters')
      { const l = await open('/links'), lw = l.view.webContents, hid = () => js(lw, '[...u.children].filter(x => getComputedStyle(x).display === "none").map(x => x.id).join()')
        ok('a list without headings is found, not the one in a column that is not displayed', await until(async () => await hid() === 'l0') && !asked.some(j => Object.values(j.questions).some(x => x.instructions.includes('not displayed'))), await hid())
        const q = questions(); await js(lw, 'window.back = 0; new MutationObserver(() => { if (getComputedStyle(l0).display !== "none") back++ }).observe(l0, { attributes: true }); document.body.append(document.createElement("p")); l3.firstChild.textContent = "9."'); await sleep(900)
        ok('a hidden post stays hidden when the page moves, and a new rank asks nothing', await hid() === 'l0' && await js(lw, 'back') === 0 && questions() === q, await hid() + ' ' + (questions() - q)); a.closeTab(l.id); a.activate(t.id); await sleep(200) }
      { const g = await open('/gifs'), gw = g.view.webContents, red = d => { const b = require('electron').nativeImage.createFromBuffer(Buffer.from(d, 'base64')).toBitmap(), i = b.length / 2 + 700 * 4; return b[i + 2] > 200 && b[i + 1] < 90 }, from = asked.length // BGRA
        reds = red; S.settings().filters = [{ ...S.settings().filters[0], id: 'gif', text: 'red things', pics: true, sites: ['127.0.0.1'], on: true, ex: {} }]; S.push(); gw.reload()
        ok('a GIF is judged on three moments, and one that matches is enough', await until(async () => await js(gw, 'getComputedStyle(g0).display') === 'none' && await js(gw, 'getComputedStyle(g1).display') !== 'none') && asked.slice(from).some(j => Object.keys(j.assets || {}).length === 3), asked.slice(from).map(j => Object.keys(j.assets || {}).length).join()); reds = null; a.closeTab(g.id); a.activate(t.id); await sleep(200) }
      down = true; await js(fu(), 'const y = document.querySelector("#txt"); y.value = "poems"; y.dispatchEvent(new Event("input", { bubbles: true }))'); await click('#go')
      ok('when Jev is down the panel says so and keeps the sentence', await until(async () => (await say()).includes('Jev had a problem') && await js(fu(), 'document.querySelector("#txt").value') === 'poems'), await say()); down = false
      await click('.note [data-a=try]'); ok('and trying again works', await until(async () => (await say()).includes('Nothing matches so far')), await say())
      await click('[data-a=pics]'); ok('with pictures on, the picture goes to Jev as a JPEG', await until(async () => asked.some(j => Object.values(j.assets || {}).some(x => x.format === 'jpg' && Buffer.from(x.data_base64, 'base64')[0] === 0xff))))
      const other = await open('/second'); ok('another tab ends the preview', S.filterTry() === null && await until(async () => (await say()).includes('Nothing to filter on this page')), await say()); a.closeTab(other.id)
      const before = asked.length, p = await open('/posts', S.SPACES.findIndex(x => x.private)); a.activate(p.id); await sleep(1200)
      ok('the Private space is never filtered, and nothing from it is sent', asked.length === before && await js(p.view.webContents, 'getComputedStyle(a0).display') !== 'none'); a.closeTab(p.id); a.switchSpace(0)
      ok('Instagram: a public post may be sent, a private one never', await F.isPublic({ code: 'PUBLIC12345', who: 'open.account' }) && !await F.isPublic({ code: 'PRIVATE1234', who: 'closed' }) && !await F.isPublic({ who: 'closed' }))
      ok('a subdomain is the same site, twitter.com is X', F.siteOf('m.youtube.com') === 'youtube.com' && F.siteOf('mobile.twitter.com') === 'x.com' && F.siteOf('notyoutube.com') === 'notyoutube.com')
    } finally { Object.assign(F.cfg, was); S.settings().filters = []; S.setJevKey(null); await js(ui(), 'api.call("filterOpen", false)'); real.forEach(([k, f]) => { safeStorage[k] = f }); jev.close(); reset() }
  })

  await section('security: the app\'s own screens are locked down', async () => {
    const here = ui().getURL()
    ok('a screen of the app cannot open a window', await js(ui(), `window.open('https://example.com') === null`))
    await js(ui(), `location.href = 'https://example.com/'`).catch(() => {}); await sleep(800)
    ok('and cannot be sent away from the app\'s files', ui().getURL() === here, ui().getURL())
    ok('a screen of the app cannot run eval (content security policy)', await js(ui(), `new Promise(r => { const s = document.createElement('script'); s.textContent = 'window.__e = (() => { try { eval("1"); return "ran" } catch (e) { return "blocked" } })()'; document.head.append(s); r(window.__e) })`) === 'blocked')
    ok('and every screen of the app has that policy', fs.readdirSync(path.join(__dirname, 'ui')).filter(f => f.endsWith('.html')).every(f => fs.readFileSync(path.join(__dirname, 'ui', f), 'utf8').includes('Content-Security-Policy')))
  })

  server.close()
}
