<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import MediaDirectoryPicker from './MediaDirectoryPicker.vue'
import MediaToolsPanel from './MediaToolsPanel.vue'
import { useSession, type MediaIntakeReport, type Snapshot } from './session'

const PAGE_SIZE = 24
const TOOLS = {
  intake: ['本地入库', '把已有的番剧和字幕按季整理到媒体库，保留源目录和文件名。'],
  subtitles: ['导入字幕', '把外挂字幕配对到媒体库中已有的正片。'],
  rename: ['批量重命名', '在原目录中批量修改视频和字幕的文件名。']
} as const

const KINDS: Record<string, string> = { video: '正片', sub: '字幕', font: '字体' }
const STATUSES: Record<string, [string, string]> = {
  ready: ['待创建', 'accent'],
  linked: ['已创建', 'green'],
  existing: ['已入库', 'muted'],
  conflict: ['同名冲突', 'amber'],
  blocked: ['无法入库', 'red'],
  failed: ['失败', 'red']
}

const props = defineProps<{ data: Snapshot }>()
const session = useSession()

const active = ref<'intake' | 'subtitles' | 'rename'>('intake')
const libraries = computed(() => props.data.paths.filter(p => Boolean(p.root)))
const savedDefault = computed(() => libraries.value.find(p => p.isDefault)?.id ?? '')
const defaultDownload = ref(savedDefault.value)
const defaultDownloadSaved = ref('')
watch(savedDefault, (current, previous) => {
  if (defaultDownload.value === previous) defaultDownload.value = current
})
watch(defaultDownload, () => { defaultDownloadSaved.value = '' })
watch(() => props.data.paths, list => {
  if (defaultDownload.value && !libraries.value.some(p => p.id === defaultDownload.value)) {
    defaultDownload.value = savedDefault.value
  }
  if (fields.libraryId && !list.some(p => p.id === fields.libraryId && p.root)) {
    fields.libraryId = ''
    report.value = null
  }
}, { deep: true })

async function saveDefaultDownload() {
  defaultDownloadSaved.value = ''
  await session.setDefaultPath(defaultDownload.value)
  if (!session.error) defaultDownloadSaved.value = '默认下载目录已更新'
}

// 本地入库状态
const fields = reactive({
  source: '',
  library: '',
  libraryId: '',
  name: '',
  season: '1',
  offset: '0',
  rename: true
})
const report = ref<MediaIntakeReport | null>(null)
const layoutResult = ref<{ import?: { path?: string; folders?: string[]; error?: string }; error?: string } | null>(null)
const busy = ref(false)
const error = ref('')
const page = ref(1)
const picker = ref<{ field: 'source' | 'library'; label: string; start: string }>()
const reviewHeading = ref<HTMLElement>()

const selectedLibrary = computed(() => libraries.value.find(p => p.id === fields.libraryId))

let resolveTimer: number | undefined
let resolveController: AbortController | undefined

function scheduleResolve() {
  clearTimeout(resolveTimer)
  resolveController?.abort()
  layoutResult.value = null
  if (!fields.libraryId) return
  const context = { libraryId: fields.libraryId, name: fields.name, season: fields.season }
  resolveTimer = window.setTimeout(async () => {
    resolveController = new AbortController()
    const { signal } = resolveController
    try {
      const res = await session.resolveLibrary(context, signal)
      if (!signal.aborted) layoutResult.value = res
    } catch (e) {
      if (!signal.aborted) layoutResult.value = { error: e instanceof Error ? e.message : '解析失败' }
    }
  }, 150)
}

onUnmounted(() => {
  clearTimeout(resolveTimer)
  resolveController?.abort()
})

function onIntakeInput() {
  report.value = null
  error.value = ''
  page.value = 1
  scheduleResolve()
}

const treeFolders = computed(() => {
  const children = report.value?.folders
    || layoutResult.value?.import?.folders
    || (selectedLibrary.value ? [] : [fields.name.trim(), `Season ${fields.season || '1'}`])
  return [
    ['媒体库根目录', report.value?.library || selectedLibrary.value?.root || fields.library.trim()],
    ...children.map((folder, i) => [selectedLibrary.value ? '入库目录' : (['番剧目录', '季目录'][i] || '子目录'), folder])
  ]
})
const treeError = computed(() => layoutResult.value?.error || layoutResult.value?.import?.error || '')

function openBrowse(field: 'source' | 'library', startOverride?: string) {
  if (busy.value) return
  picker.value = {
    field,
    label: field === 'source' ? '源目录' : '媒体库根目录',
    start: startOverride ?? fields[field]
  }
}

function onSourceLibrarySelect(event: Event) {
  const select = event.target as HTMLSelectElement
  const lib = libraries.value.find(p => p.id === select.value)
  select.value = ''
  if (lib?.root) openBrowse('source', lib.root)
}

function onPicked(selectedPath: string) {
  if (!picker.value) return
  fields[picker.value.field] = selectedPath
  picker.value = undefined
  onIntakeInput()
}

