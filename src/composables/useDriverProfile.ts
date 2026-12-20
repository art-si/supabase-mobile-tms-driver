import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getUserFacingErrorMessage } from '@/api/supabase'
import { useProfileStore } from '@/stores/profile'

export function useDriverProfile(errorMessage: string, embedded = false) {
  const profile = useProfileStore()
  const syncing = ref(false)
  const loadError = ref('')
  const showSkeleton = computed(() => !profile.summary)

  async function load() {
    if (syncing.value) return
    syncing.value = true
    loadError.value = ''
    try {
      await profile.load(true)
    } catch (error) {
      loadError.value = getUserFacingErrorMessage(error, errorMessage)
    } finally {
      syncing.value = false
    }
  }

  if (!embedded) onShow(() => { void load() })
  return { profile, syncing, loadError, showSkeleton, load }
}
