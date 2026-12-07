<script setup lang="ts">
defineProps<{ title: string; subtitle: string }>()
</script>

<template>
  <main class="auth-page">
    <section class="auth-card">
      <RouterLink class="auth-brand" to="/">
        <span class="auth-brand-mark">OC</span>
        <span><strong>OpenClash 配置生成器</strong><small>账号与安全中心</small></span>
      </RouterLink>
      <header class="auth-heading"><h1>{{ title }}</h1><p>{{ subtitle }}</p></header>
      <slot />
      <footer class="auth-footer"><RouterLink to="/">返回配置生成器</RouterLink></footer>
    </section>
  </main>
</template>
