<template>
  <div class="space-y-1.5" :class="$attrs.class">
    <label
      v-if="label"
      :id="labelId"
      :for="selectId"
      class="field-label"
    >
      {{ label }}
      <span v-if="required" class="ml-0.5 text-danger-500" aria-hidden="true">*</span>
    </label>

    <div ref="rootRef" class="relative">
      <select
        :id="`${selectId}-native`"
        ref="nativeSelectRef"
        :value="modelValue"
        :disabled="disabled"
        :required="required"
        hidden
        aria-hidden="true"
        tabindex="-1"
      >
        <slot />
      </select>

      <button
        :id="selectId"
        ref="triggerRef"
        v-bind="triggerAttrs"
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        :aria-expanded="isOpen"
        :aria-controls="isOpen ? listboxId : undefined"
        :aria-activedescendant="isOpen && activeIndex >= 0 ? optionId(activeIndex) : undefined"
        :aria-labelledby="label ? labelId : undefined"
        :aria-required="required ? 'true' : undefined"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error || help ? descriptionId : undefined"
        :disabled="disabled"
        :class="triggerClasses"
        @click="toggle"
        @keydown="handleKeydown"
        @blur="$emit('blur', $event)"
        @focus="$emit('focus', $event)"
      >
        <span class="truncate" :class="hasSelection ? 'text-ink' : 'text-ink-subtle'">
          {{ displayLabel }}
        </span>
        <ChevronDownIcon
          class="h-4 w-4 flex-shrink-0 text-ink-subtle transition-transform duration-200"
          :class="{ 'rotate-180': isOpen }"
          aria-hidden="true"
        />
      </button>
    </div>

    <p v-if="error" :id="descriptionId" class="field-error" role="alert">
      {{ error }}
    </p>

    <p v-else-if="help" :id="descriptionId" class="field-hint">
      {{ help }}
    </p>

    <Teleport to="body">
      <Transition name="select-panel">
        <div
          v-if="isOpen"
          :id="listboxId"
          ref="panelRef"
          role="listbox"
          tabindex="-1"
          data-base-select-panel
          :aria-labelledby="label ? labelId : undefined"
          class="fixed z-[10050] overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-pop outline-none"
          :style="panelStyle"
          @mousedown="handlePanelMouseDown"
        >
          <button
            v-for="(option, index) in options"
            :id="optionId(index)"
            :key="`${option.value}-${index}`"
            type="button"
            role="option"
            tabindex="-1"
            :aria-selected="option.value === selectedValue"
            :aria-disabled="option.disabled ? 'true' : undefined"
            :data-option-index="index"
            :class="optionClasses(index)"
            :disabled="option.disabled"
            @mouseenter="setActive(index)"
            @click="selectOption(index)"
          >
            <span class="truncate">{{ option.label }}</span>
            <CheckIcon
              v-if="option.value === selectedValue"
              class="h-4 w-4 flex-shrink-0"
              aria-hidden="true"
            />
          </button>

          <p v-if="options.length === 0" class="px-3 py-2.5 text-sm text-ink-muted">
            Nenhuma opção disponível
          </p>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useAttrs, useId, watch } from 'vue'
import { CheckIcon, ChevronDownIcon } from '@heroicons/vue/24/outline'

defineOptions({ inheritAttrs: false })

interface Props {
  id?: string
  modelValue: string | number
  label?: string
  placeholder?: string
  help?: string
  error?: string
  required?: boolean
  disabled?: boolean
  compact?: boolean
}

interface SelectOption {
  value: string
  label: string
  disabled: boolean
}

const props = withDefaults(defineProps<Props>(), {
  required: false,
  disabled: false,
  compact: false
})

const emit = defineEmits<{
  'update:modelValue': [value: string | number]
  blur: [event: FocusEvent]
  focus: [event: FocusEvent]
  change: [event: Event]
}>()

const attrs = useAttrs()
const uid = useId()
const selectId = computed(() => props.id || `select-${uid}`)
const labelId = computed(() => `${selectId.value}-label`)
const listboxId = computed(() => `${selectId.value}-listbox`)
const descriptionId = computed(() => `${selectId.value}-description`)
const optionId = (index: number) => `${selectId.value}-option-${index}`

const rootRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const nativeSelectRef = ref<HTMLSelectElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)

const isOpen = ref(false)
const activeIndex = ref(-1)
const options = ref<SelectOption[]>([])
const panelStyle = ref<Record<string, string>>({})
let mutationObserver: MutationObserver | null = null
let typeaheadBuffer = ''
let typeaheadTimer: ReturnType<typeof setTimeout> | null = null
let restoreFocusOnEnable = false

const triggerAttrs = computed(() => {
  const rest: Record<string, unknown> = { ...attrs }
  delete rest.class
  return rest
})

const selectedValue = computed(() => {
  const match = options.value.find(option => option.value === String(props.modelValue))
  return match ? match.value : null
})

