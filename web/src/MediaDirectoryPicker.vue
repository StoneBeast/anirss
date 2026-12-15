<script setup lang="ts">
import { useModalDialog } from './useModalDialog'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import { useSession } from './session'

const props = defineProps<{ label: string; start?: string }>()
const emit = defineEmits<{ close: []; select: [path: string] }>()
const session = useSession()
const dialog = useModalDialog()
const locationEl = ref<HTMLElement>()
const foldersEl = ref<HTMLElement>()

const loading = ref(false)
const message = ref('')
const snapshot = ref<Awaited<ReturnType<typeof session.browseDirectories>>>()
const controller = new AbortController()

const rootLabel = computed(() => snapshot.value?.authorized ? '已授权目录' : '设备目录')
const authorizedList = computed(() => Boolean(snapshot.value?.authorized && !snapshot.value?.current))

async function load(targetPath: string, initial = false) {
  if (loading.value) return
  loading.value = true
  message.value = '正在读取目录…'
  let note = ''
  try {
    snapshot.value = await session.browseDirectories(targetPath, controller.signal)
  } catch (e) {
    if (controller.signal.aborted) return
    note = e instanceof Error ? e.message : '无法读取目录'
    if (initial && targetPath) {
      try {
        snapshot.value = await session.browseDirectories('', controller.signal)
        note = `${note}。已返回${snapshot.value.authorized ? '已授权目录' : '设备目录'}。`
      } catch (fallbackErr) {
        if (controller.signal.aborted) return
        note = fallbackErr instanceof Error ? fallbackErr.message : note
      }
    }
  } finally {
    if (!controller.signal.aborted) {
      loading.value = false
      message.value = note
      if (foldersEl.value) foldersEl.value.scrollTop = 0
      if (!initial) locationEl.value?.focus({ preventScroll: true })
    }
  }
}

function goUp() {
  if (loading.value || snapshot.value?.parent == null) return
  void load(snapshot.value.parent)
}

function confirm() {
  if (loading.value || !snapshot.value?.current) return
  emit('select', snapshot.value.current)
}

onMounted(() => {
  void load((props.start || '').trim(), true)
})
onUnmounted(() => controller.abort())
</script>

<template>
  <dialog ref="dialog" class="modal media-picker" aria-labelledby="media-picker-title"
    @cancel.prevent="emit('close')">
    <div class="modal-head">
      <div>
        <h2 class="modal-title" id="media-picker-title">选择{{ label }}</h2>
        <p class="modal-sub">浏览 AniRSS 所在设备上的目录。</p>
      </div>
      <button class="icon-btn modal-close" type="button" aria-label="关闭" @click="emit('close')" v-html="icon('x')"></button>
    </div>
    <div class="modal-body">
      <div class="media-picker-location">
        <button class="btn btn-sm" type="button" :disabled="loading || snapshot?.parent == null" @click="goUp">
          {{ snapshot?.authorized && snapshot.parent === '' ? '已授权目录' : '上一级' }}
        </button>
        <p ref="locationEl" class="mono" tabindex="-1">{{ snapshot?.current || rootLabel }}</p>
      </div>
      <p class="media-picker-message" role="status">{{ message }}</p>
      <div ref="foldersEl" class="media-picker-folders" aria-label="子目录" :aria-busy="loading">
        <template v-if="snapshot?.directories.length">
          <button v-for="folder in snapshot.directories" :key="folder.path" class="media-picker-folder" type="button"
            :disabled="loading" @click="load(folder.path)">
            <span v-html="icon('folder', 17)"></span>
            <span>{{ folder.name }}<small v-if="authorizedList" class="mono">{{ folder.path }}</small></span>
            <span v-html="icon('chevron-right', 15)"></span>
          </button>
        </template>
        <p v-else-if="snapshot && !loading" class="media-picker-empty">
          {{ authorizedList
            ? '暂无可浏览的授权目录。请在 fnOS「应用设置 → 访问权限」为 AniRSS 授权目录，也可在表单中直接粘贴绝对路径。'
            : '这个目录下没有子目录。' }}
        </p>
      </div>
    </div>
    <div class="modal-foot">
      <button class="btn" type="button" @click="emit('close')">取消</button>
      <button class="btn btn-primary" type="button" :disabled="loading || !snapshot?.current" @click="confirm">选择当前目录</button>
    </div>
  </dialog>
</template>
