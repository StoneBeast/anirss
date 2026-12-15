<script setup lang="ts">
import { computed, ref } from 'vue'
import { icon, relTime, untilTime } from '../../app/www/ui.mjs'
import type { Snapshot } from './session'
import SubForm from './SubForm.vue'

const props = defineProps<{ data: Snapshot }>()
const adding = ref(false)
const upcoming = computed(() => props.data.subs.filter(s => s.enabled)
  .sort((a,b) => (a.nextCheckAt ?? 0) - (b.nextCheckAt ?? 0)).slice(0, 5))
const steps = computed(() => [
  { done: props.data.qb.verifiedAt || props.data.qb.lastTest?.ok, title: '连接 qBittorrent', desc: '填写 WebUI 地址和账号，确保能添加种子' },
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
const badges = new Map([['ok', ['green','已提交']], ['failed', ['red','失败']],
  ['pending', ['blue','提交中']], ['duplicate', ['gray','重复跳过']]])
</script>

<template>
  <header class="page-head">
    <div class="page-heading">
      <span class="page-icon" v-html="icon('nav-overview', 21)"></span>
      <div>
        <h1 class="page-title">总览</h1>
        <p class="page-sub">{{ data.stats.enabled ? data.stats.enabled + ' 个追番已启用自动检查'
          : data.stats.subs ? '当前没有启用的追番。' : '添加第一个追番，开始自动检查 RSS。' }}</p>
      </div>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" @click="adding = true"><span v-html="icon('plus')"></span>新增追番</button>
      <RouterLink class="btn" to="/library"><span v-html="icon('folder')"></span>站点与媒体库</RouterLink>
    </div>
  </header>
  <div v-if="adding" class="next-content"><SubForm @saved="adding = false" @close="adding = false" /></div>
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
                <tr v-for="(x,i) in data.downloads.slice(0,6)" :key="i">
                  <td>
                    <div class="t-title" :title="x.title"><span v-if="x.episodeLabel" class="chip accent t-ep">{{ x.episodeLabel }}</span>{{ x.title }}</div>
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
    </div>
    <div class="stack">
      <div class="card">
        <div class="card-body">
          <div class="qb-head">
            <span class="qb-logo" :class="{ pending: data.qb.baseUrl && !steps[0].done }" v-html="icon('server')"></span>
            <div><div class="qb-name">qBittorrent</div><div class="qb-ver">{{ data.qb.baseUrl?.replace(/^https?:\/\//, '') || '尚未配置' }}{{ data.qb.baseUrl && !steps[0].done ? ' · 尚未验证' : '' }}</div></div>
          </div>
          <div v-if="!data.qb.baseUrl" class="qb-empty">配置 WebUI 地址后即可自动提交种子。</div>
          <div v-else-if="!steps[0].done" class="qb-empty">请先测试 WebUI 连接，确认可以提交种子。</div>
          <div class="configure"><RouterLink class="btn btn-sm" to="/connection"><span v-html="icon('plug')"></span>{{ !data.qb.baseUrl ? '配置 qBittorrent' : steps[0].done ? '查看连接状态' : '去连接' }}</RouterLink></div>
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
.configure { text-align:center; margin-top:12px }
</style>