const hasSelection = computed(() => selectedValue.value !== null)

const activeOption = computed(() =>
  isOpen.value && activeIndex.value >= 0 ? (options.value[activeIndex.value] ?? null) : null,
)

const displayLabel = computed(() => {
  if (activeOption.value) {
    return activeOption.value.label
  }
  if (selectedValue.value !== null) {
    return options.value.find(option => option.value === selectedValue.value)?.label ?? ''
  }
  return props.placeholder ?? ''
})

const triggerClasses = computed(() => {
  const base = 'flex w-full cursor-pointer items-center justify-between border bg-surface text-left text-ink shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-subtle'

  const size = props.compact
    ? 'gap-1 rounded-lg px-2 py-1.5 text-sm'
    : 'gap-2 rounded-xl py-2.5 pl-3.5 pr-3 text-base sm:text-sm'

  const state = props.error
    ? 'border-danger-400 focus:border-danger-500 focus-visible:ring-danger-500'
    : 'border-line hover:border-line-strong focus:border-primary-500'

  return [base, size, state].join(' ')
})

const optionClasses = (index: number) => {
  const option = options.value[index]
  const base = 'flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors'

  if (!option || option.disabled) {
    return `${base} cursor-not-allowed text-ink-subtle opacity-50`
  }

  if (option.value === selectedValue.value) {
    return `${base} bg-primary-50 font-medium text-primary-700 dark:bg-primary-900/40 dark:text-primary-300${index === activeIndex.value ? ' ring-1 ring-inset ring-primary-500/40' : ''}`
  }

  if (index === activeIndex.value) {
    return `${base} bg-surface-muted text-ink`
  }

  return `${base} text-ink hover:bg-surface-muted`
}

const readOptions = () => {
  const select = nativeSelectRef.value
  if (!select) return

  options.value = Array.from(select.options).map(option => ({
    value: option.value,
    label: option.text.replace(/\s+/g, ' ').trim(),
    disabled: option.disabled
  }))
}

const updateActiveFromSelection = () => {
  const selected = options.value.findIndex(option => option.value === String(props.modelValue))
  activeIndex.value = selected >= 0 ? selected : firstEnabledIndex()
}

const firstEnabledIndex = () => options.value.findIndex(option => !option.disabled)

const lastEnabledIndex = () => {
  for (let index = options.value.length - 1; index >= 0; index--) {
    if (!options.value[index]?.disabled) return index
  }
  return -1
}

const moveActive = (direction: 1 | -1) => {
  if (options.value.length === 0) return

  let index = activeIndex.value
  for (let step = 0; step < options.value.length; step++) {
    index += direction
    if (index < 0) index = options.value.length - 1
    if (index >= options.value.length) index = 0
    if (!options.value[index]?.disabled) {
      activeIndex.value = index
      scrollActiveIntoView()
      return
    }
  }
}

const scrollActiveIntoView = async () => {
  await nextTick()
  const panel = panelRef.value
  if (!panel || activeIndex.value < 0) return
  const option = panel.querySelector<HTMLElement>(`[data-option-index="${activeIndex.value}"]`)
  option?.scrollIntoView({ block: 'nearest' })
}

const updatePanelPosition = () => {
  const trigger = triggerRef.value
  if (!trigger) return

  const margin = 8
  const gap = 6
  const maxPanelHeight = 288
  const rect = trigger.getBoundingClientRect()
  const width = Math.min(Math.max(rect.width, 168), window.innerWidth - margin * 2)
  const left = Math.min(Math.max(rect.left, margin), window.innerWidth - width - margin)
  const spaceBelow = window.innerHeight - rect.bottom - gap - margin
  const spaceAbove = rect.top - gap - margin
  const wantedHeight = Math.min(options.value.length * 38 + 10, maxPanelHeight)
  const openAbove = spaceBelow < wantedHeight && spaceAbove > spaceBelow

  panelStyle.value = {
    left: `${left}px`,
    top: openAbove
      ? `${Math.max(rect.top - gap - Math.min(wantedHeight, spaceAbove), margin)}px`
      : `${rect.bottom + gap}px`,
    width: `${width}px`,
    maxHeight: `${Math.max(openAbove ? Math.min(wantedHeight, spaceAbove) : Math.min(wantedHeight, spaceBelow), 96)}px`
  }
}

const openPanel = async (initial?: 'first' | 'last') => {
  if (props.disabled) return
  typeaheadBuffer = ''
  if (typeaheadTimer) {
    clearTimeout(typeaheadTimer)
    typeaheadTimer = null
  }
  readOptions()
  updateActiveFromSelection()
  if (initial === 'first') activeIndex.value = firstEnabledIndex()
  if (initial === 'last') activeIndex.value = lastEnabledIndex()
  updatePanelPosition()
  isOpen.value = true
  await nextTick()
  updatePanelPosition()
  scrollActiveIntoView()
  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  window.addEventListener('resize', updatePanelPosition)
  window.addEventListener('scroll', updatePanelPosition, true)
}

