import { apiCall } from "../../shared/lib/api";
import type { ApiResponse } from "../../shared/lib/types";
import type { UpsertPurchaseOrderPayload } from "../purchases/types";
import type {
  ActivePurchaseContractResult,
  CommercialLotListQuery,
  CommercialLotListResult,
  CommercialLotPurchase,
  CommercialLotWithdrawal,
  CommercialLotWithdrawalListQuery,
  CommercialLotWithdrawalListResult,
  CommercialPaymentRequest,
  CreateLotWithdrawalPayload,
} from "./types";

export type DossierKind = "lot" | "retail";
const DOSSIER_ROUTES = {
  upload: ["commercialLots.uploadDossierFiles", "commercialLots.uploadRetailDossierFiles"],
  replace: ["commercialLots.replaceDossierFile", "commercialLots.replaceRetailDossierFile"],
  delete: ["commercialLots.deleteDossierFile", "commercialLots.deleteRetailDossierFile"],
  update: ["commercialLots.updateDossierItem", "commercialLots.updateRetailDossierItem"],
} as const;
const dossierRoute = (action: keyof typeof DOSSIER_ROUTES, kind: DossierKind) => DOSSIER_ROUTES[action][kind === "lot" ? 0 : 1];

const unwrap = <T,>(response: any) =>
  (response.data?.data ?? response.data) as T;

export const CommercialLotsApi = {
  list: (query: CommercialLotListQuery) =>
    apiCall<ApiResponse<CommercialLotListResult>>("commercialLots.list", {
      query,
    }).then(unwrap<CommercialLotListResult>),

  detail: (id: string) =>
    apiCall<ApiResponse<CommercialLotPurchase>>("commercialLots.detail", {
      params: { id },
    }).then(unwrap<CommercialLotPurchase>),

  createOrder: (payload: UpsertPurchaseOrderPayload) =>
    apiCall("purchaseOrders.create", {
      data: { ...payload, orderType: "LOT" },
    }).then(unwrap<any>),

  updateOrder: (id: string, payload: UpsertPurchaseOrderPayload) =>
    apiCall("purchaseOrders.update", { params: { id }, data: { ...payload, orderType: "LOT" } }).then(unwrap<any>),

  updateActualReceived: (id: string, lines: Array<{ purchaseOrderLineId: string; actualReceivedQty: number }>) =>
    apiCall("purchaseOrders.updateActualReceived", { params: { id }, data: { lines } }).then(unwrap<CommercialLotPurchase>),

  approveOrder: (id: string) =>
    apiCall("purchaseOrders.approve", {
      params: { id },
      data: {},
    }).then(unwrap<any>),

  cancelOrder: (id: string) =>
    apiCall("purchaseOrders.cancel", {
      params: { id },
      data: {},
    }).then(unwrap<any>),

  validateContract: (supplierCustomerId: string, orderDate: string) =>
    apiCall<ApiResponse<ActivePurchaseContractResult>>(
      "purchaseOrders.validateContract",
      { query: { supplierCustomerId, orderDate } },
    ).then(unwrap<ActivePurchaseContractResult>),

  listPaymentRequests: () =>
    apiCall<ApiResponse<CommercialPaymentRequest[]>>(
      "commercialPayments.list",
    ).then(unwrap<CommercialPaymentRequest[]>),

  listWithdrawals: (query: CommercialLotWithdrawalListQuery) =>
    apiCall<ApiResponse<CommercialLotWithdrawalListResult>>(
      "commercialLots.listWithdrawals",
      { query },
    ).then(unwrap<CommercialLotWithdrawalListResult>),

  createPaymentRequest: (id: string, data: { supplierInvoiceId?: string; amountVnd?: number; beneficiaryBankAccountId?: string; beneficiaryAccountNo?: string; note?: string }) =>
    apiCall<ApiResponse<any>>("commercialPayments.createPaymentRequest", {
      params: { id },
      data,
    }).then(unwrap<any>),

  paymentAction: (id: string, requestId: string, action: "approve" | "reject" | "bank-verify" | "bank-return", note?: string) =>
    apiCall(`commercialPayments.${action === "bank-verify" ? "bankVerifyPaymentRequest" : action === "bank-return" ? "bankReturnPaymentRequest" : action === "approve" ? "approvePaymentRequest" : "rejectPaymentRequest"}`, { params: { id, requestId }, data: { note } }).then(unwrap<any>),

  resubmitPaymentRequest: (id: string, requestId: string, data: { note?: string; beneficiaryAccountNo?: string }) =>
    apiCall("commercialPayments.resubmitPaymentRequest", { params: { id, requestId }, data }).then(unwrap<any>),

  recordPayment: (id: string, requestId: string, data: any) =>
    apiCall("commercialPayments.recordPayment", { params: { id, requestId }, data }).then(unwrap<any>),

  // Hồ sơ 4 mục: đơn lô và đơn lẻ dùng chung, chỉ khác tiền tố đường dẫn.
  uploadDossierFiles: (orderId: string, itemNo: number, files: File[], kind: DossierKind = "lot") => {
    const data = new FormData();
    files.forEach((file) => data.append("files", file));
    return apiCall<ApiResponse<any>>(dossierRoute("upload", kind), { params: { orderId, itemNo: String(itemNo) }, data }).then(unwrap<any>);
  },

  replaceDossierFile: (orderId: string, fileId: string, file: File, kind: DossierKind = "lot") => {
    const data = new FormData();
    data.append("file", file);
    return apiCall<ApiResponse<any>>(dossierRoute("replace", kind), { params: { orderId, fileId }, data }).then(unwrap<any>);
  },

  deleteDossierFile: (orderId: string, fileId: string, kind: DossierKind = "lot") =>
    apiCall<ApiResponse<any>>(dossierRoute("delete", kind), { params: { orderId, fileId } }).then(unwrap<any>),

  updateDossierItem: (orderId: string, itemNo: number, data: { hasPhoto?: boolean; hasOriginal?: boolean; bothSigned?: boolean }, kind: DossierKind = "lot") =>
    apiCall<ApiResponse<any>>(dossierRoute("update", kind), { params: { orderId, itemNo: String(itemNo) }, data }).then(unwrap<any>),

  createWithdrawal: (id: string, payload: CreateLotWithdrawalPayload) =>
    apiCall<ApiResponse<CommercialLotWithdrawal>>(
      "commercialLots.createWithdrawal",
      { params: { id }, data: payload },
    ).then(unwrap<CommercialLotWithdrawal>),

  confirmWithdrawal: (id: string, withdrawalId: string) =>
    apiCall<ApiResponse<CommercialLotPurchase>>(
      "commercialLots.confirmWithdrawal",
      { params: { id, withdrawalId }, data: {} },
    ).then(unwrap<CommercialLotPurchase>),

  cancelWithdrawal: (id: string, withdrawalId: string) =>
    apiCall<ApiResponse<CommercialLotPurchase>>(
      "commercialLots.cancelWithdrawal",
      { params: { id, withdrawalId }, data: {} },
    ).then(unwrap<CommercialLotPurchase>),
};
