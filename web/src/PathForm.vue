<script setup lang="ts">
import { onMounted, onBeforeUnmount, reactive, ref } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import { useSession, type LibraryPath } from './session'

const { preset, removing, used } = defineProps<{ preset?: LibraryPath; removing?: boolean; used?: number }>()
const emit = defineEmits<{ close: [] }>()
const session = useSession()
const dialog = ref<HTMLDialogElement>()
const error = ref('')
const form = reactive({
  name: preset?.name ?? '',
  root: preset?.root || preset?.path || '',
  layout: preset?.layout ?? '${series}/Season ${season}'
})
onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())

const layout = ref<HTMLInputElement>()
function insert(value: string) {
  const input = layout.value
  if (!input) return
  input.setRangeText(value, input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end')
  form.layout = input.value
  input.focus()
}
async function submit() {
  error.value = ''
  try {
    await session.changePath(preset?.id ?? '', removing ? undefined : form)
    emit('close')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '操作失败，请重试'
  }
}
</script>

<template>
  <dialog class="modal sm" ref="dialog" aria-labelledby="path-title" @cancel.prevent="!session.busy && emit('close')">
    <form @submit.prevent="submit">
      <div class="modal-head">
        <h2 class="modal-title" id="path-title">{{ removing ? '删除媒体库预设' : preset?.id ? '编辑媒体库预设' : '新增媒体库' }}</h2>
        <button class="icon-btn modal-close" aria-label="关闭" type="button" :disabled="session.busy" @click="emit('close')" v-html="icon('x')"></button>
      </div>
      <fieldset class="modal-body form" :disabled="session.busy">
        <p v-if="removing">确定删除预设「{{ preset?.name }}」吗？已有追番保存的路径不会被修改。</p>
        <template v-else>
          <label class="field"><span class="field-label">名称 <span class="req">*</span></span>
            <input class="input" id="path-name" v-model.trim="form.name" maxlength="60" placeholder="例如 动画" required autofocus>
          </label>
          <label class="media-field"><span>目录 <span class="req">*</span></span>
            <input class="input mono" id="path-root" v-model.trim="form.root" required placeholder="/vol1/media/动画" spellcheck="false">
          </label>
          <label class="media-field"><span>存放布局</span>
            <input class="input mono" ref="layout" id="path-layout" v-model="form.layout" spellcheck="false">
            <small>相对于目录的路径。留空时直接使用上方目录。</small>
          </label>
          <div class="btn-row">
            <button type="button" class="btn btn-sm" @click="insert('${series}')">插入系列目录名</button>
            <button type="button" class="btn btn-sm" @click="insert('${season}')">插入季号</button>
          </div>
          <div v-if="used" class="field-hint">有 {{ used }} 个追番引用此预设，修改会用于之后提交的下载。</div>
        </template>
        <div v-if="error" class="notice red" role="alert">{{ error }}</div>
      </fieldset>
      <div class="modal-foot">
        <button class="btn" type="button" :disabled="session.busy" @click="emit('close')">取消</button>
        <button class="btn" :class="removing ? 'btn-danger' : 'btn-primary'" :disabled="session.busy">{{ removing ? '删除预设' : preset?.id ? '保存修改' : '添加预设' }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
fieldset { min-width:0; border:0 }
</style>