const closePanel = (returnFocus = false) => {
  if (!isOpen.value) return
  isOpen.value = false
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  window.removeEventListener('resize', updatePanelPosition)
  window.removeEventListener('scroll', updatePanelPosition, true)
  if (returnFocus) triggerRef.value?.focus()
}

const toggle = () => {
  if (isOpen.value) {
    closePanel()
  } else {
    openPanel()
  }
}

const selectOption = (index: number) => {
  const option = options.value[index]
  if (!option || option.disabled) return

  const nextValue = typeof props.modelValue === 'number' ? Number(option.value) : option.value
  emit('update:modelValue', nextValue)
  emit('change', new Event('change'))
  closePanel(true)
}

const setActive = (index: number) => {
  if (options.value[index]?.disabled) return
  activeIndex.value = index
}

const handlePanelMouseDown = (event: MouseEvent) => {
  const target = event.target as HTMLElement | null
  // Mantém o foco no gatilho ao clicar numa opção, mas deixa a barra de
  // rolagem do painel arrastar (o prevent no contêiner bloqueava).
  if (target?.closest('[role="option"]')) {
    event.preventDefault()
  }
}

const handleDocumentPointerDown = (event: Event) => {
  const target = event.target as Node | null
  if (!target) return
  if (rootRef.value?.contains(target) || panelRef.value?.contains(target)) return
  closePanel()
}

const handleTypeahead = (key: string) => {
  typeaheadBuffer += key.toLowerCase()
  if (typeaheadTimer) clearTimeout(typeaheadTimer)
  typeaheadTimer = setTimeout(() => {
    typeaheadBuffer = ''
  }, 500)

  const normalizedBuffer = normalize(typeaheadBuffer)
  if (!normalizedBuffer) return

  const start = activeIndex.value >= 0 ? activeIndex.value + 1 : 0
  for (let step = 0; step < options.value.length; step++) {
    const index = (start + step) % options.value.length
    const option = options.value[index]
    if (option && !option.disabled && normalize(option.label).startsWith(normalizedBuffer)) {
      activeIndex.value = index
      scrollActiveIntoView()
      return
    }
  }
}

const normalize = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()

const handleKeydown = (event: KeyboardEvent) => {
  if (props.disabled) return

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      if (!isOpen.value) {
        openPanel()
      } else {
        moveActive(1)
      }
      return
    case 'ArrowUp':
      event.preventDefault()
      if (!isOpen.value) {
        openPanel()
      } else {
        moveActive(-1)
      }
      return
    case 'Home':
      event.preventDefault()
      if (!isOpen.value) {
        void openPanel('first')
      } else {
        activeIndex.value = firstEnabledIndex()
        scrollActiveIntoView()
      }
      return
    case 'End':
      event.preventDefault()
      if (!isOpen.value) {
        void openPanel('last')
      } else {
        activeIndex.value = lastEnabledIndex()
        scrollActiveIntoView()
      }
      return
    case 'Enter':
    case ' ':
      event.preventDefault()
      if (!isOpen.value) {
        openPanel()
      } else if (activeIndex.value >= 0) {
        selectOption(activeIndex.value)
      }
      return
    case 'Escape':
      if (isOpen.value) {
        event.preventDefault()
        event.stopPropagation()
        closePanel()
      }
      return
    case 'Tab':
      closePanel()
      return
    default:
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (!isOpen.value) {
          event.preventDefault()
          void openPanel().then(() => {
            activeIndex.value = -1
            handleTypeahead(event.key)
          })
        } else {
          handleTypeahead(event.key)
        }
      }
  }
}

watch(() => props.disabled, (disabled) => {
  if (disabled) {
    restoreFocusOnEnable = document.activeElement === triggerRef.value
    closePanel()
    return
  }

  if (restoreFocusOnEnable) {
    restoreFocusOnEnable = false
    nextTick(() => {
      if (!document.activeElement || document.activeElement === document.body) {
        triggerRef.value?.focus()
      }
    })
  }
})

watch(() => props.modelValue, () => {
  if (isOpen.value) updateActiveFromSelection()
})

onMounted(() => {
  readOptions()
  if (nativeSelectRef.value) {
    mutationObserver = new MutationObserver(readOptions)
    mutationObserver.observe(nativeSelectRef.value, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['disabled', 'value']
    })
  }
})

onBeforeUnmount(() => {
  closePanel()
  mutationObserver?.disconnect()
  mutationObserver = null
  if (typeaheadTimer) clearTimeout(typeaheadTimer)
})
</script>

<style scoped>
.select-panel-enter-active,
.select-panel-leave-active {
  transition: opacity 0.14s ease, transform 0.14s ease;
}

.select-panel-enter-from,
.select-panel-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}
</style>
