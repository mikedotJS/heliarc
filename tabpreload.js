// Runs inside every web page (isolated world): detects logins to offer saving them, and fills saved logins / profile on focus.
const { ipcRenderer, contextBridge } = require('electron')
if (location.protocol === 'file:' && location.pathname.endsWith('/ui/system.html')) contextBridge.exposeInMainWorld('sys', { trust: () => ipcRenderer.invoke('sys:trust'), unblock: () => ipcRenderer.invoke('sys:unblock'), pause: () => ipcRenderer.invoke('sys:pause') }) // the invalid-certificate screen's "Continue anyway", the blocked-site screen's "Unblock" and "Pause 5 min"
if (location.protocol === 'file:' && location.pathname.endsWith('/ui/newtab.html')) contextBridge.exposeInMainWorld('home', Object.fromEntries(['get', 'open', 'go', 'ask', 'history', 'mission', 'act', 'widgets'].map(n => [n, (...a) => ipcRenderer.invoke('home:' + n, ...a)]))) // the Home page: closed tabs, running mission, search and Ask
if (process.argv.includes('--heliarc-headless')) { // Heliarc headless: nobody can answer alert / confirm / prompt, and the box would freeze the page. They answer "no" at once, and the assistant is told
  contextBridge.executeInMainWorld({ func: () => { const tell = (kind, m, then) => dispatchEvent(new CustomEvent('heliarc-dialog', { detail: `the page opened ${kind}("${String(m ?? '').slice(0, 120)}"), ${then}` })); window.alert = m => { tell('alert', m, 'closed at once') }; window.confirm = m => { tell('confirm', m, 'answered "no"'); return false }; window.prompt = m => { tell('prompt', m, 'answered with nothing'); return null } } })
  addEventListener('heliarc-dialog', e => ipcRenderer.send('headless:dialog', String(e.detail).slice(0, 200)))
}
// a link aimed at a named window (target=_new, target=foo) is an ordinary "new tab" link: it goes out as target=_blank, so a same-site one stays in this tab like the others
// (window.open(url, name) is left alone: the page may need its link to that window)
addEventListener('click', e => { const a = e.target.closest?.('a[target][href]'), t = a?.target; if (!t || /^_(blank|self|top|parent)$/i.test(t) || document.querySelector(`iframe[name="${CSS.escape(t)}"]`)) return; a.target = '_blank'; setTimeout(() => { a.target = t }) })
const PROFILE = { email: 'email', tel: 'phone', 'given-name': 'first', 'family-name': 'last', name: 'name', organization: 'org', 'street-address': 'street', 'address-line1': 'street', 'postal-code': 'zip', 'address-level2': 'city', 'country-name': 'country' }
const LOGIN = /log ?in|sign ?in|sign ?up|continue|submit|next|connexion|connecter|identifier|valider/i
const visible = el => { // what the user can really see: shown, opaque, not clipped away, and on screen (a trap form hides fields off screen)
  if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || (s => s.clip !== 'auto' || s.clipPath !== 'none')(getComputedStyle(el))) return false
  let r = el.getBoundingClientRect(), x1 = Math.max(r.left, 0), y1 = Math.max(r.top, 0), x2 = Math.min(r.right, innerWidth), y2 = Math.min(r.bottom, innerHeight)
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflow !== 'visible') { const c = a.getBoundingClientRect(); x1 = Math.max(x1, c.left); y1 = Math.max(y1, c.top); x2 = Math.min(x2, c.right); y2 = Math.min(y2, c.bottom) }
  return x2 - x1 > 10 && y2 - y1 > 10
}
const setValue = (el, v) => { // frameworks listen to input events, not to .value
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
}
const scope = el => el.form || el.closest('form') || document
const passField = root => [...root.querySelectorAll('input[type=password]')].find(visible)
const userField = (root, pass) => {
  const all = [...root.querySelectorAll('input:is([type=text],[type=email],[type=tel],:not([type]))')].filter(visible)
  const before = all.filter(i => !pass || i.compareDocumentPosition(pass) & Node.DOCUMENT_POSITION_FOLLOWING)
  return before.at(-1) || null
}

