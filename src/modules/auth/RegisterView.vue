<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from './auth.store'
import AuthLayout from './AuthLayout.vue'

const auth = useAuthStore()
const router = useRouter()
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const inviteCode = ref('')
const formError = ref('')
const canSubmit = computed(() => auth.isConfigured && email.value.trim().length > 0 && password.value.length >= 12 && password.value === confirmPassword.value && inviteCode.value.trim().length > 0)

async function submit(): Promise<void> {
  formError.value = ''
  if (password.value.length < 12) { formError.value = '密码至少需要 12 个字符。'; return }
  if (password.value !== confirmPassword.value) { formError.value = '两次输入的密码不一致。'; return }
  try {
    const needsVerification = await auth.register({ email: email.value, password: password.value, inviteCode: inviteCode.value })
    if (needsVerification) await router.replace({ path: '/login', query: { registered: '1' } })
    else await router.replace('/')
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '注册失败，请检查邮箱和邀请码。'
  }
}
</script>

<template>
  <AuthLayout title="创建账号" subtitle="当前仅开放邀请码注册，注册后必须完成邮箱验证。">
    <div v-if="!auth.isConfigured" class="auth-alert auth-alert-error">Supabase 尚未配置。请先设置 VITE_SUPABASE_URL 和 VITE_SUPABASE_ANON_KEY。</div>
    <form class="auth-form" @submit.prevent="submit">
      <label class="auth-field"><span>邮箱</span><input v-model.trim="email" type="email" autocomplete="email" required placeholder="name@example.com" /></label>
      <label class="auth-field"><span>邀请码</span><input v-model.trim="inviteCode" type="text" autocomplete="off" required placeholder="输入有效的邀请码" /></label>
      <label class="auth-field"><span>密码（至少 12 个字符）</span><input v-model="password" type="password" autocomplete="new-password" minlength="12" required placeholder="设置登录密码" /></label>
      <label class="auth-field"><span>确认密码</span><input v-model="confirmPassword" type="password" autocomplete="new-password" minlength="12" required placeholder="再次输入密码" /></label>
      <p v-if="formError || auth.error" class="auth-message auth-message-error">{{ formError || auth.error }}</p>
      <button class="auth-submit" type="submit" :disabled="!canSubmit || auth.isLoading">{{ auth.isLoading ? '正在提交…' : '注册并发送验证邮件' }}</button>
    </form>
    <nav class="auth-links"><span>已有账号？</span><RouterLink to="/login">返回登录</RouterLink></nav>
  </AuthLayout>
</template>
