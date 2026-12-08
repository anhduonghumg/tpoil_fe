// src/shared/hooks/useContractTypeOptions.ts
import { useQuery } from "@tanstack/react-query";
import { apiCall } from "../lib/api";
import type { ApiResponse } from "../lib/types";

export type ContractTypeOption = { id: string; code: string; name: string };

export function useContractTypeOptions(activeOnly = true) {
  return useQuery({
    queryKey: ["lookups", "contractTypes", { activeOnly }],
    queryFn: async () => {
      const res = await apiCall<ApiResponse<ContractTypeOption[]>>(
        "lookups.contractTypes",
        {
          query: { activeOnly },
        }
      );
      // Backend bọc kết quả trong data.
      return res.data?.data ?? [];
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}
