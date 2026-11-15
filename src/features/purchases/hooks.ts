// features/purchases/hooks.ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PurchasesApi } from "./api";
import type {
  PriceRegionOption,
  PurchaseOrderListQuery,
  SupplierLocationOption,
  UpsertPurchaseOrderPayload,
  UUID,
} from "./types";
import { notify } from "../../shared/lib/notification";
import type { RetailPurchaseListQuery } from "./retail-detail.types";

export const usePurchaseOrderList = (params: PurchaseOrderListQuery) =>
  useQuery({
    queryKey: ["purchaseOrders", "list", params],
    queryFn: () => PurchasesApi.listPO(params),
  });

export const usePurchaseOrderDetail = (id?: string) =>
  useQuery({
    queryKey: ["purchaseOrders", "detail", id],
    queryFn: () => PurchasesApi.detailPO(id!),
    enabled: !!id,
  });

export const useCreatePurchaseOrder = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpsertPurchaseOrderPayload) =>
      PurchasesApi.createPO(payload),
    onSuccess: () => {
      notify.success("Đã tạo đơn mua hàng");
      qc.invalidateQueries({ queryKey: ["purchaseOrders", "list"] });
    },
  });
};

export const useRetailPurchaseList = (query: RetailPurchaseListQuery) =>
  useQuery({
    queryKey: ["purchaseOrders", "retail-list", query],
    queryFn: () => PurchasesApi.retailList(query),
  });

export const useRetailPurchaseDetail = (id?: string) =>
  useQuery({
    queryKey: ["purchaseOrders", "retail-detail", id],
    queryFn: () => PurchasesApi.retailDetail(id!),
    enabled: !!id,
    // Màn chi tiết tự xử lý lỗi: id có thể là đơn TERM / đơn lô (link cũ) và sẽ được chuyển màn.
    retry: (count, error: any) => error?.response?.status !== 404 && count < 3,
    meta: { silentError: true },
  });

export const useUpdatePurchaseOrder = (id?: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpsertPurchaseOrderPayload) =>
      PurchasesApi.updatePO(id!, payload),
    onSuccess: () => {
      notify.success("Đã cập nhật đơn mua hàng");
      qc.invalidateQueries({ queryKey: ["purchaseOrders"] });
    },
  });
};

export const useActivePurchaseContract = (
  supplierCustomerId?: string,
  orderDate?: string,
) =>
  useQuery({
    queryKey: ["purchaseOrders", "contract", supplierCustomerId, orderDate],
    queryFn: () => PurchasesApi.validateContract(supplierCustomerId!, orderDate!),
    enabled: Boolean(supplierCustomerId && orderDate),
    retry: false,
    meta: { errorTitle: "Chưa kiểm tra được hợp đồng nhà cung cấp" },
  });

export const useApprovePurchaseOrder = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => PurchasesApi.approvePO(id),
    onSuccess: (_, id) => {
      notify.success("Đã duyệt đơn");
      qc.invalidateQueries({ queryKey: ["purchaseOrders", "detail", id] });
      qc.invalidateQueries({ queryKey: ["purchaseOrders", "list"] });
      // Màn mua lẻ đọc trạng thái + việc tiếp theo; hộp việc tính lại sau thao tác vài trăm ms nên tải lại thêm lần nữa.
      qc.invalidateQueries({ queryKey: ["purchaseOrders", "retail-list"] });
      qc.invalidateQueries({ queryKey: ["purchaseOrders", "retail-detail", id] });
      setTimeout(() => qc.invalidateQueries({ queryKey: ["purchaseOrders"] }), 1500);
    },
  });
};

export const usePriceRegionsSelect = (keyword: string) =>
  useQuery<PriceRegionOption[]>({
    queryKey: ["priceRegions", "select", keyword],
    queryFn: () => PurchasesApi.regionsSelect(keyword),
    staleTime: 24 * 60 * 60 * 1000,
  });

// export const useCancelPurchaseOrder = () => {
//   const qc = useQueryClient();
//   return useMutation({
//     mutationKey: ["purchaseOrders", "cancel"],
//     mutationFn: (id: string) => PurchasesApi.cancelPO(id),
//     onSuccess: async (_res, id) => {
//       await qc.invalidateQueries({ queryKey: ["purchaseOrders", "list"] });
//       await qc.invalidateQueries({
//         queryKey: ["purchaseOrders", "detail", id],
//       });
//       notify.success("Đã huỷ đơn");
//     },
//     onError: () => notify.error("Không huỷ được đơn"),
//   });
// };

export const useCancelPurchaseOrder = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["purchaseOrders", "cancel"],
    mutationFn: (id: string) => PurchasesApi.cancelPO(id),
    onSuccess: async (_res, id) => {
      await qc.invalidateQueries({ queryKey: ["purchaseOrders", "list"] });
      await qc.invalidateQueries({
        queryKey: ["purchaseOrders", "detail", id],
      });
      notify.success("Đã huỷ đơn");
    },
    onError: () => notify.error("Không huỷ được đơn"),
  });
};

/** All operational warehouses, for screens that pick one before a supplier is known. */
export const useWarehouseSelect = (keyword: string = "") =>
  useQuery<SupplierLocationOption[]>({
    queryKey: ["supplierLocations", "select", "all", keyword],
    queryFn: () => PurchasesApi.supplierLocationsSelect({ keyword, isActive: true, limit: 50 }),
    staleTime: 5 * 60 * 1000,
  });

