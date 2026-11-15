export type PurchaseOrderRef = {
  id: string;
  orderType?: string | null;
  bizType?: string | null;
};

/** Màn chi tiết đúng theo loại đơn mua: TERM, thương mại lô, thương mại lẻ. */
export function purchaseOrderPath(po: PurchaseOrderRef) {
  if (po.bizType === "TERM") return `/purchase-terms/${po.id}`;
  if (po.orderType === "LOT") return `/commercial-purchases/lots/${po.id}`;
  return `/purchase-orders/${po.id}`;
}
