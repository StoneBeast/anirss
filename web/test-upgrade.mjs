import { testServer, waitForServer } from './test-server.mjs'
// 仅运行可信的本地服务。跨版本演练用数据副本，回滚时重新打开原目录。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, request } from '@playwright/test'

const [previous, current, expectedVersion, mode] = process.argv.slice(2)
const stable = mode === '--stable'
const rollback = stable || mode === '--rollback'
assert(!mode || rollback)
assert(previous && current && expectedVersion)
const root = await mkdtemp(join(tmpdir(), 'anirss-upgrade-'))
const dir = join(root, 'original')
const rss = createServer((_, res) => {
  res.setHeader('Content-Type', 'application/rss+xml')
  res.end('<rss version="2.0"><channel><title>Upgrade</title><item><guid>one</guid><title>Episode 01</title></item></channel></rss>')
})
const { host, origin, env } = await testServer()
const credentials = { username: 'upgrade-admin', password: randomUUID() + 'Aa1!' }
const clientOptions = { baseURL: origin + (stable ? '/app/anirss/api/' : rollback ? '/api/' : '/app/anirss-next/api/'), extraHTTPHeaders: { Origin: origin } }
let client = await request.newContext(clientOptions)
Object.assign(env, { ANIRSS_DATA: dir, ANIRSS_DEV_ALLOW_LOCAL_FETCH: '1' })

