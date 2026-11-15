import { Tag } from "antd";
import type { QtyBarValues } from "../../commercial-lots/ui/lotDisplay";
import type { RetailLifecycle, RetailPurchaseListItem } from "../retail-detail.types";

export const RETAIL_LIFECYCLE_LABELS: Record<RetailLifecycle, string> = {
  PENDING_APPROVAL: "Chờ duyệt",
  PENDING_PAYMENT: "Chờ thanh toán",
  PENDING_INVOICE: "Chờ hóa đơn",
  READY_TO_RECEIVE: "Sẵn sàng nhập",
  RECEIVING: "Đang nhập kho",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
};

const COLORS: Record<RetailLifecycle, string> = {
  PENDING_APPROVAL: "gold",
  PENDING_PAYMENT: "orange",
  PENDING_INVOICE: "cyan",
  READY_TO_RECEIVE: "blue",
  RECEIVING: "geekblue",
  COMPLETED: "green",
  CANCELLED: "default",
};

export function RetailLifecycleTag({ value }: { value: RetailLifecycle }) {
  return <Tag color={COLORS[value]}>{RETAIL_LIFECYCLE_LABELS[value]}</Tag>;
}

/** Thanh 3 màu của đơn lẻ: đã nhập kho · có hóa đơn chưa nhập · chưa có hóa đơn. */
export function retailQtyValues(q: RetailPurchaseListItem["quantities"]): QtyBarValues {
  return {
    orderedQty: q.orderedQty,
    invoicedQty: q.invoicedQty,
    withdrawnQty: q.receivedQty,
    withdrawableQty: Math.max(q.invoicedQty - q.receivedQty, 0),
    remainingToWithdraw: q.remainingToReceive,
  };
}

export const formatQty = (value?: number | string | null) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(Number(value ?? 0));

export const formatMoney = (value?: number | string | null) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Number(value ?? 0));
