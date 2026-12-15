import { createServer } from 'node:http'
import { createServer as createTcpServer } from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { preview } from 'vite'
import { chromium, expect } from '@playwright/test'

const dir = await mkdtemp(join(tmpdir(), 'next-test-'))
const password = 'Aa1!' + randomUUID()
const qbSecret = randomUUID()
let offline = false
const qb = createServer(async (req, res) => {
  if (offline) return res.destroy()
  if (req.url.startsWith('/api/v2/torrents/info')) return res.end('[]')
  if (req.url === '/api/v2/transfer/info') return res.end('{}')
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
const rss = createServer((_req, res) => {
  const url = new URL(_req.url, 'http://localhost')
  if (url.pathname === '/Home/Search') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.end('<div class="list"><a href="/Home/Bangumi/4059"><div class="an-text" title="星空纪行">星空纪行</div></a></div>')
  }
  if (url.pathname === '/Home/Bangumi/4059') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.end(`<p class="bangumi-title">星空纪行</p>
      <div class="subgroup-text" id="203"><a href="/Home/PublishGroup/70">星空字幕组</a>
      <a href="/RSS/Bangumi?bangumiId=4059&subgroupid=203" class="mikan-rss">RSS</a></div>`)
  }
  res.setHeader('Content-Type', 'application/rss+xml')
  if (url.pathname === '/RSS/Search') return res.end('<rss version="2.0"><channel><title>Demo</title></channel></rss>')
  res.end('<rss version="2.0"><channel><title>Demo</title><item><title>Demo 1080p</title><link>https://example.org/a.torrent</link></item><item><title>Demo 720p</title><link>https://example.org/b.torrent</link></item></channel></rss>')
})
rss.listen(0, '127.0.0.1')
await once(rss, 'listening')
const packaged = process.env.NEXT_PACKAGED_SERVER
const backend = spawn(process.execPath, [packaged || '../app/server/index.js'], {
  env: { ...process.env, ANIRSS_HOST:'127.0.0.1', ANIRSS_PORT:'18778', ANIRSS_DATA:dir,
    ANIRSS_DEV_ALLOW_CUSTOM_BASES:'1', ANIRSS_AUTH_USER:'admin', ANIRSS_AUTH_PASS:'' },
  stdio: ['ignore','pipe','inherit']
})
let server, browser, page
try {
  await new Promise((resolve,reject) => {
    const timeout = setTimeout(() => reject(Error('Server timeout')), 10000)
    backend.stdout.on('data', chunk => {
      if (chunk.toString().includes('listening on http://127.0.0.1:18778')) {
        clearTimeout(timeout)
        resolve()
      }
    })
    backend.once('exit', () => { clearTimeout(timeout); reject(Error('Server exited')) })
  })
  if (!packaged) server = await preview({preview:{proxy:{'/api/':{target:'http://127.0.0.1:18778'}}}})
  browser = await chromium.launch({channel:'chrome'})
  page = await browser.newPage({colorScheme:'light'})
  page.setDefaultTimeout(5000)
  const root = 'http://127.0.0.1:18778/'
  const baseUrl = packaged ? root + 'app/anirss-next/' : server.resolvedUrls.local[0]
  if (packaged) {
    await page.goto(root)
    await expect(page.getByText('创建管理员')).toBeVisible()
  }
  await page.goto(baseUrl)
  await page.getByLabel('用户名').fill('admin')
  await page.getByLabel('密码', {exact:true}).fill(password)
  await page.getByLabel('确认密码').fill('mismatch')
  await page.getByText('创建管理员').click()
  await expect(page.getByRole('alert')).toHaveText('两次密码不一致')
  await page.getByLabel('确认密码').fill(password)
  await page.getByText('创建管理员').click()
  await page.getByRole('button', { name:'退出登录' }).click()
  await page.getByLabel('用户名').fill('admin')
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button',{name:'登录'}).click()
  const title = name => expect(page.getByRole('heading',{name,exact:true})).toBeVisible()
  await title('总览')
  if (packaged) {
    const cookies = await page.context().cookies()
    expect(cookies.some(c => c.name === 'anirss_next_sid')).toBeTruthy()
    expect(cookies.some(c => c.name === 'anirss_sid')).toBeFalsy()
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
  await page.locator('.page-actions').getByText('新增追番').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByText('全部记录').click()
  await title('下载记录')
  await page.goBack()
  await title('总览')
  await page.goForward()
  await title('下载记录')
  await page.getByRole('navigation').getByRole('link', {name:'追番'}).click()
  await expect(page.getByText('还没有追番')).toBeVisible()
  const api = baseUrl + 'api/'
  const { csrfToken } = await (await page.request.get(api + 'auth/status')).json()
  const response = await page.request.post(api + 'bases', {
    headers: { 'X-CSRF-Token': csrfToken },
    data: { name: '本地站点', url: 'http://127.0.0.1:' + rss.address().port }
  })
  expect(response.ok()).toBeTruthy()
  const { base } = await response.json()
  await page.reload()
  await page.locator('.page-actions').getByText('新增追番').click()
  await page.getByLabel('追番名称').fill('Demo 追番')
  await expect(page.getByLabel('完整 RSS 地址')).toBeVisible()
  await page.getByLabel('订阅来源').selectOption(base.id)
  await page.getByLabel('追番路径').fill('feed')
  await page.getByLabel('启用自动检查').uncheck()
  await page.getByText('保存').click()
  await title('Demo 追番')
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
  const button = name => page.getByRole('button', {name, exact:true})
  await button('启用').click()
  await expect(page.locator('article')).toHaveCount(0)
  await page.reload()
  await expect(button('暂停')).toBeVisible()
  await button('暂停').click()
  await expect(button('启用')).toBeVisible()
  await page.reload()
  await expect(button('启用')).toBeVisible()
  await button('编辑').click()
  await page.getByLabel('追番名称').fill('未保存')
  await button('取消').click()
  await title('Demo 追番')
  await button('编辑').click()
  await page.getByLabel('追番名称').fill('Demo 更新')
  await page.getByLabel('包含正则').fill('1080p')
  await button('保存').click()
  await title('Demo 更新')
  await page.reload()
  await button('编辑').click()
  await expect(page.getByLabel('订阅来源')).toHaveValue(base.id)
  await expect(page.getByLabel('追番路径')).toHaveValue('feed')
  await expect(page.getByLabel('包含正则')).toHaveValue('1080p')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const length = await page.evaluate(() => history.length)
  await button('预览').click()
  await expect(page.getByText('共 2 条，匹配 1 条')).toBeVisible()
  await expect(page.getByText('Demo 720p')).toBeVisible()
  await button('关闭').click()
  expect(await page.evaluate(() => history.length)).toBe(length)
  await button('搜索番剧').click()
  await page.getByLabel('搜索站点').selectOption(base.id)
  await page.getByLabel('番剧名', { exact:true }).fill('星空纪行')
  await button('搜索').click()
  await title('星空纪行')
  await page.getByRole('button', { name: /星空字幕组/ }).click()
  await expect(page.getByLabel('追番名称')).toHaveValue('星空纪行')
  await expect(page.getByLabel('订阅来源')).toHaveValue(base.id)
  await expect(page.getByLabel('追番路径')).toHaveValue('RSS/Bangumi?bangumiId=4059&subgroupid=203')
  await page.getByLabel('启用自动检查').uncheck()
  await button('保存').click()
  await title('星空纪行')
  expect(await page.evaluate(() => history.length)).toBe(length)
  await page.reload()
  await title('星空纪行')
  await button('新增追番').click()
  await expect(page.getByLabel('追番名称')).toHaveValue('')
  await button('取消').click()
  await page.getByRole('link', {name:'设置'}).click()
  await expect(theme).toHaveAttribute('data-appearance', 'manga')
  for (const [label, appearance] of [['经典风格', 'classic'], ['漫画风格', 'manga']]) {
    await button(label).click()
    await expect(theme).toHaveAttribute('data-appearance', appearance)
    await page.reload()
    await expect(theme).toHaveAttribute('data-appearance', appearance)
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
  const address = page.getByLabel('WebUI 地址')
  const qbPassword = page.getByLabel('下载器密码')
  const qbUrl = 'http://127.0.0.1:' + qb.address().port
  await address.fill(qbUrl)
  await page.getByLabel('下载器用户名').fill('demo')
  await qbPassword.fill(qbSecret)
  const testQb = async () => {
    await button('测试连接').click()
    await expect(page.getByRole('status')).toContainText('v5.0 · Web API 2.11 · 默认目录 /demo')
  }
  await testQb()
  await button('还原').click()
  await expect(address).not.toHaveValue(qbUrl)
  await address.fill(qbUrl)
  await page.getByLabel('下载器用户名').fill('demo')
  await qbPassword.fill(qbSecret)
  const saveQb = async () => {
    await button('保存设置').click()
    await expect(page.getByText('下载器设置已保存')).toBeVisible()
    await page.reload()
    await expect(address).toHaveValue(qbUrl)
    await expect(qbPassword).toHaveValue('')
  }
  await saveQb()
  await page.getByLabel('跳过 TLS').check()
  await saveQb()
  await expect(page.getByLabel('跳过 TLS')).toBeChecked()
  offline = true
  await button('检查状态').click()
  await expect(page.getByText(/^无法连接 ·/)).toBeVisible()
  offline = false
  await button('检查状态').click()
  await expect(page.getByText('已连接 v5.0')).toBeVisible()
  await testQb()
  await expect(page.locator('.status-pill')).toHaveText('已验证')
  await page.getByLabel('清除已保存密码').check()
  await button('测试连接').click()
  await expect(page.getByRole('alert')).toContainText('登录失败')
  await saveQb()
  await expect(page.getByLabel('清除已保存密码')).toHaveCount(0)
  await expect(page.locator('.status-pill')).toHaveText('未验证')
  await page.getByRole('link', {name:'网络代理'}).click()
  const enabled = page.getByLabel('启用网络代理')
  const protocol = page.getByLabel('代理类型')
  const secret = page.getByLabel('代理密码', {exact:true})
  const saveProxy = async (expected = '代理设置已保存') => {
    await button('保存代理').click()
    await expect(page.getByRole('status')).toHaveText(expected)
    await page.reload()
    await expect(page.getByLabel('代理主机')).toHaveValue('127.0.0.1')
    await expect(secret).toHaveValue('')
  }
  await enabled.check()
  await button('保存代理').click()
  await expect(page.locator('input:invalid')).toHaveCount(2)
  await page.getByLabel('代理主机').fill('127.0.0.1')
  await page.route(api + 'proxy/test', route => {
    const body = route.request().postDataJSON()
    return route.continue({ postData: JSON.stringify({ ...body, url: 'http://proxy-test.invalid/' }) })
  })
  const testProxy = async () => {
    await button('测试访问').click()
    await expect(page.getByRole('status')).toContainText('HTTP 200')
  }
  await page.getByLabel('代理端口').fill(String(httpProxy.address().port))
  await page.getByLabel('代理用户名').fill('proxy-user')
  await secret.fill(proxySecret)
  await testProxy()
  await saveProxy()
  await expect(enabled).toBeChecked()
  await page.getByLabel('直连地址').fill('localhost, .lan')
  await saveProxy()
  await expect(page.getByLabel('直连地址')).toHaveValue('localhost, .lan')
  await expect(page.getByLabel('清除已存代理密码')).toBeVisible()
  await testProxy()
  await page.getByLabel('清除已存代理密码').check()
  await button('测试访问').click()
  await expect(page.getByRole('alert')).toContainText('访问失败')
  expect((await page.locator('body').innerText()).includes(proxySecret)).toBeFalsy()
  await button('还原').click()
  await protocol.selectOption('socks5')
  await page.getByLabel('代理端口').fill(String(socks.address().port))
  await testProxy()
  await saveProxy('代理目标已变更，旧密码已清除')
  await expect(protocol).toHaveValue('socks5')
  await expect(page.getByLabel('清除已存代理密码')).toHaveCount(0)
  await enabled.uncheck()
  await saveProxy()
  await expect(enabled).not.toBeChecked()
  await page.getByRole('link', {name:'站点与媒体库', exact:true}).click()
  await title('内置站点')
  const siteRow = name => page.getByRole('article').filter({has:page.getByRole('heading', {name, exact:true})})
  await expect(siteRow('蜜柑计划')).toContainText('https://mikanime.tv')
  await expect(siteRow('蜜柑计划(境外)')).toContainText('境外线路')
  await expect(siteRow('本地站点')).toContainText('2 个追番')
  await page.getByRole('main').getByRole('link', {name:'追番'}).click()
  await button('新增追番').click()
  const source = page.getByLabel('订阅来源')
  await source.selectOption('b_mikan_overseas')
  await expect(source).toHaveValue('b_mikan_overseas')
  await button('取消').click()
  await page.getByRole('link', {name:'站点与媒体库', exact:true}).click()
  await expect(siteRow('本地站点')).toContainText('2 个追番')
  await page.getByRole('button', { name:'退出登录' }).click()
  await title('登录 AniRSS')
  await page.reload()
  await title('登录 AniRSS')
  console.log('PASS login, session, history, theme, subscriptions, toggle, edit, preview, search, subgroup selection, qB config/test/reconnect, HTTP/SOCKS5 proxy, logout')
} catch (error) {
  if (page) console.log(await page.locator('body').innerText())
  throw error
} finally {
  rss.close()
  qb.close()
  httpProxy.close()
  socks.close()
  await browser?.close()
  await server?.close()
  if (backend.exitCode === null) {
    const exit = once(backend,'exit')
    backend.kill()
    await exit
  }
  await rm(dir,{recursive:true,force:true,maxRetries:3})
}
