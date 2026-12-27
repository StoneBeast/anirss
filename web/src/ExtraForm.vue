<script setup lang="ts">
import { useModalDialog } from './useModalDialog'
import { onBeforeRouteLeave } from 'vue-router'
import { computed, onBeforeUnmount, onMounted, onUnmounted, reactive, ref, toRefs, watch } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import { newExtraDraft, readFileBase64 } from './extras-helpers'
import { useSession, type ExtraPreviewEntry, type Snapshot } from './session'

interface ExtraSource {
  key: string
  magnet?: string
  file?: File
  label: string
}

const props = defineProps<{ data: Snapshot }>()
const emit = defineEmits<{ close: []; submitted: [message: string] }>()
const session = useSession()
const dialog = useModalDialog()
const fileInput = ref<HTMLInputElement>()

const libraries = computed(() => props.data.paths.filter(p => Boolean(p.root)))
const defaultDownloadId = computed(() => libraries.value.find(p => p.isDefault)?.id || '')
const seriesList = computed(() => {
  const names = new Set<string>()
  for (const s of props.data.subs) {
    const n = s.seriesName || s.name
    if (n) names.add(n)
  }
  for (const x of props.data.extras) {
    if (x.seriesName) names.add(x.seriesName)
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b))
})
const mirrorMode = computed(() => props.data.hardlink?.mode === 'mirror')

const restored = session.extraDraft
session.extraDraft = null
const draft = reactive(restored ?? newExtraDraft(defaultDownloadId.value, props.data.hardlink?.defaultDest || ''))
const {
  magnetsText, selectedFiles, taskName, downloadLibraryId, savePath, downloadFolder,
  category, tags, paused, hardlinkEnabled, libraryId, seriesName, season, batchSeasons,
  hardlinkDest, rename, voffset, soffset
} = toRefs(draft)

const dirty = ref(Boolean(restored))
let submitted = false
onBeforeRouteLeave(() => !submitting.value)
onBeforeUnmount(() => {
  if (submitted || !dirty.value || !session.data || !session.auth?.authenticated) return
  draft.sections = Array.from(dialog.value?.querySelectorAll('details[open]') ?? [], el => el.id)
  session.extraDraft = draft
})

const previewEntries = ref<ExtraPreviewEntry[]>([])
const previewLoading = ref(false)
const previewError = ref('')
const probeText = ref('')
const probeBad = ref(false)
const probing = ref(false)
const submitting = ref(false)
const submitStatus = ref('')
const submitError = ref('')

const sources = computed<ExtraSource[]>(() => {
  const magnets = magnetsText.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  return [
    ...magnets.map(magnet => {
      const idx = magnet.indexOf('?')
      const dn = idx >= 0 ? new URLSearchParams(magnet.slice(idx + 1)).get('dn') : ''
      return { key: magnet, magnet, label: dn || magnet }
    }),
    ...selectedFiles.value.map(file => ({
      key: `${file.name}:${file.size}:${file.lastModified}`,
      file,
      label: file.name
    }))
  ]
})

const hasIntakeTarget = computed(() => hardlinkEnabled.value && Boolean(libraryId.value || hardlinkDest.value.trim()))
const intakeStateLabel = computed(() => hasIntakeTarget.value ? '下载后自动入库' : '未启用')
const showBatchSeasons = computed(() => hasIntakeTarget.value && sources.value.length > 1)

function buildPathInput() {
  const baseSeason = Math.max(0, Math.min(999, Math.trunc(Number(season.value) || 0)))
  const singleName = sources.value.length < 2 ? taskName.value.trim() : ''
  return {
    libraryId: libraryId.value,
    name: singleName,
    seriesName: seriesName.value.trim(),
    downloadFolder: downloadFolder.value.trim(),
    downloadLibraryId: downloadLibraryId.value,
    savePath: savePath.value.trim(),
    expandDownloadName: true,
    useTaskNameFolder: true,
    hardlinkDest: hardlinkDest.value.trim(),
    hardlinkEnabled: hardlinkEnabled.value,
    season: baseSeason,
    entries: sources.value.map(({ key, magnet, file }) => {
      const raw = batchSeasons.value[key]
      const entrySeason = sources.value.length > 1 && raw !== undefined && raw !== ''
        ? Math.max(0, Math.min(999, Math.trunc(Number(raw) || 0)))
        : baseSeason
      return { magnet, fileName: file?.name, season: entrySeason }
    })
  }
}

let previewTimer: number | undefined
let previewController: AbortController | undefined

