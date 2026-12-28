// Start the same assembled Fastify server as the stable package, with separate dev data.
import { fileURLToPath } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const data = fileURLToPath(new URL('../tmp/next-data/', import.meta.url))
await mkdir(data, { recursive: true })
try {
  // Do not migrate a real adjacent/installed QBRSS instance into dev data.
  await writeFile(join(data, 'config.json'), '{}', { flag: 'wx' })
} catch (error) {
  if (error.code !== 'EEXIST') throw error
}
Object.assign(process.env, {
  ANIRSS_NEXT_DEV: '1',
  ANIRSS_HOST: '127.0.0.1',
  ANIRSS_PORT: '8778',
  ANIRSS_DATA: data
})
await import('../dev/start-source.js')
