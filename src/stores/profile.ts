import { defineStore } from 'pinia'
import type { ProfileSummary } from '@/api/types'

interface ProfileState {
  summary: ProfileSummary | null
}

export const useProfileStore = defineStore('profile', {
  state: (): ProfileState => ({
    summary: null
  }),
  getters: {
    user: (state) => state.summary?.user || null,
    driver: (state) => state.summary?.driver || null,
    carrier: (state) => state.summary?.carrier || null,
    vehicle: (state) => state.summary?.vehicle || null
  },
  actions: {
    clear() {
      this.summary = null
    }
  }
})
