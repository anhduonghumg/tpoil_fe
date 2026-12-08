import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SupplierLocationsApi } from "./api";
import type {
  SupplierLocationListQuery,
  CreateSupplierLocationPayload,
  UpdateSupplierLocationPayload,
  BatchUpdateSupplierLocationPayload,
  SaveWarehouseLossRateItem,
} from "./types";

const keys = {
  all: ["supplierLocations"] as const,
  list: (q: SupplierLocationListQuery) =>
    ["supplierLocations", "list", q] as const,
};

/** Thẻ "Kho vận hành" bên màn Đối tác đọc cùng bảng gán, nên đổi ở đây cũng phải làm mới nó. */
const invalidatePartyWarehouses = (qc: ReturnType<typeof useQueryClient>) =>
  qc.invalidateQueries({
    predicate: (query) => query.queryKey[0] === "customers" && query.queryKey[2] === "warehouses",
  });

export function useSupplierLocationList(
  q: SupplierLocationListQuery,
  enabled = true
) {
  return useQuery({
    queryKey: keys.list(q),
    queryFn: () => SupplierLocationsApi.list(q),
    enabled,
    placeholderData: (prev) => prev,
  });
}

export function useCreateSupplierLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateSupplierLocationPayload) =>
      SupplierLocationsApi.create(data),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.all });
      void invalidatePartyWarehouses(qc);
    },
  });
}

export function useUpdateSupplierLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { id: string; data: UpdateSupplierLocationPayload }) =>
      SupplierLocationsApi.update(args.id, args.data),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.all });
    },
  });
}

export function useBatchUpdateSupplierLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: {
      id: string;
      data: BatchUpdateSupplierLocationPayload;
    }) => SupplierLocationsApi.batchUpdate(args.id, args.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.all });
      void invalidatePartyWarehouses(qc);
    },
  });
}

export function useDeactivateSupplierLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => SupplierLocationsApi.deactivate(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.all });
    },
  });
}

export function useActivateSupplierLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => SupplierLocationsApi.activate(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.all });
    },
  });
}

const lossRateKey = ["supplierLocations", "lossRates"] as const;

/** Bảng tỷ lệ hao hụt rút hàng theo kho (dầu/xăng). */
export function useWarehouseLossRates(enabled = true) {
  return useQuery({
    queryKey: lossRateKey,
    queryFn: () => SupplierLocationsApi.lossRates(),
    enabled,
  });
}

export function useSaveWarehouseLossRates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: SaveWarehouseLossRateItem[]) => SupplierLocationsApi.saveLossRates(items),
    onSuccess: (rows) => qc.setQueryData(lossRateKey, rows),
  });
}