let sent = { key: '', at: 0 }
function capture(root) { // a click on Sign in is followed by the form's submit: the same login within 2 s is sent once
  const pass = passField(root); if (!pass?.value) return
  const user = userField(root, pass)?.value || '', key = JSON.stringify([user, pass.value]), now = Date.now()
  if (key === sent.key && now - sent.at < 2000) return
  sent = { key, at: now }; ipcRenderer.send('pw:captured', { user, pass: pass.value })
}
addEventListener('submit', e => capture(e.target), true)
addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.type === 'password') capture(scope(e.target)) }, true)
addEventListener('click', e => { // SPA logins submit without a form submit event; ignore "show password" style buttons
  const b = e.target.closest?.('button, input[type=submit], [role=button]')
  if (b && (/^submit$/i.test(b.getAttribute('type')) || LOGIN.test(b.innerText || b.value || b.getAttribute('aria-label') || ''))) capture(scope(b))
}, true)

// Chrome Web Store: its own "Add to Chrome" button stays disabled outside Chrome, so turn it into a working "Add to Heliarc".
if (location.hostname === 'chromewebstore.google.com') {
  const say = (b, t) => { const el = [...b.querySelectorAll('*')].find(el => !el.children.length && el.textContent.trim()) || b; if (el.textContent !== t) el.textContent = t } // keep the button's own inner markup so it keeps Google's colors
  const extId = () => location.pathname.split('/').find(s => /^[a-p]{32}$/.test(s))
  let installed = false
  const swap = () => (document.querySelector('[jsname=gQ2Xie]')?.click(), document.querySelectorAll('button[disabled][class*="UywwFc-LgbsSe"], button[data-heliarc]').forEach(b => {
    if (b.dataset.busy) return
    b.disabled = installed; say(b, installed ? '✓ Added to Heliarc' : 'Add to Heliarc'); if (b.dataset.heliarc) return
    b.dataset.heliarc = '1'
    b.addEventListener('click', async e => {
      e.stopImmediatePropagation(); e.preventDefault(); if (!e.isTrusted || b.dataset.busy) return
      b.dataset.busy = '1'; say(b, 'Adding…')
      const r = await ipcRenderer.invoke('ext:install', location.href).catch(err => ({ error: err.message }))
      delete b.dataset.busy; installed = !r.error; r.error ? say(b, 'Retry — ' + r.error.slice(0, 60)) : swap()
    }, true)
  }))
  const check = () => ipcRenderer.invoke('ext:has', extId()).then(has => { installed = has; swap() }, () => {})
  addEventListener('DOMContentLoaded', () => { check(); new MutationObserver(swap).observe(document.body, { childList: true, subtree: true }) })
  addEventListener('focus', check) // the extension may have been removed from Heliarc in the meantime
}

