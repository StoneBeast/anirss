<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useSession } from './session'
import { isClassic } from './appearance'
import ThemeToggle from './ThemeToggle.vue'
import { fmtSpeed, icon } from '../../app/www/ui.mjs'
import logo from '../../app/www/favicon.png'

const session = useSession()
const route = useRoute()
const clock = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium', hour12: false })
const time = ref(clock.format())
const timer = window.setInterval(() => { time.value = clock.format() }, 1000)
const pollTimer = window.setInterval(() => {
  if (document.visibilityState === 'visible' && session.auth?.authenticated) {
    void session.pollState()
    session.checkForUpdatesIfDue()
  }
}, 12000)
const liveController = new AbortController()
function onVisible() {
  if (document.visibilityState === 'visible' && session.auth?.authenticated) {
    void session.pollState()
    void session.loadQbLive(false, liveController.signal)
    session.checkForUpdatesIfDue()
  }
}
onMounted(() => document.addEventListener('visibilitychange', onVisible))
onUnmounted(() => {
  liveController.abort()
  clearInterval(timer)
  clearInterval(pollTimer)
  document.removeEventListener('visibilitychange', onVisible)
})
const refreshTimers = new Set<number>()
onUnmounted(() => refreshTimers.forEach(id => clearTimeout(id)))
async function refreshAll() {
  await session.sync()
  if (session.data) await session.loadQbLive(true, liveController.signal)
}
async function checkAll() {
  await session.checkSub()
  if (!session.data?.subs.some(s => s.enabled)) return
  for (const delay of [1200, 6000]) {
    const id = window.setTimeout(() => {
      refreshTimers.delete(id)
      if (session.data && !session.busy) session.sync()
    }, delay)
    refreshTimers.add(id)
  }
}
const qb = computed(() => session.data?.qb)
const connection = computed(() => {
  const live = session.qbLive
  const saved = qb.value
  if (live?.ok) return {
    color: 'green', label: live.version ? 'qB ' + live.version : 'qB 已连接',
    detail: (live.version || '已连接') + ' · ↓ ' + fmtSpeed(live.dlSpeed || 0)
  }
  if (live && !live.ok) return { color: 'red', label: 'qB 异常', detail: 'qBittorrent 连接异常' }
  if (saved?.lastTest?.ok === false) return { color: 'red', label: '连接失败', detail: 'qBittorrent 连接失败' }
  const verified = saved?.verifiedAt || saved?.lastTest?.ok
  return {
    color: verified ? 'green' : 'amber',
    label: !saved?.baseUrl ? '未配置' : verified ? '已验证' : '未验证',
    detail: saved?.baseUrl?.replace(/^https?:\/\//, '') || '尚未配置'
  }
})
const showUpdateBanner = computed(() => {
  const r = session.updateResult
  return route.path !== '/connection' && Boolean(r?.updateAvailable && r.latestVersion) && session.dismissedUpdate !== r?.latestVersion
})
function safeReleaseUrl(value?: string) {
  try {
    const u = new URL(String(value || ''))
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '#'
  } catch {
    return '#'
  }
}
const entries = [
  ['overview', '总览', 'nav-overview', 'manga-overview'],
  ['subs', '追番', 'nav-subs', 'manga-subs'],
  ['extras', '补番', 'nav-extras', 'manga-extras'],
  ['downloads', '下载记录', 'nav-downloads', 'manga-downloads'],
  ['media-library', '管理媒体库', 'nav-library', 'manga-media-library'],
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
          active-class="active" :class="{ active: id === 'connection' && ['/proxy', '/security'].includes(route.path) }" :data-nav="id">
          <span class="nav-icon" v-html="icon(isClassic ? classic : manga)"></span>
          <span>{{ label }}</span>
          <span v-if="id === 'subs'" class="nav-count">{{ session.data?.subs.length || '' }}</span>
          <span v-if="id === 'extras'" class="nav-count">{{ session.data?.extras.length || '' }}</span>
        </RouterLink>
      </nav>
      <div class="side-bottom">
        <RouterLink class="side-conn" to="/connection">
          <span class="dot" :class="connection.color"></span>
          <span class="side-conn-main"><strong>qBittorrent</strong>
            <small>{{ connection.detail }}</small>
          </span>
          <span class="side-conn-arrow" v-html="icon('arrow-up-right')"></span>
        </RouterLink>
        <div class="side-meta">
          <span>v{{ session.data?.app?.version || 'Next' }}</span>
          <span class="side-meta-sep"></span>
          <span>本地服务</span>
          <span class="side-meta-sep"></span>
          <button class="side-logout" :disabled="session.busy" @click="session.sync('logout')">退出登录</button>
        </div>
      </div>
    </aside>
    <main class="main">
      <header class="topbar">
        <div class="topbar-left">
          <span class="topbar-crumb">{{ entries.find(([id]) => '/' + id === route.path)?.[1] || '设置' }}</span>
          <span class="topbar-live">{{ time }}</span>
        </div>
        <div class="topbar-right">
          <ThemeToggle />
          <RouterLink class="status-pill" to="/connection" :title="connection.detail">
            <span class="dot" :class="connection.color"></span>
            <span class="status-label">{{ connection.label }}</span>
          </RouterLink>
          <button class="btn btn-ghost refresh-data" aria-label="刷新数据" title="刷新数据" :disabled="session.busy" @click="refreshAll">
            <span v-html="icon('refresh')"></span><span>刷新数据</span>
          </button>
          <button v-if="route.path === '/overview' || route.path === '/subs'" class="btn btn-ghost" id="check-all-btn" :disabled="session.busy" @click="checkAll">
            <span v-html="icon('refresh')"></span><span>全部检查</span>
          </button>
          <button class="btn mobile-exit" aria-label="退出登录" title="退出登录" :disabled="session.busy" @click="session.sync('logout')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5" />
            </svg>
          </button>
        </div>
      </header>
      <section class="view" aria-live="polite">
        <div v-if="showUpdateBanner && session.updateResult?.latestVersion" class="notice" role="status" data-update-banner>
          <span v-html="icon('info')"></span>
          <div style="flex:1">
            <strong>发现 AniRSS 新版本 v{{ session.updateResult.latestVersion }}</strong> · 前往发布页自行下载新版。
            <a class="btn btn-sm" style="margin-left:8px" :href="safeReleaseUrl(session.updateResult.releaseUrl)" target="_blank" rel="noopener"
              @click="session.dismissUpdateReminder(session.updateResult.latestVersion)">前往发布页</a>
          </div>
          <button class="icon-btn" aria-label="关闭更新提醒" @click="session.dismissUpdateReminder(session.updateResult.latestVersion)" v-html="icon('x')"></button>
        </div>
        <div v-if="session.checkMessage" class="notice">
          {{ session.checkMessage }}
          <button class="icon-btn" aria-label="关闭检查提示" @click="session.checkMessage = ''" v-html="icon('x')"></button>
        </div>
        <slot />
      </section>
    </main>
  </div>
</template>

<style scoped>
.mobile-exit { display:none }
@media (max-width:900px) {
  .topbar-right { flex-wrap:wrap }
  .mobile-exit { display:inline-flex; width:36px; padding:0 }
}
@media (max-width:640px) {
  .topbar-right { gap:4px; flex-wrap:nowrap }
  .topbar-right > button { flex:none }
  .refresh-data { width:36px; padding:0 }
  .refresh-data span:last-child, #check-all-btn span:first-child { display:none }
  #check-all-btn { padding-inline:7px }
  .status-pill { padding-inline:8px; min-width:0 }
  .status-label { overflow:hidden; text-overflow:ellipsis }
  .status-pill .dot { flex:none }
}
</style>
