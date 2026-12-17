import { createUsePageTheme } from '@mobile-core/theme'
import { computed } from 'vue'
import { useThemeStore } from '@/stores/theme'

const useTheme = createUsePageTheme(useThemeStore, 'tms')

export function usePageTheme() {
  const { theme, themeName } = useTheme()
  const screenClass = computed(() => 'tms-theme-' + theme.preset)
  return { theme, themeName, screenClass }
}