// Fill only when the user themselves just clicked the field (or tabbed into it): a script calling .focus() must not trigger a fill.
let intent = { el: null, at: 0 }, creds, profile
async function fill(el) {
  if (!(el instanceof HTMLInputElement) || el.value || !visible(el)) return
  const token = (el.autocomplete || '').split(' ').pop()
  const root = scope(el), pass = passField(root)
  if (el.type === 'password' || (pass && el === userField(root, pass))) { // without a password field there is no login to fill: a lone email or phone field is an address field
    if (!pass) return
    creds ??= await ipcRenderer.invoke('pw:get'); if (!creds?.length) return
    const user = userField(root, pass), c = creds.find(x => x.user === user?.value) || (!user?.value && creds[0]) // a username the site prefilled that is not saved gets no other account's password
    if (!c) return
    if (user && !user.value) setValue(user, c.user)
    if (!pass.value) setValue(pass, c.pass)
  } else if (PROFILE[token]) {
    profile ??= await ipcRenderer.invoke('profile:get'); if (!profile) return
    for (const f of scope(el).querySelectorAll('input[autocomplete]')) {
      const key = PROFILE[(f.autocomplete || '').split(' ').pop()]
      if (key && !f.value && profile[key] && visible(f)) setValue(f, profile[key])
    }
  }
}
addEventListener('pointerdown', e => { if (e.isTrusted) { intent = { el: e.target, at: Date.now() }; fill(e.target) } }, true)
addEventListener('keydown', e => { if (e.isTrusted && e.key === 'Tab') intent = { el: 'tab', at: Date.now() } }, true)
addEventListener('focusin', e => { if (Date.now() - intent.at < 1000 && intent.el === 'tab') fill(e.target) }, true)
// a two-finger horizontal swipe goes back / forward, unless the page itself can still scroll that way (the lock swallows the trackpad's momentum)
if (window === top) {
  let swipe = 0, swipeAt = 0, swipeLock = 0
  const scrolls = (el, dx) => {
    for (; el && el !== document.documentElement; el = el.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth && (dx < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1)) return true
    }
    const d = document.scrollingElement
    return d && (dx < 0 ? d.scrollLeft > 0 : d.scrollLeft + d.clientWidth < d.scrollWidth - 1)
  }
  addEventListener('wheel', e => {
    const now = Date.now(); if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || now < swipeLock || e.ctrlKey || scrolls(e.target, e.deltaX)) return
    swipe = now - swipeAt > 150 ? e.deltaX : swipe + e.deltaX; swipeAt = now
    if (Math.abs(swipe) > 100) {
      const dir = swipe < 0 ? 'back' : 'forward'; swipeLock = now + 800; swipe = 0
      ipcRenderer.invoke('swipe-nav', dir).then(ok => { if (ok) { const out = slide(dir, true); setTimeout(() => out?.cancel(), 600) } }) // the cancel covers same-document navigations
    }
  }, { passive: true })
  // very discreet: the old page slips a few pixels away while fading, the new one slips in
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const slide = (dir, out) => {
    if (reduced.matches) return
    const x = (dir === 'back' ? 14 : -14) * (out ? 1 : -1), away = { opacity: 0.4, transform: `translateX(${x}px)` }, here = { opacity: 1, transform: 'none' }
    return document.documentElement.animate(out ? [here, away] : [away, here], { duration: out ? 120 : 200, easing: 'ease-out', fill: out ? 'forwards' : 'none' })
  }
  ipcRenderer.on('swipe-in', (_, dir) => slide(dir, false))
}


// YouTube: sponsor reads and self-promotion marked on SponsorBlock are skipped once each, with a notice that can undo it
if (window === top && /(^|\.)youtube\.com$/.test(location.hostname)) {
  let id = null, segs = [], done = new Set()
  setInterval(async () => { // YouTube changes video without loading a new page
    const v = new URLSearchParams(location.search).get('v'); if (v === id) return
    id = v; segs = []; done = new Set(); if (!v) return
    const got = await ipcRenderer.invoke('sb:segments', v).catch(() => []); if (id === v) segs = got
  }, 1000)
  addEventListener('timeupdate', e => {
    const video = e.target, player = video.closest?.('#movie_player'); if (!player || player.classList.contains('ad-showing')) return
    const i = segs.findIndex(([a, b], k) => !done.has(k) && video.currentTime >= a && video.currentTime < b - 0.5); if (i < 0) return
    done.add(i); const from = video.currentTime; video.currentTime = segs[i][1]; notice(player, () => { video.currentTime = from })
  }, true)
  const notice = (player, undo) => {
    player.querySelector('.heliarc-sb')?.remove()
    const n = document.createElement('div'), b = document.createElement('button'); n.className = 'heliarc-sb'; n.textContent = 'Sponsor skipped'; b.textContent = 'Undo'
    n.style.cssText = 'position:absolute;right:12px;bottom:72px;z-index:70;display:flex;gap:10px;align-items:center;padding:8px 12px;border-radius:8px;background:rgba(15,15,15,.85);color:#fff;font:500 13px/1 Roboto,Arial,sans-serif'
    b.style.cssText = 'all:unset;cursor:pointer;color:#3ea6ff;font-weight:600'
    b.onclick = () => { undo(); n.remove() }; n.append(b); player.append(n); setTimeout(() => n.remove(), 5000)
  }
}

