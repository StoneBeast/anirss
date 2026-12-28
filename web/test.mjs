import { testServer, waitForServer } from './test-server.mjs'
import { createServer } from 'node:http'
import { createServer as createTcpServer } from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium, expect } from '@playwright/test'

const packaged = process.env.NEXT_PACKAGED_SERVER || resolve('../dist/source-runtime/app/server/index.js')
const stable = !process.env.NEXT_PACKAGED_SERVER || process.env.PACKAGE_ID === 'anirss'
const identity = stable ? 'anirss' : 'anirss-next'
const packageVersion = stable
  ? process.env.NEXT_PACKAGED_SERVER ? process.env.PACKAGE_VERSION : JSON.parse(await readFile('../package.json', 'utf8')).version
  : '2.0.0'
const coverFixture = await readFile('src/shared/favicon.png')
const startedAt = Date.now()
const resultsDir = process.env.ANIRSS_UI_RESULTS
const dir = await mkdtemp(join(tmpdir(), 'next-test-'))
const password = 'Aa1!' + randomUUID()
const qbSecret = randomUUID()
let offline = false
const submitted = []
const extraDeleted = []
const extraTorrents = new Map()
const extraFiles = new Map()
let torrentPresent = false
let rejectAdd = false
const hash = '0123456789012345678901234567890123456789'
const qb = createServer(async (req, res) => {
  if (offline) return res.destroy()
  if (req.url === '/api/v2/torrents/add') {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const buf = Buffer.concat(chunks)
    if (rejectAdd) return res.writeHead(415).end()
    const ct = String(req.headers['content-type'] || '')
    if (!ct.includes('multipart/form-data')) {
      const urls = new URLSearchParams(buf.toString('utf8')).get('urls')
      if (urls && urls.includes(hash)) {
        torrentPresent = true
        submitted.push(urls)
      }
    }
    return res.end('Ok.')
  }
  if (req.url === '/api/v2/torrents/delete') {
    let body = ''
    for await (const chunk of req) body += chunk
    const params = new URLSearchParams(body)
    extraDeleted.push({ hashes: params.get('hashes'), deleteFiles: params.get('deleteFiles') })
    for (const h of (params.get('hashes') || '').split('|')) extraTorrents.delete(h)
    return res.end('Ok.')
  }
  if (req.url.startsWith('/api/v2/torrents/files')) {
    const u = new URL(req.url, 'http://localhost')
    const h = (u.searchParams.get('hash') || '').toLowerCase()
    return res.end(JSON.stringify(extraFiles.get(h) || []))
  }
  if (req.url === '/api/v2/torrents/info?hashes=' + hash && torrentPresent) return res.end(JSON.stringify([{hash}]))
  if (req.url.startsWith('/api/v2/torrents/info')) {
    const u = new URL(req.url, 'http://localhost')
    const hashes = (u.searchParams.get('hashes') || '').split('|').filter(Boolean)
    const list = hashes.length
      ? hashes.map(h => extraTorrents.get(h)).filter(Boolean)
      : Array.from(extraTorrents.values())
    return res.end(JSON.stringify(list))
  }
  if (req.url === '/api/v2/transfer/info') return res.end(JSON.stringify({ dl_info_speed: 2097152, up_info_speed: 524288 }))
  if (req.url === '/api/v2/auth/login') {
    let body = ''
    for await (const chunk of req) body += chunk
    const params = new URLSearchParams(body)
    return res.end(params.get('username') === 'demo' && params.get('password') === qbSecret ? 'Ok.' : 'Fails.')
  }
  if (req.url === '/api/v2/app/version') return res.end('v5.0')
  if (req.url === '/api/v2/app/webapiVersion') return res.end('2.11')
  if (req.url === '/api/v2/app/defaultSavePath') return res.end('/demo')
  res.writeHead(404).end()
})
qb.listen(0, '127.0.0.1')
await once(qb, 'listening')
// Loopback fixtures answer locally without forwarding any traffic.
const proxySecret = randomUUID()
const httpProxy = createServer((req, res) => {
  const auth = 'Basic ' + Buffer.from('proxy-user:' + proxySecret).toString('base64')
  if (req.headers['proxy-authorization'] !== auth) return res.writeHead(407).end()
  if (req.url.endsWith('/scope-preview')) {
    res.setHeader('Content-Type', 'application/rss+xml')
    return res.end('<rss version="2.0"><channel><title>Proxied</title><item><title>Demo</title></item></channel></rss>')
  }
  res.end('ok')
})
const socks = createTcpServer(socket => {
  socket.on('error', () => socket.destroy())
  socket.once('data', () => {
    socket.write(Buffer.from([5, 0]))
    socket.once('data', () => {
      socket.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 80]))
      socket.once('data', () => socket.end('HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok'))
    })
  })
})
for (const fixture of [httpProxy, socks]) {
  fixture.listen(0, '127.0.0.1')
  await once(fixture, 'listening')
}
let searchFeedCalls = 0
let searchPageCalls = 0
let failMeta = false
let holdPreviewFeed
const rss = createServer(async (_req, res) => {
  const url = new URL(_req.url, 'http://localhost')
  if (url.pathname === '/preview-many') {
    if (holdPreviewFeed) await holdPreviewFeed()
    const items = Array.from({ length:151 }, (_, i) =>
      `<item><title>Demo ${i}</title><link>https://example.invalid/${i}.torrent</link></item>`)
    res.setHeader('Content-Type', 'application/rss+xml')
    return res.end(`<rss version="2.0"><channel><title>Many</title>${items.join('')}</channel></rss>`)
  }
  if (url.pathname === '/preview-html') {
    res.setHeader('Content-Type', 'text/html')
    return res.end('<html><body>upstream detail</body></html>')
  }
  if (url.pathname === '/RSS/Search') {
    searchFeedCalls++
    if (url.searchParams.get('searchStr') === 'partial-test') return _req.socket.destroy()
    if (url.searchParams.get('searchStr') === 'error-test') {
      res.writeHead(503)
      return res.end('upstream detail')
    }
  }
  if (url.pathname === '/Home/Search') {
    searchPageCalls++
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.end('<div class="list"><a href="/Home/Bangumi/4059"><div class="an-text" title="星空纪行">星空纪行</div></a></div>')
  }
  if (url.pathname === '/Home/Bangumi/4059') {
    if (failMeta) return res.writeHead(503).end('mock upstream detail')
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.end(`<p class="bangumi-title">星空纪行</p>
      <div class="bangumi-poster" style="background-image:url(/cover-fixture.png)"></div>
      <div class="subgroup-text" id="203"><a href="/Home/PublishGroup/70">星空字幕组</a>
      <a href="/RSS/Bangumi?bangumiId=4059&subgroupid=203" class="mikan-rss">RSS</a></div>`)
  }
  if (url.pathname === '/cover-fixture.png') {
    res.setHeader('Content-Type', 'image/png')
    return res.end(coverFixture)
  }
  if (url.pathname.startsWith('/subtitles/')) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    return res.end('1\n00:00:01,000 --> 00:00:02,000\n中文字幕测试\n')
  }
  res.setHeader('Content-Type', 'application/rss+xml')
  if (url.pathname === '/overview-feed') {
    const id = Number(url.searchParams.get('id'))
    const magnet = 'magnet:?xt=urn:btih:' + String(id).padStart(40, '0')
    return res.end('<rss version="2.0"><channel><title>Overview</title><item><title>Overview ' + id +
      '</title><enclosure type="application/x-bittorrent" url="' + magnet + '"/></item></channel></rss>')
  }
  if (url.pathname === '/RSS/Search') return res.end('<rss version="2.0"><channel><title>Demo</title></channel></rss>')
  if (url.pathname === '/RSS/Bangumi') {
    return res.end(`<rss version="2.0"><channel><title>星空纪行</title>
      <item><title>[星空字幕组] 星空纪行 - 01 [1080p]</title><enclosure type="application/x-bittorrent" length="419430400" url="https://example.org/ep01.torrent"/></item>
      <item><title>[星空字幕组] 星空纪行 - 02 [1080p]</title><enclosure type="application/x-bittorrent" length="629145600" url="https://example.org/ep02.torrent"/></item>
      <item><title>[星空字幕组] 星空纪行 01-12 合集 [1080p]</title><enclosure type="application/x-bittorrent" length="5368709120" url="https://example.org/batch.torrent"/></item>
    </channel></rss>`)
  }
  res.end('<rss version="2.0"><channel><title>Demo</title><item><title>Demo 1080p</title><enclosure type="application/x-bittorrent" url="magnet:?xt=urn:btih:0123456789012345678901234567890123456789"/><link>https://example.org/a.torrent</link></item><item><title>Demo 720p</title><link>https://example.org/b.torrent</link></item></channel></rss>')
})
rss.listen(0, '127.0.0.1')
await once(rss, 'listening')
// These browser fixtures must never inherit a real adjacent legacy install.
await writeFile(join(dir, 'config.json'), '{}', { flag:'wx' })
const { port, origin, env } = await testServer()
const backend = spawn(process.execPath, ['--no-global-search-paths', '--import', './test-fastify.mjs', packaged], {
  env: { ...env, ANIRSS_DATA:dir,
    ANIRSS_DEV_ALLOW_CUSTOM_BASES:'1', ANIRSS_AUTH_USER:'admin', ANIRSS_AUTH_PASS:'' },
  stdio: ['ignore','pipe','inherit','ipc']
})
const handled = []
backend.on('message', message => handled.push(message))
let browser, page
const pageErrors = []
let passed = false
try {
  await waitForServer(backend, origin)
  browser = await chromium.launch({channel:'chrome'})
  page = await browser.newPage({colorScheme:'light'})
  page.on('pageerror', error => pageErrors.push(error.message))
  page.setDefaultTimeout(5000)
  const root = origin + '/'
  const baseUrl = root + 'app/' + identity + '/'
  async function checkFileAlignment(selector) {
    const field = page.locator(selector)
    await expect(field).toBeVisible()
    const gaps = await field.evaluate(input => {
      const top = parseFloat(getComputedStyle(input).paddingTop)
      const height = parseFloat(getComputedStyle(input, '::file-selector-button').height)
      return [top, input.clientHeight - height - top]
    })
    expect(gaps[0]).toBeGreaterThan(0)
    expect(gaps[1]).toBeCloseTo(gaps[0])
  }

  async function checkFavicon(base) {
    const href = await page.locator('link[rel="icon"]').evaluate(link => link.href)
    expect(href.startsWith(base + 'assets/')).toBeTruthy()
    const icon = await page.request.get(href)
    expect(icon.status()).toBe(200)
    expect(icon.headers()['content-type']).toContain('image/png')
    const touchHref = await page.locator('link[rel="apple-touch-icon"]').evaluate(link => link.href)
    expect(touchHref.startsWith(base + 'assets/')).toBeTruthy()
    const touch = await page.request.get(touchHref)
    expect(touch.status()).toBe(200)
    expect(touch.headers()['content-type']).toContain('image/png')
    const bytes = await touch.body()
    expect(bytes.readUInt32BE(16)).toBe(180)
    expect(bytes.readUInt32BE(20)).toBe(180)
  }
  if (packaged) {
    const health = await page.request.get(root + 'api/health')
    expect(health.status()).toBe(200)
    expect(await health.json()).toMatchObject({ ok:true, app:identity, version:packageVersion, port })
    const denied = await page.request.get(baseUrl + 'api/logs')
    expect(denied.status()).toBe(401)
    expect((await denied.json()).code).toBe('AUTH_SETUP_REQUIRED')
    await expect.poll(() => handled.slice()).toEqual([
      { route:'/api/health', status:200 }, { route:'/api/logs', status:401 }
    ])
    for (const route of ['bases', 'paths', 'downloads', 'qb/status', 'state', 'search', 'subs']) {
      const response = await page.request.get(baseUrl + 'api/' + route)
      expect(response.status()).toBe(401)
      expect((await response.json()).code).toBe('AUTH_SETUP_REQUIRED')
      await expect.poll(() => handled.slice()).toContainEqual({ route:'/api/' + route, status:401 })
    }
    await page.goto(root)
    await checkFavicon(root)
    await expect(page.getByText('创建管理员')).toBeVisible()
  }
  await page.goto(baseUrl)
  await checkFavicon(baseUrl)
  await expect(page.getByRole('heading', {name:'设置管理员', exact:true})).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await page.getByRole('button', {name:'切换到深色主题'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', {name:'切换到浅色主题'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByLabel('用户名').fill('admin')
  await page.getByLabel('密码', {exact:true}).fill(password)
  await page.getByLabel('确认密码').fill('mismatch')
  await page.getByText('创建管理员').click()
  await expect(page.getByRole('alert')).toHaveText('两次密码不一致')
  await page.getByLabel('确认密码').fill(password)
  await page.getByText('创建管理员').click()
  await expect(page.getByRole('dialog')).toContainText('建议生成并保存一次性恢复码')
  if (packaged) {
    const empty = await page.request.get(baseUrl + 'api/subs')
    expect(empty.status()).toBe(200)
    expect(await empty.json()).toEqual({ subs:[] })
    await expect.poll(() => handled.slice()).toContainEqual({ route:'/api/subs', status:200 })
    const logs = await page.request.get(baseUrl + 'api/logs?probe=1')
    expect(logs.status()).toBe(200)
    expect(logs.headers()['cache-control']).toBe('no-store')
    expect((await logs.json()).logs.length).toBeGreaterThan(0)
    await expect.poll(() => handled.slice()).toContainEqual({ route:'/api/logs', status:200 })
  }
  // If the one-time no-reauth eligibility expires between the prompt and
  // submission, the browser must offer the ordinary password input and retry.
  const recoveryDialog = page.getByRole('dialog')
  await expect(recoveryDialog.locator('#sec-recovery-pass')).toHaveCount(0)
  await page.route(baseUrl + 'api/auth/recovery-code', route => route.fulfill({
    status:400, json:{ error:'生成恢复码需要验证当前密码', code:'EMPTY_CURRENT_PASSWORD' }
  }), { times:1 })
  await recoveryDialog.getByRole('button', { name: '生成恢复码' }).click()
  await expect(recoveryDialog.getByRole('alert')).toContainText('验证当前密码')
  await recoveryDialog.getByLabel('当前密码').fill(password)
  await recoveryDialog.getByRole('button', { name: '生成恢复码' }).click()
  await expect(page.locator('#sec-recovery-code')).toHaveValue(/^[a-f0-9-]{35}$/)
  const initialCode = await page.locator('#sec-recovery-code').inputValue()
  const mask = code => code.slice(0, 4) + '*'.repeat(24) + code.slice(-4)
  await page.getByRole('button', { name: '已保存' }).click()
  await expect(page.locator('#sec-recovery-code')).toHaveCount(0)
  await page.getByRole('button', { name:'退出登录' }).click()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  const loginStart = handled.length
  const loginSecurityRequests = []
  const recordLoginRequest = request => {
    if (new URL(request.url()).pathname.endsWith('/api/auth/security')) loginSecurityRequests.push(request.method())
  }
  page.on('request', recordLoginRequest)
  await page.getByLabel('用户名').fill('admin')
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button',{name:'登录'}).click()
  const button = name => page.getByRole('button', {name, exact:true})
  async function checkEscape(trigger) {
    const before = await page.evaluate(() => [location.href, history.length])
    await trigger.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(trigger).toBeFocused()
    expect(await page.evaluate(() => [location.href, history.length])).toEqual(before)
  }
  const title = name => expect(page.getByRole('heading',{name,exact:true})).toBeVisible()
  await title('总览')
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  page.off('request', recordLoginRequest)
  expect(loginSecurityRequests).toEqual([])
  if (packaged) expect(handled.slice(loginStart).filter(e => e.route === '/api/auth/security')).toEqual([])
  await expect(page.locator('.onboarding .card-title')).toHaveText('快速开始')
  if (packaged) {
    const cookies = await page.context().cookies()
    expect(cookies.some(c => c.name === (stable ? 'anirss_sid' : 'anirss_next_sid'))).toBeTruthy()
    expect(cookies.some(c => c.name === (stable ? 'anirss_next_sid' : 'anirss_sid'))).toBeFalsy()
  }
  const theme = page.locator('html')
  const before = await theme.getAttribute('data-theme')
  await page.locator('header .theme-toggle').click()
  const after = before === 'dark' ? 'light' : 'dark'
  await expect(theme).toHaveAttribute('data-theme', after)
  await page.reload()
  await expect(theme).toHaveAttribute('data-theme', after)
  await title('总览')
  await expect(page.locator('.stat-value')).toHaveText(['0', '0', '0', '0'])
  const originalViewport = page.viewportSize()
  const navLabels = ['总览', '追番', '补番', '下载记录', '管理媒体库', '站点与媒体库', '设置']
  const navIcons = await page.locator('nav .nav-icon svg').evaluateAll(icons => icons.map(icon => ({
    shape:icon.innerHTML, colored:Boolean(icon.querySelector('.nav-pigment'))
  })))
  expect(navIcons).toHaveLength(7)
  expect(new Set(navIcons.map(icon => icon.shape)).size).toBe(7)
  expect(navIcons.every(icon => icon.colored)).toBe(true)
  for (const width of [320, 390]) {
    await page.setViewportSize({width, height:800})
    await expect(button('刷新数据')).toBeVisible()
    await expect(button('退出登录')).toBeVisible()
    await expect(button('全部检查')).toBeVisible()
    const bar = page.locator('.topbar-right')
    expect(await bar.evaluate(el => el.clientHeight)).toBeLessThanOrEqual(42)
    expect(await bar.evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy()
    const links = await page.locator('nav a').evaluateAll(links => links.map(link => {
      const box = link.getBoundingClientRect()
      const glyph = link.querySelector('svg').getBoundingClientRect()
      const label = link.children[1].getBoundingClientRect()
      return { label:link.children[1].textContent.trim(), top:Math.round(box.top),
        fits:box.left >= 0 && box.right <= innerWidth + 1 && glyph.left >= box.left - 1 &&
          glyph.right <= label.left + 1 && label.right <= box.right + 1 }
    }))
    expect(links.map(link => link.label)).toEqual(navLabels)
    expect(new Set(links.map(link => link.top)).size).toBe(2)
    expect(links.every(link => link.fits)).toBe(true)
  }
  await page.setViewportSize(originalViewport)
  await expect(page.locator('.stat-label')).toHaveText(['追番总数', '补番总数', '今日追番提交', '追番提交失败'])
  await expect(page.getByText('暂无启用的追番')).toBeVisible()
  await expect(page.getByText(/^还没有下载记录。/)).toBeVisible()
  await page.locator('.page-actions').getByText('新增追番').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByText('全部记录').click()
  await title('下载记录')
  await title('还没有下载记录')
  await expect(button('全部检查')).toHaveCount(0)
  await page.goBack()
  await title('总览')
  await page.goForward()
  await title('下载记录')
  await page.getByRole('navigation').getByRole('link', {name:'追番'}).click()
  await expect(page.getByText('还没有追番')).toBeVisible()
  await page.getByText('填入 Mikan 示例').click()
  await expect(page.getByLabel('追番路径')).toHaveValue('RSS/Bangumi?bangumiId=3870&subgroupid=203')
  await expect(page.getByLabel('排除正则')).toHaveValue('合集|SP')
  await page.keyboard.press('Escape')
  const api = baseUrl + 'api/'
  const { csrfToken } = await (await page.request.get(api + 'auth/status')).json()
  if (packaged) {
    const start = handled.length
    const url = api + 'updates/check'
    const denied = await page.request.post(url, { data:{} })
    expect(denied.status()).toBe(403)
    expect((await denied.json()).code).toBe('CSRF_FAILED')
    const checked = await page.request.post(url, { headers:{ 'X-CSRF-Token':csrfToken }, data:{} })
    expect(checked.status()).toBe(200)
    expect(await checked.json()).toEqual({
      latestVersion:'2.0.1', updateAvailable:true,
      releaseUrl:'https://github.com/StoneBeast/anirss/releases/tag/v2.0.1'
    })
    await expect.poll(() => handled.slice(start).filter(item => item.route === '/api/updates/check')
      .map(item => item.status)).toEqual([403, 200])
  }
  const baseStart = handled.length
  const response = await page.request.post(api + 'bases', {
    headers: { 'X-CSRF-Token': csrfToken },
    data: { name: '本地站点', url: 'http://127.0.0.1:' + rss.address().port }
  })
  expect(response.status()).toBe(201)
  if (packaged) {
    await expect.poll(() => handled.slice(baseStart).filter(item => item.route === '/api/bases')
      .map(item => item.status)).toEqual([201])
  }
  const { base } = await response.json()
  {
    const start = handled.length
    const post = (route, data) => page.request.post(api + route, { headers:{ 'X-CSRF-Token':csrfToken }, data })
    for (const route of ['resolve', 'guess-episode']) {
      expect((await page.request.post(api + route, { data:{} })).status()).toBe(403)
      expect((await post(route, '{')).status()).toBe(400)
    }
    const resolved = await post('resolve', { baseId:base.id, path:'feed' })
    expect(resolved.status()).toBe(200)
    expect(await resolved.json()).toMatchObject({ ok:true, name:'Demo', feedTitle:'Demo', meta:null })
    const guess = text => post('guess-episode', { text })
    for (const [text, code] of [[' ', 'EMPTY_TEXT'], ['x'.repeat(401), 'TEXT_TOO_LONG']]) {
      const bad = await guess(text)
      expect(bad.status()).toBe(400)
      expect((await bad.json()).code).toBe(code)
    }
    const guessed = await guess('Demo S01E03\n\nunknown')
    expect(guessed.status()).toBe(200)
    expect(await guessed.json()).toMatchObject({ ok:true, results:[{ episode:3 }, { episode:null, label:'未识别' }] })
    expect((await (await guess('abc\n'.repeat(51))).json()).results).toHaveLength(50)
    if (packaged) {
      for (const route of ['resolve', 'guess-episode']) {
        await expect.poll(() => handled.slice(start).filter(e => e.route === '/api/' + route)
          .map(e => e.status)).toEqual(route === 'resolve' ? [403, 400, 200] : [403, 400, 400, 400, 200, 200])
      }
    }
  }
  const updated = await page.request.put(api + 'bases/' + base.id, {
    headers: { 'X-CSRF-Token': csrfToken }, data: { note: ' local ' }
  })
  expect(updated.status()).toBe(200)
  expect(await updated.json()).toEqual({ ok: true, base: { ...base, note: 'local' }, affected: 0 })
  if (packaged) {
    await expect.poll(() => handled.slice(baseStart)).toContainEqual({ route:'/api/bases/:id', status:200 })
    const deletionStart = handled.length
    const missing = await page.request.delete(api + 'bases/missing', { headers:{ 'X-CSRF-Token':csrfToken } })
    expect(missing.status()).toBe(404)
    expect((await missing.json()).code).toBe('BASE_NOT_FOUND')
    await expect.poll(() => handled.slice(deletionStart)).toContainEqual({ route:'/api/bases/:id', status:404 })
  }
  await page.reload()
  await page.locator('.page-actions').getByText('新增追番').click()

  await page.getByLabel('订阅来源').selectOption(base.id)
  await page.getByLabel('追番路径').fill('feed')
  await expect(page.getByLabel('追番名称')).toHaveValue('Demo')
  await page.getByLabel('追番名称').fill('Demo 追番')
  await expect(page.locator('.url-preview code')).toHaveText(base.url + '/feed')
  await page.getByText('完整 URL').click()
  await expect(page.getByLabel('完整 RSS 地址')).toHaveValue(base.url + '/feed')
  await page.getByLabel('完整 RSS 地址').fill(base.url + '/other')
  await page.getByText('站点 + 追番路径').click()
  await expect(page.getByLabel('订阅来源')).toHaveValue(base.id)
  await expect(page.getByLabel('追番路径')).toHaveValue('feed')
  await page.getByText('完整 URL').click()
  await expect(page.getByLabel('完整 RSS 地址')).toHaveValue(base.url + '/other')
  await page.getByText('站点 + 追番路径').click()
  await page.getByLabel('包含正则').fill('[')
  await expect(page.getByText(/第 1 行正则无效/)).toBeVisible()
  await page.getByLabel('包含正则').fill('')
  await page.getByRole('button', {name:'1080p'}).click()
  const previewStart = handled.length
  await page.getByRole('button', {name:'预览匹配'}).click()
  await expect(page.locator('.preview-box .preview-head')).toContainText('2 条 · 匹配 1 条')
  await expect(page.locator('.preview-box .preview-row')).toHaveCount(2)
  if (packaged) {
    const post = data => page.request.post(api + 'preview', { headers:{ 'X-CSRF-Token':csrfToken }, data })
    for (const [data, code] of [
      [{}, 'EMPTY_URL'], [{ url:'ftp://example.invalid' }, 'BAD_URL'],
      [{ baseId:'missing', path:'feed' }, 'BASE_NOT_FOUND'], [{ baseId:base.id }, 'EMPTY_PATH'],
      [{ url:base.url + '/feed', include:'[' }, 'BAD_REGEX']
    ]) {
      const rejected = await post(data)
      expect(rejected.status()).toBe(400)
      expect((await rejected.json()).code).toBe(code)
    }
    const html = await post({ baseId:base.id, path:'preview-html' })
    expect(html.status()).toBe(502)
    expect((await html.json()).code).toBe('NOT_A_FEED')
    const many = await post({ url:base.url + '/preview-many', include:'Demo', exclude:'^Demo 0$', ignoreCase:false })
    expect(many.status()).toBe(200)
    const body = await many.json()
    expect(body).toMatchObject({ feedTitle:'Many', total:151, matched:150, truncated:true })
    expect(body.items).toHaveLength(150)
    await expect.poll(() => handled.slice(previewStart).filter(item => item.route === '/api/preview')
      .map(item => item.status)).toEqual([200, 400, 400, 400, 400, 400, 502, 200])
  }
  await page.getByLabel('包含正则').fill('')
  await expect(page.locator('.preview-box .preview-row')).toHaveCount(0)
  await page.getByLabel('启用自动检查').uncheck()
  {
    const headers = { 'X-CSRF-Token':csrfToken }
    const created = await page.request.post(api + 'subs', {
      headers, data:{ name:'缓存截断测试', url:base.url + '/preview-many', enabled:false, fetchMeta:false }
    })
    expect(created.status()).toBe(201)
    const path = api + 'subs/' + (await created.json()).sub.id
    const missingHome = await page.request.post(path + '/meta', { headers })
    expect(missingHome.status()).toBe(400)
    expect((await missingHome.json()).code).toBe('NO_HOME_URL')
    const preview = await page.request.post(path + '/preview', { headers })
    expect(preview.status()).toBe(200)
    const start = handled.length
    const response = await page.request.get(path + '/items?limit=1')
    expect(response.status()).toBe(200)
    const cached = await response.json()
    expect(cached).toMatchObject({ cached:true, feedTitle:'Many', total:151, truncated:true })
    expect(cached.items).toHaveLength(150)
    expect(cached.items).toEqual((await preview.json()).items)
    if (packaged) await expect.poll(() => handled.slice(start)).toContainEqual({ route:'/api/subs/:id/items', status:200 })
    // 让第一次检查停在模拟 RSS 上，确保第二次请求命中引擎的并发保护。
    const entered = Promise.withResolvers()
    const release = Promise.withResolvers()
    holdPreviewFeed = () => {
      entered.resolve()
      return release.promise
    }
    const checkStart = handled.length
    const check = () => page.request.post(path + '/check', { headers, data:{ download:false } })
    const first = check()
    try {
      await Promise.race([entered.promise, first.then(() => { throw Error('检查未访问模拟 RSS') })])
      const busy = await check()
      expect(busy.status()).toBe(409)
      expect((await busy.json()).code).toBe('ALREADY_CHECKING')
      const existing = await page.request.post(path + '/download-existing', { headers })
      expect(existing.status()).toBe(409)
      expect((await existing.json()).code).toBe('ALREADY_CHECKING')
      if (packaged) await expect.poll(() => handled.slice(checkStart)).toContainEqual({ route:'/api/subs/:id/download-existing', status:409 })
    } finally {
      holdPreviewFeed = undefined
      release.resolve()
    }
    const checked = await first
    expect(checked.status()).toBe(200)
    const result = await checked.json()
    expect(result).toMatchObject({ total:151, downloaded:0, failed:0, truncated:true })
    expect(result.items).toHaveLength(150)
    if (packaged) await expect.poll(() => handled.slice(checkStart).filter(e => e.route === '/api/subs/:id/check')
      .map(e => e.status)).toEqual([409, 200])
    expect((await page.request.delete(path, { headers })).status()).toBe(200)
  }
  {
    const start = handled.length
    await page.getByText('创建追番').click()
    if (packaged) await expect.poll(() => handled.slice(start)).toContainEqual({ route:'/api/subs', status:201 })
  }
  await title('Demo 追番')
  // SUB-003、SUB-005：两种来源均实际保存并重新读取。
  const intervalInput = page.getByLabel('检查间隔（分钟）')
  const maxInput = page.getByLabel('单次最多提交')
  const excludeInput = page.getByLabel('排除正则')
  const reopen = async () => {
    {
      const start = handled.length
      await page.getByRole('button', {name:'保存修改'}).click()
      if (packaged) await expect.poll(() => handled.slice(start)).toContainEqual({ route:'/api/subs/:id', status:200 })
    }
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.reload()
    await page.getByRole('button', {name:'编辑', exact:true}).click()
  }
  await page.getByRole('button', {name:'编辑', exact:true}).click()
  await expect(page.getByLabel('订阅来源')).toHaveValue(base.id)
  await expect(page.getByLabel('追番路径')).toHaveValue('feed')
  await page.getByText('完整 URL').click()
  await page.getByLabel('完整 RSS 地址').fill(base.url + '/other')
  await excludeInput.fill('合集|SP\n预告')
  for (const [input, high] of [[intervalInput,1440],[maxInput,50]]) {
    for (const invalid of ['0', String(high + 1)]) {
      await input.fill(invalid)
      expect(await input.evaluate(el => el.validity.valid)).toBe(false)
      await page.getByRole('button', {name:'保存修改'}).click()
      await expect(input).toBeFocused()
    }
    await input.fill(String(high))
  }
  await reopen()
  await expect(page.getByLabel('完整 RSS 地址')).toHaveValue(base.url + '/other')
  await expect(excludeInput).toHaveValue('合集|SP\n预告')
  await expect(intervalInput).toHaveValue('1440')
  await expect(maxInput).toHaveValue('50')
  await expect(page.getByLabel('启用自动检查')).not.toBeChecked()
  await page.getByText('站点 + 追番路径').click()
  await page.getByLabel('订阅来源').selectOption(base.id)
  await page.getByLabel('追番路径').fill('feed')
  await intervalInput.fill('1')
  await maxInput.fill('1')
  await excludeInput.fill('')
  await reopen()
  await expect(page.getByLabel('订阅来源')).toHaveValue(base.id)
  await expect(page.getByLabel('追番路径')).toHaveValue('feed')
  await expect(excludeInput).toHaveValue('')
  await expect(intervalInput).toHaveValue('1')
  await expect(maxInput).toHaveValue('1')
  await intervalInput.fill('')
  await maxInput.fill('')
  await reopen()
  await expect(intervalInput).toHaveValue('10')
  await expect(maxInput).toHaveValue('5')
  await page.locator('.regex-chip').filter({hasText: '720p'}).click()
  await expect(page.getByRole('dialog')).toHaveAttribute('data-dirty', 'true')
  await page.waitForTimeout(300)
  await page.mouse.click(3, 3)
  await expect(page.getByLabel('包含正则')).toHaveValue(/720p$/)
  await page.keyboard.press('Escape')
  const search = page.getByLabel('搜索追番')
  await search.fill('missing')
  await expect(page.locator('article')).toHaveCount(0)
  await search.fill('demo')
  await page.getByRole('button', {name:'异常'}).click()
  await expect(page.locator('article')).toHaveCount(0)
  await page.getByRole('button', {name:'已启用'}).click()
  await expect(page.locator('article')).toHaveCount(0)
  await page.getByRole('button', {name:'已暂停'}).click()
  await title('Demo 追番')
  await button('封面视图').click()
  await page.reload()
  await expect(page.locator('.tile-cover-empty')).toBeVisible()
  await page.locator('.sub-tile').hover()
  await button('编辑').click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await button('取消').click()
  await button('预览').press('Enter')
  await expect(page.getByText('Demo 720p')).toBeVisible()
  await button('关闭').click()
  await expect(button('预览')).toBeFocused()
  await page.getByRole('button', {name:'已暂停'}).click()
  await page.locator('.sub-tile').hover()
  const toggleStart = handled.length
  await button('启用').click()
  await expect(page.locator('article')).toHaveCount(0)
  await button('列表视图').click()
  await page.reload()
  await expect(button('暂停')).toBeVisible()
  await button('暂停').click()
  await expect(button('启用')).toBeVisible()
  if (packaged) await expect.poll(() => handled.slice(toggleStart).filter(e => e.route === '/api/subs/:id/toggle' && e.status === 200).length).toBe(2)
  await page.reload()
  await expect(button('启用')).toBeVisible()
  await button('编辑').click()
  await page.getByLabel('包含正则').fill('2160p')
  await button('保存修改').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const batchStart = handled.length
  const batchResponse = page.waitForResponse(r => r.url() === api + 'check-all' && r.request().method() === 'POST')
  await button('全部检查').click()
  const batch = await batchResponse
  expect(batch.status()).toBe(202)
  expect(await batch.json()).toEqual({ ok:true, started:0, total:0, queued:0, checking:0 })
  if (packaged) await expect.poll(() => handled.slice(batchStart).filter(e => e.route === '/api/check-all')
    .map(e => e.status)).toEqual([202])
  await expect(page.getByText('没有启用的追番')).toBeVisible()
  const manualStart = handled.length
  await button('立即检查并下载').click()
  if (packaged) await expect.poll(() => handled.slice(manualStart)).toContainEqual({ route:'/api/subs/:id/check', status:200 })
  await expect(page.getByText(/检查完成，新增 .*提交 0 条/)).toBeVisible()
  await button('关闭检查提示').click()
  await button('编辑').click()
  await page.getByLabel('追番名称').fill('未保存')
  await button('取消').click()
  await title('Demo 追番')
  await button('编辑').click()
  await page.getByLabel('追番名称').fill('Demo 更新')
  await page.getByLabel('包含正则').fill('1080p')
  await button('保存修改').click()
  await title('Demo 更新')
  await page.reload()
  await button('编辑').click()
  await expect(page.getByLabel('订阅来源')).toHaveValue(base.id)
  await expect(page.getByLabel('追番路径')).toHaveValue('feed')
  await expect(page.getByLabel('包含正则')).toHaveValue('1080p')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const length = await page.evaluate(() => history.length)
  const previewHistory = await page.evaluate(() => [location.href, history.length])
  const subPreviewStart = handled.length
  const previewResponse = page.waitForResponse(r => /\/api\/subs\/[^/]+\/preview$/.test(r.url()) && r.request().method() === 'POST')
  await button('预览').click()
  expect(await page.evaluate(() => [location.href, history.length])).toEqual(previewHistory)
  const savedPreview = await (await previewResponse).json()
  expect(savedPreview).toMatchObject({ total:2, matched:1, truncated:false, sub:{ include:'1080p' } })
  expect(savedPreview.newCount).toBe(savedPreview.items.filter(item => !item.seen).length)
  expect(savedPreview.items.map(item => item.matched).sort()).toEqual([false, true])
  if (packaged) await expect.poll(() => handled.slice(subPreviewStart)).toContainEqual({ route:'/api/subs/:id/preview', status:200 })
  await expect(page.getByText('共 2 条，匹配 1 条')).toBeVisible()
  const episode = page.locator('.feed-item').filter({hasText:'Demo 1080p'})
  const skipStart = handled.length
  const skipPath = api + 'subs/' + savedPreview.sub.id
  const skipKey = savedPreview.items.find(item => item.matched).key
  const invalidSkip = await page.request.put(skipPath + '/skip-item', {
    headers:{ 'X-CSRF-Token':csrfToken }, data:{ key:skipKey, skipped:'false' }
  })
  expect(invalidSkip.status()).toBe(400)
  const cachedEpisode = async () => (await (await page.request.get(skipPath + '/items')).json()).items.find(item => item.key === skipKey)
  await episode.getByRole('button',{name:'跳过此条'}).click()
  await expect(episode).toContainText('已跳过')
  expect((await cachedEpisode()).skipped).toBe(true)
  const singleStart = handled.length
  const downloadUrl = skipPath + '/download'
  for (const [data, status, code] of [
    [{}, 400, 'EMPTY_KEY'], [{ key:'missing' }, 404, 'ITEM_NOT_FOUND'],
    [{ key:skipKey, force:true }, 409, 'ITEM_SKIPPED']
  ]) {
    const rejected = await page.request.post(downloadUrl, { headers:{ 'X-CSRF-Token':csrfToken }, data })
    expect(rejected.status()).toBe(status)
    expect((await rejected.json()).code).toBe(code)
  }
  expect(submitted).toHaveLength(0)
  if (packaged) await expect.poll(() => handled.slice(singleStart).filter(e => e.route === '/api/subs/:id/download')
    .map(e => e.status)).toEqual([400, 404, 409])
  await button('关闭').click()
  await button('预览').click()
  await episode.getByRole('button',{name:'恢复下载'}).click()
  await expect(episode).not.toContainText('已跳过')
  expect(await cachedEpisode()).toMatchObject({ skipped:false, seen:false })
  if (packaged) await expect.poll(() => handled.slice(skipStart).filter(item => item.route === '/api/subs/:id/skip-item')
    .map(item => item.status)).toEqual([400, 200, 200])
  await button('重新预览').click()
  await expect(episode.getByRole('button',{name:'跳过此条'})).toBeEnabled()
  await expect(page.getByText('Demo 720p')).toBeVisible()
  await button('关闭').click()
  await expect(button('预览')).toBeFocused()
  expect(await page.evaluate(() => [location.href, history.length])).toEqual(previewHistory)
  const previewUrl = '**/api/subs/*/preview'
  await page.route(previewUrl, async route => {
    const response = await route.fetch()
    const data = await response.json()
    const items = Array.from({length:80}, (_, i) => ({
      ...data.items[0], key:String(i), title:`第 ${i + 1} 集 ${'长标题'.repeat(18)}`
    }))
    await route.fulfill({response, json:{...data, total:items.length, items}})
  }, {times:1})
  await button('预览').click()
  const drawer = page.locator('dialog.drawer .drawer-body')
  await expect(drawer.locator('.feed-item')).toHaveCount(80)
  const savedViewport = page.viewportSize()
  for (const width of [1280, 390]) {
    await page.setViewportSize({width, height:800})
    await expect.poll(() => drawer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  const touch = await page.context().newCDPSession(page)
  try {
    const box = await drawer.boundingBox()
    const point = ratio => [{x:box.x + 40, y:box.y + box.height * ratio}]
    await touch.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:point(.8)})
    for (const ratio of [.65, .45, .2]) {
      await touch.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:point(ratio)})
    }
    await touch.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]})
    await expect.poll(() => drawer.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  } finally {
    await touch.detach()
  }
  await page.route(previewUrl, route => route.abort('timedout'), {times:1})
  await button('重新预览').click()
  await expect(drawer.getByRole('alert')).toBeVisible()
  await expect(drawer.locator('.feed-item')).toHaveCount(80)
  await button('重新预览').click()
  await expect(drawer.locator('.feed-item')).toHaveCount(2)
  await expect(drawer.getByRole('alert')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button('预览')).toBeFocused()
  await page.setViewportSize(savedViewport)
  expect(await page.evaluate(() => history.length)).toBe(length)
  let failFullSearch = true
  await page.route(url => url.pathname.endsWith('/api/search') && url.searchParams.get('phase') === 'full', route => {
    if (!failFullSearch) return route.continue()
    return route.fulfill({ status: 504, contentType: 'application/json', body: JSON.stringify({ error: '二阶段超时' }) })
  })
  await button('搜索番剧').click()
  await page.getByLabel('搜索站点').selectOption(base.id)
  await page.getByLabel('番剧名', { exact:true }).fill('星空纪行')
  await button('搜索').click()
  await title('星空纪行')
  await expect(page.getByRole('dialog')).toContainText('体积统计未完成，先显示番组主页大小：二阶段超时')
  const coreSearch = url => url.pathname.endsWith('/api/search') && url.searchParams.get('phase') === 'core'
  await page.route(coreSearch, route => route.fulfill({ status: 504, json: { error: '站点超时' } }), { times: 1 })
  await button('重试搜索').click()
  await expect(page.getByRole('dialog')).toContainText('站点超时')
  await expect(page.getByRole('button', {name:/星空字幕组/})).toBeVisible()
  await page.route(coreSearch, async route => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...await response.json(), partial: true, homePending: true } })
  }, { times: 1 })
  await button('重试搜索').click()
  await expect(page.getByRole('dialog')).toContainText('番剧或字幕组可能不全')
  await expect(page.getByRole('dialog')).toContainText('番剧详情未补全，保留已有结果：二阶段超时')
  await page.route(url => url.pathname.endsWith('/api/search') && url.searchParams.get('phase') === 'full', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...await response.json(), enriched: false } })
  }, { times: 1 })
  await button('重试搜索').click()
  await expect(page.getByRole('dialog')).toContainText('部分字幕组统计未完成')
  await expect(page.getByRole('button', {name:/星空字幕组/})).toBeVisible()
  await page.getByLabel('番剧名', { exact:true }).fill('其他关键词')
  await expect(button('重试搜索')).toHaveCount(0)
  await page.getByLabel('搜索站点').selectOption('b_mikan_overseas')
  await expect(page.getByRole('dialog')).not.toContainText('部分字幕组统计未完成')
  await expect(page.getByRole('heading', {name:'星空纪行'})).toHaveCount(0)
  await button('关闭').click()
  await expect(button('搜索番剧')).toBeFocused()
  failFullSearch = false
  await button('搜索番剧').click()
  await page.getByLabel('搜索站点').selectOption(base.id)
  await page.locator('.search-history').getByRole('button', { name: '星空纪行', exact: true }).click()
  const subgroupBtn = page.getByRole('button', { name: /星空字幕组/ })
  await expect(subgroupBtn).toContainText('全 12 集')
  await expect(subgroupBtn).toContainText('单集 400 MB–600 MB · 合集 5.0 GB')
  await expect(subgroupBtn).toHaveAttribute('title', /含合集/)
  if (packaged) {
    const start = handled.length
    const searchApi = (q, phase = 'core') => page.request.get(api + 'search', { params:{ baseId:base.id, q, phase } })
    for (const [q, code] of [[' ', 'EMPTY_QUERY'], ['x'.repeat(61), 'QUERY_TOO_LONG']]) {
      const response = await searchApi(q)
      expect(response.status()).toBe(400)
      expect((await response.json()).code).toBe(code)
    }
    const counts = [searchFeedCalls, searchPageCalls]
    const core = await (await searchApi('cache-test')).json()
    const full = await (await searchApi('cache-test', 'full')).json()
    expect(core).toMatchObject({ ok:true, phase:'core', query:'cache-test', baseId:base.id })
    expect(full).toMatchObject({ ok:true, phase:'full', searchedAt:core.searchedAt, pending:false })
    expect([searchFeedCalls, searchPageCalls]).toEqual(counts.map(n => n + 1))
    const partial = await (await searchApi('partial-test')).json()
    expect(partial).toMatchObject({ ok:true, partial:true })
    expect(partial.results.length).toBeGreaterThan(0)
    const failed = await searchApi('error-test')
    expect(failed.status()).toBe(502)
    expect(await failed.json()).toEqual({ code:'HTTP_STATUS', error:'服务器内部错误' })
    await expect.poll(() => handled.slice(start).filter(item => item.route === '/api/search')
      .map(item => item.status)).toEqual([400, 400, 200, 200, 200, 502])
  }
  await subgroupBtn.click()
  await expect(page.getByLabel('追番名称')).toHaveValue('星空纪行')
  await expect(page.getByLabel('订阅来源')).toHaveValue(base.id)
  await expect(page.getByLabel('追番路径')).toHaveValue('RSS/Bangumi?bangumiId=4059&subgroupid=203')
  await page.getByLabel('启用自动检查').uncheck()
  await button('创建追番').click()
  await title('星空纪行')
  await button('搜索番剧').click()
  await expect(page.locator('.search-history')).toContainText('星空纪行')
  await page.getByRole('button', { name: '清除搜索历史' }).click()
  await expect(page.locator('.search-history')).toHaveCount(0)
  await button('关闭').click()
  await button('搜索番剧').click()
  await expect(page.locator('.search-history')).toHaveCount(0)
  await button('关闭').click()
  expect(await page.evaluate(() => history.length)).toBe(length)
  await page.reload()
  await title('星空纪行')
  const metaStart = handled.length
  const metaSub = (await (await page.request.get(api + 'subs')).json()).subs.find(sub => sub.url.includes('bangumiId=4059'))
  failMeta = true
  try {
    const failure = await page.request.post(api + 'subs/' + metaSub.id + '/meta', { headers:{ 'X-CSRF-Token':csrfToken } })
    expect(failure.status()).toBe(502)
    const body = await failure.json()
    expect(body.code).toBe('HTTP_STATUS')
    if (packaged) expect(body.error).toBe('服务器内部错误')
    const failedSubs = await (await page.request.get(api + 'subs')).json()
    expect(failedSubs.subs.find(sub => sub.id === metaSub.id).meta.error).toBe('刷新番组信息失败，请稍后重试')
    const logResponse = await page.request.get(api + 'logs')
    expect(logResponse.status()).toBe(200)
    const { logs } = await logResponse.json()
    expect(logs).toContainEqual(expect.objectContaining({
      level:'error', msg:expect.stringContaining('更新「' + metaSub.name + '」番组信息失败：刷新番组信息失败，请稍后重试')
    }))
    expect(JSON.stringify(logs)).not.toContain('mock upstream detail')
  } finally {
    failMeta = false
  }
  const refreshed = page.waitForResponse(r => r.url().endsWith('/meta') && r.request().method() === 'POST')
  await button('刷新封面/番组信息').click()
  const metaResponse = await refreshed
  expect(metaResponse.status()).toBe(200)
  const updatedMeta = await metaResponse.json()
  expect(updatedMeta).toMatchObject({ ok:true, sub:{ id:metaSub.id, meta:{ title:'星空纪行', error:'', hasCover:true } } })
  expect(updatedMeta.sub.meta.fetchedAt).toBeGreaterThan(0)
  if (packaged) await expect.poll(() => handled.slice(metaStart).filter(e => e.route === '/api/subs/:id/meta')
    .map(e => e.status)).toEqual([502, 200])
  await button('封面视图').click()
  await expect(page.locator('.tile-cover-empty')).toHaveCount(1)
  const coverTile = page.locator('.sub-tile').filter({hasText:'星空纪行'})
  const coverImage = coverTile.locator('img.tile-cover')
  await expect.poll(() => coverImage.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true)
  const coverResponse = await page.request.get(await coverImage.evaluate(img => img.src))
  expect(coverResponse.status()).toBe(200)
  expect(coverResponse.headers()['content-type']).toContain('image/png')
  expect(await coverResponse.body()).toEqual(coverFixture)
  const demoTile = page.locator('.sub-tile').filter({hasText:'Demo 更新'})
  await demoTile.hover()
  await demoTile.getByRole('button', {name:'启用'}).click()
  await expect(demoTile.getByRole('button', {name:'暂停'})).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await demoTile.getByRole('button', {name:'暂停'}).click()
  await expect(demoTile.getByRole('button', {name:'启用'})).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await coverTile.hover()
  await coverTile.getByRole('button', {name:'删除追番'}).click()
  await expect(page.getByRole('dialog')).toContainText('删除追番')
  await button('取消').click()
  await expect(coverTile).toBeVisible()
  expect((await (await page.request.get(api + 'subs')).json()).subs.some(sub => sub.id === metaSub.id)).toBe(true)
  await button('列表视图').click()
  await button('新增追番').click()
  await expect(page.getByLabel('追番名称')).toHaveValue('')
  await button('取消').click()
  await page.getByRole('link', {name:'设置'}).click()
  await expect(theme).toHaveAttribute('data-appearance', 'manga')
  await expect(page.locator('#sec-recovery-mask')).toHaveText(mask(initialCode))
  for (const [label, appearance] of [['经典', 'classic'], ['漫画', 'manga']]) {
    await button(label).click()
    await expect(theme).toHaveAttribute('data-appearance', appearance)
    await page.reload()
    await expect(theme).toHaveAttribute('data-appearance', appearance)
    const glyphs = await page.locator('nav .nav-icon svg').evaluateAll(icons => icons.map(icon => ({
      shape:icon.innerHTML, colored:Boolean(icon.querySelector('.nav-pigment'))
    })))
    expect(new Set(glyphs.map(icon => icon.shape)).size).toBe(7)
    expect(glyphs.every(icon => icon.colored === (appearance === 'manga'))).toBe(true)
    await expect(theme).toHaveAttribute('data-theme', after)
    const background = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg'))
    const previous = await background()
    expect(previous.trim()).toBe(appearance === 'classic' ? '#070b11' : '#18132b')
    await page.locator('header .theme-toggle').click()
    await expect(theme).toHaveAttribute('data-theme', before)
    expect(await background()).not.toBe(previous)
    await page.reload()
    await expect(theme).toHaveAttribute('data-appearance', appearance)
    await expect(theme).toHaveAttribute('data-theme', before)
    await page.locator('header .theme-toggle').click()
    await page.setViewportSize({width:390, height:844})
    await expect(page.locator('.nav a.active')).toHaveText('设置')
    await expect(page.locator('.mobile-exit')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await page.setViewportSize({width:1280, height:720})
  }
  const connForm = page.locator('#conn-form')
  const address = connForm.getByLabel('WebUI 地址')
  const qbPassword = connForm.getByLabel('下载器密码')
  const qbUrl = 'http://127.0.0.1:' + qb.address().port
  await address.fill(qbUrl)
  await connForm.getByLabel('下载器用户名').fill('demo')
  await qbPassword.fill(qbSecret)
  const qbStart = handled.length
  if (packaged) {
    const url = api + 'qb/test'
    const token = (await (await page.request.get(api + 'auth/status')).json()).csrfToken
    for (const [csrf, status, code] of [['', 403, 'CSRF_FAILED'], [token, 400, 'BAD_BODY']]) {
      const response = await page.request.post(url, {
        headers:{ 'Content-Type':'application/json', 'X-CSRF-Token':csrf }, data:'{'
      })
      expect(response.status()).toBe(status)
      expect((await response.json()).code).toBe(code)
    }
  }
  const testQb = async () => {
    await button('测试连接').click()
    await expect(connForm.getByRole('status')).toContainText('v5.0 · Web API 2.11 · 默认目录 /demo')
  }
  await testQb()
  if (packaged) {
    await expect.poll(() => handled.slice(qbStart).filter(item => item.route === '/api/qb/test')
      .map(item => item.status)).toEqual([403, 400, 200])
  }
  await button('添加为媒体库预设').click()
  await expect(page.locator('#path-root')).toHaveValue('/demo')
  await expect(page.locator('#path-layout')).toHaveValue('')
  await button('添加预设').click()
  await expect(button('添加为媒体库预设')).toHaveCount(0)
  await connForm.getByRole('button', { name: '还原', exact: true }).click()
  await expect(address).not.toHaveValue(qbUrl)
  await address.fill(qbUrl)
  await connForm.getByLabel('下载器用户名').fill('demo')
  await qbPassword.fill(qbSecret)
  const saveQb = async () => {
    const start = handled.length
    await button('保存设置').click()
    await expect(connForm.getByText('下载器设置已保存')).toBeVisible()
    if (packaged) {
      await expect.poll(() => handled.slice(start).filter(item => item.route === '/api/qb/config')
        .map(item => item.status)).toEqual([200])
    }
    await page.reload()
    await expect(address).toHaveValue(qbUrl)
    await expect(qbPassword).toHaveValue('')
  }
  await saveQb()
  const verification = page.locator('.card').filter({ has: connForm }).locator('.card-head .status-pill')
  await expect(verification).toHaveText('已验证')
  await connForm.getByLabel('跳过 TLS').check()
  await saveQb()
  await expect(verification).toHaveText('未验证')
  await expect(connForm.getByLabel('跳过 TLS')).toBeChecked()
  offline = true
  await button('检查状态').click()
  await expect(connForm.getByText(/^无法连接 ·/)).toBeVisible()
  await expect(page.locator('header .status-pill')).toHaveText('qB 异常')
  offline = false
  await button('检查状态').click()
  await expect(connForm.getByText('已连接 v5.0')).toBeVisible()
  await expect(page.locator('header .status-pill')).toHaveText('qB v5.0')
  await testQb()
  await expect(verification).toHaveText('已验证')
  await expect(connForm.getByText('已连接 v5.0')).toHaveCount(0)
  await expect(page.locator('header .status-pill')).toHaveText('已验证')
  await page.getByRole('navigation').getByRole('link', {name:'追番'}).click()
  await search.fill('Demo 更新')
  await button('预览').click()
  const downloadEpisode = async (name, status) => {
    const start = handled.length
    const response = page.waitForResponse(r => r.url() === downloadUrl && r.request().method() === 'POST')
    await episode.getByRole('button',{ name, exact:true }).click()
    const result = await response
    expect(result.status()).toBe(200)
    expect(await result.json()).toMatchObject({ ok:status !== 'failed', record:{ status } })
    if (packaged) await expect.poll(() => handled.slice(start)).toContainEqual({ route:'/api/subs/:id/download', status:200 })
  }
  await downloadEpisode('下载', 'ok')
  await expect(page.getByRole('dialog')).toContainText('已提交到 qBittorrent')
  await downloadEpisode('重新下载', 'duplicate')
  await expect(page.getByRole('dialog')).toContainText('相同地址已经提交过')
  await button('关闭').click()
  const existingStart = handled.length
  await button('补下现有').click()
  await button('取消').click()
  await button('补下现有').click()
  const existingResponse = page.waitForResponse(r => r.url().endsWith('/download-existing') && r.request().method() === 'POST')
  await button('开始补下').click()
  const existingResult = await existingResponse
  expect(existingResult.status()).toBe(200)
  expect(await existingResult.json()).toMatchObject({ downloaded:1, duplicates:1, failed:0 })
  if (packaged) await expect.poll(() => handled.slice(existingStart).filter(e => e.route === '/api/subs/:id/download-existing')
    .map(e => e.status)).toEqual([200])
  await expect(page.getByText(/检查完成，新增 .*重复 1 条/)).toBeVisible()
  expect(submitted).toEqual(['magnet:?xt=urn:btih:' + hash])
  await button('关闭检查提示').click()
  const downloadsLink = page.getByRole('navigation').getByRole('link', {name:'下载记录'})
  await downloadsLink.click()
  await button('已提交').click()
  await expect(page.locator('.download-table tbody tr')).toHaveCount(1)
  await expect(page.locator('.download-table .t-title')).toContainText('Demo 1080p')
  await expect(page.locator('.download-table .t-time')).not.toBeEmpty()
  await button('提交中').click()
  await title('没有符合筛选的记录')
  await button('查看全部').click()
  await expect(page.locator('.download-table')).toContainText('重复跳过')
  // The old keyed-patch acceptance checked identity after an idle poll. Require
  // a real 200 snapshot too, with an unrelated persisted change, rather than
  // mistaking a cache hit or arbitrarily delayed timer for a Vue update.
  const row = await page.locator('.download-table tbody tr').first().elementHandle()
  const card = await page.locator('.download-card').first().elementHandle()
  async function pollAfterBaseChange(onVisible = false) {
    const pollMarker = randomUUID()
    const pollResponse = page.waitForResponse(async r => r.url() === api + 'state' && r.status() === 200 &&
      r.request().headers()['x-anirss-poll'] === '1' &&
      (await r.json()).bases.some(b => b.id === base.id && b.note === pollMarker), { timeout: 20000 })
    const changedBase = await page.request.put(api + 'bases/' + base.id, {
      headers: { 'X-CSRF-Token': csrfToken }, data: { note: pollMarker }
    })
    expect(changedBase.status()).toBe(200)
    // Keep the first invocation on the actual 12-second interval. Later
    // assertions exercise the same production visibility-triggered poll and
    // actual response instead of waiting for an additional timer cycle.
    if (onVisible) await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await (await pollResponse).finished()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  }
  await pollAfterBaseChange()
  expect(await row.evaluate(el => el === document.querySelector('.download-table tbody tr'))).toBe(true)
  expect(await card.evaluate(el => el === document.querySelector('.download-card'))).toBe(true)
  await row.dispose()
  await card.dispose()
  const desktopSize = page.viewportSize()
  await page.setViewportSize({width:390,height:844})
  await expect(page.locator('.download-card').first()).toBeVisible()
  await expect(page.locator('.download-table')).toBeHidden()
  await page.setViewportSize(desktopSize)
  await page.getByRole('navigation').getByRole('link', {name:'追番'}).click()
  await search.fill('Demo 更新')
  const state = async () => (await page.request.get(api + 'state')).json()
  if (packaged) expect((await state()).app.version).toBe(packageVersion)
  const beforeReset = await state()
  const listed = await page.request.get(api + 'subs?limit=1')
  expect(listed.status()).toBe(200)
  expect(listed.headers()['cache-control']).toBe('no-store')
  expect(beforeReset.subs.length).toBeGreaterThan(1)
  const publicFields = ({ now, ...sub }) => {
    expect(now).toEqual(expect.any(Number))
    expect(sub).not.toHaveProperty('seen')
    return sub
  }
  expect((await listed.json()).subs.map(publicFields)).toEqual(beforeReset.subs.map(publicFields))
  let stateTag
  if (packaged) {
    const start = handled.length
    const snapshot = await page.request.get(api + 'state', { headers:{ 'Accept-Encoding':'gzip' } })
    expect(snapshot.status()).toBe(200)
    expect(snapshot.headers()['content-encoding']).toBe('gzip')
    expect(snapshot.headers().vary).toBe('Accept-Encoding')
    stateTag = snapshot.headers().etag
    expect(stateTag).toBeTruthy()
    const poll = await page.request.get(api + 'state', {
      headers:{ 'If-None-Match':stateTag, 'X-AniRSS-Poll':'1', 'Accept-Encoding':'identity' }
    })
    expect(poll.status()).toBe(304)
    expect(poll.headers().etag).toBe(stateTag)
    expect(poll.headers().vary).toBe('Accept-Encoding')
    expect((await poll.body()).length).toBe(0)
    for (const status of [200, 304]) {
      await expect.poll(() => handled.slice(start)).toContainEqual({ route:'/api/state', status })
    }
    for (const key of ['bases', 'paths']) {
      const response = await page.request.get(api + key)
      expect(response.status()).toBe(200)
      expect(await response.json()).toEqual({ [key]:beforeReset[key] })
    }
    const records = await page.request.get(api + 'downloads?limit=1', {headers:{'Accept-Encoding':'gzip'}})
    expect(records.status()).toBe(200)
    expect(records.headers()['content-encoding']).toBe('gzip')
    expect(records.headers().vary).toBe('Accept-Encoding')
    expect(beforeReset.downloads.length).toBeGreaterThan(0)
    expect(await records.json()).toEqual({ downloads:beforeReset.downloads.slice(0, 1) })
    const status = await page.request.get(api + 'qb/status?force=true')
    expect(status.status()).toBe(200)
    expect(typeof (await status.json()).ok).toBe('boolean')
    for (const route of ['bases', 'paths', 'downloads', 'qb/status']) {
      await expect.poll(() => handled.slice(start)).toContainEqual({ route:'/api/' + route, status:200 })
    }
  }
  const target = beforeReset.subs.find(s => s.name === 'Demo 更新')
  const other = beforeReset.subs.find(s => s.id !== target.id)
  expect(target.seenCount).toBeGreaterThan(0)
  await button('编辑').click()
  await page.getByLabel('清空已见记录').check()
  await button('取消').click()
  await button('编辑').click()
  await expect(page.getByLabel('清空已见记录')).not.toBeChecked()
  expect((await state()).subs.find(s => s.id === target.id).seenCount).toBe(target.seenCount)
  await page.getByLabel('清空已见记录').check()
  await button('保存修改').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const afterReset = await state()
  if (packaged) {
    const refreshed = await page.request.get(api + 'state', {
      headers:{ 'If-None-Match':stateTag, 'Accept-Encoding':'identity' }
    })
    expect(refreshed.status()).toBe(200)
    expect(refreshed.headers().etag).toBeTruthy()
    expect(refreshed.headers().etag).not.toBe(stateTag)
    expect(refreshed.headers()['content-encoding']).toBeUndefined()
    expect((await refreshed.json()).subs.find(s => s.id === target.id).seenCount).toBe(0)
  }
  expect(afterReset.subs.find(s => s.id === target.id).seenCount).toBe(0)
  expect(afterReset.subs.find(s => s.id === other.id).seenCount).toBe(other.seenCount)
  expect(afterReset.downloads.length).toBe(beforeReset.downloads.length)
  await page.getByRole('article').filter({hasText:'Demo 更新'}).getByLabel('预览').click()
  await expect(episode.getByRole('button',{name:'下载',exact:true})).toBeVisible()
  await button('关闭').click()
  expect(submitted).toHaveLength(1)
  torrentPresent = false
  rejectAdd = true
  await page.getByRole('article').filter({hasText:'Demo 更新'}).getByLabel('预览').click()
  await downloadEpisode('下载', 'failed')
  await expect(page.getByRole('dialog')).toContainText('415')
  await button('关闭').click()
  await downloadsLink.click()
  await page.getByRole('button',{name:/^失败/}).click()
  await expect(page.locator('.download-table')).toContainText('415')
  const retryStart = handled.length
  const retryFailedDownload = async (ok, status) => {
    const response = page.waitForResponse(r => r.url().endsWith('/retry') && r.request().method() === 'POST')
    await button('重试').click()
    const result = await response
    expect(result.status()).toBe(200)
    const body = await result.json()
    expect(body).toMatchObject({ ok, record:{ status } })
    return body.record
  }
  const rejectedRetry = await retryFailedDownload(false, 'failed')
  expect(rejectedRetry.error).toContain('415')
  expect(submitted).toHaveLength(1)
  rejectAdd = false
  const successfulRetry = await retryFailedDownload(true, 'ok')
  expect(successfulRetry.id).toBe(rejectedRetry.id)
  expect(successfulRetry.error).toBe('')
  if (packaged) await expect.poll(() => handled.slice(retryStart).filter(e => e.route === '/api/downloads/:id/retry')
    .map(e => e.status)).toEqual([200, 200])
  await expect(page.getByText('已重新提交到 qBittorrent')).toBeVisible()
  expect(submitted).toHaveLength(2)
  await button('查看全部').click()
  const allowStart = handled.length
  const allowResponse = page.waitForResponse(r => r.url().endsWith('/allow-redownload') && r.request().method() === 'POST')
  await button('允许重下').click()
  const allowed = await allowResponse
  expect(allowed.status()).toBe(200)
  expect(await allowed.json()).toMatchObject({ ok:true, record:{ id:successfulRetry.id, dedupe:false } })
  if (packaged) await expect.poll(() => handled.slice(allowStart)).toContainEqual({ route:'/api/downloads/:id/allow-redownload', status:200 })
  await expect(page.getByText(/已允许重新下载该条目/)).toBeVisible()
  await page.reload()
  await expect(page.locator('.download-table')).toBeVisible()
  await expect(button('允许重下')).toHaveCount(0)
  torrentPresent = false
  await page.getByRole('navigation').getByRole('link',{name:'追番'}).click()
  await search.fill('Demo 更新')
  await button('立即检查并下载').click()
  await expect(page.getByText(/检查完成，新增 .*提交 1 条/)).toBeVisible()
  expect(submitted).toHaveLength(3)
  await button('关闭检查提示').click()
  // 编辑表单使用 resetSeen，单独验证独立 reset 接口。
  {
    const start = handled.length
    const before = await state()
    expect(before.subs.find(s => s.id === target.id).seenCount).toBeGreaterThan(0)
    const token = (await (await page.request.get(api + 'auth/status')).json()).csrfToken
    const response = await page.request.post(api + 'subs/' + target.id + '/reset', {
      headers:{ 'X-CSRF-Token':token, 'Content-Type':'application/json' }, data:'{'
    })
    expect(response.status()).toBe(200)
    const result = await response.json()
    expect(result).toMatchObject({ ok:true, sub:{ id:target.id, seenCount:0 } })
    expect(result.sub.clearedRecords).toBeGreaterThan(0)
    const after = await state()
    expect(after.subs.find(s => s.id === target.id).seenCount).toBe(0)
    expect(after.subs.find(s => s.id === other.id).seenCount).toBe(before.subs.find(s => s.id === other.id).seenCount)
    expect(after.downloads.map(d => d.id)).toEqual(before.downloads.map(d => d.id))
    if (packaged) await expect.poll(() => handled.slice(start)).toContainEqual({ route:'/api/subs/:id/reset', status:200 })
  }
  await page.getByRole('link', {name:'设置'}).click()
  const failureStart = handled.length
  await connForm.getByLabel('清除已保存密码').check()
  await button('测试连接').click()
  await expect(connForm.getByRole('alert')).toContainText('登录失败')
  if (packaged) {
    await expect.poll(() => handled.slice(failureStart)).toContainEqual({ route:'/api/qb/test', status:502 })
  }
  await saveQb()
  await expect(connForm.getByLabel('清除已保存密码')).toHaveCount(0)
  await expect(page.locator('header .status-pill')).toHaveText('未验证')
  const proxyForm = page.locator('#proxy-form')
  const enabled = proxyForm.getByLabel('启用网络代理')
  const protocol = proxyForm.getByLabel('代理类型')
  const secret = proxyForm.getByLabel('代理密码', {exact:true})
  const saveProxy = async (expected = '代理设置已保存') => {
    const start = handled.length
    await button('保存代理').click()
    await expect(proxyForm.getByRole('status')).toHaveText(expected)
    if (packaged) {
      await expect.poll(() => handled.slice(start).filter(item => item.route === '/api/proxy')
        .map(item => item.status)).toEqual([200])
    }
    await page.reload()
    await expect(proxyForm.getByLabel('代理主机')).toHaveValue('127.0.0.1')
    await expect(secret).toHaveValue('')
  }
  await enabled.check()
  await button('保存代理').click()
  await expect(proxyForm.locator('input:invalid')).toHaveCount(2)
  await proxyForm.getByLabel('代理主机').fill('127.0.0.1')
  await page.route(api + 'proxy/test', route => {
    const body = route.request().postDataJSON()
    return route.continue({ postData: JSON.stringify({ ...body, url: 'http://proxy-test.invalid/' }) })
  })
  const testProxy = async (success = true) => {
    const start = handled.length
    const response = page.waitForResponse(res => res.url() === api + 'proxy/test' && res.request().method() === 'POST')
    await button('测试访问').click()
    const res = await response
    expect(res.status()).toBe(200)
    const result = await res.json()
    expect(JSON.stringify(result).includes(proxySecret)).toBeFalsy()
    expect(result.proxy).not.toHaveProperty('password')
    expect(result.ok).toBe(success)
    expect(result.status).toBe(success ? 200 : 0)
    expect(result.bytes).toBe(success ? 2 : 0)
    if (success) {
      expect(result.finalUrl).toBe('http://proxy-test.invalid/')
      expect(result.error).toBe('')
      await expect(proxyForm.getByRole('status')).toContainText('HTTP 200')
    } else {
      expect(result.error).toBeTruthy()
      await expect(proxyForm.getByRole('alert')).toContainText('访问失败')
    }
    if (packaged) {
      await expect.poll(() => handled.slice(start).filter(item => item.route === '/api/proxy/test')
        .map(item => item.status)).toEqual([200])
    }
  }
  await proxyForm.getByLabel('代理端口').fill(String(httpProxy.address().port))
  await proxyForm.getByLabel('代理用户名').fill('proxy-user')
  const scopes = proxyForm.getByRole('group', { name:'代理作用范围' })
  const checkedScopes = scopes.locator('input:checked')
  await expect(checkedScopes).toHaveCount(7)
  const viewport = page.viewportSize()
  await page.setViewportSize({ width:375, height:812 })
  expect(await scopes.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)).toBe(true)
  await page.setViewportSize(viewport)
  await scopes.getByRole('button', { name:'取消全选' }).click()
  await expect(checkedScopes).toHaveCount(0)
  await secret.fill(proxySecret)
  await testProxy()
  await saveProxy()
  await expect(enabled).toBeChecked()
  await expect(checkedScopes).toHaveCount(0)
  const checkScope = async title => {
    const { csrfToken } = await (await page.request.get(api + 'auth/status')).json()
    const response = await page.request.post(api + 'preview', {
      headers:{ 'X-CSRF-Token':csrfToken }, data:{ url:base.url + '/scope-preview' }
    })
    expect(response.status()).toBe(200)
    expect((await response.json()).feedTitle).toBe(title)
  }
  await checkScope('Demo')
  await scopes.getByLabel('图片资源').check()
  await saveProxy()
  await expect(scopes.getByLabel('图片资源')).toBeChecked()
  await checkScope('Demo')
  await scopes.getByLabel('图片资源').uncheck()
  await scopes.getByLabel('RSS 订阅').check()
  await saveProxy()
  await expect(checkedScopes).toHaveCount(1)
  await checkScope('Proxied')
  await scopes.getByRole('button', { name:'全选', exact:true }).click()
  await expect(checkedScopes).toHaveCount(7)
  await proxyForm.getByRole('button', { name:'还原', exact:true }).click()
  await expect(checkedScopes).toHaveCount(1)
  await proxyForm.getByLabel('直连地址').fill('127.0.0.1')
  await saveProxy()
  await checkScope('Demo')
  await proxyForm.getByLabel('直连地址').fill('localhost, .lan')
  await saveProxy()
  await expect(proxyForm.getByLabel('直连地址')).toHaveValue('localhost, .lan')
  await expect(proxyForm.getByLabel('清除已存代理密码')).toBeVisible()
  await testProxy()
  await proxyForm.getByLabel('清除已存代理密码').check()
  await testProxy(false)
  expect((await page.locator('body').innerText()).includes(proxySecret)).toBeFalsy()
  await proxyForm.getByRole('button', { name: '还原', exact: true }).click()
  await protocol.selectOption('socks5')
  await proxyForm.getByLabel('代理端口').fill(String(socks.address().port))
  await testProxy()
  await saveProxy('代理目标已变更，旧密码已清除')
  await expect(protocol).toHaveValue('socks5')
  await expect(proxyForm.getByLabel('清除已存代理密码')).toHaveCount(0)
  await enabled.uncheck()
  await saveProxy()
  await expect(enabled).not.toBeChecked()
  await page.getByRole('link', {name:'站点与媒体库', exact:true}).click()
  await title('内置站点')
  const paths = page.locator('.preset-item')
  await checkEscape(button('新增'))
  // Native dialogs must preserve the old explicit-dismissal behavior, including
  // a clean backdrop click but not a gesture starting within the panel.
  await button('新增').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.waitForTimeout(300)
  const cleanDialog = await page.getByRole('dialog').elementHandle()
  const dialogBox = await cleanDialog.boundingBox()
  await page.mouse.click(dialogBox.x + 9, dialogBox.y + 13)
  await expect(page.getByRole('dialog')).toBeVisible()
  const pathName = page.locator('#path-name')
  const inputBox = await pathName.boundingBox()
  await page.mouse.move(inputBox.x + 8, inputBox.y + 8)
  await page.mouse.down()
  await page.mouse.move(3, 3)
  await page.mouse.up()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.mouse.click(3, 3)
  expect(await cleanDialog.evaluate(el => !el.isConnected || !el.open)).toBe(true)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button('新增')).toBeFocused()
  await cleanDialog.dispose()
  await button('新增').click()
  await pathName.fill('不应误关的草稿')
  await page.waitForTimeout(300)
  await page.mouse.click(3, 3)
  await expect(pathName).toHaveValue('不应误关的草稿')
  await expect(page.getByText('表单已填写', {exact:false})).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await button('取消').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button('新增')).toBeFocused()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const addPathStart = handled.length
  for (const root of [join(dir, 'one'), join(dir, 'two')]) {
    await button('新增').click()
    await page.locator('#path-name').fill('动画')
    await page.locator('#path-root').fill(root)
    await button('添加预设').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await expect(paths.filter({hasText:'动画'})).toHaveCount(2)
  if (packaged) {
    await expect.poll(() => handled.slice(addPathStart).filter(item => item.route === '/api/paths' && item.status === 201))
      .toHaveLength(2)
  }
  const editPathStart = handled.length
  const second = paths.filter({hasText:/two|动画二/})
  await second.getByTitle('编辑').click()
  await page.locator('#path-name').fill('动画二')
  await page.locator('#path-layout').fill('')
  await button('插入系列目录名').click()
  await page.keyboard.type('/S')
  await button('插入季号').click()
  await expect(page.locator('#path-layout')).toHaveValue('${series}/S${season}')
  await page.locator('#path-layout').fill('')
  await page.locator('#path-root').fill(dir)
  await button('保存修改').click()
  await expect(paths.filter({hasText:'动画二'})).toContainText('动画二')
  await page.reload()
  await expect(second).toContainText('直接使用目录')
  await second.getByTitle('检查媒体库目录').click()
  await expect(second).toContainText('根目录可写')
  await second.getByTitle('删除').click()
  await button('取消').click()
  await second.getByTitle('删除').click()
  await button('删除预设').click()
  await expect(second).toHaveCount(0)
  if (packaged) {
    await expect.poll(() => handled.slice(editPathStart).filter(item => item.route === '/api/paths/:id')
      .map(item => item.status)).toEqual([200, 200])
  }
  await expect(paths.filter({hasText:'one'})).toHaveCount(1)
  const qbPath = paths.filter({hasText:'qB 默认'})
  const defaultStart = handled.length
  await qbPath.getByTitle('设为默认下载目录').click()
  await expect(qbPath).toContainText('默认下载')
  const firstPath = paths.filter({hasText:'one'})
  await firstPath.getByTitle('检查媒体库目录').click()
  await expect(firstPath).toContainText('根目录不存在或不可访问')
  await firstPath.getByTitle('设为默认下载目录').click()
  await expect(firstPath).toContainText('默认下载')
  await page.reload()
  await expect(firstPath).toContainText('默认下载')
  await expect(qbPath).not.toContainText('默认下载')
  await firstPath.getByTitle('取消默认下载目录').click()
  await expect(firstPath).not.toContainText('默认下载')
  await firstPath.getByTitle('设为默认下载目录').click()
  await expect(firstPath).toContainText('默认下载')
  if (packaged) {
    await expect.poll(() => handled.slice(defaultStart).filter(item => item.route === '/api/paths/default-download')
      .map(item => item.status)).toEqual([200, 200, 200, 200])
  }
  const siteRow = name => page.getByRole('article').filter({has:page.getByRole('heading', {name, exact:true})})
  await expect(siteRow('蜜柑计划')).toContainText('https://mikanime.tv')
  await expect(siteRow('蜜柑计划(境外)')).toContainText('境外线路')
  await expect(siteRow('本地站点')).toContainText('2 个追番')
  await page.getByRole('main').getByRole('link', {name:'追番'}).click()
  await button('新增追番').click()
  const library = page.getByLabel('媒体库预设')
  await expect(library.locator('option:checked')).toHaveText('动画')
  await page.getByLabel('追番名称').fill('A:B')
  await page.locator('#f-savepath').fill('/demo/${name}')
  await expect(page.locator('.library-path-preview code')).toHaveText('/demo/A_B')
  await page.locator('#f-savepath').fill('')
  await page.getByLabel('系列目录名').fill('测试系列')
  await page.getByLabel('季号').fill('2')
  await expect(page.locator('.library-path-preview code')).toHaveText(join(dir, 'one', '测试系列', 'Season 2'))
  const source = page.getByLabel('订阅来源')
  await source.selectOption('b_mikan_overseas')
  await expect(source).toHaveValue('b_mikan_overseas')
  await button('取消').click()
  await page.getByRole('link', {name:'站点与媒体库', exact:true}).click()
  await expect(siteRow('本地站点')).toContainText('2 个追番')
  await page.getByRole('main').getByRole('link', {name:'追番'}).click()
  await search.fill('Demo 更新')
  await button('编辑').click()
  await library.selectOption({label:'动画'})
  await page.getByLabel('系列目录名').fill('测试系列')
  await page.getByLabel('季号').fill('3')
  await page.getByLabel('分类').fill('anime')
  await page.getByLabel('标签').fill('rss,1080p')
  await button('保存修改').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await search.fill('Demo 更新')
  await button('编辑').click()
  await expect(library.locator('option:checked')).toHaveText('动画')
  await expect(page.getByLabel('系列目录名')).toHaveValue('测试系列')
  await expect(page.getByLabel('季号')).toHaveValue('3')
  await page.getByLabel('追番名称').fill('Demo 更新二')
  await button('保存修改').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await search.fill('Demo 更新二')
  await button('编辑').click()
  await expect(page.getByLabel('分类')).toHaveValue('anime')
  await expect(page.getByLabel('标签')).toHaveValue('rss,1080p')
  await expect(page.getByLabel('系列目录名')).toHaveValue('测试系列')
  await expect(page.getByLabel('季号')).toHaveValue('3')
  await button('取消').click()
  await page.getByRole('link', {name:'站点与媒体库', exact:true}).click()
  await firstPath.getByTitle('删除').click()
  await button('删除预设').click()
  await expect(page.getByRole('dialog')).toContainText('还有追番正在使用这个媒体库')
  await button('取消').click()
  await page.getByRole('main').getByRole('link', {name:'追番'}).click()
  await search.fill('Demo 更新二')
  await checkEscape(button('删除追番'))
  await button('删除追番').click()
  await expect(page.getByRole('dialog')).toContainText('Demo 更新二')
  await button('取消').click()
  await button('删除追番').click()
  {
    const start = handled.length
    await page.getByRole('dialog').getByRole('button', {name:'删除追番'}).click()
    if (packaged) await expect.poll(() => handled.slice(start)).toContainEqual({ route:'/api/subs/:id', status:200 })
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await title('星空纪行')
  await expect(page.getByText('Demo 更新二')).toHaveCount(0)
  await downloadsLink.click()
  const historyBefore = (await (await page.request.get(api + 'downloads?limit=1000')).json()).downloads
  expect(historyBefore.length).toBeGreaterThan(0)
  const seenCounts = async () => (await (await page.request.get(api + 'subs')).json()).subs.map(s => [s.id, s.seenCount])
  const seenBefore = await seenCounts()
  const clearStart = handled.length
  await checkEscape(button('清空记录'))
  await button('清空记录').click()
  await expect(page.getByRole('dialog')).toContainText('不再参与去重')
  await button('取消').click()
  await expect(page.locator('.download-table')).toContainText('Demo 1080p')
  await button('清空记录').click()
  const clearResponse = page.waitForResponse(r => r.url() === api + 'downloads' && r.request().method() === 'DELETE')
  await page.getByRole('dialog').getByRole('button',{name:'清空记录'}).click()
  const cleared = await clearResponse
  expect(cleared.status()).toBe(200)
  expect(await cleared.json()).toEqual({ ok:true, cleared:historyBefore.length })
  if (packaged) await expect.poll(() => handled.slice(clearStart).filter(e => e.route === '/api/downloads')
    .map(e => e.status)).toEqual([200])
  expect(await seenCounts()).toEqual(seenBefore)
  await title('还没有下载记录')
  await page.reload()
  await title('还没有下载记录')
  expect(torrentPresent).toBe(true)
  expect(submitted).toHaveLength(3)

  // EX-001～005 & UI-005
  await page.getByRole('link', { name: '设置' }).click()
  await qbPassword.fill(qbSecret)
  await saveQb()
  await testQb()
  // UI-004：真实后端按不同检查间隔排期，下载器拒绝最后一条。
  const overviewIds = []
  const overviewHeaders = { 'X-CSRF-Token': (await (await page.request.get(api + 'auth/status')).json()).csrfToken }
  for (const minutes of [40, 60, 20, 50, 10, 30, 5]) {
    rejectAdd = minutes === 5
    const created = await page.request.post(api + 'subs', {
      headers: overviewHeaders,
      data: { name: '排期 ' + minutes, url: base.url + '/overview-feed?id=' + minutes,
        intervalMin: minutes, enabled: !rejectAdd, downloadExisting: true, fetchMeta: false }
    })
    expect(created.ok()).toBeTruthy()
    overviewIds.push((await created.json()).sub.id)
  }
  rejectAdd = false
  await page.getByRole('navigation').getByRole('link', {name:'总览'}).click()
  await page.reload()
  await expect(page.locator('.stat-value')).toHaveText(['8','0','6','1'])
  await expect(page.locator('.next-name')).toHaveText(['排期 10','排期 20','排期 30','排期 40','排期 50'])
  const recentRows = page.locator('.recent-table tbody tr')
  await expect(recentRows.locator('.t-title')).toHaveText([5,30,10,50,20,60].map(id => '第 ' + id + ' 集 Overview ' + id))
  await expect(recentRows.first().locator('.badge')).toHaveText('失败')
  await expect(recentRows.last().locator('.badge')).toHaveText('已提交')
  for (const id of overviewIds) {
    expect((await page.request.delete(api + 'subs/' + id, { headers: overviewHeaders })).ok()).toBeTruthy()
  }
  await page.reload()
  await expect(page.getByText('暂无启用的追番')).toBeVisible()
  await Promise.all([
    page.waitForRequest(api + 'state', {timeout: 3000}),
    page.waitForRequest(api + 'qb/status', {timeout: 3000}),
    page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  ])
  const hashA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  const hashB = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
  await page.getByRole('navigation').getByRole('link', { name: '补番' }).click()
  await title('补番')
  const extrasStart = handled.length
  const extraHeaders = { 'X-CSRF-Token': (await (await page.request.get(api + 'auth/status')).json()).csrfToken }
  const extraStatus = await page.request.post(api + 'extras/status', { headers:extraHeaders, data:'{' })
  expect(extraStatus.status()).toBe(200)
  expect(await extraStatus.json()).toMatchObject({ ok:true, extras:[], missing:0 })
  const extraLimit = await page.request.post(api + 'extras/preview-paths', {
    headers:extraHeaders, data:{ entries:Array(301).fill({}) }
  })
  expect(extraLimit.status()).toBe(400)
  expect((await extraLimit.json()).error).toContain('300')
  async function revisitExtras() {
    await page.evaluate(() => { location.hash = '#/subs' })
    await expect(page.locator('#x-magnets')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '补番', exact: true })).toHaveCount(0)
    await page.evaluate(() => { location.hash = '#/extras' })
    await title('补番')
  }
  const compose = page.locator('dialog.extra-compose')
  await button('新增补番').click()
  await expect(compose).toBeVisible()
  await expect(async () => {
    await page.mouse.click(3, 3)
    await expect(compose).toHaveCount(0, {timeout: 200})
  }).toPass({timeout: 2500})
  await button('新增补番').click()
  await page.locator('#x-magnets').fill('magnet:?xt=urn:btih:' + hashA)
  const taskName = page.locator('#f-name')
  const pathPreview = page.locator('#x-library-preview')
  await expect(pathPreview.locator('section')).toHaveCount(1)
  await expect(pathPreview).toHaveAttribute('aria-busy', 'false')
  await taskName.focus()
  await compose.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  const nameTop = (await taskName.boundingBox()).y
  await taskName.dispatchEvent('compositionstart')
  await taskName.pressSequentially('qie')
  await expect(pathPreview).toHaveAttribute('aria-busy', 'false')
  const previewPattern = '**/api/extras/preview-paths'
  let releasePreview
  const gate = new Promise(resolve => { releasePreview = resolve })
  await page.route(previewPattern, async route => { await gate; await route.continue() }, { times: 1 })
  const pendingPreview = page.waitForRequest(previewPattern)
  await taskName.dispatchEvent('compositionend')
  await pendingPreview
  await expect(pathPreview).toHaveAttribute('aria-busy', 'true')
  await expect(pathPreview.locator('section')).toHaveCount(1)
  expect((await taskName.boundingBox()).y).toBe(nameTop)
  releasePreview()
  await expect(pathPreview).toHaveAttribute('aria-busy', 'false')
  await taskName.fill('切页测试')
  await page.locator('#extra-download-options > summary').click()
  await page.locator('#x-category').fill('draft')
  // Exercise the edited form after the 250 ms accidental-click guard expires.
  await page.waitForTimeout(300)
  await page.mouse.click(3, 3)
  await expect(compose).toBeVisible()
  await revisitExtras()
  await expect(compose).toHaveCount(0)
  await button('新增补番').click()
  await expect(page.locator('#x-category')).toBeVisible()
  await expect(page.locator('#x-category')).toHaveValue('draft')
  await expect(page.locator('#f-name')).toHaveValue('切页测试')
  await expect(page.locator('#x-magnets')).toHaveValue('magnet:?xt=urn:btih:' + hashA)
  await page.mouse.click(3, 3)
  await expect(compose).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(compose).toHaveCount(0)
  await expect(button('新增补番')).toBeFocused()
  await button('新增补番').click()
  await expect(page.locator('#f-name')).toHaveValue('切页测试')
  for (const selector of ['#f-name', '#x-magnets', '#x-category']) await page.locator(selector).fill('')
  await revisitExtras()
  await button('新增补番').click()
  for (const selector of ['#f-name', '#x-magnets', '#x-category']) await expect(page.locator(selector)).toHaveValue('')
  await page.locator('#x-magnets').fill(`magnet:?xt=urn:btih:${hashA}&dn=%E8%A1%A5%E7%95%AA%E7%94%B2\nmagnet:?xt=urn:btih:${hashB}&dn=%E8%A1%A5%E7%95%AA%E4%B9%99`)
  await page.locator('#extra-library-options > summary').click()
  await page.locator('#x-library').selectOption({ label: '动画' })
  await expect(page.locator('#x-library-preview')).toContainText('补番甲')
  await expect(page.locator('#x-library-preview')).toContainText('补番乙')
  await expect(page.locator('#x-library-preview')).toContainText(join(dir, 'one'))
  const extraBody = compose.locator('.modal-body')
  await expect.poll(() => extraBody.evaluate(el => {
    el.scrollTop = el.scrollHeight
    return el.scrollTop
  })).toBeGreaterThan(0)
  await expect(compose.locator('.modal-foot')).toBeInViewport({ ratio: 1 })
  await page.getByLabel('第 2 个任务的季号').fill('7')
  await page.route('**/api/extras', route => route.request().postData()?.includes(hashB)
    ? route.fulfill({status:409,json:{error:'模拟单项失败'}}) : route.continue())
  await button('添加下载').click()
  await expect(page.getByRole('dialog')).toContainText('模拟单项失败')
  await page.unroute('**/api/extras')
  await expect(page.locator('#h-season')).toHaveValue('7')
  await expect(page.locator('#x-magnets')).not.toHaveValue(new RegExp(hashA))
  await expect(page.locator('#x-library-preview')).toContainText('Season 7')
  await button('添加下载').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.extra-card')).toHaveCount(2)
  {
    const listed = await page.request.get(api + 'extras?limit=1')
    expect(listed.status()).toBe(200)
    const { extras } = await listed.json()
    expect(extras).toHaveLength(2)
    expect(extras.map(item => item.id)).toEqual((await state()).extras.map(item => item.id))
    if (packaged) {
      for (const route of ['/api/extras', '/api/extras/status', '/api/extras/preview-paths']) {
        await expect.poll(() => handled.slice(extrasStart)).toContainEqual({ route, status:200 })
      }
    }
  }
  await button('新增补番').click()
  await page.locator('#extra-download-options > summary').click()
  await page.locator('#x-download-library').selectOption('')
  await page.locator('#f-name').fill('..测试:目录...')
  await page.locator('#f-savepath').fill('/demo/{{ name }}')
  await expect(page.locator('#x-library-preview')).toContainText('/demo/测试_目录')
  await page.locator('#f-name').fill('')
  await page.locator('#x-magnets').fill(`magnet:?xt=urn:btih:${hashA}&dn=Alpha\nmagnet:?xt=urn:btih:${hashB}&dn=Beta`)
  for (const name of ['Alpha', 'Beta']) await expect(page.locator('#x-library-preview')).toContainText('/demo/' + name)
  await page.locator('#f-savepath').fill('/demo')
  for (const name of ['Alpha', 'Beta']) await expect(page.locator('#x-library-preview')).toContainText('/demo/' + name)
  await page.locator('#x-download-folder').fill('自定义')
  await expect(page.locator('#x-library-preview')).toContainText('/demo/自定义')
  await page.locator('#x-download-folder').fill('')
  await page.locator('#x-magnets').fill('')
  await checkFileAlignment('#x-files')
  await page.locator('#x-files').dispatchEvent('cancel', { bubbles: true, cancelable: false })
  await expect(page.locator('#x-files')).toBeVisible()
  await page.locator('#x-files').setInputFiles({ name: 'broken.torrent', mimeType: 'application/x-bittorrent', buffer: Buffer.from('not-a-torrent') })
  await button('添加下载').click()
  await expect(page.getByRole('dialog')).toContainText('有 1 个失败：broken')
  await expect(page.getByRole('dialog')).toContainText('种子文件解析失败')
  const tooLarge = await page.request.post(api + 'extras/upload', {
    headers:extraHeaders, data:{ fileBase64:Buffer.alloc(8 * 1024 * 1024 + 1).toString('base64') }
  })
  expect(tooLarge.status()).toBe(400)
  expect((await tooLarge.json()).code).toBe('FILE_TOO_LARGE')
  const validTorrent = Buffer.from('d4:infod6:lengthi1024e4:name10:demo01.mkv12:piece lengthi16384e6:pieces20:01234567890123456789ee')
  await page.locator('#x-files').setInputFiles({ name: 'valid.torrent', mimeType: 'application/x-bittorrent', buffer: validTorrent })
  await pollAfterBaseChange(true)
  const selectedTorrent = await page.locator('#x-files').evaluate(async input => Promise.all([...input.files].map(async file => ({
    name:file.name, bytes:[...new Uint8Array(await file.arrayBuffer())]
  }))))
  expect(selectedTorrent).toEqual([{name:'valid.torrent', bytes:[...validTorrent]}])
  await button('添加下载').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.extra-card')).toHaveCount(3)
  if (packaged) {
    await expect.poll(() => handled.slice(extrasStart).filter(item => item.route === '/api/extras/upload')
      .map(item => item.status)).toEqual([400, 400, 201])
    await expect.poll(() => handled.slice(extrasStart).filter(item => item.route === '/api/extras' && item.status === 201)).toHaveLength(2)
  }
  expect((await state()).extras.some(item => item.savePath === '/demo/valid')).toBeTruthy()
  const details = page.locator('.extra-card-details').first()
  await details.locator('summary').first().click()
  await expect(details).toHaveJSProperty('open', true)
  const cardViewport = page.viewportSize()
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await expect.poll(() => page.locator('.extra-card').evaluateAll(cards =>
      cards.every(card => card.scrollWidth <= card.clientWidth &&
        card.querySelector('h3').getBoundingClientRect().right <= card.querySelector('summary').getBoundingClientRect().left)
    )).toBe(true)
    if (process.env.EXTRA_SCREENSHOTS) await page.locator('.extra-records').screenshot({path: join(process.env.EXTRA_SCREENSHOTS, 'cards-' + width + '.png')})
  }
  await page.setViewportSize(cardViewport)
  await revisitExtras()
  await expect(details).toHaveJSProperty('open', true)
  await details.locator('summary').first().click()
  extraTorrents.set(hashA, { hash: hashA, name: '补番甲 S01', state: 'downloading', progress: 0.45, dlspeed: 2097152, eta: 120, size: 1073741824, save_path: join(dir, 'one') })
  extraTorrents.set(hashB, { hash: hashB, name: '补番乙 S02', state: 'uploading', progress: 1, dlspeed: 0, eta: 0, size: 2147483648, save_path: join(dir, 'one') })
  await button('刷新状态').click()
  await expect(page.locator('.extra-card').filter({ hasText: '补番甲' })).toContainText('45%')
  await expect(page.locator('.extra-card').filter({ hasText: '补番甲' })).toContainText('2.0 MB/s')
  await expect(page.locator('.extra-card').filter({ hasText: '补番乙' })).toContainText('做种中')
  await page.getByRole('button', { name: /^进行中/ }).click()
  await expect(page.locator('.extra-card')).toHaveCount(2)
  await page.getByRole('button', { name: /^历史记录/ }).click()
  await expect(page.locator('.extra-card')).toHaveCount(1)
  await expect(page.locator('.extra-card')).toContainText('补番乙')
  await page.locator('.filters').getByRole('button', { name: /^全部/ }).click()
  await expect(page.locator('.extra-card')).toHaveCount(3)
  const cardA = page.locator('.extra-card').filter({ hasText: '补番甲' })
  await cardA.locator('summary').click()
  await expect(cardA).toContainText('2 分')
  await expect(cardA.getByRole('button', { name: '复制磁力链接' })).toBeVisible()
  await checkEscape(cardA.getByRole('button', { name: '仅删除记录' }))
  await cardA.getByRole('button', { name: '仅删除记录' }).click()
  await expect(page.getByRole('dialog')).toContainText('qBittorrent 里的任务会保留')
  await button('删除记录').click()
  await expect(page.locator('.extra-card')).toHaveCount(2)
  expect(extraDeleted).toHaveLength(0)
  const cardB = page.locator('.extra-card').filter({ hasText: '补番乙' })
  // EX-006：全局入库设置与目录探测
  const hardlinkStart = handled.length
  const relativeProbe = await page.request.get(api + 'hardlink/probe?path=relative')
  expect(relativeProbe.status()).toBe(400)
  expect((await relativeProbe.json()).code).toBe('BAD_HARDLINK_DEST')
  const dlDir = join(dir, 'dl')
  const linkedRoot = join(dir, 'linked')
  await mkdir(dlDir, { recursive: true })
  await mkdir(linkedRoot, { recursive: true })
  await writeFile(join(dlDir, 'Show - 01.mkv'), 'video-payload')
  await checkEscape(button('全局入库设置'))
  await button('全局入库设置').click()
  await page.locator('#hl-default-dest').fill(linkedRoot)
  await button('检测目录').click()
  await expect(page.locator('#hl-probe-result')).toContainText('可写')
  await page.locator('#hl-default-dest').fill(join(linkedRoot, '${series}', 'Season ${season}'))
  await page.locator('#hl-rename-pattern').fill('${name} S${season}E${episode2}')
  await page.getByRole('dialog').getByRole('button', { name: '保存设置' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await button('全局入库设置').click()
  await expect(page.locator('#hl-rename-pattern')).toHaveValue('${name} S${season}E${episode2}')
  await button('取消').click()
  // EX-007：单任务入库规则修改与手动立即入库（重复执行不覆盖）
  // 保存规则后后台巡检也会自动入库。等首次手动请求发出时再让模拟下载完成。
  Object.assign(extraTorrents.get(hashB), { save_path: dlDir, state: 'downloading', progress: 0.95 })
  extraFiles.set(hashB, [{ name: 'Show - 01.mkv', size: 13 }])
  await button('刷新状态').click()
  await cardB.locator('summary').click()
  await checkEscape(cardB.getByRole('button', { name: '入库设置' }))
  await cardB.getByRole('button', { name: '入库设置' }).click()
  await page.locator('#eh-dest').fill(join(linkedRoot, '${series}', 'Season ${season}'))
  await page.locator('#eh-series').fill('补番乙系列')
  await page.locator('#eh-season').fill('2')
  await page.locator('#eh-episode-details summary').click()
  await page.locator('#eh-rename').check()
  await page.getByRole('dialog').getByRole('button', { name: '保存' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  if (!(await cardB.locator('details').evaluate(el => el.open))) await cardB.locator('summary').click()
  await page.route('**/api/extras/*/hardlink', async route => {
    expect(route.request().method()).toBe('POST')
    Object.assign(extraTorrents.get(hashB), { state: 'uploading', progress: 1 })
    await route.fallback()
  }, { times: 1 })
  await cardB.getByRole('button', { name: '立即入库' }).click()
  await expect(page.getByRole('status')).toContainText('新建 1 个')
  const linkedFiles = await readdir(join(linkedRoot, '补番乙系列', 'Season 2'))
  expect(linkedFiles).toEqual(['补番乙 S2E01.mkv'])
  await cardB.getByRole('button', { name: '立即入库' }).click()
  await expect(page.getByRole('status')).toContainText('1 个已存在')
  if (packaged) {
    const codes = route => handled.slice(hardlinkStart).filter(event => event.route === route).map(event => event.status)
    await expect.poll(() => codes('/api/hardlink/probe')).toEqual([400, 200])
    await expect.poll(() => codes('/api/hardlink')).toEqual([200])
    await expect.poll(() => codes('/api/extras/:id/hardlink')).toEqual([200, 200, 200])
  }
  // EX-008、EX-009：外挂字幕上传、链接抓取、中文名、单项删除与清空隔离
  const subtitleStart = handled.length
  const subtitleId = (await state()).extras.find(item => item.hash === hashB).id
  const subtitleApi = api + 'extras/' + encodeURIComponent(subtitleId) + '/subs'
  const tooManySubs = await page.request.post(subtitleApi + '/upload', {
    headers:extraHeaders, data:{ files:Array(21).fill({}), padding:'x'.repeat(2 * 1024 * 1024) }
  })
  expect(tooManySubs.status()).toBe(400)
  expect((await tooManySubs.json()).code).toBe('TOO_MANY_FILES')
  const invalidUrl = await page.request.post(subtitleApi + '/fetch', { headers:extraHeaders, data:{ url:'file:///invalid' } })
  expect(invalidUrl.status()).toBe(400)
  expect((await invalidUrl.json()).code).toBe('BAD_SUBS_URL')
  const cardValid = page.locator('.extra-card').filter({ hasText: 'valid' })
  await cardValid.locator('summary').click()
  await checkEscape(cardValid.getByRole('button', { name: /字幕管理/ }))
  await cardValid.getByRole('button', { name: /字幕管理/ }).click()
  await checkFileAlignment('#extra-subs-file')
  await page.locator('#extra-subs-file').dispatchEvent('cancel', { bubbles: true, cancelable: false })
  await expect(page.locator('#extra-subs-file')).toBeVisible()
  await page.locator('#extra-subs-file').setInputFiles({ name: '保留字幕01.ass', mimeType: 'text/plain', buffer: Buffer.from('[Script Info]\n') })
  await expect(page.locator('.subs-list')).toContainText('保留字幕01.ass')
  await button('关闭').click()
  await cardB.getByRole('button', { name: /字幕管理/ }).click()
  // bsdtar --format 7zip，包含一个 6 字节的 01.ass。
  const sevenZip = Buffer.from('N3q8ryccAAOAmn7ZEAAAAAAAAABkAAAAAAAAAJs+56cAOhlKzhwvU+Rbf//+tAAAAQQGAAEJEAAHCwEAASMDAQEFXQAAgAAMBgAICgHkTqoPAAAFAREPADAAMQAuAGEAcwBzAAAAFAoBALR+Sxaqk90BEgoBAPtqSxaqk90BEwoBALR+Sxaqk90BFQYBACCAtoEAAA==', 'base64')
  const labelField = page.locator('#extra-subs-label')
  await labelField.fill('错误..标识')
  await expect(page.locator('#extra-subs-file')).toBeDisabled()
  await expect(button('抓取')).toBeDisabled()
  await labelField.fill('星空组.V2')
  await expect(page.locator('#label-hint')).toContainText('01.星空组.V2.ass')
  await page.locator('#extra-subs-file').setInputFiles({ name: '字幕.7z', mimeType: 'application/x-7z-compressed', buffer: sevenZip })
  await expect(page.locator('.subs-list')).toContainText('01.ass')
  await expect(page.locator('.sub-label')).toHaveText('后缀 · 星空组.V2')
  await labelField.clear()
  await page.locator('#extra-subs-file').setInputFiles({ name: '损坏.7z', mimeType: 'application/octet-stream', buffer: sevenZip.subarray(0, 10) })
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('7z 文件损坏')
  await page.locator('#extra-subs-file').setInputFiles({ name: '中文第01集.ass', mimeType: 'text/plain', buffer: Buffer.from('[Script Info]\n') })
  await expect(page.locator('.subs-list')).toContainText('中文第01集.ass')
  await labelField.fill('链接组.修订版')
  await page.locator('#extra-subs-url').fill(`http://127.0.0.1:${rss.address().port}/subtitles/${encodeURIComponent('外挂简体02.srt')}`)
  await button('抓取').click()
  await expect(page.locator('.subs-list')).toContainText('外挂简体02.srt')
  await expect(page.locator('.sub-label')).toContainText(['链接组.修订版'])
  await page.getByRole('button', { name: '删除 中文第01集.ass' }).click()
  await expect(page.locator('.subs-list')).not.toContainText('中文第01集.ass')
  await expect(page.locator('.subs-list')).toContainText('外挂简体02.srt')
  await button('全部删除').click()
  const clearSubs = page.getByRole('dialog', { name: '清空字幕库' })
  await expect(clearSubs).toContainText('已经链接到媒体库的副本会保留')
  await clearSubs.getByRole('button', { name: '取消' }).click()
  await expect(page.locator('.subs-list')).toContainText('外挂简体02.srt')
  await button('全部删除').click()
  await clearSubs.getByRole('button', { name: '全部删除' }).click()
  await expect(page.locator('.subs-list')).toHaveCount(0)
  if (packaged) {
    const codes = suffix => handled.slice(subtitleStart).filter(e => e.route === '/api/extras/:id/subs' + suffix).map(e => e.status)
    await expect.poll(() => codes('/upload')).toEqual([400, 200, 200, 200, 200])
    await expect.poll(() => codes('/fetch')).toEqual([400, 200])
    await expect.poll(() => codes('')).toEqual([200, 200])
  }
  await button('关闭').click()
  await cardValid.getByRole('button', { name: /字幕管理/ }).click()
  await expect(page.locator('.subs-list')).toContainText('保留字幕01.ass')
  await button('关闭').click()

  if (!(await cardB.locator('details').evaluate(el => el.open))) await cardB.locator('summary').click()
  await cardB.getByRole('button', { name: '删除任务和文件' }).click()
  await expect(page.getByRole('dialog')).toContainText('包含已下载文件')
  await page.getByRole('dialog').getByRole('button', { name: '删除任务和文件' }).click()
  await expect(page.locator('.extra-card')).toHaveCount(1)
  expect(extraDeleted).toEqual([{ hashes: hashB, deleteFiles: 'true' }])
  if (packaged) await expect.poll(() => handled.slice(extrasStart).filter(item => item.route === '/api/extras/:id' && item.status === 200)).toHaveLength(2)
  await page.getByRole('navigation').getByRole('link', { name: '总览' }).click()
  await title('总览')
  await expect(page.locator('#overview-qb-card')).toContainText('v5.0')
  await expect(page.locator('#overview-qb-card')).toContainText('2.0 MB/s')
  await expect(page.locator('header .status-pill')).toHaveText('qB v5.0')
  await expect(page.locator('.side-conn small')).toContainText('2.0 MB/s')
  await page.setViewportSize({width:320,height:800})
  await expect(page.locator('header .status-pill')).toBeVisible()
  expect(await page.locator('.topbar-right').evaluate(el => el.clientHeight)).toBeLessThanOrEqual(42)
  await page.setViewportSize(originalViewport)
  await expect(page.locator('#overview-qb-card')).toContainText('补番甲 S01')
  await expect(page.getByLabel('最近补番')).toContainText('valid')
  await page.route(url => url.pathname.endsWith('/api/qb/status'), route =>
    route.fulfill({ json: {ok:true, version:'v5.0.4-release-2026.12', active:[]} }), { times:1 })
  await page.setViewportSize({width:320,height:800})
  await button('刷新数据').click()
  await expect(page.locator('header .status-pill')).toHaveText('qB v5.0.4-release-2026.12')
  expect(await page.locator('.topbar-right').evaluate(el =>
    el.clientHeight <= 42 && el.scrollWidth <= el.clientWidth)).toBeTruthy()
  await page.setViewportSize(originalViewport)
  let failQbStatus = true
  await page.route(url => url.pathname.endsWith('/api/qb/status'), route => {
    if (!failQbStatus) return route.continue()
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: '连接超时' }) })
  })
  await button('刷新数据').click()
  await expect(page.locator('#overview-qb-card')).toContainText('连接异常')
  await expect(page.locator('#overview-qb-card')).toContainText('连接超时')
  await expect(page.locator('header .status-pill .dot')).toHaveClass(/red/)
  await expect(page.locator('.side-conn small')).toContainText('连接异常')
  failQbStatus = false

  // MEDIA-001～005：本地媒体库整理工具
  const mediaSrc = join(dir, 'media-src')
  const mediaDest = join(dir, 'media-dest')
  await mkdir(mediaSrc, { recursive: true })
  await mkdir(mediaDest, { recursive: true })
  await writeFile(join(mediaSrc, 'Show - 01.mkv'), 'ep1-video')
  await writeFile(join(mediaSrc, 'Show - 02.mkv'), 'ep2-video')
  await page.getByRole('navigation').getByRole('link', { name: '管理媒体库' }).click()
  await title('管理媒体库')
  const defaultSelect = page.locator('#media-default-download')
  await defaultSelect.selectOption({ label: 'qB 默认' })
  const mediaRefresh = page.waitForResponse(r => r.url() === api + 'state' && !r.request().headers()['x-anirss-poll'])
  await button('刷新数据').click()
  await mediaRefresh
  await expect(page.locator('header .status-pill')).toHaveText('qB v5.0')
  await expect(defaultSelect).toBeEnabled()
  await expect(defaultSelect.locator('option:checked')).toHaveText('qB 默认')
  // 延迟真实轮询结果，模拟保存成功后旧快照才返回。
  await page.reload()
  await expect(defaultSelect.locator('option:checked')).toHaveText('动画')
  const captured = Promise.withResolvers()
  const release = Promise.withResolvers()
  const holdPoll = async route => {
    if (!route.request().headers()['x-anirss-poll']) return route.continue()
    const response = await route.fetch()
    captured.resolve(response.status())
    await release.promise
    await route.fulfill({ response })
  }
  await page.route(api + 'state', holdPoll)
  try {
    const timeout = AbortSignal.timeout(20000)
    const deadline = new Promise((_, reject) => timeout.addEventListener('abort', () => reject(new Error('未收到后台轮询'))))
    expect(await Promise.race([captured.promise, deadline])).toBe(200)
    await defaultSelect.selectOption({ label: 'qB 默认' })
    await page.locator('#default-download-form button').click()
    await expect(page.getByText('默认下载目录已更新')).toBeVisible()
    const delivered = page.waitForResponse(r => r.url() === api + 'state' && r.request().headers()['x-anirss-poll'] === '1')
    release.resolve()
    await (await delivered).finished()
  } finally {
    release.resolve()
    await page.unroute(api + 'state', holdPoll)
  }
  await page.getByRole('navigation').getByRole('link', {name:'追番'}).click()
  await button('新增追番').click()
  await expect(library.locator('option:checked')).toHaveText('qB 默认')
  await button('取消').click()
  await page.getByRole('navigation').getByRole('link', {name:'管理媒体库'}).click()
  await expect(defaultSelect.locator('option:checked')).toHaveText('qB 默认')
  await defaultSelect.selectOption({ label:'动画' })
  await page.locator('#default-download-form button').click()
  await expect(page.getByText('默认下载目录已更新')).toBeVisible()
  // MEDIA-001：目录选择器（无效起始目录降级 + 进入子目录 + 返回上级 + 选中）
  const mediaStart = handled.length
  const mediaCodes = route => handled.slice(mediaStart).filter(e => e.route === '/api/media-library/' + route).map(e => e.status)
  const mediaHeaders = { 'X-CSRF-Token': (await (await page.request.get(api + 'auth/status')).json()).csrfToken }
  const mediaPost = (route, data) => page.request.post(api + 'media-library/' + route, { headers:mediaHeaders, data })
  const unknownLibrary = await mediaPost('resolve', { libraryId:'missing' })
  expect(unknownLibrary.status()).toBe(400)
  expect((await unknownLibrary.json()).code).toBe('MEDIA_LIBRARY_NOT_FOUND')
  await page.locator('#media-source').fill(join(dir, 'missing-folder'))
  await checkEscape(page.getByRole('button', { name: '浏览源目录' }))
  await page.getByRole('button', { name: '浏览源目录' }).click()
  await expect(page.getByRole('dialog')).toContainText('已返回')
  await button('取消').click()
  await page.locator('#media-source').fill(dir)
  await page.getByRole('button', { name: '浏览源目录' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'media-src' }).click()
  await expect(page.locator('.media-picker-location p')).toContainText('media-src')
  await page.getByRole('dialog').getByRole('button', { name: '上一级' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'media-src' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '选择当前目录' }).click()
  await expect(page.locator('#media-source')).toHaveValue(mediaSrc)
  // MEDIA-002：媒体库预设解析目录结构
  await page.locator('#media-library-selected').selectOption({ label: '动画' })
  await page.locator('#media-library-form input[name="name"]').fill('测试新番')
  await page.locator('#media-library-form input[name="season"]').fill('2')
  await expect(page.locator('#media-tree')).toContainText('测试新番')
  await expect(page.locator('#media-tree')).toContainText('Season 2')
  if (packaged) {
    await expect.poll(() => mediaCodes('directories')).toContain(200)
    await expect.poll(() => mediaCodes('resolve')).toEqual(expect.arrayContaining([400, 200]))
  }
  // MEDIA-003：预览、未确认不写盘、确认入库与重复检测
  await page.locator('#media-library-selected').selectOption('')
  await page.locator('#media-library-root').fill(mediaDest)
  await page.locator('#media-library-form input[name="name"]').fill('整理测试')
  await page.locator('#media-library-form input[name="season"]').fill('1')
  const staleMedia = async (route, request) => {
    const data = (await request).postDataJSON()
    const rejected = await mediaPost(route, { ...data, token:'0'.repeat(64) })
    expect(rejected.status()).toBe(409)
    expect((await rejected.json()).code).toBe('MEDIA_PREVIEW_CHANGED')
  }
  const intakeRequest = page.waitForRequest(api + 'media-library/preview')
  await button('生成入库预览').click()
  await expect(page.locator('#media-review')).toContainText('待创建 2')
  await staleMedia('apply', intakeRequest)
  expect(await readdir(mediaDest)).toHaveLength(0)
  await page.getByRole('button', { name: /确认入库 2 项/ }).click()
  await expect(page.locator('#media-review')).toContainText('已创建 2')
  if (packaged) {
    await expect.poll(() => mediaCodes('preview')).toContain(200)
    await expect.poll(() => mediaCodes('apply')).toEqual([409, 200])
  }
  const season1Dir = join(mediaDest, '整理测试', 'Season 1')
  const intakeFiles = (await readdir(season1Dir)).sort()
  expect(intakeFiles).toEqual(['整理测试 S1E01.mkv', '整理测试 S1E02.mkv'])
  // MEDIA-004：导入字幕配对（多版本 + 未匹配项 + 实际写入）
  await button('导入字幕').click()
  await page.locator('#media-tool-target').fill(season1Dir)
  const subImportRequest = page.waitForRequest(api + 'media-library/subtitles/preview')
  await checkFileAlignment('#media-tool-files')
  await page.locator('#media-tool-files').setInputFiles([
    { name: '01.sc.ass', mimeType: 'text/plain', buffer: Buffer.from('[Script Info]\nsc') },
    { name: '01.tc.ass', mimeType: 'text/plain', buffer: Buffer.from('[Script Info]\ntc') },
    { name: '99.ass', mimeType: 'text/plain', buffer: Buffer.from('[Script Info]\nunmatched') }
  ])
  await button('生成预览').click()
  await expect(page.locator('#media-tool-report')).toContainText('待执行 2 项')
  await expect(page.locator('#media-tool-report')).toContainText('已跳过 1 项')
  await staleMedia('subtitles/apply', subImportRequest)
  expect((await readdir(season1Dir)).sort()).toEqual(intakeFiles)
  await page.getByRole('button', { name: /确认导入 2 项/ }).click()
  await expect(page.locator('#media-tool-report')).toContainText('已完成 2 项')
  const afterSubs = (await readdir(season1Dir)).sort()
  expect(afterSubs.filter(f => f.endsWith('.ass'))).toHaveLength(2)
  // MEDIA-005：批量重命名（集号预览不写盘 + 正则语法校验 + 捕获组实时预览并执行）
  await button('批量重命名').click()
  await page.locator('#media-tool-target').fill(season1Dir)
  await page.locator('#media-tool-form input[name="name"]').fill('重命名预览')
  await button('生成预览').click()
  await expect(page.locator('#media-tool-report')).toContainText('重命名预览 S1E01.mkv')
  expect((await readdir(season1Dir)).some(f => f.startsWith('整理测试'))).toBe(true)
  await page.locator('#media-tool-form select[name="rule"]').selectOption('regex')
  await page.locator('#media-tool-form input[name="find"]').fill('[')
  await expect(page.locator('#media-tool-regex-error')).toContainText('正则表达式无效')
  await page.locator('#media-tool-form input[name="find"]').fill('(S1E\\d+)')
  const renameRequest = page.waitForRequest(api + 'media-library/rename/preview')
  await page.locator('#media-tool-form input[name="replacement"]').fill('[$1]')
  await expect(page.locator('#media-tool-report')).toContainText('整理测试 [S1E01].mkv')
  await staleMedia('rename/apply', renameRequest)
  expect((await readdir(season1Dir)).sort()).toEqual(afterSubs)
  await page.getByRole('button', { name: /确认重命名/ }).click()
  await expect(page.locator('#media-tool-report')).toContainText('已完成')
  expect((await readdir(season1Dir)).some(f => f === '整理测试 [S1E01].mkv')).toBe(true)

  if (packaged) {
    for (const tool of ['subtitles', 'rename']) {
      await expect.poll(() => mediaCodes(tool + '/preview')).toContain(200)
      await expect.poll(() => mediaCodes(tool + '/apply')).toEqual([409, 200])
    }
  }
  // UI-006、UI-007：草稿切页恢复与取消清理、移动端无横向溢出、弹层不占历史
  const nav = page.getByRole('navigation')
  await nav.getByRole('link', { name: '总览' }).click()
  await title('总览')
  const histBefore = await page.evaluate(() => history.length)
  await nav.getByRole('link', { name: '追番' }).click()
  await title('追番')
  expect(await page.evaluate(() => [location.hash, history.length])).toEqual(['#/subs', histBefore + 1])
  await nav.getByRole('link', { name: '补番' }).click()
  await title('补番')
  await nav.getByRole('link', { name: '补番' }).click()
  expect(await page.evaluate(() => [location.hash, history.length])).toEqual(['#/extras', histBefore + 2])
  await page.goBack()
  await title('追番')
  await expect(nav.getByRole('link', { name: '追番' })).toHaveClass(/active/)
  await page.locator('.page-actions').getByText('新增追番').click()
  await page.getByLabel('追番名称').fill('草稿追番')
  await page.getByLabel('追番路径').fill('draft-feed')
  expect(await page.evaluate(() => history.length)).toBe(histBefore + 2)
  await page.goBack()
  await title('总览')
  await page.goForward()
  await title('追番')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await page.evaluate(() => history.length)).toBe(histBefore + 2)
  await page.locator('.page-actions').getByText('新增追番').click()
  await expect(page.getByLabel('追番名称')).toHaveValue('草稿追番')
  await expect(page.getByLabel('追番路径')).toHaveValue('draft-feed')
  await button('取消').click()
  await page.locator('.page-actions').getByText('新增追番').click()
  await expect(page.getByLabel('追番名称')).toHaveValue('')
  await page.keyboard.press('Escape')
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const headers = []
    for (const label of navLabels) {
      await nav.getByRole('link', { name: label }).click()
      await title(label)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      headers.push(await page.locator('.page-head').evaluate(el => {
        const rect = el.getBoundingClientRect()
        return { left:rect.left, width:rect.width, fits:[...el.querySelectorAll('.page-actions > *')].every(action => {
          const box = action.getBoundingClientRect()
          return box.left >= rect.left - 1 && box.right <= rect.right + 1 && box.bottom <= rect.bottom + 1
        }) }
      }))
    }
    expect(headers.every(header => header.fits && Math.abs(header.left - headers[0].left) <= 1 &&
      Math.abs(header.width - headers[0].width) <= 1)).toBe(true)
  }
  await page.setViewportSize({width:1280,height:720})
  expect(await page.evaluate(() => history.length)).toBeGreaterThanOrEqual(histBefore)

  // OPS-001、OPS-002、OPS-003
  await page.getByRole('navigation').getByRole('link', { name: '设置' }).click()
  let updateMode = 'fail'
  const heldUpdates = []
  await page.route(api + 'updates/check', route => {
    if (updateMode === 'hold') { heldUpdates.push(route); return }
    if (updateMode === 'fail') {
      return route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: '更新源不可达' }) })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ updateAvailable: true, latestVersion: '9.9.9', releaseUrl: 'https://github.com/StoneBeast/anirss/releases/tag/v9.9.9' })
    })
  })
  await button('检查更新').click()
  await expect(page.locator('#update-result')).toContainText('更新源不可达')
  updateMode = 'available'
  await button('检查更新').click()
  await expect(page.locator('#update-result')).toContainText('发现新版本 v9.9.9')
  await expect(page.locator('#update-result a')).toHaveAttribute('href', 'https://github.com/StoneBeast/anirss/releases/tag/v9.9.9')
  await page.getByRole('navigation').getByRole('link', { name: '总览' }).click()
  await expect(page.locator('[data-update-banner]')).toContainText('发现 AniRSS 新版本 v9.9.9')
  await page.getByRole('button', { name: '关闭更新提醒' }).click()
  await expect(page.locator('[data-update-banner]')).toHaveCount(0)
  await page.getByRole('navigation').getByRole('link', { name: '设置' }).click()
  const backupStart = handled.length
  const emptyBackup = await page.request.post(api + 'import', {
    headers:mediaHeaders, data:{ padding:' '.repeat(2 * 1024 * 1024) }
  })
  expect(emptyBackup.status()).toBe(400)
  expect((await emptyBackup.json()).code).toBe('EMPTY_IMPORT')
  const exportRes = await page.request.get(api + 'export')
  expect(exportRes.headers()['content-disposition']).toMatch(/^attachment; filename="anirss-backup-\d{8}\.json"$/)
  expect(exportRes.headers()['cache-control']).toBe('no-store')
  expect(exportRes.ok()).toBeTruthy()
  const exportedText = await exportRes.text()
  expect(exportedText.includes(qbSecret)).toBeFalsy()
  expect(exportedText.includes(proxySecret)).toBeFalsy()
  expect(exportedText.includes(password)).toBeFalsy()
  const exportedObj = JSON.parse(exportedText)
  expect(exportedObj.app).toBe('anirss')
  expect(exportedObj).not.toHaveProperty('auth')
  expect(exportedObj.qb).not.toHaveProperty('password')
  expect(exportedObj.proxy).not.toHaveProperty('password')
  await page.locator('#import-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{invalid') })
  await expect(page.getByText(/不是有效的 JSON 文件/)).toBeVisible()
  const localConnections = await state()
  expect(localConnections.qb.verifiedAt).toBeGreaterThan(0)
  const modifiedExport = {
    ...exportedObj,
    qb: { ...exportedObj.qb, username: 'imported-user' },
    proxy: { ...exportedObj.proxy, username: 'imported-proxy' },
    paths: [...(exportedObj.paths || []), { id: 'p_imported', name: '导入测试库', root: join(dir, 'imported'), layout: '${series}/Season ${season}' }]
  }
  const importHistory = await page.evaluate(() => [location.href, history.length])
  const chooser = page.waitForEvent('filechooser')
  await button('导入配置').click()
  await (await chooser).setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(modifiedExport)) })
  await expect(page.getByRole('dialog')).toContainText('覆盖当前的媒体库预设')
  await expect(page.getByRole('dialog')).not.toContainText(/代理|密码|qBittorrent|下载器/)
  await button('取消').click()
  await expect(button('导入配置')).toBeFocused()
  expect(await page.evaluate(() => [location.href, history.length])).toEqual(importHistory)
  await page.locator('#import-file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(modifiedExport)) })
  await page.getByRole('dialog').getByRole('button', { name: '覆盖导入' }).click()
  await expect(page.getByText(/已导入：路径/)).toBeVisible()
  if (packaged) {
    await expect.poll(() => handled.slice(backupStart)).toContainEqual({ route:'/api/export', status:200 })
    await expect.poll(() => handled.slice(backupStart).filter(e => e.route === '/api/import').map(e => e.status)).toEqual([400, 200])
  }
  await expect(page.getByText(/已导入：路径/)).not.toContainText(/代理|密码|qBittorrent|下载器/)
  await expect(page.locator('#qb-user')).toHaveValue(localConnections.qb.username)
  await expect(page.locator('#proxy-user')).toHaveValue(localConnections.proxy.username)
  await expect(page.locator('#qb-pass')).toHaveValue('')
  await expect(verification).toHaveText('已验证')
  const afterImport = await state()
  expect(afterImport.qb).toEqual(localConnections.qb)
  expect(afterImport.proxy).toEqual(localConnections.proxy)
  await page.locator('.logs-details summary').click()
  await button('刷新日志').click()
  await expect(page.locator('.log-row').first()).toBeVisible()
  const logText = await page.locator('.log-list').innerText()
  expect(logText.includes(qbSecret)).toBeFalsy()
  expect(logText.includes(proxySecret)).toBeFalsy()
  expect(logText.includes(password)).toBeFalsy()
  // 旧日志原样保留在 API 中，非标准条目不能让 Next 日志视图渲染失败。
  await page.route(api + 'logs', route => route.fulfill({ json: {
    logs: [null, 'legacy log', { at: Date.now(), level: 'info', msg: '有效历史日志' }]
  } }), { times: 1 })
  await button('刷新日志').click()
  await expect(page.locator('.log-list')).toContainText('有效历史日志')
  await expect(page.locator('.log-row')).toHaveCount(1)
  await page.getByRole('link', { name: '站点与媒体库', exact: true }).click()
  await expect(page.locator('.preset-list').first()).toContainText('导入测试库')
  await page.getByRole('navigation').getByRole('link', { name: '总览' }).click()
  await page.reload()
  await title('总览')
  await expect(page.locator('#overview-qb-card')).not.toContainText('导入配置')
  await expect(page.locator('.onboarding')).toHaveCount(0)

  // AUTH-003、AUTH-004、AUTH-005、AUTH-006、AUTH-002
  const password2 = 'Bb2@' + randomUUID()
  const password3 = 'Cc3#' + randomUUID()
  await page.getByRole('link', { name: '设置' }).click()
  await expect(page.locator('#auth-password-form')).toBeVisible()
  await expect(page.locator('.kv').filter({ hasText: '当前识别到的客户端 IP' })).toContainText('127.0.0.1')
  await page.locator('#sec-cur-pass').fill('wrong-password')
  await page.locator('#sec-new-pass').fill(password2)
  await page.locator('#sec-new-pass2').fill(password2)
  await button('修改密码').click()
  await expect(page.locator('#auth-password-form [role="alert"]')).toContainText('当前密码不正确')
  updateMode = 'hold'
  await button('检查更新').click()
  await expect.poll(() => heldUpdates.length).toBe(1)
  await expect(button('检查更新')).toBeDisabled()
  await page.locator('#sec-cur-pass').fill(password)
  await button('修改密码').click()
  await expect(page.locator('#auth-password-form [role="status"]')).toContainText('管理员密码已更新')
  await expect(page.getByRole('dialog')).toContainText('建议生成并保存一次性恢复码')
  await page.getByRole('dialog').getByRole('button', { name: '生成恢复码' }).click()
  const code1 = await page.locator('#sec-recovery-code').inputValue()
  expect(code1).toMatch(/^[a-f0-9-]{35}$/)
  await button('已保存').click()
  await expect(page.locator('#sec-recovery-code')).toHaveCount(0)
  // A password change invalidates the pending update request. Its late error
  // must not leak into the new session or clear a new pending check.
  await expect(button('检查更新')).toBeEnabled()
  await button('检查更新').click()
  await expect.poll(() => heldUpdates.length).toBe(2)
  await expect(button('检查更新')).toBeDisabled()
  const oldUpdate = page.waitForResponse(r => r.url() === api + 'updates/check' && r.status() === 502)
  await heldUpdates[0].fulfill({ status:502, json:{ error:'旧会话检查结果' } })
  await (await oldUpdate).finished()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await expect(button('检查更新')).toBeDisabled()
  await expect(page.locator('#update-result')).not.toContainText('旧会话检查结果')
  updateMode = 'available'
  await heldUpdates[1].fulfill({ status:200, json:{ updateAvailable:true, latestVersion:'9.9.9', releaseUrl:'https://github.com/StoneBeast/anirss/releases/tag/v9.9.9' } })
  await expect(button('检查更新')).toBeEnabled()
  await expect(page.locator('#update-result')).toContainText('发现新版本 v9.9.9')
  await expect(page.locator('#sec-recovery-mask')).toHaveText(mask(code1))
  await checkEscape(button('重新生成恢复码'))
  await button('重新生成恢复码').click()
  await page.locator('#sec-recovery-pass').fill(password2)
  await page.getByRole('dialog').getByRole('button', { name: '重新生成恢复码' }).click()
  const code2 = await page.locator('#sec-recovery-code').inputValue()
  expect(code2).not.toBe(code1)
  await button('已保存').click()
  await expect(page.locator('#sec-recovery-code')).toHaveCount(0)
  await expect(page.locator('#sec-recovery-mask')).toHaveText(mask(code2))
  await page.route(api + 'auth/logout', route => route.fulfill({ status:502, json:{ error:'退出登录失败' } }), { times:1 })
  await page.getByRole('button', { name: '退出登录' }).click()
  await expect(page.getByRole('alert')).toContainText('退出登录失败')
  await expect(page.locator('#auth-password-form')).toBeVisible()
  let heldPoll
  let holdNewPoll = false
  let heldNewPoll
  const pausePoll = route => {
    if (route.request().headers()['x-anirss-poll'] !== '1') return route.continue()
    if (!heldPoll) { heldPoll = route; return }
    if (holdNewPoll && !heldNewPoll) { heldNewPoll = route; return }
    return route.continue()
  }
  await page.route(api + 'state', pausePoll)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => Boolean(heldPoll), { timeout:20000 }).toBe(true)
  await page.getByRole('button', { name: '退出登录' }).click()
  await title('登录 AniRSS')
  await page.getByLabel('密码').fill(password2)
  await button('登录').click()
  await expect(page.getByRole('navigation')).toBeVisible()
  // Complete the new session's independent update check first: its foreground
  // POST intentionally invalidates a concurrent background snapshot.
  await nav.getByRole('link', {name:'设置'}).click()
  await expect(button('检查更新')).toBeEnabled()
  await button('检查更新').click()
  await expect(page.locator('#update-result')).toContainText('发现新版本 v9.9.9')
  await nav.getByRole('link', {name:'追番'}).click()
  await title('追番')
  const newHeaders = { 'X-CSRF-Token':(await (await page.request.get(api + 'auth/status')).json()).csrfToken }
  const pollName = '新版会话轮询-' + randomUUID()
  const createdForPoll = await page.request.post(api + 'subs', {
    headers:newHeaders, data:{name:pollName, url:base.url + '/feed?poll=' + randomUUID(), enabled:false, fetchMeta:false}
  })
  expect(createdForPoll.status()).toBe(201)
  const pollSub = (await createdForPoll.json()).sub
  // The discarded session's request still has no response. The new session
  // must receive and render a real updated Fastify snapshot independently.
  const newPoll = page.waitForResponse(async r => r.url() === api + 'state' && r.status() === 200 &&
    r.request().headers()['x-anirss-poll'] === '1' && (await r.json()).subs.some(sub => sub.id === pollSub.id), {timeout:20000})
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await (await newPoll).finished()
  await title(pollName)
  holdNewPoll = true
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => Boolean(heldNewPoll), {timeout:20000}).toBe(true)
  const oldPoll = page.waitForResponse(r => r.url() === api + 'state' && r.status() === 401)
  await heldPoll.fulfill({ status:401, json:{ code:'AUTH_REQUIRED' } })
  await (await oldPoll).finished()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await expect(page.getByRole('navigation')).toBeVisible()
  await expect(page.getByRole('heading', {name:'登录 AniRSS',exact:true})).toHaveCount(0)
  // Finishing the old request must not unlock the still-pending current poll.
  const duplicate = page.waitForRequest(r => r.url() === api + 'state' && r.headers()['x-anirss-poll'] === '1', {timeout:700})
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(duplicate).rejects.toThrow(/Timeout/)
  const removedForPoll = await page.request.delete(api + 'subs/' + pollSub.id, {headers:newHeaders})
  expect(removedForPoll.ok()).toBe(true)
  const currentPoll = page.waitForResponse(async r => r.url() === api + 'state' && r.status() === 200 &&
    r.request().headers()['x-anirss-poll'] === '1' && !(await r.json()).subs.some(sub => sub.id === pollSub.id), {timeout:20000})
  await heldNewPoll.continue()
  await (await currentPoll).finished()
  await expect(page.getByRole('heading', {name:pollName,exact:true})).toHaveCount(0)
  await page.unroute(api + 'state', pausePoll)
  await page.getByRole('button', { name: '退出登录' }).click()
  await title('登录 AniRSS')
  await page.getByLabel('密码').fill(password)
  await button('登录').click()
  await expect(page.getByRole('alert')).toBeVisible()
  await button('忘记密码？').click()
  await page.getByLabel('恢复码').fill(code1)
  await page.getByLabel('新密码', { exact: false }).first().fill(password3)
  await page.getByLabel('确认新密码').fill(password3)
  await button('重置密码').click()
  await expect(page.locator('#auth-recover-form [role="alert"]')).toContainText('恢复码无效')
  await page.getByLabel('恢复码').fill(code2)
  await button('重置密码').click()
  await expect(page.getByRole('status')).toContainText('密码已重置')
  await page.getByLabel('密码').fill(password3)
  await button('登录').click()
  await expect(page.getByRole('dialog')).toContainText('生成恢复码')
  await button('稍后设置').click()
  await page.getByRole('link', { name: '设置' }).click()
  await page.locator('#sec-bypass-enabled').check()
  await page.locator('#sec-bypass-list').fill('198.51.100.1')
  await page.locator('#sec-settings-pass').fill(password3)
  await button('保存安全设置').click()
  await expect(page.locator('#auth-security-form [role="status"]')).toContainText('安全访问设置已保存')
  const nonMatchCtx = await browser.newContext({ colorScheme: 'light' })
  try {
    const p2 = await nonMatchCtx.newPage()
    await p2.goto(baseUrl)
    await expect(p2.getByRole('heading', { name: '登录 AniRSS', exact: true })).toBeVisible()
    await expect(p2.getByRole('button', { name: '使用当前网络免密进入' })).toHaveCount(0)
  } finally {
    await nonMatchCtx.close()
  }
  await page.getByRole('button', { name: /填入当前 IP/ }).click()
  await expect(page.locator('#sec-bypass-list')).toHaveValue(/127\.0\.0\.1/)
  await page.locator('#sec-settings-pass').fill(password3)
  await button('保存安全设置').click()
  await expect(page.locator('#auth-security-form [role="status"]')).toContainText('安全访问设置已保存')
  const matchCtx = await browser.newContext({ colorScheme: 'light' })
  try {
    const p3 = await matchCtx.newPage()
    await p3.goto(baseUrl)
    await expect(p3.getByRole('heading', { name: '总览', exact: true })).toBeVisible()
    await p3.getByRole('button', { name: '退出登录' }).click()
    await expect(p3.getByRole('heading', { name: '登录 AniRSS', exact: true })).toBeVisible()
    await p3.reload()
    await expect(p3.getByRole('heading', { name: '登录 AniRSS', exact: true })).toBeVisible()
    await expect(p3.getByRole('navigation')).toHaveCount(0)
    await p3.getByRole('button', { name: '使用当前网络免密进入' }).click()
    await expect(p3.getByRole('heading', { name: '总览', exact: true })).toBeVisible()
  } finally {
    await matchCtx.close()
  }
  await page.locator('#sec-bypass-enabled').uncheck()
  await page.locator('#sec-settings-pass').fill(password3)
  await button('保存安全设置').click()
  await expect(page.locator('#auth-security-form [role="status"]')).toContainText('安全访问设置已保存')
  const secondCtx = await browser.newContext({ colorScheme: 'light' })
  try {
    const p4 = await secondCtx.newPage()
    await p4.goto(baseUrl)
    await p4.getByLabel('用户名').fill('admin')
    await p4.getByLabel('密码').fill(password3)
    await p4.getByRole('button', { name: '登录' }).click()
    await p4.getByRole('button', { name: '稍后设置' }).click()
    await expect(p4.getByRole('heading', { name: '总览', exact: true })).toBeVisible()
    await page.locator('#sec-cur-pass').fill(password3)
    await checkEscape(button('注销全部设备'))
    await button('注销全部设备').click()
    await page.getByRole('dialog').getByRole('button', { name: '确认注销全部' }).click()
    await title('登录 AniRSS')
    await p4.getByRole('button', { name: '刷新数据' }).click()
    await expect(p4.getByRole('heading', { name: '登录 AniRSS', exact: true })).toBeVisible()
    await expect(p4.getByRole('alert')).toContainText('登录状态已失效')
  } finally {
    await secondCtx.close()
  }
  await page.reload()
  await title('登录 AniRSS')
  expect(pageErrors).toEqual([])
  passed = true
  console.log('PASS login, session, history, theme, subscriptions, toggle, edit, preview, search, subgroup selection, library paths, episode controls, download history, qB config/test/reconnect, HTTP/SOCKS5 proxy, auth security/recovery/bypass/logout-all')
} catch (error) {
  if (page) {
    try { console.log(await page.locator('body').innerText({timeout:5000})) } catch { /* preserve original error */ }
  }
  if (page && resultsDir) {
    try {
      await mkdir(resultsDir, {recursive:true})
      await page.screenshot({path:join(resultsDir, 'failure.png'), fullPage:true, timeout:5000})
    } catch (captureError) { console.warn('无法保存失败截图：', captureError.message) }
  }
  throw error
} finally {
  rss.close()
  qb.close()
  httpProxy.close()
  socks.close()
  await browser?.close()
  if (backend.exitCode === null) {
    const exit = once(backend,'exit')
    backend.kill()
    await exit
  }
  await rm(dir,{recursive:true,force:true,maxRetries:3})
  if (resultsDir) {
    await mkdir(resultsDir, {recursive:true})
    await writeFile(join(resultsDir, 'result.json'), JSON.stringify({
      suite:'web/test.mjs', passed, durationMs:Date.now() - startedAt,
      runtime:process.env.NEXT_PACKAGED_SERVER ? 'fpk' : 'source-runtime',
      app:identity, version:packageVersion, commit:process.env.GITHUB_SHA || null,
      packageSha256:process.env.NEXT_PACKAGED_SERVER ? (process.env.NEXT_PACKAGED_SHA256 || null) : null
    }) + '\n')
  }
}
