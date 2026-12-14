<script setup lang="ts">
import type { Snapshot } from './session'
defineProps<{ data: Snapshot }>()
</script>
<template>
  <h1>下载记录</h1>
  <section>
    <p v-if="!data.downloads.length">暂无下载记录</p>
    <div class="row" v-for="(item,i) in data.downloads" :key="i">
      <span>{{ item.title }} · {{ item.status }}</span>
      <time>{{ new Date(item.createdAt).toLocaleString() }}</time>
    </div>
  </section>
</template>
