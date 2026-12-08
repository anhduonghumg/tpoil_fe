export type TankGroup = "available" | "awaiting" | "reservedReady" | "reservedAwaiting" | "consigned" | "blocked";
export type TankParts = Record<TankGroup, number> & { onHand: number };

export type TankProduct = { id: string; code: string; name: string; shortName: string; uom: string };

export type TankRow = {
  product: TankProduct;
  parts: TankParts;
  sellable: number;
  issuable: number;
  held: number;
  overCommitted: number;
  dailyIssue: number;
  /** null = 30 ngày qua không xuất. */
  coverDays: number | null;
};

export type Tank = {
  warehouse: { id: string; code: string; name: string; areaName: string | null };
  rows: TankRow[];
};

export type WarehouseTanks = {
  generatedAt: string;
  issueDays: number;
  tanks: Tank[];
  negatives: Array<{ warehouse: { id: string; name: string }; product: { id: string; shortName: string }; qty: number }>;
};

export type TankDetailItem = {
  key: string;
  kind: "STOCK_LOT" | "ORDER" | "WITHDRAWAL" | "MANUAL" | "BLOCK";
  title: string;
  qty: number;
  product: string;
  customer: { code: string; name: string } | null;
  supplier: string | null;
  date: string | null;
  vehicle: string | null;
  note: string | null;
  salesOrderId: string | null;
};

export type TankDetails = { groups: Record<TankGroup, TankDetailItem[]>; canSeeCustomer: boolean };

export type TankStatus = "sellable" | "issuable" | "held";
