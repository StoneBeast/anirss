<script setup lang="ts">
import { computed, ref } from 'vue'
import { icon, relTime, untilTime } from '../../app/www/ui.mjs'
import { useSession, type Snapshot } from './session'

const props = defineProps<{ sub: Snapshot['subs'][number] }>()
const emit = defineEmits<{ edit: []; preview: [] }>()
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
  <article class="sub-card" :class="{disabled: !sub.enabled, 'has-error': sub.lastCheck?.ok === false}">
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
        <button class="icon-btn" aria-label="编辑" title="编辑" :disabled="session.busy" @click="emit('edit')" v-html="icon('edit')"></button>
      </div>
    </div>
    <div class="sub-foot">
      <span>上次检查 <strong>{{ sub.lastCheck ? relTime(sub.lastCheck.at) : '尚未' }}</strong></span>
      <span>下次 <strong>{{ sub.enabled ? untilTime(sub.nextCheckAt) : '已暂停' }}</strong></span>
      <span>已见 <strong>{{ sub.seenCount }}</strong></span>
      <span>累计下载 <strong>{{ sub.totalDownloads }}</strong></span>
      <span v-if="sub.lastCheck?.ok">上次新增 <strong>{{ sub.lastCheck.newCount ?? 0 }}</strong> · 提交 <strong>{{ sub.lastCheck.downloaded ?? 0 }}</strong></span>
    </div>
    <div v-if="sub.lastCheck?.ok === false" class="sub-error">{{ sub.lastCheck.error || '检查失败' }}</div>
    <div v-if="sub.needsSeed" class="sub-error amber">首次成功检查只记录现有条目，不会下载历史内容。之后才会自动下载新增匹配项。</div>
  </article>
</template>

<style scoped>
i { display:contents }
</style>
