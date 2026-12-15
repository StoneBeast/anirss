<script setup lang="ts">
import { useModalDialog } from './useModalDialog'
import { icon, relTime, fmtDate, fmtBytes } from '../../app/www/ui.mjs'
import { ref, onMounted, onUnmounted } from 'vue'
import { useSession, type Snapshot } from './session'

const props = defineProps<{ sub: Snapshot['subs'][number] }>()
const emit = defineEmits<{ close: [] }>()
const session = useSession()
const dialog = useModalDialog()
const result = ref<Awaited<ReturnType<typeof session.preview>>>()
const error = ref('')
const controller = new AbortController()

type Item = NonNullable<typeof result.value>['items'][number]
const loading = ref(false)
async function refresh() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    result.value = await session.preview(props.sub.id, controller.signal)
  } catch (e) {
    if (!controller.signal.aborted) error.value = e instanceof Error ? e.message : '预览失败'
  } finally {
    loading.value = false
  }
}
const feedback = ref('')
async function download(item: Item) {
  if (loading.value) return
  loading.value = true
  feedback.value = error.value = ''
  try {
    feedback.value = await session.downloadItem(props.sub.id, item.key, item.downloaded)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '下载失败'
  } finally {
    loading.value = false
  }
  await session.sync()
  if (!controller.signal.aborted && !error.value) await refresh()
}
async function skip(item: Item) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const updated = await session.skipItem(props.sub.id, item.key, !item.skipped)
    if (result.value && item.seen !== updated.item.seen) result.value.newCount += updated.item.seen ? -1 : 1
    item.skipped = updated.item.skipped
    item.seen = updated.item.seen
  } catch (e) {
    error.value = e instanceof Error ? e.message : '更新失败'
  } finally {
    loading.value = false
  }
}
async function check() {
  await session.checkSub(props.sub.id)
  if (!controller.signal.aborted && !session.error) await refresh()
}
onMounted(() => {
  refresh()
})
onUnmounted(() => controller.abort())
</script>

<template>
  <dialog ref="dialog" class="drawer" aria-labelledby="preview-title" @cancel.prevent="emit('close')">
    <div class="drawer-head">
      <div class="drawer-title-row">
        <div style="flex:1;min-width:0">
          <div class="drawer-title" id="preview-title">{{ sub.name }}</div>
          <div class="drawer-sub">{{ sub.url }}</div>
        </div>
        <button class="icon-btn" aria-label="关闭" @click="emit('close')" v-html="icon('x')"></button>
      </div>
      <template v-if="result">
        <div class="drawer-stats">
          <div class="drawer-stat"><strong>{{ result.total }}</strong><small>总条目</small></div>
          <div class="drawer-stat"><strong>{{ result.matched }}</strong><small>匹配</small></div>
          <div class="drawer-stat"><strong>{{ result.newCount }}</strong><small>新条目</small></div>
          <div class="drawer-stat"><strong>{{ result.items.filter(i => i.downloaded).length }}</strong><small>已提交</small></div>
        </div>
        <div class="small faint">{{ result.feedTitle }} · {{ relTime(result.fetchedAt) }} · <span>共 {{ result.total }} 条，匹配 {{ result.matched }} 条</span></div>
      </template>
    </div>
    <div class="drawer-body">
      <div v-if="loading" role="status" class="qb-empty">正在更新…</div>
      <div v-if="error || session.error" class="notice red" role="alert">{{ error || session.error }}</div>
      <div v-if="feedback" class="notice" role="status">{{ feedback }}</div>
      <div v-if="session.checkMessage" class="notice">{{ session.checkMessage }}</div>
      <div v-if="result && !result.total" class="qb-empty">该 RSS 没有条目</div>
      <div v-for="item in result?.items" :key="item.key" class="feed-item">
        <div class="feed-title">
          <a v-if="/^https?:\/\//i.test(item.link)" :href="item.link" target="_blank" rel="noopener">{{ item.title }}</a>
          <template v-else>{{ item.title }}</template>
        </div>
        <div class="feed-footer">
          <div class="feed-details">
            <div class="feed-meta">
              <span>{{ item.pubDate ? fmtDate(item.pubDate) : '无日期' }}</span>
              <span v-if="item.size">{{ fmtBytes(item.size) }}</span>
              <span v-if="item.torrentUrl">{{ /^magnet:/i.test(item.torrentUrl) ? '磁力' : '种子' }}</span>
            </div>
            <div class="feed-badges">
              <span v-if="item.episodeLabel" class="chip accent">{{ item.episodeLabel }}</span>
              <span v-if="item.skipped" class="badge amber">已跳过</span>
              <span v-else-if="item.downloaded" class="badge green">已提交</span>
              <span v-else-if="item.matched" class="badge" :class="item.downloadable ? 'blue' : 'amber'">{{ item.downloadable ? '匹配' : '匹配 · 无种子' }}</span>
              <span v-else-if="item.reason === 'exclude'" class="badge red">排除</span>
              <span v-else class="badge gray">{{ item.reason === 'include' ? '未命中' : '跳过' }}</span>
              <span class="chip" :class="item.seen ? 'muted' : 'green'">{{ item.seen ? '已见' : '新' }}</span>
            </div>
          </div>
          <div v-if="item.downloadable" class="feed-actions" role="group" aria-label="种子操作">
            <button v-if="!item.skipped" class="icon-btn" :disabled="loading || session.busy" @click="download(item)"
              :aria-label="item.downloaded ? '重新下载' : '下载'" :title="item.downloaded ? '重新下载（忽略本应用的下载记录）' : '下载'"
              v-html="icon(item.downloaded ? 'refresh' : 'download')"></button>
            <button class="icon-btn" :disabled="loading || session.busy" @click="skip(item)"
              :aria-label="item.skipped ? '恢复下载' : '跳过此条'" v-html="icon(item.skipped ? 'undo' : 'circle-slash')"></button>
          </div>
        </div>
      </div>
      <p v-if="result?.truncated">仅显示前 {{ result.items.length }} 条</p>
    </div>
    <div class="drawer-foot">
      <button class="btn btn-primary" :disabled="loading || session.busy" @click="check"><span v-html="icon('refresh')"></span>立即检查并下载</button>
      <button class="btn" :disabled="loading || session.busy" @click="refresh"><span v-html="icon('eye')"></span>重新预览</button>
      <span class="spacer"></span><span class="small faint">预览不产生下载</span>
    </div>
  </dialog>
</template>

<style scoped>
dialog.drawer { margin:0 0 0 auto; padding:0; max-width:100%; max-height:100%; color:inherit }
dialog:not([open]) { display:none }
.drawer-foot { flex-wrap:wrap }
</style>
