<script setup lang="ts">
import { substituteName } from './download-path'
import { nextTick, watch, computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { fmtDate, fmtBytes, icon } from '../../app/www/ui.mjs'
import { useSession, type Snapshot, type SubPreset } from './session'

const emit = defineEmits<{ close: []; saved: [] }>()
const session = useSession()
const dialog = ref<HTMLDialogElement>()
const { original, preset, example } = defineProps<{ example?: boolean; preset?: SubPreset; original?: Snapshot['subs'][number] }>()
const draftId = original?.id ?? ''
const savedDraft = !preset && !example && session.subDraft?.id === draftId ? session.subDraft : null
if (savedDraft) session.subDraft = null
const form = reactive(savedDraft ? {
  baseId: savedDraft.baseId, path: savedDraft.path,
  name: savedDraft.name, url: savedDraft.url, include: savedDraft.include, exclude: savedDraft.exclude,
  intervalMin: savedDraft.intervalMin, maxPerCheck: savedDraft.maxPerCheck, enabled: savedDraft.enabled
} : original ? {
  baseId: original.baseId, path: original.path,
  name: original.name, url: original.url, include: original.include, exclude: original.exclude,
  intervalMin: original.intervalMin, maxPerCheck: original.maxPerCheck, enabled: original.enabled
} : {
  baseId: session.data?.bases[0]?.id ?? '', path: '', name: '', url: '', include: '', exclude: '', intervalMin: 10, maxPerCheck: 5, enabled: true,
  ...preset
})
const resetSeen = ref(false)
const category = ref(savedDraft ? savedDraft.category : (original?.category ?? ''))
const tags = ref(savedDraft ? savedDraft.tags : (original?.tags ?? ''))
const libraries = computed(() => session.data?.paths.filter(p => p.root) ?? [])
const libraryId = ref(savedDraft ? savedDraft.libraryId : (original ? original.libraryId : libraries.value.find(p => p.isDefault)?.id ?? ''))
const library = computed(() => libraries.value.find(p => p.id === libraryId.value))
const directory = ref(savedDraft ? savedDraft.savePath : (original?.savePath ?? ''))
const season = ref<number | ''>(savedDraft ? savedDraft.librarySeason : (original?.librarySeason || ''))
const seriesName = ref(savedDraft ? savedDraft.seriesName : (original?.seriesName || original?.name || ''))
const dirty = ref(Boolean(savedDraft))
let settled = false
const series = computed(() => {
  const names = session.data?.subs.map(s => s.seriesName || s.name) ?? []
  for (const extra of session.data?.extras ?? []) if (extra.seriesName) names.push(extra.seriesName)
  return [...new Set(names)].sort((a, b) => a.localeCompare(b))
})
const savePath = computed(() => substituteName(directory.value, form.name))
const layout = computed(() => savePath.value ? '' : library.value?.layout ?? '')
const pathLabel = ref('')
watch(() => ({
  libraryId: savePath.value ? '' : library.value?.id ?? '',
  name: form.name, seriesName: seriesName.value, season: season.value
}), (context, _, cleanup) => {
  if (!context.libraryId) {
    pathLabel.value = savePath.value || 'qBittorrent 默认下载目录'
    return
  }
  pathLabel.value = '正在展开目录…'
  const controller = new AbortController()
  const timer = setTimeout(async () => {
    try {
      const result = await session.resolveLibrary(context, controller.signal)
      if (!controller.signal.aborted) pathLabel.value = result.import.error || result.import.path || 'qBittorrent 默认下载目录'
    } catch (e) {
      if (!controller.signal.aborted) pathLabel.value = e instanceof Error ? e.message : '目录展开失败'
    }
  }, 150)
  cleanup(() => {
    clearTimeout(timer)
    controller.abort()
  })
}, { immediate: true })
const error = ref('')
const lastSite = ref(form.baseId)
const siteUrl = computed(() => session.data?.bases.find(b => b.id === form.baseId)?.url ?? '')
const finalUrl = computed(() => {
  if (!form.baseId) return form.url
  if (!form.path) return siteUrl.value
  if (/^https?:/i.test(form.path)) return form.path
  return siteUrl.value.replace(/\/+$/, '') + '/' + form.path.replace(/^\/+/, '')
})
const customName = ref(savedDraft ? savedDraft.customName : !!form.name)
const hint = ref('')
const kind = ref('')
watch([finalUrl, customName], ([url, custom], _, cleanup) => {
  hint.value = ''
  if (custom || !/^https?:\/\//i.test(url) || !URL.canParse(url)) return
  const parsed = new URL(url)
  if (parsed.pathname === '/' && !parsed.search) return
  const controller = new AbortController()
  kind.value = 'loading'
  hint.value = '正在从追番地址获取名称…'
  const timer = setTimeout(async () => {
    try {
      const { name } = await session.resolveName(url, controller.signal)
      if (controller.signal.aborted || customName.value) return
      if (name) form.name = name
      kind.value = name ? 'ok' : 'warn'
      hint.value = name ? '已从追番地址获取：' + name : '没有获取到名称，请手动填写'
    } catch (e) {
      if (controller.signal.aborted) return
      kind.value = 'warn'
      hint.value = '自动获取名称失败：' + (e instanceof Error ? e.message : '请求失败')
    }
  }, 550)
  cleanup(() => {
    clearTimeout(timer)
    controller.abort()
  })
}, { immediate: true })

function changeMode(full: boolean) {
  if (full === Boolean(form.baseId)) dirty.value = true
  if (full && form.baseId) {
    lastSite.value = form.baseId
    if (!form.url && form.path) form.url = finalUrl.value
    form.baseId = ''
  } else if (!full && !form.baseId) {
    form.baseId = lastSite.value || session.data?.bases[0]?.id || ''
  }
  error.value = ''
}
onMounted(() => dialog.value?.showModal())

const chips = {
  include: ['1080p', '720p', '简日|繁日', '简体|繁体', 'Baha|WEB-DL', '\\d{1,3}'],
  exclude: ['合集|SP|OVA', '预告|PV', 'NCOP|NCED', '\\d{1,3}-\\d{1,3}']
}
async function insert(key: keyof typeof chips, value: string) {
  dirty.value = true
  const current = form[key]
  form[key] += (current && !current.endsWith('\n') ? '\n' : '') + value
  await nextTick()
  const area = dialog.value?.querySelector<HTMLTextAreaElement>('#f-' + key)
  area?.focus()
  area?.setSelectionRange(form[key].length, form[key].length)
}
const regexError = computed(() => {
  for (const text of [form.include, form.exclude]) {
    for (const [index, line] of text.split(/\r?\n/).entries()) {
      const pattern = line.trim()
      if (!pattern || pattern.startsWith('#')) continue
      try { new RegExp(pattern, 'i') } catch (e) {
        return '第 ' + (index + 1) + ' 行正则无效：' + (e instanceof Error ? e.message : pattern)
      }
    }
  }
  return ''
})
const result = ref<Awaited<ReturnType<typeof session.previewDraft>>>()
const box = ref<HTMLElement>()
const failure = ref('')
const loading = ref(false)
let pending: AbortController | undefined
function invalidate() {
  pending?.abort()
  loading.value = false
  failure.value = ''
  result.value = undefined
}
watch([finalUrl, () => form.include, () => form.exclude], invalidate)
onBeforeUnmount(invalidate)

async function previewDraft() {
  if (loading.value || regexError.value) return
  invalidate()
  if (form.baseId ? !form.path || /^https?:/i.test(form.path) : !form.url) {
    failure.value = form.baseId ? '请输入相对路径' : '请输入完整 RSS 地址'
    return
  }
  pending = new AbortController()
  const { signal } = pending
  loading.value = true
  try {
    const data = await session.previewDraft(finalUrl.value, form.include, form.exclude, signal)
    if (!signal.aborted) result.value = data
  } catch (e) {
    if (!signal.aborted) failure.value = e instanceof Error ? e.message : '预览失败'
  } finally {
    if (!signal.aborted) {
      loading.value = false
      await nextTick()
      box.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }
}

async function save() {
  if (regexError.value) return
  if (form.baseId && /^https?:/i.test(form.path)) {
    error.value = '请输入相对路径，或将订阅来源切换为完整地址'
    return
  }
  error.value = ''
  try {
    await session.saveSub({
      ...form, intervalMin: Number(form.intervalMin) || 10, maxPerCheck: Number(form.maxPerCheck) || 5,
      libraryId: libraryId.value, savePath: savePath.value,
      librarySeason: season.value, seriesName: seriesName.value,
      category: category.value, tags: tags.value, resetSeen: !!original && resetSeen.value
    }, original)
    settled = true
    session.subDraft = null
    emit('saved')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败'
  }
}
function discardAndClose() {
  settled = true
  session.subDraft = null
  emit('close')
}
function fillExample() {
  dirty.value = true
  const site = session.data?.bases.find(b => /mikan/i.test(b.url))
  const path = 'RSS/Bangumi?bangumiId=3870&subgroupid=203'
  form.baseId = site?.id ?? ''
  if (site) form.path = path
  else form.url = 'https://mikanime.tv/' + path
  if (!form.include.trim()) form.include = '1080p'
  if (!form.exclude.trim()) form.exclude = '合集|SP'
  error.value = ''
}
if (example) fillExample()
onBeforeUnmount(() => {
  if (!settled && dirty.value && session.data) {
    session.subDraft = {
      id: draftId,
      baseId: form.baseId,
      path: form.path,
      name: form.name,
      url: form.url,
      include: form.include,
      exclude: form.exclude,
      intervalMin: form.intervalMin,
      maxPerCheck: form.maxPerCheck,
      enabled: form.enabled,
      libraryId: libraryId.value,
      savePath: directory.value,
      librarySeason: season.value,
      seriesName: seriesName.value,
      category: category.value,
      tags: tags.value,
      customName: customName.value
    }
  }
  dialog.value?.close()
})
</script>

<template>
  <dialog :data-dirty="dirty ? true : undefined" ref="dialog" class="modal lg" aria-labelledby="form-title" @cancel.prevent="!session.busy && discardAndClose()">
    <form @submit.prevent="save" @input="dirty = true" @change="dirty = true">
      <div class="modal-head">
        <div>
          <h2 class="modal-title" id="form-title">{{ original ? '编辑追番' : '新增追番' }}</h2>
          <div class="modal-sub">{{ original ? '修改地址后首次检查只记录现有条目，不会批量补下历史内容' : '创建时默认只记录现有条目，之后自动下载新增匹配项' }}</div>
        </div>
        <button class="icon-btn modal-close" type="button" aria-label="关闭" :disabled="session.busy" @click="discardAndClose" v-html="icon('x')"></button>
      </div>
      <fieldset class="modal-body form" :disabled="session.busy">
        <div class="form-grid">
          <label class="field full"><span class="field-label">追番名称</span>
            <input class="input" v-model.trim="form.name" @input="customName = !!form.name" autofocus required maxlength="160">
            <span class="field-hint" :class="'hint-' + kind" aria-live="polite">{{ hint }}</span>
          </label>
          <div class="field full">
            <span class="field-label">追番地址</span>
            <div class="seg">
              <button class="seg-btn" :class="{active:form.baseId}" type="button" :disabled="!session.data?.bases.length"
                :aria-pressed="!!form.baseId" @click="changeMode(false)">站点 + 追番路径</button>
              <button class="seg-btn" :class="{active:!form.baseId}" type="button" :aria-pressed="!form.baseId" @click="changeMode(true)">完整 URL</button>
            </div>
          </div>
          <label v-if="form.baseId" class="field"><span class="field-label">订阅来源</span>
            <select class="select" v-model="form.baseId">
              <option v-for="site in session.data?.bases" :key="site.id" :value="site.id">{{ site.name }}</option>
            </select>
            <span class="field-hint">{{ siteUrl }}</span>
          </label>
          <label v-if="form.baseId" class="field"><span class="field-label">追番路径</span>
            <input class="input mono" v-model.trim="form.path" required placeholder="RSS/Bangumi?…">
          </label>
          <label v-else class="field full"><span class="field-label">完整 RSS 地址</span>
            <input class="input mono" v-model.trim="form.url" type="url" required placeholder="https://…">
          </label>
          <div class="field full"><div class="url-preview"><span class="label">最终地址</span><code>{{ finalUrl }}</code></div></div>
          <label class="field"><span class="field-label">包含正则</span>
            <textarea class="textarea mono" id="f-include" v-model="form.include" rows="3" placeholder="例如 1080p"></textarea>
            <span class="field-hint">每行一条，任意一条命中即匹配。留空接收全部。</span>
          </label>
          <label class="field"><span class="field-label">排除正则</span>
            <textarea class="textarea mono" id="f-exclude" v-model="form.exclude" rows="3" placeholder="例如 合集"></textarea>
            <span class="field-hint">每行一条，任意一条命中即跳过，优先于包含。</span>
          </label>
          <div class="field full">
            <div class="field-error" role="alert">{{ regexError }}</div>
            <div class="regex-suggest">
              <div class="regex-suggest-row" v-for="(values, key) in chips" :key="key">
                <span class="regex-suggest-label">{{ key === 'include' ? '常用包含' : '常用排除' }}</span>
                <div class="regex-chips">
                  <button v-for="value in values" :key="value" type="button" class="regex-chip" @click="insert(key, value)">{{ value }}</button>
                </div>
              </div>
            </div>
          </div>
          <div class="field full"><div class="divider"></div></div>
          <div class="field full">
            <label class="field-label" for="f-savepath">下载目录</label>
            <div class="input-group">
              <select class="select path-preset-select" aria-label="媒体库预设" v-model="libraryId" @change="libraryId && (directory = '')">
                <option value="">自定义 / qBittorrent 默认</option>
                <option v-for="entry in libraries" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
              </select>
              <input class="input mono" id="f-savepath" v-model.trim="directory" spellcheck="false"
                :placeholder="library ? '留空使用预设的存放布局' : '留空使用 qBittorrent 默认目录'">
            </div>
            <div v-if="library" class="media-fields">
              <label v-if="/\$\{(?:name|series|downloadFolder)\}/.test(layout)" class="media-field">
                <span>系列目录名</span><input class="input" list="sub-series-options" v-model.trim="seriesName" placeholder="留空使用追番名称" maxlength="160">
              </label>
              <datalist id="sub-series-options"><option v-for="name in series" :key="name" :value="name"></option></datalist>
              <label v-if="layout.includes('${season}')" class="media-field">
                <span>季号</span><input class="input" type="number" min="1" max="999" step="1" v-model.number="season">
              </label>
            </div>
            <div class="library-path-preview" aria-live="polite"><div><strong>下载到</strong><code>{{ pathLabel }}</code></div></div>
          </div>
          <label class="field"><span class="field-label">分类</span>
            <input class="input" v-model.trim="category" placeholder="例如：anime" maxlength="80">
          </label>
          <label class="field"><span class="field-label">标签 <span class="tip">逗号分隔</span></span>
            <input class="input" v-model.trim="tags" placeholder="rss,1080p" maxlength="120">
          </label>
          <label class="field"><span class="field-label">检查间隔（分钟）</span>
            <input class="input" v-model.number="form.intervalMin" type="number" min="1" max="1440">
          </label>
          <label class="field"><span class="field-label">单次最多提交 <span class="tip">防止刷屏</span></span>
            <input class="input" v-model.number="form.maxPerCheck" type="number" min="1" max="50">
          </label>
        </div>
        <label class="check"><input v-model="form.enabled" type="checkbox"><strong>启用自动检查</strong></label>
        <label v-if="original" class="check">
          <input type="checkbox" v-model="resetSeen">
          <span><strong>清空已见记录</strong><span class="check-hint">下次检查会把历史条目重新当作新条目；历史下载记录也不再参与去重，方便在 qB 里删掉任务后重新下载</span></span>
        </label>
        <div ref="box" class="preview-box" aria-live="polite">
          <div v-if="loading" class="preview-empty"><span class="spinner"></span> 正在拉取 RSS…</div>
          <div v-else-if="failure" class="preview-empty field-error">{{ failure }}</div>
          <template v-else-if="result">
            <div class="preview-head">
              <strong>{{ result.feedTitle || 'RSS' }}</strong>
              <small>{{ result.total }} 条 · 匹配 {{ result.matched }} 条{{ result.truncated ? ' · 仅显示前 150 条' : '' }}</small>
            </div>
            <div class="preview-list">
              <div v-for="(item, i) in result.items.slice(0, 10)" :key="i" class="preview-row">
                <span class="badge" :class="item.matched ? 'green' : item.reason === 'exclude' ? 'red' : 'gray'">
                  {{ item.matched ? '匹配' : item.reason === 'exclude' ? '排除' : item.reason === 'include' ? '未命中' : '跳过' }}
                </span>
                <div class="preview-title">{{ item.title }}<small>{{ item.pubDate ? fmtDate(item.pubDate) : '无日期' }}{{ item.size ? ' · ' + fmtBytes(item.size) : '' }}{{ item.downloadable ? '' : ' · 无种子链接' }}</small></div>
              </div>
              <div v-if="!result.items.length" class="preview-empty">该 RSS 没有条目</div>
            </div>
            <div v-if="result.total > 10" class="preview-empty">还有 {{ result.total - 10 }} 条未显示</div>
          </template>
          <div v-else class="preview-empty">填写地址和正则后，可先「预览匹配」确认效果；预览不会产生下载。</div>
        </div>
        <p v-if="error" class="notice red" role="alert">{{ error }}</p>
      </fieldset>
      <div class="modal-foot">
        <div class="foot-left"><button class="btn btn-ghost btn-sm" type="button" :disabled="session.busy" @click="fillExample"><span v-html="icon('zap')"></span>填入 Mikan 示例</button></div>
        <button type="button" class="btn" :disabled="session.busy" @click="discardAndClose">取消</button>
        <button type="button" class="btn" :disabled="session.busy || loading || !!regexError" @click="previewDraft"><span v-html="icon('eye')"></span>预览匹配</button>
        <button class="btn btn-primary" :disabled="session.busy">{{ original ? '保存修改' : '创建追番' }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
fieldset { border:0; min-width:0 }
.modal-foot { flex-wrap:wrap }
</style>
