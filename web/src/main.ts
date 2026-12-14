import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import Overview from './Overview.vue'
import Downloads from './Downloads.vue'
import './style.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/overview', component: Overview },
    { path: '/downloads', component: Downloads },
    { path: '/:pathMatch(.*)*', redirect: '/overview' }
  ]
})
createApp(App).use(createPinia()).use(router).mount('#app')
