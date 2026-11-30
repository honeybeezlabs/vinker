import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { registerSW } from 'virtual:pwa-register'
import { listenForInstall } from './lib/install'
import App from './App.vue'
import router from './router'
import { installErrorReporting } from './lib/errorReporting'
import './style.css'

registerSW({ immediate: true })
// The install prompt fires once, early: catch it before the app mounts.
listenForInstall()

const app = createApp(App)
// Before anything renders, so the first error of the session is caught too.
installErrorReporting(app)
app.use(createPinia()).use(router).mount('#app')
