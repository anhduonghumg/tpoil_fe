import type { TermCharterVoyage, TermPurchaseOrderDetail } from "../types";

type ReceiptQuantities = {
  productId?: string | null;
  supplierLocationId?: string | null;
  billQtyV15?: number | string | null;
  billToTankLossQtyV15?: number | string | null;
};
export type ReceiptLossComparison = {
  actualRatePercent: number | null;
  agreedRatePercent: number | null;
  differencePoints: number | null;
  excessQtyV15: number | null;
  status: "WITHIN" | "EXCEEDED" | "INCOMPLETE";
  reason: string | null;
  voyages: TermCharterVoyage[];
};

const numeric = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
};

export const hasVesselTransport = (order: TermPurchaseOrderDetail) =>
  order.transportMode === "SEA" || !!order.charterVessel || !!order.charter?.voyages.length ||
  !!order.shipments?.some(shipment => shipment.transportMode === "SEA" || !!shipment.vesselName);

/** Use only L15. Match the receipt's product/warehouse; never pick an arbitrary voyage. */
export function compareReceiptLoss(order: TermPurchaseOrderDetail, receipt: ReceiptQuantities): ReceiptLossComparison {
  const bill = numeric(receipt.billQtyV15), loss = numeric(receipt.billToTankLossQtyV15);
  const actualRatePercent = bill !== null && bill > 0 && loss !== null && loss >= 0 ? loss / bill * 100 : null;
  const candidates = (order.charter?.voyages ?? []).filter(voyage => voyage.status !== "CANCELLED" &&
    (!voyage.productId || voyage.productId === receipt.productId) &&
    (!voyage.receivingWarehouseId || voyage.receivingWarehouseId === receipt.supplierLocationId));
  const specificity = (voyage: TermCharterVoyage) => Number(!!voyage.productId) + Number(!!voyage.receivingWarehouseId);
  const best = Math.max(-1, ...candidates.map(specificity));
  const voyages = candidates.filter(voyage => specificity(voyage) === best);
  const rates = voyages.map(voyage => numeric(voyage.lossRatePercent));
  let reason: string | null = null;
  let agreedRatePercent: number | null = null;
  if (!voyages.length) reason = "Chưa có tỷ lệ thỏa thuận từ vận hành cho mặt hàng và kho nhận này.";
  else if (rates.some(rate => rate === null || rate < 0)) reason = "Vận hành chưa nhập đủ tỷ lệ hao hụt thỏa thuận.";
  else if (voyages.some(voyage => voyage.qtyBasis !== "V15")) reason = "Chưa có thỏa thuận cùng cơ sở L15; kiểm tra cơ sở số lượng bên vận hành.";
  else if (new Set(rates).size > 1) reason = "Có nhiều chuyến với tỷ lệ khác nhau; chưa xác định được tỷ lệ áp dụng cho phiếu này.";
  else agreedRatePercent = rates[0];

  if (actualRatePercent === null) {
    reason = bill === null || loss === null ? "Chưa đủ Bill nhà máy và Hao hụt bill về bồn theo L15."
      : bill <= 0 ? "Bill nhà máy (L15) phải lớn hơn 0 để tính tỷ lệ."
      : "Hao hụt bill về bồn (L15) không được âm.";
  }
  const differencePoints = actualRatePercent !== null && agreedRatePercent !== null ? actualRatePercent - agreedRatePercent : null;
  const excess = bill !== null && loss !== null && agreedRatePercent !== null ? loss - bill * agreedRatePercent / 100 : null;
  // Quantities persist at six decimal places; ignore only floating-point noise below that precision.
  const exceeded = excess !== null && excess > 0.0000001;
  return { actualRatePercent, agreedRatePercent, differencePoints,
    excessQtyV15: differencePoints === null ? null : Math.max(excess ?? 0, 0),
    status: differencePoints === null ? "INCOMPLETE" : exceeded ? "EXCEEDED" : "WITHIN", reason, voyages };
}
