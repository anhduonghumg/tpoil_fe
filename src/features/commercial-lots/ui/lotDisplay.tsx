import React from "react";
import { Tooltip } from "antd";
import dayjs from "dayjs";
import type { CommercialLotOpenTask, CommercialLotPurchase } from "../types";
import { formatQty } from "./labels";

export const DEPARTMENT_LABELS: Record<string, string> = {
  PURCHASE: "Mua hàng",
  BANKING: "Ngân hàng",
  OPERATIONS: "Vận hành",
  WAREHOUSE: "Kho",
  ACCOUNTING: "Kế toán",
  EXECUTIVE: "Ban giám đốc",
};

/**
 * Thanh lượng 3 màu theo số đặt: đã rút (xanh lá) · có hóa đơn chưa rút (xanh dương) · chưa có hóa đơn (xám).
 * Đơn lẻ dùng chung: "đã rút" = đã nhập kho.
 */
export type QtyBarValues = Pick<CommercialLotPurchase["quantities"], "orderedQty" | "invoicedQty" | "withdrawnQty" | "withdrawableQty" | "remainingToWithdraw">;
export type QtyLabels = { done: string; mid: string; remaining: string };
export const LOT_QTY_LABELS: QtyLabels = { done: "Đã rút", mid: "Có HĐ, chưa rút", remaining: "Còn rút" };
export const RETAIL_QTY_LABELS: QtyLabels = { done: "Đã nhập", mid: "Có HĐ, chưa nhập", remaining: "Còn nhập" };

export function LotQtyBar({ quantities, labels = LOT_QTY_LABELS }: { quantities: QtyBarValues; labels?: QtyLabels }) {
  const total = Math.max(quantities.orderedQty, quantities.invoicedQty, 1);
  const pct = (value: number) => `${Math.max(Math.min((value / total) * 100, 100), 0)}%`;
  return (
    <Tooltip
      title={
        <div>
          <div>Đặt {formatQty(quantities.orderedQty)}</div>
          <div>Có hóa đơn {formatQty(quantities.invoicedQty)}</div>
          <div>{labels.done} {formatQty(quantities.withdrawnQty)}</div>
          <div>{labels.remaining} {formatQty(quantities.remainingToWithdraw)}</div>
        </div>
      }
    >
      <div className="lot-qty-bar" aria-label="Tiến độ lượng">
        <span className="lot-qty-bar-withdrawn" style={{ width: pct(quantities.withdrawnQty) }} />
        <span className="lot-qty-bar-invoiced" style={{ width: pct(quantities.withdrawableQty) }} />
      </div>
    </Tooltip>
  );
}

/** Chú thích màu cho thanh lượng. */
export function LotQtyLegend({ labels = LOT_QTY_LABELS }: { labels?: QtyLabels }) {
  return (
    <span className="lot-qty-legend">
      <i className="lot-qty-bar-withdrawn" /> {labels.done}
      <i className="lot-qty-bar-invoiced" /> {labels.mid}
      <i className="lot-qty-legend-empty" /> Chưa có HĐ
    </span>
  );
}

export type NextAction = {
  label: string;
  /** Đường dẫn mở ra; null = việc của phòng khác, chỉ xem. */
  path: string;
  department: string;
  task: CommercialLotOpenTask;
};

/** Nút làm ngay theo bước của hộp việc (đơn lô hoặc đơn lẻ). */
export function nextActionOf(order: { id: string }, task: CommercialLotOpenTask, kind: "lot" | "retail" = "lot"): NextAction {
  if (kind === "retail") {
    const detail = `/purchase-orders/${order.id}`;
    const retail: Record<string, [string, string]> = {
      approve: ["Duyệt đơn", detail],
      payReq: ["Lập đề nghị TT", `${detail}?tab=payments&action=pay`],
      bankPlan: ["Lập kế hoạch TT", "/banking/payments?stage=PLAN"],
      directorApprove: ["Duyệt chi", "/banking/approvals"],
      pay: ["Ghi nhận chi", "/banking/payments?stage=PAY"],
      match: ["Khớp sao kê", "/banking/reconcile"],
      invoice: ["Nhận hóa đơn", `/purchase-invoices/create?poId=${order.id}`],
      receiptReq: ["Đề nghị nhập", `${detail}?tab=receipts&action=receive`],
      stockIn: ["Duyệt nhập", "/operations/inventory-receipts"],
    };
    const [label, path] = retail[task.stepKey] ?? [task.title, detail];
    return { label, path, department: DEPARTMENT_LABELS[task.departmentKey] ?? task.departmentKey, task };
  }
  const detail = `/commercial-purchases/lots/${order.id}`;
  const paths: Record<string, [string, string]> = {
    approve: ["Duyệt đơn", detail],
    payReq: ["Lập đề nghị TT", `${detail}?tab=payment-requests&action=pay`],
    bankPlan: ["Lập kế hoạch TT", "/banking/payments?stage=PLAN"],
    directorApprove: ["Duyệt chi", "/banking/approvals"],
    pay: ["Ghi nhận chi", "/banking/payments?stage=PAY"],
    match: ["Khớp sao kê", "/banking/reconcile"],
    invoice: ["Nhận hóa đơn", `/purchase-invoices/create?poId=${order.id}`],
    withdraw: ["Tạo phiếu rút", `${detail}?tab=withdrawals&action=withdraw`],
    withdrawConfirm: ["Xác nhận rút", "/operations/warehouse-dashboard"],
  };
  const [label, path] = paths[task.stepKey] ?? [task.title, detail];
  return { label, path, department: DEPARTMENT_LABELS[task.departmentKey] ?? task.departmentKey, task };
}

/** "chờ 3 ngày" / "trễ 2 ngày" tính từ lúc tới lượt và hạn dự kiến. */
export function waitText(task: CommercialLotOpenTask, now = dayjs()) {
  const due = dayjs(task.expectedAt);
  if (due.isBefore(now)) {
    const late = now.diff(due, "day");
    return { text: late >= 1 ? `trễ ${late} ngày` : `trễ ${Math.max(now.diff(due, "hour"), 1)} giờ`, late: true };
  }
  const waited = now.diff(dayjs(task.availableAt), "day");
  return { text: waited >= 1 ? `chờ ${waited} ngày` : "mới tới lượt", late: false };
}
