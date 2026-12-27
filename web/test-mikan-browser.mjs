// Optional live browser acceptance over a restricted SSH stdio relay to a privately unpacked Next FPK.
// Run only with authorization for the SSH target. Use --login-only to skip public site requests.
// The default full search also requires authorization to retrieve public site metadata.
import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect } from '@playwright/test'

const [target, input, mode] = process.argv.slice(2)
assert(mode === undefined || mode === '--login-only')
assert(/^[a-z0-9_][a-z0-9._-]*@[a-z0-9._-]+$/i.test(target || '') && input)
const packagePath = resolve(input)
const hash = createHash('sha256').update(await readFile(packagePath)).digest('hex')
const sshOptions = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-o', 'StrictHostKeyChecking=yes']
const exec = promisify(execFile)
const remoteExec = (cmd, timeout = 20000) => exec('ssh', [...sshOptions, target, cmd], { timeout })
const root = (await remoteExec('mktemp -d /tmp/anirss-browser.XXXXXXXX')).stdout.trim()
assert(/^\/tmp\/anirss-browser\.[a-zA-Z0-9]{8}$/.test(root))
const socket = root + '/data/app.sock'
const username = 'test-browser-' + randomUUID().slice(0, 8)
const password = randomUUID() + '-Aa1!'
let child, closed, browser, proxy, relayError
const pendingResponses = new Map()
let nextRequestId = 0

const hopHeaders = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade'])
const filterHeaders = headers => Object.fromEntries(Object.entries(headers).filter(([key]) => !hopHeaders.has(key.toLowerCase())))

function failRelay(error) {
  relayError ??= error
  for (const wait of pendingResponses.values()) { clearTimeout(wait.timer); wait.no(relayError) }
  pendingResponses.clear()
}

async function forward(req, res) {
  assert(['GET', 'HEAD', 'POST'].includes(req.method))
  assert(req.url.startsWith('/app/anirss-next/'))
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    assert(size <= 1024 * 1024)
    chunks.push(chunk)
  }
  const body = Buffer.concat(chunks)
  const id = ++nextRequestId
  const headers = filterHeaders(req.headers)
  if (body.length || headers['content-length'] !== undefined) headers['content-length'] = String(body.length)
  if (relayError) throw relayError
  const result = await new Promise((yes, no) => {
    const timer = setTimeout(() => { pendingResponses.delete(id); no(Error('isolated relay timeout')) }, 125000)
    pendingResponses.set(id, { yes, no, timer })
    child.stdin.write(JSON.stringify({ id, method: req.method, path: req.url, headers, body: body.toString('base64') }) + '\n', error => {
      if (error) { clearTimeout(timer); pendingResponses.delete(id); no(error) }
    })
  })
  const bytes = Buffer.from(result.body, 'base64')
  const responseHeaders = filterHeaders(result.headers)
  if (req.method !== 'HEAD' && result.status !== 304) responseHeaders['content-length'] = String(bytes.length)
  res.writeHead(result.status, responseHeaders)
  res.end(bytes)
}

