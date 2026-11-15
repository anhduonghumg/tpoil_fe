import type { TermGoodsReceipt, UpdateTermGoodsReceiptPayload } from "../types";

/** Các thay đổi cần cảnh báo trước khi cập nhật số liệu lấy từ phiếu giao nhận. */
export function receiptMeasurementChanges(receipt: TermGoodsReceipt, next: UpdateTermGoodsReceiptPayload): string[] {
  const fmt = (value: number | null | undefined) => value == null ? "Chưa nhập" : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(Number(value));
  const changes: string[] = [];
  const fields = [
    ["billQty", "Bill nhà máy — Thực tế", "L"],
    ["tankQty", "Lên bồn kho — Thực tế", "L"],
    ["temporaryWithdrawQty", "Số lượng được rút tạm tính", "L"],
    ["billToTankLossQty", "Hao hụt bill về bồn — Thực tế", "L"],
    ["billQtyV15", "Bill nhà máy — Quy 15°C", "L15"],
    ["tankQtyV15", "Lên bồn kho — Quy 15°C", "L15"],
    ["billToTankLossQtyV15", "Hao hụt bill về bồn — Quy 15°C", "L15"],
    ["factoryBarrelQty", "Số thùng bill", "thùng"],
  ] as const;
  for (const [key, label, unit] of fields) {
    const value = next[key];
    const before = key === "tankQty" ? receipt.tankQty ?? receipt.qty
      : key === "temporaryWithdrawQty" ? receipt.temporaryWithdrawQty ?? receipt.standardQtyV15 : receipt[key];
    if (value == null || (before != null && Math.abs(Number(value) - Number(before)) <= 1e-6)) continue;
    changes.push(label + ": " + fmt(before) + " → " + fmt(value) + " " + unit);
  }
  for (const [key, label] of [["receiptDate", "Ngày giao nhận"], ["billDate", "Ngày bill"], ["tankDate", "Ngày lên bồn"]] as const) {
    const value = next[key]?.slice(0, 10);
    const before = receipt[key]?.slice(0, 10);
    const date = (v?: string) => v ? v.split("-").reverse().join("/") : "Chưa nhập";
    if (value && value !== before) changes.push(label + ": " + date(before) + " → " + date(value));
  }
  return changes;
}
