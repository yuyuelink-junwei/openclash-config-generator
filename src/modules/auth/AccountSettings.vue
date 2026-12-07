<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from './auth.store'
import AuthLayout from './AuthLayout.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const currentPassword = ref('')
const password = ref('')
const confirmPassword = ref('')
const formError = ref('')
const successMessage = ref(route.query.passwordUpdated === '1' ? '密码已更新。' : '')

async function updatePassword(): Promise<void> {
  formError.value = ''; successMessage.value = ''
  if (!currentPassword.value) { formError.value = '请输入当前密码以重新验证身份。'; return }
  if (password.value.length < 12) { formError.value = '新密码至少需要 12 个字符。'; return }
  if (password.value !== confirmPassword.value) { formError.value = '两次输入的密码不一致。'; return }
  try {
    await auth.changePassword(currentPassword.value, password.value)
    currentPassword.value = ''; password.value = ''; confirmPassword.value = ''; successMessage.value = '密码已更新。'
  } catch (error) { formError.value = error instanceof Error ? error.message : '密码更新失败。' }
}

async function logout(): Promise<void> {
  try { await auth.logout(); await router.replace('/') }
  catch (error) { formError.value = error instanceof Error ? error.message : '退出登录失败。' }
}
</script>

<template>
  <AuthLayout title="账号设置" subtitle="管理当前账号的登录信息。">
    <section class="auth-account-summary">
      <span class="auth-account-label">当前登录邮箱</span><strong>{{ auth.email || '未获取邮箱' }}</strong>
      <span class="auth-account-label">账号角色</span><strong>{{ auth.profile?.role === 'admin' ? '管理员' : '普通用户' }}</strong>
    </section>
    <form class="auth-form" @submit.prevent="updatePassword">
      <h2 class="auth-section-title">修改密码</h2>
      <label class="auth-field"><span>当前密码（用于重新验证身份）</span><input v-model="currentPassword" type="password" autocomplete="current-password" required /></label>
      <label class="auth-field"><span>新密码（至少 12 个字符）</span><input v-model="password" type="password" autocomplete="new-password" minlength="12" required /></label>
      <label class="auth-field"><span>确认新密码</span><input v-model="confirmPassword" type="password" autocomplete="new-password" minlength="12" required /></label>
      <p v-if="formError || auth.error" class="auth-message auth-message-error">{{ formError || auth.error }}</p>
      <p v-if="successMessage || auth.notice" class="auth-message auth-message-success">{{ successMessage || auth.notice }}</p>
      <button class="auth-submit" type="submit" :disabled="!currentPassword || !password || !confirmPassword || auth.isLoading">{{ auth.isLoading ? '正在更新…' : '保存新密码' }}</button>
    </form>
    <section class="auth-danger-zone">
      <h2 class="auth-section-title">退出账号</h2><p>退出只会结束当前账号会话，不会删除或清空浏览器中的本地配置。</p>
      <button class="auth-danger-button" type="button" :disabled="auth.isLoading" @click="logout">退出登录</button>
    </section>
    <nav class="auth-links"><RouterLink to="/">返回配置生成器</RouterLink></nav>
  </AuthLayout>
</template>
