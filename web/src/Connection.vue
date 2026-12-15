<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { fmtDate, icon } from '../../app/www/ui.mjs'
import { isClassic } from './appearance'
import PathForm from './PathForm.vue'
import ProxySettings from './ProxySettings.vue'
import SecuritySettings from './SecuritySettings.vue'
import DataLogsCard from './DataLogsCard.vue'
import { useSession, type QbInput, type Snapshot } from './session'

const props = defineProps<{ data: Snapshot }>()
const session = useSession()

function safeUrl(value?: string) {
  try {
    const u = new URL(String(value || ''))
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '#'
  } catch {
    return '#'
  }
}

function draft(qb: Snapshot['qb']): QbInput {
  const { baseUrl, username, skipTlsVerify } = qb
  return { baseUrl, username, skipTlsVerify, password: '', clearPassword: false }
}
const form = reactive(draft(props.data.qb))
const showPassword = ref(false)
const defaultPath = ref('')
const adding = ref(false)
const message = ref('')
const error = ref('')
const testing = ref(false)
const checking = ref(false)
const showStatus = ref(false)
const status = computed(() => {
  const live = session.qbLive
  if (!showStatus.value || !live) return ''
  return live.ok ? '已连接 ' + live.version : '无法连接 · ' + live.error
})
const lastTest = ref<{ ok: boolean; version?: string; webapi?: string; defaultSavePath?: string; error?: string; at?: number } | null>(
  props.data.qb.lastTest ?? null
)
watch(message, value => {
  if (!value) defaultPath.value = ''
})
const displayTest = computed(() => lastTest.value ?? props.data.qb.lastTest ?? null)
const resolvedDefaultPath = computed(() => defaultPath.value || (displayTest.value?.ok ? displayTest.value.defaultSavePath || '' : ''))
const canAddDefaultPath = computed(() => {
  const target = resolvedDefaultPath.value.replaceAll('\\', '/')
  return Boolean(target) && !props.data.paths.some(p => p.root?.replaceAll('\\', '/') === target && !p.layout)
})

const controller = new AbortController()
onUnmounted(() => controller.abort())

async function checkStatus() {
  if (checking.value || session.busy) return
  checking.value = true
  showStatus.value = true
  message.value = error.value = ''
  try {
    await session.qbStatus(controller.signal)
  } catch {
    // 会话中的查询结果统一显示错误。
  } finally {
    checking.value = false
  }
}

async function test() {
  if (testing.value || session.busy) return
  showStatus.value = false
  testing.value = true
  message.value = error.value = ''
  try {
    const result = await session.testQb(form, controller.signal)
    defaultPath.value = result.defaultSavePath
    lastTest.value = { ok: true, ...result, at: Date.now() }
    message.value = '连接成功 · qBittorrent ' + result.version + ' · Web API ' + result.webapi
      + (result.defaultSavePath ? ' · 默认目录 ' + result.defaultSavePath : '')
  } catch (e) {
    const msg = e instanceof Error ? e.message : '连接失败，请重试'
    lastTest.value = { ok: false, error: msg, at: Date.now() }
    error.value = msg
  } finally {
    testing.value = false
  }
}

const proxyRevision = ref(0)
function onImported(qb: boolean, proxy: boolean) {
  if (proxy) proxyRevision.value++
  if (!qb || !session.data) return
  Object.assign(form, draft(session.data.qb))
  lastTest.value = session.data.qb.lastTest ?? null
  showPassword.value = false
  showStatus.value = false
  defaultPath.value = message.value = error.value = ''
}

function reset() {
  Object.assign(form, draft(props.data.qb))
  message.value = error.value = ''
}

async function save() {
  message.value = error.value = ''
  try {
    const qb = await session.saveQb(form)
    showStatus.value = false
    reset()
    message.value = qb.passwordCleared ? '目标已变更，旧密码已清除' : '下载器设置已保存'
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败，请重试'
  }
}
</script>

