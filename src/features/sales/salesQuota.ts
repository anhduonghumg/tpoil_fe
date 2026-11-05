import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiCall } from "../../shared/lib/api";
import { extractApiError } from "../../shared/lib/httpError";
import { notify } from "../../shared/lib/notification";
import type { ApiResponse } from "../../shared/lib/types";

/**
 * Hạn mức bán lúc khan hàng: quản lý Sale khóa lượng bán ra của từng mặt hàng — cả đợt hoặc mỗi
 * ngày. Đơn lẻ / đơn lô tính vào hạn mức lúc được duyệt (đơn lô tính cả lô); vượt thì phải xin.
 */
export type SalesQuotaPeriod = "CAMPAIGN" | "DAILY";
export type SalesQuotaState = "ACTIVE" | "UPCOMING" | "ENDED";

export type SalesQuota = {
  id: string;
  productId: string;
  product: { id: string; code: string; name: string; uom: string };
  period: SalesQuotaPeriod;
  quotaQty: string;
  usedQty: string;
  remainingQty: string;
  startsAt: string;
  endsAt?: string | null;
  closedAt?: string | null;
  note?: string | null;
  state: SalesQuotaState;
  windowFrom: string;
  windowTo?: string | null;
};

/** Phần vượt hạn mức của một mặt hàng trên đơn (hàng chờ duyệt). */
export type SalesQuotaExceeded = {
  productId: string;
  productName: string;
  period: SalesQuotaPeriod;
  quotaQty: string;
  usedQty: string;
  remainingQty: string;
  requestedQty: string;
  exceededQty: string;
};

/** Một dòng của bảng đặt hạn mức: mặt hàng + tồn được bán + hạn mức đang/sắp áp dụng. */
export type SalesQuotaSetupItem = {
  product: { id: string; code: string; name: string; uom: string };
  sellableQty: string;
  current: SalesQuota | null;
};

export type BulkApplySalesQuotasPayload = {
  period: SalesQuotaPeriod;
  startsAt?: string;
  endsAt?: string | null;
  note?: string;
  /** quotaQty null = bỏ giới hạn mặt hàng đó. */
  items: Array<{ productId: string; quotaQty: number | null }>;
};

export const QUOTA_PERIOD_LABEL: Record<SalesQuotaPeriod, string> = {
  CAMPAIGN: "Cả đợt",
  DAILY: "Mỗi ngày",
};

const unwrap = <T,>(response: any) => (response.data?.data ?? response.data) as T;

export const SalesQuotasApi = {
  list: (query: { state?: string }) =>
    apiCall<ApiResponse<{ items: SalesQuota[] }>>("salesQuotas.list", { query }).then(unwrap<{ items: SalesQuota[] }>),
  active: () =>
    apiCall<ApiResponse<{ items: SalesQuota[] }>>("salesQuotas.active").then(unwrap<{ items: SalesQuota[] }>),
  setup: () =>
    apiCall<ApiResponse<{ items: SalesQuotaSetupItem[] }>>("salesQuotas.setup").then(unwrap<{ items: SalesQuotaSetupItem[] }>),
  bulk: (data: BulkApplySalesQuotasPayload) =>
    apiCall<ApiResponse<{ created: number; updated: number; removed: number }>>("salesQuotas.bulk", { data }).then(
      unwrap<{ created: number; updated: number; removed: number }>,
    ),
  create: (data: {
    productId: string;
    period: SalesQuotaPeriod;
    quotaQty: number;
    startsAt?: string;
    endsAt?: string | null;
    note?: string;
  }) => apiCall<ApiResponse<SalesQuota>>("salesQuotas.create", { data }).then(unwrap<SalesQuota>),
  update: (id: string, data: { quotaQty?: number; endsAt?: string | null; note?: string | null }) =>
    apiCall<ApiResponse<SalesQuota>>("salesQuotas.update", { params: { id }, data }).then(unwrap<SalesQuota>),
  close: (id: string) =>
    apiCall<ApiResponse<SalesQuota>>("salesQuotas.close", { params: { id }, data: {} }).then(unwrap<SalesQuota>),
  requestOverride: (orderId: string, note?: string) =>
    apiCall("salesQuotas.requestOverride", { params: { orderId }, data: { note } }).then(unwrap<unknown>),
  decideOverride: (orderId: string, approve: boolean, note?: string) =>
    apiCall("salesQuotas.decideOverride", { params: { orderId }, data: { approve, note } }).then(unwrap<unknown>),
};

