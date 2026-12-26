import { defineStore } from 'pinia'
import { listDictionaries, type DictionaryEntry, type DictionaryType } from '@/api/dictionary'
import type { useAuthStore } from './auth'

interface DictionaryState {
  types: DictionaryType[]
  entries: DictionaryEntry[]
  loading: boolean
  loaded: boolean
}

function normalize(value?: string) {
  return value?.trim()
}

let pendingLoad: Promise<void> | null = null
let loadRevision = 0

export const useDictionaryStore = defineStore('dictionary', {
  state: (): DictionaryState => ({
    types: [],
    entries: [],
    loading: false,
    loaded: false
  }),
  getters: {
    entriesByTypeCode(): Record<string, Record<string, DictionaryEntry>> {
      const codesById = new Map(this.types.map(type => [type.id, type.code]))
      return this.entries.reduce<Record<string, Record<string, DictionaryEntry>>>((map, item) => {
        const typeCode = codesById.get(item.typeId)
        if (!typeCode || !item.value) return map
        map[typeCode] ??= Object.create(null)
        map[typeCode][item.value] = item
        return map
      }, Object.create(null))
    }
  },
  actions: {
    async load(read: ReturnType<typeof useAuthStore>['withFreshAccess'], force = false) {
      if (pendingLoad) return pendingLoad
      if (this.loaded && !force) return

      this.loading = true
      const revision = loadRevision
      const request = (async () => {
        const { types, entries } = await read(listDictionaries)
        if (revision !== loadRevision) return
        this.types = types
        this.entries = entries
        this.loaded = true
      })()
      pendingLoad = request
      try {
        await request
      } finally {
        if (pendingLoad === request) {
          pendingLoad = null
          this.loading = false
        }
      }
    },
    findLabel(typeCode: string, value?: string) {
      const code = normalize(value)
      if (!code) return undefined
      return this.entriesByTypeCode[typeCode]?.[code]?.label
    },
    label(typeCode: string, value?: string, fallback = '--') {
      const code = normalize(value)
      if (!code) return fallback
      return this.findLabel(typeCode, code) || value || fallback
    },
    labelAny(typeCodes: string[], value?: string, fallback = '--') {
      const code = normalize(value)
      if (!code) return fallback
      for (const typeCode of typeCodes) {
        const label = this.findLabel(typeCode, code)
        if (label) return label
      }
      return value || fallback
    },
    clear() {
      loadRevision += 1
      pendingLoad = null
      this.types = []
      this.entries = []
      this.loaded = false
      this.loading = false
    }
  }
})
