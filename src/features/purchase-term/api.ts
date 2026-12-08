import { apiCall } from "../../shared/lib/api";
import { ApiResponse } from "../../shared/lib/types";
import type {
  TermRefundCandidate,
  CreateTermGoodsReceiptPayload,
  CreateTermLogisticsCostPayload,
  CreateTermPricingPayload,
  TermBossSheetPayload,
  CreateTermPricingResult,
  CreateTermPurchaseOrderPayload,
  CreateTermShipmentPayload,
  CreateTermPurchaseOrderResult,
  GenerateTermOrderDocumentPayload,
  TermOrderDocumentPreview,
  PrintTermOrderDocumentsResult,
  TermOrderDocument,
  TermGoodsReceipt,
  TermReceiptAttachment,
  ReceiptAdjustmentRequest,
  TermLogisticsCost,
  TermPurchaseOrderDetail,
  TermShipment,
  TermPurchaseOrderListQuery,
  TermPurchaseOrderListResult,
  UpdateTermGoodsReceiptPayload,
  UpdateTermLogisticsCostPayload,
  UpdateTermShipmentPayload,
  ValidateTermContractResult,
} from "./types";

export const TermPurchaseOrdersApi = {
  list: (query: TermPurchaseOrderListQuery) =>
    apiCall<ApiResponse<TermPurchaseOrderListResult>>("purchaseTerm.list", {
      query,
    }).then((r) => r.data!.data),

  create: (data: CreateTermPurchaseOrderPayload) =>
    apiCall<ApiResponse<CreateTermPurchaseOrderResult>>("purchaseTerm.create", {
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  detail: (id: string) =>
    apiCall<ApiResponse<TermPurchaseOrderDetail>>("purchaseTerm.detail", {
      params: { id },
    }).then((r) => (r.data!.data ?? r.data) as any),

  complete: (id: string) =>
    apiCall<ApiResponse<TermPurchaseOrderDetail>>("purchaseTerm.complete", {
      params: { id },
    }).then((r) => (r.data!.data ?? r.data) as any),

  validateContract: (query: { supplierCustomerId: string; orderDate?: string }) =>
    apiCall<ApiResponse<ValidateTermContractResult>>(
      "purchaseTerm.validateContract",
      { query },
    ).then((r) => (r.data!.data ?? r.data) as any),

  receipts: (orderId: string) =>
    apiCall<ApiResponse<TermGoodsReceipt[]>>("purchaseTerm.receipts", {
      params: { orderId },
    }).then((r) => (r.data!.data ?? r.data) as any),

  createReceipt: (orderId: string, data: CreateTermGoodsReceiptPayload) => {
    const files = [...(data.sourceFiles ?? []), ...(data.sourceFile ? [data.sourceFile] : [])].slice(0, 3);
    if (files.length) {
      const form = new FormData();
      Object.entries(data).forEach(([key, value]) => {
        if (value === undefined || value === null || key === "sourceFile" || key === "sourceFiles") return;
        form.append(key, value instanceof File ? value : String(value));
      });
      files.forEach((file) => form.append("files", file));
      return apiCall<ApiResponse<TermGoodsReceipt>>("purchaseTerm.createReceipt", {
        params: { orderId },
        data: form,
      }).then((r) => (r.data!.data ?? r.data) as any);
    }

    const { sourceFile: _file, sourceFiles: _files, ...body } = data;
    return apiCall<ApiResponse<TermGoodsReceipt>>("purchaseTerm.createReceipt", {
      params: { orderId },
      data: body,
    }).then((r) => (r.data!.data ?? r.data) as any);
  },

  updateReceipt: (id: string, data: UpdateTermGoodsReceiptPayload) =>
    apiCall<ApiResponse<TermGoodsReceipt>>("purchaseTerm.updateReceipt", {
      params: { id },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  receiptFiles: (id: string) =>
    apiCall<ApiResponse<TermReceiptAttachment[]>>("purchaseTerm.receiptFiles", { params: { id } })
      .then((r) => (r.data!.data ?? r.data) as TermReceiptAttachment[]),

  addReceiptFiles: (id: string, files: File[]) => {
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    return apiCall<ApiResponse<TermReceiptAttachment[]>>("purchaseTerm.addReceiptFiles", { params: { id }, data: form })
      .then((r) => (r.data!.data ?? r.data) as TermReceiptAttachment[]);
  },

  receiptAdjustmentHistory: (id: string) =>
    apiCall<ApiResponse<ReceiptAdjustmentRequest[]>>("purchaseTerm.receiptAdjustmentHistory", { params: { id } })
      .then((r) => (r.data!.data ?? r.data) as ReceiptAdjustmentRequest[]),

  resubmitReceiptAdjustment: (id: string, reason: string) =>
    apiCall("purchaseTerm.resubmitReceiptAdjustment", { params: { id }, data: { reason } }),

  warehouseReceiptAdjustments: (page = 1) =>
    apiCall<ApiResponse<{ items: ReceiptAdjustmentRequest[]; total: number }>>("purchaseTerm.warehouseReceiptAdjustments", { query: { page, limit: 20 } })
      .then((r) => (r.data!.data ?? r.data) as { items: ReceiptAdjustmentRequest[]; total: number }),

  reviewReceiptAdjustment: (requestId: string, decision: "APPROVE" | "REJECT", note?: string) =>
    apiCall("purchaseTerm.reviewReceiptAdjustment", { params: { requestId }, data: { decision, note } }),

  confirmReceipt: (id: string) =>
    apiCall<ApiResponse<TermGoodsReceipt>>("purchaseTerm.confirmReceipt", {
      params: { id },
    }).then((r) => (r.data!.data ?? r.data) as any),

  /** Phiếu giao nhận xong: gửi sang hàng chờ Nhập kho của kho (bấm lại = nhắc lại). */
  requestReceiptStockIn: (id: string) =>
    apiCall<ApiResponse<TermGoodsReceipt>>("purchaseTerm.requestReceiptStockIn", {
      params: { id },
    }).then((r) => (r.data!.data ?? r.data) as any),

  voidReceipt: (id: string) =>
    apiCall<ApiResponse<TermGoodsReceipt>>("purchaseTerm.voidReceipt", {
      params: { id },
    }).then((r) => (r.data!.data ?? r.data) as any),

  createEstimatePricing: (orderId: string, data: CreateTermPricingPayload) =>
    apiCall<ApiResponse<CreateTermPricingResult>>(
      "purchaseTerm.createEstimatePricing",
      {
        params: { orderId },
        data,
      },
    ).then((r) => (r.data!.data ?? r.data) as any),

  createBillNormalizePricing: (
    orderId: string,
    data: CreateTermPricingPayload,
  ) =>
    apiCall<ApiResponse<CreateTermPricingResult>>(
      "purchaseTerm.createBillNormalizePricing",
      {
        params: { orderId },
        data,
      },
    ).then((r) => (r.data!.data ?? r.data) as any),

  createFinalPricing: (orderId: string, data: CreateTermPricingPayload) =>
    apiCall<ApiResponse<CreateTermPricingResult>>(
      "purchaseTerm.createFinalPricing",
      {
        params: { orderId },
        data,
      },
    ).then((r) => (r.data!.data ?? r.data) as any),

  createBossSheetPricing: (orderId: string, data: TermBossSheetPayload) =>
    apiCall<ApiResponse<CreateTermPricingResult>>(
      "purchaseTerm.createBossSheetPricing",
      {
        params: { orderId },
        data,
      },
    ).then((r) => (r.data!.data ?? r.data) as any),

  importPricingSheet: (file: File) => {
    const data = new FormData();
    data.append("file", file);
    return apiCall<ApiResponse<any>>("purchaseTerm.importPricingSheet", {
      data,
    }).then((r) => (r.data!.data ?? r.data) as any);
  },

  importReceiptDocument: (orderId: string, file: File, template: "TEMPLATE_1" | "TEMPLATE_2") => {
    const data = new FormData();
    data.append("file", file);
    data.append("template", template);
    return apiCall<ApiResponse<any>>("purchaseTerm.importReceiptDocument", {
      params: { orderId },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any);
  },

  /** Xem trước đơn theo mẫu của NCC (không lưu): các mẫu dùng được + câu chữ đã điền. */
  orderDocumentPreview: (orderId: string, data?: GenerateTermOrderDocumentPayload) =>
    apiCall<ApiResponse<TermOrderDocumentPreview>>("purchaseTerm.orderDocumentPreview", { params: { orderId }, data: data ?? {} }).then(
      (r) => (r.data!.data ?? r.data) as unknown as TermOrderDocumentPreview,
    ),

  generateOrderDocument: (orderId: string, data?: GenerateTermOrderDocumentPayload) =>
    apiCall<ApiResponse<TermOrderDocument>>(
      "purchaseTerm.generateOrderDocument",
      {
        params: { orderId },
        data: data ?? {},
      },
    ).then((r) => (r.data!.data ?? r.data) as any),

  orderDocument: (orderId: string) =>
    apiCall<ApiResponse<TermOrderDocument>>("purchaseTerm.orderDocument", {
      params: { orderId },
    }).then((r) => (r.data!.data ?? r.data) as any),

  printOrderDocuments: (data: { ids: string[]; autoGenerate?: boolean; documentOptions?: GenerateTermOrderDocumentPayload }) =>
    apiCall<ApiResponse<PrintTermOrderDocumentsResult>>(
      "purchaseTerm.printOrderDocuments",
      { data },
    ).then((r) => (r.data!.data ?? r.data) as any),

  createPaymentRequest: (orderId: string, data: Record<string, unknown> = {}) =>
    apiCall<ApiResponse<any>>("purchaseTerm.createPaymentRequest", {
      params: { orderId },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  createBankInstruction: (orderId: string, data: Record<string, unknown> = {}) =>
    apiCall<ApiResponse<any>>("purchaseTerm.createBankInstruction", {
      params: { orderId },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  matchBankInstruction: (orderId: string, instructionId: string, data: Record<string, unknown> = {}) =>
    apiCall<ApiResponse<any>>("purchaseTerm.matchBankInstruction", {
      params: { orderId, instructionId },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  createSettlementAdjustment: (orderId: string, data: Record<string, unknown> = {}) =>
    apiCall<ApiResponse<any>>("purchaseTerm.createSettlementAdjustment", {
      params: { orderId },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  uploadDossierFiles: (orderId: string, itemNo: number, files: File[], note?: string) => {
    const data = new FormData();
    files.forEach((file) => data.append("files", file));
    if (note) data.append("note", note);
    return apiCall<ApiResponse<any>>("purchaseTerm.uploadDossierFiles", { params: { orderId, itemNo: String(itemNo) }, data }).then(
      (r) => (r.data!.data ?? r.data) as any,
    );
  },

  replaceDossierFile: (orderId: string, fileId: string, file: File) => {
    const data = new FormData();
    data.append("file", file);
    return apiCall<ApiResponse<any>>("purchaseTerm.replaceDossierFile", { params: { orderId, fileId }, data }).then(
      (r) => (r.data!.data ?? r.data) as any,
    );
  },

  replaceReceiptFile: (receiptId: string, file: File) => {
    const data = new FormData();
    data.append("file", file);
    return apiCall<ApiResponse<any>>("purchaseTerm.replaceReceiptFile", { params: { id: receiptId }, data }).then((r) => (r.data!.data ?? r.data) as any);
  },

  removeReceiptFile: (receiptId: string) =>
    apiCall<ApiResponse<any>>("purchaseTerm.removeReceiptFile", { params: { id: receiptId } }).then((r) => (r.data!.data ?? r.data) as any),

  deleteDossierFile: (orderId: string, fileId: string) =>
    apiCall<ApiResponse<any>>("purchaseTerm.deleteDossierFile", { params: { orderId, fileId } }).then((r) => (r.data!.data ?? r.data) as any),

  updateDossierItem: (orderId: string, itemNo: number, data: { hasPhoto?: boolean; hasOriginal?: boolean; bothSigned?: boolean; note?: string }) =>
    apiCall<ApiResponse<any>>("purchaseTerm.updateDossierItem", { params: { orderId, itemNo: String(itemNo) }, data }).then(
      (r) => (r.data!.data ?? r.data) as any,
    ),

  confirmSettlement: (orderId: string, id: string) =>
    apiCall<ApiResponse<any>>("purchaseTerm.confirmSettlement", { params: { orderId, id }, data: {} }).then(
      (r) => (r.data!.data ?? r.data) as any,
    ),

  cancelSettlement: (orderId: string, id: string) =>
    apiCall<ApiResponse<any>>("purchaseTerm.cancelSettlement", { params: { orderId, id }, data: {} }).then(
      (r) => (r.data!.data ?? r.data) as any,
    ),

  settlementRefundCandidates: (orderId: string, id: string) =>
    apiCall<ApiResponse<TermRefundCandidate[]>>("purchaseTerm.settlementRefundCandidates", { params: { orderId, id } }).then(
      (r) => (r.data!.data ?? r.data) as unknown as TermRefundCandidate[],
    ),

  recordSettlementRefund: (
    orderId: string,
    id: string,
    data: { bankTransactionId?: string; receivedAt?: string; amountVnd?: number; note?: string },
  ) =>
    apiCall<ApiResponse<any>>("purchaseTerm.recordSettlementRefund", { params: { orderId, id }, data }).then(
      (r) => (r.data!.data ?? r.data) as any,
    ),

  undoSettlementRefund: (orderId: string, id: string) =>
    apiCall<ApiResponse<any>>("purchaseTerm.undoSettlementRefund", { params: { orderId, id }, data: {} }).then(
      (r) => (r.data!.data ?? r.data) as any,
    ),

  getVcbFxRate: (params?: { date?: string; currencyCode?: string }) =>
    apiCall<any>("purchaseTerm.getVcbFxRate", { query: params }).then(
      (r) => (r.data!.data ?? r.data) as any,
    ),

  /** `after`: số ngày có giá sau ngày mốc (Bảng sếp: 5 ngày trước, ngày bill, 5 ngày sau). */
  getPlattsAverage: (params: { productId: string; baseDate: string; limit?: number; after?: number }) =>
    apiCall<any>("purchaseTerm.getPlattsAverage", {
      query: params,
    }).then((r) => (r.data!.data ?? r.data) as any),

  getEnvironmentTax: (params: { productId: string; date: string }) =>
    apiCall<any>("purchaseTerm.getEnvironmentTax", {
      query: params,
    }).then((r) => (r.data!.data ?? r.data) as any),

  shipments: (purchaseOrderId: string) =>
    apiCall<ApiResponse<TermShipment[]>>("purchaseTerm.shipments", {
      params: { purchaseOrderId },
    }).then((r) => (r.data!.data ?? r.data) as any),

  createShipment: (purchaseOrderId: string, data: CreateTermShipmentPayload) =>
    apiCall<ApiResponse<TermShipment>>("purchaseTerm.createShipment", {
      params: { purchaseOrderId },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  updateShipment: (
    purchaseOrderId: string,
    shipmentId: string,
    data: UpdateTermShipmentPayload,
  ) =>
    apiCall<ApiResponse<TermShipment>>("purchaseTerm.updateShipment", {
      params: { purchaseOrderId, shipmentId },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  deleteShipment: (purchaseOrderId: string, shipmentId: string) =>
    apiCall<ApiResponse<any>>("purchaseTerm.deleteShipment", {
      params: { purchaseOrderId, shipmentId },
    }).then((r) => (r.data!.data ?? r.data) as any),

  logisticsCosts: (purchaseOrderId: string) =>
    apiCall<ApiResponse<TermLogisticsCost[]>>("purchaseTerm.logisticsCosts", {
      params: { purchaseOrderId },
    }).then((r) => (r.data!.data ?? r.data) as any),

  createLogisticsCost: (
    purchaseOrderId: string,
    data: CreateTermLogisticsCostPayload,
  ) =>
    apiCall<ApiResponse<TermLogisticsCost>>("purchaseTerm.createLogisticsCost", {
      params: { purchaseOrderId },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  updateLogisticsCost: (
    purchaseOrderId: string,
    costId: string,
    data: UpdateTermLogisticsCostPayload,
  ) =>
    apiCall<ApiResponse<TermLogisticsCost>>("purchaseTerm.updateLogisticsCost", {
      params: { purchaseOrderId, costId },
      data,
    }).then((r) => (r.data!.data ?? r.data) as any),

  deleteLogisticsCost: (purchaseOrderId: string, costId: string) =>
    apiCall<ApiResponse<any>>("purchaseTerm.deleteLogisticsCost", {
      params: { purchaseOrderId, costId },
    }).then((r) => (r.data!.data ?? r.data) as any),

  confirmLogisticsCost: (purchaseOrderId: string, costId: string) =>
    apiCall<ApiResponse<TermLogisticsCost>>("purchaseTerm.confirmLogisticsCost", {
      params: { purchaseOrderId, costId },
    }).then((r) => (r.data!.data ?? r.data) as any),

  voidLogisticsCost: (purchaseOrderId: string, costId: string) =>
    apiCall<ApiResponse<TermLogisticsCost>>("purchaseTerm.voidLogisticsCost", {
      params: { purchaseOrderId, costId },
    }).then((r) => (r.data!.data ?? r.data) as any),
};
