// Filters: the user says in their own words what they don't want to see, and Jev (typesafe.ai) judges the posts with the user's own key, text and picture.
// Every score is kept, so a post is judged once per filter, and moving the strictness asks nothing again. Posts asked from several tabs go out together.
const { net } = require('electron'), { createHash, randomUUID } = require('crypto'), Anthropic = require('@anthropic-ai/sdk'), store = require('./store')
const cfg = { api: 'https://api.typesafe.ai/v1/systemone', instagram: 'https://www.instagram.com/api/v1/oembed/' } // the tests point these at a local server
const MODEL = 'jev-1.16.0', CLAUDE = 'claude-opus-5-5' // Jev is pinned: 1.14, still "latest", hid more posts by mistake in our test
const QUESTIONS = 40, PICTURES = 10, // pictures per call; a GIF counts for one and sends three
  CALLS = 3, KEEP = 20000
const LEVELS = { obvious: .85, balanced: .7, wide: .35 } // balanced: the level of the clickbait filter of 0.5.12
const SITES = { 'instagram.com': 'Instagram', 'youtube.com': 'YouTube', 'x.com': 'X', 'reddit.com': 'Reddit' }
const IDEAS = { // the suggestions, with their definition already written: [what to hide, what to keep, where they are offered]
  'Thirst traps': ['Someone poses to show off their body or look sexy: flexing shirtless, a swimwear pose, a suggestive mirror selfie.', 'Anything else, including sport, dance, yoga or a beach day where the body is visible but not shown off, ordinary portraits, places, food, animals.', ['instagram.com', 'x.com']],
  'Clickbait and ragebait': ['Written to bait clicks or anger: withholds or exaggerates (curiosity gap, ALL CAPS hype, shocking claims), or insults a group and pushes to take a side (DESTROYED, RUINING).', 'Says what the content is, even if it is catchy.', ['youtube.com', 'x.com', 'reddit.com']],
  'Politics': ['About politics: elections, parties, politicians, governments, laws being debated, political arguments or opinions.', 'Anything else, including history, geography, science, local life and news that is not about politics.', ['instagram.com', 'youtube.com', 'x.com', 'reddit.com', '*']],
  'Ads and paid partnerships': ['Promotes something to buy: an ad, a sponsored post, a paid partnership, a discount code, a giveaway to gain followers.', 'Someone sharing what they do, like or made without selling it.', ['instagram.com', 'reddit.com']],
  'Reaction videos': ['Someone films themselves reacting to another video, song, film or post.', 'Original videos, reviews, tutorials, commentary that is not a reaction.', ['youtube.com']],
  'Sports': ['About sport: matches, results, athletes, competitions, transfers.', 'Anything else, including health and outdoor leisure that is not about competition.', ['*']],
  'Celebrity gossip': ['About the private life of famous people: couples, break-ups, feuds, looks.', 'Anything else, including their work, art or public role.', ['*']],
}
const hash = s => createHash('sha1').update(s).digest('base64url').slice(0, 16), clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
const siteOf = host => { host = String(host || '').toLowerCase().replace(/^www\./, ''); if (/(^|\.)twitter\.com$/.test(host)) return 'x.com'; return Object.keys(SITES).find(s => host === s || host.endsWith('.' + s)) || host }
const ideas = site => Object.entries(IDEAS).filter(([, v]) => v[2].includes(site in SITES ? site : '*')).map(([t]) => t)

// what the user typed, turned into what to hide and what to keep: a ready suggestion, else written by Claude when its key is there, else their own words
async function define(text, claudeKey) {
  const idea = Object.entries(IDEAS).find(([t]) => t.toLowerCase() === text.toLowerCase()); if (idea) return { hide: idea[1][0], keep: idea[1][1] }
  if (claudeKey) try {
    const r = await new Anthropic({ apiKey: claudeKey, maxRetries: 1, timeout: 15000 }).messages.create({ model: CLAUDE, max_tokens: 1000, output_config: { effort: 'low', format: { type: 'json_schema', schema: { type: 'object', properties: { hide: { type: 'string' }, keep: { type: 'string' } }, required: ['hide', 'keep'], additionalProperties: false } } },
      messages: [{ role: 'user', content: `Someone wants to stop seeing this in their feeds (posts, videos, articles):\n<filter>${text}</filter>\nAnother model will judge each post, from its text and picture. Write for it, in English:\n- hide: one sentence that says what matches, with 2 to 4 concrete signs to look for.\n- keep: one sentence that says what does not match, naming the things that look close but should stay.\nStay faithful to what the person asked: neither wider nor narrower. Under 50 words each.` }] })
    const j = JSON.parse(r.content.find(b => b.type === 'text')?.text || '{}'); if (j.hide && j.keep) return { hide: clip(j.hide, 500), keep: clip(j.keep, 500) }
  } catch (e) { console.warn('filters: definition', e.message) }
  return { hide: `Clearly what this describes: "${text}".`, keep: 'Anything else, including posts that only mention something close to it.', plain: true }
}

