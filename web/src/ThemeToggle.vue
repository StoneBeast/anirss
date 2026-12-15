<script setup lang="ts">
import { dark } from './appearance'
import { icon } from '../../app/www/ui.mjs'
</script>

<template>
  <button class="icon-btn theme-toggle" type="button" :aria-label="dark ? '切换到浅色主题' : '切换到深色主题'"
    @click="dark = !dark" v-html="icon(dark ? 'sun' : 'moon', 17)"></button>
</template>
