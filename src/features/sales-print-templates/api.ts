import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiCall } from "../../shared/lib/api";
import { http } from "../../shared/lib/http";
import type { ApiResponse } from "../../shared/lib/types";
import { notify } from "../../shared/lib/notification";
import { extractApiError } from "../../shared/lib/httpError";
import type {
  OrderPrintKind,
  SalesPrintContent,
  SalesPrintKind,
  SalesPrintMeta,
  SalesPrintTemplate,
  SalesPrintTemplateOption,
  SalesPrintTemplatePayload,
} from "./types";

const data = <T,>(r: { data?: ApiResponse<T> }) => (r.data!.data ?? r.data) as T;

export type PrintOrderRow = {
  id: string;
  orderNo: string;
  orderDate: string;
  status: string;
  printKind: OrderPrintKind;
  vehiclePlates: string[];
  totalAmount: number;
};
/** Tập đơn của khách; danh sách, in đơn và bảng kê dùng chung để luôn ra cùng một tập. */
export type CustomerOrdersFilter = {
  customerPartyId: string;
  kinds: OrderPrintKind[];
  dateFrom: string;
  dateTo: string;
  keyword?: string;
  includeUnapproved?: boolean;
};
export type CustomerOrdersPage = {
  total: number;
  totalAmount: number;
  /** Số đơn nháp / chờ duyệt đang bị ẩn. */
  hiddenUnapproved: number;
  /** Số đơn tối đa mỗi file PDF. */
  partSize: number;
  items: PrintOrderRow[];
};
const filterQuery = (filter: CustomerOrdersFilter) => ({
  customerPartyId: filter.customerPartyId,
  kinds: filter.kinds.join(","),
  dateFrom: filter.dateFrom,
  dateTo: filter.dateTo,
  keyword: filter.keyword || undefined,
  includeUnapproved: filter.includeUnapproved ? "true" : undefined,
});
export type PrintLotInvoiceRow = {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  orderNo: string | null;
  withdrawalNo: string | null;
};

export const SalesPrintTemplatesApi = {
  meta: () => apiCall<ApiResponse<SalesPrintMeta>>("salesPrintTemplates.meta").then(data<SalesPrintMeta>),
  options: (query: { kind: SalesPrintKind; customerPartyId?: string }) =>
    apiCall<ApiResponse<SalesPrintTemplateOption[]>>("salesPrintTemplates.options", { query }).then(data<SalesPrintTemplateOption[]>),
  preview: (payload: SalesPrintContent & { kind: SalesPrintKind }) =>
    apiCall<ApiResponse<{ html: string }>>("salesPrintTemplates.preview", { data: payload }).then(data<{ html: string }>),
  list: (query: { kind?: SalesPrintKind; customerPartyId?: string; keyword?: string }) =>
    apiCall<ApiResponse<{ items: SalesPrintTemplate[] }>>("salesPrintTemplates.list", { query }).then(data<{ items: SalesPrintTemplate[] }>),
  create: (payload: SalesPrintTemplatePayload) =>
    apiCall<ApiResponse<SalesPrintTemplate>>("salesPrintTemplates.create", { data: payload }).then(data<SalesPrintTemplate>),
  update: (id: string, payload: SalesPrintTemplatePayload) =>
    apiCall<ApiResponse<SalesPrintTemplate>>("salesPrintTemplates.update", { params: { id }, data: payload }).then(data<SalesPrintTemplate>),
  remove: (id: string) => apiCall<ApiResponse<{ ok: boolean }>>("salesPrintTemplates.remove", { params: { id } }).then(data<{ ok: boolean }>),
  orders: ({ page, pageSize, ...filter }: CustomerOrdersFilter & { page: number; pageSize: number }) =>
    apiCall<ApiResponse<CustomerOrdersPage>>("salesPrint.orders", { query: { ...filterQuery(filter), page, pageSize } }).then(data<CustomerOrdersPage>),
  lotInvoices: (customerPartyId: string) =>
    apiCall<ApiResponse<{ items: PrintLotInvoiceRow[] }>>("salesPrint.lotInvoices", { query: { customerPartyId } }).then(
      data<{ items: PrintLotInvoiceRow[] }>,
    ),
  /** PDF từng tờ đơn: các đơn đã chọn, hoặc tất cả đơn khớp điều kiện (dùng http trực tiếp vì apiCall không nhận blob). */
  printOrders: (payload: CustomerOrdersFilter & { ids?: string[]; part?: number; templateId?: string; reason?: string; note?: string }) =>
    http.request<Blob>({ method: "POST", url: "/sales-print/orders.pdf", data: payload, responseType: "blob" }).then((response) => response.data),
  /** PDF bảng kê đơn đặt hàng, mỗi đơn một dòng. */
  orderList: ({ templateId, ...filter }: CustomerOrdersFilter & { templateId?: string }) =>
    http
      .request<Blob>({ method: "GET", url: "/sales-print/order-list.pdf", params: { ...filterQuery(filter), templateId }, responseType: "blob" })
      .then((response) => response.data),
};

const KEY = ["sales-print-templates"] as const;

export function useSalesPrintMeta(enabled = true) {
  return useQuery({ queryKey: [...KEY, "meta"], queryFn: SalesPrintTemplatesApi.meta, staleTime: 60 * 60_000, enabled });
}

export function useSalesPrintTemplates(query: { kind?: SalesPrintKind; keyword?: string }) {
  return useQuery({ queryKey: [...KEY, "list", query], queryFn: () => SalesPrintTemplatesApi.list(query) });
}

export function useSalesPrintTemplateOptions(kind: SalesPrintKind | null, customerPartyId?: string) {
  return useQuery({
    queryKey: [...KEY, "options", kind, customerPartyId],
    queryFn: () => SalesPrintTemplatesApi.options({ kind: kind!, customerPartyId }),
    enabled: Boolean(kind),
  });
}

export function useSaveSalesPrintTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: { id?: string; payload: SalesPrintTemplatePayload }) =>
      a.id ? SalesPrintTemplatesApi.update(a.id, a.payload) : SalesPrintTemplatesApi.create(a.payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      notify.success("Đã lưu mẫu in");
    },
    onError: (e: unknown) => notify.error(extractApiError(e).message || "Lưu mẫu in thất bại"),
  });
}

export function useRemoveSalesPrintTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => SalesPrintTemplatesApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      notify.success("Đã xóa mẫu in");
    },
    onError: (e: unknown) => notify.error(extractApiError(e).message || "Xóa mẫu in thất bại"),
  });
}