export const useSupplierLocationsSelect = (
  supplierCustomerId?: string,
  keyword: string = "",
) =>
  useQuery<SupplierLocationOption[]>({
    queryKey: ["supplierLocations", "select", supplierCustomerId, keyword],
    enabled: !!supplierCustomerId,
    queryFn: () =>
      PurchasesApi.supplierLocationsSelect({
        supplierCustomerId: supplierCustomerId!,
        keyword,
        isActive: true,
      }),
    staleTime: 5 * 60 * 1000,
  });

export const useCreateGoodsReceipt = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: any) => PurchasesApi.createGoodsReceiptRequest(payload),
    onSuccess: (_res, payload) => {
      qc.invalidateQueries({
        queryKey: ["purchaseOrders", "detail", payload.purchaseOrderId],
      });
      qc.invalidateQueries({ queryKey: ["purchaseOrders", "list"] });
      qc.invalidateQueries({ queryKey: ["inventory-receipts"] });
    },
  });
};

export const supplierInvoiceKeys = {
  all: ["supplierInvoices"] as const,
  detail: (id?: string) => ["supplierInvoices", "detail", id] as const,
  importPdfResult: (runId?: string) =>
    ["supplierInvoices", "importPdfResult", runId] as const,
};

export function useImportSupplierInvoicePdf() {
  return useMutation({
    mutationFn: (formData: FormData) =>
      PurchasesApi.importSupplierInvoicePdf(formData),
  });
}

export function useSupplierInvoiceImportPdfResult(runId?: string) {
  return useQuery({
    queryKey: supplierInvoiceKeys.importPdfResult(runId),
    queryFn: () => PurchasesApi.getSupplierInvoiceImportPdfResult(runId!),
    enabled: !!runId,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (!status) return false;
      return status === "QUEUED" || status === "PROCESSING" ? 1500 : false;
    },
  });
}

export function useCreateSupplierInvoice() {
  return useMutation({
    mutationFn: PurchasesApi.createSupplierInvoice,
  });
}

export function useSupplierInvoiceDetail(id?: string) {
  return useQuery({
    queryKey: supplierInvoiceKeys.detail(id),
    queryFn: () => PurchasesApi.getSupplierInvoiceDetail(id!),
    enabled: !!id,
  });
}

/**
 * Sau khi đổi hóa đơn: làm mới chi tiết hóa đơn, đơn mua (lô / lẻ / chung) và hộp việc,
 * để hồ sơ đơn, số lượng có hóa đơn và công nợ cập nhật cùng lúc.
 */
export function useInvalidateSupplierInvoice() {
  const qc = useQueryClient();
  return () => {
    // Hộp việc tính lại sau thao tác vài trăm ms: tải lại lần nữa để "việc tiếp theo" kịp đổi.
    setTimeout(() => qc.invalidateQueries({ queryKey: ["workflow"] }), 1500);
    return Promise.all([
      qc.invalidateQueries({ queryKey: supplierInvoiceKeys.all }),
      qc.invalidateQueries({ queryKey: ["commercial-lots"] }),
      qc.invalidateQueries({ queryKey: ["purchaseOrders"] }),
      qc.invalidateQueries({ queryKey: ["workflow"] }),
    ]);
  };
}

export function useUpdateSupplierInvoice() {
  const refresh = useInvalidateSupplierInvoice();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof PurchasesApi.updateSupplierInvoice>[1] }) =>
      PurchasesApi.updateSupplierInvoice(id, payload),
    onSuccess: () => refresh(),
  });
}

export function useDeleteSupplierInvoice() {
  const refresh = useInvalidateSupplierInvoice();
  return useMutation({
    mutationFn: (id: string) => PurchasesApi.deleteSupplierInvoice(id),
    onSuccess: () => refresh(),
  });
}

export function useUnpostSupplierInvoice() {
  const refresh = useInvalidateSupplierInvoice();
  return useMutation({
    mutationFn: (id: string) => PurchasesApi.unpostSupplierInvoice(id),
    onSuccess: () => refresh(),
  });
}

export function usePostSupplierInvoice() {
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload?: { note?: string };
    }) => PurchasesApi.postSupplierInvoice(id, payload),
  });
}

export function usePurchaseOrderPrintBatch() {
  return useMutation({
    mutationFn: (ids: UUID[]) => PurchasesApi.printBatch(ids),
  });
}

export function usePurchaseOrderPrintBatchStatus() {
  return useMutation({
    mutationFn: (runId: UUID) => PurchasesApi.getPrintBatchStatus(runId),
  });
}

export const useApproveManyPurchaseOrders = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => PurchasesApi.approveManyPO(ids),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["purchaseOrders", "list"] });

      if (res.failed.length === 0) {
        notify.success(`Đã duyệt ${res.successIds.length} đơn`);
      } else if (res.successIds.length > 0) {
        notify.success(
          `Đã duyệt ${res.successIds.length} đơn, lỗi ${res.failed.length} đơn`,
        );
      } else {
        notify.error("Không duyệt được đơn nào");
      }
    },
    onError: () => notify.error("Duyệt hàng loạt thất bại"),
  });
};

export const useCancelManyPurchaseOrders = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => PurchasesApi.cancelManyPO(ids),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["purchaseOrders", "list"] });

      if (res.failed.length === 0) {
        notify.success(`Đã hủy ${res.successIds.length} đơn`);
      } else if (res.successIds.length > 0) {
        notify.success(
          `Đã hủy ${res.successIds.length} đơn, lỗi ${res.failed.length} đơn`,
        );
      } else {
        notify.error("Không hủy được đơn nào");
      }
    },
    onError: () => notify.error("Hủy hàng loạt thất bại"),
  });
};

export const usePurchaseOrderTabCounts = (params: PurchaseOrderListQuery) => {
  return useQuery({
    queryKey: ["purchaseOrders", "tabCounts", params],
    queryFn: () => PurchasesApi.getTabCounts(params),
  });
};
