<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useSession, type Snapshot } from './session'

const props = defineProps<{ sub: Snapshot['subs'][number] }>()
const emit = defineEmits<{ close: [] }>()
const session = useSession()
const dialog = ref<HTMLDialogElement>()
const result = ref<Awaited<ReturnType<typeof session.preview>>>()
const error = ref('')
const controller = new AbortController()

onMounted(async () => {
  dialog.value?.showModal()
  try {
    result.value = await session.preview(props.sub.id, controller.signal)
  } catch (e) {
    if (!controller.signal.aborted) error.value = e instanceof Error ? e.message : '预览失败'
  }
})
onUnmounted(() => controller.abort())
</script>

<template>
  <dialog ref="dialog" aria-labelledby="preview-title" @cancel.prevent="emit('close')">
    <section>
      <button class="secondary" @click="emit('close')">关闭</button>
      <h2 id="preview-title">{{ sub.name }} · RSS 预览</h2>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-else-if="result">
        <p>共 {{ result.total }} 条，匹配 {{ result.matched }} 条</p>
        <p v-if="result.truncated">仅显示前 {{ result.items.length }} 条</p>
        <div v-for="(item,index) in result.items" :key="index" class="row">
          <span>{{ item.title }}</span>
          <small>{{ item.matched ? '匹配' : '未匹配' }}</small>
        </div>
      </template>
      <p v-else role="status">正在获取 RSS…</p>
    </section>
  </dialog>
</template>

<style scoped>
dialog { width:min(680px,92vw) }
section { margin:0; overflow-wrap:anywhere }
button { float:right }
h2 { margin-right:80px }
</style>
