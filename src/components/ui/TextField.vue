<script setup lang="ts">
import { useId } from 'vue'
defineProps<{
  label: string
  type?: string
  placeholder?: string
  hint?: string
  error?: string | null
  ltr?: boolean
  autocomplete?: string
  inputmode?: 'text' | 'tel' | 'email' | 'numeric' | 'decimal'
  required?: boolean
  name?: string
}>()
const model = defineModel<string>({ default: '' })
const id = useId()
</script>

<template>
  <div class="field">
    <label :for="id" class="field-label">{{ label }}</label>
    <input
      :id="id" v-model="model" :type="type ?? 'text'" :placeholder="placeholder"
      class="input" :class="{ 'input-ltr': ltr }" :aria-invalid="!!error"
      :autocomplete="autocomplete" :inputmode="inputmode" :required="required" :name="name"
    />
    <p v-if="error" class="field-error">{{ error }}</p>
    <p v-else-if="hint" class="field-hint">{{ hint }}</p>
  </div>
</template>
