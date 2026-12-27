<script setup lang="ts">
import { computed, ref } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import PathForm from './PathForm.vue'
import { useSession, type LibraryPath, type Snapshot } from './session'

const props = defineProps<{ data: Snapshot }>()
const session = useSession()
const checks = ref(new Map<string, string>())
const pending = ref(new Set<string>())
const copied = ref(false)
const modal = ref<{ preset?: LibraryPath; removing?: boolean }>()

async function check(root: string) {
  if (pending.value.has(root)) return
  pending.value.add(root)
  checks.value.set(root, '检查中…')
  try {
    const { probe } = await session.probeLibrary(root)
    const label = !probe.exists ? '根目录不存在或不可访问' : probe.writable ? '根目录可写' : '根目录不可写'
    checks.value.set(root, label + ' · ' + probe.message)
  } catch (e) {
    checks.value.set(root, e instanceof Error ? e.message : '检测失败，请重试')
  } finally {
    pending.value.delete(root)
  }
}

async function copyExample() {
  try {
    await navigator.clipboard.writeText('https://mikanime.tv/RSS/Bangumi?bangumiId=3870&subgroupid=203')
    copied.value = true
    window.setTimeout(() => { copied.value = false }, 2000)
  } catch { /* ignore */ }
}

function used(id?: string) {
  return id ? props.data.subs.filter(sub => sub.libraryId === id).length : 0
}

const counts = computed(() => {
  const result = new Map<string, number>()
  for (const { baseId } of props.data.subs) {
    if (baseId) result.set(baseId, (result.get(baseId) ?? 0) + 1)
  }
  return result
})
</script>

<template>
  <header class="page-head">
    <div class="page-heading">
      <span class="page-icon" v-html="icon('folder', 21)"></span>
      <div>
        <h1 class="page-title">站点与媒体库</h1>
        <p class="page-sub">媒体库预设可用于下载和入库。</p>
      </div>
    </div>
  </header>

  <div class="stack">
    <div class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">媒体库预设</h2>
        </div>
        <button class="btn btn-sm" @click="modal = {}"><span v-html="icon('plus')"></span>新增</button>
      </div>
      <div class="card-body" style="padding-top:12px">
        <div v-if="data.paths.length" class="preset-list">
          <div v-for="p in data.paths" :key="p.id" class="preset-item">
            <span class="preset-icon green" v-html="icon('folder', 15)"></span>
            <div class="preset-main">
              <div class="preset-name">{{ p.name }}
                <span v-if="p.isDefault" class="chip green">默认下载</span>
                <span v-if="used(p.id)" class="chip green">{{ used(p.id) }} 个追番</span>
              </div>
              <div class="preset-value" :title="p.root || p.path">{{ p.root || p.path }}</div>
              <div class="preset-meta">存放布局 <code>{{ p.layout || '直接使用目录' }}</code></div>
              <div v-if="!p.root" class="preset-meta">请编辑并修正旧目录</div>
              <div v-else class="preset-meta" aria-live="polite">{{ checks.get(p.root) }}</div>
            </div>
            <div class="preset-actions">
              <button v-if="p.root" class="icon-btn" :disabled="session.busy"
                :title="p.isDefault ? '取消默认下载目录' : '设为默认下载目录'"
                @click="session.setDefaultPath(p.isDefault ? '' : p.id)" v-html="icon('bookmark')"></button>
              <button v-if="p.root" class="icon-btn" title="检查媒体库目录" :disabled="pending.has(p.root)"
                @click="check(p.root)" v-html="icon('search')"></button>
              <button class="icon-btn" title="编辑" @click="modal = { preset: p }" v-html="icon('edit')"></button>
              <button class="icon-btn danger" title="删除" @click="modal = { preset: p, removing: true }" v-html="icon('trash')"></button>
            </div>
          </div>
        </div>
        <div v-else class="qb-empty">还没有媒体库预设<br><button class="btn btn-sm" style="margin-top:10px" @click="modal = {}">添加第一个</button></div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">内置站点</h2>
        </div>
      </div>
      <div class="card-body" style="padding-top:12px">
        <div v-if="data.bases.length" class="preset-list">
          <article v-for="site in data.bases" :key="site.id" class="preset-item">
            <span class="preset-icon" v-html="icon('server', 15)"></span>
            <div class="preset-main">
              <div class="preset-name">
                <h3 style="display:inline;margin:0;font:inherit">{{ site.name }}</h3>
                <span class="chip accent" style="margin-left:6px">{{ counts.get(site.id) ?? 0 }} 个追番</span>
              </div>
              <div class="preset-value" :title="site.url">{{ site.url }}</div>
              <div v-if="site.note" class="preset-meta">{{ site.note }}</div>
            </div>
          </article>
        </div>
        <div v-else class="qb-empty">暂无可用站点</div>
        <div class="notice" style="margin-top:14px">
          <span v-html="icon('info')"></span>
          <div>
            追番地址 = <strong>内置站点</strong> + <strong>路径</strong>（在<RouterLink to="/subs">追番</RouterLink>页面选择）。例如
            <code>https://mikanime.tv</code> + <code>RSS/Bangumi?bangumiId=3870&amp;subgroupid=203</code>
            <button class="btn btn-sm" type="button" style="margin-left:8px" @click="copyExample">
              <span v-html="icon('copy')"></span>{{ copied ? '已复制' : '复制示例' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <PathForm v-if="modal" v-bind="modal" :used="used(modal.preset?.id)" @close="modal = undefined" />
</template>
