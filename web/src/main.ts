import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import Subscriptions from './Subscriptions.vue'
import Overview from './Overview.vue'
import Downloads from './Downloads.vue'
import Connection from './Connection.vue'
import ProxySettings from './ProxySettings.vue'
import SecuritySettings from './SecuritySettings.vue'
import Library from './Library.vue'
import './style.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/overview', component: Overview },
    { path: '/subs', component: Subscriptions },
    { path: '/downloads', component: Downloads },
    { path: '/connection', component: Connection },
    { path: '/proxy', component: ProxySettings },
    { path: '/security', component: SecuritySettings },
    { path: '/library', component: Library },
    { path: '/:pathMatch(.*)*', redirect: '/overview' }
  ]
})
createApp(App).use(createPinia()).use(router).mount('#app')
