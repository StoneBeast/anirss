<script setup lang="ts">
import { watch, computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import { useSession, type Snapshot, type SubPreset } from './session'

const emit = defineEmits<{ close: []; saved: [] }>()
const session = useSession()
const dialog = ref<HTMLDialogElement>()
const { original, preset, example } = defineProps<{ example?: boolean; preset?: SubPreset; original?: Snapshot['subs'][number] }>()
const form = reactive(original ? {
  baseId: original.baseId, path: original.path,
  name: original.name, url: original.url, include: original.include, exclude: original.exclude,
  intervalMin: original.intervalMin, maxPerCheck: original.maxPerCheck, enabled: original.enabled
} : {
  baseId: session.data?.bases[0]?.id ?? '', path: '', name: '', url: '', include: '', exclude: '', intervalMin: 10, maxPerCheck: 5, enabled: true,
  ...preset
})
const error = ref('')
const lastSite = ref(form.baseId)
const siteUrl = computed(() => session.data?.bases.find(b => b.id === form.baseId)?.url ?? '')
const finalUrl = computed(() => {
  if (!form.baseId) return form.url
  if (!form.path) return siteUrl.value
  if (/^https?:/i.test(form.path)) return form.path
  return siteUrl.value.replace(/\/+$/, '') + '/' + form.path.replace(/^\/+/, '')
})
const customName = ref(!!form.name)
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
function fillExample() {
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
onBeforeUnmount(() => dialog.value?.close())
</script>

<template>
  <dialog ref="dialog" class="modal lg" aria-labelledby="form-title" @cancel.prevent="!session.busy && emit('close')">
    <form @submit.prevent="save">
      <div class="modal-head">
        <div>
          <h2 class="modal-title" id="form-title">{{ original ? '编辑追番' : '新增追番' }}</h2>
          <div class="modal-sub">{{ original ? '修改地址后首次检查只记录现有条目，不会批量补下历史内容' : '创建时默认只记录现有条目，之后自动下载新增匹配项' }}</div>
        </div>
        <button class="icon-btn modal-close" type="button" aria-label="关闭" :disabled="session.busy" @click="emit('close')" v-html="icon('x')"></button>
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
            <textarea class="textarea mono" v-model="form.include" rows="3" placeholder="例如 1080p"></textarea>
            <span class="field-hint">每行一条，任意一条命中即匹配。留空接收全部。</span>
          </label>
          <label class="field"><span class="field-label">排除正则</span>
            <textarea class="textarea mono" v-model="form.exclude" rows="3" placeholder="例如 合集"></textarea>
            <span class="field-hint">每行一条，任意一条命中即跳过，优先于包含。</span>
          </label>
          <label class="field"><span class="field-label">检查间隔（分钟）</span>
            <input class="input" v-model.number="form.intervalMin" type="number" min="1" max="1440" required>
          </label>
          <label class="field"><span class="field-label">每次最多下载</span>
            <input class="input" v-model.number="form.maxPerCheck" type="number" min="1" max="50" required>
          </label>
        </div>
        <label class="check"><input v-model="form.enabled" type="checkbox"><strong>启用自动检查</strong></label>
        <p v-if="error" class="notice red" role="alert">{{ error }}</p>
      </fieldset>
      <div class="modal-foot">
        <div class="foot-left"><button class="btn btn-ghost btn-sm" type="button" :disabled="session.busy" @click="fillExample"><span v-html="icon('zap')"></span>填入 Mikan 示例</button></div>
        <button type="button" class="btn" :disabled="session.busy" @click="emit('close')">取消</button>
        <button class="btn btn-primary" :disabled="session.busy">{{ original ? '保存修改' : '创建追番' }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
fieldset { border:0; min-width:0 }
.modal-foot { flex-wrap:wrap }
</style>