async function search(page, url) {
  await page.getByRole('navigation').getByRole('link', { name: '追番' }).click()
  await page.getByRole('button', { name: '搜索番剧', exact: true }).first().click()
  await page.getByLabel('搜索站点').selectOption('b_mikan')
  await page.getByLabel('番剧名', { exact: true }).fill('久留美')

  const isPhase = phase => response => {
    const p = new URL(response.url())
    return p.pathname.endsWith('/api/search') && p.searchParams.get('q') === '久留美' && p.searchParams.get('phase') === phase
  }
  const corePromise = page.waitForResponse(isPhase('core'), { timeout: 60000 })
  const fullPromise = page.waitForResponse(isPhase('full'), { timeout: 90000 })
  const busyPromise = page.locator('.search-pending').waitFor({ state: 'visible', timeout: 70000 })
  // No further click or API search call: the UI must request and render full itself.
  const [coreResponse, fullResponse] = await Promise.all([
    corePromise, fullPromise, busyPromise, page.getByRole('button', { name: '搜索', exact: true }).click(),
  ])
  assert.equal(coreResponse.status(), 200)
  const core = await coreResponse.json()
  assert(core.pending)
  assert.equal(fullResponse.status(), 200)
  const full = await fullResponse.json()
  assert(full.enriched && !full.pending && !full.partial)
  const show = full.results.find(item => String(item.bangumiId) === '4059')
  assert(show && show.subgroups.length > 0)
  const card = page.locator('.search-hit').filter({ has: page.getByRole('heading', { name: show.title, exact: true }) })
  await expect(card.locator('.subgroup-chip')).toHaveCount(show.subgroups.length)
  await expect(card.locator('.subgroup-chip strong')).toHaveText(show.subgroups.map(group => group.name))
  const group = show.subgroups.find(item => String(item.id) === '202')
  assert.equal(group?.name, '生肉/不明字幕')
  await expect(card.getByRole('button', { name: /生肉\/不明字幕/ })).toBeVisible()
  await expect(page.locator('.search-pending')).toHaveCount(0)
  const enrichedGroup = show.subgroups.find(item => item.name === '爱恋字幕社')
  assert(enrichedGroup?.episodeCount > 0)
  await expect(card.getByRole('button', { name: /爱恋字幕社/ })).toContainText(`全 ${enrichedGroup.episodeCount} 集`)
  const noTasks = await (await page.request.get(url + 'api/subs')).json()
  assert.deepEqual(noTasks.subs, [])
  console.log(JSON.stringify({ liveBrowser: 'passed', groups: show.subgroups.length, corePending: core.pending, autoFull: true, visibleComplete: true, tasks: 0 }))
}

