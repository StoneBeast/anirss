// 只在解包测试进程中观察实际匹配的路由，不记录请求参数、Cookie 或响应内容。
import { subscribe } from 'node:diagnostics_channel'

subscribe('fastify.initialization', ({ fastify }) => {
  fastify.addHook('onResponse', async (request, reply) => {
    process.send({ route: request.routeOptions.url, status: reply.statusCode })
  })
})
