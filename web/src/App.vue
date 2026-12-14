<script setup lang="ts">
import { ref, onMounted } from 'vue'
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
  <AppHeader />
  <main>
    <p v-if="session.error" role="alert">{{ session.error }}</p>
    <template v-if="session.data">
      <RouterView :data="session.data" />
      <button :disabled="session.busy" @click="session.sync()">刷新数据</button>
    </template>
    <form v-else-if="session.auth && !session.auth.authenticated && !session.auth.corrupt" @submit.prevent="login">
      <h1>{{ session.auth.initialized ? '登录 AniRSS' : '设置管理员' }}</h1>
      <label>用户名<input v-model.trim="username" autocomplete="username" required></label>
      <label>密码<input v-model="password" type="password" :autocomplete="session.auth.initialized ? 'current-password' : 'new-password'" required></label>
      <label v-if="!session.auth.initialized">确认密码<input v-model="confirmation" type="password" autocomplete="new-password" minlength="8" required></label>
      <button :disabled="session.busy">{{ session.auth.initialized ? '登录' : '创建管理员' }}</button>
    </form>
    <section v-else>
      <p v-if="session.busy">正在连接…</p>
      <p v-else-if="session.auth?.corrupt">认证配置异常，请检查本地服务。</p>
      <button :disabled="session.busy" @click="session.sync()">刷新</button>
    </section>
  </main>
</template>
