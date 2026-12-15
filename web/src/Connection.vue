<script setup lang="ts">
import { onUnmounted, reactive, ref } from 'vue'
import { useSession, type QbInput, type Snapshot } from './session'

const props = defineProps<{ data: Snapshot }>()
const session = useSession()
function draft(qb: Snapshot['qb']): QbInput {
  const { baseUrl, username, skipTlsVerify } = qb
  return { baseUrl, username, skipTlsVerify, password: '', clearPassword: false }
}
const form = reactive(draft(props.data.qb))
const message = ref('')
const error = ref('')
const testing = ref(false)
const controller = new AbortController()
onUnmounted(() => controller.abort())
async function test() {
  if (testing.value || session.busy) return
  testing.value = true
  message.value = error.value = ''
  try {
    const result = await session.testQb(form, controller.signal)
    message.value = '连接成功 · qBittorrent ' + result.version + ' · Web API ' + result.webapi
      + (result.defaultSavePath ? ' · 默认目录 ' + result.defaultSavePath : '')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '连接失败，请重试'
  } finally {
    testing.value = false
  }
}
function reset() {
  Object.assign(form, draft(props.data.qb))
  message.value = error.value = ''
}
async function save() {
  message.value = error.value = ''
  try {
    const qb = await session.saveQb(form)
    reset()
    message.value = qb.passwordCleared ? '目标已变更，旧密码已清除' : '下载器设置已保存'
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败，请重试'
  }
}
</script>

<template>
  <h1>qBittorrent 连接</h1>
  <form @submit.prevent="save" @input="message = error = ''">
    <fieldset :disabled="session.busy || testing">
      <label>WebUI 地址<input v-model.trim="form.baseUrl" type="url" required placeholder="http://localhost:8080"></label>
      <label>下载器用户名<input v-model.trim="form.username" autocomplete="username" maxlength="120"></label>
      <label>下载器密码<input v-model="form.password" type="password" autocomplete="new-password"
        maxlength="500" :disabled="form.clearPassword"></label>
      <template v-if="data.qb.hasPassword">
        <p>已保存密码。留空可保留，变更地址或用户名时请重新输入。</p>
        <label><input v-model="form.clearPassword" type="checkbox" @change="form.password = ''">清除已保存密码</label>
      </template>
      <label><input v-model="form.skipTlsVerify" type="checkbox">跳过 TLS 证书验证（不安全）</label>
      <div class="row">
        <button>保存设置</button>
        <button type="button" class="secondary" @click="($event.currentTarget as HTMLButtonElement).form?.reportValidity() && test()">
          {{ testing ? '测试中…' : '测试连接' }}
        </button>
        <button type="button" class="secondary" @click="reset">还原</button>
      </div>
    </fieldset>
    <p v-if="message" role="status">{{ message }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </form>
</template>

<style scoped>
form { max-width:560px; margin:0 0 18px }
fieldset { min-width:0; margin:0; padding:0; border:0 }
label { display:block }
input[type=checkbox] { display:inline; width:auto; margin-right:8px }
p { overflow-wrap:anywhere }
</style>
