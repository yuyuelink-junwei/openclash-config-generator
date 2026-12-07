import { createRouter, createWebHistory } from 'vue-router'
import App from '../App.vue'
import LoginView from '../modules/auth/LoginView.vue'
import RegisterView from '../modules/auth/RegisterView.vue'
import ForgotPasswordView from '../modules/auth/ForgotPasswordView.vue'
import ResetPasswordView from '../modules/auth/ResetPasswordView.vue'
import AccountSettings from '../modules/auth/AccountSettings.vue'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: App },
    { path: '/login', name: 'login', component: LoginView },
    { path: '/register', name: 'register', component: RegisterView },
    { path: '/forgot-password', name: 'forgot-password', component: ForgotPasswordView },
    { path: '/reset-password', name: 'reset-password', component: ResetPasswordView },
    { path: '/account/settings', name: 'account-settings', component: AccountSettings, meta: { requiresAuth: true } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})
