// Builds the animated profile cards (dark + light SVGs) and README.md.
//
//   node profile/build.mjs
//
// Pulls public data for CONFIG.user from the GitHub API, caches it in
// profile/data.json, and falls back to that cache when the API is unreachable.
// Edit CONFIG below, rebuild, commit. The workflow does this daily.

import { readFileSync, writeFileSync, readdirSync, unlinkSync, existsSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// ─── things you edit ────────────────────────────────────────────────────────
const CONFIG = {
  user: 'anno247',
  display: 'Anno247', // trailing digits roll like an odometer
  branch: 'main',
  tagline: '', // empty = first sentence of your GitHub bio, else the default below
  about: '', // empty = your GitHub bio, else the default below
  // Each link becomes its own clickable row. Add yours, for example:
  //   { label: 'email', href: 'mailto:you@example.com' },
  //   { label: 'linkedin', href: 'https://linkedin.com/in/your-name' },
  links: [{ label: 'repositories', href: 'https://github.com/anno247?tab=repositories' }],
  pin: [], // repo names to always feature first, e.g. ['my-best-repo']
  maxWork: 4, // how many repos appear under "selected work"
  skipRepos: [], // repos to never feature (the profile repo is skipped automatically)
}
// ────────────────────────────────────────────────────────────────────────────

const USER = CONFIG.user
const ROOT = process.env.ROOT_DIR || join(dirname(fileURLToPath(import.meta.url)), '..')
const PDIR = join(ROOT, 'profile')
const RAW = process.env.RAW_BASE || `https://raw.githubusercontent.com/${USER}/${USER}/${CONFIG.branch}/profile/`
const W = 880
const PAD = 32
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'DejaVu Sans Mono',monospace"

const THEMES = {
  dark: { bg: '#0b1017', panel: '#0e141d', fg: '#dbe4f0', line: 'rgba(219,228,240,.10)', a1: '#5eead4', a2: '#a78bfa', a3: '#f472b6', amber: '#fbbf24' },
  light: { bg: '#f3f6fb', panel: '#ffffff', fg: '#0f172a', line: 'rgba(15,23,42,.10)', a1: '#0d9488', a2: '#6d28d9', a3: '#db2777', amber: '#d97706' },
}

// ─── helpers ────────────────────────────────────────────────────────────────
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const r = (n, d = 2) => +n.toFixed(d)
const monoW = (n, size = 11) => n * size * 0.62
const clean = (s) => String(s || '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim()
const short = (n) => (n >= 1000 ? `${r(n / 1000, 1)}k` : String(n))
const day = (d) => d.toISOString().slice(0, 10)

const DEFAULT_TAGLINE = 'Building, breaking and learning in public.'
const DEFAULT_ABOUT = 'I write code, ship small projects and pick things up as I go. Open to collaboration, feedback and good ideas.'
function texts(d) {
  const bio = clean(d.user?.bio)
  const first = bio.split(/(?<=[.!?])\s/)[0]
  const useFirst = !CONFIG.tagline && first && first.length <= 90
  return {
    tagline: CONFIG.tagline || (useFirst ? first : DEFAULT_TAGLINE),
    about: CONFIG.about || (bio ? (useFirst ? bio.slice(first.length).trim() : bio) : DEFAULT_ABOUT),
    location: clean(d.user?.location),
  }
}

function streak(act, asOf) {
  const d = new Date(asOf + 'T00:00:00Z')
  if (!(act[day(d)] > 0)) d.setUTCDate(d.getUTCDate() - 1)
  let n = 0
  while (act[day(d)] > 0 && n < 91) {
    n++
    d.setUTCDate(d.getUTCDate() - 1)
  }
  return n
}

function ago(date, asOf) {
  const n = Math.round((new Date(asOf + 'T00:00:00Z') - new Date(date + 'T00:00:00Z')) / 86400000)
  if (n <= 0) return 'today'
  if (n === 1) return 'yesterday'
  if (n < 30) return `${n} days ago`
  return `${Math.floor(n / 30)} mo ago`
}

function wrap(text, size, width, maxLines = Infinity) {
  const max = Math.max(12, Math.floor(width / (size * 0.62)))
  const lines = ['']
  for (const word of text.split(' ')) {
    const cur = lines[lines.length - 1]
    const next = (cur + ' ' + word).trim()
    if (next.length > max && cur) lines.push(word)
    else lines[lines.length - 1] = next
  }
  if (lines.length > maxLines) {
    lines.length = maxLines
    let last = lines[maxLines - 1]
    if (last.length > max - 1) last = last.slice(0, max - 1)
    lines[maxLines - 1] = last.replace(/[ ,.;:]+$/, '') + '…'
  }
  return lines
}

const arrow = (x, y, s = 8) =>
  `<path class="ar" d="M${x},${y + s}L${x + s},${y}M${x + s * 0.3},${y}H${x + s}V${y + s * 0.7}"/>`

function svg(theme, h, css, body, label, w = W) {
  const t = THEMES[theme]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>
<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${w}" y2="0"><stop offset="0" stop-color="${t.a1}"/><stop offset=".55" stop-color="${t.a2}"/><stop offset="1" stop-color="${t.a3}"/></linearGradient></defs>
<style>
.m{font-family:${MONO};font-size:12px;fill:${t.fg}}
.b{font-family:${MONO};font-weight:800;fill:${t.fg}}
.dim{fill-opacity:.55}.mid{fill-opacity:.82}
.a1{fill:${t.a1}}.a2{fill:${t.a2}}.a3{fill:${t.a3}}
.hair{stroke:${t.line};stroke-width:1}
.ar{fill:none;stroke:${t.a1};stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
${css}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
${body}
</svg>
`
}

// ─── data ───────────────────────────────────────────────────────────────────
const EMPTY = { asOf: day(new Date()), empty: true, user: null, totals: null, languages: {}, work: [], activity: {}, lastPush: null }

function describe(ev) {
  const repo = (ev.repo?.name || '').replace(new RegExp(`^${USER}/`, 'i'), '')
  const p = ev.payload || {}
  switch (ev.type) {
    case 'PushEvent': return `pushed to ${repo}`
    case 'PullRequestEvent': return `${p.action === 'closed' && p.pull_request?.merged ? 'merged' : p.action} a pull request in ${repo}`
    case 'IssuesEvent': return `${p.action} an issue in ${repo}`
    case 'IssueCommentEvent': return `commented in ${repo}`
    case 'PullRequestReviewEvent': return `reviewed a pull request in ${repo}`
    case 'CreateEvent': return p.ref_type === 'repository' ? `created ${repo}` : `created ${p.ref_type} ${p.ref || ''} in ${repo}`.replace('  ', ' ')
    case 'ReleaseEvent': return `released ${p.release?.tag_name || 'a version'} of ${repo}`
    case 'ForkEvent': return `forked ${repo}`
    case 'WatchEvent': return `starred ${repo}`
    case 'PublicEvent': return `made ${repo} public`
    default: return ''
  }
}

async function fetchPinned(token) {
  if (!token) return []
  try {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { 'User-Agent': 'profile-builder', Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'query($login:String!){user(login:$login){pinnedItems(first:6,types:REPOSITORY){nodes{... on Repository{name}}}}}',
        variables: { login: USER },
      }),
    })
    if (!res.ok) return []
    const json = await res.json()
    return (json.data?.user?.pinnedItems?.nodes || []).map((n) => n.name).filter(Boolean)
  } catch {
    return []
  }
}

async function fetchData() {
  const headers = { 'User-Agent': 'profile-builder', Accept: 'application/vnd.github+json' }
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
  const get = async (url) => {
    const res = await fetch(url, { headers })
    if (!res.ok) throw new Error(`${url}: ${res.status}`)
    return res.json()
  }

  const user = await get(`https://api.github.com/users/${USER}`)
  const repos = []
  for (let page = 1; page <= 5; page++) {
    const batch = await get(`https://api.github.com/users/${USER}/repos?type=owner&sort=updated&per_page=100&page=${page}`)
    repos.push(...batch)
    if (batch.length < 100) break
  }

  const activity = {}
  const feed = []
  try {
    const counted = new Set(['PushEvent', 'PullRequestEvent', 'IssuesEvent', 'IssueCommentEvent', 'PullRequestReviewEvent', 'CreateEvent', 'ReleaseEvent'])
    for (let page = 1; page <= 3; page++) {
      const events = await get(`https://api.github.com/users/${USER}/events/public?per_page=100&page=${page}`)
      for (const ev of events) {
        const text = describe(ev)
        const when = ev.created_at.slice(0, 10)
        if (text) feed.push({ ts: ev.created_at, date: when, text })
        if (!counted.has(ev.type)) continue
        const w = ev.type === 'PushEvent' ? Math.min(Math.max(ev.payload?.size || 1, 1), 5) : 1
        const k = ev.created_at.slice(0, 10)
        activity[k] = (activity[k] || 0) + w
      }
      if (events.length < 100) break
    }
  } catch {
    // activity is optional
  }
  // newest first by real timestamp (the API does not guarantee order), one line per repeated action per day, five max
  const recent = []
  for (const e of feed.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0))) {
    if (recent.length >= 5) break
    if (recent.some((x) => x.text === e.text && x.date === e.date)) continue
    recent.push({ date: e.date, text: e.text })
  }

  const own = repos.filter((x) => !x.fork)
  const featured = own.filter((x) => !x.archived && x.name.toLowerCase() !== USER.toLowerCase() && !CONFIG.skipRepos.includes(x.name))
  const rank = (a, b) => b.stargazers_count - a.stargazers_count || new Date(b.pushed_at) - new Date(a.pushed_at)
  const pinNames = CONFIG.pin.length ? CONFIG.pin : await fetchPinned(process.env.GITHUB_TOKEN)
  const pinned = pinNames.map((n) => featured.find((x) => x.name === n)).filter(Boolean)
  const rest = featured.filter((x) => !pinned.includes(x)).sort(rank)
  const work = [...pinned, ...rest].slice(0, CONFIG.maxWork).map((x) => ({
    name: x.name,
    description: clean(x.description),
    language: x.language || '',
    stars: x.stargazers_count,
    url: x.html_url,
  }))

  const languages = {}
  for (const x of own) if (x.language) languages[x.language] = (languages[x.language] || 0) + 1

  const pushes = own.map((x) => x.pushed_at).filter(Boolean).sort()
  return {
    asOf: day(new Date()),
    empty: false,
    user: { followers: user.followers, repos: user.public_repos, since: (user.created_at || '').slice(0, 4), bio: user.bio || '', location: user.location || '' },
    totals: { stars: own.reduce((n, x) => n + x.stargazers_count, 0), forks: own.reduce((n, x) => n + x.forks_count, 0), repos: own.length },
    languages,
    work,
    activity,
    recent,
    pinned: pinned.length > 0,
    lastPush: pushes.length ? pushes[pushes.length - 1].slice(0, 10) : null,
  }
}

async function loadData() {
  if (process.env.DATA_FILE) return JSON.parse(readFileSync(process.env.DATA_FILE, 'utf8'))
  const cache = join(PDIR, 'data.json')
  try {
    if (process.env.OFFLINE) throw new Error('offline')
    const data = await fetchData()
    writeFileSync(cache, JSON.stringify(data, null, 2) + '\n')
    return data
  } catch (err) {
    console.warn(`using cached data (${err.message})`)
    if (existsSync(cache)) return JSON.parse(readFileSync(cache, 'utf8'))
    return EMPTY
  }
}

// ─── cards ──────────────────────────────────────────────────────────────────
// Every card is a small terminal window: gradient edge, traffic-light dots, a title.
let UID = 0
const LANG = { Shell: '#89e051', JavaScript: '#f1e05a', TypeScript: '#3b82f6', Lua: '#7b8cff', HTML: '#ff7a45', CSS: '#a78bfa', Python: '#4b8bbe', Go: '#00add8', Nix: '#7e7eff', Rust: '#dea584', C: '#8a8a8a', 'C++': '#f34b7d', Java: '#e76f00', Ruby: '#e0115f' }
const langColor = (t, name) => LANG[name] || t.a2

function panel(t, w, h, title, ox = 0, iw = w) {
  const x = ox + 0.5
  return (
    `<rect x="${x}" y="0.5" width="${iw - 1}" height="${h - 1}" rx="12" fill="${t.panel}"/>` +
    `<rect x="${x}" y="0.5" width="${iw - 1}" height="${h - 1}" rx="12" fill="none" stroke="url(#g)" stroke-opacity=".42"/>` +
    `<line class="hair" x1="${ox + 1}" x2="${ox + iw - 1}" y1="36.5" y2="36.5"/>` +
    [t.a3, t.amber, t.a1].map((c, i) => `<circle cx="${ox + 20 + i * 16}" cy="18.5" r="4.5" fill="${c}" fill-opacity=".9"/>`).join('') +
    `<text class="m dim" x="${ox + 78}" y="22.5">${esc(title)}</text>`
  )
}

// typed text: the cover slides away to the right, one character per step
function typed(t, markup, n, { x, y, size = 14, delay = 0, per = 0.04, cls = 'm' }) {
  const id = `ty${UID++}`
  const w = Math.ceil(n * size * 0.62) + 8
  const hh = r(size * 1.5)
  const dur = r(n * per)
  const css = `@keyframes ${id}{from{transform:translateX(0)}to{transform:translateX(${w}px)}}.${id}{transform:translateX(${w}px);animation:${id} ${dur}s steps(${n},end) ${delay}s both}`
  const body =
    `<text class="${cls}" x="${x}" y="${y}" font-size="${size}">${markup}</text>` +
    `<clipPath id="${id}c"><rect x="${x - 1}" y="${r(y - size)}" width="${w}" height="${hh}"/></clipPath>` +
    `<g clip-path="url(#${id}c)"><rect class="${id}" x="${x - 1}" y="${r(y - size)}" width="${w}" height="${hh}" fill="${t.panel}"/></g>`
  return { body, css, end: delay + dur }
}

const FADE = '@keyframes fade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}.fade{animation:fade .6s ease-out both}'
const NUDGE = '@keyframes nudge{0%,70%,100%{transform:none}80%{transform:translate(3px,-3px)}}.nudge{animation:nudge 3.4s ease-in-out infinite}'

function hero(theme, d) {
  const t = THEMES[theme]
  const name = CONFIG.display
  const m = name.match(/^(.*?)(\d+)$/)
  const letters = m ? m[1] : name
  const n = name.length
  const CW = Math.min(74, Math.floor(480 / n))
  const SIZE = Math.round((CW / 0.6) * 0.98)
  const BY = 196
  const LH = Math.round(SIZE * 1.15)
  const T = texts(d)
  const H = 306
  const label = `${name}. ${T.tagline}`
  const dx0 = PAD + CW * letters.length

  let css = FADE + '.rise{animation:rise .9s cubic-bezier(.2,.7,.2,1) 1s both}@keyframes rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}'
  let body =
    `<defs><radialGradient id="bl1" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${t.a2}" stop-opacity=".34"/><stop offset="1" stop-color="${t.a2}" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="bl2" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${t.a1}" stop-opacity=".22"/><stop offset="1" stop-color="${t.a1}" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="gd" gradientUnits="userSpaceOnUse" x1="${dx0}" y1="0" x2="${PAD + CW * n}" y2="0"><stop offset="0" stop-color="${t.a1}"/><stop offset=".5" stop-color="${t.a2}"/><stop offset="1" stop-color="${t.a3}"/></linearGradient>` +
    `<clipPath id="pc"><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12"/></clipPath></defs>` +
    panel(t, W, H, `${USER}@github: ~`) +
    `<g clip-path="url(#pc)"><circle cx="760" cy="40" r="230" fill="url(#bl1)"/><circle cx="560" cy="330" r="190" fill="url(#bl2)"/></g>`

  const a = typed(t, `<tspan class="a1">$</tspan> whoami`, 8, { x: PAD, y: 82, delay: 0.25 })
  const b = typed(t, `<tspan class="a2">&gt;</tspan> ${esc(T.tagline)}`, T.tagline.length + 2, { x: PAD, y: 246, delay: 1.8, per: 0.035, cls: 'm mid', size: 14 })
  const tEnd = b.end + 0.2
  const c = typed(t, `<tspan class="a1">$</tspan>`, 1, { x: PAD, y: 280, delay: tEnd, per: 0.1 })
  css += a.css + b.css + c.css

  let name_ = ''
  ;[...name].forEach((ch, i) => {
    const cx = r(PAD + CW * (i + 0.5))
    if (i < letters.length) {
      name_ += `<text class="b" x="${cx}" y="${BY}" text-anchor="middle" font-size="${SIZE}">${esc(ch)}</text>`
      return
    }
    const tt = +ch
    const col = i - letters.length
    const id = `c${col}`
    let strip = ''
    for (let k = 0; k <= 10; k++) strip += `<text class="b" style="fill:url(#gd)" x="${cx}" y="${BY + k * LH}" text-anchor="middle" font-size="${SIZE}">${k % 10}</text>`
    name_ +=
      `<clipPath id="${id}"><rect x="${r(cx - CW / 2)}" y="${r(BY - SIZE * 0.8)}" width="${CW}" height="${r(SIZE * 0.95)}"/></clipPath>` +
      `<g clip-path="url(#${id})"><g class="roll roll${col}" style="transform:translateY(${-tt * LH}px)">${strip}</g></g>`
    css +=
      `@keyframes roll${col}{0%,52%{transform:translateY(${-tt * LH}px);animation-timing-function:cubic-bezier(.55,0,.25,1)}64%{transform:translateY(${-10 * LH}px)}64.01%{transform:translateY(0px);animation-timing-function:cubic-bezier(.3,0,.2,1)}78%,100%{transform:translateY(${-tt * LH}px)}}` +
      `.roll${col}{animation:roll${col} 11s linear infinite;animation-delay:${r(-col * 0.45)}s}`
  })
  body += a.body + b.body + c.body
  body += `<g class="rise">${name_}</g>`
  body += `<rect class="cur" x="${PAD + 18}" y="268" width="8" height="15" fill="${t.a1}"/>`
  css += `.cur{animation:blink 1.1s steps(1) infinite;animation-delay:${r(tEnd + 0.4)}s;opacity:0}@keyframes blink{0%,49%{opacity:1}50%,100%{opacity:0}}`
  css += `.pulse{fill:${t.a1};animation:pulse 2.2s ease-in-out infinite}@keyframes pulse{0%,100%{opacity:1}50%{opacity:.25}}`

  // neofetch-style panel
  body += `<line class="hair" x1="604.5" x2="604.5" y1="62" y2="${H - 28}"/>`
  let rows = []
  if (d.user) {
    rows = [
      ['followers', short(d.user.followers)],
      ['repos', short(d.user.repos)],
      ['stars', short(d.totals.stars)],
      ...(d.user.since ? [['joined', d.user.since]] : []),
      ...(d.lastPush ? [['last push', ago(d.lastPush, d.asOf)]] : []),
    ]
  }
  body += `<g class="fade" style="animation-delay:1.4s"><circle class="pulse" cx="636" cy="86" r="4"/><text class="m a1" x="650" y="90" font-size="13">online</text></g>`
  rows.forEach(([k, v], i) => {
    const y = 126 + i * 30
    body += `<g class="fade" style="animation-delay:${r(1.6 + i * 0.14)}s"><text class="m a2" x="632" y="${y}" font-size="13">${esc(k)}</text><text class="m" x="${W - PAD}" y="${y}" text-anchor="end" font-size="13">${esc(v)}</text></g>`
  })
  return { h: H, css, body, label }
}

function about(theme, d) {
  const t = THEMES[theme]
  const T = texts(d)
  const lines = T.about ? wrap(T.about, 14, W - PAD * 2, 6) : []
  let body = panel(t, W, 10, '')
  let y = 36 + 34
  let inner = ''
  inner += `<text class="m" x="${PAD}" y="${y}" font-size="13"><tspan class="a1">$</tspan> cat about.md</text>`
  y += 30
  lines.forEach((l) => {
    inner += `<text class="m mid" x="${PAD}" y="${y}" font-size="14">${esc(l)}</text>`
    y += 22
  })
  if (T.location) {
    inner += `<text class="m dim" x="${PAD}" y="${y + 6}" font-size="12">// based in ${esc(T.location)}</text>`
    y += 24
  }
  const h = y + 14
  body = panel(t, W, h, '~/about.md') + inner
  return { h, css: '', body, label: T.about || `based in ${T.location}` }
}

function languages(theme, d) {
  const t = THEMES[theme]
  const entries = Object.entries(d.languages).sort((a, b) => b[1] - a[1])
  const total = entries.reduce((n, [, c]) => n + c, 0)
  if (!total) {
    const h = 96
    return { h, css: '', body: panel(t, W, h, '~/languages') + `<text class="m dim" x="${PAD}" y="74" font-size="13">Languages appear here after the first refresh.</text>`, label: 'Languages appear after the first refresh.' }
  }
  const top = entries.slice(0, 6)
  const max = top[0][1]
  const h = 36 + 28 + top.length * 32 + 12
  let body = panel(t, W, h, `~/languages  ·  ${total} original ${total === 1 ? 'repo' : 'repos'}`)
  let css = '@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}.bar{transform-box:fill-box;transform-origin:left center;animation:grow .9s cubic-bezier(.2,.7,.2,1) both}'
  top.forEach(([lang, c], i) => {
    const y = 36 + 38 + i * 32
    const bw = r((c / max) * 540)
    const col = langColor(t, lang)
    body +=
      `<circle cx="${PAD + 4}" cy="${y - 4}" r="4" fill="${col}"/>` +
      `<text class="m" x="${PAD + 18}" y="${y}" font-size="13">${esc(lang)}</text>` +
      `<rect x="190" y="${y - 12}" width="540" height="10" rx="5" fill="${t.fg}" fill-opacity=".07"/>` +
      `<rect class="bar" style="animation-delay:${r(0.15 + i * 0.12)}s" x="190" y="${y - 12}" width="${bw}" height="10" rx="5" fill="${col}"/>` +
      `<text class="m dim" x="${W - PAD}" y="${y}" font-size="13" text-anchor="end">${Math.round((c / total) * 100)}%</text>`
  })
  return { h, css, body, label: 'Languages: ' + top.map(([l, c]) => `${l} ${Math.round((c / total) * 100)}%`).join(', ') }
}

const head = (title, right) => (theme) => {
  const t = THEMES[theme]
  return {
    h: 44,
    css: '',
    body:
      `<text class="m" x="${PAD}" y="30" font-size="14"><tspan class="a1">$</tspan> ${esc(title)}</text>` +
      (right ? `<text class="m dim" x="${W - PAD}" y="30" font-size="12" text-anchor="end">${esc(right)}</text>` : ''),
    label: title,
  }
}

const CARD_W = 436
const CARD_H = 186
function projectCard(theme, p, i) {
  const t = THEMES[theme]
  const w = 440
  const ox = i % 2 === 0 ? 0 : 4
  const id = `pk${UID++}`
  const name = p.name.length > 28 ? p.name.slice(0, 27) + '…' : p.name
  const desc = p.description ? wrap(p.description, 12, CARD_W - 56, 3) : []
  const col = langColor(t, p.language)
  let body =
    `<clipPath id="${id}"><rect x="${ox + 0.5}" y="0.5" width="${CARD_W - 1}" height="${CARD_H - 9}" rx="12"/></clipPath>` +
    `<rect x="${ox + 0.5}" y="0.5" width="${CARD_W - 1}" height="${CARD_H - 9}" rx="12" fill="${t.panel}"/>` +
    `<g clip-path="url(#${id})"><rect x="${ox}" y="0" width="${CARD_W}" height="3" fill="url(#g)"/><rect class="shim ${id}s" x="${ox - 140}" y="-10" width="70" height="${CARD_H + 20}" fill="url(#sh)" transform="skewX(-18)"/></g>` +
    `<rect x="${ox + 0.5}" y="0.5" width="${CARD_W - 1}" height="${CARD_H - 9}" rx="12" fill="none" stroke="url(#g)" stroke-opacity=".38"/>`
  const X = ox + 24
  body += `<path d="M${X},31v-12h5l2,2h7v10z" fill="none" stroke="${t.a1}" stroke-width="1.6" stroke-linejoin="round"/>`
  body += `<text class="b" x="${X + 28}" y="31" font-size="17">${esc(name)}</text>`
  body += `<g class="nudge" style="animation-delay:${r(-i * 0.7)}s">${arrow(ox + CARD_W - 40, 18)}</g>`
  if (desc.length) desc.forEach((l, k) => (body += `<text class="m mid" x="${X}" y="${66 + k * 18}" font-size="12">${esc(l)}</text>`))
  else body += `<text class="m dim" x="${X}" y="66" font-size="12">// no description yet</text>`
  const fy = CARD_H - 38
  body += `<line class="hair" x1="${X}" x2="${ox + CARD_W - 24}" y1="${fy - 18}" y2="${fy - 18}"/>`
  if (p.language) body += `<circle cx="${X + 4}" cy="${fy - 4}" r="4.5" fill="${col}"/><text class="m" x="${X + 16}" y="${fy}" font-size="12">${esc(p.language)}</text>`
  else body += `<text class="m dim" x="${X}" y="${fy}" font-size="12">no language yet</text>`
  if (p.stars) body += `<text class="m a3" x="${ox + CARD_W - 24}" y="${fy}" font-size="12" text-anchor="end">★ ${short(p.stars)}</text>`
  const css =
    NUDGE +
    `@keyframes shim{0%{transform:skewX(-18deg) translateX(0)}14%,100%{transform:skewX(-18deg) translateX(${CARD_W + 260}px)}}` +
    `.${id}s{animation:shim 8s ease-in-out infinite;animation-delay:${r(1 + i * 1.7)}s}`
  body =
    `<defs><linearGradient id="sh" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${t.fg}" stop-opacity="0"/><stop offset=".5" stop-color="${t.fg}" stop-opacity="${theme === 'dark' ? 0.09 : 0.06}"/><stop offset="1" stop-color="${t.fg}" stop-opacity="0"/></linearGradient></defs>` + body
  return { h: CARD_H, w, css, body, label: `${p.name}${p.description ? ': ' + p.description : ''}` }
}

function workEmpty() {
  return (theme) => {
    const t = THEMES[theme]
    return { h: 96, css: '', body: panel(t, W, 96, '~/projects') + `<text class="m dim" x="${PAD}" y="74" font-size="13">Your repositories show up here after the first refresh.</text>`, label: 'Repositories appear after the first refresh.' }
  }
}

function activity(theme, d) {
  const t = THEMES[theme]
  const WEEKS = 13
  const P = 26
  const C = 21
  const gx = PAD
  const gy = 36 + 30
  const asOf = new Date(d.asOf + 'T00:00:00Z')
  const start = new Date(asOf)
  start.setUTCDate(start.getUTCDate() - ((WEEKS - 1) * 7 + asOf.getUTCDay()))
  const ly = gy + 7 * P + 8
  const h = ly + 40
  let body = panel(t, W, h, '~/activity  ·  last 13 weeks')
  let total = 0
  let overlays = ''
  const lvl = (n) => (n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4)
  const fillFor = (l) => (l === 0 ? `fill="${t.fg}" fill-opacity=".07"` : `fill="${t.a1}" fill-opacity="${[0, 0.38, 0.6, 0.82, 1][l]}"`)

  for (let c = 0; c < WEEKS; c++) {
    for (let rw = 0; rw < 7; rw++) {
      const dt = new Date(start)
      dt.setUTCDate(start.getUTCDate() + c * 7 + rw)
      if (dt > asOf) continue
      const n = d.activity[day(dt)] || 0
      total += n
      const x = gx + c * P
      const y = gy + rw * P
      body += `<rect ${fillFor(lvl(n))} x="${x}" y="${y}" width="${C}" height="${C}" rx="4"/>`
      overlays += `<rect class="wv" style="animation-delay:${r(c * 0.16 + rw * 0.05)}s" x="${x}" y="${y}" width="${C}" height="${C}" rx="4"/>`
    }
  }
  body += overlays
  body += `<text class="m dim" x="${gx}" y="${ly + 12}" font-size="11">less</text>`
  const lx0 = gx + 34
  ;[0, 1, 2, 3, 4].forEach((l, i) => (body += `<rect ${fillFor(l)} x="${lx0 + i * 17}" y="${ly + 2}" width="12" height="12" rx="3"/>`))
  body += `<text class="m dim" x="${lx0 + 92}" y="${ly + 12}" font-size="11">more</text>`

  if (d.totals && d.user) {
    const stats = [
      ['stars', d.totals.stars],
      ['forks', d.totals.forks],
      ['followers', d.user.followers],
      ['day streak', streak(d.activity, d.asOf)],
    ]
    stats.forEach(([k, v], i) => {
      const x = 520 + (i % 2) * 180
      const y = gy + 58 + Math.floor(i / 2) * 100
      body += `<text class="b" style="fill:url(#g)" x="${x}" y="${y}" font-size="54">${esc(short(v))}</text><text class="m dim" x="${x}" y="${y + 24}" font-size="12">${esc(k)}</text>`
    })
  } else {
    body += `<text class="m dim" x="520" y="${gy + 40}" font-size="13">Numbers appear after the first refresh.</text>`
  }
  const css = `@keyframes wave{0%{opacity:0}4%{opacity:.6}12%,100%{opacity:0}}.wv{fill:${t.a2};opacity:0;animation:wave 9s linear infinite}`
  const bits = d.totals && d.user ? `${d.totals.stars} stars, ${d.totals.forks} forks, ${d.user.followers} followers.` : ''
  return { h, css, body, label: `${total} public events in the last 13 weeks. ${bits}`.trim() }
}

function recentCard(theme, d) {
  const t = THEMES[theme]
  const items = d.recent
  const fade = [1, 0.85, 0.7, 0.58, 0.48]
  const h = 36 + 30 + (items.length + 1) * 28 + 6
  let body = panel(t, W, h, 'tail -f ~/activity.log')
  items.forEach((it, i) => {
    const y = 36 + 38 + i * 28
    const text = it.text.length > 74 ? it.text.slice(0, 73) + '…' : it.text
    body +=
      `<g class="fade" style="animation-delay:${r(0.1 + i * 0.12)}s">` +
      `<text class="m a2" x="${PAD}" y="${y}" font-size="13">[${esc(ago(it.date, d.asOf))}]</text>` +
      `<text class="m" x="190" y="${y}" font-size="13" fill-opacity="${fade[i]}">${esc(text)}</text></g>`
  })
  const y = 36 + 38 + items.length * 28
  body += `<text class="m a1" x="${PAD}" y="${y}" font-size="13">$</text><rect class="cur" x="${PAD + 18}" y="${y - 12}" width="8" height="15" fill="${t.a1}"/>`
  const css = FADE + '@keyframes blink{0%,49%{opacity:1}50%,100%{opacity:0}}.cur{animation:blink 1.1s steps(1) infinite}'
  return { h, css, body, label: 'Latest public activity: ' + items.map((it) => `${ago(it.date, d.asOf)} ${it.text}`).join('; ') }
}

function linkRow(l) {
  return (theme) => {
    const t = THEMES[theme]
    const text = l.href.replace(/^https?:\/\//, '').replace(/^mailto:/, '')
    const tt = text.length > 52 ? text.slice(0, 51) + '…' : text
    const body =
      `<rect x="0.5" y="0.5" width="${W - 1}" height="55" rx="12" fill="${t.panel}"/><rect x="0.5" y="0.5" width="${W - 1}" height="55" rx="12" fill="none" stroke="url(#g)" stroke-opacity=".42"/>` +
      `<text class="m a1" x="${PAD}" y="34" font-size="16">→</text>` +
      `<text class="b" x="${PAD + 28}" y="34" font-size="17">${esc(l.label)}</text>` +
      `<text class="m dim" x="${W - PAD - 30}" y="33" font-size="12" text-anchor="end">${esc(tt)}</text>` +
      `<g class="nudge">${arrow(W - PAD - 16, 20)}</g>`
    return { h: 56, css: NUDGE, body, label: l.label }
  }
}

function colophon(theme, d) {
  const left = 'built by profile/build.mjs, refreshed daily'
  const right = d.lastPush ? `last push ${d.lastPush}` : ''
  const body =
    `<text class="m dim" x="${PAD}" y="26">${esc(left)}</text>` + (right ? `<text class="m dim" x="${W - PAD}" y="26" text-anchor="end">${esc(right)}</text>` : '')
  return { h: 40, css: '', body, label: left }
}

// ─── assemble ───────────────────────────────────────────────────────────────
async function main() {
  mkdirSync(PDIR, { recursive: true })
  const d = await loadData()

  const sections = [
    { name: 'hero', href: `https://github.com/${USER}`, build: (t) => hero(t, d) },
    { name: 'languages', href: `https://github.com/${USER}?tab=repositories`, build: (t) => languages(t, d) },
    { name: 'work', href: `https://github.com/${USER}?tab=repositories`, build: head('ls -t ~/projects', d.pinned ? 'your pinned repos first' : 'starred first, then most recent') },
  ]
  const T0 = texts(d)
  if (T0.about || T0.location) sections.splice(1, 0, { name: 'about', href: `https://github.com/${USER}`, build: (t) => about(t, d) })
  if (d.work.length) {
    d.work.forEach((p, i) => sections.push({ name: `work-${i + 1}`, href: p.url, build: (t) => projectCard(t, p, i), grid: true }))
  } else {
    sections.push({ name: 'work-1', href: `https://github.com/${USER}?tab=repositories`, build: workEmpty(), compact: true })
  }
  if (d.recent && d.recent.length) sections.push({ name: 'recent', href: `https://github.com/${USER}?tab=overview`, build: (t) => recentCard(t, d) })
  sections.push({ name: 'activity', href: `https://github.com/${USER}`, build: (t) => activity(t, d) })
  if (CONFIG.links.length) {
    CONFIG.links.forEach((l, i) => sections.push({ name: `link-${i + 1}`, href: l.href, build: linkRow(l), compact: true }))
  }
  sections.push({ name: 'colophon', href: `https://github.com/${USER}/${USER}`, build: (t) => colophon(t, d) })

  const files = {}
  const alts = {}
  for (const sec of sections) {
    for (const theme of ['dark', 'light']) {
      const { h, css, body, label, w } = sec.build(theme)
      const text = svg(theme, h, css, body, label, w)
      const hash = createHash('sha1').update(text).digest('hex').slice(0, 12)
      const file = `${sec.name}-${theme}-${hash}.svg`
      writeFileSync(join(PDIR, file), text)
      files[`${sec.name}-${theme}`] = file
      alts[sec.name] = label
    }
  }

  const keep = new Set(Object.values(files))
  for (const f of readdirSync(PDIR)) {
    if (/^[a-z0-9-]+-(dark|light)-[0-9a-f]{12}\.svg$/.test(f) && !keep.has(f)) unlinkSync(join(PDIR, f))
  }

  const pic = (sec) =>
    `<a href="${esc(sec.href)}"><picture>` +
    `<source media="(prefers-color-scheme: dark)" srcset="${RAW}${files[`${sec.name}-dark`]}">` +
    `<img src="${RAW}${files[`${sec.name}-light`]}" width="${sec.grid ? '49.4%' : '100%'}" alt="${esc(alts[sec.name])}">` +
    `</picture></a>`

  // compact rows sit directly under each other; other cards get a blank line between them
  let out = '<!-- Generated by profile/build.mjs. Edit CONFIG there, then rebuild. -->\n'
  sections.forEach((sec, i) => {
    const prev = sections[i - 1]
    // grid cards share one paragraph (inline images wrap two per row); compact rows stack tightly
    if (sec.grid && prev && prev.grid) out += '\n'
    else out += prev && sec.compact && (prev.compact || prev.name === 'links') ? '\n' : '\n\n'
    out += pic(sec)
  })
  writeFileSync(join(ROOT, 'README.md'), out.replace(/^\n+/, '\n') + '\n')
  console.log(`wrote ${Object.keys(files).length} cards and README.md`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