async function runIntake(action: 'preview' | 'apply') {
  if (busy.value || (action === 'apply' && !report.value?.token)) return
  const token = report.value?.token
  if (action === 'preview') report.value = null
  page.value = 1
  busy.value = true
  error.value = ''
  try {
    report.value = await session.mediaIntake(action, { ...fields, token })
  } catch (e) {
    report.value = null
    error.value = e instanceof Error ? e.message : '操作失败'
  } finally {
    busy.value = false
    if (report.value) reviewHeading.value?.focus()
  }
}

const intakeCounts = computed(() => {
  const counts: Record<string, number> = {}
  for (const row of report.value?.rows ?? []) {
    counts[row.status] = (counts[row.status] || 0) + 1
  }
  return counts
})
const hasVideo = computed(() => Boolean(report.value?.rows.some(r => r.kind === 'video')))
const subCount = computed(() => report.value?.rows.filter(r => r.kind === 'sub').length ?? 0)
const totalPages = computed(() => Math.max(1, Math.ceil((report.value?.rows.length ?? 0) / PAGE_SIZE)))
const visibleRows = computed(() => {
  const rows = report.value?.rows ?? []
  const start = (page.value - 1) * PAGE_SIZE
  return rows.slice(start, start + PAGE_SIZE)
})
</script>

