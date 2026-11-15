import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify, notifyApiError } from "../../shared/lib/notification";
import { extractApiError } from "../../shared/lib/httpError";
import { apiCall } from "../../shared/lib/api";
import { APP_BOOTSTRAP_QUERY_KEY } from "../app/hooks";
import { TermPurchaseOrdersApi } from "./api";
import { operationsApi } from "../operations/api";
import type {
  CreateTermGoodsReceiptPayload,
  CreateTermLogisticsCostPayload,
  CreateTermPricingPayload,
  TermBossSheetPayload,
  CreateTermPurchaseOrderPayload,
  CreateTermShipmentPayload,
  GenerateTermOrderDocumentPayload,
  TermPurchaseOrderListQuery,
  UpdateTermGoodsReceiptPayload,
  UpdateTermLogisticsCostPayload,
  UpdateTermShipmentPayload,
} from "./types";

const qk = {
  root: ["purchase-terms"] as const,
  list: (q: TermPurchaseOrderListQuery) => ["term-purchase-orders", "list", q] as const,
  detail: (id?: string) => ["purchase-terms", "detail", id] as const,
};

function invalidateTerm(qc: ReturnType<typeof useQueryClient>, id?: string) {
  qc.invalidateQueries({ queryKey: qk.root });
  qc.invalidateQueries({ queryKey: ["term-purchase-orders"] });
  qc.invalidateQueries({ queryKey: ["purchase-orders"] });
  qc.invalidateQueries({ queryKey: APP_BOOTSTRAP_QUERY_KEY });
  if (id) qc.invalidateQueries({ queryKey: qk.detail(id) });
}

export function useTermPurchaseOrderList(q: TermPurchaseOrderListQuery) {
  return useQuery({
    queryKey: qk.list(q),
    queryFn: () => TermPurchaseOrdersApi.list(q),
  });
}

export function useCreateTermPurchaseOrder() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateTermPurchaseOrderPayload) => TermPurchaseOrdersApi.create(data),
    onSuccess: () => {
      invalidateTerm(qc);
      notify.success("Đã tạo đơn mua kỳ hạn");
    },
    onError: (e: any) => notifyApiError(e, "Tạo đơn mua kỳ hạn thất bại"),
  });
}

export function useTermPurchaseOrderDetail(id?: string) {
  return useQuery({
    queryKey: qk.detail(id),
    queryFn: () => TermPurchaseOrdersApi.detail(id!),
    enabled: !!id,
  });
}

export function useValidateTermPurchaseContract(params?: {
  supplierCustomerId?: string;
  orderDate?: string;
}) {
  return useQuery({
    queryKey: ["purchase-terms", "validate-contract", params],
    queryFn: () =>
      TermPurchaseOrdersApi.validateContract({
        supplierCustomerId: params!.supplierCustomerId!,
        orderDate: params?.orderDate,
      }),
    enabled: !!params?.supplierCustomerId,
  });
}

export function useCompleteTermPurchaseOrder() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => TermPurchaseOrdersApi.complete(id),
    onSuccess: (_, id) => {
      invalidateTerm(qc, id);
      notify.success("Đã hoàn tất đơn mua kỳ hạn");
    },
    onError: (e: any) => notifyApiError(e, "Hoàn tất đơn mua kỳ hạn thất bại"),
  });
}

export function useCreateTermReceipt(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateTermGoodsReceiptPayload) =>
      TermPurchaseOrdersApi.createReceipt(orderId!, data),
    onSuccess: (receipt: any) => {
      invalidateTerm(qc, orderId);
      if (receipt?.attachmentWarning) notify.warning(receipt.attachmentWarning, { duration: 8 });
      else notify.success("Đã tạo phiếu nhận hàng");
    },
    onError: (e: any) => notifyApiError(e, "Tạo phiếu nhận hàng thất bại"),
  });
}

