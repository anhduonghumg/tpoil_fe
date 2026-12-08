import { apiCall } from "../../shared/lib/api";
import type {
  GoodsReceiptIssueMode,
  InventoryReceipt,
  InventoryReceiptListQuery,
  StockCardQuery,
  StockCardResult,
} from "./types";

const unwrap = <T,>(response: any) =>
  (response.data?.data ?? response.data) as T;

export const InventoryReceiptsApi = {
  list: (query: InventoryReceiptListQuery) =>
    apiCall("goodsReceipts.list", { query }).then(
      unwrap<{ items: InventoryReceipt[]; total: number; page: number; limit: number }>,
    ),
  detail: (id: string) =>
    apiCall("goodsReceipts.detail", { params: { id } }).then(unwrap<InventoryReceipt>),
  stockCard: (query: StockCardQuery) =>
    apiCall("goodsReceipts.stockCard", { query }).then(unwrap<StockCardResult>),
  confirm: (id: string, issueMode?: GoodsReceiptIssueMode) =>
    apiCall("goodsReceipts.confirm", { params: { id }, data: issueMode ? { issueMode } : {} }).then(
      unwrap<{ receipt: InventoryReceipt }>,
    ),
  /** Mở xuất cả phiếu: hàng TERM "được bán, chưa được xuất" thành khả dụng. */
  releaseIssue: (id: string) =>
    apiCall("goodsReceipts.releaseIssue", { params: { id }, data: {} }).then(
      unwrap<{ receipt: InventoryReceipt }>,
    ),
  void: (id: string) =>
    apiCall("goodsReceipts.void", { params: { id }, data: {} }).then(
      unwrap<{ receipt: InventoryReceipt }>,
    ),
  confirmWithdrawal: (purchaseOrderId: string, withdrawalId: string) =>
    apiCall("commercialLots.confirmWithdrawal", { params: { id: purchaseOrderId, withdrawalId }, data: {} }).then(unwrap<unknown>),
  cancelWithdrawal: (purchaseOrderId: string, withdrawalId: string) =>
    apiCall("commercialLots.cancelWithdrawal", { params: { id: purchaseOrderId, withdrawalId }, data: {} }).then(unwrap<unknown>),
};