let scores = null, refused = null, lastError = null, running = 0, timer = null
const waiting = new Map() // score id -> { rule, post, pic, done: [] }
const known = () => scores ??= new Map(Object.entries(store.load('filter-scores', {})))
const keepScores = () => { if (known().size > KEEP) scores = new Map([...known()].slice(-KEEP)); store.save('filter-scores', Object.fromEntries(known())) }
const examples = (rule, hide) => Object.values(rule.ex || {}).filter(x => x.hide === hide && x.text).slice(-6).map(x => `"${clip(x.text, 140)}"`).join('; ')
const ruleId = r => hash(JSON.stringify([r.text, r.hide, r.keep, examples(r, true), examples(r, false)]))
const question = (rule, text, pic) => {
  const more = examples(rule, true), less = examples(rule, false)
  return { type: 'noul', instructions: `Someone hides this from their feed: "${rule.text}". Is this post a case of it?${text ? ` Text of the post: "${text}".` : ''}${pic ? ` Its picture: ${pic}` : ''}`, criteria: { true: rule.hide + (more && ` They also hide: ${more}.`), false: rule.keep + (less && ` They keep: ${less}.`) } }
}
const call = async (key, questions, assets = {}) => {
  const r = await net.fetch(cfg.api, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'TypeSafe-Danger-Zone-Images': 'true' }, body: JSON.stringify({ model: MODEL, state: 'A post from a feed', ...(Object.keys(assets).length && { assets }), questions }), signal: AbortSignal.timeout(20000) })
  if (r.status === 401 || r.status === 403) { refused = key; throw new Error('Jev refused your key') }
  if (!r.ok) throw new Error(r.status === 429 ? 'Jev is busy' : `Jev had a problem (${r.status})`)
  return (await r.json()).answers || {}
}
async function run(key, batch) { // batch: [score id, job]
  const got = {}
  try {
    const pics = new Map(await Promise.all([...new Set(batch.filter(([, j]) => j.pic).map(([, j]) => j.post))].map(async p => [p, await p.picture().catch(() => null)]))), ids = new Map(), assets = {}, questions = {}
    batch.forEach(([id, j], i) => {
      const data = j.pic && pics.get(j.post); if (!data && !j.post.text) return
      if (data && !ids.has(j.post)) ids.set(j.post, data.map(d => { const ref = randomUUID(); assets[ref] = { type: 'image', format: 'jpg', data_base64: d }; return ref }))
      ;(data ? ids.get(j.post) : [null]).forEach((ref, n) => { questions[`q${i}_${n}`] = question(j.rule, j.post.text, ref) }); j.partial = j.pic && !data // one question per moment of a GIF
    })
    if (Object.keys(questions).length) {
      const answers = await call(key, questions, assets)
      batch.forEach(([id, j], i) => { const all = Object.keys(questions).filter(q => q.startsWith(`q${i}_`)).map(q => answers[q]?.noul); if (!all.length) got[id] = 0; else if (all.every(s => typeof s === 'number')) { const s = got[id] = Math.max(...all); if (!j.partial) known().set(id, +s.toFixed(3)) } // the moment that matches best decides
        })
      keepScores()
    } else batch.forEach(([id]) => { got[id] = 0 }) // neither text nor picture: nothing to judge, it stays
    lastError = null
  } catch (e) { lastError = ['TimeoutError', 'AbortError', 'TypeError'].includes(e.name) || /^net::/.test(e.message) ? 'Couldn’t reach Jev' : e.message }
  for (const [id, j] of batch) j.done.forEach(f => f(got[id] ?? null)) // null: not judged, the post stays as it is and is asked again later
}
const pump = key => {
  timer = null
  while (waiting.size && running < CALLS) {
    const batch = []; let pics = 0
    for (const [id, j] of waiting) { if (batch.length === QUESTIONS || (j.pic && pics === PICTURES)) break; if (j.pic) pics++; batch.push([id, j]); waiting.delete(id) }
    running++; run(key, batch).finally(() => { running--; waiting.size && pump(key) })
  }
}
// how sure Jev is (0 to 1) that the post matches the filter; null when it couldn't be asked. post: { id, text, hasPic, moves (a GIF), picture() }
function score(key, rule, post) {
  const pic = !!rule.pics && post.hasPic, id = ruleId(rule) + post.id + (pic ? post.moves ? 'g' : 'p' : ''); if (known().has(id)) return Promise.resolve(known().get(id))
  if (refused === key) { lastError = 'Jev refused your key'; return Promise.resolve(null) }
  return new Promise(res => { waiting.has(id) ? waiting.get(id).done.push(res) : waiting.set(id, { rule, post, pic, done: [res] }); timer ??= setTimeout(() => pump(key), 60) }) // what other tabs ask in the next 60 ms joins this call
}
const check = key => { refused = null; return call(key, { ok: { type: 'noul', instructions: 'Is this a sentence? "The sky is blue."' } }).then(() => { lastError = null; return { ok: true } }, e => ({ error: e.message === 'Jev refused your key' ? 'Jev refused this key.' : 'Couldn’t reach Jev. Try again.' })) }

// Instagram: is this post public? Asked signed out, so a private account's post is "not found". Anything but a clear yes means no, and the post is never sent.
const open = new Map(), authors = new Map(), DAY = 864e5 // post code -> promise; author -> when they were seen to be public
async function isPublic({ code, who }) {
  if (who && Date.now() - authors.get(who) < DAY) return true
  if (!/^[\w-]{5,40}$/.test(code || '')) return false
  if (!open.has(code)) {
    if (open.size > 2000) open.clear()
    open.set(code, net.fetch(`${cfg.instagram}?url=https://www.instagram.com/p/${code}/`, { credentials: 'omit', signal: AbortSignal.timeout(8000) }).then(async r => {
      const a = r.ok && (await r.json()).author_name; if (a) authors.set(a, Date.now())
      if (!a && r.status !== 404) setTimeout(() => open.delete(code), 60e3) // no clear answer (too many requests, offline): asked again in a minute
      return !!a
    }).catch(() => { setTimeout(() => open.delete(code), 60e3); return false }))
  }
  return open.get(code)
}
module.exports = { cfg, LEVELS, SITES, siteOf, ideas, define, score, check, isPublic, hash, clip, status: () => lastError, retry: () => { refused = null; lastError = null } }
