<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useSession } from './session'

const session = useSession()
const username = ref('')
const password = ref('')
onMounted(() => session.sync())
async function login() {
  await session.sync('login', { username: username.value, password: password.value, remember: false })
  password.value = ''
}
</script>

<template>
  <header>
    <strong>AniRSS <small>NEXT</small></strong>
    <nav v-if="session.data">
      <RouterLink to="/overview">总览</RouterLink>
      <RouterLink to="/downloads">下载记录</RouterLink>
    </nav>
    <button v-if="session.auth?.authenticated" :disabled="session.busy" @click="session.sync('logout')">退出登录</button>
  </header>
  <main>
    <p v-if="session.error" role="alert">{{ session.error }}</p>
    <template v-if="session.data">
      <RouterView :data="session.data" />
      <button :disabled="session.busy" @click="session.sync()">刷新数据</button>
    </template>
    <form v-else-if="session.auth?.initialized && !session.auth.authenticated && !session.auth.corrupt" @submit.prevent="login">
      <h1>登录 AniRSS</h1>
      <label>用户名<input v-model.trim="username" autocomplete="username" required></label>
      <label>密码<input v-model="password" type="password" autocomplete="current-password" required></label>
      <button :disabled="session.busy">登录</button>
    </form>
    <section v-else>
      <p v-if="session.busy">正在连接…</p>
      <p v-else-if="session.auth && !session.auth.initialized">请先在<a href="http://127.0.0.1:8778/" target="_blank" rel="noopener">本地管理页</a>设置管理员账号，再刷新。</p>
      <p v-else-if="session.auth?.corrupt">认证配置异常，请检查本地服务。</p>
      <button :disabled="session.busy" @click="session.sync()">刷新</button>
    </section>
  </main>
</template>
