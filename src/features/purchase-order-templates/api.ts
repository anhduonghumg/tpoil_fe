import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiCall } from "../../shared/lib/api";
import type { ApiResponse } from "../../shared/lib/types";
import { notify } from "../../shared/lib/notification";
import { extractApiError } from "../../shared/lib/httpError";
import type { OrderTemplateMeta, PurchaseOrderTemplate, PurchaseOrderTemplatePayload } from "./types";

const data = <T,>(r: { data?: ApiResponse<T> }) => (r.data!.data ?? r.data) as T;

export const PurchaseOrderTemplatesApi = {
  meta: () => apiCall<ApiResponse<OrderTemplateMeta>>("purchaseOrderTemplates.meta").then(data<OrderTemplateMeta>),
  list: (query: { keyword?: string; supplierPartyId?: string; unassigned?: string; scope?: string }) =>
    apiCall<ApiResponse<{ items: PurchaseOrderTemplate[] }>>("purchaseOrderTemplates.list", { query }).then(data<{ items: PurchaseOrderTemplate[] }>),
  detail: (id: string) => apiCall<ApiResponse<PurchaseOrderTemplate>>("purchaseOrderTemplates.detail", { params: { id } }).then(data<PurchaseOrderTemplate>),
  create: (payload: PurchaseOrderTemplatePayload) =>
    apiCall<ApiResponse<PurchaseOrderTemplate>>("purchaseOrderTemplates.create", { data: payload }).then(data<PurchaseOrderTemplate>),
  update: (id: string, payload: PurchaseOrderTemplatePayload) =>
    apiCall<ApiResponse<PurchaseOrderTemplate>>("purchaseOrderTemplates.update", { params: { id }, data: payload }).then(data<PurchaseOrderTemplate>),
  remove: (id: string) => apiCall<ApiResponse<{ ok: boolean }>>("purchaseOrderTemplates.remove", { params: { id } }).then(data<{ ok: boolean }>),
};

const KEY = ["purchase-order-templates"] as const;

export function useOrderTemplateMeta() {
  return useQuery({ queryKey: [...KEY, "meta"], queryFn: PurchaseOrderTemplatesApi.meta, staleTime: 60 * 60_000 });
}

export function useOrderTemplates(query: { keyword?: string; supplierPartyId?: string; unassigned?: string; scope?: string }) {
  return useQuery({ queryKey: [...KEY, "list", query], queryFn: () => PurchaseOrderTemplatesApi.list(query) });
}

export function useSaveOrderTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: { id?: string; payload: PurchaseOrderTemplatePayload }) =>
      a.id ? PurchaseOrderTemplatesApi.update(a.id, a.payload) : PurchaseOrderTemplatesApi.create(a.payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      notify.success("Đã lưu mẫu đơn");
    },
    onError: (e: unknown) => notify.error(extractApiError(e).message || "Lưu mẫu đơn thất bại"),
  });
}

export function useRemoveOrderTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => PurchaseOrderTemplatesApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      notify.success("Đã xóa mẫu đơn");
    },
    onError: (e: unknown) => notify.error(extractApiError(e).message || "Xóa mẫu đơn thất bại"),
  });
}
