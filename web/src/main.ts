import { installBackdropDismissal } from './backdrop'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import Subscriptions from './Subscriptions.vue'
import Extras from './Extras.vue'
import Overview from './Overview.vue'
import Downloads from './Downloads.vue'
import MediaLibrary from './MediaLibrary.vue'
import Connection from './Connection.vue'
import Library from './Library.vue'
import './style.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/overview', component: Overview },
    { path: '/subs', component: Subscriptions },
    { path: '/extras', component: Extras },
    { path: '/downloads', component: Downloads },
    { path: '/media-library', component: MediaLibrary },
    { path: '/connection', component: Connection },
    { path: '/proxy', redirect: '/connection' },
    { path: '/security', redirect: '/connection' },
    { path: '/library', component: Library },
    { path: '/:pathMatch(.*)*', redirect: '/overview' }
  ]
})
installBackdropDismissal()
createApp(App).use(createPinia()).use(router).mount('#app')
