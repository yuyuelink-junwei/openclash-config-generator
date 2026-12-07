<script setup lang="ts">
import { useConfigStore } from '../stores/config.store'
import type { ModuleName } from '../core/schema'
defineProps<{ activeModule: string }>()
const emit = defineEmits<{ select: [value: string] }>()
const store = useConfigStore()
const modules: { id: ModuleName; name: string; description: string }[] = [
  { id: 'proxies', name: '手动添加节点', description: '节点协议与分享链接' },
  { id: 'subscriptions', name: '节点订阅', description: '订阅导入与过滤' },
  { id: 'chain', name: '链式代理', description: 'dialer-proxy' },
  { id: 'dns', name: 'DNS 配置', description: 'Fake-IP / Redir-Host' },
  { id: 'webrtc', name: 'WebRTC', description: 'STUN / TURN 规则' },
  { id: 'listeners', name: '本地监听', description: 'SOCKS / Mixed' },
  { id: 'rules', name: '分流规则', description: '规则与规则集' },
  { id: 'groups', name: '代理组', description: '策略组编辑' }
]
</script>
<template>
  <aside class="sidebar">
    <div class="brand"><div class="brand-icon">OC</div><div><strong>OpenClash</strong><small>mihomo Generator</small></div></div>
    <div class="sidebar-title">配置模块</div>
    <button v-for="item in modules" :key="item.id" class="nav-item" :class="{ active: activeModule === item.id }" @click="emit('select', item.id)">
      <div class="nav-main"><span>{{ item.name }}</span><span v-if="store.state?.modules[item.id].enabled" class="enabled-dot" /></div>
      <small>{{ item.description }}</small>
    </button>
    <div class="sidebar-footer"><span>目标内核</span><strong>Clash Meta / mihomo</strong></div>
  </aside>
</template>
