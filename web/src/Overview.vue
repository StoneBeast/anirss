<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { fmtSpeed, icon, relTime, untilTime } from '../../app/www/ui.mjs'
import { extraDisplay } from './extras-helpers'
import { useSession, type Snapshot } from './session'
import SubForm from './SubForm.vue'

const props = defineProps<{ data: Snapshot }>()
const session = useSession()
const adding = ref(false)
const refreshingExtras = ref(false)
const controller = new AbortController()

let qbTimer: number | undefined
function refreshVisible() {
  if (document.visibilityState === 'visible' && session.auth?.authenticated) {
    void session.loadQbLive(false, controller.signal)
  }
}
onMounted(() => {
  document.addEventListener('visibilitychange', refreshVisible, { signal: controller.signal })
  void session.loadQbLive(false, controller.signal)
  qbTimer = window.setInterval(refreshVisible, 30000)
})
onUnmounted(() => {
  clearInterval(qbTimer)
  controller.abort()
})

function safeUrl(value?: string) {
  try {
    const u = new URL(String(value || ''))
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '#'
  } catch {
    return '#'
  }
}

function hostOf(value?: string) {
  try { return new URL(String(value || '')).host } catch { return String(value || '') }
}

async function refreshExtras() {
  if (refreshingExtras.value) return
  refreshingExtras.value = true
  try {
    await session.refreshExtrasStatus()
  } finally {
    refreshingExtras.value = false
  }
}

const upcoming = computed(() => props.data.subs.filter(s => s.enabled)
  .sort((a, b) => (a.nextCheckAt ?? 0) - (b.nextCheckAt ?? 0)).slice(0, 5))
const steps = computed(() => [
  { done: Boolean(props.data.qb.verifiedAt || props.data.qb.lastTest?.ok), title: '连接 qBittorrent', desc: '填写 WebUI 地址和账号，确保能添加种子' },
  { done: props.data.stats.subs > 0, title: '新增追番', desc: '选内置站点 + 路径，配合包含/排除正则' }
])
const cards = computed(() => {
  const { stats: s, extras } = props.data
  const normal = extras.filter(x => x.ok && !/error|missing/i.test(x.qb?.state ?? ''))
  const completed = normal.filter(x => (x.qb?.progress ?? 0) >= 0.9999).length
  return [
    ['rss', 'blue', s.subs, '追番总数', `${s.enabled} 启用 · ${s.due} 待检查`],
    ['nav-extras', 'amber', extras.length, '补番总数', `${completed} 已下载 · ${extras.length - normal.length} 异常`],
    ['download', 'green', s.downloadsToday, '今日追番提交', `累计成功 ${s.downloadsTotal}`],
    ['alert', s.failed ? 'red' : 'green', s.failed, '追番提交失败',
      s.pending ? `${s.pending} 条提交中` : s.failed ? '可在下载记录重试' : '暂无失败记录']
  ] as const
})
const badges = new Map([['ok', ['green', '已提交']], ['failed', ['red', '失败']],
  ['pending', ['blue', '提交中']], ['duplicate', ['gray', '重复跳过']]])
</script>

