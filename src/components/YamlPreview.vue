<script setup lang="ts">
import { computed } from 'vue'
import { useConfigStore } from '../stores/config.store'
const store = useConfigStore()
const hasErrors = computed(
  () => !store.validation.valid || store.generatedError !== '',
)
const lineCount = computed(() => {
  return store.generatedYaml
    ? store.generatedYaml.split('\n').length
    : 0
})
async function copyYaml(): Promise<void> {
  if (hasErrors.value) {
    return
  }
  await navigator.clipboard.writeText(
    store.generatedYaml
  )
}
function downloadYaml(): void {
  const content = store.exportYaml()
  const blob = new Blob(
    [content],
    {
      type: 'text/yaml;charset=utf-8'
    }
  )
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'config.yaml'
  link.click()
  URL.revokeObjectURL(url)
}
</script>
<template>
  <section class="preview-panel">
    <div class="preview-header">
      <div>
        <h3>YAML 实时预览</h3>
        <small>
          {{ lineCount }} 行
        </small>
      </div>
      <div class="button-row">
        <button
          class="secondary-button"
          :disabled="hasErrors"
          @click="copyYaml"
        >
复制
        </button>
        <button
          class="primary-button"
          :disabled="hasErrors"
          @click="downloadYaml"
        >
下载 YAML
        </button>
      </div>
    </div>
    <div
      v-if="store.generatedError || store.validation.errors.length"
      class="validation-error"
    >
      <strong>生成错误</strong>
      <p v-if="store.generatedError">
        {{ store.generatedError }}
      </p>
      <p
        v-for="error in store.validation.errors"
        :key="`${error.code}:${error.message}`"
      >
        {{ error.message }}
      </p>
    </div>
    <pre class="yaml-code"><code>{{ store.generatedYaml }}</code></pre>
    <div class="preview-footer">
      <span>
        <span
          class="status-dot"
          :class="hasErrors ? 'red' : 'green'"
        />
        {{ hasErrors ? '存在校验错误' : '基础校验通过' }}
      </span>
      <span>
        Mihomo YAML
      </span>
    </div>
  </section>
</template>