// Filters: posts that match what the user doesn't want to see fade away (lib/filters.js judges them). The page shows as usual; the posts near the screen are
// sent in groups, and one goes once its verdict comes back. These sites reuse their cards for other content, so a card is judged again when it changes.
if (window === top && /^https?:$/.test(location.protocol)) {
  // <lists> (also run on real pages by scratch/filter-probe/lists.js)
  const gone = new WeakSet(), seen = c => c.offsetHeight > 0 || gone.has(c) // gone: the cards a filter hid. A list in a column the site doesn't display is not one
  const tidy = (s, n = 300) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n)
  const bigPic = c => { let best = '', size = 60 * 60; for (const i of c.querySelectorAll('img, faceplate-img')) { const s = i.clientWidth * i.clientHeight, u = i.currentSrc || (i.matches('faceplate-img') && i.getAttribute('src')); if (s >= size && u) { best = u; size = s } } return best || c.querySelector('video[poster]')?.poster || '' }
  const codeOf = c => (c.matches('a[href]') ? c : c.querySelector('a[href*="/p/"], a[href*="/reel/"]'))?.getAttribute('href')?.match(/\/(?:p|reel)\/([\w-]+)/)?.[1]
  const SITE = [
    { host: /(^|\.)youtube\.com$/, cards: 'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-reel-item-renderer, yt-lockup-view-model, ytm-shorts-lockup-view-model',
      text: c => c.querySelector('#video-title, .yt-lockup-metadata-view-model__title, h3')?.textContent, pic: c => { const v = c.querySelector('a[href*="/watch?v="], a[href*="/shorts/"]')?.getAttribute('href').match(/(?:v=|shorts\/)([\w-]{11})/)?.[1]; return v ? `https://i.ytimg.com/vi/${v}/mqdefault.jpg` : '' } },
    { host: /(^|\.)reddit\.com$/, skip: /^\/(message|chat|mail|notifications|settings)\b/, else: () => { // its search results, then whatever list the page shows; never the messages
        const l = around([...document.querySelectorAll('main [data-testid=post-title]')]); return l.length ? l.map(([c, t]) => { const title = tidy(t.getAttribute('aria-label') || t.textContent); return [c, tidy([title, ...c.innerText.split('\n').map(x => x.trim()).filter(x => x.length > 25 && !/^\d/.test(x) && x !== title)].join('. '))] }) : findCards() },
      cards: 'article:has(shreddit-post), shreddit-post:not(article shreddit-post), #siteTable > .thing.link', text: c => (c.matches('shreddit-post') ? c : c.querySelector('shreddit-post'))?.getAttribute('post-title') || c.querySelector('a.title')?.textContent,
      pic: c => c.querySelector('shreddit-player[poster], shreddit-player-2[poster]')?.getAttribute('poster') || bigPic(c), gif: c => c.querySelector('shreddit-player[gif], shreddit-player-2[gif]')?.getAttribute('src') }, // the cover of a video; a GIF is a short silent clip
    { host: /(^|\.)(x|twitter)\.com$/, cards: '[data-testid=cellInnerDiv]:has(article[data-testid=tweet])', text: c => c.querySelector('[data-testid=tweetText]')?.innerText, pic: c => c.querySelector('[data-testid=tweetPhoto] img')?.currentSrc || c.querySelector('video[poster]')?.poster || '', gif: c => c.querySelector('video[poster*="/tweet_video_thumb/"]')?.poster.replace(/\/tweet_video_thumb\/([\w-]+).*/, '/tweet_video/$1.mp4').replace('pbs.twimg.com', 'video.twimg.com'), secret: c => !!c.querySelector('[data-testid=icon-lock]') }, // the padlock of a protected account
    { host: /(^|\.)instagram\.com$/, skip: /^\/(direct|accounts|stories)\b/, cards: 'main article, main a[href*="/p/"]:has(img):not(article a), main a[href*="/reel/"]:has(img):not(article a)', pic: bigPic, code: codeOf, // the feed, and the grids of a profile or Explore
      who: c => (c.matches('article') ? c.querySelector('header a[href], a[role=link][href]')?.getAttribute('href') : location.pathname)?.match(/^\/([\w.]+)\/(?:reels\/|tagged\/)?$/)?.[1],
      text: c => [c.matches('article') && c.querySelector('header')?.innerText, [...c.querySelectorAll('h1, span[dir=auto]')].map(e => e.innerText).sort((a, b) => b.length - a.length)[0], [...c.querySelectorAll('img[alt]')].map(i => i.alt).sort((a, b) => b.length - a.length)[0]].filter(Boolean).map(s => tidy(s, 200)).join(' | ') },
  ].find(s => s.host.test(location.hostname))
  const around = titles => { // the block around each title: as far up as it holds no other title
    const count = new Map(); for (const t of titles) for (let e = t; e && e !== document.body; e = e.parentElement) count.set(e, (count.get(e) || 0) + 1)
    return titles.map(t => { let c = t.closest('a[href]') || t; while (c.parentElement && c.parentElement !== document.body && count.get(c.parentElement) === 1 && !c.parentElement.matches('main, [role=main]') && fits(c.parentElement)) c = c.parentElement; return [c, t] }).filter(([c]) => seen(c) && (count.get(c) === 1 || c.matches('a')))
  }
  const fits = c => c.offsetHeight < innerHeight * 1.5 && c.textContent.length < 6000
  // any other site: a list is at least 4 blocks with one linked title each, or the groups of look-alike neighbours that each hold a long link
  const findCards = () => {
    const out = t => t.closest('nav, footer, [role=navigation], [role=dialog], form')
    const titles = [...document.querySelectorAll('h1, h2, h3, h4, [role=heading]')].filter(t => tidy(t.textContent).length >= 12 && (t.closest('a[href]') || t.querySelector('a[href]') || t.closest('article')?.querySelector('a[href]')) && !out(t))
    const cards = around(titles).map(([c, t]) => { const p = [...c.querySelectorAll('p')].map(x => tidy(x.textContent)).sort((a, b) => b.length - a.length)[0]; return [c, tidy(tidy(t.textContent) + (p ? '. ' + p : ''))] })
    if (cards.length >= 4) return cards
    const found = new Set()
    for (const box of new Set([...document.querySelectorAll('a[href]')].flatMap(a => [a.parentElement, a.parentElement?.parentElement, a.parentElement?.parentElement?.parentElement, a.closest('tr')?.parentElement, a.closest('li')?.parentElement, a.closest('li')?.parentElement?.parentElement?.closest('ul, ol')]))) {
      if (!box || box.children.length < 5 || out(box)) continue
      const kinds = Map.groupBy([...box.children], c => c.tagName + '.' + c.className)
      for (const g of kinds.values()) if (g.length >= 5) {
        const l = g.filter(c => seen(c) && fits(c)).map(c => [c, [...(c.matches('a') ? [c] : c.querySelectorAll('a[href]'))].map(a => tidy(a.textContent)).sort((a, b) => b.length - a.length)[0] || '']).filter(([, t]) => t.length >= 15), sum = l.reduce((n, [, t]) => n + t.length, 0)
        if (l.length >= 5 && l.length >= g.length / 2 && sum / l.length >= 18) l.forEach(([c]) => found.add(c)) // shorter links are menus and "12 comments"
      }
    }
    const inside = new Map(); for (const c of found) for (let e = c.parentElement; e; e = e.parentElement) if (found.has(e)) inside.set(e, (inside.get(e) || 0) + 1)
    const kept = new Set([...found].filter(c => !(inside.get(c) > 1))) // a section that holds several cards is not a card
    return [...kept].filter(c => { for (let e = c.parentElement; e; e = e.parentElement) if (kept.has(e)) return false; return true }).map(c => [c, tidy(c.innerText.replace(/^\s*\d+\.\s*/, ''))])
  }
  const listCards = () => { if (!SITE) return findCards(); if (SITE.skip?.test(location.pathname)) return []; const l = [...document.querySelectorAll(SITE.cards)].map(c => [c, tidy(SITE.text(c))]); return l.length ? l : SITE.else?.() || [] }
  // </lists>

  let st = { v: 0, watch: false, look: false, preview: false, pics: false }, wanted = new Set(), timer = null, retry = null, at = location.pathname, over = null, frame = null, reported = '', fresh = false
  const cards = new Map(), hid = new Map(), asking = () => st.watch || st.preview // cards: element -> { k, post, ans, asked, anim }; hid: what was hidden on this page, kept when the site drops the card while scrolling
  const rawOf = c => c.textContent + '|' + c.querySelector('img')?.src // a hidden card doesn't read the same (no line breaks, no picture size): this tells whether the site really changed it
  const show = (c, e) => { if (e.off) { e.off = false; gone.delete(c); c.style.removeProperty('display'); c.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' }) } }
  const hide = (c, e) => { if (e.off) return; e.off = true; gone.add(c); e.raw = rawOf(c); c.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: 220, easing: 'ease-out' }).finished.then(() => { if (e.off) c.style.setProperty('display', 'none', 'important') }, () => {}) }
  const dim = (c, e, on) => { if (on && !e.anim) e.anim = c.animate({ opacity: .28, filter: 'grayscale(1)' }, { duration: 200, fill: 'forwards' }); else if (!on && e.anim) { e.anim.cancel(); e.anim = null } }
  const paint = (c, e) => { const a = asking() ? e.ans : null; a?.hide ? hide(c, e) : show(c, e); dim(c, e, !!(st.preview && a?.mark && !a.hide)) }
  const report = () => { // what the panel and the sidebar show; sent only when it changed
    const es = [...cards.values()], done = es.filter(e => e.ans), r = { v: st.v, n: cards.size, judged: done.filter(e => !e.ans.hide).length, marks: st.preview ? done.filter(e => e.ans.mark && !e.ans.hide).length : 0, priv: done.filter(e => e.ans.priv).length, failed: es.some(e => e.failed), pending: asking() && (fresh || es.some(e => e.busy)), hits: st.watch ? [...hid.values()].slice(-100) : [] }
    const s = JSON.stringify(r); if (s !== reported) { reported = s; ipcRenderer.send('filter:report', r) }
  }
  const flush = async () => {
    timer = null; const asked = [...wanted].filter(c => cards.has(c)).map(c => [c, cards.get(c)]), v = st.v; wanted = new Set(); if (!asked.length || !asking()) return report()
    report()
    await Promise.all(Array.from({ length: Math.ceil(asked.length / 10) }, async (_, i) => { // ten at a time, so the first verdicts don't wait for the last picture
      const part = asked.slice(i * 10, i * 10 + 10), out = await ipcRenderer.invoke('filter:judge', part.map(([, e]) => e.post)).catch(() => []); if (v !== st.v || !out) return
      part.forEach(([c, e], j) => { if (cards.get(c) !== e) return; const a = out[j]; e.busy = false; if (!a || a.wait) e.failed = true; if (a) { e.ans = a; a.hide ? hid.set(a.h, { h: a.h, text: e.post.text, by: a.by }) : hid.delete(a.h); paint(c, e) } }); report()
    }))
    if (v === st.v && asked.some(([, e]) => e.failed)) { clearTimeout(retry); retry = setTimeout(() => { for (const [c, e] of cards) if (e.failed) want(c) }, 30000) }
    report()
  }
  const want = c => { const e = cards.get(c); if (!e) return; e.asked = e.busy = true; e.failed = false; wanted.add(c); timer ??= setTimeout(flush, 120) }
  const io = new IntersectionObserver(es => { fresh = false; es.forEach(x => { if (x.isIntersecting && asking()) { io.unobserve(x.target); want(x.target) } }); report() }, { rootMargin: '800px 0px' })
  const watch = c => { io.unobserve(c); io.observe(c); fresh = asking() } // the observer answers for every card it starts to watch: until then, nobody knows yet which ones are near the screen
  const scan = () => {
    if (!asking() && !st.look) return
    if (location.pathname !== at) { at = location.pathname; hid.clear() }
    const now = new Map(listCards()); for (const [c, e] of cards) if (!now.has(c) && !(e.off && c.isConnected)) { io.unobserve(c); show(c, e); dim(c, e, false); cards.delete(c) }
    for (const [c, text] of now) {
      if (cards.get(c)?.off && rawOf(c) === cards.get(c).raw) continue
      const pic = st.pics ? (SITE?.pic || bigPic)(c) : '', k = text + '\n' + pic.split('?')[0], e = cards.get(c); if (e && (e.k === k || (e.off && !text))) continue
      if (e) { show(c, e); dim(c, e, false) } // a reused card shows its new content
      cards.set(c, { k, post: { text, pic, gif: st.pics && SITE?.gif?.(c) || '', who: SITE?.who?.(c), code: SITE?.code?.(c), secret: !!SITE?.secret?.(c) } }); io.unobserve(c); if (text || pic) watch(c)
    }
    report()
  }
  let scanning = false
  const mo = new MutationObserver(() => { if (!scanning) { scanning = true; setTimeout(() => { scanning = false; scan() }, 300) } }) // these pages change all the time: one look every 300 ms at most
  const update = s => {
    const was = st; st = s; fresh = false; wanted.clear(); clearTimeout(retry)
    if (!asking() && !st.look) { mo.disconnect(); for (const [c, e] of cards) { io.unobserve(c); show(c, e); dim(c, e, false) } cards.clear(); hid.clear(); drawOver(); return report() }
    if (was.pics !== st.pics) cards.forEach(e => { e.k = null })
    mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['src', 'poster', 'post-title'] })
    hid.clear(); for (const [c, e] of cards) { if (e.asked && asking()) want(c); else { e.ans = null; e.asked = e.busy = false; paint(c, e); if (e.post.text || e.post.pic) watch(c) } }
    scan(); drawOver(); report()
  }
  // the preview, drawn over the page without touching it: an outline and a button on each post that would go, and "Hide this too" on the one under the mouse
  const css = (e, s) => { e.style.cssText = 'all:initial;font:500 13px/1.2 system-ui,sans-serif;' + s; return e }, pills = new Map()
  addEventListener('pointermove', e => { if (st.preview && e.target !== over?.host) hover = [...cards.keys()].find(c => c.contains(e.target)) || null }, { passive: true, capture: true })
  let hover = null
  const pill = c => {
    const box = css(document.createElement('div'), 'position:fixed;box-sizing:border-box;border-radius:12px;pointer-events:none'), row = css(document.createElement('div'), 'position:absolute;top:10px;left:10px;right:10px;display:flex;flex-wrap:wrap;gap:6px;justify-content:space-between')
    const tag = css(document.createElement('span'), 'background:#4a56d0;color:#fff;border-radius:99px;padding:6px 11px'), b = css(document.createElement('button'), 'background:#fff;color:#1b1b22;border-radius:8px;padding:6px 11px;cursor:pointer;pointer-events:auto;box-shadow:0 2px 10px rgba(0,0,0,.35);margin-left:auto'); tag.textContent = 'Would be hidden'
    b.addEventListener('focus', () => { b.style.outline = '2px solid #7c8cff'; b.style.outlineOffset = '2px' }); b.addEventListener('blur', () => { b.style.outline = 'none' })
    b.addEventListener('click', e => { const a = cards.get(c)?.ans; if (e.isTrusted && a) { b.textContent = 'One moment…'; ipcRenderer.send('filter:fix', a.h) } }); row.append(tag, b); box.append(row); over.root.append(box); return { box, tag, b }
  }
  function drawOver() {
    cancelAnimationFrame(frame); if (!st.preview) { over?.host.remove(); over = null; pills.clear(); return }
    if (!over) { const host = css(document.createElement('div'), 'position:fixed;inset:0;z-index:2147483647;pointer-events:none'); over = { host, root: host.attachShadow({ mode: 'closed' }) } } if (!over.host.isConnected) document.documentElement.append(over.host)
    const on = new Set()
    for (const [c, e] of cards) {
      const a = e.ans; if (!a || a.hide || a.priv || !(a.mark || a.fixed || c === hover)) continue
      const r = c.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight || !r.width) continue
      const p = pills.get(c) || pill(c), label = a.mark ? a.fixed ? 'Undo' : 'Keep this one' : a.fixed ? 'Kept. Undo' : 'Hide this too'; pills.set(c, p); on.add(c)
      Object.assign(p.box.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px', border: a.mark ? '2px solid #7c8cff' : '2px solid transparent' }); p.tag.style.display = a.mark ? 'block' : 'none'; if (p.label !== label || p.a !== a) { p.label = p.b.textContent = label; p.a = a }
    }
    for (const [c, p] of pills) if (!on.has(c)) { p.box.remove(); pills.delete(c) }
    frame = requestAnimationFrame(drawOver)
  }
  ipcRenderer.on('filter:update', (_, s) => document.body && update(s))
  addEventListener('DOMContentLoaded', () => ipcRenderer.invoke('filter:hello').then(s => s && s.v >= st.v && update(s), () => {}))
}
