<script setup lang="ts">
import { useRoute } from 'vue-router'
import { useSession } from './session'
import { isClassic } from './appearance'
import ThemeToggle from './ThemeToggle.vue'
import { icon } from '../../app/www/ui.mjs'
import logo from '../../app/www/favicon.png'

const session = useSession()
const route = useRoute()
const entries = [
  ['overview', '总览', 'nav-overview', 'manga-overview'],
  ['subs', '追番', 'nav-subs', 'manga-subs'],
  ['downloads', '下载记录', 'nav-downloads', 'manga-downloads'],
  ['library', '站点与媒体库', 'server', 'manga-library'],
  ['connection', '设置', 'nav-settings', 'manga-settings']
]
</script>

<template>
  <div class="shell">
    <aside class="sidebar">
      <RouterLink class="brand" to="/overview" aria-label="AniRSS 追番台">
        <img class="brand-mark" :src="logo" width="42" height="42" alt="">
        <span class="brand-text"><strong>AniRSS</strong><small>追番台 · 下载中心</small></span>
      </RouterLink>
      <nav class="nav" aria-label="主导航">
        <RouterLink v-for="[id, label, classic, manga] in entries" :key="id" :to="'/' + id"
          active-class="active" :class="{ active: id === 'connection' && route.path === '/proxy' }" :data-nav="id">
          <span class="nav-icon" v-html="icon(isClassic ? classic : manga)"></span>
          <span>{{ label }}</span>
          <span v-if="id === 'subs'" class="nav-count">{{ session.data?.subs.length || '' }}</span>
        </RouterLink>
      </nav>
      <div class="side-bottom">
        <RouterLink class="side-conn" to="/connection">
          <span class="dot"></span>
          <span class="side-conn-main"><strong>qBittorrent</strong>
            <small>{{ session.data?.qb.baseUrl ? '查看连接状态' : '尚未配置' }}</small>
          </span>
          <span class="side-conn-arrow" v-html="icon('arrow-up-right')"></span>
        </RouterLink>
        <div class="side-meta">Next <span class="side-meta-sep"></span>本地服务
          <button class="side-logout" :disabled="session.busy" @click="session.sync('logout')">退出登录</button>
        </div>
      </div>
    </aside>
    <main class="main">
      <header class="topbar">
        <div class="topbar-left">
          <span class="topbar-crumb">{{ entries.find(([id]) => '/' + id === route.path)?.[1] || '设置' }}</span>
        </div>
        <div class="topbar-right">
          <ThemeToggle />
          <button class="btn btn-ghost" :disabled="session.busy" @click="session.sync()">
            <span v-html="icon('refresh')"></span>刷新数据
          </button>
          <button class="btn mobile-exit" :disabled="session.busy" @click="session.sync('logout')">退出登录</button>
        </div>
      </header>
      <section class="view" aria-live="polite">
        <div v-if="route.path === '/connection' || route.path === '/proxy'" class="options">
          <RouterLink class="btn" active-class="btn-primary" to="/connection">下载器</RouterLink>
          <RouterLink class="btn" active-class="btn-primary" to="/proxy">网络代理</RouterLink>
          <button class="btn" @click="isClassic = !isClassic">{{ isClassic ? '漫画风格' : '经典风格' }}</button>
        </div>
        <slot />
      </section>
    </main>
  </div>
</template>

<style scoped>
.options { display:flex; gap:8px; flex-wrap:wrap; margin-bottom:18px }
.mobile-exit { display:none }
@media(max-width:900px) { .mobile-exit { display:inline-flex } }
</style>
