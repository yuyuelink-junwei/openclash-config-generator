<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from './auth.store'
import AuthLayout from './AuthLayout.vue'

const auth = useAuthStore()
const router = useRouter()
const password = ref('')
const confirmPassword = ref('')
const formError = ref('')
const recoveryReady = computed(() => auth.isAuthenticated)
const canSubmit = computed(() => recoveryReady.value && password.value.length >= 12 && password.value === confirmPassword.value)

onMounted(async () => { await auth.initialize() })

async function submit(): Promise<void> {
  formError.value = ''
  if (password.value.length < 12) { formError.value = '新密码至少需要 12 个字符。'; return }
  if (password.value !== confirmPassword.value) { formError.value = '两次输入的密码不一致。'; return }
  try {
    await auth.resetPassword(password.value)
    await router.replace({ path: '/account/settings', query: { passwordUpdated: '1' } })
  } catch (error) { formError.value = error instanceof Error ? error.message : '密码更新失败。' }
}
</script>

<template>
  <AuthLayout title="设置新密码" subtitle="请设置一个未在其他网站使用过的强密码。">
    <div v-if="!auth.isConfigured" class="auth-alert auth-alert-error">Supabase 尚未配置，无法验证重置链接。</div>
    <div v-else-if="!recoveryReady" class="auth-alert auth-alert-error">当前没有有效的密码重置会话。请从邮件中的最新链接重新进入此页面。<div class="auth-inline-link"><RouterLink to="/forgot-password">重新申请重置链接</RouterLink></div></div>
    <form v-else class="auth-form" @submit.prevent="submit">
      <label class="auth-field"><span>新密码（至少 12 个字符）</span><input v-model="password" type="password" autocomplete="new-password" minlength="12" required /></label>
      <label class="auth-field"><span>确认新密码</span><input v-model="confirmPassword" type="password" autocomplete="new-password" minlength="12" required /></label>
      <p v-if="formError || auth.error" class="auth-message auth-message-error">{{ formError || auth.error }}</p>
      <button class="auth-submit" type="submit" :disabled="!canSubmit || auth.isLoading">{{ auth.isLoading ? '正在更新…' : '更新密码' }}</button>
    </form>
  </AuthLayout>
</template>