<template>
  <header class="page-head">
    <div class="page-heading">
      <span class="page-icon" v-html="icon('nav-overview', 21)"></span>
      <div>
        <h1 class="page-title">总览</h1>
        <p class="page-sub">{{ data.stats.enabled ? data.stats.enabled + ' 个追番已启用自动检查'
          : data.stats.subs ? '当前没有启用的追番。'
          : data.extras.length ? '暂无自动追番，补番任务可在下方查看。' : '添加第一个追番，开始自动检查 RSS。' }}</p>
      </div>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" @click="adding = true"><span v-html="icon('plus')"></span>新增追番</button>
      <RouterLink class="btn" to="/library"><span v-html="icon('folder')"></span>站点与媒体库</RouterLink>
    </div>
  </header>
  <SubForm v-if="adding" @saved="adding = false" @close="adding = false" />
  <div v-if="steps.some(step => !step.done)" class="card onboarding">
    <div class="card-head">
      <div class="card-title">三步开始</div>
      <span class="chip accent"><span v-html="icon('zap')"></span>自动化</span>
    </div>
    <div class="card-body">
      <div class="setup">
        <div v-for="(step,i) in steps" :key="step.title" class="setup-item" :class="{ done: step.done }">
          <span class="setup-num" v-html="step.done ? icon('check',13) : String(i+1)"></span>
          <div class="setup-main"><strong>{{ step.title }}</strong><small>{{ step.desc }}</small></div>
          <span v-if="step.done" class="setup-state">已完成</span>
          <RouterLink v-else-if="i === 0" class="btn btn-sm" to="/connection">去连接<span v-html="icon('chevron-right')"></span></RouterLink>
          <button v-else class="btn btn-sm" @click="adding = true">新增追番<span v-html="icon('chevron-right')"></span></button>
        </div>
      </div>
    </div>
  </div>
  <section class="stats">
    <div v-for="[name,hue,value,label,foot] in cards" :key="label" class="stat" :class="'hue-' + hue">
      <div class="stat-top">
        <span class="stat-icon" v-html="icon(name,15)"></span><span class="stat-foot">{{ foot }}</span>
      </div>
      <div class="stat-value">{{ value }}</div><div class="stat-label">{{ label }}</div>
    </div>
  </section>
  <div class="layout-2">
    <div class="stack">
      <div class="card">
        <div class="card-head">
          <div class="card-title">最近追番下载</div>
          <RouterLink class="card-link" to="/downloads">全部记录<span v-html="icon('chevron-right')"></span></RouterLink>
        </div>
        <div class="card-body">
          <div v-if="data.downloads.length" class="table-wrap">
            <table class="table recent-table">
              <thead><tr><th>条目</th><th>时间</th><th>状态</th></tr></thead>
              <tbody>
                <tr v-for="x in data.downloads.slice(0,6)" :key="x.id">
                  <td>
                    <div class="t-title" :title="x.title"><span v-if="x.episodeLabel" class="chip accent t-ep">{{ x.episodeLabel }}</span> {{ x.title }}</div>
                    <div class="t-sub">{{ x.savePath || 'qBittorrent 默认路径' }}</div>
                  </td>
                  <td class="t-time">{{ relTime(x.createdAt) }}</td>
                  <td><span class="badge" :class="badges.get(x.status)?.[0] ?? 'gray'">{{ badges.get(x.status)?.[1] ?? x.status }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="qb-empty">还没有下载记录。添加追番后，匹配到的新条目会自动出现在这里。</div>
        </div>
      </div>

      <section class="card" aria-label="最近补番">
        <div class="card-head">
          <div class="card-title">最近补番</div>
          <button class="btn extra-refresh" type="button" :disabled="refreshingExtras" aria-label="刷新补番状态" title="刷新补番状态" @click="refreshExtras" v-html="icon('refresh')"></button>
          <RouterLink class="card-link" to="/extras">全部补番<span v-html="icon('chevron-right')"></span></RouterLink>
        </div>
        <div class="card-body">
          <template v-if="data.extras.length">
            <div v-for="x in data.extras.slice(0, 5)" :key="x.id" class="next-item">
              <div style="flex:1;min-width:0">
                <div class="t-title" :title="x.name">{{ x.name }}</div>
                <div v-if="x.ok && x.qb" class="extra-progress">
                  <div class="progress" role="progressbar" aria-label="下载进度" :aria-valuenow="extraDisplay(x).pct">
                    <span :style="{ width: extraDisplay(x).pct + '%' }"></span>
                  </div>
                  {{ extraDisplay(x).pct }}%
                </div>
              </div>
              <span class="t-time">{{ relTime(x.createdAt) }}</span>
              <span class="badge" :class="extraDisplay(x).badgeColor">{{ extraDisplay(x).badgeText }}</span>
            </div>
          </template>
          <div v-else class="qb-empty">暂无补番记录，可在补番页添加磁力链接或种子文件。</div>
        </div>
      </section>
    </div>
    <div class="stack">
      <div class="card" id="overview-qb-card">
        <div class="card-body">
          <template v-if="!data.qb.baseUrl">
            <div class="qb-head">
              <span class="qb-logo" v-html="icon('server')"></span>
              <div><div class="qb-name">qBittorrent</div><div class="qb-ver">尚未配置</div></div>
            </div>
            <div class="qb-empty">配置 WebUI 地址后即可自动提交种子。</div>
            <div class="configure"><RouterLink class="btn btn-sm" to="/connection"><span v-html="icon('plug')"></span>配置 qBittorrent</RouterLink></div>
          </template>
          <template v-else-if="!data.qb.verifiedAt && !data.qb.lastTest">
            <div class="qb-head">
              <span class="qb-logo pending" v-html="icon('server')"></span>
              <div style="min-width:0;flex:1"><div class="qb-name">qBittorrent</div><div class="qb-ver">{{ hostOf(data.qb.baseUrl) }} · 尚未验证</div></div>
            </div>
            <div class="qb-empty">完成连接测试后，这里会显示 qBittorrent 版本、速度和活动任务。</div>
            <div class="configure"><RouterLink class="btn btn-sm" to="/connection"><span v-html="icon('plug')"></span>去连接</RouterLink></div>
          </template>
          <template v-else-if="!session.qbLive">
            <div class="qb-head">
              <span class="qb-logo" v-html="icon('server')"></span>
              <div><div class="qb-name">qBittorrent</div><div class="qb-ver">正在读取状态…</div></div>
            </div>
            <div class="qb-empty"><span class="spinner" style="display:inline-block;vertical-align:-2px"></span> 连接中</div>
          </template>
          <template v-else-if="!session.qbLive.ok">
            <div class="qb-head">
              <span class="qb-logo error" v-html="icon('server')"></span>
              <div><div class="qb-name">qBittorrent</div><div class="qb-ver">连接异常</div></div>
              <RouterLink class="card-link" style="margin-left:auto" to="/connection">设置</RouterLink>
            </div>
            <div class="qb-error">{{ session.qbLive.error || '无法连接 qBittorrent' }}</div>
            <div class="configure"><RouterLink class="btn btn-sm" to="/connection"><span v-html="icon('plug')"></span>检查连接</RouterLink></div>
          </template>
          <template v-else>
            <div class="qb-head">
              <span class="qb-logo" v-html="icon('server')"></span>
              <div style="min-width:0;flex:1">
                <div class="qb-name">qBittorrent</div>
                <div class="qb-ver">{{ session.qbLive.version || '' }} · WebAPI {{ session.qbLive.webapi || '—' }}</div>
              </div>
              <a class="icon-btn" :href="safeUrl(data.qb.baseUrl)" target="_blank" rel="noopener" title="打开 qBittorrent WebUI" v-html="icon('external')"></a>
            </div>
            <div class="speed-row">
              <div class="speed down"><small>DOWNLOAD</small><strong>{{ fmtSpeed(session.qbLive.dlSpeed || 0) }}</strong></div>
              <div class="speed up"><small>UPLOAD</small><strong>{{ fmtSpeed(session.qbLive.upSpeed || 0) }}</strong></div>
            </div>
            <template v-if="session.qbLive.active?.length">
              <div v-for="(t, idx) in session.qbLive.active.slice(0, 3)" :key="idx" class="torrent">
                <div class="torrent-top">
                  <span class="torrent-name" :title="t.name">{{ t.name }}</span>
                  <span class="torrent-meta">{{ Math.round((t.progress || 0) * 100) }}% · {{ fmtSpeed(t.dlspeed || 0) }}</span>
                </div>
                <div class="bar"><div class="bar-inner" :style="{ width: Math.min(100, Math.max(0, (t.progress || 0) * 100)) + '%' }"></div></div>
              </div>
            </template>
            <div v-else class="qb-empty">当前没有正在下载的任务</div>
          </template>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><div class="card-title">下次追番检查</div></div>
        <div class="card-body">
          <div v-if="upcoming.length" class="next-list">
            <div v-for="sub in upcoming" :key="sub.id" class="next-item">
              <span class="next-dot"></span><span class="next-name" :title="sub.name">{{ sub.name }}</span>
              <span class="next-time">{{ untilTime(sub.nextCheckAt) }}</span>
            </div>
          </div>
          <div v-else class="qb-empty">暂无启用的追番</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.onboarding { margin-bottom:16px; border-color:rgba(56,182,255,.16) }
.card-head + .card-body { padding-top:10px }
.onboarding .card-body { padding-top:6px }
.qb-logo.pending { background:var(--amber-soft); color:var(--amber) }
.qb-logo.error { background:var(--red-soft); color:var(--red) }
.configure { text-align:center; margin-top:12px }
</style>
