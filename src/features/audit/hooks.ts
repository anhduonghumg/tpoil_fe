import { useQuery } from "@tanstack/react-query";
import { AuditApi } from "./api";
import type { AuditListQuery } from "./types";

export const auditKeys = {
  all: ["audit"] as const,
  list: (q: AuditListQuery) => ["audit", "list", q] as const,
  meta: ["audit", "meta"] as const,
  detail: (id: string) => ["audit", "detail", id] as const,
};

export function useAuditLogs(q: AuditListQuery) {
  return useQuery({ queryKey: auditKeys.list(q), queryFn: () => AuditApi.list(q), placeholderData: (prev) => prev });
}

export function useAuditMeta() {
  return useQuery({ queryKey: auditKeys.meta, queryFn: AuditApi.meta, staleTime: 5 * 60_000 });
}

export function useAuditDetail(id?: string) {
  return useQuery({ queryKey: auditKeys.detail(id ?? ""), queryFn: () => AuditApi.detail(id!), enabled: !!id });
}
