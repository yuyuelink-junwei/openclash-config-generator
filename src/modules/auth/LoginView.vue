<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from './auth.store'
import AuthLayout from './AuthLayout.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const email = ref('')
const password = ref('')
const formError = ref('')
const canSubmit = computed(() => auth.isConfigured && email.value.trim().length > 0 && password.value.length > 0)
const registeredNotice = computed(() => route.query.registered === '1')

function safeRedirect(): string {
  const candidate = route.query.redirect
  if (typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//')) return candidate
  return '/'
}

async function submit(): Promise<void> {
  formError.value = ''
  try {
    await auth.login({ email: email.value, password: password.value })
    await router.replace(safeRedirect())
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '登录失败，请检查账号信息。'
  }
}
</script>

<template>
  <AuthLayout title="登录账号" subtitle="登录后可使用账号相关功能；本地配置生成器无需登录即可使用。">
    <div v-if="!auth.isConfigured" class="auth-alert auth-alert-error">Supabase 尚未配置。请先在部署环境中设置 VITE_SUPABASE_URL 和 VITE_SUPABASE_ANON_KEY。</div>
    <p v-if="registeredNotice" class="auth-message auth-message-success">注册信息已提交。请先完成邮箱验证，再使用账号登录。</p>
    <form class="auth-form" @submit.prevent="submit">
      <label class="auth-field"><span>邮箱</span><input v-model.trim="email" type="email" autocomplete="email" required placeholder="name@example.com" /></label>
      <label class="auth-field"><span>密码</span><input v-model="password" type="password" autocomplete="current-password" required placeholder="输入密码" /></label>
      <p v-if="formError || auth.error" class="auth-message auth-message-error">{{ formError || auth.error }}</p>
      <p v-if="auth.notice" class="auth-message auth-message-success">{{ auth.notice }}</p>
      <button class="auth-submit" type="submit" :disabled="!canSubmit || auth.isLoading">{{ auth.isLoading ? '正在登录…' : '登录' }}</button>
    </form>
    <nav class="auth-links"><RouterLink to="/forgot-password">忘记密码？</RouterLink><span>还没有账号？</span><RouterLink to="/register">邀请码注册</RouterLink></nav>
  </AuthLayout>
</template>
