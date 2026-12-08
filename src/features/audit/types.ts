export type AuditTone = "create" | "update" | "delete" | "approve" | "reverse" | "security";

export type AuditRow = {
  id: string;
  at: string;
  user: { id: string; name: string; username: string } | null;
  action: string;
  actionLabel: string;
  tone: AuditTone;
  sensitive: boolean;
  entityType: string;
  entityLabel: string;
  entityId: string | null;
  entityCode: string | null;
  entityName: string | null;
  summary: string | null;
  changeCount: number;
  source: "WEB" | "SYSTEM" | "IMPORT" | string;
};

/** Một thay đổi đã định dạng sẵn ở máy chủ. Trường danh sách dùng added/removed. */
export type AuditChange = { field: string; label: string; from?: string | null; to?: string | null; added?: string[]; removed?: string[] };

export type AuditDetail = AuditRow & {
  changes: AuditChange[];
  /** Bản ghi từ trước khi nâng cấp nhật ký: chỉ có giá trị sau khi lưu. */
  legacy: boolean;
  technical: { ip: string | null; ua: string | null; method: string | null; path: string | null; requestId: string | null; source: string | null };
};

export type AuditMeta = {
  entities: { value: string; label: string }[];
  actions: { value: string; label: string; tone: AuditTone; sensitive: boolean }[];
  users: { value: string; label: string; username: string }[];
};

export type AuditListQuery = {
  from?: string;
  to?: string;
  userId?: string;
  entityType?: string;
  entityId?: string;
  action?: string;
  sensitive?: "1";
  q?: string;
  page: number;
  pageSize: number;
};

export type AuditListResult = { items: AuditRow[]; total: number; page: number; pageSize: number };
