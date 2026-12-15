<script setup lang="ts">
import { ref, onMounted } from 'vue'
import ThemeToggle from './ThemeToggle.vue'
import logo from '../../app/www/favicon.png'
import AppHeader from './AppHeader.vue'
import { useSession } from './session'

const session = useSession()
const username = ref('')
const password = ref('')
const confirmation = ref('')
onMounted(() => session.sync())
async function login() {
  const setup = !session.auth?.initialized
  if (setup && password.value !== confirmation.value) {
    session.error = '两次密码不一致'
    return
  }
  await session.sync(setup ? 'setup' : 'login', { username: username.value, password: password.value, remember: false })
  confirmation.value = ''
  password.value = ''
}
</script>

<template>
  <div class="backdrop-decor" aria-hidden="true"></div>
  <AppHeader v-if="session.data">
    <p v-if="session.error" class="notice red" role="alert">{{ session.error }}</p>
    <div :class="{ 'next-content': !['/overview', '/subs'].includes($route.path) }"><RouterView :data="session.data" /></div>
  </AppHeader>
  <main v-else class="auth-gate">
    <div class="auth-card card">
      <div class="auth-head">
        <div class="auth-brand">
          <img class="brand-mark" :src="logo" width="42" height="42" alt="">
          <div><strong>AniRSS · 追番台</strong>
            <small role="heading" aria-level="1">{{ session.auth?.initialized ? '登录 AniRSS' : '设置管理员' }}</small>
          </div>
        </div>
        <ThemeToggle />
      </div>
      <div class="card-body">
        <p v-if="session.error" role="alert" class="notice red auth-error">{{ session.error }}</p>
        <form class="form" v-if="session.auth && !session.auth.authenticated && !session.auth.corrupt" @submit.prevent="login">
          <label class="field"><span class="field-label">用户名</span><input class="input" v-model.trim="username" autocomplete="username" required></label>
          <label class="field"><span class="field-label">密码</span><input class="input" v-model="password" type="password" :autocomplete="session.auth.initialized ? 'current-password' : 'new-password'" required></label>
          <label class="field" v-if="!session.auth.initialized"><span class="field-label">确认密码</span><input class="input" v-model="confirmation" type="password" autocomplete="new-password" minlength="8" required></label>
          <button class="btn btn-primary auth-submit" :disabled="session.busy">{{ session.auth.initialized ? '登录' : '创建管理员' }}</button>
        </form>
        <p v-else-if="session.busy">正在连接…</p>
        <p v-else-if="session.auth?.corrupt">认证配置异常，请检查本地服务。</p>
        <button v-else class="btn" @click="session.sync()">刷新</button>
      </div>
    </div>
  </main>
</template>
