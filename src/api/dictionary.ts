import { readWebDictionaryTable } from '@mobile-core/web-dictionary'
import { request } from './supabase'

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

// REST 字典是扁平的投影。显式读取桥接对象的原始字段，避免鸿蒙漏掉关联键。
type TypeRow = DictionaryType & { node_type?: string }
type EntryRow = Omit<DictionaryEntry, 'typeId'> & { type_id: string; tag_type?: string }

export async function listDictionaryTypes(token: string) {
  const rows = await readWebDictionaryTable(
    path => request<unknown>(path, { token }),
    'sys_dict_type',
    TYPE_SELECT
  )
  return (rows as TypeRow[]).map(({ node_type, ...item }) => ({
    ...item, nodeType: node_type
  }))
}

export async function listDictionaryEntries(token: string) {
  const rows = await readWebDictionaryTable(
    path => request<unknown>(path, { token }),
    'sys_dictionary',
    ENTRY_SELECT
  )
  return (rows as EntryRow[]).map(({ type_id, tag_type, ...item }) => ({
    ...item, typeId: type_id, tagType: tag_type
  }))
}

export async function listDictionaries(token: string) {
  const [types, entries] = await Promise.all([
    listDictionaryTypes(token),
    listDictionaryEntries(token)
  ])
  return { types, entries }
}
