import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GoodsOriginsApi } from "./api";
import type { UpsertGoodsOriginPayload } from "./types";

const qk = { all: ["goods-origins"] as const };

export function useGoodsOrigins() {
  return useQuery({ queryKey: qk.all, queryFn: GoodsOriginsApi.list, staleTime: 60_000 });
}

/** Lựa chọn cho ô "Nguồn gốc hàng hóa": "MÃ - Tên". */
export function useGoodsOriginOptions() {
  const query = useGoodsOrigins();
  const options = useMemo(
    () => (query.data ?? []).map((item) => ({ value: item.id, label: `${item.code} - ${item.name}` })),
    [query.data],
  );
  return { options, items: query.data ?? [], loading: query.isLoading };
}

export function useSaveGoodsOrigin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: UpsertGoodsOriginPayload }) =>
      id ? GoodsOriginsApi.update(id, data) : GoodsOriginsApi.create(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.all }),
  });
}

export function useDeleteGoodsOrigin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => GoodsOriginsApi.delete(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.all }),
  });
}
