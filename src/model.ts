export type Status = 'queued' | 'running' | 'ready' | 'failed'
export type Kind = 'tags' | 'topics'
export type Mode = 'auto' | 'exact' | 'visual'
export interface Label {
  id: string
  name: string
  kind: Kind
}
export interface Shot {
  id: string
  name: string
  width: number
  height: number
  imported: string
  captured: string | null
  source: string | null
  trash: number
  note: string
  category: string | null
  suggestion: string | null
  group: string | null
  manual_group: string | null
  ocr: Status
  clip: Status
  lines: { text: string; box: number[]; confidence: number }[]
  tags: string[]
  topics: string[]
}
export interface Library {
  profile: { id: string; name: string | null; revision: number }
  labels: Label[]
  categories: string[]
  shots: Shot[]
}
export interface Match {
  id: string
  why: string
  lines: number[]
}
export interface Filter {
  tags: string[]
  category: string
  from: string
  to: string
  any: boolean
}
export const blank: Filter = { tags: [], category: '', from: '', to: '', any: false }
export const kindName = { topics: '专题', tags: '标签' }
export const modes = { auto: '综合', exact: '原文', visual: '画面' }
export const statuses = { queued: '排队中', running: '解析中', ready: '已完成', failed: '失败' }
export const title = (s: Shot) => s.name.replace(/\.[^/.]+$/, '')
export const media = (s: Shot, size = 'thumb') =>
  '/api/' + (s.trash ? 'bin' : 'media') + '/' + s.id + '/' + size
export const timeOf = (s: Shot) => s.captured || s.imported
export const accept = 'image/png,image/jpeg,image/webp'
export const topicColors = ['#8072f4', '#27a983', '#ec9b46', '#e4749a', '#4e92f7', '#7285a3']
export const switchIn = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((k) => k !== id) : [...ids, id]
export const activeJob = (s: Shot) => [s.clip, s.ocr].some((k) => k === 'queued' || k === 'running')
export const dayName = (key: string) => {
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Shanghai' }))
  const date = new Date(key + 'T00:00:00')
  const label = date.getMonth() + 1 + ' 月 ' + date.getDate() + ' 日'
  const diff = Math.round((+today.setHours(0, 0, 0, 0) - +date) / 86400000)
  return [
    diff === 0
      ? '今天'
      : diff === 1
        ? '昨天'
        : (date.getFullYear() !== today.getFullYear() ? date.getFullYear() + ' 年 ' : '') + label,
    (diff === 0 || diff === 1 ? label + '  ' : '') + '星期' + '日一二三四五六'[date.getDay()],
  ]
}
export async function api<T = unknown>(path: string, data?: unknown, signal?: AbortSignal): Promise<T> {
  const file = data instanceof FormData
  const res = await fetch('/api/' + path, {
    signal,
    method: data === undefined ? 'GET' : 'POST',
    headers: {
      'X-Shizhen': '1',
      ...(!file && data !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: file ? data : JSON.stringify(data),
  })
  if (res.status === 401) {
    location.reload()
    throw Error('请重新登录')
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw Error(typeof body?.detail === 'string' ? body.detail : '操作失败，请检查输入后重试')
  }
  return res.json()
}
export const formFile = (file: File) => {
  const data = new FormData()
  data.append('file', file)
  return data
}
export type Write = (endpoint: string, data: unknown, message?: string) => Promise<boolean>
export type Manage = (kind: Kind, label?: Label, attach?: string[]) => void
export type Act = (ids: string[], action: string, label?: string) => void
