<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import { ApiError, useSession } from './session'

const session = useSession()
const dialog = ref<HTMLDialogElement>()
const currentPassword = ref('')
const recoveryCode = ref(session.recoveryModal?.recoveryCode || '')
const skipPassword = ref(Boolean(session.recoveryModal?.skipPassword))
const error = ref(session.recoveryModal?.error || '')
const copied = ref('')
const submitting = ref(false)

const hasRecoveryCode = computed(() => Boolean(session.auth?.security?.hasRecoveryCode))
const prompted = computed(() => Boolean(session.recoveryModal?.prompted))
const title = computed(() =>
  recoveryCode.value ? '保存一次性恢复码' : hasRecoveryCode.value ? '重新生成恢复码' : '生成恢复码'
)

onMounted(() => dialog.value?.showModal())

function close() {
  if (submitting.value) return
  session.closeRecoveryModal()
}

async function generate() {
  if (submitting.value) return
  submitting.value = true
  error.value = ''
  try {
    const res = await session.generateRecoveryCode(skipPassword.value ? undefined : currentPassword.value)
    recoveryCode.value = res.recoveryCode
    currentPassword.value = ''
  } catch (e) {
    if (skipPassword.value && e instanceof ApiError && e.code === 'EMPTY_CURRENT_PASSWORD') {
      skipPassword.value = false
    }
    error.value = e instanceof Error ? e.message : '生成恢复码失败'
  } finally {
    submitting.value = false
  }
}

async function copyCode() {
  if (!recoveryCode.value) return
  try {
    await navigator.clipboard.writeText(recoveryCode.value)
    copied.value = '已复制到剪贴板'
  } catch {
    copied.value = '复制失败，请手动选择复制'
  }
}
</script>

<template>
  <dialog ref="dialog" class="modal sm" aria-labelledby="recovery-modal-title"
    @cancel.prevent="close">
    <div class="modal-head">
      <h2 class="modal-title" id="recovery-modal-title">{{ title }}</h2>
      <button class="icon-btn modal-close" type="button" aria-label="关闭" :disabled="submitting"
        @click="close" v-html="icon('x')"></button>
    </div>
    <template v-if="recoveryCode">
      <div class="modal-body form">
        <p class="auth-hint">恢复码仅在此处显示。请保存到密码管理器或其他安全位置。</p>
        <div class="field">
          <label class="field-label" for="sec-recovery-code">一次性恢复码</label>
          <input class="input mono" id="sec-recovery-code" :value="recoveryCode" readonly autocomplete="off" spellcheck="false">
        </div>
        <p v-if="copied" class="small" role="status">{{ copied }}</p>
      </div>
      <div class="modal-foot">
        <button class="btn" type="button" @click="copyCode">复制恢复码</button>
        <button class="btn btn-primary" type="button" autofocus @click="close">已保存</button>
      </div>
    </template>
    <form v-else id="auth-recovery-code-form" autocomplete="off" @submit.prevent="generate">
      <div class="modal-body form">
        <p v-if="prompted" class="auth-hint">密码已设置。建议生成并保存一次性恢复码，以便忘记密码时重置。</p>
        <p v-if="hasRecoveryCode" class="auth-hint">生成新的恢复码后，旧码立即失效。</p>
        <p v-if="error" class="notice red" role="alert">{{ error }}</p>
        <div v-if="!skipPassword" class="field">
          <label class="field-label" for="sec-recovery-pass">当前密码</label>
          <input class="input" id="sec-recovery-pass" v-model="currentPassword" type="password"
            maxlength="256" required autofocus autocomplete="current-password">
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn" type="button" :disabled="submitting" @click="close">{{ prompted ? '稍后设置' : '取消' }}</button>
        <button class="btn btn-primary" type="submit" :disabled="submitting" :autofocus="skipPassword">{{ title }}</button>
      </div>
    </form>
  </dialog>
</template>
