<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import { readFileBase64 } from './extras-helpers'
import MediaDirectoryPicker from './MediaDirectoryPicker.vue'
import { useSession, type LibraryPath, type MediaToolReport } from './session'

const PAGE_SIZE = 24
const REGEX_PREVIEW_DELAY = 350

const LABELS: Record<string, [string, string]> = {
  ready: ['待执行', 'accent'],
  done: ['已完成', 'green'],
  skipped: ['已跳过', 'muted'],
  conflict: ['冲突', 'amber'],
  failed: ['失败', 'red']
}

interface ToolDraft {
  fields: {
    libraryId: string
    target: string
    source: string
    name: string
    season: string
    sourceMode: 'upload' | 'folder'
    subtitleOffset: string
    rule: 'episode' | 'replace' | 'regex'
    find: string
    replacement: string
    offset: string
    part: 'name' | 'extension' | 'full'
    matchAll: boolean
    caseSensitive: boolean
  }
  files: File[]
  busy: boolean
  previewing: boolean
  report: MediaToolReport | null
  page: number
  error: string
  syntaxError: string
}

function makeDraft(): ToolDraft {
  return {
    fields: {
      libraryId: '',
      target: '',
      source: '',
      name: '',
      season: '1',
      sourceMode: 'upload',
      subtitleOffset: '0',
      rule: 'episode',
      find: '',
      replacement: '',
      offset: '0',
      part: 'name',
      matchAll: false,
      caseSensitive: false
    },
    files: [],
    busy: false,
    previewing: false,
    report: null,
    page: 1,
    error: '',
    syntaxError: ''
  }
}

const props = defineProps<{ mode: 'subtitles' | 'rename'; paths: LibraryPath[] }>()
const session = useSession()

const drafts = reactive<Record<'subtitles' | 'rename', ToolDraft>>({
  subtitles: makeDraft(),
  rename: makeDraft()
})
const state = computed(() => drafts[props.mode])
const f = computed(() => state.value.fields)
const subtitles = computed(() => props.mode === 'subtitles')
const libraries = computed(() => props.paths.filter(p => Boolean(p.root)))
const isReplace = computed(() => !subtitles.value && f.value.rule !== 'episode')
const showEpisode = computed(() => Boolean(f.value.libraryId) || (!subtitles.value && !isReplace.value))

const picker = ref<{ field: 'target' | 'source'; label: string; start: string }>()
const reportHeading = ref<HTMLElement>()

let regexTimer: number | undefined
let regexController: AbortController | undefined

function cancelLivePreview() {
  clearTimeout(regexTimer)
  regexController?.abort()
  regexController = undefined
}

onUnmounted(cancelLivePreview)

watch(libraries, list => {
  for (const mode of ['subtitles', 'rename'] as const) {
    const st = drafts[mode]
    if (st.fields.libraryId && !list.some(p => p.id === st.fields.libraryId)) {
      st.fields.libraryId = ''
      st.report = null
      st.previewing = false
    }
  }
})

function onFieldChange(delay = REGEX_PREVIEW_DELAY) {
  const st = state.value
  if (st.busy) return
  cancelLivePreview()
  st.report = null
  st.error = ''
  st.syntaxError = ''
  st.previewing = false
  st.page = 1

  if (!subtitles.value && st.fields.rule === 'regex' && st.fields.find) {
    try {
      new RegExp(st.fields.find, 'u')
    } catch (e) {
      st.syntaxError = `正则表达式无效：${e instanceof Error ? e.message : '语法错误'}`
      return
    }
    if (st.fields.target.trim() || st.fields.libraryId) {
      st.previewing = true
      const payload = { ...st.fields }
      regexTimer = window.setTimeout(async () => {
        regexController = new AbortController()
        const { signal } = regexController
        try {
          const report = await session.mediaTool('rename', 'preview', payload, signal)
          if (!signal.aborted) {
            st.report = report
            st.previewing = false
          }
        } catch (e) {
          if (!signal.aborted) {
            st.error = e instanceof Error ? e.message : '预览失败'
            st.previewing = false
          }
        }
      }, delay)
    }
  }
}

function onFilesChanged(event: Event) {
  const input = event.target as HTMLInputElement
  state.value.files = Array.from(input.files || [])
  onFieldChange()
}

function openPicker(field: 'target' | 'source') {
  const label = field === 'source' ? '字幕来源目录' : subtitles.value ? '已有正片的目录' : '要重命名的目录'
  picker.value = { field, label, start: state.value.fields[field] }
}

function onPick(selectedPath: string) {
  if (!picker.value) return
  state.value.fields[picker.value.field] = selectedPath
  picker.value = undefined
  onFieldChange()
}

