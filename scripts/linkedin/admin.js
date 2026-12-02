// LinkedIn admin: validate drafts, publish them through the user's Heliarc (MCP), keep the history.
// Run on the Mac: node scripts/linkedin/admin.js  ->  http://127.0.0.1:4791
// Env: LI_PORT, HELIARC_MCP_URL (default http://127.0.0.1:47821/mcp), HELIARC_MCP_TOKEN, HELIARC_MCP_HOST, LI_DRY=1 (discard instead of publishing)
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os')
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js')

const DATA = process.env.LI_DATA || path.join(__dirname, 'posts.json'), PAGE = path.join(__dirname, 'admin.html')
const PORT = +process.env.LI_PORT || 4791, DRY = !!process.env.LI_DRY
const load = () => fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, 'utf8')) : []
const save = posts => fs.writeFileSync(DATA, JSON.stringify(posts, null, 2) + '\n')
const update = (id, fn) => { const posts = load(), p = posts.find(x => x.id === id); if (!p) return null; fn(p); save(posts); return p }

const token = () => process.env.HELIARC_MCP_TOKEN || JSON.parse(fs.readFileSync(path.join(os.homedir(), 'Library/Application Support/Heliarc/mcp.json'), 'utf8')).token

async function heliarc () {
  const headers = { Authorization: 'Bearer ' + token(), ...(process.env.HELIARC_MCP_HOST && { Host: process.env.HELIARC_MCP_HOST }) }
  const c = new Client({ name: 'linkedin-admin', version: '1' })
  await c.connect(new StreamableHTTPClientTransport(new URL(process.env.HELIARC_MCP_URL || 'http://127.0.0.1:47821/mcp'), { requestInit: { headers } }))
  let tab
  const call = async (name, args = {}, retry = true) => {
    const r = await c.callTool({ name, arguments: tab && name !== 'open_tab' ? { tab, ...args } : args }, undefined, { timeout: 60000 })
    const text = r.content.map(x => x.text || '').join('\n')
    if (/not in front/.test(text) && retry) { await call('switch_tab'); return call(name, args, false) } // the user is using the browser meanwhile
    if (r.isError) throw new Error(`${name}: ${text}`)
    return text
  }
  const js = async code => JSON.parse(await call('evaluate_script', { code })).result
  return { c, call, js, setTab: id => { tab = id }, tab: () => tab }
}

// an image goes into LinkedIn's own file field: its "Médias" button would open the system file picker on the user's screen, so the page's file field is caught before it opens
const attach = async (h, file) => {
  const b64 = fs.readFileSync(file).toString('base64'), type = file.endsWith('.png') ? 'image/png' : 'image/jpeg'
  await h.js(`() => { if (window.__hlPatched) return; for (const k of ['click', 'showPicker']) { const o = HTMLInputElement.prototype[k]; HTMLInputElement.prototype[k] = function () { if (this.type === 'file') { window.__hlFile = this; return } return o.call(this) } } window.__hlPatched = true }`) // a function: evaluate_script calls it
  await h.call('click', { selector: "dialog[open] button[aria-label='Médias']" })
  const ok = await h.js(`async () => {
    const w = ms => new Promise(r => setTimeout(r, ms))
    for (let i = 0; i < 20 && !window.__hlFile; i++) await w(250)
    const f = window.__hlFile; if (!f) return 'no file field'
    const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0)), dt = new DataTransfer(); dt.items.add(new File([bytes], 'image.${type.split('/')[1]}', { type: '${type}' }))
    f.files = dt.files; f.dispatchEvent(new Event('change', { bubbles: true }))
    const post = () => document.querySelector('dialog[open] [role=textbox]')?.closest('dialog'), editor = () => [...document.querySelectorAll('dialog[open]')].find(d => d !== post() && [...d.querySelectorAll('button')].some(b => b.innerText.trim() === 'Suivant'))
    for (let i = 0; i < 40 && !editor(); i++) await w(250)
    for (let i = 0; i < 60 && editor(); i++) { const next = [...editor().querySelectorAll('button')].find(b => b.innerText.trim() === 'Suivant'); if (next && !next.disabled && next.getAttribute('aria-disabled') !== 'true') next.click(); await w(500) } // the upload may still run: Suivant again until the editor closes
    if (editor()) return 'the image editor did not close'
    for (let i = 0; i < 20; i++) { if ([...(post()?.querySelectorAll('img') || [])].some(m => m.src.startsWith('blob:') || m.naturalWidth > 300)) return true; await w(250) }
    return 'the image did not show in the post'
  }`)
  if (ok !== true) throw new Error('Image non jointe : ' + ok)
}

