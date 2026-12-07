import type { Pinia } from 'pinia'
import type { Router } from 'vue-router'
import { useAuthStore } from '../modules/auth/auth.store'

export function installAuthGuard(router: Router, pinia: Pinia): void {
  router.beforeEach(async (to) => {
    const auth = useAuthStore(pinia)
    await auth.initialize()

    if (to.meta.requiresAuth && !auth.isAuthenticated) {
      return { path: '/login', query: { redirect: to.fullPath } }
    }

    if ((to.path === '/login' || to.path === '/register') && auth.isAuthenticated) {
      return '/'
    }

    return true
  })
}
