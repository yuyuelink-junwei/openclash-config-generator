<script setup lang="ts">
defineProps<{ open: boolean }>()
defineEmits<{ close: [] }>()
</script>

<template>
  <div v-if="open" class="login-required-backdrop" role="presentation" @click.self="$emit('close')">
    <section class="login-required-dialog" role="dialog" aria-modal="true" aria-labelledby="login-required-title">
      <button class="login-required-close" type="button" aria-label="关闭" @click="$emit('close')">×</button>
      <h2 id="login-required-title">云端配置功能尚未开放</h2>
      <p>第一阶段仅接入账号系统。云端配置保存、加载和同步属于第二阶段，当前不会上传你的本地配置。</p>
      <div class="login-required-actions">
        <button class="auth-submit" type="button" @click="$emit('close')">知道了</button>
      </div>
    </section>
  </div>
</template>
