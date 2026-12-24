<script setup lang="ts">
import { useModalDialog } from './useModalDialog'
import { computed, ref } from 'vue'
import { fmtBytes, icon } from '../../app/www/ui.mjs'
import { readFileBase64 } from './extras-helpers'
import { useSession } from './session'

const props = defineProps<{ extraId: string }>()
const emit = defineEmits<{ close: [] }>()
const session = useSession()
const dialog = useModalDialog()
const clearDialog = ref<HTMLDialogElement>()
const fileInput = ref<HTMLInputElement>()
const subUrl = ref('')
const busy = ref(false)
const message = ref('')
const error = ref('')

const extra = computed(() => session.data?.extras.find(x => x.id === props.extraId))
const subs = computed(() => extra.value?.subs || [])

function formatSubsSummary(r: Awaited<ReturnType<typeof session.uploadExtraSubs>>) {
  const bits: string[] = []
  if (r.added?.length) bits.push(`新增 ${r.added.length} 个文件`)
  if (r.skipped?.length) bits.push(`跳过 ${r.skipped.length} 个（${r.skipped[0].reason || '不支持的类型'}）`)
  if (!bits.length) bits.push('没有可入库的文件')
  if (r.link) {
    const lbits: string[] = []
    if (r.link.linked) lbits.push(`硬链接 ${r.link.linked} 个`)
    if (r.link.copied) lbits.push(`复制 ${r.link.copied} 个`)
    if (r.link.existed) lbits.push(`${r.link.existed} 个已存在`)
    if (r.link.conflicts) lbits.push(`${r.link.conflicts} 个被占用`)
    bits.push(lbits.length ? `已重新硬链接：${lbits.join('，')}` : `硬链接：${r.link.error || '没有变化'}`)
  } else if (r.added?.length) {
    bits.push('补番未下载完或未设置硬链接目录，之后链接时会自动带上')
  }
  return bits.join('；')
}

async function onUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || [])
  input.value = ''
  if (!files.length || busy.value) return
  busy.value = true
  message.value = ''
  error.value = ''
  try {
    const payload = await Promise.all(files.map(async f => ({ name: f.name, data: await readFileBase64(f) })))
    const r = await session.uploadExtraSubs(props.extraId, payload)
    message.value = formatSubsSummary(r)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '上传字幕失败'
  } finally {
    busy.value = false
  }
}

async function fetchFromUrl() {
  const url = subUrl.value.trim()
  if (!url) {
    error.value = '请先粘贴字幕下载链接'
    return
  }
  if (busy.value) return
  busy.value = true
  message.value = ''
  error.value = ''
  try {
    const r = await session.fetchExtraSubs(props.extraId, url)
    subUrl.value = ''
    message.value = formatSubsSummary(r)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '抓取字幕失败'
  } finally {
    busy.value = false
  }
}

async function removeOne(name: string) {
  if (busy.value) return
  busy.value = true
  message.value = ''
  error.value = ''
  try {
    await session.deleteExtraSubs(props.extraId, { name })
    message.value = `已删除字幕 ${name}`
  } catch (e) {
    error.value = e instanceof Error ? e.message : '删除失败'
  } finally {
    busy.value = false
  }
}

async function clearAll() {
  if (busy.value) return
  busy.value = true
  message.value = ''
  error.value = ''
  try {
    await session.deleteExtraSubs(props.extraId, { all: true })
    message.value = '已清空该补番的外挂字幕'
    clearDialog.value?.close()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '清空失败'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" class="modal" aria-labelledby="extra-subs-title"
    @cancel.prevent="!busy && emit('close')">
    <div class="modal-head">
      <div>
        <h2 class="modal-title" id="extra-subs-title">字幕管理 · {{ extra?.name || '' }}</h2>
        <div class="modal-sub">字幕存进应用数据目录，硬链接/重命名与种子内字幕同一套逻辑；跨分区时小文件自动改为复制</div>
      </div>
      <button class="icon-btn modal-close" type="button" aria-label="关闭" :disabled="busy"
        @click="emit('close')" v-html="icon('x')"></button>
    </div>
    <div class="modal-body form">
      <p v-if="message" class="notice" role="status">{{ message }}</p>
      <p v-if="error" class="notice red" role="alert">{{ error }}</p>

      <div class="field">
        <label class="field-label">已入库 <span class="tip">{{ subs.length ? `${subs.length} 个文件` : '还没有' }}</span></label>
        <div v-if="subs.length" class="subs-list">
          <div v-for="s in subs" :key="s.name" class="subs-row" :data-key="s.name">
            <span class="subs-name mono" :title="s.name">{{ s.name }}</span>
            <span class="subs-size faint">{{ fmtBytes(s.size) }}</span>
            <button class="icon-btn" type="button" :title="'删除 ' + s.name" :aria-label="'删除 ' + s.name"
              :disabled="busy" @click="removeOne(s.name)" v-html="icon('trash', 14)"></button>
          </div>
        </div>
        <div v-else class="field-hint">字幕会跟随补番一起链接到媒体库；支持 .ass / .srt / .ssa / .vtt / .sup 与字体文件</div>
        <div v-if="subs.length" class="btn-row" style="margin-top:8px">
          <button class="btn btn-sm btn-ghost" type="button" :disabled="busy" @click="error = ''; clearDialog?.showModal()">
            <span v-html="icon('trash', 13)"></span>全部删除
          </button>
        </div>
      </div>

      <div class="field">
        <label class="field-label" for="extra-subs-file">批量上传 <span class="tip">字幕/字体文件或 zip / 7z / tar / tar.gz 压缩包，自动解压</span></label>
        <input ref="fileInput" class="input" id="extra-subs-file" type="file" multiple
          accept=".ass,.srt,.ssa,.vtt,.sup,.ttf,.otf,.ttc,.zip,.7z,.tar,.tgz,.tar.gz" :disabled="busy" @change="onUpload">
        <div class="field-hint">保留压缩包内的目录层级；同一集多份字幕（简/繁/日）会按语言后缀自动区分</div>
      </div>

      <div class="field">
        <label class="field-label" for="extra-subs-url">从链接下载 <span class="tip">直链字幕文件或 zip/7z/tar 压缩包，≤ 96MB</span></label>
        <div class="btn-row">
          <input class="input mono" id="extra-subs-url" v-model="subUrl" placeholder="https://…/subs.zip 或 …/01.ass"
            spellcheck="false" :disabled="busy">
          <button class="btn" type="button" :disabled="busy" @click="fetchFromUrl">
            <span v-html="icon('download', 14)"></span>抓取
          </button>
        </div>
        <div v-if="!extra?.hardlink?.dest" class="field-hint">这条补番还没有设置硬链接目录：字幕会先入库，设置目录并链接时会一起带上</div>
      </div>
    </div>
  </dialog>
  <dialog ref="clearDialog" class="modal sm" aria-labelledby="clear-subs-title" @cancel="busy && $event.preventDefault()">
    <div class="modal-head"><h2 class="modal-title" id="clear-subs-title">清空字幕库</h2></div>
    <div class="modal-body">
      删除「{{ extra?.name }}」入库的全部字幕和字体文件。已经链接到媒体库的副本会保留。
      <p v-if="error" class="notice red" role="alert">{{ error }}</p>
    </div>
    <div class="modal-foot">
      <button class="btn" type="button" autofocus :disabled="busy" @click="clearDialog?.close()">取消</button>
      <button class="btn btn-danger" type="button" :disabled="busy" @click="clearAll">全部删除</button>
    </div>
  </dialog>
</template>
