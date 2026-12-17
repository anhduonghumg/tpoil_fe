import type { CommonNotification } from "./types";

export function notificationPath(item: CommonNotification) {
  const salesOrderId = typeof item.metadata?.salesOrderId === "string" ? item.metadata.salesOrderId : null;
  if (item.action === "REVIEW_PURCHASE_PAYMENT") return "/banking/approvals";
  if (item.action === "PLAN_PURCHASE_PAYMENT") return "/banking/payments?stage=PLAN";
  if (item.action === "PROCESS_PURCHASE_PAYMENT") return "/banking/payments?stage=PAY";
  // Đề nghị thanh toán phí bảo hiểm: KTT duyệt ở Duyệt chi, ngân hàng chi ở Chi tiền, người lập sửa ở màn Bảo hiểm hàng hóa.
  if (item.action === "APPROVE_INSURANCE_PAYMENT") return "/banking/approvals";
  if (item.action === "PAY_INSURANCE_PAYMENT") return "/banking/payments?stage=PAY";
  if ((item.action === "FIX_INSURANCE_PAYMENT" || item.action === "VIEW_INSURANCE_PAYMENT") && typeof item.metadata?.insuranceId === "string") return `/operations/charter-insurances?payment=${item.metadata.insuranceId}`;
  // Phiếu rút lô chờ kho xác nhận: hàng đợi phiếu rút ở Tổng quan kho.
  if (item.action === "CONFIRM_LOT_WITHDRAWAL") return "/operations/warehouse-dashboard";
  // NCC hoàn tiền theo quyết toán TERM: ghi nhận ở tab thanh toán của hồ sơ.
  if (item.action === "RECORD_SUPPLIER_REFUND" && item.entityId) return `/purchase-terms/${item.entityId}?tab=payment`;
  // Đơn bán đối ứng cần đi mua: mở thẳng màn tạo đơn mua lẻ gắn với đơn bán đó.
  if (item.action === "CREATE_PURCHASE_FOR_SALES_ORDER" && item.entityId) return `/commercial-purchases/retail/create?salesOrderId=${item.entityId}`;
  if (item.entityType === "COMMERCIAL_PURCHASE" && item.entityId) return `/commercial-purchases/lots/${item.entityId}`;
  if (item.entityType === "COMMERCIAL_PURCHASE_RETAIL" && item.entityId) return `/purchase-orders/${item.entityId}`;
  if (item.entityType === "TERM_PURCHASE" && item.entityId) return `/purchase-terms/${item.entityId}`;
  if (item.entityType === "SALES_ORDER" && item.entityId) return `/sales/orders/${item.entityId}`;
  if (item.entityType === "SALES_ORDER_ADJUSTMENT" && salesOrderId) return `/sales/orders/${salesOrderId}`;
  if (item.entityType === "SALES_RECONCILIATION" && salesOrderId) return `/sales/orders/${salesOrderId}`;
  if (item.entityType === "SALES_DELIVERY") return "/sales/deliveries";
  if (item.entityType === "SALES_RETURN") return "/sales/deliveries?tab=RETURNS";
  if (item.entityType === "SALES_WITHDRAWAL") return "/sales/withdrawals";
  if (item.entityType === "SALES_TRANSPORT_REQUEST") return "/operations/sales-transport-requests";
  if (item.entityType === "SALES_INVOICE" && item.entityId && ["sales.invoice.accounting_changed", "sales.invoice.accounting_reviewed"].includes(item.eventType)) return `/sales/invoice-changes/${item.entityId}`;
  if (item.entityType === "SALES_INVOICE") return "/sales/invoices";
  if (item.eventType === "sales.promise.unusual") {
    const customer = item.metadata?.customerPartyId;
    const from = item.metadata?.fromDate;
    return "/sales/receivables?" + new URLSearchParams({ tab: "reliability", ...(typeof customer === "string" ? { customer } : {}), ...(typeof from === "string" ? { from } : {}) });
  }
  if (item.category === "SALES_RECEIVABLE") return "/sales/receivables";
  if (item.entityType === "PURCHASE_RECEIPT") return "/operations/inventory-receipts";
  if (item.entityType === "SHIP_CHARTER_ORDER" && item.entityId) return `/operations/charter-orders/${item.entityId}`;
  return null;
}