export function useUpdateTermReceipt(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateTermGoodsReceiptPayload }) =>
      TermPurchaseOrdersApi.updateReceipt(id, data),
    onSuccess: (receipt) => {
      invalidateTerm(qc, orderId);
      qc.invalidateQueries({ queryKey: ["receipt-adjustment-queue"] });
      notify.success(receipt?.adjustmentRequests?.[0]?.status === "PENDING" ? "Đã cập nhật giao nhận và gửi kho duyệt tồn. Mua hàng tiếp tục xử lý hồ sơ." : "Đã cập nhật phiếu nhận hàng");
    },
    onError: (e: any) => notifyApiError(e, "Cập nhật phiếu nhận hàng thất bại"),
  });
}

export function useVoidTermReceipt(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => TermPurchaseOrdersApi.voidReceipt(id),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã hủy phiếu nhận hàng");
    },
    onError: (e: any) => notifyApiError(e, "Hủy phiếu nhận hàng thất bại"),
  });
}

export function useRequestTermReceiptStockIn(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => TermPurchaseOrdersApi.requestReceiptStockIn(id),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã gửi yêu cầu nhập kho, kho sẽ nhận thông báo");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Gửi yêu cầu nhập kho thất bại"),
  });
}

export function useConfirmTermReceipt(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => TermPurchaseOrdersApi.confirmReceipt(id),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã xác nhận giao nhận. Bấm Yêu cầu nhập kho để gửi kho nhập hàng.");
    },
    onError: (e: any) => notifyApiError(e, "Xác nhận phiếu nhận hàng thất bại"),
  });
}

export function useCreateTermEstimatePricing(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateTermPricingPayload) =>
      TermPurchaseOrdersApi.createEstimatePricing(orderId!, data),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã lập bảng giá tạm tính");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Lập bảng giá tạm tính thất bại"),
  });
}

export function useCreateTermBillNormalizePricing(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateTermPricingPayload) =>
      TermPurchaseOrdersApi.createBillNormalizePricing(orderId!, data),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã lập bảng xuất hóa đơn");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Lập bảng xuất hóa đơn thất bại"),
  });
}

export function useCreateTermFinalPricing(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateTermPricingPayload) =>
      TermPurchaseOrdersApi.createFinalPricing(orderId!, data),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã lập bảng giá chính thức");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Lập bảng giá chính thức thất bại"),
  });
}

export function useCreateTermBossSheetPricing(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data: TermBossSheetPayload) =>
      TermPurchaseOrdersApi.createBossSheetPricing(orderId!, data),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã lưu bảng sếp");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Lưu bảng sếp thất bại"),
  });
}

export function useGenerateTermOrderDocument(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data?: GenerateTermOrderDocumentPayload) => TermPurchaseOrdersApi.generateOrderDocument(orderId!, data),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã sinh đơn đặt hàng");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Sinh đơn đặt hàng thất bại"),
  });
}

export function usePrintTermOrderDocuments() {
  return useMutation({
    mutationFn: (data: { ids: string[]; autoGenerate?: boolean; documentOptions?: GenerateTermOrderDocumentPayload }) =>
      TermPurchaseOrdersApi.printOrderDocuments(data),
    onError: (e: any) => notify.error(extractApiError(e).message || "Lấy dữ liệu in đơn đặt hàng thất bại"),
  });
}

export function useCreateTermPaymentRequest(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data?: Record<string, unknown>) => TermPurchaseOrdersApi.createPaymentRequest(orderId!, data),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã lập đề nghị thanh toán");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Lập đề nghị thanh toán thất bại"),
  });
}

/** Mua hàng gửi lại đề nghị bị ngân hàng trả lại / giám đốc từ chối: quay về bước ngân hàng lập kế hoạch. */
export function useResubmitTermPaymentRequest(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ requestId, note, amountVnd }: { requestId: string; note?: string; amountVnd?: number }) =>
      apiCall("paymentPlans.resubmit", { params: { requestId }, data: { note, amountVnd } }),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã gửi lại đề nghị thanh toán cho ngân hàng");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Gửi lại đề nghị thất bại"),
  });
}

export function useCreateTermBankInstruction(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: () => TermPurchaseOrdersApi.createBankInstruction(orderId!),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã lập ủy nhiệm chi");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Lập ủy nhiệm chi thất bại"),
  });
}

export function useMatchTermBankInstruction(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (instructionId: string) => TermPurchaseOrdersApi.matchBankInstruction(orderId!, instructionId),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã đối chiếu giao dịch ngân hàng");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Đối chiếu giao dịch ngân hàng thất bại"),
  });
}

