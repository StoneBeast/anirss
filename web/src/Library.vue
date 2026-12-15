<script setup lang="ts">
import { computed } from 'vue'
import type { Snapshot } from './session'

const props = defineProps<{ data: Snapshot }>()
const counts = computed(() => {
  const result = new Map<string, number>()
  for (const { baseId } of props.data.subs) {
    if (baseId) result.set(baseId, (result.get(baseId) ?? 0) + 1)
  }
  return result
})
</script>

<template>
  <h1>内置站点</h1>
  <p>在<RouterLink to="/subs">追番</RouterLink>页面搜索番剧或编辑订阅时选择站点。使用完整 RSS 地址的追番不计入下方数量。</p>
  <section v-if="data.bases.length">
    <article class="row" v-for="site in data.bases" :key="site.id">
      <div>
        <h2>{{ site.name }}</h2>
        <div>{{ site.url }}</div>
        <p v-if="site.note">{{ site.note }}</p>
      </div>
      <span>{{ counts.get(site.id) ?? 0 }} 个追番</span>
    </article>
  </section>
  <p v-else>暂无可用站点</p>
</template>

<style scoped>
article:first-child { border-top:0 }
article div { min-width:0 }
h2, article p { margin:0 }
</style>
