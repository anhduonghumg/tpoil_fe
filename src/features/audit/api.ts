import { apiCall } from "../../shared/lib/api";
import type { ApiResponse } from "../../shared/lib/types";
import type { AuditDetail, AuditListQuery, AuditListResult, AuditMeta } from "./types";

/** Phản hồi API có thể bọc trong { data } hoặc trả thẳng. */
const unwrap = <T,>(r: { data?: ApiResponse<T> | T }) => ((r.data as ApiResponse<T>)?.data ?? r.data) as T;

export const AuditApi = {
  list: (query: AuditListQuery) => apiCall<ApiResponse<AuditListResult>>("audit.list", { query }).then(unwrap<AuditListResult>),
  meta: () => apiCall<ApiResponse<AuditMeta>>("audit.meta").then(unwrap<AuditMeta>),
  detail: (id: string) => apiCall<ApiResponse<AuditDetail>>("audit.detail", { params: { id } }).then(unwrap<AuditDetail>),
};
