<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Modal from './Modal.vue'
import { useConfirm } from '../composables/useConfirm'

// The one yes/no dialog, mounted once in App.vue and driven by useConfirm().confirm(...) from
// wherever a question needs asking — the replacement for window.confirm.

const { state, answer } = useConfirm()
const open = computed(() => state.value !== null)

/**
 * Focus is set here, after the buttons are drawn, rather than left to `autofocus`. `Modal` calls
 * `showModal()` from a pre-flush watcher, i.e. before this question's buttons are patched in, so the
 * browser focused whichever button carried `autofocus` for the PREVIOUS question -- measured
 * 2026-12-21: "Delete file" took the focus on the recent list's question, where Enter must be the
 * milder "Remove from list". The `autofocus` attributes stay, for the first question ever asked.
 */
const alternativeRef = ref<HTMLButtonElement | null>(null)
const confirmRef = ref<HTMLButtonElement | null>(null)
watch(
  state,
  (s) => {
    if (s) (alternativeRef.value ?? confirmRef.value)?.focus()
  },
  { flush: 'post' },
)
</script>

<template>
  <Modal :open="open" :title="state?.title ?? ''" @close="answer(false)">
    <div class="flex flex-col gap-3 text-sm">
      <p class="whitespace-pre-line text-neutral-700 dark:text-neutral-300">{{ state?.message }}</p>

      <div class="flex justify-end gap-2 pt-2">
        <button
          type="button"
          class="rounded border border-neutral-300 px-3 py-1 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          @click="answer(false)"
        >
          {{ state?.cancelLabel ?? 'Cancel' }}
        </button>
        <!-- The milder way forward, and the focused one, so Enter never takes the red button here. -->
        <button
          v-if="state?.alternativeLabel"
          ref="alternativeRef"
          type="button"
          class="rounded bg-neutral-900 px-3 py-1 text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
          autofocus
          @click="answer('alternative')"
        >
          {{ state.alternativeLabel }}
        </button>
        <button
          type="button"
          class="rounded px-3 py-1 text-white"
          :class="state?.danger
            ? 'bg-red-600 hover:bg-red-500'
            : 'bg-neutral-900 hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white'"
          ref="confirmRef"
          :autofocus="!state?.alternativeLabel"
          @click="answer(true)"
        >
          {{ state?.confirmLabel ?? 'OK' }}
        </button>
      </div>
    </div>
  </Modal>
</template>
