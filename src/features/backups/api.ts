import { http } from '../../shared/lib/http'

export type BackupScope = 'DATABASE' | 'DATABASE_FILES'
export type BackupStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED'
export interface BackupRecord {
  id: string
  name: string
  scope: BackupScope
  trigger: 'MANUAL' | 'SCHEDULED'
  status: BackupStatus
  createdAt: string
  startedAt?: string
  completedAt?: string
  size?: number
  checksum?: string
  verifiedAt?: string
  verification?: 'VALID' | 'INVALID'
  note?: string
  error?: string
  stage?: string
  directory?: string
}
export interface BackupPolicy {
  enabled: boolean
  time: string
  retentionDays: number
  scope: BackupScope
  timezone: string
  directory: string
}
export interface BackupSummary {
  policy: BackupPolicy
  lastBackup: BackupRecord | null
  active: BackupRecord | null
  total: number
  completed: number
  failed: number
  totalSize: number
  successRate: number | null
  nextRun: string | null
  workerOnline: boolean
  storage: { type: string; directory: string; defaultDirectory: string; encrypted: boolean; offsite: boolean }
}
export interface BackupFilters { page: number; pageSize: number; keyword?: string; status?: BackupStatus; trigger?: string }
const base = '/system/backups'
const unwrap = <T,>(response: { data: { data: T } }): T => response.data.data
export const BackupApi = {
  summary: () => http.get<{ data: BackupSummary }>(`${base}/summary`).then(unwrap),
  list: (params: BackupFilters) => http.get<{ data: { items: BackupRecord[]; total: number } }>(base, { params }).then(unwrap),
  create: (data: { scope: BackupScope; note?: string }) => http.post<{ data: BackupRecord }>(base, data).then(unwrap),
  policy: (data: Omit<BackupPolicy, 'timezone'>) => http.put<{ data: BackupPolicy }>(`${base}/policy`, data).then(unwrap),
  verify: (id: string) => http.post<{ data: BackupRecord }>(`${base}/${id}/verify`).then(unwrap),
  remove: (id: string) => http.delete(`${base}/${id}`),
  downloadUrl: (id: string) => `${String(http.defaults.baseURL || '').replace(/\/$/, '')}${base}/${id}/download`,
}
