<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import { useSession } from './session'

const session = useSession()
const sec = computed(() => session.auth?.security)
const sessionLabel = computed(() => session.auth?.sessionType === 'bypass' ? '白名单免密会话' : '密码会话')

// 修改密码表单
const username = ref('')
const curPass = ref('')
const newPass = ref('')
const newPass2 = ref('')
const passMsg = ref('')
const passErr = ref('')

// 免密与反代表单
const bypassEnabled = ref(false)
const bypassList = ref('')
const trustedProxies = ref('')
const settingsPass = ref('')
const secMsg = ref('')
const secErr = ref('')

// 注销全部设备确认框
const logoutAllDialog = ref<HTMLDialogElement>()
const logoutAllErr = ref('')

function syncFromSecurity() {
  const s = sec.value
  if (!s) return
  username.value = s.username || 'admin'
  bypassEnabled.value = Boolean(s.bypass?.enabled)
  bypassList.value = (s.bypass?.allowlist || []).join('\n')
  trustedProxies.value = (s.trustedProxies || []).join('\n')
}

onMounted(() => {
  syncFromSecurity()
  session.loadSecurity()
})

watch(sec, (next, prev) => {
  if (next && (!prev || next !== prev)) syncFromSecurity()
})

async function submitPassword() {
  passMsg.value = ''
  passErr.value = ''
  if (newPass.value !== newPass2.value) {
    passErr.value = '两次输入的新密码不一致'
    return
  }
  try {
    await session.changePassword({
      username: username.value.trim(),
      currentPassword: curPass.value,
      newPassword: newPass.value
    })
    curPass.value = ''
    newPass.value = ''
    newPass2.value = ''
    passMsg.value = '管理员密码已更新，其他设备会话已吊销'
  } catch (e) {
    passErr.value = e instanceof Error ? e.message : '修改密码失败'
  }
}

function appendCurrentIp() {
  const ip = sec.value?.currentClientIp || ''
  if (!ip || ip === 'unix') return
  const lines = bypassList.value.split(/[\r\n,;]+/).map(s => s.trim()).filter(Boolean)
  if (!lines.includes(ip)) {
    lines.push(ip)
    bypassList.value = lines.join('\n')
  }
}

async function submitSecurity() {
  secMsg.value = ''
  secErr.value = ''
  if (!settingsPass.value) {
    secErr.value = '保存安全设置前请输入当前管理员密码'
    return
  }
  try {
    await session.updateSecurity({
      bypassEnabled: bypassEnabled.value,
      bypassAllowlist: bypassList.value,
      trustedProxies: trustedProxies.value,
      currentPassword: settingsPass.value
    })
    settingsPass.value = ''
    secMsg.value = '安全访问设置已保存'
  } catch (e) {
    secErr.value = e instanceof Error ? e.message : '保存安全设置失败'
  }
}

function askLogoutAll() {
  passErr.value = ''
  passMsg.value = ''
  logoutAllErr.value = ''
  const password = curPass.value || settingsPass.value
  if (!password) {
    passErr.value = '请先在上方「当前密码」输入框填写当前管理员密码，再点注销全部设备'
    document.getElementById('sec-cur-pass')?.focus()
    return
  }
  logoutAllDialog.value?.showModal()
}

async function confirmLogoutAll() {
  logoutAllErr.value = ''
  const password = curPass.value || settingsPass.value
  try {
    await session.logoutAll(password)
    logoutAllDialog.value?.close()
  } catch (e) {
    logoutAllErr.value = e instanceof Error ? e.message : '注销失败'
  }
}
</script>