<template>
  <header class="page-head">
    <div class="page-heading">
      <span class="page-icon" v-html="icon('nav-settings', 21)"></span>
      <div>
        <h1 class="page-title">设置</h1>
        <p class="page-sub">管理界面外观、下载连接、网络代理、访问安全和配置备份。</p>
      </div>
    </div>
  </header>

  <div class="stack">
    <section class="card" aria-labelledby="appearance-title">
      <div class="card-head"><h2 class="card-title" id="appearance-title">界面外观</h2></div>
      <div class="card-body">
        <div class="seg" role="group" aria-label="界面风格">
          <button class="seg-btn" :class="{ active: isClassic }" type="button" :aria-pressed="isClassic" @click="isClassic = true">经典</button>
          <button class="seg-btn" :class="{ active: !isClassic }" type="button" :aria-pressed="!isClassic" @click="isClassic = false">漫画</button>
        </div>
        <p class="field-hint">选择保存在当前浏览器，浅色和深色可用顶栏按钮单独切换。</p>
      </div>
    </section>

    <section class="card" aria-labelledby="updates-title">
      <div class="card-head">
        <h2 class="card-title" id="updates-title">软件更新</h2>
        <button class="btn btn-sm" type="button" :disabled="session.updateChecking" @click="session.checkForUpdates(false)">
          <span v-html="icon('refresh', 14)"></span>检查更新
        </button>
      </div>
      <div class="card-body">
        <div class="kv-row"><span>当前版本</span><span>v{{ data.app?.version || '—' }}</span></div>
        <div id="update-result" role="status" style="margin-top:10px">
          <div v-if="session.updateChecking" class="notice">正在检查更新…</div>
          <div v-else-if="session.updateResult?.error" class="notice amber">
            <span v-html="icon('alert')"></span><span>{{ session.updateResult.error }}</span>
          </div>
          <div v-else-if="session.updateResult && !session.updateResult.updateAvailable" class="notice">
            <span v-html="icon('check')"></span>
            <span>{{ session.updateResult.latestVersion === data.app?.version ? '当前已是最新版本' : '当前版本高于最新发布版 v' + session.updateResult.latestVersion }}</span>
          </div>
          <div v-else-if="session.updateResult?.updateAvailable" class="notice">
            <span v-html="icon('info')"></span>
            <div>
              <strong>发现新版本 v{{ session.updateResult.latestVersion }}</strong>
              <div class="btn-row" style="margin-top:8px">
                <a class="btn btn-sm" :href="safeUrl(session.updateResult.releaseUrl)" target="_blank" rel="noopener"
                  @click="session.updateResult?.latestVersion && session.dismissUpdateReminder(session.updateResult.latestVersion)">
                  <span v-html="icon('external', 14)"></span>前往发布页
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <div class="card conn-card">
      <div class="card-head">
        <div>
          <div class="card-title">qBittorrent WebUI</div>
          <div class="card-sub">{{ data.qb.baseUrl || '尚未配置 WebUI 地址' }}</div>
        </div>
        <span class="status-pill" style="height:28px;font-size:10.5px">
          <span class="dot" :class="data.qb.verifiedAt ? 'green' : 'amber'"></span>{{ data.qb.verifiedAt ? '已验证' : '未验证' }}
        </span>
      </div>
      <div class="card-body">
        <form id="conn-form" class="form" autocomplete="off" @submit.prevent="save" @input="message = error = ''">
          <fieldset :disabled="session.busy || testing || checking" style="min-width:0;margin:0;padding:0;border:0">
            <div class="form-grid">
              <div class="field full">
                <label class="field-label" for="qb-base">WebUI 地址 <span class="req">*</span></label>
                <input class="input mono" id="qb-base" v-model.trim="form.baseUrl" type="url" required placeholder="http://127.0.0.1:8080" spellcheck="false">
                <div class="field-hint">应用与 qBittorrent 在同一台机器时用 127.0.0.1；不在同一台时填局域网 IP。</div>
              </div>
              <div class="field">
                <label class="field-label" for="qb-user">下载器用户名</label>
                <input class="input" id="qb-user" v-model.trim="form.username" placeholder="admin" autocomplete="username" maxlength="120">
              </div>
              <div class="field">
                <label class="field-label" for="qb-pass">下载器密码</label>
                <div class="input-group">
                  <input class="input" id="qb-pass" v-model="form.password" :type="showPassword ? 'text' : 'password'"
                    :placeholder="data.qb.hasPassword ? '已保存，留空则不修改' : '没有密码可留空'"
                    :disabled="form.clearPassword" autocomplete="new-password" maxlength="500">
                  <button class="btn" type="button" style="flex:0 0 auto" @click="showPassword = !showPassword">{{ showPassword ? '隐藏' : '显示' }}</button>
                </div>
              </div>
            </div>

            <label class="check" style="margin-top:8px">
              <input type="checkbox" id="qb-skip" v-model="form.skipTlsVerify">
              <span><strong>跳过 TLS 证书验证（不安全）</strong><span class="check-hint">仅在使用自签名证书的 qBittorrent WebUI 时启用</span></span>
            </label>
            <label v-if="data.qb.hasPassword" class="check" style="margin-top:8px">
              <input type="checkbox" id="qb-clear" v-model="form.clearPassword" @change="form.password = ''">
              <span><strong>清除已保存密码</strong><span class="check-hint">勾选并保存后，将使用空密码连接</span></span>
            </label>

            <div class="btn-row" style="margin-top:10px">
              <button class="btn btn-primary" type="submit"><span v-html="icon('check')"></span>保存设置</button>
              <button class="btn" type="button" @click="($event.currentTarget as HTMLButtonElement).form?.reportValidity() && test()">
                <span v-html="icon('plug')"></span>{{ testing ? '测试中…' : '测试连接' }}
              </button>
              <button v-if="data.qb.baseUrl" class="btn" type="button" :disabled="checking || testing || session.busy" @click="checkStatus">
                <span v-html="icon('refresh', 14)"></span>{{ checking ? '检查中…' : '检查状态' }}
              </button>
              <button class="btn btn-ghost" type="button" @click="reset">还原</button>
              <a v-if="data.qb.baseUrl" class="btn btn-ghost" :href="safeUrl(data.qb.baseUrl)" target="_blank" rel="noopener">
                <span v-html="icon('external')"></span>打开 WebUI
              </a>
            </div>
          </fieldset>
          <p v-if="status" class="small" aria-live="polite" style="margin-top:8px">{{ status }}</p>
          <p v-if="message" class="notice" role="status" style="margin-top:10px">{{ message }}</p>
          <p v-if="error" class="notice red" role="alert" style="margin-top:10px">{{ error }}</p>
        </form>

        <div id="conn-test-result" style="margin-top:12px">
          <div v-if="!displayTest" class="conn-result">
            <div class="conn-result-head"><span v-html="icon('info', 14)"></span> 尚未测试连接</div>
          </div>
          <div v-else-if="displayTest.ok" class="conn-result ok">
            <div class="conn-result-head"><span v-html="icon('check', 14)"></span> 连接成功</div>
            <div class="kv">
              <div class="kv-row"><span>qBittorrent</span><span>{{ displayTest.version || '—' }}</span></div>
              <div class="kv-row"><span>WebAPI</span><span>{{ displayTest.webapi || '—' }}</span></div>
              <div v-if="displayTest.defaultSavePath" class="kv-row"><span>默认下载目录</span><span class="mono">{{ displayTest.defaultSavePath }}</span></div>
              <div class="kv-row"><span>测试时间</span><span>{{ displayTest.at ? fmtDate(displayTest.at) : '刚刚' }}</span></div>
            </div>
            <button v-if="canAddDefaultPath" class="btn btn-sm" type="button" style="margin-top:10px" @click="adding = true">
              <span v-html="icon('plus')"></span>添加为媒体库预设
            </button>
          </div>
          <div v-else class="conn-result err">
            <div class="conn-result-head"><span v-html="icon('alert', 14)"></span> 连接失败</div>
            <p>{{ displayTest.error || '未知错误' }}</p>
          </div>
        </div>
      </div>
    </div>

    <ProxySettings :key="proxyRevision" :data="data" />

    <SecuritySettings />

    <div class="card">
      <div class="card-head">
        <div class="card-title">如何开启 WebUI</div>
      </div>
      <div class="card-body" style="padding-top:12px">
        <div class="help-list">
          <div class="help-step"><span class="help-num">1</span><div><strong>打开 qBittorrent 设置</strong><p>工具 → 选项 → Web UI（macOS：qBittorrent → 偏好设置）。</p></div></div>
          <div class="help-step"><span class="help-num">2</span><div><strong>启用 Web 用户界面</strong><p>勾选「Web 用户界面」，记下端口，例如 <code>8080</code>。需要账号密码时一并填写。</p></div></div>
          <div class="help-step"><span class="help-num">3</span><div><strong>填上面的地址</strong><p>本机：<code>http://127.0.0.1:8080</code>；NAS 或另一台电脑：<code>http://192.168.x.x:8080</code>。</p></div></div>
          <div class="help-step"><span class="help-num">4</span><div><strong>保存并测试</strong><p>验证成功后会显示 qBittorrent 版本与默认下载目录。</p></div></div>
        </div>
        <div class="notice amber" style="margin-top:14px">
          <span v-html="icon('alert')"></span>
          <div>如果提示 IP 被封禁，请在 qBittorrent 的 Web UI 设置里关闭「失败登录封禁」或等待解封。多次输错密码会触发临时封禁。</div>
        </div>
      </div>
    </div>

    <DataLogsCard :data="data" @imported="onImported" />
  </div>

  <PathForm v-if="adding" :preset="{ id: '', name: 'qB 默认', root: resolvedDefaultPath, layout: '' }" @close="adding = false" />
</template>
