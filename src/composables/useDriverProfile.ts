import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getUserFacingErrorMessage } from '@/api/supabase'
import { getDriverProfile } from '@/api/fleet/profile'
import { useAuthStore } from '@/stores/auth'
import { useDictionaryStore } from '@/stores/dictionary'
import { useProfileStore } from '@/stores/profile'

export async function refreshDriverProfile() {
  const auth = useAuthStore()
  if (!(await auth.ensureValidSession())) return
  const profile = useProfileStore()
  await useDictionaryStore().load(auth.withFreshAccess)
  profile.summary = await auth.withFreshAccess(getDriverProfile)
}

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
      await refreshDriverProfile()
    } catch (error) {
      loadError.value = getUserFacingErrorMessage(error, errorMessage)
    } finally {
      syncing.value = false
    }
  }

  if (!embedded) onShow(() => { void load() })
  return { profile, syncing, loadError, showSkeleton, load }
}