async function run(apply: boolean) {
  const st = state.value
  if (st.busy || (apply && !st.report?.token)) return
  cancelLivePreview()
  const token = st.report?.token
  st.busy = true
  st.previewing = false
  st.error = ''
  st.page = 1
  if (!apply) st.report = null
  try {
    const body: Record<string, unknown> = { ...st.fields, token }
    if (subtitles.value && st.fields.sourceMode === 'upload') {
      if (!st.files.length) throw new Error('请选择要导入的字幕文件')
      if (st.files.length > 100 || st.files.reduce((n, file) => n + file.size, 0) > 8 * 1024 * 1024) {
        throw new Error('最多选择 100 个文件，合计不超过 8 MiB')
      }
      body.source = ''
      body.files = await Promise.all(st.files.map(async file => ({ name: file.name, data: await readFileBase64(file) })))
    }
    st.report = await session.mediaTool(props.mode, apply ? 'apply' : 'preview', body)
  } catch (e) {
    st.report = null
    st.error = e instanceof Error ? e.message : '操作失败'
  } finally {
    st.busy = false
    reportHeading.value?.focus()
  }
}

function onSubmit() {
  if (!subtitles.value && state.value.fields.rule === 'regex') {
    onFieldChange(0)
    return
  }
  void run(false)
}

const readyCount = computed(() => state.value.report?.rows.filter(r => r.status === 'ready').length ?? 0)
const totalPages = computed(() => Math.max(1, Math.ceil((state.value.report?.rows.length ?? 0) / PAGE_SIZE)))
const visibleRows = computed(() => {
  const rows = state.value.report?.rows ?? []
  const start = (state.value.page - 1) * PAGE_SIZE
  return rows.slice(start, start + PAGE_SIZE)
})
const summaryCounts = computed(() => {
  const rows = state.value.report?.rows ?? []
  return Object.entries(LABELS)
    .map(([status, [label]]) => ({ status, label, count: rows.filter(r => r.status === status).length }))
    .filter(item => item.count > 0)
})
</script>