async function run(server, check) {
  const child = spawn(process.execPath, [server], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  const closed = once(child, 'close')
  try {
    await waitForServer(child, origin)
    await check()
  } finally {
    child.kill()
    await closed
  }
}

async function api(path, data, method = 'POST') {
  const options = { timeout: 10000 }
  if (data) {
    options.method = method
    options.data = data
    options.headers = { 'X-CSRF-Token': (await api('auth/status')).csrfToken }
  }
  const response = await client.fetch(path, options)
  assert(response.ok(), path + ' HTTP ' + response.status())
  return response.json()
}

try {
  // Older entrypoints otherwise probe the host for legacy QBRSS data.
  // Seed only the disposable test directory, never a deployed application's config.
  if (rollback) {
    await mkdir(dir)
    await writeFile(join(dir, 'config.json'), '{}', { flag: 'wx' })
  }
  rss.listen(0, host)
  await once(rss, 'listening')
  const url = 'http://' + host + ':' + rss.address().port + '/feed'
  let subId, pathId, originalKeys, previousVersion
  const qbTarget = { baseUrl: new URL(url).origin, username: 'upgrade-test' }
  const proxyPassword = randomUUID()
  const proxyTarget = { enabled: false, type: 'http', host, port: rss.address().port, username: 'proxy-test' }
  async function saveProxy(input) {
    const result = await api('proxy', input, 'PUT')
    assert.equal(result.ok, true)
    assert(!Object.hasOwn(result.proxy, 'password'))
    assert(!JSON.stringify(result).includes(proxyPassword))
    return result.proxy
  }
  const qbPassword = randomUUID()
  async function saveQb(input) {
    const result = await api('qb/config', input, 'PUT')
    assert.equal(result.ok, true)
    assert(!Object.hasOwn(result.qb, 'password'))
    assert(!JSON.stringify(result).includes(qbPassword))
    return result.qb
  }
  const defaultRoute = 'paths/default-download'
  const selectedPaths = async () => (await api('paths')).paths.filter(p => p.isDefault).map(p => p.id)
  const addedPaths = []
  async function checkCreatePath() {
    const headers = { 'X-CSRF-Token': (await api('auth/status')).csrfToken }
    const before = await api('paths')
    for (const [data, code] of [
      [{ name: ' ', root: dir }, 'EMPTY_PATH_NAME'],
      [{ name: 'x'.repeat(61), root: dir }, 'PATH_NAME_TOO_LONG'],
      [{ name: 'Test', root: 'relative' }, 'BAD_REQUEST'],
      [{ name: 'Test', root: dir, layout: '../escape' }, 'BAD_REQUEST']
    ]) {
      const response = await client.post('paths', { headers, data })
      assert.equal(response.status(), 400)
      assert.equal((await response.json()).code, code)
    }
    assert.deepEqual(await api('paths'), before)
    const root = join(dir, 'library')
    for (const [input, layout] of [
      [{ root }, '${series}/Season ${season}'],
      [{ path: join(root, '{{name}}') }, '${series}']
    ]) {
      const response = await client.post('paths', { headers, data: { ...input, name: ' Test ', isDefault: true } })
      assert.equal(response.status(), 201)
      const result = await response.json()
      const { id, createdAt } = result.path
      assert.match(id, /^p_/)
      assert(createdAt > 0)
      assert.deepEqual(result, { ok: true, path: { id, name: 'Test', root, layout, isDefault: false, createdAt } })
      addedPaths.push(result.path)
    }
    assert.deepEqual(await selectedPaths(), [pathId])
  }
  async function checkPathChanges() {
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': (await api('auth/status')).csrfToken }
    const malformed = { headers, data: Buffer.from('{') }
    const missing = await client.put('paths/missing', malformed)
    assert.equal(missing.status(), 404)
    assert.equal((await missing.json()).code, 'PATH_NOT_FOUND')
    const linked = 'paths/' + pathId
    const blocked = await client.delete(linked, malformed)
    assert.equal(blocked.status(), 409)
    assert.equal((await blocked.json()).code, 'MEDIA_LIBRARY_IN_USE')
    const changed = await api(linked, { layout: '${name}' }, 'PUT')
    assert.equal(changed.path.layout, '${series}')
    assert.equal(changed.path.isDefault, true)
    const [edited, removed] = addedPaths
    const route = 'paths/' + edited.id
    const invalid = await client.put(route, { headers, data: { root: 'relative' } })
    assert.equal(invalid.status(), 400)
    assert.equal((await invalid.json()).code, 'BAD_REQUEST')
    const result = await api(route, { name: ' Edited ', layout: '' }, 'PUT')
    assert.deepEqual(result, { ok: true, path: { ...edited, name: 'Edited', layout: '' } })
    addedPaths[0] = result.path
    const remove = () => client.delete('paths/' + removed.id, malformed)
    const response = await remove()
    assert.equal(response.status(), 200)
    assert.deepEqual(await response.json(), { ok: true })
    const repeated = await remove()
    assert.equal(repeated.status(), 404)
    assert.equal((await repeated.json()).code, 'PATH_NOT_FOUND')
  }
  async function checkDefaultDownload() {
    const headers = { 'X-CSRF-Token': (await api('auth/status')).csrfToken }
    assert.deepEqual(await api(defaultRoute, { libraryId: pathId }, 'PUT'), { libraryId: pathId })
    for (const [data, code] of [
      [{}, 'BAD_REQUEST'], [{ libraryId: null }, 'BAD_REQUEST'], [{ libraryId: 0 }, 'BAD_REQUEST'],
      [{ libraryId: 'missing' }, 'MEDIA_LIBRARY_NOT_FOUND']
    ]) {
      const response = await client.put(defaultRoute, { headers, data })
      assert.equal(response.status(), 400)
      assert.equal((await response.json()).code, code)
      assert.deepEqual(await selectedPaths(), [pathId])
    }
  }
  async function checkBuiltinBases() {
    const before = await api('bases')
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': (await api('auth/status')).csrfToken }
    for (const data of [Buffer.from('{'), { name: 'Test', url }]) {
      const response = await client.post('bases', { headers, data })
      assert.equal(response.status(), 403)
      assert.equal((await response.json()).code, 'BASES_BUILTIN')
    }
    const denied = await client.put('bases/missing', { headers, data: Buffer.from('{') })
    assert.equal(denied.status(), 403)
    assert.equal((await denied.json()).code, 'BASES_BUILTIN')
    const deletion = await client.delete('bases/missing', { headers, data: Buffer.from('{') })
    assert.equal(deletion.status(), 403)
    assert.equal((await deletion.json()).code, 'BASES_BUILTIN')
    assert.deepEqual(await api('bases'), before)
  }
  async function seenKeys() {
    const config = JSON.parse(await readFile(join(env.ANIRSS_DATA, 'config.json'), 'utf8'))
    return Object.keys(config.subs.find(item => item.id === subId)?.seen ?? {}).sort()
  }
  async function publicSubs() {
    const { subs } = await api('subs')
    return subs.map(({ now, ...sub }) => {
      assert(Number.isFinite(now))
      assert(!Object.hasOwn(sub, 'seen'))
      return sub
    })
  }
  let baselineSubs
  await run(previous, async () => {
    assert.equal((await api('auth/status')).initialized, false)
    await api('auth/setup', credentials)
    if (!rollback) assert.deepEqual(await api('subs'), { subs: [] })
    previousVersion = (await api('state')).app.version
    const { path } = await api('paths', { name: '升级预设', root: dir, layout: '' })
    pathId = path.id
    const { sub, warning } = await api('subs', {
      name: '升级追番', url, libraryId: pathId, enabled: false, include: 'Episode', fetchMeta: false
    })
    assert(!warning)
    subId = sub.id
    assert.equal(sub.seenCount, 1)
    // Windows 的 child.kill() 不会触发 SIGTERM，先核实首次检查的合并写已经落盘。
    await expect.poll(seenKeys).toHaveLength(1)
    originalKeys = await seenKeys()
    if (!rollback) {
      baselineSubs = await publicSubs()
      assert.deepEqual(baselineSubs.map(item => item.id), [subId])
    }
    if (!rollback) await checkBuiltinBases()
    if (!rollback) {
      assert.equal((await saveProxy({ ...proxyTarget, password: proxyPassword })).hasPassword, true)
    }
  })
  async function verify(version = expectedVersion) {
    const status = await api('auth/status')
    assert.equal(status.authenticated, true)
    assert.equal(status.username, credentials.username)
    const state = await api('state')
    assert.equal(state.app.version, version)
    assert.equal(state.paths.find(p => p.id === pathId)?.root, dir)
    assert.equal(state.subs.length, 1)
    const [sub] = state.subs
    assert.equal(sub.id, subId)
    assert.equal(sub.libraryId, pathId)
    assert.equal(sub.url, url)
    assert.equal(sub.include, 'Episode')
    assert.equal(sub.enabled, false)
    assert.equal(sub.seenCount, 1)
    assert.deepEqual(await seenKeys(), originalKeys)
    const result = await api('subs/' + subId + '/check', { download: true })
    assert.equal(result.total, 1)
    assert.equal(result.newCount, 0)
    assert.equal(result.downloaded, 0)
    assert.equal(result.failed, 0)
  }
  const originalSession = stable ? await client.storageState() : undefined
  if (rollback) {
    assert.notEqual(previousVersion, expectedVersion)
    env.ANIRSS_DATA = join(root, 'candidate')
    await cp(dir, env.ANIRSS_DATA, { recursive: true })
  }
  await run(current, async () => {
    if (stable) {
      assert.equal(previousVersion, '1.16.2')
      assert.equal((await api('auth/status')).authenticated, true)
    } else if (rollback) {
      assert.equal((await api('auth/status')).authenticated, false)
      await api('auth/login', credentials)
    }
    if (!rollback) {
      assert.deepEqual(await publicSubs(), baselineSubs)
      const path = 'subs/' + subId
      assert.deepEqual(await api(path + '/items'), { cached:false, at:0, feedTitle:'', items:[] })
      const preview = await api(path + '/preview', {})
      assert.equal(preview.sub.id, subId)
      assert.equal(preview.newCount, 0)
      assert.equal(preview.items[0].seen, true)
      const cached = await api(path + '/items')
      assert.equal(cached.cached, true)
      assert.equal(cached.total, 1)
      assert.equal(cached.truncated, false)
      assert.equal(cached.feedTitle, preview.feedTitle)
      assert(cached.at > 0)
      assert.deepEqual(cached.items, preview.items)
      assert.deepEqual(await seenKeys(), originalKeys)
    }
    await verify()
    await api('auth/logout', {})
    assert.equal((await api('auth/status')).authenticated, false)
    await api('auth/login', credentials)
    await verify()
    if (!rollback) {
      await checkBuiltinBases()
      await checkDefaultDownload()
      await checkCreatePath()
      const previousProxy = (await api('state')).proxy
      for (const [key, value] of Object.entries(proxyTarget)) {
        assert.equal(previousProxy[key], value, 'proxy.' + key)
      }
      assert.equal(previousProxy.hasPassword, true)
      assert.deepEqual(previousProxy.scopes, ['rss', 'search', 'metadata', 'images', 'torrents', 'subtitles', 'updates'])
      assert.deepEqual((await saveProxy({ scopes: [] })).scopes, [])
      assert.deepEqual((await saveProxy({ scopes: ['images', 'rss', 'rss', 'unknown'] })).scopes, ['rss', 'images'])
      const retainedProxy = await saveProxy({ password: '', noProxy: 'localhost' })
      assert.equal(retainedProxy.hasPassword, true)
      assert.equal(retainedProxy.passwordCleared, false)
      const invalid = await saveProxy({ port: 65536 })
      assert.equal(invalid.port, 0)
      assert.equal(invalid.configured, false)
      assert.equal(invalid.passwordCleared, true)
      assert.equal(invalid.hasPassword, false)
      await saveProxy({ ...proxyTarget, password: proxyPassword })
      assert.equal((await saveProxy({ clearPassword: true })).hasPassword, false)
      await saveProxy({ ...proxyTarget, password: proxyPassword })
      assert.equal((await saveQb({ ...qbTarget, password: qbPassword })).hasPassword, true)
      const retained = await saveQb({ password: '', skipTlsVerify: true })
      assert.equal(retained.hasPassword, true)
      assert.equal(retained.passwordCleared, false)
      const changed = await saveQb({ username: 'other-user' })
      assert.equal(changed.passwordCleared, true)
      assert.equal(changed.hasPassword, false)
      assert.equal(changed.verifiedAt, 0)
      assert.equal(changed.lastTest, null)
      await saveQb({ ...qbTarget, password: qbPassword })
      const backup = await api('export')
      assert(!Object.hasOwn(backup, 'auth'))
      assert(!Object.hasOwn(backup.qb, 'password'))
      assert(!Object.hasOwn(backup.proxy, 'password'))
      const foreignPassword = randomUUID()
      const restored = await api('import', { data: {
        qb: { ...backup.qb, username: 'other-user', password: foreignPassword },
        proxy: { ...backup.proxy, username: 'other-proxy', password: foreignPassword }
      } })
      assert.deepEqual(restored.imported, {})
      assert.deepEqual(restored.passwordsCleared, { qb:false, proxy:false })
      assert(!JSON.stringify(restored).includes(foreignPassword))
    }
  })
  await run(current, async () => {
    await verify()
    if (!rollback) {
      const persisted = (await api('paths')).paths
      for (const added of addedPaths) assert.deepEqual(persisted.find(p => p.id === added.id), added)
      assert.deepEqual(await selectedPaths(), [pathId])
      await checkPathChanges()
      assert.deepEqual(await api(defaultRoute, { libraryId: '' }, 'PUT'), { libraryId: '' })
      assert.deepEqual(await selectedPaths(), [])
      const { qb, proxy } = await api('state')
      assert.equal(proxy.enabled, false)
      assert.equal(proxy.host, proxyTarget.host)
      assert.equal(proxy.username, proxyTarget.username)
      assert.equal(proxy.port, proxyTarget.port)
      assert.equal(proxy.hasPassword, true)
      assert.equal(proxy.noProxy, 'localhost')
      assert.deepEqual(proxy.scopes, ['rss', 'images'])
      assert(!Object.hasOwn(proxy, 'password'))
      assert.equal(qb.baseUrl, qbTarget.baseUrl)
      assert.equal(qb.username, qbTarget.username)
      assert.equal(qb.hasPassword, true)
      assert.equal(qb.skipTlsVerify, true)
      assert(!Object.hasOwn(qb, 'password'))
      const disk = await readFile(join(env.ANIRSS_DATA, 'config.json'), 'utf8')
      assert(!disk.includes(proxyPassword))
      assert(!disk.includes(qbPassword))
      const { SecretManager } = createRequire(resolve(current))('./secret')
      const loaded = new SecretManager(env.ANIRSS_DATA, { env:{} }).loadFromConfig(JSON.parse(disk))
      // 比对布尔结果，避免断言失败时输出密码。
      assert(loaded.qbPassword === qbPassword)
      assert(loaded.proxyPassword === proxyPassword)
    }
  })
  if (!rollback) {
    env.ANIRSS_DEV_ALLOW_CUSTOM_BASES = '1'
    let created, linkedId, removedId
    await run(current, async () => {
      const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': (await api('auth/status')).csrfToken }
      assert.deepEqual(await selectedPaths(), [])
      const presets = (await api('paths')).paths
      assert.deepEqual(presets.find(p => p.id === addedPaths[0].id), addedPaths[0])
      assert(!presets.some(p => p.id === addedPaths[1].id))
      assert.equal(presets.find(p => p.id === pathId).layout, '${series}')
      const before = await api('bases')
      for (const [data, code] of [
        [{ name: '', url }, 'EMPTY_BASE_NAME'],
        [{ name: 'Test', url: 'ftp://example.test/' }, 'BAD_URL'],
      ]) {
        const response = await client.post('bases', { headers, data })
        assert.equal(response.status(), 400)
        assert.equal((await response.json()).code, code)
      }
      assert.deepEqual(await api('bases'), before)
      const data = { name: ' Test ', url: url + '/#fragment', note: ' demo ' }
      const response = await client.post('bases', { headers, data })
      assert.equal(response.status(), 201)
      const result = await response.json()
      assert.equal(result.ok, true)
      created = result.base
      assert.match(created.id, /^b_/)
      assert(created.createdAt > 0)
      assert.equal(created.name, 'Test')
      assert.equal(created.url, url)
      assert.equal(created.note, 'demo')
      const missing = await client.put('bases/missing', { headers, data: Buffer.from('{') })
      assert.equal(missing.status(), 404)
      assert.equal((await missing.json()).code, 'BASE_NOT_FOUND')
      const route = 'bases/' + created.id
      const invalid = await client.put(route, { headers, data: { url: 'ftp://example.test' } })
      assert.equal(invalid.status(), 400)
      assert.equal((await invalid.json()).code, 'BAD_URL')
      const { sub } = await api('subs', {
        name: '站点更新', baseId: created.id, path: 'relative', libraryId: pathId,
        enabled: false, include: 'Episode', fetchMeta: false
      })
      linkedId = sub.id
      const renamed = await api(route, { name: ' Renamed ' }, 'PUT')
      assert.equal(renamed.affected, 0)
      assert.deepEqual(renamed.base, { ...created, name: 'Renamed' })
      const changed = await api(route, { url: url + '/new/' }, 'PUT')
      assert.equal(changed.ok, true)
      assert.equal(changed.affected, 1)
      created = { ...renamed.base, url: url + '/new' }
      assert.deepEqual(changed.base, created)
      const blocked = await client.delete(route, { headers })
      assert.equal(blocked.status(), 409)
      assert.equal((await blocked.json()).code, 'BASE_IN_USE')
      const spare = await api('bases', { name: 'Temporary', url: url + '/temporary' })
      removedId = spare.base.id
      const remove = () => client.delete('bases/' + removedId, { headers, data: Buffer.from('{') })
      const removed = await remove()
      assert.equal(removed.status(), 200)
      assert.deepEqual(await removed.json(), { ok: true })
      const repeated = await remove()
      assert.equal(repeated.status(), 404)
      assert.equal((await repeated.json()).code, 'BASE_NOT_FOUND')
      assert.deepEqual(await seenKeys(), originalKeys)
      const reset = await api('subs/' + subId + '/reset', {})
      assert.equal(reset.ok, true)
      assert.equal(reset.sub.seenCount, 0)
      await expect.poll(seenKeys).toEqual([])
    })
    await run(current, async () => {
      assert.equal((await api('bases')).bases.some(base => base.id === removedId), false)
      assert.deepEqual((await api('bases')).bases.filter(base => base.id === created.id), [created])
      const { subs } = JSON.parse(await readFile(join(env.ANIRSS_DATA, 'config.json'), 'utf8'))
      const linked = subs.find(item => item.id === linkedId)
      assert.equal(linked.url, created.url + '/relative')
      assert.equal(linked.needsSeed, true)
      assert.equal(linked.lastCheck, null)
      assert.equal(subs.find(item => item.id === subId).url, url)
      assert.equal((await api('subs')).subs.find(item => item.id === subId).seenCount, 0)
    })
  }
  if (rollback) {
    env.ANIRSS_DATA = dir
    // Roll back the client alongside the data copy. Both releases use anirss_sid.
    if (stable) {
      await client.dispose()
      client = await request.newContext({ ...clientOptions, storageState: originalSession })
    }
    await run(previous, async () => {
      await verify(previousVersion)
      await api('auth/logout', {})
      await api('auth/login', credentials)
      await verify(previousVersion)
    })
    console.log('PASS rollback to', previousVersion)
  }
  console.log('PASS Next upgrade and restart: session, login, library, subscription, seen records')
} finally {
  rss.close()
  await client.dispose()
  await rm(root, { recursive: true, force: true, maxRetries: 3 })
}
