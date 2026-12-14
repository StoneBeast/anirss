import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const proxy = { '/api/': { target: 'http://127.0.0.1:8778' } }
export default defineConfig({
  base: './',
  plugins: [vue()],
  server: { host: '127.0.0.1', strictPort: true, proxy },
  preview: { host: '127.0.0.1', strictPort: true, proxy }
})