<template>
  <div class="media-library" :class="{ 'media-tool-live': !subtitles && f.rule === 'regex' }">
    <form class="media-panel" id="media-tool-form" @submit.prevent="onSubmit">
      <h2>{{ subtitles ? '导入字幕' : '批量重命名' }}</h2>
      <fieldset class="media-fields" :disabled="state.busy" style="border:0;margin:0;padding:0;min-width:0">
        <label v-if="libraries.length" class="media-field">
          <span>目录来源</span>
          <select class="select" name="libraryId" v-model="f.libraryId" @change="onFieldChange()">
            <option value="">自定义目录</option>
            <option v-for="p in libraries" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </label>

        <div v-show="!f.libraryId" class="media-field" data-tool-field="media-tool-target">
          <label for="media-tool-target">{{ subtitles ? '已有正片的目录' : '要重命名的目录' }}</label>
          <div class="media-directory-controls">
            <input class="input mono" id="media-tool-target" name="target" v-model="f.target"
              :required="!f.libraryId" spellcheck="false" placeholder="填写绝对路径" @input="onFieldChange()">
            <button class="btn" type="button" aria-haspopup="dialog" @click="openPicker('target')">
              <span v-html="icon('folder', 16)"></span>浏览目录
            </button>
          </div>
        </div>
        <small>处理所选目录当前层的文件。</small>

        <template v-if="subtitles">
          <label class="media-field">
            <span>字幕来源</span>
            <select class="select" name="sourceMode" v-model="f.sourceMode" @change="onFieldChange()">
              <option value="upload">上传字幕或压缩包</option>
              <option value="folder">设备目录</option>
            </select>
          </label>
          <label v-show="f.sourceMode === 'upload'" class="media-field" id="media-tool-upload">
            <span>字幕文件</span>
            <input class="input" type="file" id="media-tool-files" accept=".ass,.srt,.ssa,.vtt,.sup,.zip,.tar,.gz,.tgz" multiple @change="onFilesChanged">
            <small>支持 ASS、SRT、SSA、VTT、SUP 和 ZIP/TAR，上传合计不超过 8 MiB。</small>
            <small v-if="state.files.length" id="media-tool-file-count">已选 {{ state.files.length }} 个文件</small>
          </label>
          <div v-show="f.sourceMode === 'folder'" class="media-field" data-tool-field="media-tool-source">
            <label for="media-tool-source">字幕来源目录</label>
            <div class="media-directory-controls">
              <input class="input mono" id="media-tool-source" name="source" v-model="f.source"
                :required="f.sourceMode === 'folder'" spellcheck="false" placeholder="填写绝对路径" @input="onFieldChange()">
              <button class="btn" type="button" aria-haspopup="dialog" @click="openPicker('source')">
                <span v-html="icon('folder', 16)"></span>浏览目录
              </button>
            </div>
          </div>
          <label class="media-field">
            <span>字幕集数偏移</span>
            <input class="input" name="subtitleOffset" v-model="f.subtitleOffset" type="number" min="-999" max="999" @input="onFieldChange()">
            <small>字幕编号 01 对应正片 13 时填 12。</small>
          </label>
        </template>

        <template v-else>
          <label class="media-field">
            <span>改名规则</span>
            <select class="select" name="rule" v-model="f.rule" @change="onFieldChange()">
              <option value="episode">按集数命名</option>
              <option value="replace">查找并替换文字</option>
              <option value="regex">正则表达式</option>
            </select>
          </label>
          <div v-show="isReplace" class="media-tool-pair" id="media-tool-replacement">
            <label class="media-field">
              <span>查找</span>
              <input class="input" :class="{ mono: f.rule === 'regex' }" name="find" v-model="f.find"
                :required="isReplace" :aria-invalid="Boolean(state.syntaxError)"
                maxlength="240" spellcheck="false" aria-describedby="media-tool-regex-error" @input="onFieldChange()">
            </label>
            <label class="media-field">
              <span>替换为</span>
              <input class="input" :class="{ mono: f.rule === 'regex' }" name="replacement" v-model="f.replacement"
                maxlength="240" spellcheck="false" placeholder="留空即删除匹配内容" @input="onFieldChange()">
            </label>
          </div>
          <div v-show="f.rule === 'regex'" class="media-field" id="media-tool-regex">
            <div v-if="state.syntaxError" class="media-error" id="media-tool-regex-error" role="alert">{{ state.syntaxError }}</div>
            <label for="media-tool-regex-part">应用于</label>
            <select class="select" id="media-tool-regex-part" name="part" v-model="f.part" @change="onFieldChange()">
              <option value="name">仅文件名</option>
              <option value="extension">仅扩展名</option>
              <option value="full">文件名和扩展名</option>
            </select>
            <div class="media-options">
              <label class="media-rename"><input type="checkbox" name="matchAll" v-model="f.matchAll" @change="onFieldChange()">替换所有匹配项</label>
              <label class="media-rename"><input type="checkbox" name="caseSensitive" v-model="f.caseSensitive" @change="onFieldChange()">区分大小写</label>
            </div>
            <small>输入后自动更新预览。替换支持 <code>$1</code>、<code>$2</code> 等捕获组。扩展名匹配范围不含前导点。</small>
          </div>
          <label v-show="!isReplace" class="media-field" id="media-tool-offset">
            <span>集数偏移</span>
            <input class="input" name="offset" v-model="f.offset" type="number" min="-999" max="999" @input="onFieldChange()">
            <small>沿用全局入库命名模板，匹配到的字幕会随正片改名。</small>
          </label>
        </template>

        <div v-show="showEpisode" class="media-name-season" id="media-tool-episode">
          <label class="media-field">
            <span>番剧名称</span>
            <input class="input" name="name" v-model="f.name" maxlength="120" @input="onFieldChange()">
          </label>
          <label class="media-field">
            <span>季号</span>
            <input class="input" name="season" v-model="f.season" type="number" min="1" max="999" @input="onFieldChange()">
          </label>
        </div>

        <div class="media-form-action">
          <button class="btn btn-primary" type="submit"><span v-html="icon('eye')"></span>生成预览</button>
        </div>
      </fieldset>
      <p v-if="state.error" class="media-error" role="alert">{{ state.error }}</p>
    </form>

    <section class="media-panel" id="media-tool-report">
      <template v-if="!state.report">
        <h2>预览</h2>
        <p class="media-review-empty" role="status">
          {{ state.busy || state.previewing ? '正在扫描并检查文件…' : '生成预览后可核对文件名和冲突。' }}
        </p>
      </template>
      <template v-else>
        <div class="media-review-head">
          <div>
            <h2 ref="reportHeading" tabindex="-1">{{ state.report.token ? '预览' : '执行结果' }}</h2>
            <p class="media-target mono">{{ state.report.directory }}</p>
          </div>
          <button v-if="state.report.token && readyCount" class="btn btn-primary" type="button"
            :disabled="state.busy" @click="run(true)">
            {{ state.busy ? '正在执行…' : `确认${subtitles ? '导入' : '重命名'} ${readyCount} 项` }}
          </button>
        </div>
        <p class="media-review-summary" role="status">
          <span v-for="item in summaryCounts" :key="item.status">{{ item.label }} {{ item.count }} 项</span>
        </p>
        <table v-if="visibleRows.length" class="media-files">
          <thead><tr><th>源文件</th><th>目标名称</th><th>状态</th></tr></thead>
          <tbody>
            <tr v-for="(row, idx) in visibleRows" :key="row.source + '-' + idx">
              <td class="mono" data-label="源文件">{{ row.source }}</td>
              <td class="mono" data-label="目标名称">{{ row.target || '—' }}</td>
              <td data-label="状态">
                <strong :class="'text-' + (LABELS[row.status]?.[1] || 'muted')">{{ LABELS[row.status]?.[0] || row.status }}</strong>
                <small v-if="row.reason">{{ row.reason }}</small>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="media-review-empty">此目录没有可处理的文件。</p>
        <div v-if="totalPages > 1" class="media-pagination">
          <button class="btn btn-sm" type="button" :disabled="state.page === 1" @click="state.page--">上一页</button>
          <span>{{ state.page }} / {{ totalPages }} 页</span>
          <button class="btn btn-sm" type="button" :disabled="state.page === totalPages" @click="state.page++">下一页</button>
        </div>
      </template>
    </section>

    <MediaDirectoryPicker v-if="picker" :label="picker.label" :start="picker.start"
      @close="picker = undefined" @select="onPick" />
  </div>
</template>
