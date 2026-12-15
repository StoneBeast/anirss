<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import { useSession, type HardlinkConfig } from './session'

const props = defineProps<{ config?: HardlinkConfig }>()
const emit = defineEmits<{ close: []; saved: [message: string] }>()
const session = useSession()
const dialog = ref<HTMLDialogElement>()
const error = ref('')
const probeText = ref('')
const probeBad = ref(false)
const probing = ref(false)

const form = reactive<HardlinkConfig>({
  mode: props.config?.mode === 'mirror' ? 'mirror' : 'season',
  defaultDest: props.config?.defaultDest || '',
  videoExts: props.config?.videoExts || 'mkv,mp4,ts',
  subExts: props.config?.subExts || 'ass,srt,ssa,vtt,sup',
  renamePattern: props.config?.renamePattern || '${name} - ${episode2}',
  excludeDirs: props.config?.excludeDirs || '',
  excludeTags: props.config?.excludeTags || '',
  includeFonts: Boolean(props.config?.includeFonts),
  stripRoot: Boolean(props.config?.stripRoot)
})

onMounted(() => dialog.value?.showModal())

async function probeDefault() {
  const target = form.defaultDest.trim().replace(/\$\{[^}]+\}/g, 'Demo')
  if (!target) {
    probeText.value = '请先填写默认目标模板'
    probeBad.value = true
    return
  }
  probing.value = true
  probeText.value = ''
  probeBad.value = false
  try {
    const { probe } = await session.probeLibrary(target)
    probeText.value = probe.message
    probeBad.value = !probe.writable
  } catch (e) {
    probeText.value = e instanceof Error ? e.message : '探测失败'
    probeBad.value = true
  } finally {
    probing.value = false
  }
}

async function save() {
  error.value = ''
  try {
    await session.saveHardlinkConfig({
      mode: form.mode === 'mirror' ? 'mirror' : 'season',
      defaultDest: form.defaultDest.trim(),
      videoExts: form.videoExts.trim(),
      subExts: form.subExts.trim(),
      renamePattern: form.renamePattern.trim(),
      excludeDirs: form.excludeDirs.trim(),
      excludeTags: form.excludeTags.trim(),
      includeFonts: form.includeFonts,
      stripRoot: form.stripRoot
    })
    emit('saved', '全局入库设置已保存')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败'
  }
}
</script>

<template>
  <dialog ref="dialog" class="modal extra-modal" aria-labelledby="extra-settings-title"
    @cancel.prevent="!session.busy && emit('close')">
    <form id="hardlink-form" autocomplete="off" @submit.prevent="save">
      <div class="modal-head">
        <h2 class="modal-title" id="extra-settings-title">全局入库设置</h2>
        <button class="icon-btn modal-close" type="button" aria-label="关闭" :disabled="session.busy"
          @click="emit('close')" v-html="icon('x')"></button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="hl-mode">链接内容</label>
            <select class="select" id="hl-mode" v-model="form.mode" :disabled="session.busy">
              <option value="season">正片 + 字幕（平铺到季目录）</option>
              <option value="mirror">全部文件（保持种子内相对路径）</option>
            </select>
            <div class="field-hint">自动跳过 CDs、Scans、NCOP 等</div>
          </div>
          <div class="field">
            <label class="field-label" for="hl-default-dest">默认目标模板</label>
            <div class="input-group">
              <input class="input mono" id="hl-default-dest" v-model="form.defaultDest"
                placeholder="/pathb/动画/${series}/Season ${season}" spellcheck="false" :disabled="session.busy">
              <button class="btn" type="button" style="flex:0 0 auto" :disabled="probing || session.busy" @click="probeDefault">
                {{ probing ? '检测中…' : '检测目录' }}
              </button>
            </div>
            <div v-if="probeText" class="field-hint" :class="{ bad: probeBad }" id="hl-probe-result" aria-live="polite">{{ probeText }}</div>
          </div>
          <div class="field">
            <label class="field-label" for="hl-video-exts">视频扩展名</label>
            <input class="input mono" id="hl-video-exts" v-model="form.videoExts" placeholder="mkv,mp4,ts" spellcheck="false" :disabled="session.busy">
          </div>
          <div class="field">
            <label class="field-label" for="hl-sub-exts">字幕扩展名</label>
            <input class="input mono" id="hl-sub-exts" v-model="form.subExts" placeholder="ass,srt,ssa" spellcheck="false" :disabled="session.busy">
            <div class="field-hint">同名字幕、或同集数字幕（含 subs/ 目录）会一起链接</div>
          </div>
          <div class="field">
            <label class="field-label" for="hl-rename-pattern">重命名模板 <span class="tip">勾选「按集数重命名」时使用</span></label>
            <input class="input mono" id="hl-rename-pattern" v-model="form.renamePattern"
              placeholder="${name} - ${episode2}" spellcheck="false" :disabled="session.busy">
            <div class="field-hint">变量：<code>${name}</code>、<code>${episode}</code>（13）、<code>${episode2}</code>（补零两位）、<code>${season}</code>；扩展名会自动保留</div>
          </div>
          <div class="field full">
            <label class="field-label" for="hl-exclude-dirs">排除目录 <span class="tip">目录名整段匹配</span></label>
            <input class="input mono" id="hl-exclude-dirs" v-model="form.excludeDirs" spellcheck="false" :disabled="session.busy">
          </div>
          <div class="field full">
            <label class="field-label" for="hl-exclude-tags">排除标签 <span class="tip">文件名方括号里的整词，如 NCOP / SP01</span></label>
            <input class="input mono" id="hl-exclude-tags" v-model="form.excludeTags" spellcheck="false" :disabled="session.busy">
          </div>
          <div class="field full">
            <label class="check">
              <input type="checkbox" id="hl-fonts" v-model="form.includeFonts" :disabled="session.busy">
              <span><strong>连同字体</strong><span class="check-hint">把种子里 fonts/ 下的字体链到「目标/fonts/」，字幕需要字体时勾选</span></span>
            </label>
          </div>
          <div class="field full">
            <label class="check">
              <input type="checkbox" id="hl-strip" v-model="form.stripRoot" :disabled="session.busy">
              <span><strong>「全部文件」模式去掉种子顶层目录</strong><span class="check-hint">仅当链接内容选「全部文件」时生效</span></span>
            </label>
          </div>
          <div class="field full">
            <div class="field-hint">首次使用请到 fnOS「应用设置 → 访问权限」把 qBittorrent 的下载目录和这里的硬链接目录都加进来（选「读写」），两个目录要在同一存储空间，否则会提示没有权限或无法跨分区。</div>
          </div>
        </div>
        <p v-if="error" class="notice red" role="alert" style="margin-top:10px">{{ error }}</p>
      </div>
      <div class="modal-foot">
        <button class="btn" type="button" :disabled="session.busy" @click="emit('close')">取消</button>
        <button class="btn btn-primary" type="submit" :disabled="session.busy">
          <span v-html="icon('check')"></span>保存设置
        </button>
      </div>
    </form>
  </dialog>
</template>