<template>
  <div v-if="!sec" class="card conn-card">
    <div class="card-head"><h2 class="card-title">安全与访问控制</h2></div>
    <div class="card-body">
      <template v-if="session.securityError">
        <p class="notice red" role="alert">{{ session.securityError }}</p>
        <button class="btn" type="button" :disabled="session.busy" @click="session.loadSecurity()">重新加载</button>
      </template>
      <p v-else class="field-hint" role="status">正在读取安全设置…</p>
    </div>
  </div>

  <div v-else class="card conn-card">
    <div class="card-head">
      <div>
        <div class="card-title">安全与访问控制</div>
        <div class="card-sub">管理密码、恢复码、设备会话及访问规则</div>
      </div>
      <span class="status-pill" style="height:28px;font-size:10.5px">
        <span class="dot green"></span>{{ sec.username || 'admin' }} · {{ sessionLabel }}
      </span>
    </div>
    <div class="card-body">
      <div class="kv" style="margin-bottom:16px">
        <div class="kv-row">
          <span>当前识别到的客户端 IP</span>
          <span class="mono">{{ sec.currentClientIp || '—' }}{{ sec.viaTrustedProxy ? '（经可信反代）' : '' }}</span>
        </div>
        <div class="kv-row">
          <span>活跃设备会话数</span>
          <span>{{ Number(sec.activeSessions) || 1 }}</span>
        </div>
        <div v-if="sec.envTrustedProxies?.length" class="kv-row">
          <span>环境变量可信反代</span>
          <span class="mono">{{ sec.envTrustedProxies.join(', ') }}</span>
        </div>
      </div>

      <form id="auth-password-form" class="form" autocomplete="off" @submit.prevent="submitPassword">
        <div class="section-subhead">修改管理员密码</div>
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="sec-user">用户名</label>
            <input class="input" id="sec-user" v-model.trim="username" maxlength="64" autocomplete="username">
          </div>
          <div class="field">
            <label class="field-label" for="sec-cur-pass">当前密码</label>
            <input class="input" id="sec-cur-pass" v-model="curPass" type="password" maxlength="256" required
              autocomplete="current-password" placeholder="验证当前密码">
          </div>
          <div class="field">
            <label class="field-label" for="sec-new-pass">新密码 <span class="tip">至少 8 位</span></label>
            <input class="input" id="sec-new-pass" v-model="newPass" type="password" minlength="8" maxlength="256" required
              autocomplete="new-password" placeholder="输入新密码">
          </div>
          <div class="field">
            <label class="field-label" for="sec-new-pass2">确认新密码</label>
            <input class="input" id="sec-new-pass2" v-model="newPass2" type="password" minlength="8" maxlength="256" required
              autocomplete="new-password" placeholder="再次输入新密码">
          </div>
        </div>
        <p v-if="passMsg" class="notice" role="status">{{ passMsg }}</p>
        <p v-if="passErr" class="notice red" role="alert">{{ passErr }}</p>
        <div class="btn-row" style="margin-top:2px">
          <button class="btn btn-primary" type="submit" :disabled="session.busy">
            <span v-html="icon('check')"></span>修改密码
          </button>
          <button class="btn" type="button" :disabled="session.busy" @click="session.sync('logout')">
            <span v-html="icon('power')"></span>退出当前设备
          </button>
          <button class="btn btn-danger" type="button" :disabled="session.busy" @click="askLogoutAll">
            <span v-html="icon('shield')"></span>注销全部设备
          </button>
        </div>
      </form>

      <hr class="sec-divider">

      <section id="sec-recovery" aria-labelledby="sec-recovery-title">
        <h3 class="section-subhead" id="sec-recovery-title">一次性恢复码</h3>
        <p v-if="sec.recoveryCodeMask" class="auth-hint">当前生效的恢复码 <code class="mono" id="sec-recovery-mask">{{ sec.recoveryCodeMask }}</code></p>
        <p class="auth-hint">{{ sec.hasRecoveryCode ? '忘记密码时可在登录页使用一次。' : '尚未生成恢复码。生成后可在忘记密码时使用。' }}</p>
        <p v-if="sec.hasRecoveryCode && !sec.recoveryCodeMask" class="auth-hint">重新生成后，这里会显示恢复码的首尾四位。</p>
        <button class="btn" type="button" :disabled="session.busy" @click="session.openRecoveryModal()">
          <span v-html="icon('shield')"></span>{{ sec.hasRecoveryCode ? '重新生成恢复码' : '生成恢复码' }}
        </button>
      </section>

      <hr class="sec-divider">

      <form id="auth-security-form" class="form" autocomplete="off" @submit.prevent="submitSecurity">
        <div class="section-subhead">免密白名单与可信反向代理</div>
        <label class="check">
          <input type="checkbox" id="sec-bypass-enabled" v-model="bypassEnabled">
          <span><strong>启用指定 IP / 网段免密登录</strong>
            <span class="check-hint">默认关闭；命中白名单的来源可自动免密进入，但修改密码和安全设置仍需验证当前密码</span>
          </span>
        </label>
        <div class="form-grid" style="margin-top:12px">
          <div class="field full">
            <label class="field-label" for="sec-bypass-list">
              免密白名单 <span class="tip">每行或逗号分隔，支持单 IP 与 CIDR</span>
            </label>
            <textarea class="textarea mono" id="sec-bypass-list" v-model="bypassList" rows="3"
              placeholder="127.0.0.1&#10;192.168.1.0/24&#10;100.64.0.0/10" spellcheck="false"></textarea>
            <div v-if="sec.currentClientIp && sec.currentClientIp !== 'unix'" style="margin-top:6px">
              <button class="btn btn-sm btn-ghost" type="button" @click="appendCurrentIp">
                <span v-html="icon('plus')"></span>填入当前 IP（{{ sec.currentClientIp }}）
              </button>
            </div>
          </div>
          <div class="field full">
            <label class="field-label" for="sec-trusted-proxies">
              可信反向代理 IP / CIDR <span class="tip">仅信任这些来源传入的 X-Forwarded-* 头</span>
            </label>
            <textarea class="textarea mono" id="sec-trusted-proxies" v-model="trustedProxies" rows="2"
              placeholder="127.0.0.1&#10;172.18.0.2" spellcheck="false"></textarea>
          </div>
          <div class="field full">
            <label class="field-label" for="sec-settings-pass">当前密码确认 <span class="tip">保存安全设置前必填</span></label>
            <input class="input" id="sec-settings-pass" v-model="settingsPass" type="password" maxlength="256" required
              autocomplete="current-password" placeholder="输入当前管理员密码以保存">
          </div>
        </div>
        <div class="notice amber" style="margin-top:4px">
          <span v-html="icon('alert')"></span>
          <div>切勿将反向代理服务器 IP 或整个 Docker 网桥（如 <code>172.17.0.0/16</code>）加入免密白名单，否则经反代转发的公网访问可能被误判为白名单放行。</div>
        </div>
        <p v-if="secMsg" class="notice" role="status">{{ secMsg }}</p>
        <p v-if="secErr" class="notice red" role="alert">{{ secErr }}</p>
        <div class="btn-row" style="margin-top:6px">
          <button class="btn btn-primary" type="submit" :disabled="session.busy">
            <span v-html="icon('check')"></span>保存安全设置
          </button>
        </div>
      </form>
    </div>
  </div>

  <dialog ref="logoutAllDialog" class="modal sm" aria-labelledby="logout-all-title"
    @close="logoutAllErr = ''" @cancel="session.busy && $event.preventDefault()">
    <div class="modal-head"><h2 class="modal-title" id="logout-all-title">注销全部设备</h2></div>
    <div class="modal-body">
      将立即吊销包括当前浏览器在内的全部登录会话，所有设备需要重新登录。
      <p v-if="logoutAllErr" class="notice red" role="alert">{{ logoutAllErr }}</p>
    </div>
    <div class="modal-foot">
      <button class="btn" type="button" autofocus :disabled="session.busy" @click="logoutAllDialog?.close()">取消</button>
      <button class="btn btn-danger" type="button" :disabled="session.busy" @click="confirmLogoutAll">确认注销全部</button>
    </div>
  </dialog>
</template>