export function useCreateTermSettlementAdjustment(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: () => TermPurchaseOrdersApi.createSettlementAdjustment(orderId!),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã tính phiếu quyết toán — kiểm tra rồi bấm Chốt");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Lập quyết toán thất bại"),
  });
}

/** Bộ hồ sơ TERM: đính kèm / xóa file của một mục, đánh dấu photo / gốc / đủ dấu 2 bên. */
export function useTermDossier(orderId?: string) {
  const qc = useQueryClient();
  const refresh = () => invalidateTerm(qc, orderId);
  const fail = (fallback: string) => (e: any) => notify.error(extractApiError(e).message || fallback);
  const upload = useMutation({
    mutationFn: (args: { itemNo: number; files: File[]; note?: string }) =>
      TermPurchaseOrdersApi.uploadDossierFiles(orderId!, args.itemNo, args.files, args.note),
    onSuccess: () => {
      refresh();
      notify.success("Đã đính kèm file");
    },
    onError: fail("Đính kèm file thất bại"),
  });
  const remove = useMutation({
    mutationFn: (fileId: string) => TermPurchaseOrdersApi.deleteDossierFile(orderId!, fileId),
    onSuccess: () => {
      refresh();
      notify.success("Đã xóa file");
    },
    onError: fail("Xóa file thất bại"),
  });
  const replace = useMutation({
    mutationFn: (args: { fileId: string; file: File }) => TermPurchaseOrdersApi.replaceDossierFile(orderId!, args.fileId, args.file),
    onSuccess: () => {
      refresh();
      notify.success("Đã thay file");
    },
    onError: fail("Thay file thất bại"),
  });
  const update = useMutation({
    mutationFn: (args: { itemNo: number; hasPhoto?: boolean; hasOriginal?: boolean; bothSigned?: boolean; note?: string }) => {
      const { itemNo, ...data } = args;
      return TermPurchaseOrdersApi.updateDossierItem(orderId!, itemNo, data);
    },
    onSuccess: refresh,
    onError: fail("Cập nhật hồ sơ thất bại"),
  });
  // File chứng từ của phiếu giao nhận (hiện ở mục 6 và 10).
  const replaceReceipt = useMutation({
    mutationFn: (args: { receiptId: string; file: File }) => TermPurchaseOrdersApi.replaceReceiptFile(args.receiptId, args.file),
    onSuccess: () => {
      refresh();
      notify.success("Đã thay file chứng từ");
    },
    onError: fail("Thay file thất bại"),
  });
  const removeReceipt = useMutation({
    mutationFn: (receiptId: string) => TermPurchaseOrdersApi.removeReceiptFile(receiptId),
    onSuccess: () => {
      refresh();
      notify.success("Đã xóa file chứng từ");
    },
    onError: fail("Xóa file thất bại"),
  });
  return { upload, remove, replace, update, replaceReceipt, removeReceipt };
}

/** Lấy lại chi phí (cước theo bill, bảo hiểm, giám định, đại lý) từ các lệnh thuê tàu đã xác nhận. */
export function useSyncCharterCosts(orderId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (charterIds: string[]) => {
      for (const id of charterIds) await operationsApi.postTermCosts(id);
    },
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã cập nhật chi phí từ lệnh thuê tàu");
    },
    onError: (e: any) => notify.error(extractApiError(e).message || "Cập nhật chi phí thất bại"),
  });
}

