// 只在解包测试进程中观察实际匹配的路由，不记录请求参数、Cookie 或响应内容。
import { subscribe } from 'node:diagnostics_channel'
import { createRequire } from 'node:module'

// 解包测试只模拟发布源。沿用包内的版本判断、缓存、会话与 HTTP 分发。
const updates = createRequire(process.argv[1])('./updates')
const createChecker = updates.createUpdateChecker
updates.createUpdateChecker = () => createChecker({
  async fetchRelease(url) {
    if (url !== 'https://api.github.com/repos/StoneBeast/anirss/releases/latest') throw Error('Unexpected release URL')
    const release = { tag_name:'v2.0.1', draft:false, prerelease:false }
    return { buffer:Buffer.from(JSON.stringify(release)) }
  }
})

subscribe('fastify.initialization', ({ fastify }) => {
  fastify.addHook('onResponse', async (request, reply) => {
    process.send({ route: request.routeOptions.url, status: reply.statusCode })
  })
})
