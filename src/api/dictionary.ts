import { readWebDictionaryTable } from '@mobile-core/web-dictionary'
import { keysToCamel, request } from './supabase'

export interface DictionaryType {
  id: string
  code: string
  name: string
  status?: string
  nodeType?: string
  sort?: number
}

export interface DictionaryEntry {
  id: string
  typeId: string
  code?: string
  value: string
  label: string
  status?: string
  sort?: number
  color?: string
  tagType?: string
}

const TYPE_SELECT = 'id,code,name,status,node_type,sort'
const ENTRY_SELECT = 'id,type_id,code,value,label,status,sort,color,tag_type'

export async function listDictionaryTypes(token: string) {
  const rows = await readWebDictionaryTable(
    path => request<unknown>(path, { token }),
    'sys_dict_type',
    TYPE_SELECT
  )
  return keysToCamel<DictionaryType[]>(rows)
}

export async function listDictionaryEntries(token: string) {
  const rows = await readWebDictionaryTable(
    path => request<unknown>(path, { token }),
    'sys_dictionary',
    ENTRY_SELECT
  )
  return keysToCamel<DictionaryEntry[]>(rows)
}

export async function listDictionaries(token: string) {
  const [types, entries] = await Promise.all([
    listDictionaryTypes(token),
    listDictionaryEntries(token)
  ])
  return { types, entries }
}
