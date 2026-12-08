import type { InventoryReceipt } from "./types";

export function receiptWarehouseLabel(receipt: InventoryReceipt) {
  return (receipt.destinationWarehouses?.length ? receipt.destinationWarehouses : [receipt.warehouse])
    .map((warehouse) => `${warehouse.code} - ${warehouse.name}`)
    .join(", ");
}

export function receiptQuantityLabel(receipt: InventoryReceipt) {
  const units = [...new Set(receipt.lines.map((line) => line.product.uom))];
  if (units.length !== 1) return `${receipt.lines.length} dòng hàng`;
  const unit = { LITER: "lít", KG: "kg", UNIT: "đơn vị" }[units[0]] ?? units[0];
  const quantity = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(Number(receipt.totalActualQty));
  return `${quantity} ${unit}`;
}
