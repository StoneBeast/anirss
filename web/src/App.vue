<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import ThemeToggle from './ThemeToggle.vue'
import logo from '../../app/www/favicon.png'
import AppHeader from './AppHeader.vue'
import RecoveryCodeModal from './RecoveryCodeModal.vue'
import { icon } from '../../app/www/ui.mjs'
import { useSession } from './session'

const session = useSession()
const username = ref('')
const password = ref('')
const confirmation = ref('')
const remember = ref(true)
const recovering = ref(false)
const recoveryCode = ref('')
const newPassword = ref('')
const newPasswordConfirm = ref('')
const recoverError = ref('')
const recoverNotice = ref('')
const recoveringBusy = ref(false)

onMounted(() => session.sync())
watch(() => session.auth?.username, value => {
  if (value && !username.value) username.value = value
})
watch(() => session.auth?.authenticated, authenticated => {
  if (authenticated) {
    recovering.value = false
    recoverError.value = ''
    recoverNotice.value = ''
  }
})

async function login() {
  recoverNotice.value = ''
  const setup = !session.auth?.initialized
  if (setup && password.value !== confirmation.value) {
    session.error = '两次密码不一致'
    return
  }
  await session.sync(setup ? 'setup' : 'login', {
    username: username.value,
    password: password.value,
    remember: remember.value
  })
  confirmation.value = ''
  password.value = ''
}

function startRecovery() {
  recovering.value = true
  recoverError.value = ''
  recoverNotice.value = ''
  session.error = ''
}

function backToLogin() {
  recovering.value = false
  recoverError.value = ''
  recoveryCode.value = ''
  newPassword.value = ''
  newPasswordConfirm.value = ''
  session.error = ''
}

async function submitRecover() {
  if (recoveringBusy.value) return
  recoverError.value = ''
  if (newPassword.value !== newPasswordConfirm.value) {
    recoverError.value = '两次输入的新密码不一致'
    return
  }
  recoveringBusy.value = true
  try {
    await session.recoverPassword(recoveryCode.value.trim(), newPassword.value)
    recoveryCode.value = ''
    newPassword.value = ''
    newPasswordConfirm.value = ''
    recovering.value = false
    session.error = ''
    recoverNotice.value = '密码已重置，请使用新密码登录'
  } catch (e) {
    recoverError.value = e instanceof Error ? e.message : '重置密码失败'
  } finally {
    recoveringBusy.value = false
  }
}
</script>

<template>
  <div class="backdrop-decor" aria-hidden="true"></div>
  <AppHeader v-if="session.data">
    <p v-if="session.error" class="notice red" role="alert">{{ session.error }}</p>
    <div :class="{ 'next-content': !['/overview', '/subs', '/extras', '/downloads', '/media-library', '/connection'].includes($route.path) }">
      <RouterView :data="session.data" />
    </div>
    <RecoveryCodeModal v-if="session.recoveryModal" />
  </AppHeader>
  <main v-else class="auth-gate">
    <div class="auth-card card">
      <div class="auth-head">
        <div class="auth-brand">
          <img class="brand-mark" :src="logo" width="42" height="42" alt="">
          <div><strong>AniRSS · 追番台</strong>
            <small role="heading" aria-level="1">{{
              session.auth?.corrupt ? '鉴权状态需要恢复'
              : !session.auth?.initialized ? '设置管理员'
              : recovering ? '使用恢复码重置密码'
              : '登录 AniRSS'
            }}</small>
          </div>
        </div>
        <ThemeToggle />
      </div>
      <div class="card-body">
        <template v-if="session.auth?.corrupt">
          <div class="notice red" role="alert"><span v-html="icon('alert')"></span><div>{{ session.auth.error || '管理员鉴权状态损坏，已拒绝降级为匿名访问。' }}</div></div>
          <p class="auth-hint">请停服后在宿主机或容器内执行以下命令重新设定管理员密码，所有追番、补番与媒体库数据都会完整保留：</p>
          <pre class="auth-cmd">node app/server/index.js --reset-auth</pre>
        </template>
        <template v-else-if="session.auth && !session.auth.authenticated">
          <p v-if="session.error" role="alert" class="notice red auth-error">{{ session.error }}</p>
          <p v-if="recoverNotice" role="status" class="notice">{{ recoverNotice }}</p>
          <template v-if="session.auth.initialized && recovering">
            <form id="auth-recover-form" class="form" autocomplete="off" @submit.prevent="submitRecover">
              <p class="auth-hint">使用之前保存的一次性恢复码设置新密码。成功后需要重新登录。</p>
              <p v-if="recoverError" class="notice red auth-error" role="alert">{{ recoverError }}</p>
              <label class="field"><span class="field-label">恢复码</span>
                <input class="input mono" v-model.trim="recoveryCode" type="password" maxlength="64" required autofocus autocomplete="off" spellcheck="false">
              </label>
              <label class="field"><span class="field-label">新密码 <span class="tip">至少 8 位</span></span>
                <input class="input" v-model="newPassword" type="password" minlength="8" maxlength="256" required autocomplete="new-password">
              </label>
              <label class="field"><span class="field-label">确认新密码</span>
                <input class="input" v-model="newPasswordConfirm" type="password" minlength="8" maxlength="256" required autocomplete="new-password">
              </label>
              <button class="btn btn-primary auth-submit" type="submit" :disabled="recoveringBusy">
                <span v-html="icon('shield')"></span>重置密码
              </button>
            </form>
            <button class="btn btn-ghost btn-sm auth-recover-link" type="button" @click="backToLogin">返回登录</button>
            <p class="auth-footnote">没有恢复码时，可在 Docker 容器终端执行 <code>anirss reset-password</code>，或停服后运行 <code>node app/server/index.js --reset-auth</code>。</p>
          </template>
          <template v-else>
            <p v-if="!session.auth.initialized" class="auth-hint">首次使用请先设置管理员账号与密码（至少 8 位）。如为旧版本升级，原有追番与配置会完整保留。</p>
            <form class="form" @submit.prevent="login">
              <label class="field"><span class="field-label">用户名</span><input class="input" v-model.trim="username" autocomplete="username" required></label>
              <label class="field"><span class="field-label">密码</span><input class="input" v-model="password" type="password" :autocomplete="session.auth.initialized ? 'current-password' : 'new-password'" required></label>
              <label class="field" v-if="!session.auth.initialized"><span class="field-label">确认密码</span><input class="input" v-model="confirmation" type="password" autocomplete="new-password" minlength="8" required></label>
              <label class="check"><input type="checkbox" v-model="remember"><span><strong>记住此设备（30 天）</strong><span class="check-hint">重启服务或升级后自动保持登录</span></span></label>
              <button class="btn btn-primary auth-submit" :disabled="session.busy">
                <span v-html="icon('shield')"></span>{{ session.auth.initialized ? '登录' : '创建管理员' }}
              </button>
              <button v-if="session.auth.initialized && session.auth.bypassEligible" class="btn auth-submit" type="button"
                :disabled="session.busy" @click="session.sync('bypass')">
                <span v-html="icon('zap')"></span>使用当前网络免密进入
              </button>
            </form>
            <button v-if="session.auth.initialized" class="btn btn-ghost btn-sm auth-recover-link" type="button" @click="startRecovery">忘记密码？</button>
          </template>
        </template>
        <p v-else-if="session.busy">正在连接…</p>
        <template v-else>
          <p v-if="session.error" role="alert" class="notice red auth-error">{{ session.error }}</p>
          <button class="btn" @click="session.sync()">刷新</button>
        </template>
      </div>
    </div>
  </main>
</template>
