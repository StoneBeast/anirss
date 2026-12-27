import { ref, watchEffect } from 'vue'
import manga from '../../app/www/style.css?inline'
import classic from '../../app/www/style-classic.css?inline'
import '../../app/www/auth.css'

const prefix = import.meta.env.MODE === 'stable' ? 'anirss-' : 'anirss-next.'
function read(key: string) {
  try { return localStorage.getItem(prefix + key) } catch { return null }
}
const saved = read('theme')
export const dark = ref(saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches)
export const isClassic = ref(read('appearance') === 'classic')
const sheet = document.createElement('style')
document.head.prepend(sheet)
watchEffect(() => {
  const style = isClassic.value ? 'classic' : 'manga'
  const theme = dark.value ? 'dark' : 'light'
  const root = document.documentElement
  if (root.dataset.appearance !== style) sheet.textContent = isClassic.value ? classic : manga
  root.dataset.appearance = style
  root.dataset.theme = theme
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = isClassic.value ? (dark.value ? '#070b11' : '#f4f7fb') : (dark.value ? '#18132b' : '#fff4e7')
  try {
    localStorage.setItem(prefix + 'theme', theme)
    localStorage.setItem(prefix + 'appearance', style)
  } catch { /* 禁用存储时只在当前页面生效 */ }
})
