// Start the existing server with a separate local data directory.
import { fileURLToPath } from 'node:url'
Object.assign(process.env, {
  ANIRSS_HOST: '127.0.0.1',
  ANIRSS_PORT: '8778',
  ANIRSS_DATA: fileURLToPath(new URL('../tmp/next-data/', import.meta.url))
})
await import('../app/server/index.js')
