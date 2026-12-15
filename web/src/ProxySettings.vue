<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { useSession, type Snapshot, type ProxyInput } from './session'

const props = defineProps<{ data: Snapshot }>()
const session = useSession()
const message = ref('')
const error = ref('')
const testing = ref(false)
const settings = ref<HTMLFormElement>()
const controller = new AbortController()
onUnmounted(() => controller.abort())
async function test() {
  if (testing.value || session.busy || !settings.value?.reportValidity()) return
  testing.value = true
  message.value = error.value = ''
  try {
    const result = await session.testProxy(payload(), controller.signal)
    if (result.ok) message.value = `蜜柑访问成功 · HTTP ${result.status} · ${result.durationMs} ms`
    else error.value = '访问失败，请检查代理地址、认证信息和直连规则'
  } catch {
    error.value = '无法完成测试，请检查网络后重试'
  } finally {
    testing.value = false
  }
}
function draft() {
  const { enabled, type, host, port, username, noProxy, skipTlsVerify } = props.data.proxy
  return { enabled, type, host, port: port || '', username, noProxy, skipTlsVerify,
    password: '', clearPassword: false }
}
const form = ref(draft())
function payload(): ProxyInput {
  return { ...form.value, port: Number(form.value.port) }
}
function reset() {
  form.value = draft()
  message.value = error.value = ''
}
async function save() {
  message.value = error.value = ''
  try {
    const saved = await session.saveProxy(payload())
    reset()
    message.value = saved.passwordCleared ? '代理目标已变更，旧密码已清除' : '代理设置已保存'
  } catch {
    error.value = '保存失败，请检查代理配置后重试'
  }
}
</script>

<template>
  <h1>网络代理</h1>
  <form ref="settings" @submit.prevent="save" @input="message = error = ''">
    <fieldset :disabled="session.busy || testing">
      <label><input type="checkbox" v-model="form.enabled">启用网络代理</label>
      <p>qBittorrent Web API 始终直连。</p>
      <label>代理类型
        <select v-model="form.type">
          <option value="http">HTTP</option>
          <option value="https">HTTPS</option>
          <option value="socks5">SOCKS5</option>
        </select>
      </label>
      <label>代理主机<input v-model.trim="form.host" :required="form.enabled" placeholder="127.0.0.1"
        pattern="[^@\/\s]+" title="只填写主机名或 IP，端口和凭据请单独填写"></label>
      <label>代理端口<input v-model="form.port" type="number" min="1" max="65535" :required="form.enabled"></label>
      <label>代理用户名<input v-model.trim="form.username" autocomplete="username" maxlength="200"></label>
      <label>代理密码<input type="password" v-model="form.password" autocomplete="new-password"
        :disabled="form.clearPassword" maxlength="500"></label>
      <template v-if="data.proxy.hasPassword">
        <p>密码留空时沿用已保存的密码。更换代理目标或用户名时请重新输入。</p>
        <label><input type="checkbox" v-model="form.clearPassword" @change="form.password = ''">清除已存代理密码</label>
      </template>
      <label>直连地址（逗号分隔）<input v-model.trim="form.noProxy" maxlength="2000" placeholder="localhost, 127.0.0.1, .lan"></label>
      <label v-if="form.type === 'https'"><input type="checkbox" v-model="form.skipTlsVerify">跳过代理证书校验（不安全）</label>
      <p>测试使用当前表单访问 mikanime.tv，不保存设置。关闭代理或匹配直连规则时直接访问。</p>
      <div class="row">
        <button>保存代理</button>
        <button type="button" class="secondary" @click="test">{{ testing ? '测试中…' : '测试访问' }}</button>
        <button type="button" class="secondary" @click="reset">还原</button>
      </div>
    </fieldset>
    <p role="status" v-if="message">{{ message }}</p>
    <p role="alert" v-if="error">{{ error }}</p>
  </form>
</template>

<style scoped>
form { max-width:560px; margin:0 0 18px }
fieldset { min-width:0; margin:0; padding:0; border:0 }
label { display:block }
select { display:block; width:100%; font:inherit; padding:8px; border-radius:9px; margin:6px 0 18px }
input[type=checkbox] { display:inline; width:auto; margin:0 8px 0 0 }
</style>