try {
  await exec('scp', [...sshOptions, packagePath, `${target}:${root}/package.fpk`], { timeout: 30000 })
  const relayPath = fileURLToPath(new URL('../dev/test-browser-socket-relay.js', import.meta.url))
  await exec('scp', [...sshOptions, relayPath, `${target}:${root}/relay.js`], { timeout: 30000 })
  const command = `set -eu; cd '${root}'; echo '${hash}  package.fpk' | sha256sum -c - >&2;
mkdir -m700 app data; tar -xOzf package.fpk app.tgz | tar -xz -C app;
printf '%s' '{"qb":{"baseUrl":"","username":"","password":""},"subs":[],"extras":[]}' > data/config.json;
pid='';
cleanup(){ trap - EXIT HUP INT TERM; if [ -n "$pid" ]; then kill -TERM "$pid" 2>/dev/null || true; wait "$pid" || true; fi; cd /tmp; rm -rf -- '${root}'; }
trap cleanup EXIT HUP INT TERM;
exec 3<&0
env -i PATH=/usr/bin:/bin ANIRSS_DATA='${root}/data' ANIRSS_SOCKET='${socket}' ANIRSS_PORT=0 ANIRSS_HOST=127.0.0.1 ANIRSS_AUTH_USER='${username}' TRIM_APPNAME=anirss-next /bin/sh -c '
  IFS= read -r ANIRSS_AUTH_PASS || exit 1
  export ANIRSS_AUTH_PASS
  exec /var/apps/nodejs_v24/target/bin/node "${root}/app/server/index.js" </dev/null
' <&3 3<&- > service.log 2>&1 &
pid=$!; exec 3<&-; echo "$pid" > data/pid;
for i in $(seq 1 200); do grep -Fxq '[anirss] listening on ${socket}' service.log && break; kill -0 "$pid"; sleep 0.1; done; grep -Fxq '[anirss] listening on ${socket}' service.log;
/var/apps/nodejs_v24/target/bin/node '${root}/relay.js' '${socket}'`
  child = spawn('ssh', [...sshOptions, target, command], { stdio: ['pipe', 'pipe', 'pipe'] })
  closed = new Promise(done => child.once('close', () => {
    failRelay(Error('isolated SSH relay closed'))
    done()
  }))
  child.on('error', failRelay)
  child.stdin.on('error', failRelay)
  // The bootstrap shell consumes exactly one line before handing stdin to the relay.
  child.stdin.write(password + '\n')
  let announced = false, diagnostics = ''
  const reader = readline.createInterface({ input: child.stdout })
  reader.on('line', line => {
    let result
    try { result = JSON.parse(line) } catch { return failRelay(Error('invalid isolated relay JSON')) }
    if (!result || typeof result !== 'object') return failRelay(Error('invalid isolated relay response'))
    if (result.ready === true && !announced) { announced = true; return }
    if (!Number.isSafeInteger(result.id)) return failRelay(Error('invalid isolated relay id'))
    const wait = pendingResponses.get(result.id)
    if (!wait) return
    pendingResponses.delete(result.id)
    clearTimeout(wait.timer)
    if (result.error) wait.no(Error(result.error))
    else wait.yes(result)
  })
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-2000) })
  for (let i = 0; i < 200 && !announced; i++) {
    if (relayError) throw relayError
    assert(child.exitCode === null && child.signalCode === null, 'isolated SSH/service exited: ' + diagnostics)
    await delay(100)
  }
  if (relayError) throw relayError
  assert(announced && child.exitCode === null && child.signalCode === null)
  proxy = createServer((req, res) => forward(req, res).catch(error => {
    if (!res.headersSent) res.writeHead(502)
    res.end(error.message)
  }))
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  const origin = `http://127.0.0.1:${proxy.address().port}`
  const url = origin + '/app/anirss-next/'
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ colorScheme: 'light' })
  page.setDefaultTimeout(10000)
  // The random initialized username is a positive identity check: never submit credentials
  // to any other instance, even if the loopback forward or remote startup races.
  const health = await (await page.request.get(url + 'api/health')).json()
  assert(health.ok && health.app === 'anirss-next' && health.socket && health.port === null)
  const status = await (await page.request.get(url + 'api/auth/status')).json()
  assert(status.initialized && !status.authenticated && status.username === username)
  await page.goto(url)
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
  const later = page.getByRole('button', { name: '稍后设置', exact: true })
  if (await later.isVisible()) await later.click()
  const state = await (await page.request.get(url + 'api/state')).json()
  assert.equal(state.app.dataDir, root + '/data')
  assert.deepEqual(state.subs, [])
  assert.deepEqual(state.extras, [])
  if (mode === '--login-only') console.log(JSON.stringify({ isolatedLogin: 'passed', tasks: 0 }))
  else await search(page, url)
  if (relayError) throw relayError
} finally {
  try {
    if (browser) await browser.close()
  } finally {
    try {
      if (proxy?.listening) {
        proxy.closeAllConnections()
        await new Promise(yes => proxy.close(yes))
      }
      failRelay(Error('relay closed'))
      if (child && child.exitCode === null && child.signalCode === null) {
        child.stdin.end()
        await Promise.race([closed, delay(3000)])
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
        await closed
      }
    } finally {
      // Check the exact unique test PID/command before signalling. No wildcard process cleanup.
      const cleanup = `set -eu; if [ -d '${root}' ]; then
if [ -f '${root}/data/pid' ]; then pid=$(cat '${root}/data/pid'); case "$pid" in ""|*[!0-9]*) exit 2;; esac;
if [ -r "/proc/$pid/cmdline" ] && tr '\\000' ' ' < "/proc/$pid/cmdline" | grep -Fq '${root}/app/server/index.js'; then
kill -TERM "$pid"; for i in $(seq 1 60); do [ -r "/proc/$pid/cmdline" ] && tr '\\000' ' ' < "/proc/$pid/cmdline" | grep -Fq '${root}/app/server/index.js' || break; sleep 0.1; done;
if [ -r "/proc/$pid/cmdline" ] && tr '\\000' ' ' < "/proc/$pid/cmdline" | grep -Fq '${root}/app/server/index.js'; then kill -KILL "$pid"; fi; fi; fi;
cd /tmp; rm -rf -- '${root}'; fi; test ! -e '${root}' && echo 'remote isolated browser directory removed'`
      const result = await remoteExec(cleanup)
      console.log(result.stdout.trim())
    }
  }
}
