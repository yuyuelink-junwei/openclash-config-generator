import { createApp, h } from 'vue'
import { createPinia } from 'pinia'
import { RouterView } from 'vue-router'
import { router } from './router'
import { installAuthGuard } from './router/auth-guard'
import './style.css'

const app = createApp({
  name: 'OpenClashConfigGeneratorRoot',
  render: () => h(RouterView),
})
const pinia = createPinia()

app.use(pinia)
installAuthGuard(router, pinia)
app.use(router)
app.mount('#app')
