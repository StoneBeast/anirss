<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { fmtBytes, icon } from '../../app/www/ui.mjs'
import { proxyScopes, type ProxyScope, useSession, type Snapshot, type ProxyInput } from './session'

const props = defineProps<{ data: Snapshot }>()
const session = useSession()
const message = ref('')
const error = ref('')
const testing = ref(false)
type ProxyFailure = { ok: false; error: string }
const testResult = ref<Awaited<ReturnType<typeof session.testProxy>> | ProxyFailure>()
const settings = ref<HTMLFormElement>()
const controller = new AbortController()
onUnmounted(() => controller.abort())

async function test() {
  if (testing.value || session.busy || !settings.value?.reportValidity()) return
  testing.value = true
  message.value = error.value = ''
  try {
    const result = await session.testProxy(payload(), controller.signal)
    testResult.value = result
    if (result.ok) message.value = `蜜柑访问成功 · HTTP ${result.status} · ${Math.round(result.durationMs)} ms`
    else error.value = '访问失败，请检查代理地址、认证信息和直连规则'
  } catch (e) {
    testResult.value = { ok: false, error: e instanceof Error ? e.message : '无法完成测试' }
    error.value = '无法完成测试，请检查网络后重试'
  } finally {
    testing.value = false
  }
}

const scopeKeys = Object.keys(proxyScopes) as ProxyScope[]
function toggleScopes() {
  form.value.scopes = form.value.scopes.length === scopeKeys.length ? [] : [...scopeKeys]
  message.value = error.value = ''
}
function draft() {
  const { enabled, type, host, port, username, noProxy, skipTlsVerify } = props.data.proxy
  return {
    enabled, type, host, port: port || '', username, noProxy, skipTlsVerify,
    scopes: [...(props.data.proxy.scopes ?? scopeKeys)],
    password: '', clearPassword: false
  }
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
  <div class="card conn-card" id="proxy-card">
    <div class="card-head">
      <div>
        <div class="card-title">网络代理</div>
        <div class="card-sub">选择需要通过代理访问的服务，qBittorrent 始终直连</div>
      </div>
      <span class="status-pill" style="height:28px;font-size:10.5px">
        <span class="dot" :class="data.proxy.enabled && data.proxy.configured ? 'green' : 'amber'"></span>
        {{ data.proxy.enabled && data.proxy.configured ? (data.proxy.label || '已启用') : '未启用' }}
      </span>
    </div>
    <div class="card-body">
      <form ref="settings" id="proxy-form" class="form" autocomplete="off" @submit.prevent="save" @input="message = error = ''">
        <fieldset :disabled="session.busy || testing" style="min-width:0;margin:0;padding:0;border:0">
          <label class="check">
            <input type="checkbox" id="proxy-enabled" v-model="form.enabled">
            <span><strong>启用网络代理</strong><span class="check-hint">支持 HTTP / HTTPS / SOCKS5</span></span>
          </label>
          <div class="form-grid" style="margin-top:12px">
            <div class="field">
              <label class="field-label" for="proxy-type">代理类型</label>
              <select class="select" id="proxy-type" v-model="form.type">
                <option value="http">HTTP</option>
                <option value="https">HTTPS</option>
                <option value="socks5">SOCKS5</option>
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="proxy-host">代理主机</label>
              <input class="input mono" id="proxy-host" v-model.trim="form.host" :required="form.enabled"
                placeholder="127.0.0.1 或 proxy.example.com" spellcheck="false"
                pattern="[^@\/\s]+" title="只填写主机名或 IP，端口和凭据请单独填写">
            </div>
            <div class="field">
              <label class="field-label" for="proxy-port">代理端口</label>
              <input class="input" id="proxy-port" v-model="form.port" type="number" min="1" max="65535" :required="form.enabled" placeholder="7890">
            </div>
            <div class="field">
              <label class="field-label" for="proxy-user">代理用户名</label>
              <input class="input" id="proxy-user" v-model.trim="form.username" autocomplete="off" maxlength="200">
            </div>
            <div class="field">
              <label class="field-label" for="proxy-pass">代理密码</label>
              <input class="input" id="proxy-pass" type="password" v-model="form.password"
                :placeholder="data.proxy.hasPassword ? '已保存，留空不修改' : '没有密码可留空'"
                :disabled="form.clearPassword" autocomplete="new-password" maxlength="500">
            </div>
            <div class="field full">
              <div class="scope-box" role="group" aria-labelledby="scope-title">
                <div class="field-label">
                  <span id="scope-title">代理作用范围</span>
                  <span class="tip">{{ form.scopes.length }} / {{ scopeKeys.length }}</span>
                  <button type="button" class="scope-toggle" @click="toggleScopes">
                    {{ form.scopes.length === scopeKeys.length ? '取消全选' : '全选' }}
                  </button>
                </div>
                <div class="scope-grid">
                  <label v-for="(label, key) in proxyScopes" :key="key" class="check">
                    <input type="checkbox" :value="key" v-model="form.scopes">
                    <span>{{ label }}</span>
                  </label>
                </div>
                <div class="field-hint">{{ form.scopes.length ? '未勾选的服务直连，直连地址优先。' : '所有服务均直连，仍可测试代理连接。' }}</div>
              </div>
            </div>
            <div class="field full">
              <label class="field-label" for="proxy-noproxy">直连地址 <span class="tip">逗号或换行分隔，不走代理</span></label>
              <input class="input mono" id="proxy-noproxy" v-model.trim="form.noProxy" maxlength="2000"
                placeholder="localhost, 127.0.0.1, .lan" spellcheck="false">
            </div>
          </div>
          <label v-if="form.type === 'https'" class="check" style="margin-top:8px">
            <input type="checkbox" id="proxy-skip" v-model="form.skipTlsVerify">
            <span><strong>忽略代理 HTTPS 证书校验</strong><span class="check-hint">仅在代理使用自签名证书时启用</span></span>
          </label>
          <label v-if="data.proxy.hasPassword" class="check" style="margin-top:8px">
            <input type="checkbox" id="proxy-clear" v-model="form.clearPassword" @change="form.password = ''">
            <span><strong>清除已存代理密码</strong><span class="check-hint">勾选并保存后，将使用空密码</span></span>
          </label>
          <div class="btn-row" style="margin-top:10px">
            <button class="btn btn-primary" type="submit"><span v-html="icon('check')"></span>保存代理</button>
            <button class="btn" type="button" @click="test"><span v-html="icon('shield')"></span>{{ testing ? '测试中…' : '测试访问' }}</button>
            <button class="btn btn-ghost" type="button" @click="reset">还原</button>
          </div>
        </fieldset>
        <p v-if="message" class="notice" role="status" style="margin-top:10px">{{ message }}</p>
        <p v-if="error" class="notice red" role="alert" style="margin-top:10px">{{ error }}</p>
      </form>
      <div id="proxy-test-result" style="margin-top:12px">
        <div v-if="!testResult" class="conn-result">
          <div class="conn-result-head"><span v-html="icon('info', 14)"></span> 尚未测试代理</div>
        </div>
        <div v-else-if="testResult.ok" class="conn-result ok">
          <div class="conn-result-head"><span v-html="icon('check', 14)"></span> 代理可用</div>
          <div class="kv">
            <div v-if="testResult.url" class="kv-row"><span>测试地址</span><span>{{ testResult.url }}</span></div>
            <div class="kv-row"><span>HTTP 状态</span><span>{{ testResult.status }}</span></div>
            <div class="kv-row"><span>大小 / 耗时</span><span>{{ fmtBytes(testResult.bytes || 0) }} / {{ Math.round(testResult.durationMs || 0) }} ms</span></div>
          </div>
        </div>
        <div v-else class="conn-result err">
          <div class="conn-result-head"><span v-html="icon('alert', 14)"></span> 代理测试失败</div>
          <p>{{ testResult.error || '访问失败' }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.scope-box {
  padding: 10px 13px 12px;
  border: 1px solid var(--line-soft);
  border-radius: 11px;
  container-type: inline-size;
}
.scope-toggle {
  margin-left: auto;
  background: none;
  border: 0;
  padding: 4px 0 4px 8px;
  font: inherit;
  color: var(--accent);
  cursor: pointer;
}
.scope-toggle:hover { text-decoration: underline; }
.scope-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px 8px;
  margin: 6px 0 8px;
}
.scope-grid .check { align-items: center; min-height: 26px; }
@container (max-width: 390px) {
  .scope-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
