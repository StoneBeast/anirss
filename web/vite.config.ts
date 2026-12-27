import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const proxy = { '/api/': { target: 'http://127.0.0.1:8778' } }
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [vue(), {
    name: 'anirss-title',
    transformIndexHtml: html => mode === 'stable' ? html.replace('<title>AniRSS Next</title>', '<title>AniRSS 追番台</title>') : html
  }],
  server: { host: '127.0.0.1', strictPort: true, proxy },
  preview: { host: '127.0.0.1', strictPort: true, proxy }
}))