/** Các thao tác trên phiếu quyết toán: chốt, hủy, ghi nhận / bỏ ghi nhận NCC hoàn tiền. */
export function useTermSettlementActions(orderId?: string) {
  const qc = useQueryClient();
  const done = (text: string) => () => {
    invalidateTerm(qc, orderId);
    notify.success(text);
  };
  const fail = (fallback: string) => (e: any) => notify.error(extractApiError(e).message || fallback);
  const confirm = useMutation({
    mutationFn: (id: string) => TermPurchaseOrdersApi.confirmSettlement(orderId!, id),
    onSuccess: done("Đã chốt quyết toán"),
    onError: fail("Chốt quyết toán thất bại"),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => TermPurchaseOrdersApi.cancelSettlement(orderId!, id),
    onSuccess: done("Đã hủy phiếu quyết toán"),
    onError: fail("Hủy phiếu thất bại"),
  });
  const recordRefund = useMutation({
    mutationFn: (args: { id: string; bankTransactionId?: string; receivedAt?: string; amountVnd?: number; note?: string }) => {
      const { id, ...data } = args;
      return TermPurchaseOrdersApi.recordSettlementRefund(orderId!, id, data);
    },
    onSuccess: done("Đã ghi nhận NCC hoàn tiền"),
    onError: fail("Ghi nhận hoàn tiền thất bại"),
  });
  const undoRefund = useMutation({
    mutationFn: (id: string) => TermPurchaseOrdersApi.undoSettlementRefund(orderId!, id),
    onSuccess: done("Đã bỏ ghi nhận hoàn tiền"),
    onError: fail("Bỏ ghi nhận thất bại"),
  });
  return { confirm, cancel, recordRefund, undoRefund };
}

export function useFetchVcbFxRate() {
  return useMutation({
    mutationFn: (params?: { date?: string; currencyCode?: string }) =>
      TermPurchaseOrdersApi.getVcbFxRate(params),
  });
}

export function useFetchEnvironmentTax() {
  return useMutation({
    mutationFn: (params: { productId: string; date: string }) =>
      TermPurchaseOrdersApi.getEnvironmentTax(params),
  });
}

export function useCreateTermShipment(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateTermShipmentPayload) =>
      TermPurchaseOrdersApi.createShipment(orderId!, data),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã tạo chuyến vận chuyển");
    },
    onError: (e: any) => notifyApiError(e, "Tạo chuyến vận chuyển thất bại"),
  });
}

export function useUpdateTermShipment(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (args: { shipmentId: string; data: UpdateTermShipmentPayload }) =>
      TermPurchaseOrdersApi.updateShipment(orderId!, args.shipmentId, args.data),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã cập nhật chuyến vận chuyển");
    },
    onError: (e: any) => notifyApiError(e, "Cập nhật chuyến vận chuyển thất bại"),
  });
}

export function useDeleteTermShipment(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (shipmentId: string) => TermPurchaseOrdersApi.deleteShipment(orderId!, shipmentId),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã xóa chuyến vận chuyển");
    },
    onError: (e: any) => notifyApiError(e, "Xóa chuyến vận chuyển thất bại"),
  });
}

export function useCreateTermLogisticsCost(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateTermLogisticsCostPayload) =>
      TermPurchaseOrdersApi.createLogisticsCost(orderId!, data),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã tạo chi phí logistics");
    },
    onError: (e: any) => notifyApiError(e, "Tạo chi phí logistics thất bại"),
  });
}

export function useUpdateTermLogisticsCost(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (args: { costId: string; data: UpdateTermLogisticsCostPayload }) =>
      TermPurchaseOrdersApi.updateLogisticsCost(orderId!, args.costId, args.data),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã cập nhật chi phí logistics");
    },
    onError: (e: any) => notifyApiError(e, "Cập nhật chi phí logistics thất bại"),
  });
}

export function useDeleteTermLogisticsCost(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (costId: string) => TermPurchaseOrdersApi.deleteLogisticsCost(orderId!, costId),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã xóa chi phí logistics");
    },
    onError: (e: any) => notifyApiError(e, "Xóa chi phí logistics thất bại"),
  });
}

export function useConfirmTermLogisticsCost(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (costId: string) => TermPurchaseOrdersApi.confirmLogisticsCost(orderId!, costId),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã xác nhận chi phí logistics");
    },
    onError: (e: any) => notifyApiError(e, "Xác nhận chi phí logistics thất bại"),
  });
}

export function useVoidTermLogisticsCost(orderId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (costId: string) => TermPurchaseOrdersApi.voidLogisticsCost(orderId!, costId),
    onSuccess: () => {
      invalidateTerm(qc, orderId);
      notify.success("Đã hủy chi phí logistics");
    },
    onError: (e: any) => notifyApiError(e, "Hủy chi phí logistics thất bại"),
  });
}
