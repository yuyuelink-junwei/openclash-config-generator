<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../modules/auth/auth.store'
import LoginRequiredDialog from './LoginRequiredDialog.vue'

const auth = useAuthStore()
const router = useRouter()
const cloudDialogOpen = ref(false)
const menuOpen = ref(false)
const logoutError = ref('')

async function logout(): Promise<void> {
  logoutError.value = ''
  try {
    await auth.logout()
    menuOpen.value = false
    await router.replace('/')
  } catch (error) {
    logoutError.value = error instanceof Error ? error.message : '退出登录失败。'
  }
}
</script>

<template>
  <div class="user-menu">
    <template v-if="auth.isAuthenticated">
      <button class="user-menu-trigger" type="button" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
        <span class="user-menu-avatar">{{ (auth.email[0] || 'U').toUpperCase() }}</span>
        <span class="user-menu-email">{{ auth.email }}</span>
        <span aria-hidden="true">▾</span>
      </button>
      <div v-if="menuOpen" class="user-menu-panel">
        <p class="user-menu-panel-email">{{ auth.email }}</p>
        <RouterLink to="/account/settings" @click="menuOpen = false">账号设置</RouterLink>
        <button type="button" @click="cloudDialogOpen = true; menuOpen = false">云端配置（下一阶段）</button>
        <button type="button" :disabled="auth.isLoading" @click="logout">退出登录</button>
        <p v-if="logoutError" class="auth-message auth-message-error">{{ logoutError }}</p>
      </div>
    </template>
    <template v-else>
      <RouterLink class="user-menu-login" to="/login">登录</RouterLink>
      <RouterLink class="user-menu-register" to="/register">注册</RouterLink>
    </template>
    <LoginRequiredDialog :open="cloudDialogOpen" @close="cloudDialogOpen = false" />
  </div>
</template>
