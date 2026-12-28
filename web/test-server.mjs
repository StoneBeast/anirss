import { once } from 'node:events'
import { createServer } from 'node:net'
import { createInterface } from 'node:readline'

// Keep one origin across upgrade restarts, independent of other test processes.
export async function testServer() {
  const host = '127.0.0.1'
  const listener = createServer()
  listener.listen(0, host)
  await once(listener, 'listening')
  const { port } = listener.address()
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()))
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(ANIRSS_|QBRSS_|TRIM_|NODE_OPTIONS$)/i.test(key)))
  Object.assign(env, { ANIRSS_HOST: host, ANIRSS_PORT: String(port) })
  return { host, port, origin: `http://${host}:${port}`, env }
}

// Only trust a complete announcement from this child, never a port probe.
export function waitForServer(child, origin) {
  return new Promise((resolve, reject) => {
    const lines = createInterface({ input: child.stdout })
    const timer = setTimeout(() => finish(Error('Test server startup timed out')), 10000)
    const exited = () => finish(Error('Test server exited before listening'))
    function finish(error) {
      clearTimeout(timer)
      child.off('exit', exited)
      child.off('error', finish)
      lines.close()
      child.stdout.resume()
      if (error) reject(error)
      else resolve()
    }
    child.once('error', finish)
    child.once('exit', exited)
    lines.on('line', line => {
      if (line === '[anirss] listening on ' + origin) finish()
    })
  })
}
