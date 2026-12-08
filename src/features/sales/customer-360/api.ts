import { useQuery } from "@tanstack/react-query";
import { apiCall } from "../../../shared/lib/api";
import type { ApiResponse } from "../../../shared/lib/types";
import type { Customer360, Customer360Profit } from "./types";

const unwrap = <T,>(response: any) => (response.data?.data ?? response.data) as T;

export const customer360Key = (id?: string) => ["customer-360", id] as const;

export function useCustomer360(id?: string) {
  return useQuery({
    queryKey: customer360Key(id),
    queryFn: () => apiCall<ApiResponse<Customer360>>("customer360.detail", { params: { id: id! } }).then(unwrap<Customer360>),
    enabled: Boolean(id),
  });
}

/** Lãi/lỗ phải quét toàn bộ đơn để so với công ty nên tải riêng, không bắt màn chính chờ. */
export function useCustomer360Profit(id?: string, enabled = true) {
  return useQuery({
    queryKey: [...customer360Key(id), "profit"],
    queryFn: () => apiCall<ApiResponse<Customer360Profit>>("customer360.profit", { params: { id: id! } }).then(unwrap<Customer360Profit>),
    enabled: Boolean(id) && enabled,
    staleTime: 5 * 60_000,
  });
}
