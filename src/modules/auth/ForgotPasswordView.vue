<script setup lang="ts">
import { ref } from 'vue'
import { useAuthStore } from './auth.store'
import AuthLayout from './AuthLayout.vue'

const auth = useAuthStore()
const email = ref('')
const submitted = ref(false)
const formError = ref('')

async function submit(): Promise<void> {
  formError.value = ''
  submitted.value = false
  try { await auth.sendPasswordReset(email.value); submitted.value = true }
  catch (error) { formError.value = error instanceof Error ? error.message : '暂时无法发送重置邮件。' }
}
</script>

<template>
  <AuthLayout title="找回密码" subtitle="输入注册邮箱，系统会发送密码重置链接。">
    <div v-if="!auth.isConfigured" class="auth-alert auth-alert-error">Supabase 尚未配置，暂时无法发送邮件。</div>
    <form class="auth-form" @submit.prevent="submit">
      <label class="auth-field"><span>注册邮箱</span><input v-model.trim="email" type="email" autocomplete="email" required placeholder="name@example.com" /></label>
      <p v-if="submitted" class="auth-message auth-message-success">如果该邮箱已注册，系统将发送密码重置邮件。请检查收件箱和垃圾邮件文件夹。</p>
      <p v-if="formError || auth.error" class="auth-message auth-message-error">{{ formError || auth.error }}</p>
      <button class="auth-submit" type="submit" :disabled="!auth.isConfigured || !email.trim() || auth.isLoading">{{ auth.isLoading ? '正在发送…' : '发送重置邮件' }}</button>
    </form>
    <nav class="auth-links"><RouterLink to="/login">返回登录</RouterLink></nav>
  </AuthLayout>
</template>
