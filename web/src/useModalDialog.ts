import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'

// Close before Vue removes the element so the browser can restore focus.
export function useModalDialog() {
  const dialog = useTemplateRef<HTMLDialogElement>('dialog')
  onMounted(() => dialog.value?.showModal())
  onBeforeUnmount(() => dialog.value?.close())
  return dialog
}
