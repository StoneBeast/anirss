<script setup lang="ts">
import { computed, ref } from 'vue'
import { icon, relTime, untilTime } from '../../app/www/ui.mjs'
import { useSession, type Snapshot } from './session'

const props = defineProps<{ sub: Snapshot['subs'][number]; grid: boolean }>()
const emit = defineEmits<{ existing: []; remove: []; edit: []; preview: [] }>()
const session = useSession()
const cover = computed(() => props.sub.meta?.hasCover
  ? './api/cover/' + encodeURIComponent(props.sub.id) + '?v=' + (props.sub.meta.fetchedAt || 0) : '')
const failed = ref('')
const links = computed(() => [
  { label:'主页', url:props.sub.meta?.homeUrl },
  { label:'Bangumi', url:props.sub.meta?.bgmUrl }
].filter(link => /^https?:\/\//i.test(link.url ?? '')))
function count(text: string) {
  return text.split(/\r?\n/).filter(line => /^(?!#).+/.test(line.trim())).length
}
</script>

<template>
  <article v-if="grid" class="sub-tile" :title="sub.name" :class="{disabled: !sub.enabled, 'has-error': sub.lastCheck?.ok === false}"
    @click="emit('preview')">
    <div class="tile-cover-wrap">
      <img v-if="cover && cover !== failed" class="tile-cover" :src="cover" alt="" loading="lazy" @error="failed = cover">
      <div v-else class="tile-cover tile-cover-empty">
        <i v-html="icon('rss',30)"></i><span>{{ (sub.meta?.title || sub.name).slice(0,10) }}</span>
      </div>
      <div class="tile-badges">
        <span v-if="!sub.enabled" class="badge gray">已暂停</span>
        <span v-if="sub.checking || sub.queued" class="badge blue">检查中</span>
        <span v-if="sub.lastCheck?.ok === false" class="badge red">异常</span>
        <span v-if="sub.needsSeed" class="chip amber">待初始化</span>
      </div>
      <div class="tile-actions" @click.stop>
        <button class="icon-btn tile-toggle" :class="{off: !sub.enabled}" :aria-label="sub.enabled ? '暂停' : '启用'"
          :disabled="session.busy" @click="session.setEnabled(sub.id,!sub.enabled)" v-html="icon('power',15)"></button>
        <button class="icon-btn" title="立即检查并下载" :disabled="session.busy || sub.checking || sub.queued" @click="session.checkSub(sub.id)" v-html="icon('refresh',15)"></button>
        <button class="icon-btn" title="编辑" :disabled="session.busy" @click="emit('edit')" v-html="icon('edit',15)"></button>
        <button class="icon-btn danger" title="删除追番" :disabled="session.busy" @click="emit('remove')" v-html="icon('trash',15)"></button>
      </div>
    </div>
    <div class="tile-body">
      <div class="tile-name" role="heading" aria-level="2">
        <button class="preview-title" aria-label="预览">{{ sub.meta?.title || sub.name }}</button>
      </div>
      <div v-if="sub.meta?.airWeekday || sub.meta?.episodes || sub.totalDownloads" class="tile-meta">
        <span v-if="sub.meta?.airWeekday" class="chip"><i v-html="icon('clock')"></i>{{ sub.meta.airWeekday }}</span>
        <span v-if="sub.meta?.episodes" class="chip">全 {{ sub.meta.episodes }} 话</span>
        <span v-if="sub.totalDownloads" class="chip"><i v-html="icon('download')"></i>{{ sub.totalDownloads }}</span>
      </div>
      <div class="tile-foot">
        <a v-for="link in links" :key="link.label" :href="link.url" target="_blank" rel="noopener noreferrer" @click.stop>{{ link.label }}</a>
        <span class="tile-time">{{ sub.lastCheck ? relTime(sub.lastCheck.at) : '尚未检查' }}</span>
      </div>
    </div>
  </article>
  <article v-else class="sub-card" :class="{disabled: !sub.enabled, 'has-error': sub.lastCheck?.ok === false}">
    <div class="sub-head">
      <div class="sub-status" :class="{ 'has-cover': cover && cover !== failed }">
        <img v-if="cover && cover !== failed" class="sub-cover" :src="cover" alt="" loading="lazy" @error="failed = cover">
        <span v-else v-html="icon('rss')"></span>
      </div>
      <div class="sub-main">
        <div class="sub-title-row">
          <span class="sub-name" role="heading" aria-level="2">{{ sub.name }}</span>
          <span v-if="!sub.enabled" class="badge gray">已暂停</span>
          <span v-if="sub.checking || sub.queued" class="badge blue">检查中</span>
          <span v-if="sub.needsSeed" class="chip amber">待初始化</span>
          <span v-if="sub.meta?.airWeekday" class="chip">{{ sub.meta.airWeekday }}</span>
        </div>
        <div class="sub-url" :title="sub.url"><i v-html="icon('link')"></i><span>{{ sub.url }}</span></div>
        <div v-if="links.length" class="sub-links">
          <a v-for="link in links" :key="link.label" :href="link.url" target="_blank" rel="noopener noreferrer">{{ link.label }}</a>
        </div>
        <div class="sub-meta">
          <span v-if="count(sub.include)" class="chip accent">包含 {{ count(sub.include) }}</span>
          <span v-else class="chip muted">全部条目</span>
          <span v-if="count(sub.exclude)" class="chip red">排除 {{ count(sub.exclude) }}</span>
          <span class="chip"><i v-html="icon('folder')"></i>{{ sub.savePath || session.data?.paths.find(p => p.id === sub.libraryId)?.name || 'qB 默认路径' }}</span>
          <span class="chip"><i v-html="icon('clock')"></i>每 {{ sub.intervalMin }} 分钟</span>
          <span v-if="sub.category" class="chip purple">{{ sub.category }}</span>
          <span v-if="sub.tags" class="chip">{{ sub.tags }}</span>
        </div>
      </div>
      <div class="sub-actions">
        <button class="switch" :class="{on:sub.enabled}" :disabled="session.busy" :aria-label="sub.enabled ? '暂停' : '启用'"
          @click="session.setEnabled(sub.id, !sub.enabled)"></button>
        <button class="icon-btn" aria-label="预览" title="预览条目" @click="emit('preview')" v-html="icon('eye')"></button>
        <button v-if="sub.meta?.homeUrl || /bangumiId=\d+/i.test(sub.url)" class="icon-btn" title="刷新封面/番组信息"
          :disabled="session.busy" @click="session.refreshMeta(sub.id)" v-html="icon('image')"></button>
        <button class="icon-btn" aria-label="立即检查并下载" title="立即检查并下载" :disabled="session.busy || sub.checking || sub.queued" @click="session.checkSub(sub.id)" v-html="icon('refresh')"></button>
        <button class="icon-btn" aria-label="编辑" title="编辑" :disabled="session.busy" @click="emit('edit')" v-html="icon('edit')"></button>
        <button class="icon-btn danger" aria-label="删除追番" title="删除追番" :disabled="session.busy" @click="emit('remove')" v-html="icon('trash')"></button>
      </div>
    </div>
    <div class="sub-foot">
      <span>上次检查 <strong>{{ sub.lastCheck ? relTime(sub.lastCheck.at) : '尚未' }}</strong></span>
      <span>下次 <strong>{{ sub.enabled ? untilTime(sub.nextCheckAt) : '已暂停' }}</strong></span>
      <span>已见 <strong>{{ sub.seenCount }}</strong></span>
      <span>累计下载 <strong>{{ sub.totalDownloads }}</strong></span>
      <span v-if="sub.lastCheck?.ok">上次新增 <strong>{{ sub.lastCheck.newCount ?? 0 }}</strong> · 提交 <strong>{{ sub.lastCheck.downloaded ?? 0 }}</strong></span>
      <button class="sub-link" :disabled="session.busy || sub.checking" @click="emit('existing')">补下现有</button>
    </div>
    <div v-if="sub.lastCheck?.ok === false" class="sub-error">{{ sub.lastCheck.error || '检查失败' }}</div>
    <div v-if="sub.needsSeed" class="sub-error amber">首次成功检查只记录现有条目，不会下载历史内容。之后才会自动下载新增匹配项。</div>
  </article>
</template>

<style scoped>
i { display:contents }
.preview-title { color:inherit; font:inherit; background:none; border:0; padding:0; cursor:pointer; text-align:left }
</style>
