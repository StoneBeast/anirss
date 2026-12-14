<script setup lang="ts">
import { computed } from 'vue'
import type { Snapshot } from './session'
const props = defineProps<{ data: Snapshot }>()
const upcoming = computed(() => props.data.subs.filter(s => s.enabled)
  .sort((a,b) => (a.nextCheckAt ?? 0) - (b.nextCheckAt ?? 0)).slice(0, 5))
</script>

<template>
  <h1>总览</h1>
  <div class="metrics">
    <section>追番总数<b>{{ data.stats.subs }}</b></section>
    <section>已启用<b>{{ data.stats.enabled }}</b></section>
    <section>今日下载<b>{{ data.stats.downloadsToday }}</b></section>
    <section>累计下载<b>{{ data.stats.downloadsTotal }}</b></section>
  </div>
  <section>
    <h2>即将检查</h2>
    <p v-if="!upcoming.length">暂无已启用的追番</p>
    <div class="row" v-for="sub in upcoming" :key="sub.id">
      {{ sub.name }}
      <time>{{ sub.nextCheckAt ? new Date(sub.nextCheckAt).toLocaleString() : '等待检查' }}</time>
    </div>
  </section>
  <section>
    <h2>最近下载</h2>
    <p v-if="!data.downloads.length">暂无下载记录</p>
    <div class="row" v-for="(item,i) in data.downloads.slice(0,5)" :key="i">{{ item.title }}</div>
    <RouterLink to="/downloads">全部记录 →</RouterLink>
  </section>
</template>
