<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { useSession } from './session'

const session = useSession()
const key = 'anirss-next.theme'
const saved = localStorage.getItem(key)
const dark = ref(saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches)
watchEffect(() => {
  document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
})
function toggleTheme() {
  dark.value = !dark.value
  localStorage.setItem(key, dark.value ? 'dark' : 'light')
}
</script>

<template>
  <header>
    <strong>AniRSS <small>NEXT</small></strong>
    <nav v-if="session.data" aria-label="主导航">
      <RouterLink to="/overview">总览</RouterLink>
      <RouterLink to="/subs">追番</RouterLink>
      <RouterLink to="/downloads">下载记录</RouterLink>
      <RouterLink to="/connection">下载器</RouterLink>
      <RouterLink to="/proxy">网络代理</RouterLink>
      <RouterLink to="/library">站点</RouterLink>
    </nav>
    <button class="secondary" @click="toggleTheme">{{ dark ? '浅色' : '深色' }}</button>
    <button v-if="session.auth?.authenticated" :disabled="session.busy" @click="session.sync('logout')">退出登录</button>
  </header>
</template>