function schedulePreview() {
  clearTimeout(previewTimer)
  previewController?.abort()
  const body = buildPathInput()
  previewLoading.value = true
  previewError.value = ''
  previewTimer = window.setTimeout(async () => {
    previewController = new AbortController()
    const { signal } = previewController
    try {
      const res = await session.previewExtraPaths(body, signal)
      if (!signal.aborted) {
        previewEntries.value = res.entries || []
        previewLoading.value = false
      }
    } catch (e) {
      if (!signal.aborted) {
        previewError.value = e instanceof Error ? e.message : '路径预览失败'
        previewEntries.value = []
        previewLoading.value = false
      }
    }
  }, 150)
}

watch(
  [magnetsText, selectedFiles, taskName, downloadLibraryId, savePath, downloadFolder, hardlinkEnabled, libraryId, seriesName, season, hardlinkDest, batchSeasons],
  schedulePreview,
  { deep: true }
)

onMounted(() => {
  if (restored) {
    for (const section of dialog.value?.querySelectorAll('details') ?? []) {
      section.open = draft.sections.includes(section.id)
    }
    restoreFiles()
  }
  schedulePreview()
})

onUnmounted(() => {
  clearTimeout(previewTimer)
  previewController?.abort()
})

function restoreFiles() {
  if (!fileInput.value) return
  const transfer = new DataTransfer()
  for (const file of selectedFiles.value) transfer.items.add(file)
  fileInput.value.files = transfer.files
}

function onFilesChanged(event: Event) {
  const input = event.target as HTMLInputElement
  selectedFiles.value = Array.from(input.files || [])
}

async function probeDest() {
  if (probing.value) return
  probing.value = true
  probeText.value = ''
  probeBad.value = false
  try {
    const body = buildPathInput()
    const { entries } = await session.previewExtraPaths(body)
    const invalid = entries.find(e => e.error)
    if (invalid) throw new Error(invalid.error)
    const targets = Array.from(new Set(entries.map(e => e.destResolved).filter((p): p is string => Boolean(p))))
    if (!targets.length) throw new Error('请先设置入库目录并启用入库')
    const messages: string[] = []
    let writable = true
    for (const target of targets) {
      const { probe } = await session.probeLibrary(target)
      messages.push(probe.message)
      writable = writable && probe.writable
    }
    probeText.value = messages.join(' · ')
    probeBad.value = !writable
  } catch (e) {
    probeText.value = e instanceof Error ? e.message : '目录检查失败'
    probeBad.value = true
  } finally {
    probing.value = false
  }
}

function clampOffset(val: number | string) {
  return Math.max(-999, Math.min(999, Math.trunc(Number(val) || 0)))
}

