<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useSession, type Snapshot, type SubPreset } from './session'

const emit = defineEmits<{ close: []; saved: [] }>()
const session = useSession()
const dialog = ref<HTMLDialogElement>()
const { original, preset } = defineProps<{ preset?: SubPreset; original?: Snapshot['subs'][number] }>()
const form = reactive(original ? {
  baseId: original.baseId, path: original.path,
  name: original.name, url: original.url, include: original.include, exclude: original.exclude,
  intervalMin: original.intervalMin, maxPerCheck: original.maxPerCheck, enabled: original.enabled
} : {
  baseId: '', path: '', name: '', url: '', include: '', exclude: '', intervalMin: 10, maxPerCheck: 5, enabled: true,
  ...preset
})
const error = ref('')
onMounted(() => dialog.value?.showModal())

async function save() {
  if (form.baseId && /^https?:/i.test(form.path)) {
    error.value = '请输入相对路径，或将订阅来源切换为完整地址'
    return
  }
  error.value = ''
  try {
    await session.saveSub(form, original)
    emit('saved')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败'
  }
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="form-title" @cancel.prevent="!session.busy && emit('close')">
    <form @submit.prevent="save">
      <h2 id="form-title">{{ original ? '编辑追番' : '新增追番' }}</h2>
      <fieldset :disabled="session.busy">
        <label>追番名称<input v-model.trim="form.name" required maxlength="160"></label>
        <label>订阅来源
          <select v-model="form.baseId">
            <option value="">完整地址</option>
            <option v-for="site in session.data?.bases" :key="site.id" :value="site.id">{{ site.name }}</option>
          </select>
        </label>
        <label v-if="form.baseId">追番路径<input v-model.trim="form.path" required placeholder="RSS/Bangumi?…"></label>
        <label v-else>完整 RSS 地址<input v-model.trim="form.url" type="url" required placeholder="https://…"></label>
        <label>包含正则<input v-model="form.include" placeholder="例如 1080p"></label>
        <label>排除正则<input v-model="form.exclude" placeholder="例如 合集"></label>
        <label>检查间隔（分钟）<input v-model.number="form.intervalMin" type="number" min="1" max="1440" required></label>
        <label>每次最多下载<input v-model.number="form.maxPerCheck" type="number" min="1" max="50" required></label>
        <label><input v-model="form.enabled" type="checkbox">启用自动检查</label>
        <p v-if="original && (original.baseId !== form.baseId || (form.baseId ? original.path !== form.path : original.url !== form.url))">更换订阅地址后，下次检查只记录现有条目。</p>
        <p v-if="!original">首次检查只记录现有条目，不下载。</p>
        <p v-if="error" role="alert">{{ error }}</p>
        <button type="button" class="secondary" @click="emit('close')">取消</button>
        <button>保存</button>
      </fieldset>
    </form>
  </dialog>
</template>

<style scoped>
form { margin:0; max-width:none; border:0 }
select { display:block; width:100%; margin:6px 0 18px; padding:10px; border-radius:9px; font:inherit }
fieldset { padding:0; border:0; min-width:0 }
input[type=checkbox] { display:inline; width:auto; margin:0 8px 0 0 }
button { margin-right:10px }
</style>
