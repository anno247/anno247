// Local preview of your profile README. Nothing is pushed.
//
//   node profile/preview.mjs           build once, write profile/.preview/index.html
//   node profile/preview.mjs --serve   build, serve on http://localhost:4173 and
//                                      rebuild + reload the browser when build.mjs changes
//
// It uses the cached profile/data.json, so it works offline and never touches
// the real README.md or the cards in profile/.

import { readFileSync, writeFileSync, mkdirSync, rmSync, watch, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { dirname, join, extname } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, '.preview')
const serve = process.argv.includes('--serve')

function build() {
  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(OUT, { recursive: true })
  execFileSync('node', [join(HERE, 'build.mjs')], {
    stdio: 'inherit',
    env: { ...process.env, ROOT_DIR: OUT, DATA_FILE: join(HERE, 'data.json'), RAW_BASE: './profile/' },
  })
  // swap <picture> for two images so the page can switch theme by hand
  const readme = readFileSync(join(OUT, 'README.md'), 'utf8')
  const body = readme.replace(
    /<picture><source media="\(prefers-color-scheme: dark\)" srcset="([^"]+)"><img src="([^"]+)" width="([^"]+)" alt="([^"]*)"><\/picture>/g,
    (_, dark, light, w, alt) => `<img class="l" src="${light}" width="${w}" alt="${alt}"><img class="d" src="${dark}" width="${w}" alt="${alt}">`,
  )
  const live = serve ? `<script>let v;setInterval(async()=>{try{const n=await (await fetch('/__v')).text();if(v&&n!==v)location.reload();v=n}catch{}},700)</script>` : ''
  writeFileSync(join(OUT, 'index.html'), page(body, live))
}

const page = (body, live) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Profile preview</title>
<style>
:root{--bg:#fff;--fg:#1f2328;--mut:#59636e;--bd:#d1d9e0;--sub:#f6f8fa}
:root[data-t=dark]{--bg:#0d1117;--fg:#f0f6fc;--mut:#9198a1;--bd:#3d444d;--sub:#151b23}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.5 -apple-system,Segoe UI,Helvetica,Arial,sans-serif}
.bar{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:10px 16px;border-bottom:1px solid var(--bd);background:var(--sub)}
.bar b{font-weight:600}.bar span{color:var(--mut)}
button{font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--bd);border-radius:6px;padding:4px 12px;cursor:pointer}
.wrap{max-width:896px;margin:24px auto;padding:0 16px}
.box{border:1px solid var(--bd);border-radius:6px;overflow:hidden}
.box h2{margin:0;padding:10px 16px;font-size:14px;font-weight:600;border-bottom:1px solid var(--bd);background:var(--sub)}
.md{padding:24px 32px 32px}.md img{vertical-align:middle;max-width:100%}.md a{display:inline}
.md p{margin:0 0 16px}
:root:not([data-t=dark]) .d,:root[data-t=dark] .l{display:none}
</style></head><body>
<div class="bar"><div><b>Profile preview</b> <span>local only, nothing is pushed</span></div><button id="t">Switch to dark</button></div>
<div class="wrap"><div class="box"><h2>anno247 / README.md</h2><div class="md">${body.replace(/\n{2,}/g, '\n</p><p>\n').replace(/^/, '<p>') + '</p>'}</div></div></div>
<script>
const r=document.documentElement,b=document.getElementById('t');
const set=m=>{r.dataset.t=m;b.textContent='Switch to '+(m==='dark'?'light':'dark');try{localStorage.t=m}catch{}};
set((()=>{try{return localStorage.t}catch{}})()||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'));
b.onclick=()=>set(r.dataset.t==='dark'?'light':'dark');
</script>${live}</body></html>
`

build()
console.log(`preview: ${join(OUT, 'index.html')}`)

if (serve) {
  let version = String(Date.now())
  const types = { '.html': 'text/html', '.svg': 'image/svg+xml' }
  createServer((req, res) => {
    const url = (req.url || '/').split('?')[0]
    if (url === '/__v') return res.end(version)
    const file = url === '/' ? 'index.html' : url.replace(/^\/+/, '')
    if (file.includes('..')) return res.writeHead(400).end()
    try {
      statSync(join(OUT, file))
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain', 'Cache-Control': 'no-store' })
      res.end(readFileSync(join(OUT, file)))
    } catch {
      res.writeHead(404).end('not found')
    }
  }).listen(4173, () => console.log('open http://localhost:4173  (edit build.mjs or data.json, the page reloads)'))
  let timer
  const rebuild = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      try { build(); version = String(Date.now()) } catch (e) { console.error(e.message) }
    }, 150)
  }
  watch(join(HERE, 'build.mjs'), rebuild)
  watch(join(HERE, 'data.json'), rebuild)
}