async function submit() {
  if (submitting.value) return
  submitStatus.value = ''
  submitError.value = ''
  const list = sources.value
  if (!list.length) {
    submitError.value = '请粘贴磁力链接，或选择 .torrent 文件'
    return
  }
  submitting.value = true
  try {
    const input = buildPathInput()
    const { entries, ...paths } = input
    const preview = await session.previewExtraPaths(input)
    const invalid = preview.entries.find(e => e.error)
    if (invalid) {
      submitError.value = `${invalid.name ? invalid.name + '：' : ''}${invalid.error}`
      return
    }
    const rawSubOffset = String(soffset.value ?? '').trim()
    const payload = {
      ...paths,
      rename: rename.value,
      offset: clampOffset(voffset.value),
      subOffset: rawSubOffset === '' ? null : clampOffset(rawSubOffset),
      category: category.value.trim(),
      tags: tags.value.trim(),
      paused: paused.value
    }
    const errors: string[] = []
    const failed: { source: ExtraSource; season: number }[] = []
    for (const [index, source] of list.entries()) {
      const entry = entries[index]
      try {
        const body: Record<string, unknown> = { ...payload, ...entry }
        if (source.file) body.fileBase64 = await readFileBase64(source.file)
        await session.submitExtraItem(Boolean(source.file), body)
      } catch (e) {
        const label = preview.entries[index]?.name || source.label
        errors.push(`${label}：${e instanceof Error ? e.message : '提交失败'}`)
        failed.push({ source, season: entry.season })
      }
    }
    const okCount = list.length - errors.length
    await session.sync()
    if (okCount > 0) await session.refreshExtrasStatus().catch(() => undefined)
    if (!errors.length) {
      submitted = true
      emit('submitted', `已提交 ${okCount} 个补番任务`)
      return
    }
    if (okCount > 0) {
      submitStatus.value = `已提交 ${okCount} 个补番任务`
      batchSeasons.value = Object.fromEntries(failed.map(item => [item.source.key, String(item.season)]))
      if (failed.length === 1) {
        season.value = failed[0].season
        taskName.value = ''
      }
      magnetsText.value = failed.flatMap(({ source }) => source.magnet ? [source.magnet] : []).join('\n')
      selectedFiles.value = failed.flatMap(({ source }) => source.file ? [source.file] : [])
      restoreFiles()
    }
    submitError.value = `有 ${errors.length} 个失败：${errors.slice(0, 3).join('；')}`
  } catch (e) {
    submitError.value = e instanceof Error ? e.message : '提交失败'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <dialog :data-dirty="dirty ? true : undefined" ref="dialog" class="modal extra-modal extra-compose" aria-labelledby="extra-compose-title"
    @cancel.self.prevent="!submitting && emit('close')">
    <form id="extra-form" @input="dirty = true" @change="dirty = true" autocomplete="off" @submit.prevent="submit">
      <div class="modal-head">
        <h2 class="modal-title" id="extra-compose-title">新增补番</h2>
        <button class="icon-btn modal-close" type="button" aria-label="关闭" :disabled="submitting"
          @click="emit('close')" v-html="icon('x')"></button>
      </div>
      <div class="modal-body form">
        <div class="form-grid">
          <div class="field full">
            <label class="field-label" for="x-magnets">磁力链接</label>
            <textarea class="input mono" id="x-magnets" v-model="magnetsText" rows="3"
              placeholder="magnet:?xt=urn:btih:…&#10;每行一条，可留空只用种子文件" spellcheck="false" :disabled="submitting"></textarea>
          </div>
          <div class="field">
            <label class="field-label" for="x-files">种子文件 <span class="tip">可多选，单个 ≤ 8MB</span></label>
            <input ref="fileInput" class="input" id="x-files" type="file" accept=".torrent,application/x-bittorrent" multiple
              :disabled="submitting" @change="onFilesChanged">
          </div>
          <div class="field">
            <label class="field-label" for="f-name">任务名称</label>
            <input class="input" id="f-name" v-model="taskName" placeholder="留空自动用磁力或种子文件名" maxlength="120" :disabled="submitting">
          </div>
        </div>

        <details class="extra-disclosure" id="extra-download-options">
          <summary><span class="extra-summary-label"><span v-html="icon('nav-downloads', 17)"></span>下载选项</span><span v-html="icon('chevron-down', 16)"></span></summary>
          <div class="extra-disclosure-body form-grid">
            <div class="field">
              <label class="field-label" :for="libraries.length ? 'x-download-library' : 'f-savepath'">下载目录</label>
              <select v-if="libraries.length" class="select" id="x-download-library" v-model="downloadLibraryId" :disabled="submitting">
                <option value="">自定义 / qBittorrent 默认</option>
                <option v-for="p in libraries" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
              <input v-show="!downloadLibraryId" class="input mono" id="f-savepath" v-model="savePath"
                :required="!downloadLibraryId && Boolean(downloadFolder.trim())"
                placeholder="留空使用 qBittorrent 默认目录" spellcheck="false" :disabled="submitting">
            </div>
            <div class="field">
              <label class="field-label" for="x-download-folder">下载子目录名</label>
              <input class="input" id="x-download-folder" v-model="downloadFolder" placeholder="留空使用任务名称" maxlength="160" :disabled="submitting">
            </div>
            <div class="field">
              <label class="field-label" for="x-category">分类</label>
              <input class="input" id="x-category" v-model="category" placeholder="例如 anime" :disabled="submitting">
            </div>
            <div class="field">
              <label class="field-label" for="x-tags">标签</label>
              <input class="input" id="x-tags" v-model="tags" placeholder="逗号分隔" :disabled="submitting">
            </div>
            <label class="check full"><input type="checkbox" id="x-paused" v-model="paused" :disabled="submitting"><span>添加后暂停</span></label>
          </div>
        </details>

        <details class="extra-disclosure" id="extra-library-options">
          <summary>
            <span class="extra-summary-label"><span v-html="icon('nav-library', 17)"></span><span>媒体库入库 <small id="extra-library-state">{{ intakeStateLabel }}</small></span></span>
            <span v-html="icon('chevron-down', 16)"></span>
          </summary>
          <div class="extra-disclosure-body form-grid">
            <div class="field full">
              <label class="check"><input type="checkbox" id="h-enabled" v-model="hardlinkEnabled" :disabled="submitting"><span>下载完成后自动入库</span></label>
            </div>
            <div v-if="libraries.length" class="field full">
              <label class="field-label" for="x-library">媒体库预设</label>
              <select class="select" id="x-library" v-model="libraryId" :disabled="submitting">
                <option value="">自定义入库目录</option>
                <option v-for="p in libraries" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="x-series">系列目录名</label>
              <input class="input" id="x-series" v-model="seriesName" list="x-series-options" placeholder="留空使用任务名称" maxlength="160" :disabled="submitting">
              <datalist id="x-series-options">
                <option v-for="name in seriesList" :key="name" :value="name"></option>
              </datalist>
            </div>
            <div class="field">
              <label class="field-label" for="h-season" id="x-season-label">{{ showBatchSeasons ? '默认季号' : '季号' }}</label>
              <input class="input" id="h-season" v-model="season" type="number" min="0" max="999" step="1" :disabled="submitting">
            </div>
            <div v-if="showBatchSeasons" class="field full" id="x-batch-seasons">
              <span class="field-label">逐条设置季号</span>
              <label v-for="(src, idx) in sources" :key="src.key" class="input-group extra-season-row">
                <span :title="src.label">{{ src.label }}</span>
                <input class="input" type="number" min="0" max="999" step="1"
                  :value="batchSeasons[src.key] ?? ''"
                  placeholder="用上方季号"
                  :aria-label="`第 ${idx + 1} 个任务的季号`"
                  :disabled="submitting"
                  @input="batchSeasons[src.key] = ($event.target as HTMLInputElement).value">
              </label>
            </div>
            <details class="extra-disclosure full" id="extra-custom-intake">
              <summary>自定义入库目录 <span v-html="icon('chevron-down', 16)"></span></summary>
              <div class="extra-disclosure-body field">
                <label class="field-label" for="h-dest">目标目录</label>
                <input class="input mono" id="h-dest" v-model="hardlinkDest" placeholder="例如 /media/动画/${series}/Season ${season}" spellcheck="false" :disabled="submitting">
              </div>
            </details>
            <div class="field full">
              <button class="btn btn-ghost btn-sm extra-probe" type="button" :disabled="probing || submitting" @click="probeDest">
                <span v-html="icon('search', 12)"></span>{{ probing ? '检查中…' : '检查入库目录权限' }}
              </button>
              <div v-if="probeText" class="field-hint" :class="{ bad: probeBad }" id="h-dest-probe" aria-live="polite">{{ probeText }}</div>
            </div>
            <details v-if="!mirrorMode" class="extra-disclosure full" id="extra-episode-options">
              <summary>集数与命名 <span v-html="icon('chevron-down', 16)"></span></summary>
              <fieldset class="extra-disclosure-body form-grid" :disabled="submitting" style="min-width:0;margin:0;border:0">
                <label class="check full"><input type="checkbox" id="h-rename" v-model="rename"><span>按集数重命名</span></label>
                <div class="field">
                  <label class="field-label" for="h-voffset">集数偏移</label>
                  <input class="input" id="h-voffset" v-model="voffset" type="number" min="-999" max="999" step="1">
                  <div class="field-hint">下载是 01–12、目标是 13–24 → 填 +12；视频和字幕一起平移</div>
                </div>
                <div class="field">
                  <label class="field-label" for="h-soffset">字幕偏移</label>
                  <input class="input" id="h-soffset" v-model="soffset" type="number" min="-999" max="999" step="1" placeholder="留空 = 跟随整体偏移">
                  <div class="field-hint">字幕已用目标集数时，填 0</div>
                </div>
              </fieldset>
            </details>
          </div>
        </details>

        <div class="library-path-preview" id="x-library-preview" aria-live="polite" :aria-busy="previewLoading">
          <template v-if="previewLoading && !previewEntries.length">正在展开目录…</template>
          <template v-else-if="previewError">{{ previewError }}</template>
          <section v-else v-for="(entry, idx) in previewEntries" :key="idx">
            <strong v-if="previewEntries.length > 1">{{ entry.name }}</strong>
            <p v-if="entry.error" class="field-hint bad">{{ entry.error }}</p>
            <template v-else>
              <div><strong>下载到</strong><code>{{ entry.savePath || 'qBittorrent 默认下载目录' }}</code></div>
              <div><strong>入库到</strong><code>{{ entry.destResolved || '未启用' }}</code></div>
            </template>
          </section>
        </div>

        <p v-if="submitStatus" class="notice" role="status">{{ submitStatus }}</p>
        <p v-if="submitError" class="notice red" role="alert">{{ submitError }}</p>
      </div>
      <div class="modal-foot">
        <button class="btn" type="button" :disabled="submitting" @click="emit('close')">取消</button>
        <button class="btn btn-primary" type="submit" :disabled="submitting">
          <span v-html="icon('plus')"></span>{{ submitting ? '提交中…' : '添加下载' }}
        </button>
      </div>
    </form>
  </dialog>
</template>
