<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import { useSession, type ExtraItem } from './session'

const props = defineProps<{ extra: ExtraItem; mirrorMode?: boolean }>()
const emit = defineEmits<{ close: []; saved: [message: string] }>()
const session = useSession()
const dialog = ref<HTMLDialogElement>()
const error = ref('')

const h = props.extra.hardlink
const form = reactive({
  dest: h?.layout || h?.dest || '',
  seriesName: props.extra.seriesName || '',
  season: String(h?.season ?? 1),
  enabled: h ? h.enabled !== false : true,
  rename: Boolean(h?.rename),
  offset: String(h?.offset || 0),
  subOffset: h?.subOffset == null ? '' : String(h.subOffset)
})

onMounted(() => dialog.value?.showModal())

function clampOffset(val: string) {
  return Math.max(-999, Math.min(999, Math.trunc(Number(val) || 0)))
}

async function save() {
  error.value = ''
  const season = Math.max(0, Math.trunc(Number(form.season) || 0))
  const subOffsetRaw = form.subOffset.trim()
  try {
    await session.updateExtraHardlink(props.extra.id, {
      dest: form.dest.trim(),
      seriesName: form.seriesName.trim(),
      season,
      enabled: form.enabled,
      rename: form.rename,
      offset: clampOffset(form.offset),
      subOffset: subOffsetRaw === '' ? null : clampOffset(subOffsetRaw)
    })
    emit('saved', '入库设置已更新')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '更新入库设置失败'
  }
}
</script>

<template>
  <dialog ref="dialog" class="modal sm" aria-labelledby="extra-hl-title"
    @cancel.prevent="!session.busy && emit('close')">
    <form autocomplete="off" @submit.prevent="save">
      <div class="modal-head">
        <h2 class="modal-title" id="extra-hl-title">入库设置</h2>
        <button class="icon-btn modal-close" type="button" aria-label="关闭" :disabled="session.busy"
          @click="emit('close')" v-html="icon('x')"></button>
      </div>
      <div class="modal-body form">
        <p class="field-hint">目标目录可使用 <code>${series}</code> 和 <code>${season}</code>。留空可关闭入库，已入库的文件会保留。</p>
        <div class="field">
          <label class="field-label" for="eh-dest">目标目录</label>
          <input class="input mono" id="eh-dest" v-model="form.dest" placeholder="/pathb/动画/${series}/Season ${season}" spellcheck="false" :disabled="session.busy">
        </div>
        <div class="field">
          <label class="field-label" for="eh-series">系列目录名</label>
          <input class="input" id="eh-series" v-model="form.seriesName" :placeholder="extra.name" :disabled="session.busy">
        </div>
        <div class="field">
          <label class="field-label" for="eh-season">季</label>
          <input class="input" id="eh-season" v-model="form.season" type="number" min="0" max="999" step="1" :disabled="session.busy">
        </div>
        <label class="check">
          <input type="checkbox" id="eh-enabled" v-model="form.enabled" :disabled="session.busy">
          <span>下载完成后自动入库</span>
        </label>
        <details v-if="!mirrorMode" class="extra-disclosure" id="eh-episode-details">
          <summary>集数与命名 <span v-html="icon('chevron-down', 16)"></span></summary>
          <div class="extra-disclosure-body form">
            <label class="check">
              <input type="checkbox" id="eh-rename" v-model="form.rename" :disabled="session.busy">
              <span>按集数重命名</span>
            </label>
            <div class="field">
              <label class="field-label" for="eh-offset">集数偏移</label>
              <input class="input" id="eh-offset" v-model="form.offset" type="number" min="-999" max="999" step="1" :disabled="session.busy">
              <div class="field-hint">01–12 对应 13–24 时，填 12</div>
            </div>
            <div class="field">
              <label class="field-label" for="eh-sub-offset">字幕偏移</label>
              <input class="input" id="eh-sub-offset" v-model="form.subOffset" type="number" min="-999" max="999" step="1" :disabled="session.busy">
              <div class="field-hint">留空跟随集数偏移。字幕已用目标集数时，填 0</div>
            </div>
          </div>
        </details>
        <p v-if="error" class="notice red" role="alert">{{ error }}</p>
      </div>
      <div class="modal-foot">
        <button class="btn" type="button" :disabled="session.busy" @click="emit('close')">取消</button>
        <button class="btn btn-primary" type="submit" :disabled="session.busy">保存</button>
      </div>
    </form>
  </dialog>
</template>