<template>
  <header class="page-head">
    <div class="page-heading">
      <span class="page-icon" v-html="icon('nav-library', 21)"></span>
      <div>
        <h1 class="page-title">管理媒体库</h1>
        <p class="page-sub">{{ TOOLS[active][1] }}</p>
      </div>
    </div>
  </header>

  <div id="media-library" class="media-library">
    <form class="media-panel field" id="default-download-form" @submit.prevent="saveDefaultDownload">
      <label class="field-label" for="media-default-download">默认下载目录</label>
      <div class="input-group">
        <select class="select" id="media-default-download" v-model="defaultDownload" :disabled="session.busy">
          <option value="">qBittorrent 默认目录</option>
          <option v-for="p in libraries" :key="p.id" :value="p.id">{{ p.name }}</option>
        </select>
        <button class="btn" type="submit" :disabled="!libraries.length || session.busy">保存</button>
      </div>
      <p v-if="defaultDownloadSaved" class="small" role="status" style="margin-top:6px">{{ defaultDownloadSaved }}</p>
    </form>

    <div class="seg media-tool-tabs" role="group" aria-label="媒体库工具">
      <button v-for="([label], key) in TOOLS" :key="key" class="seg-btn" :class="{ active: active === key }"
        type="button" :aria-pressed="active === key" @click="active = key">
        {{ label }}
      </button>
    </div>

    <div v-if="active === 'intake'" id="media-intake" class="media-library">
      <div class="media-layout">
        <form id="media-library-form" class="media-panel" aria-labelledby="media-form-title" @submit.prevent="runIntake('preview')">
          <h2 id="media-form-title">入库设置</h2>
          <fieldset class="media-fields" :disabled="busy" style="border:0;margin:0;padding:0;min-width:0">
            <div class="media-field">
              <label for="media-source">源目录</label>
              <div class="media-directory-controls">
                <input class="input mono" id="media-source" name="source" v-model="fields.source"
                  placeholder="/vol1/downloads/番剧" required maxlength="4096" spellcheck="false"
                  aria-describedby="media-source-help" @input="onIntakeInput">
                <button class="btn" type="button" aria-haspopup="dialog" aria-label="浏览源目录" @click="openBrowse('source')">
                  <span v-html="icon('folder', 16)"></span>浏览目录
                </button>
              </div>
              <small id="media-source-help">选择或粘贴单部番剧的一季路径，自动扫描子目录。</small>
              <select v-if="libraries.length" class="select" id="media-source-library" aria-label="从媒体库浏览源目录" @change="onSourceLibrarySelect">
                <option value="">从媒体库浏览…</option>
                <option v-for="p in libraries" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
            </div>

            <label v-if="libraries.length" class="media-field">
              <span>入库媒体库</span>
              <select class="select" name="libraryId" id="media-library-selected" v-model="fields.libraryId" @change="onIntakeInput">
                <option value="">自定义目录</option>
                <option v-for="p in libraries" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
            </label>

            <div v-show="!fields.libraryId" class="media-field" id="media-library-custom">
              <label for="media-library-root">媒体库根目录</label>
              <div class="media-directory-controls">
                <input class="input mono" id="media-library-root" name="library" v-model="fields.library"
                  placeholder="/vol1/media/动画" :required="!fields.libraryId" maxlength="4096" spellcheck="false"
                  aria-describedby="media-dest-help" @input="onIntakeInput">
                <button class="btn" type="button" aria-haspopup="dialog" aria-label="浏览媒体库根目录" @click="openBrowse('library')">
                  <span v-html="icon('folder', 16)"></span>浏览目录
                </button>
              </div>
              <small id="media-dest-help">选择或粘贴已存在的目录，也可使用固定的媒体库预设。</small>
            </div>

            <div class="media-name-season">
              <label class="media-field">
                <span>番剧名称</span>
                <input class="input" name="name" v-model="fields.name" placeholder="例如 葬送的芙莉莲" maxlength="120" required @input="onIntakeInput">
              </label>
              <label class="media-field">
                <span>季号</span>
                <input class="input" type="number" name="season" v-model="fields.season" min="1" max="999" step="1" required @input="onIntakeInput">
              </label>
            </div>

            <div class="media-options">
              <label class="media-rename">
                <input type="checkbox" name="rename" v-model="fields.rename" @change="onIntakeInput">按集数命名入库文件
              </label>
              <label class="media-offset">
                <span>集数偏移</span>
                <input class="input" type="number" name="offset" v-model="fields.offset" min="-999" max="999" step="1"
                  aria-describedby="media-offset-help" @input="onIntakeInput">
              </label>
            </div>
            <small id="media-offset-help">例如源集数为 01–12，填 12 后按 13–24 整理。</small>
            <div class="media-form-action">
              <button class="btn btn-primary" type="submit"><span v-html="icon('eye')"></span>生成入库预览</button>
            </div>
          </fieldset>
          <p v-if="error" class="media-error" role="alert">{{ error }}</p>
        </form>

        <aside class="media-panel media-plan" aria-labelledby="media-tree-title">
          <h2 id="media-tree-title">目录结构</h2>
          <div id="media-tree">
            <ol class="media-tree">
              <li v-for="([label, value], index) in treeFolders" :key="index" :style="{ '--media-depth': index }">
                <span class="media-tree-icon" v-html="icon('folder', 17)"></span>
                <div><span>{{ label }}</span><strong class="mono">{{ value || '待填写' }}</strong></div>
              </li>
            </ol>
            <p v-if="treeError" class="media-review-empty">{{ treeError }}</p>
          </div>
          <p class="media-plan-note">
            <span v-html="icon('link', 16)"></span>
            <span>源文件和目标目录需位于同一文件系统。fnOS 上请先为应用授权这两个目录。</span>
          </p>
        </aside>
      </div>

      <section id="media-review" class="media-panel" aria-labelledby="media-review-title">
        <template v-if="!report">
          <h2 id="media-review-title">入库预览</h2>
          <p class="media-review-empty" role="status">
            {{ busy ? '正在扫描源目录并检查目标路径…' : '生成预览后，这里会显示文件的新名称和冲突。' }}
          </p>
        </template>
        <template v-else>
          <div class="media-review-head">
            <div>
              <h2 ref="reviewHeading" id="media-review-title" tabindex="-1">{{ report.token ? '入库预览' : '入库结果' }}</h2>
              <p class="media-target mono">{{ report.destRoot }}</p>
            </div>
            <button v-if="report.token && hasVideo && intakeCounts.ready" class="btn btn-primary" type="button"
              :disabled="busy" @click="runIntake('apply')">
              <span v-html="icon('link')"></span>{{ busy ? '正在入库…' : `确认入库 ${intakeCounts.ready} 项` }}
            </button>
          </div>
          <p class="media-review-summary" role="status">
            <span>扫描 {{ report.scanned }} 个文件</span>
            <span>已配对字幕 {{ subCount }} 份</span>
            <template v-for="([label, color], key) in STATUSES" :key="key">
              <span v-if="intakeCounts[key]" :class="'text-' + color">{{ label }} {{ intakeCounts[key] }}</span>
            </template>
            <span v-if="report.skipped">未纳入 {{ report.skipped }}</span>
            <span v-if="report.unmatchedSubtitles" class="text-amber">{{ report.unmatchedSubtitles }} 份字幕未匹配到正片</span>
          </p>
          <p v-if="!hasVideo" class="media-review-empty">未识别到可入库的正片，请检查源目录中的视频和命名。</p>
          <table v-if="visibleRows.length" class="media-files">
            <thead><tr><th scope="col">源文件</th><th scope="col">入库文件</th><th scope="col">状态</th></tr></thead>
            <tbody>
              <tr v-for="(row, idx) in visibleRows" :key="row.source + '-' + idx">
                <td class="mono" data-label="源文件">{{ row.source }}</td>
                <td class="mono" data-label="入库文件">{{ row.target }}</td>
                <td data-label="状态">
                  <strong :class="'text-' + (STATUSES[row.status]?.[1] || 'muted')">
                    {{ KINDS[row.kind] || row.kind }} · {{ STATUSES[row.status]?.[0] || row.status }}
                  </strong>
                  <small v-if="row.reason">{{ row.reason }}</small>
                </td>
              </tr>
            </tbody>
          </table>
          <div v-if="totalPages > 1" class="media-pagination" aria-label="文件预览分页">
            <button class="btn btn-sm" type="button" :disabled="page === 1" @click="page--">上一页</button>
            <span>{{ page }} / {{ totalPages }} 页</span>
            <button class="btn btn-sm" type="button" :disabled="page === totalPages" @click="page++">下一页</button>
          </div>
        </template>
      </section>
    </div>

    <MediaToolsPanel v-else :mode="active" :paths="data.paths" />
  </div>

  <MediaDirectoryPicker v-if="picker" :label="picker.label" :start="picker.start"
    @close="picker = undefined" @select="onPicked" />
</template>
