import { onBeforeUnmount, onMounted, ref } from 'vue'

// Close before Vue removes the element so the browser can restore focus.
export function useModalDialog() {
  const dialog = ref<HTMLDialogElement>()
  onMounted(() => dialog.value?.showModal())
  onBeforeUnmount(() => dialog.value?.close())
  return dialog
}
