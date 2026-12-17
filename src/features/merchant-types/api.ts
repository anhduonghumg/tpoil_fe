import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "../../shared/lib/http";
import type { ApiResponse } from "../../shared/lib/types";

/**
 * Danh mục loại thương nhân xăng dầu (TNPP, TNDM, TNDL, MBTTBB...). Chiều bán / mua của từng loại quyết định
 * bán cho ai, mua của ai và đối tác được coi là khách hàng hay nhà cung cấp.
 */
export type MerchantType = {
  id: string;
  code: string;
  name: string;
  /** Được bán cho đối tác loại này (sinh vai trò khách hàng). */
  canSell: boolean;
  /** Được mua của đối tác loại này (sinh vai trò nhà cung cấp). */
  canBuy: boolean;
  isActive: boolean;
  sortOrder: number;
  note: string | null;
  /** Số đối tác đang thuộc loại này. */
  partyCount: number;
  /** Số kỳ phân loại từng dùng loại này (kể cả kỳ cũ): có thì khóa chiều giao dịch và không xóa được. */
  usedCount: number;
};

export type MerchantTypeInput = Partial<Pick<MerchantType, "code" | "name" | "canSell" | "canBuy" | "isActive" | "sortOrder" | "note">>;

export const MERCHANT_TYPES_QK = ["merchantTypes"] as const;

export function useMerchantTypes() {
  return useQuery({
    queryKey: MERCHANT_TYPES_QK,
    queryFn: async () => (await http.get<ApiResponse<MerchantType[]>>("/merchant-types")).data.data ?? [],
    staleTime: 5 * 60_000,
  });
}

/** Chiều giao dịch dạng chữ: "Mua và bán", "Chỉ bán cho họ", "Chỉ mua của họ". */
export const merchantDirection = (type: Pick<MerchantType, "canSell" | "canBuy">) =>
  type.canSell && type.canBuy ? "Mua và bán" : type.canSell ? "Chỉ bán cho họ" : type.canBuy ? "Chỉ mua của họ" : "—";

export function useSaveMerchantType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: MerchantTypeInput }) =>
      id ? (await http.patch<ApiResponse<MerchantType>>(`/merchant-types/${id}`, data)).data : (await http.post<ApiResponse<MerchantType>>("/merchant-types", data)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MERCHANT_TYPES_QK }),
  });
}

export function useDeleteMerchantType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await http.delete<ApiResponse<MerchantType>>(`/merchant-types/${id}`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MERCHANT_TYPES_QK }),
  });
}