async function publish (text, image) {
  const h = await heliarc()
  try {
    const opened = JSON.parse(await h.call('open_tab', { url: 'https://www.linkedin.com/sharing/compose', space: 'Home' })) // the composer's own address: no click on a feed still building itself
    h.setTab(opened.id)
    if (/login|authwall|checkpoint/.test(opened.url)) throw new Error('LinkedIn n’est pas connecté dans l’espace Home de Heliarc')
    await h.call('wait_for', { selector: 'dialog [role=textbox]', seconds: 25 })
    await h.call('type', { selector: 'dialog [role=textbox]', value: text })
    if (image) await attach(h, path.join(__dirname, image)) // after the text: typing a link would swap an image for the link's preview card
    const button = label => `[...document.querySelectorAll('dialog[open] button')].find(b => b.innerText.trim() === ${JSON.stringify(label)})`
    if (image && !await h.js(`[...(document.querySelector('dialog[open] [role=textbox]')?.closest('dialog').querySelectorAll('img') || [])].some(m => m.src.startsWith('blob:') || m.naturalWidth > 300)`)) throw new Error('L’image n’est plus dans le post')
    if (DRY) { // test run: a picture of the post as it would go (os temp folder, linkedin-dry.png), then close and delete the draft
      await h.js(`() => { const t = document.querySelector('dialog[open] [role=textbox]'); let e = t; while (e && e.scrollHeight <= e.clientHeight + 4) e = e.parentElement; if (e) e.scrollTop = e.scrollHeight; return 1 }`)
      const shot = await h.c.callTool({ name: 'screenshot', arguments: { tab: h.tab() } }); const img = shot.content.find(x => x.type === 'image'); if (img) fs.writeFileSync(path.join(os.tmpdir(), 'linkedin-dry.png'), Buffer.from(img.data, 'base64'))
      await h.js(`${button('Ignorer')}?.click() ?? document.querySelector('dialog[open] > button').click()`)
      await h.call('wait_for', { text: 'Supprimer', seconds: 10 })
      await h.js(`${button('Supprimer')}.click()`)
      return 'https://www.linkedin.com/in/me/recent-activity/all/#dry-run'
    }
    if (!await h.js(`(b => b && !b.disabled && (b.click(), true))(${button('Publier')})`)) throw new Error('Bouton « Publier » introuvable ou désactivé')
    await h.call('wait_for', { text: 'Voir le post', seconds: 30 })
    return await h.js(`document.querySelector('a[href*="/feed/update/"]')?.href || 'https://www.linkedin.com/in/me/recent-activity/all/'`)
  } finally { await h.call('close_tab').catch(() => {}); h.c.close().catch(() => {}) }
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('Délai dépassé (2 min), vérifie LinkedIn dans Heliarc avant de réessayer')), ms))])
const body = req => new Promise(res => { let s = ''; req.on('data', d => { s += d }).on('end', () => res(s ? JSON.parse(s) : {})) })
const MAX_IMAGE = 600e3 // Heliarc's MCP takes requests up to 1 MB: the image travels in one, as text
const dropImage = p => { if (p.image) { try { fs.unlinkSync(path.join(__dirname, p.image)) } catch {} delete p.image } }
const send = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)) }

http.createServer(async (req, res) => {
  try {
    const [, id, action] = req.url.match(/^\/api\/posts\/([^/]+)\/(\w+)$/) || []
    if (req.method === 'GET' && req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(fs.readFileSync(PAGE)) }
    const media = req.url.match(/^\/media\/([\w.-]+\.(jpg|png))(\?.*)?$/)
    if (req.method === 'GET' && media) { const f = path.join(__dirname, 'media', media[1]); if (!fs.existsSync(f)) return send(res, 404, { error: 'Not found' }); res.writeHead(200, { 'Content-Type': media[2] === 'png' ? 'image/png' : 'image/jpeg', 'Cache-Control': 'no-store' }); return res.end(fs.readFileSync(f)) }
    if (req.method === 'GET' && req.url === '/api/posts') return send(res, 200, { posts: load(), dry: DRY })
    if (req.method !== 'POST' || !id) return send(res, 404, { error: 'Not found' })
    if (action === 'save') { const { text } = await body(req); return send(res, 200, update(id, p => { p.text = text })) }
    if (action === 'image') { // { data: base64 JPEG, already made small by the page }
      const { data } = await body(req), buf = Buffer.from(data || '', 'base64')
      if (buf.length < 1000 || buf[0] !== 0xff || buf[1] !== 0xd8) return send(res, 400, { error: 'Image illisible' })
      if (buf.length > MAX_IMAGE) return send(res, 400, { error: 'Image trop lourde, même réduite (600 Ko au plus)' })
      fs.mkdirSync(path.join(__dirname, 'media'), { recursive: true })
      return send(res, 200, update(id, p => { dropImage(p); p.image = `media/${id.replace(/[^\w-]/g, '_')}-${Date.now()}.jpg`; fs.writeFileSync(path.join(__dirname, p.image), buf) }))
    }
    if (action === 'noimage') return send(res, 200, update(id, dropImage))
    if (action === 'reject') return send(res, 200, update(id, p => { p.status = 'rejected'; p.rejectedAt = new Date().toISOString() }))
    if (action === 'restore') return send(res, 200, update(id, p => { p.status = 'draft'; delete p.error }))
    if (action === 'publish') {
      const { text } = await body(req)
      const p = update(id, p => { p.text = text; p.status = 'publishing'; delete p.error })
      if (!p) return send(res, 404, { error: 'Post introuvable' })
      try {
        const url = await withTimeout(publish(text, p.image), 120000)
        return send(res, 200, update(id, p => { p.status = 'published'; p.publishedAt = new Date().toISOString(); p.url = url; if (DRY) p.dry = true }))
      } catch (e) {
        return send(res, 200, update(id, p => { p.status = 'draft'; p.error = e.message }))
      }
    }
    send(res, 404, { error: 'Not found' })
  } catch (e) { send(res, 500, { error: e.message }) }
}).listen(PORT, '127.0.0.1', () => console.log(`LinkedIn admin: http://127.0.0.1:${PORT}${DRY ? ' (test: rien n’est publié)' : ''}`))