export function useSalesQuotas(state?: string) {
  return useQuery({
    queryKey: ["salesQuotas", "list", state ?? "OPEN"],
    queryFn: () => SalesQuotasApi.list(state ? { state } : {}),
    placeholderData: (previous) => previous,
  });
}

/** Hạn mức đang áp dụng, theo mặt hàng — cho màn nhập đơn. */
export function useActiveSalesQuotas() {
  return useQuery({
    queryKey: ["salesQuotas", "active"],
    queryFn: () => SalesQuotasApi.active(),
    staleTime: 30_000,
  });
}

function useRefreshQuotas() {
  const client = useQueryClient();
  return () => {
    client.invalidateQueries({ queryKey: ["salesQuotas"] });
    client.invalidateQueries({ queryKey: ["salesApprovals"] });
  };
}

const onError = (fallback: string) => (error: unknown) => notify.error(extractApiError(error).message || fallback);

export function useSalesQuotaSetup(enabled: boolean) {
  return useQuery({
    queryKey: ["salesQuotas", "setup"],
    queryFn: () => SalesQuotasApi.setup(),
    enabled,
  });
}

export function useBulkApplySalesQuotas() {
  const refresh = useRefreshQuotas();
  return useMutation({
    mutationFn: (data: BulkApplySalesQuotasPayload) => SalesQuotasApi.bulk(data),
    onSuccess: (result) => {
      refresh();
      const parts = [
        result.created ? `đặt mới ${result.created}` : "",
        result.updated ? `cập nhật ${result.updated}` : "",
        result.removed ? `bỏ giới hạn ${result.removed}` : "",
      ].filter(Boolean);
      notify.success(`Đã áp dụng hạn mức bán: ${parts.join(", ") || "không có thay đổi"}`);
    },
    onError: onError("Không áp dụng được hạn mức bán"),
  });
}

export function useSaveSalesQuota() {
  const refresh = useRefreshQuotas();
  return useMutation({
    mutationFn: (input: { id?: string; data: Parameters<typeof SalesQuotasApi.create>[0] }) =>
      input.id
        ? SalesQuotasApi.update(input.id, {
            quotaQty: input.data.quotaQty,
            endsAt: input.data.endsAt ?? null,
            note: input.data.note ?? null,
          })
        : SalesQuotasApi.create(input.data),
    onSuccess: (_, input) => {
      refresh();
      notify.success(input.id ? "Đã cập nhật hạn mức bán" : "Đã đặt hạn mức bán");
    },
    onError: onError("Không lưu được hạn mức bán"),
  });
}

export function useCloseSalesQuota() {
  const refresh = useRefreshQuotas();
  return useMutation({
    mutationFn: (id: string) => SalesQuotasApi.close(id),
    onSuccess: () => {
      refresh();
      notify.success("Đã kết thúc hạn mức — mặt hàng bán bình thường trở lại");
    },
    onError: onError("Không kết thúc được hạn mức"),
  });
}

export function useRequestQuotaOverride() {
  const refresh = useRefreshQuotas();
  return useMutation({
    mutationFn: ({ orderId, note }: { orderId: string; note?: string }) => SalesQuotasApi.requestOverride(orderId, note),
    onSuccess: () => {
      refresh();
      notify.success("Đã gửi yêu cầu vượt hạn mức cho quản lý Sale");
    },
    onError: onError("Không gửi được yêu cầu vượt hạn mức"),
  });
}

export function useDecideQuotaOverride() {
  const refresh = useRefreshQuotas();
  return useMutation({
    mutationFn: ({ orderId, approve, note }: { orderId: string; approve: boolean; note?: string }) =>
      SalesQuotasApi.decideOverride(orderId, approve, note),
    onSuccess: (_, variables) => {
      refresh();
      notify.success(variables.approve ? "Đã cho phép vượt hạn mức" : "Đã không cho phép vượt hạn mức");
    },
    onError: onError("Không lưu được quyết định"),
  });
}
